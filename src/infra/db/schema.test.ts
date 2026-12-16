// Esquema v1 (CONTEXTO §6): tabelas STRICT, restrições de negócio e livro-razão append-only
// garantidos pelo próprio banco, em todos os adaptadores.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlValue } from '@/application/ports/Db';
import { migrate } from './migrate';
import type { SqlConnection } from './serialDb';
import { adapters, T0, testId } from './testing/adapters';

type Row = Readonly<Record<string, SqlValue>>;

const TABLES = [
  'bundle_items',
  'bundles',
  'cash_entries',
  'components',
  'cost_settings',
  'devices',
  'events',
  'filaments',
  'materials',
  'outbox',
  'payment_confirmations',
  'payments',
  'price_list',
  'product_photos',
  'products',
  'sale_items',
  'sale_voids',
  'sales',
  'schema_version',
  'settings',
  'stock_locations',
  'stock_movements',
  'sync_deferred',
  'sync_state',
  'sync_versions',
  'variant_components',
  'variants',
];

const EVENT_TABLES = [
  'sales',
  'sale_items',
  'payments',
  'payment_confirmations',
  'sale_voids',
  'cash_entries',
  'stock_movements',
  'outbox',
];

const DEVICE = testId(900);
const ID = {
  material: testId(1),
  filament: testId(2),
  product: testId(3),
  variant: testId(4),
  atelie: testId(5),
  event: testId(6),
  sale: testId(7),
  saleItem: testId(8),
  payment: testId(9),
  confirmation: testId(10),
  saleVoid: testId(11),
  cash: testId(12),
  movement: testId(13),
  outbox: testId(14),
  device: testId(15),
};

/** Monta o INSERT a partir das chaves (nomes fixos do teste); valores sempre por parâmetro. */
function insert(db: SqlConnection, table: string, row: Row): Promise<unknown> {
  const columns = Object.keys(row);
  const placeholders = columns.map(() => '?').join(', ');
  return db.execute(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`,
    Object.values(row),
  );
}

const meta = (id: string): Row => ({ id, device_id: DEVICE, created_at: T0 });
const cadastro = (id: string): Row => ({ ...meta(id), updated_at: T0 });

const product: Row = {
  ...cadastro(ID.product),
  code: 'BR001',
  name: 'Cobrinha Articulada',
  short_name: 'Cobrinha',
  category: 'Brinquedos',
};
const sale: Row = {
  ...meta(testId(100)),
  short_code: 'V-A-0100',
  subtotal_cents: 3000,
  discount_cents: 500,
  total_cents: 2500,
};
const cashPayment: Row = {
  ...meta(testId(101)),
  sale_id: ID.sale,
  method: 'cash',
  amount_cents: 2500,
  received_cents: 5000,
  change_cents: 2500,
  status: 'confirmed',
};
const movement: Row = {
  ...meta(testId(102)),
  variant_id: ID.variant,
  location_id: ID.atelie,
  qty: -1,
  type: 'sale',
};

async function seed(db: SqlConnection): Promise<void> {
  await insert(db, 'materials', { ...cadastro(ID.material), name: 'PLA Matte' });
  await insert(db, 'filaments', {
    ...cadastro(ID.filament),
    material_id: ID.material,
    brand: 'Multifila',
    color: 'Rainbow Lolipop',
    price_per_kg_cents: 16050,
  });
  await insert(db, 'products', { ...product, tags: '["articulado"]' });
  await insert(db, 'variants', {
    ...cadastro(ID.variant),
    product_id: ID.product,
    sku: 'BR001-RAINBOW',
    swatch: '["#FF85B2", "#7C3AED"]',
    filament_id: ID.filament,
    weight_mg: 16820,
    print_seconds: 5760,
    assembly_minutes: 2,
  });
  await insert(db, 'stock_locations', {
    ...cadastro(ID.atelie),
    type: 'warehouse',
    name: 'Ateliê',
  });
  await insert(db, 'events', {
    ...cadastro(ID.event),
    name: 'Feira de teste',
    starts_on: '2026-12-05',
    ends_on: '2026-12-06',
  });
  await insert(db, 'sales', {
    ...sale,
    id: ID.sale,
    short_code: 'V-A-0001',
    event_id: ID.event,
  });
  await insert(db, 'sale_items', {
    ...meta(ID.saleItem),
    sale_id: ID.sale,
    variant_id: ID.variant,
    qty: 1,
    unit_price_cents_snapshot: 3000,
    unit_cost_micro_snapshot: 3981210,
  });
  await insert(db, 'payments', { ...cashPayment, id: ID.payment });
  await insert(db, 'payment_confirmations', { ...meta(ID.confirmation), payment_id: ID.payment });
  await insert(db, 'sale_voids', { ...meta(ID.saleVoid), sale_id: ID.sale, reason: 'teste' });
  await insert(db, 'cash_entries', {
    ...meta(ID.cash),
    type: 'fundo de troco',
    amount_cents: 10000,
  });
  await insert(db, 'stock_movements', { ...movement, id: ID.movement });
  await insert(db, 'outbox', {
    ...meta(ID.outbox),
    entity: 'sales',
    entity_id: ID.sale,
    op: 'insert',
    payload: '{"id":"x"}',
  });
}

describe.each(adapters)('esquema v1: $name', ({ open }) => {
  let db: SqlConnection;

  beforeEach(async () => {
    db = await open();
    await migrate(db);
    await seed(db);
  });

  afterEach(async () => {
    await db.close();
  });

  it('tem todas as tabelas do CONTEXTO §6, todas STRICT', async () => {
    const tables = await db.query<{ name: string; strict: number }>(
      "SELECT name, strict FROM pragma_table_list WHERE schema = 'main' AND type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    expect(tables.map((t) => t.name)).toEqual(TABLES);
    expect(tables.filter((t) => t.strict !== 1)).toEqual([]);
  });

  it('sync_state tem uma linha só', async () => {
    expect(await db.query('SELECT id, checkpoint FROM sync_state')).toEqual([
      { id: 1, checkpoint: null },
    ]);
    await expect(db.execute('INSERT INTO sync_state (id) VALUES (2)')).rejects.toThrow(/CHECK/);
    expect(await db.execute('UPDATE sync_state SET checkpoint = ?', ['abc'])).toEqual({
      changes: 1,
    });
  });

  it.each(EVENT_TABLES)('%s não aceita UPDATE nem DELETE (append-only)', async (table) => {
    await expect(db.execute(`UPDATE ${table} SET created_at = created_at`)).rejects.toThrow(
      /append-only/,
    );
    await expect(db.execute(`DELETE FROM ${table}`)).rejects.toThrow(/append-only/);
    expect(await db.query(`SELECT count(*) AS n FROM ${table}`)).toEqual([{ n: 1 }]);
  });

  it('no outbox só sent_at, attempts, last_error, rejected_at e rejected_reason mudam (v4)', async () => {
    expect(
      await db.execute('UPDATE outbox SET attempts = attempts + 1, last_error = ? WHERE id = ?', [
        'offline',
        ID.outbox,
      ]),
    ).toEqual({ changes: 1 });
    expect(await db.execute('UPDATE outbox SET sent_at = ? WHERE id = ?', [T0, ID.outbox])).toEqual(
      { changes: 1 },
    );
    await expect(db.execute('UPDATE outbox SET payload = ?', ['{}'])).rejects.toThrow(
      /append-only/,
    );
    await expect(db.execute('UPDATE outbox SET op = ?', ['update'])).rejects.toThrow(/append-only/);
    expect(
      await db.execute('UPDATE outbox SET rejected_at = ?, rejected_reason = ? WHERE id = ?', [
        T0,
        'conflict',
        ID.outbox,
      ]),
    ).toEqual({ changes: 1 });
    // As demais colunas continuam travadas, inclusive a base gravada na edição (pedido do dono).
    const locked: [column: string, value: string][] = [
      ['id', testId(99)],
      ['device_id', testId(98)],
      ['entity', 'sales'],
      ['entity_id', testId(97)],
      ['created_at', T0],
      ['base_server_updated_at', T0],
    ];
    for (const [column, value] of locked) {
      await expect(db.execute(`UPDATE outbox SET ${column} = ?`, [value])).rejects.toThrow(
        /append-only/,
      );
    }
    await expect(db.execute('DELETE FROM outbox')).rejects.toThrow(/append-only/);
  });

  it('cadastro aceita UPDATE e soft delete libera o código para reuso', async () => {
    expect(
      await db.execute('UPDATE products SET deleted_at = ?, updated_at = ? WHERE id = ?', [
        T0,
        T0,
        ID.product,
      ]),
    ).toEqual({ changes: 1 });
    await insert(db, 'products', { ...product, id: testId(200) });
    await expect(insert(db, 'products', { ...product, id: testId(201) })).rejects.toThrow(/UNIQUE/);
  });

  it('estoque: qty 0, tipo desconhecido e ajuste/perda sem motivo são recusados', async () => {
    await expect(insert(db, 'stock_movements', { ...movement, qty: 0 })).rejects.toThrow(/CHECK/);
    await expect(insert(db, 'stock_movements', { ...movement, type: 'gift' })).rejects.toThrow(
      /CHECK/,
    );
    await expect(insert(db, 'stock_movements', { ...movement, type: 'adjust' })).rejects.toThrow(
      /CHECK/,
    );
    await expect(
      insert(db, 'stock_movements', { ...movement, type: 'loss', reason: '   ' }),
    ).rejects.toThrow(/CHECK/);
    await insert(db, 'stock_movements', { ...movement, type: 'loss', reason: 'quebrou na mala' });
    await expect(
      insert(db, 'stock_movements', { ...movement, id: testId(103), location_id: testId(999) }),
    ).rejects.toThrow(/FOREIGN KEY/);
  });

  it('venda: total = subtotal − desconto, short_code único e no formato V-A-0042', async () => {
    await insert(db, 'sales', sale);
    await expect(
      insert(db, 'sales', { ...sale, id: testId(110), short_code: 'V-A-0101', total_cents: 3000 }),
    ).rejects.toThrow(/CHECK/);
    await expect(insert(db, 'sales', { ...sale, id: testId(111) })).rejects.toThrow(/UNIQUE/);
    await expect(
      insert(db, 'sales', { ...sale, id: testId(112), short_code: 'VA0042' }),
    ).rejects.toThrow(/CHECK/);
    await expect(
      insert(db, 'sale_items', {
        ...meta(testId(113)),
        sale_id: testId(999),
        variant_id: ID.variant,
        qty: 1,
        unit_price_cents_snapshot: 1,
        unit_cost_micro_snapshot: 1,
      }),
    ).rejects.toThrow(/FOREIGN KEY/);
  });

  it('pagamento: troco só em dinheiro e sempre recebido − valor', async () => {
    await insert(db, 'payments', cashPayment);
    const next = { ...cashPayment, id: testId(120) };
    await expect(insert(db, 'payments', { ...next, change_cents: 2000 })).rejects.toThrow(/CHECK/);
    await expect(
      insert(db, 'payments', { ...next, received_cents: 1000, change_cents: -1500 }),
    ).rejects.toThrow(/CHECK/);
    await expect(
      insert(db, 'payments', { ...next, received_cents: null, change_cents: null }),
    ).rejects.toThrow(/CHECK/);
    await expect(insert(db, 'payments', { ...next, method: 'pix_static' })).rejects.toThrow(
      /CHECK/,
    );
    await insert(db, 'payments', {
      ...next,
      method: 'pix_static',
      received_cents: null,
      change_cents: null,
      status: 'pending_confirmation',
    });
    await expect(
      insert(db, 'payments', { ...next, id: testId(121), method: 'cheque' }),
    ).rejects.toThrow(/CHECK/);
  });

  it('cadastro: JSON inválido, nome curto longo e texto em coluna de dinheiro são recusados', async () => {
    const other = { ...product, id: testId(130), code: 'BR002' };
    await expect(insert(db, 'products', { ...other, tags: '{oops' })).rejects.toThrow(/CHECK/);
    await expect(insert(db, 'products', { ...other, tags: '{}' })).rejects.toThrow(/CHECK/);
    await expect(insert(db, 'products', { ...other, short_name: 'x'.repeat(23) })).rejects.toThrow(
      /CHECK/,
    );
    await expect(insert(db, 'products', { ...other, status: 'deleted' })).rejects.toThrow(/CHECK/);
    await expect(insert(db, 'products', { ...other, id: 'curto' })).rejects.toThrow(/CHECK/);
    await expect(
      insert(db, 'filaments', {
        ...cadastro(testId(131)),
        material_id: ID.material,
        brand: 'X',
        color: 'Y',
        price_per_kg_cents: '160,50',
      }),
    ).rejects.toThrow(/cannot store TEXT value in INTEGER column/);
  });

  it('local de estoque: feira exige evento e aparelho exige aparelho', async () => {
    await expect(
      insert(db, 'stock_locations', { ...cadastro(testId(140)), type: 'event', name: 'Feira' }),
    ).rejects.toThrow(/CHECK/);
    await insert(db, 'stock_locations', {
      ...cadastro(testId(141)),
      type: 'event',
      name: 'Feira',
      event_id: ID.event,
    });
    await expect(
      insert(db, 'stock_locations', {
        ...cadastro(testId(142)),
        type: 'warehouse',
        name: 'Ateliê 2',
        event_id: ID.event,
      }),
    ).rejects.toThrow(/CHECK/);
    await insert(db, 'devices', {
      ...cadastro(ID.device),
      name: 'Celular A',
      letter: 'A',
      role: 'owner',
    });
    await insert(db, 'stock_locations', {
      ...cadastro(testId(143)),
      type: 'device',
      name: 'Celular A',
      holder_device_id: ID.device,
    });
    await expect(
      insert(db, 'devices', { ...cadastro(testId(144)), name: 'B', letter: 'a', role: 'helper' }),
    ).rejects.toThrow(/CHECK/);
  });
});

describe.each(adapters)('esquema v2 (cartão débito/crédito, D-24): $name', ({ open }) => {
  let db: SqlConnection;

  beforeEach(async () => {
    db = await open();
    await migrate(db);
    await seed(db);
  });

  afterEach(async () => {
    await db.close();
  });

  const card: Row = {
    ...meta(testId(200)),
    sale_id: ID.sale,
    method: 'card_machine',
    amount_cents: 2500,
    status: 'confirmed',
  };

  it('cartão exige débito ou crédito', async () => {
    await expect(insert(db, 'payments', card)).rejects.toThrow(/card_type é obrigatório/);
    await expect(insert(db, 'payments', { ...card, card_type: 'pix' })).rejects.toThrow(/CHECK/);
    await insert(db, 'payments', { ...card, card_type: 'debit' });
    await insert(db, 'payments', { ...card, id: testId(201), card_type: 'credit' });
  });

  it('card_type só em cartão', async () => {
    await expect(
      insert(db, 'payments', { ...cashPayment, id: testId(202), card_type: 'debit' }),
    ).rejects.toThrow(/card_type é obrigatório/);
  });

  it('parcelas só no crédito', async () => {
    await expect(
      insert(db, 'payments', { ...card, card_type: 'debit', installments: 2 }),
    ).rejects.toThrow(/parcelas só no cartão de crédito/);
    await expect(
      insert(db, 'payments', {
        ...cashPayment,
        id: testId(203),
        installments: 1,
      }),
    ).rejects.toThrow(/parcelas só no cartão de crédito/);
    await insert(db, 'payments', { ...card, card_type: 'credit', installments: 3 });
  });
});

describe.each(adapters)('esquema v5 (foto do produto, D-42): $name', ({ open }) => {
  let db: SqlConnection;

  beforeEach(async () => {
    db = await open();
    await migrate(db);
    await seed(db);
  });

  afterEach(async () => {
    await db.close();
  });

  const photo: Row = {
    product_id: ID.product,
    data_url: 'data:image/webp;base64,UklGRg==',
    bytes: 6,
    created_at: T0,
    updated_at: T0,
  };

  it('uma foto WebP por produto existente', async () => {
    await insert(db, 'product_photos', photo);
    await expect(insert(db, 'product_photos', photo)).rejects.toThrow(/UNIQUE|PRIMARY KEY/);
    await expect(
      insert(db, 'product_photos', { ...photo, product_id: testId(777) }),
    ).rejects.toThrow(/FOREIGN KEY/);
  });

  it('recusa outro formato, tamanho zero e foto grande demais', async () => {
    await expect(
      insert(db, 'product_photos', { ...photo, data_url: 'data:image/png;base64,AAAA' }),
    ).rejects.toThrow(/CHECK/);
    await expect(insert(db, 'product_photos', { ...photo, bytes: 0 })).rejects.toThrow(/CHECK/);
    await expect(
      insert(db, 'product_photos', {
        ...photo,
        data_url: `data:image/webp;base64,${'A'.repeat(80_001)}`,
      }),
    ).rejects.toThrow(/CHECK/);
  });

  it('é cadastro local: trocar e tirar a foto', async () => {
    await insert(db, 'product_photos', photo);
    await db.execute('UPDATE product_photos SET bytes = ? WHERE product_id = ?', [9, ID.product]);
    await db.execute('DELETE FROM product_photos WHERE product_id = ?', [ID.product]);
    expect(await db.query('SELECT * FROM product_photos')).toEqual([]);
  });
});
