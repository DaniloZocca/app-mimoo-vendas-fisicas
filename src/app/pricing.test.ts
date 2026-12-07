// Preços e custos (passo 1.10) de ponta a ponta: composition root, repositórios e outbox de verdade,
// nos três adaptadores do Db. Catálogo = data/seed-exemplo.json (fictício).
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ManualClock, SequentialIdGen } from '@/application/testing/fakes';
import { basisPoints, cents, micro } from '@/domain/money';
import { adapters } from '@/infra/db/testing/adapters';
import { createServices, type AppServices } from './services';

const T0 = '2026-12-07T12:00:00.000Z';
const EXAMPLE: unknown = JSON.parse(
  readFileSync(new URL('../../data/seed-exemplo.json', import.meta.url), 'utf8'),
);

/** Parâmetros do seed de exemplo (os da planilha). */
const SEED_SETTINGS = {
  kwhPriceMicro: micro(880_000),
  printerKwhPerHourMilli: 200,
  laborPerHourCents: cents(3000),
  defaultMarginBp: basisPoints(20_000),
};

describe.each(adapters)('preços e custos: $name', ({ open }) => {
  let services: AppServices;
  let clock: ManualClock;
  let ids: Record<string, string>;
  let filaments: Record<string, string>;

  async function count(table: string): Promise<number> {
    const rows = await services.db.query<{ n: number }>(`SELECT count(*) AS n FROM ${table}`);
    return rows[0]?.n ?? -1;
  }

  async function snapshot(): Promise<number[]> {
    return Promise.all(['price_list', 'cost_settings', 'outbox'].map(count));
  }

  /** Quantas linhas cada tabela ganhou desde `before`: [price_list, cost_settings, outbox]. */
  async function grown(before: readonly number[]): Promise<number[]> {
    return (await snapshot()).map((n, i) => n - (before[i] ?? 0));
  }

  function sku(name: string): string {
    const id = ids[name];
    if (id === undefined) throw new Error(`SKU ${name} não está no seed`);
    return id;
  }

  function filament(color: string): string {
    const id = filaments[color];
    if (id === undefined) throw new Error(`filamento ${color} não está no seed`);
    return id;
  }

  async function variant(name: string) {
    const overview = await services.loadPricing();
    const found = overview.products.flatMap((p) => p.variants).find((v) => v.sku === name);
    if (found === undefined) throw new Error(`SKU ${name} fora da tela`);
    return found;
  }

  async function lastOutbox() {
    const rows = await services.db.query<{ entity: string; op: string; payload: string }>(
      'SELECT entity, op, payload FROM outbox ORDER BY rowid DESC LIMIT 1',
    );
    const row = rows[0];
    if (row === undefined) throw new Error('outbox vazio');
    return { ...row, payload: JSON.parse(row.payload) as unknown };
  }

  beforeEach(async () => {
    clock = new ManualClock(T0, -180);
    services = await createServices(await open(), { clock, idGen: new SequentialIdGen() });
    expect(await services.importSeed(EXAMPLE)).toMatchObject({ ok: true });
    clock.advance(60_000);
    const rows = await services.db.query<{ sku: string; id: string }>(
      'SELECT sku, id FROM variants',
    );
    ids = Object.fromEntries(rows.map((r) => [r.sku, r.id]));
    const fil = await services.db.query<{ color: string; id: string }>(
      'SELECT color, id FROM filaments',
    );
    filaments = Object.fromEntries(fil.map((r) => [r.color, r.id]));
  });

  afterEach(async () => {
    await services.close();
  });

  describe('loadPricing', () => {
    it('parâmetros vigentes, filamentos e ficha de cada variante', async () => {
      const overview = await services.loadPricing();
      expect(overview.settings).toEqual(SEED_SETTINGS);
      expect(overview.filaments).toContainEqual({
        id: filament('Rosa'),
        label: 'PLA Matte · Marca Exemplo · Rosa',
        pricePerKgCents: 9000,
        active: true,
      });
      // Chaveiro: 8 g a R$ 90/kg, 30 min, 2 min de montagem, argola de R$ 0,35.
      expect(await variant('CH001')).toMatchObject({
        filamentId: filament('Branco'),
        cost: { weightMg: 8000, printSeconds: 1800, assemblyMinutes: 2 },
        componentsMicro: 350_000,
        priceCents: 1500,
        sheet: {
          cost: {
            filament: 720_000,
            energy: 88_000,
            assembly: 1_000_000,
            components: 350_000,
            total: 2_158_000,
          },
          suggestedCents: 647,
          marginBp: 59_509,
        },
      });
    });

    it('produto com variante sem preço vem primeiro', async () => {
      const overview = await services.loadPricing();
      expect(overview.products[0]?.code).toBe('DC001');
      expect(overview.products[0]?.variants[0]).toMatchObject({
        priceCents: null,
        filamentId: null,
        sheet: { marginBp: null },
      });
      expect(overview.products.slice(1).map((p) => p.code)).toEqual([
        'BR001',
        'BR002',
        'CH001',
        'MS001',
        'LT001',
      ]);
    });

    it('banco vazio: sem parâmetros e sem produtos', async () => {
      const empty = await createServices(await open(), {
        clock: new ManualClock(T0, -180),
        idGen: new SequentialIdGen(),
      });
      try {
        expect(await empty.loadPricing()).toEqual({ settings: null, filaments: [], products: [] });
      } finally {
        await empty.close();
      }
    });
  });

  describe('setPrice', () => {
    it('preço novo é linha nova valendo agora; a venda usa o preço novo', async () => {
      const before = await snapshot();
      expect(await services.setPrice({ variantId: sku('CH001'), priceCents: 1800 })).toEqual({
        ok: true,
      });
      expect(await grown(before)).toEqual([1, 0, 1]);
      expect(await variant('CH001')).toMatchObject({ priceCents: 1800 });
      const history = await services.db.query(
        'SELECT sale_price_cents, valid_to FROM price_list WHERE variant_id = ? ORDER BY valid_from',
        [sku('CH001')],
      );
      expect(history).toEqual([
        { sale_price_cents: 1500, valid_to: null },
        { sale_price_cents: 1800, valid_to: null },
      ]);
      expect(await lastOutbox()).toMatchObject({
        entity: 'price_list',
        op: 'insert',
        payload: { variant_id: sku('CH001'), sale_price_cents: 1800, valid_from: clock.nowIso() },
      });

      clock.advance(1000);
      const grid = await services.loadSellGrid();
      const tile = grid.products.find((p) => p.code === 'CH001');
      expect(tile?.variants[0]?.priceCents).toBe(1800);
    });

    it('primeiro preço libera a variante para vender', async () => {
      expect(await services.setPrice({ variantId: sku('DC001'), priceCents: 3000 })).toEqual({
        ok: true,
      });
      expect(await variant('DC001')).toMatchObject({ priceCents: 3000 });
    });

    it('recusa sem gravar: igual ao vigente, zero, fração e variante inexistente', async () => {
      const before = await snapshot();
      expect(await services.setPrice({ variantId: sku('CH001'), priceCents: 1500 })).toEqual({
        ok: false,
        error: 'unchanged',
      });
      expect(await services.setPrice({ variantId: sku('CH001'), priceCents: 0 })).toEqual({
        ok: false,
        error: 'invalid_value',
      });
      expect(await services.setPrice({ variantId: sku('CH001'), priceCents: 10.5 })).toEqual({
        ok: false,
        error: 'invalid_value',
      });
      expect(
        await services.setPrice({ variantId: '01ZZZZZZZZZZZZZZZZZZZZZZZZ', priceCents: 1000 }),
      ).toEqual({ ok: false, error: 'variant_not_found' });
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('updateVariantCost', () => {
    it('troca peso, tempo, montagem e filamento (cadastro + outbox update)', async () => {
      const before = await snapshot();
      expect(
        await services.updateVariantCost({
          variantId: sku('CH001'),
          weightMg: 6870,
          printSeconds: 4896,
          assemblyMinutes: 2,
          filamentId: null,
        }),
      ).toEqual({ ok: true });
      // Flor (§7.2) com a argola do chaveiro: 1.239.360 + 350.000.
      expect(await variant('CH001')).toMatchObject({
        filamentId: null,
        cost: { weightMg: 6870, printSeconds: 4896, assemblyMinutes: 2 },
        sheet: { cost: { filament: 0, energy: 239_360, total: 1_589_360 } },
      });
      expect(await grown(before)).toEqual([0, 0, 1]);
      expect(await lastOutbox()).toEqual({
        entity: 'variants',
        op: 'update',
        payload: {
          id: sku('CH001'),
          weight_mg: 6870,
          print_seconds: 4896,
          assembly_minutes: 2,
          filament_id: null,
          updated_at: clock.nowIso(),
        },
      });
    });

    it('a venda seguinte grava o custo novo no snapshot; a antiga fica com o dela', async () => {
      async function sell(): Promise<number> {
        const result = await services.registerSale({
          items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
          discountCents: 0,
          payments: [{ method: 'cash', amountCents: 500 }],
        });
        if (!result.ok) throw new Error(result.error);
        const rows = await services.db.query<{ c: number }>(
          'SELECT unit_cost_micro_snapshot AS c FROM sale_items WHERE sale_id = ?',
          [result.sale.saleId],
        );
        return rows[0]?.c ?? -1;
      }
      const before = await sell();
      expect(
        await services.updateVariantCost({
          variantId: sku('MS001'),
          weightMg: 4000,
          printSeconds: 600,
          assemblyMinutes: 0,
          filamentId: filament('Preto'),
        }),
      ).toEqual({ ok: true });
      clock.advance(1000);
      const after = await sell();
      expect(after - before).toBe(200_000); // +2 g a R$ 100/kg
    });

    it('recusa sem gravar: valor fora do limite, variante ou filamento inexistente', async () => {
      const before = await snapshot();
      const base = {
        variantId: sku('CH001'),
        weightMg: 8000,
        printSeconds: 1800,
        assemblyMinutes: 2,
        filamentId: filament('Branco'),
      };
      expect(await services.updateVariantCost({ ...base, weightMg: -1 })).toEqual({
        ok: false,
        error: 'invalid_value',
      });
      expect(
        await services.updateVariantCost({ ...base, variantId: '01ZZZZZZZZZZZZZZZZZZZZZZZZ' }),
      ).toEqual({ ok: false, error: 'variant_not_found' });
      expect(
        await services.updateVariantCost({ ...base, filamentId: '01ZZZZZZZZZZZZZZZZZZZZZZZZ' }),
      ).toEqual({ ok: false, error: 'filament_not_found' });
      expect(await snapshot()).toEqual(before);
      expect(await variant('CH001')).toMatchObject({ cost: { weightMg: 8000 } });
    });
  });

  describe('setFilamentPrice', () => {
    it('troca o preço por kg e o custo de quem usa o filamento', async () => {
      expect(
        await services.setFilamentPrice({
          filamentId: filament('Branco'),
          pricePerKgCents: 18_000,
        }),
      ).toEqual({ ok: true });
      expect(await variant('CH001')).toMatchObject({ sheet: { cost: { filament: 1_440_000 } } });
      expect(await lastOutbox()).toEqual({
        entity: 'filaments',
        op: 'update',
        payload: {
          id: filament('Branco'),
          price_per_kg_cents: 18_000,
          updated_at: clock.nowIso(),
        },
      });
    });

    it('recusa sem gravar: igual, negativo e filamento inexistente', async () => {
      const before = await snapshot();
      expect(
        await services.setFilamentPrice({ filamentId: filament('Branco'), pricePerKgCents: 9000 }),
      ).toEqual({ ok: false, error: 'unchanged' });
      expect(
        await services.setFilamentPrice({ filamentId: filament('Branco'), pricePerKgCents: -1 }),
      ).toEqual({ ok: false, error: 'invalid_value' });
      expect(
        await services.setFilamentPrice({
          filamentId: '01ZZZZZZZZZZZZZZZZZZZZZZZZ',
          pricePerKgCents: 100,
        }),
      ).toEqual({ ok: false, error: 'filament_not_found' });
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('saveCostSettings', () => {
    it('versão nova valendo agora; a anterior continua guardada', async () => {
      const before = await snapshot();
      const next = { ...SEED_SETTINGS, kwhPriceMicro: micro(1_000_000) };
      expect(await services.saveCostSettings(next)).toEqual({ ok: true });
      expect(await grown(before)).toEqual([0, 1, 1]);
      const overview = await services.loadPricing();
      expect(overview.settings).toEqual(next);
      expect(await variant('CH001')).toMatchObject({ sheet: { cost: { energy: 100_000 } } });
      expect(await lastOutbox()).toMatchObject({
        entity: 'cost_settings',
        op: 'insert',
        payload: { kwh_price_micro: 1_000_000, valid_from: clock.nowIso() },
      });
      const versions = await services.db.query(
        'SELECT kwh_price_micro FROM cost_settings ORDER BY valid_from',
      );
      expect(versions).toEqual([{ kwh_price_micro: 880_000 }, { kwh_price_micro: 1_000_000 }]);
    });

    it('margem padrão nova muda o sugerido', async () => {
      expect(
        await services.saveCostSettings({ ...SEED_SETTINGS, defaultMarginBp: basisPoints(10_000) }),
      ).toEqual({ ok: true });
      expect(await variant('CH001')).toMatchObject({ sheet: { suggestedCents: 432 } });
    });

    it('recusa sem gravar: igual, fora do limite e banco sem parâmetros', async () => {
      const before = await snapshot();
      expect(await services.saveCostSettings({ ...SEED_SETTINGS })).toEqual({
        ok: false,
        error: 'unchanged',
      });
      expect(
        await services.saveCostSettings({ ...SEED_SETTINGS, printerKwhPerHourMilli: -1 }),
      ).toEqual({ ok: false, error: 'invalid_value' });
      expect(await snapshot()).toEqual(before);

      const empty = await createServices(await open(), {
        clock: new ManualClock(T0, -180),
        idGen: new SequentialIdGen(),
      });
      try {
        expect(await empty.saveCostSettings(SEED_SETTINGS)).toEqual({
          ok: false,
          error: 'no_cost_settings',
        });
      } finally {
        await empty.close();
      }
    });
  });

  describe('modo Banca', () => {
    it('começa desligado e fica gravado', async () => {
      expect(await services.loadBancaMode()).toBe(false);
      await services.saveBancaMode(true);
      expect(await services.loadBancaMode()).toBe(true);
      await services.saveBancaMode(false);
      expect(await services.loadBancaMode()).toBe(false);
    });
  });
});
