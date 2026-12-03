// Caso de uso importSeed (passo 1.3) sobre better-sqlite3, com os repositórios e o outbox de
// verdade montados pelo composition root. Seed = data/seed-exemplo.json (fictício, versionado).
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { seedSchema, type Seed } from '@/application/catalog/seedSchema';
import { ManualClock, SequentialIdGen } from '@/application/testing/fakes';
import { openBetterSqliteDb } from '@/infra/db/betterSqliteDb';
import { createServices, type AppServices } from './services';

const T0 = '2026-12-03T12:00:00.000Z';
const EXAMPLE: unknown = JSON.parse(
  readFileSync(new URL('../../data/seed-exemplo.json', import.meta.url), 'utf8'),
);

function example(): Seed {
  return seedSchema.parse(structuredClone(EXAMPLE));
}

let services: AppServices;

beforeEach(async () => {
  services = await createServices(openBetterSqliteDb(), {
    clock: new ManualClock(T0),
    idGen: new SequentialIdGen(),
  });
});

async function count(table: string): Promise<number> {
  const rows = await services.db.query<{ n: number }>(`SELECT count(*) AS n FROM ${table}`);
  return rows[0]?.n ?? -1;
}

describe('seed de exemplo', () => {
  it('passa no schema', () => {
    expect(seedSchema.safeParse(EXAMPLE).success).toBe(true);
  });
});

describe('importSeed', () => {
  it('grava o catálogo inteiro e devolve o resumo', async () => {
    const result = await services.importSeed(EXAMPLE);
    expect(result).toEqual({
      ok: true,
      summary: {
        materials: 3,
        filaments: 4,
        components: 2,
        skippedComponents: ['Ímã (exemplo, sem custo)'],
        products: 6,
        variants: 8,
        variantComponents: 1,
        prices: 7,
        variantsWithoutPrice: ['DC001'],
        stockLines: 7,
        stockUnits: 49,
      },
    });
    expect(await count('materials')).toBe(3);
    expect(await count('filaments')).toBe(4);
    expect(await count('components')).toBe(2);
    expect(await count('cost_settings')).toBe(1);
    expect(await count('products')).toBe(6);
    expect(await count('variants')).toBe(8);
    expect(await count('variant_components')).toBe(1);
    expect(await count('price_list')).toBe(7);
    expect(await count('stock_movements')).toBe(7);
    expect(await services.catalog.countProducts(services.db)).toBe(6);
  });

  it('liga as chaves do seed aos ULIDs: variante → produto, filamento → material, componente', async () => {
    await services.importSeed(EXAMPLE);
    const rows = await services.db.query(
      `SELECT v.sku, p.code, f.color, m.name AS material, c.name AS component, vc.qty
         FROM variants v
         JOIN products p ON p.id = v.product_id
         JOIN filaments f ON f.id = v.filament_id
         JOIN materials m ON m.id = f.material_id
         JOIN variant_components vc ON vc.variant_id = v.id
         JOIN components c ON c.id = vc.component_id`,
    );
    expect(rows).toEqual([
      {
        sku: 'CH001',
        code: 'CH001',
        color: 'Branco',
        material: 'PLA Matte',
        component: 'Argola de chaveiro (exemplo)',
        qty: 1,
      },
    ]);
  });

  it('grava produto e variante com os campos do seed (nulos viram 0 / vazio)', async () => {
    await services.importSeed(EXAMPLE);
    expect(
      await services.db.query(
        "SELECT code, name, short_name, category, tags, status, sort_order, note, device_id, created_at, updated_at FROM products WHERE code IN ('BR001', 'DC001') ORDER BY code",
      ),
    ).toEqual([
      {
        code: 'BR001',
        name: 'Polvo Articulado (exemplo)',
        short_name: 'Polvo',
        category: 'Brinquedos',
        tags: '["Articulado"]',
        status: 'active',
        sort_order: 0,
        note: null,
        device_id: services.device.id,
        created_at: T0,
        updated_at: T0,
      },
      {
        code: 'DC001',
        name: 'Estrela Decorativa (exemplo)',
        short_name: 'Estrela',
        category: 'Decoração',
        tags: '["Geek"]',
        status: 'active',
        sort_order: 4,
        note: 'Sem preço de propósito: testa variante sem preço.',
        device_id: services.device.id,
        created_at: T0,
        updated_at: T0,
      },
    ]);
    expect(
      await services.db.query(
        "SELECT sku, size, color_label, swatch, filament_id, weight_mg, print_seconds, assembly_minutes, packaging_id, active FROM variants WHERE sku IN ('BR001-G-SILKTRI', 'DC001') ORDER BY sku",
      ),
    ).toEqual([
      expect.objectContaining({
        sku: 'BR001-G-SILKTRI',
        size: 'G',
        color_label: 'Silk Tricolor',
        swatch: '[]',
        weight_mg: 80000,
        print_seconds: 14400,
        assembly_minutes: 10,
        packaging_id: null,
        active: 1,
      }),
      {
        sku: 'DC001',
        size: null,
        color_label: null,
        swatch: '[]',
        filament_id: null,
        weight_mg: 0,
        print_seconds: 0,
        assembly_minutes: 0,
        packaging_id: null,
        active: 1,
      },
    ]);
  });

  it('custos vigentes a partir de agora e preço só onde o seed tem', async () => {
    await services.importSeed(EXAMPLE);
    expect(
      await services.db.query(
        'SELECT kwh_price_micro, printer_kwh_per_hour_milli, labor_per_hour_cents, default_margin_bp, valid_from FROM cost_settings',
      ),
    ).toEqual([
      {
        kwh_price_micro: 880000,
        printer_kwh_per_hour_milli: 200,
        labor_per_hour_cents: 3000,
        default_margin_bp: 20000,
        valid_from: T0,
      },
    ]);
    expect(
      await services.db.query(
        "SELECT v.sku, pl.sale_price_cents, pl.valid_from, pl.valid_to FROM price_list pl JOIN variants v ON v.id = pl.variant_id WHERE v.sku LIKE 'BR001%' ORDER BY v.sku",
      ),
    ).toEqual([
      { sku: 'BR001-G-SILKTRI', sale_price_cents: 4500, valid_from: T0, valid_to: null },
      { sku: 'BR001-P-SILKTRI', sale_price_cents: 2500, valid_from: T0, valid_to: null },
    ]);
  });

  it('saldo inicial: production_in no Ateliê, criado uma vez, com ref para a importação', async () => {
    await services.importSeed(EXAMPLE);
    const locations = await services.db.query<{ id: string; type: string; name: string }>(
      'SELECT id, type, name FROM stock_locations',
    );
    expect(locations.map(({ type, name }) => ({ type, name }))).toEqual([
      { type: 'warehouse', name: 'Ateliê' },
    ]);
    expect(
      await services.db.query(
        `SELECT v.sku, SUM(sm.qty) AS saldo FROM stock_movements sm
           JOIN variants v ON v.id = sm.variant_id
          WHERE sm.location_id = ? GROUP BY v.sku ORDER BY v.sku`,
        [locations[0]?.id ?? ''],
      ),
    ).toEqual([
      { sku: 'BR001-G-SILKTRI', saldo: 2 },
      { sku: 'BR001-P-SILKTRI', saldo: 6 },
      { sku: 'BR002-BRANCO', saldo: 1 },
      { sku: 'BR002-ROSA', saldo: 5 },
      { sku: 'CH001', saldo: 12 },
      { sku: 'DC001', saldo: 3 },
      { sku: 'MS001', saldo: 20 },
    ]);
    const refs = await services.db.query(
      'SELECT DISTINCT type, ref_type, reason FROM stock_movements',
    );
    expect(refs).toEqual([
      { type: 'production_in', ref_type: 'seed_import', reason: 'Importação do catálogo' },
    ]);
  });

  it('usa o Ateliê que já existe em vez de criar outro', async () => {
    await services.db.execute(
      "INSERT INTO stock_locations (id, device_id, type, name, created_at, updated_at) VALUES ('01JE9999999999999999999999', ?, 'warehouse', 'Ateliê', ?, ?)",
      [services.device.id, T0, T0],
    );
    await services.importSeed(EXAMPLE);
    expect(await count('stock_locations')).toBe(1);
    expect(await services.db.query('SELECT DISTINCT location_id FROM stock_movements')).toEqual([
      { location_id: '01JE9999999999999999999999' },
    ]);
  });

  it('cada linha gravada vai para o outbox com o registro como payload', async () => {
    await services.importSeed(EXAMPLE);
    // 3 materiais + 4 filamentos + 2 componentes + 1 custo + 6 produtos + 8 variantes +
    // 1 componente de variante + 7 preços + 1 Ateliê + 7 movimentações.
    expect(await count('outbox')).toBe(40);
    const perEntity = await services.db.query(
      'SELECT entity, op, count(*) AS n FROM outbox GROUP BY entity, op ORDER BY entity',
    );
    expect(perEntity).toEqual([
      { entity: 'components', op: 'insert', n: 2 },
      { entity: 'cost_settings', op: 'insert', n: 1 },
      { entity: 'filaments', op: 'insert', n: 4 },
      { entity: 'materials', op: 'insert', n: 3 },
      { entity: 'price_list', op: 'insert', n: 7 },
      { entity: 'products', op: 'insert', n: 6 },
      { entity: 'stock_locations', op: 'insert', n: 1 },
      { entity: 'stock_movements', op: 'insert', n: 7 },
      { entity: 'variant_components', op: 'insert', n: 1 },
      { entity: 'variants', op: 'insert', n: 8 },
    ]);
    const [product] = await services.db.query<{ entity_id: string; payload: string }>(
      "SELECT entity_id, payload FROM outbox WHERE entity = 'products' ORDER BY id LIMIT 1",
    );
    const [row] = await services.db.query<{ id: string }>(
      "SELECT id FROM products WHERE code = 'BR001'",
    );
    expect(product?.entity_id).toBe(row?.id);
    expect(JSON.parse(product?.payload ?? 'null')).toEqual({
      id: row?.id,
      code: 'BR001',
      name: 'Polvo Articulado (exemplo)',
      short_name: 'Polvo',
      category: 'Brinquedos',
      tags: ['Articulado'],
      status: 'active',
      sort_order: 0,
      note: null,
      device_id: services.device.id,
      created_at: T0,
      updated_at: T0,
    });
  });

  it('segunda importação é recusada e não grava nada', async () => {
    await services.importSeed(EXAMPLE);
    const outbox = await count('outbox');
    expect(await services.importSeed(EXAMPLE)).toEqual({
      ok: false,
      error: 'catalog_not_empty',
      products: 6,
    });
    expect(await count('products')).toBe(6);
    expect(await count('outbox')).toBe(outbox);
  });

  it('seed inválido: recusa com as mensagens e não grava nada', async () => {
    const seed = example();
    const broken = {
      ...seed,
      variants: seed.variants.map((v) =>
        v.sku === 'MS001' ? { ...v, product_code: 'XX999', filament_key: 'nao-existe' } : v,
      ),
      stock: [...seed.stock, { sku: 'SEM-VARIANTE', qty: 1 }],
    };
    expect(await services.importSeed(broken)).toEqual({
      ok: false,
      error: 'invalid_seed',
      issues: [
        'MS001: produto XX999 não existe',
        'MS001: filamento nao-existe não existe',
        'estoque: SKU SEM-VARIANTE não existe',
      ],
    });
    expect(await count('materials')).toBe(0);
  });

  it('seed que nem é objeto: recusa com o caminho do erro', async () => {
    const result = await services.importSeed({ format: 'outra-coisa' });
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ error: 'invalid_seed' });
    expect(await count('products')).toBe(0);
  });

  it('falha no meio (short_name que o banco recusa): nada fica gravado', async () => {
    const seed = example();
    // O schema aceita, mas o CHECK do banco recusa short_name só com espaços.
    const broken = {
      ...seed,
      products: seed.products.map((p) => (p.code === 'LT001' ? { ...p, short_name: '   ' } : p)),
    };
    await expect(services.importSeed(broken)).rejects.toThrow(/CHECK/);
    for (const table of ['materials', 'products', 'variants', 'stock_movements', 'outbox']) {
      expect(await count(table)).toBe(0);
    }
  });
});

describe('seedSchema', () => {
  it('recusa chaves repetidas e componente sem custo ligado a variante', () => {
    const seed = example();
    const broken = {
      ...seed,
      products: [...seed.products, seed.products[0]],
      variants: seed.variants.map((v) =>
        v.sku === 'CH001' ? { ...v, components: [{ component_key: 'ima-exemplo', qty: 1 }] } : v,
      ),
      filaments: seed.filaments.map((f, i) => (i === 0 ? { ...f, material_key: 'x' } : f)),
      stock: [...seed.stock, seed.stock[0]],
    };
    const result = seedSchema.safeParse(broken);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.message)).toEqual([
      'produto repetido: BR001',
      'SKU no estoque repetido: BR001-P-SILKTRI',
      'filamento silk-tricolor-exemplo: material x não existe',
      'CH001: componente ima-exemplo não tem custo',
    ]);
  });

  it('acusa componente que não existe', () => {
    const seed = example();
    const broken = {
      ...seed,
      variants: seed.variants.map((v) =>
        v.sku === 'CH001' ? { ...v, components: [{ component_key: 'sumiu', qty: 1 }] } : v,
      ),
    };
    expect(seedSchema.safeParse(broken).error?.issues.map((i) => i.message)).toEqual([
      'CH001: componente sumiu não existe',
    ]);
  });
});
