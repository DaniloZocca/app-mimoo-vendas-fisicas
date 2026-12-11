// Trocar de celular / apagar os dados (passo 2.5, D-41) de ponta a ponta: composition root, outbox de
// verdade, servidor falso do sync e um "apagador" falso, nos três adaptadores do Db.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FAKE_PAIRING_CODE, FakeSyncServer } from '@/application/testing/fakeSyncServer';
import {
  FakeDataWiper,
  ManualClock,
  ManualTimer,
  MemoryFileExport,
  SequentialIdGen,
} from '@/application/testing/fakes';
import { adapters } from '@/infra/db/testing/adapters';
import { createServices, type AppServices } from './services';

const T0 = '2026-12-12T15:00:00.000Z';
const EXAMPLE: unknown = JSON.parse(
  readFileSync(new URL('../../data/seed-exemplo.json', import.meta.url), 'utf8'),
);
const OUTSIDE = { typed: 'APAGAR', backupOutside: true };

describe.each(adapters)('apagar dados: $name', ({ open }) => {
  let services: AppServices;
  let server: FakeSyncServer;
  let clock: ManualClock;
  let wiper: FakeDataWiper;

  async function sell(): Promise<void> {
    const rows = await services.db.query<{ id: string }>(
      "SELECT id FROM variants WHERE sku = 'MS001'",
    );
    const result = await services.registerSale({
      items: [{ kind: 'variant', variantId: rows[0]?.id ?? '', qty: 1 }],
      payments: [{ method: 'cash', amountCents: 500 }],
    });
    expect(result).toMatchObject({ ok: true });
  }

  async function pair(): Promise<void> {
    expect(await services.pairDevice(FAKE_PAIRING_CODE)).toEqual({ ok: true });
    await expect.poll(() => server.requests.some((r) => r.path === '/sync/pull')).toBe(true);
    await expect.poll(() => services.syncRunner.getState().running).toBe(false);
  }

  beforeEach(async () => {
    clock = new ManualClock(T0, -180);
    server = new FakeSyncServer();
    wiper = new FakeDataWiper();
    services = await createServices(await open(), {
      clock,
      idGen: new SequentialIdGen(),
      transport: server,
      timer: new ManualTimer(),
      files: new MemoryFileExport(),
      wiper,
    });
    expect(await services.importSeed(EXAMPLE)).toMatchObject({ ok: true });
    clock.advance(60_000);
  });

  afterEach(async () => {
    await services.close();
  });

  describe('conectado ao site', () => {
    beforeEach(pair);

    it('venda ainda não enviada bloqueia; depois do sync libera sem pedir backup', async () => {
      await sell();
      expect(await services.loadWipeStatus()).toMatchObject({
        blockers: ['pending_sync'],
        canSync: true,
        pendingOps: 5,
      });
      expect(await services.wipeDeviceData(OUTSIDE)).toEqual({ ok: false, error: 'blocked' });
      expect(wiper.wipes).toBe(0);
      expect(await services.syncNow('push')).toMatchObject({ ok: true });
      expect(await services.loadWipeStatus()).toMatchObject({
        blockers: [],
        needsOutsideBackup: false,
        pendingOps: 0,
      });
      expect(await services.wipeDeviceData({ typed: 'apagar', backupOutside: false })).toEqual({
        ok: false,
        error: 'word_mismatch',
      });
      expect(await services.wipeDeviceData({ typed: 'APAGAR', backupOutside: false })).toEqual({
        ok: true,
      });
      expect(wiper.wipes).toBe(1);
    });

    it('recusa definitiva não bloqueia, mas aparece no aviso', async () => {
      server.refuse = (op) =>
        op.entity === 'sales' ? { reason: 'invalid_payload', retryable: false } : null;
      await sell();
      expect(await services.syncNow('push')).toMatchObject({ ok: true, rejected: 1 });
      expect(await services.loadWipeStatus()).toMatchObject({
        blockers: [],
        finalRejections: 1,
      });
    });

    it('feira aberta e modo Banca bloqueiam', async () => {
      await services.saveBancaMode(true);
      const result = await services.openFair({
        name: 'AnimeCon',
        venue: 'Expo',
        city: 'São Paulo',
        startsOn: '2026-12-12',
        endsOn: '2026-12-13',
        boothCostCents: 0,
        travelCostCents: 0,
        cashFundCents: 0,
        take: [],
      });
      expect(result).toMatchObject({ ok: true });
      await expect.poll(() => services.syncRunner.getState().running).toBe(false);
      expect(await services.syncNow('push')).toMatchObject({ ok: true });
      expect((await services.loadWipeStatus()).blockers).toEqual(['banca', 'fair_open']);
      expect(await services.wipeDeviceData(OUTSIDE)).toEqual({ ok: false, error: 'blocked' });
    });

    it('bloqueado no painel com pendente: cai na regra do backup', async () => {
      await sell();
      server.revoked = true;
      expect(await services.syncNow('push')).toMatchObject({ ok: false, error: 'unauthorized' });
      expect(await services.loadWipeStatus()).toMatchObject({
        canSync: false,
        blockers: ['backup_missing'],
      });
    });
  });

  describe('nunca conectado', () => {
    it('só libera com backup feito depois da última operação e confirmado fora do celular', async () => {
      expect((await services.loadWipeStatus()).blockers).toEqual(['backup_missing']);
      expect(await services.backupNow(false)).toHaveProperty('fileName');
      clock.advance(1000);
      await sell();
      expect((await services.loadWipeStatus()).blockers).toEqual(['backup_outdated']);
      clock.advance(1000);
      expect(await services.backupNow(false)).toHaveProperty('fileName');
      expect(await services.loadWipeStatus()).toMatchObject({
        blockers: [],
        needsOutsideBackup: true,
      });
      expect(await services.wipeDeviceData({ typed: 'APAGAR', backupOutside: false })).toEqual({
        ok: false,
        error: 'backup_not_outside',
      });
      expect(wiper.wipes).toBe(0);
      expect(await services.wipeDeviceData(OUTSIDE)).toEqual({ ok: true });
      expect(wiper.wipes).toBe(1);
    });
  });

  it('fora do celular (sem apagador) não apaga', async () => {
    const plain = await createServices(await open(), {
      clock,
      idGen: new SequentialIdGen(),
    });
    expect(await plain.loadWipeStatus()).toMatchObject({ available: false, blockers: [] });
    expect(await plain.wipeDeviceData(OUTSIDE)).toEqual({ ok: false, error: 'unavailable' });
    await plain.close();
  });
});
