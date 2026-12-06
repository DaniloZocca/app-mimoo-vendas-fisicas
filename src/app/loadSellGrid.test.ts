// Leitura da tela Vender (passo 1.5) de ponta a ponta nos três adaptadores do Db, sobre o
// data/seed-exemplo.json (fictício): ordem, preço vigente, variante sem preço, saldo do Ateliê.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ManualClock, SequentialIdGen } from '@/application/testing/fakes';
import { adapters } from '@/infra/db/testing/adapters';
import { createServices, type AppServices } from './services';

const T0 = '2026-12-03T12:00:00.000Z';
const EXAMPLE: unknown = JSON.parse(
  readFileSync(new URL('../../data/seed-exemplo.json', import.meta.url), 'utf8'),
);

describe.each(adapters)('loadSellGrid: $name', ({ open }) => {
  let services: AppServices;
  let clock: ManualClock;

  beforeEach(async () => {
    clock = new ManualClock(T0);
    services = await createServices(await open(), { clock, idGen: new SequentialIdGen() });
  });

  afterEach(async () => {
    await services.close();
  });

  async function seeded(): Promise<void> {
    expect(await services.importSeed(EXAMPLE)).toMatchObject({ ok: true });
    clock.advance(60_000);
  }

  function variantId(grid: Awaited<ReturnType<AppServices['loadSellGrid']>>, sku: string): string {
    const id = grid.products.flatMap((p) => p.variants).find((v) => v.sku === sku)?.id;
    if (id === undefined) throw new Error(`SKU ${sku} fora da grade`);
    return id;
  }

  it('banco sem catálogo: grade vazia no Ateliê', async () => {
    expect(await services.loadSellGrid()).toEqual({
      locationName: 'Ateliê',
      eventId: null,
      products: [],
    });
  });

  it('produtos em sort_order, variantes por SKU, preço vigente, sem preço e saldo do Ateliê', async () => {
    await seeded();
    const grid = await services.loadSellGrid();
    expect(grid.locationName).toBe('Ateliê');
    expect(grid.products.map((p) => [p.code, p.shortName, p.category])).toEqual([
      ['BR001', 'Polvo', 'Brinquedos'],
      ['BR002', 'Cobrinha', 'Brinquedos'],
      ['CH001', 'Chaveiro Vaquinha', 'Chaveiros'],
      ['MS001', 'Palheta', 'Música'],
      ['DC001', 'Estrela', 'Decoração'],
      ['LT001', 'Marcador', 'Literatura'],
    ]);
    expect(
      grid.products.flatMap((p) =>
        p.variants.map((v) => [v.sku, v.size, v.colorLabel, v.priceCents, v.stock, v.swatch]),
      ),
    ).toEqual([
      ['BR001-G-SILKTRI', 'G', 'Silk Tricolor', 4500, 2, []],
      ['BR001-P-SILKTRI', 'P', 'Silk Tricolor', 2500, 6, []],
      ['BR002-BRANCO', null, 'Branco', 2000, 1, []],
      ['BR002-ROSA', null, 'Rosa', 2000, 5, []],
      ['CH001', null, 'Branco', 1500, 12, []],
      ['MS001', null, 'Preto', 500, 20, []],
      ['DC001', null, null, null, 3, []],
      ['LT001', null, 'Rosa', 1000, 0, []],
    ]);
  });

  it('venda baixa o saldo; vender sem saldo deixa negativo; produto pausado e variante inativa saem', async () => {
    await seeded();
    const before = await services.loadSellGrid();
    const result = await services.registerSale({
      items: [
        { kind: 'variant', variantId: variantId(before, 'BR002-BRANCO'), qty: 2 },
        { kind: 'variant', variantId: variantId(before, 'MS001'), qty: 3 },
      ],
      payments: [{ method: 'cash', amountCents: 5500 }],
      sellAnyway: true,
    });
    expect(result).toMatchObject({ ok: true });
    await services.db.execute("UPDATE products SET status = 'paused' WHERE code = 'CH001'");
    await services.db.execute("UPDATE variants SET active = 0 WHERE sku = 'BR001-G-SILKTRI'");

    const after = await services.loadSellGrid();
    expect(after.products.map((p) => p.code)).toEqual([
      'BR001',
      'BR002',
      'MS001',
      'DC001',
      'LT001',
    ]);
    const stock = Object.fromEntries(
      after.products.flatMap((p) => p.variants.map((v) => [v.sku, v.stock])),
    );
    expect(stock).toMatchObject({ 'BR002-BRANCO': -1, MS001: 17, 'BR001-P-SILKTRI': 6 });
    expect(stock['BR001-G-SILKTRI']).toBeUndefined();
  });

  it('preço novo só vale a partir do valid_from dele', async () => {
    await seeded();
    const grid = await services.loadSellGrid();
    const id = variantId(grid, 'MS001');
    const later = '2026-12-03T13:00:00.000Z';
    await services.catalog.insertPrice(services.db, {
      id: '01JE0000000000000000009999',
      variant_id: id,
      sale_price_cents: 700,
      valid_from: later,
    });
    const price = async (): Promise<number | null | undefined> =>
      (await services.loadSellGrid()).products.flatMap((p) => p.variants).find((v) => v.id === id)
        ?.priceCents;
    expect(await price()).toBe(500);
    clock.advance(59 * 60_000); // T0 + 1 min (seed) + 59 min = 13:00
    expect(await price()).toBe(700);
  });

  it('tema: salvo em settings e lido de volta', async () => {
    expect(await services.loadTheme()).toBeNull();
    await services.saveTheme('noite');
    expect(await services.loadTheme()).toBe('noite');
  });
});
