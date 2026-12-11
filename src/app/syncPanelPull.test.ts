// Passo 2.4 (M-106 no site, ajuste 3 do dono): o pull de um catálogo criado só no painel do site, como o
// servidor responde de verdade (docs/api/exemplos/pull-painel.json, gerado pelo teste
// PosPanelPullFixtureTest do site-mimo), aplicado num banco com as migrations reais. O cadastro do painel
// leva device_id = aparelho "Painel" (letra Z), que vem no mesmo pull. Hoje só
// stock_locations.holder_device_id tem FK para devices; o teste garante que a linha do painel existe
// para quando houver e que o pull inteiro passa no foreign_key_check.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FAKE_PAIRING_CODE, FakeSyncServer } from '@/application/testing/fakeSyncServer';
import {
  ManualClock,
  ManualTimer,
  MemoryFileExport,
  SequentialIdGen,
} from '@/application/testing/fakes';
import { adapters } from '@/infra/db/testing/adapters';
import { createServices, type AppServices } from './services';

const PANEL_DEVICE_ID = '01JEPA1NE1000000000000000Z';
/** O celular que fez o pull no teste do site: aqui vira o aparelho deste banco. */
const SITE_TEST_PHONE = '01JEPDV0DV0000000000000001';
const FIXTURE = readFileSync(
  new URL('../../docs/api/exemplos/pull-painel.json', import.meta.url),
  'utf8',
);

describe.each(adapters)('pull do catálogo do painel: $name', ({ open }) => {
  let services: AppServices;
  let server: FakeSyncServer;

  beforeEach(async () => {
    server = new FakeSyncServer();
    services = await createServices(await open(), {
      clock: new ManualClock('2026-09-23T15:00:05.000Z', -180),
      idGen: new SequentialIdGen(),
      transport: server,
      timer: new ManualTimer(),
      appVersion: '0.2.0',
      files: new MemoryFileExport(),
    });
    expect(await services.pairDevice(FAKE_PAIRING_CODE)).toEqual({ ok: true });
    await expect.poll(() => services.syncRunner.getState().running).toBe(false);
  });

  afterEach(async () => {
    await services.close();
  });

  it('aplica sem erro de FK, com o aparelho Painel e o catálogo dele', async () => {
    const body: unknown = JSON.parse(FIXTURE.replaceAll(SITE_TEST_PHONE, services.device.id));
    server.forced.set('/sync/pull', { status: 200, data: body });

    expect(await services.syncNow('full')).toMatchObject({ ok: true });

    const panel = await services.db.query<{ letter: string; name: string }>(
      'SELECT letter, name FROM devices WHERE id = ?',
      [PANEL_DEVICE_ID],
    );
    expect(panel).toEqual([{ letter: 'Z', name: 'Painel' }]);

    const variant = await services.db.query<{
      sku: string;
      device_id: string;
      weight_mg: number;
      print_seconds: number;
    }>('SELECT sku, device_id, weight_mg, print_seconds FROM variants WHERE sku = ?', [
      'GT001-LILAS',
    ]);
    expect(variant).toEqual([
      { sku: 'GT001-LILAS', device_id: PANEL_DEVICE_ID, weight_mg: 6870, print_seconds: 4896 },
    ]);

    const price = await services.db.query<{ sale_price_cents: number }>(
      'SELECT sale_price_cents FROM price_list WHERE device_id = ?',
      [PANEL_DEVICE_ID],
    );
    expect(price).toEqual([{ sale_price_cents: 1990 }]);

    expect(await services.db.query('PRAGMA foreign_key_check')).toEqual([]);
  });
});
