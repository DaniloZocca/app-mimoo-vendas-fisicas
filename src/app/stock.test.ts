// Estoque (passo 1.9) de ponta a ponta: composition root, repositórios e outbox de verdade, nos
// três adaptadores do Db. Catálogo = data/seed-exemplo.json (fictício). Relógio em São Paulo.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ManualClock, SequentialIdGen } from '@/application/testing/fakes';
import { adapters } from '@/infra/db/testing/adapters';
import { createServices, type AppServices } from './services';

const SP = -180;
/** 07/12 às 09:00 em São Paulo. */
const T0 = '2026-12-07T12:00:00.000Z';
const EXAMPLE: unknown = JSON.parse(
  readFileSync(new URL('../../data/seed-exemplo.json', import.meta.url), 'utf8'),
);

describe.each(adapters)('estoque: $name', ({ open }) => {
  let services: AppServices;
  let clock: ManualClock;
  let ids: Record<string, string>;
  let atelie: string;

  async function count(table: string): Promise<number> {
    const rows = await services.db.query<{ n: number }>(`SELECT count(*) AS n FROM ${table}`);
    return rows[0]?.n ?? -1;
  }

  async function snapshot(): Promise<number[]> {
    return Promise.all(['stock_movements', 'outbox'].map(count));
  }

  function sku(name: string): string {
    const id = ids[name];
    if (id === undefined) throw new Error(`SKU ${name} não está no seed`);
    return id;
  }

  async function at(name: string, locationId: string): Promise<number> {
    return services.stock.balance(services.db, sku(name), locationId);
  }

  async function openFairWith(qty: number): Promise<string> {
    const result = await services.openFair({
      name: 'AnimeCon',
      venue: '',
      city: '',
      startsOn: '2026-12-07',
      endsOn: '2026-12-07',
      boothCostCents: 0,
      travelCostCents: 0,
      cashFundCents: 0,
      take: [{ variantId: sku('CH001'), qty }],
    });
    if (!result.ok) throw new Error(`feira recusada: ${result.error}`);
    const overview = await services.loadStock();
    if (overview.fair === null) throw new Error('sem local da feira');
    return overview.fair.id;
  }

  beforeEach(async () => {
    clock = new ManualClock(T0, SP);
    services = await createServices(await open(), { clock, idGen: new SequentialIdGen() });
    expect(await services.importSeed(EXAMPLE)).toMatchObject({ ok: true });
    clock.advance(60_000);
    const rows = await services.db.query<{ sku: string; id: string }>(
      'SELECT sku, id FROM variants',
    );
    ids = Object.fromEntries(rows.map((r) => [r.sku, r.id]));
    const overview = await services.loadStock();
    if (overview.warehouse === null) throw new Error('sem Ateliê');
    atelie = overview.warehouse.id;
  });

  afterEach(async () => {
    await services.close();
  });

  describe('loadStock', () => {
    it('sem feira: saldo do Ateliê por variação e fair = null', async () => {
      const overview = await services.loadStock();
      expect(overview.warehouse).toEqual({ id: atelie, name: 'Ateliê' });
      expect(overview.fair).toBeNull();
      const variants = overview.products.flatMap((p) => p.variants);
      expect(variants.find((v) => v.sku === 'CH001')).toMatchObject({ warehouse: 12, fair: null });
      // Variante sem saldo no seed aparece com 0.
      expect(variants.find((v) => v.sku === 'LT001')).toMatchObject({ warehouse: 0, fair: null });
    });

    it('com feira aberta: saldo nos dois locais', async () => {
      const fairLocation = await openFairWith(5);
      const overview = await services.loadStock();
      expect(overview.fair).toEqual({ id: fairLocation, name: 'AnimeCon' });
      const variants = overview.products.flatMap((p) => p.variants);
      expect(variants.find((v) => v.sku === 'CH001')).toMatchObject({ warehouse: 7, fair: 5 });
      expect(variants.find((v) => v.sku === 'MS001')).toMatchObject({ warehouse: 20, fair: 0 });
    });
  });

  describe('recordProduction', () => {
    it('entrada soma no Ateliê, numa movimentação production_in com outbox', async () => {
      const before = await snapshot();
      const result = await services.recordProduction({ variantId: sku('CH001'), qty: 8 });
      expect(result).toEqual({
        ok: true,
        movementId: expect.any(String) as string,
        qty: 8,
        balance: 20,
      });
      if (!result.ok) return;
      expect(await at('CH001', atelie)).toBe(20);
      expect(await snapshot()).toEqual(before.map((n) => n + 1));
      const rows = await services.db.query(
        'SELECT variant_id, location_id, qty, type, ref_type, ref_id, reason, device_id FROM stock_movements WHERE id = ?',
        [result.movementId],
      );
      expect(rows).toEqual([
        {
          variant_id: sku('CH001'),
          location_id: atelie,
          qty: 8,
          type: 'production_in',
          ref_type: 'stock_entry',
          ref_id: null,
          reason: null,
          device_id: services.device.id,
        },
      ]);
      const outbox = await services.db.query<{ entity: string; op: string }>(
        'SELECT entity, op FROM outbox WHERE entity_id = ?',
        [result.movementId],
      );
      expect(outbox).toEqual([{ entity: 'stock_movements', op: 'insert' }]);
    });

    it('entra no Ateliê mesmo com feira aberta', async () => {
      const fairLocation = await openFairWith(2);
      await services.recordProduction({ variantId: sku('CH001'), qty: 1 });
      expect(await at('CH001', atelie)).toBe(11);
      expect(await at('CH001', fairLocation)).toBe(2);
    });

    it.each([0, -1, 1.5])('qty %s é recusada sem gravar', async (qty) => {
      const before = await snapshot();
      expect(await services.recordProduction({ variantId: sku('CH001'), qty })).toEqual({
        ok: false,
        error: 'invalid_qty',
      });
      expect(await snapshot()).toEqual(before);
    });

    it('variante inexistente é recusada sem gravar', async () => {
      const before = await snapshot();
      expect(
        await services.recordProduction({ variantId: '01ZZZZZZZZZZZZZZZZZZZZZZZZ', qty: 1 }),
      ).toEqual({ ok: false, error: 'variant_not_found' });
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('adjustStock', () => {
    it('saldo 12, contou 10 → ajuste −2 com o motivo', async () => {
      const result = await services.adjustStock({
        variantId: sku('CH001'),
        locationId: atelie,
        counted: 10,
        reason: ' Contagem ',
      });
      expect(result).toMatchObject({ ok: true, qty: -2, balance: 10 });
      expect(await at('CH001', atelie)).toBe(10);
      const rows = await services.db.query(
        "SELECT qty, reason FROM stock_movements WHERE type = 'adjust'",
      );
      expect(rows).toEqual([{ qty: -2, reason: 'Contagem' }]);
    });

    it('vale no local da feira aberta', async () => {
      const fairLocation = await openFairWith(3);
      expect(
        await services.adjustStock({
          variantId: sku('CH001'),
          locationId: fairLocation,
          counted: 4,
          reason: 'Erro de lançamento',
        }),
      ).toMatchObject({ ok: true, qty: 1, balance: 4 });
      expect(await at('CH001', fairLocation)).toBe(4);
    });

    it('contagem igual ao saldo, sem motivo ou local de feira fechada: recusa sem gravar', async () => {
      const fairLocation = await openFairWith(3);
      // Fechar devolve os 3 ao Ateliê (12 de novo).
      const report = await services.loadOpenFair();
      if (report === null) throw new Error('sem feira');
      expect(await services.closeFair({ eventId: report.id, counted: null })).toMatchObject({
        ok: true,
      });
      const before = await snapshot();
      const base = { variantId: sku('CH001'), locationId: atelie };
      expect(await services.adjustStock({ ...base, counted: 12, reason: 'x' })).toEqual({
        ok: false,
        error: 'no_change',
      });
      expect(await services.adjustStock({ ...base, counted: 11, reason: ' ' })).toEqual({
        ok: false,
        error: 'reason_required',
      });
      expect(await services.adjustStock({ ...base, counted: -1, reason: 'x' })).toEqual({
        ok: false,
        error: 'invalid_qty',
      });
      expect(
        await services.adjustStock({ ...base, locationId: fairLocation, counted: 1, reason: 'x' }),
      ).toEqual({ ok: false, error: 'location_unavailable' });
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('registerLoss', () => {
    it('perda baixa no local com o motivo', async () => {
      const fairLocation = await openFairWith(3);
      expect(
        await services.registerLoss({
          variantId: sku('CH001'),
          locationId: fairLocation,
          qty: 1,
          reason: 'Quebrou',
        }),
      ).toMatchObject({ ok: true, qty: -1, balance: 2 });
      expect(await at('CH001', fairLocation)).toBe(2);
    });

    it('perda maior que o saldo é recusada sem gravar', async () => {
      const before = await snapshot();
      expect(
        await services.registerLoss({
          variantId: sku('BR002-BRANCO'),
          locationId: atelie,
          qty: 2,
          reason: 'Sumiu',
        }),
      ).toEqual({ ok: false, error: 'insufficient_stock' });
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('loadSkuHistory', () => {
    it('lista tudo do SKU, mais novo primeiro, com local, motivo, hora local, aparelho e venda', async () => {
      await openFairWith(3);
      const fair = await services.loadOpenFair();
      clock.advance(60_000);
      const sale = await services.registerSale({
        eventId: fair?.id ?? null,
        items: [{ kind: 'variant', variantId: sku('CH001'), qty: 1 }],
        payments: [{ method: 'cash', amountCents: 1500 }],
      });
      if (!sale.ok) throw new Error(`venda recusada: ${sale.error}`);
      clock.advance(60_000);
      await services.recordProduction({ variantId: sku('CH001'), qty: 4 });

      const history = await services.loadSkuHistory(sku('CH001'));
      expect(
        history.map((h) => [h.type, h.qty, h.locationName, h.saleCode, h.time, h.deviceLetter]),
      ).toEqual([
        ['production_in', 4, 'Ateliê', null, '09:03', 'A'],
        ['sale', -1, 'Feira: AnimeCon', sale.sale.shortCode, '09:02', 'A'],
        ['allocate_in', 3, 'Feira: AnimeCon', null, '09:01', 'A'],
        ['allocate_out', -3, 'Ateliê', null, '09:01', 'A'],
        ['production_in', 12, 'Ateliê', null, '09:00', 'A'],
      ]);
      expect(history[0]?.date).toBe('2026-12-07');
    });

    it('SKU sem movimentação → lista vazia', async () => {
      expect(await services.loadSkuHistory(sku('LT001'))).toEqual([]);
    });
  });
});
