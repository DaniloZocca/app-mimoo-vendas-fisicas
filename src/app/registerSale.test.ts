// Caso de uso registerSale (passo 1.4, D-24 e D-25) de ponta a ponta: composition root, repositórios
// e outbox de verdade, nos três adaptadores do Db. Catálogo = data/seed-exemplo.json (fictício).
// Custos esperados pelo §7.2 com os custos do seed (kWh R$ 0,88; 0,2 kWh/h; hora R$ 30):
// BR001-P 30 g a R$ 120/kg, 1,5 h, 5 min → 3.600.000 + 264.000 + 2.500.000 = 6.364.000 micro
// CH001 8 g a R$ 90/kg, 0,5 h, 2 min, argola 350.000 → 720.000 + 88.000 + 1.000.000 + 350.000 = 2.158.000
// MS001 2 g a R$ 100/kg, 600 s → 200.000 + 29.333 = 229.333
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Outbox } from '@/application/ports/Outbox';
import { registerSale, type RegisterSaleCommand } from '@/application/sales/registerSale';
import { ManualClock, SequentialIdGen } from '@/application/testing/fakes';
import { openBetterSqliteDb } from '@/infra/db/betterSqliteDb';
import { adapters } from '@/infra/db/testing/adapters';
import { createServices, type AppServices } from './services';

const T0 = '2026-12-03T12:00:00.000Z';
const EXAMPLE: unknown = JSON.parse(
  readFileSync(new URL('../../data/seed-exemplo.json', import.meta.url), 'utf8'),
);

describe.each(adapters)('registerSale: $name', ({ open }) => {
  let services: AppServices;
  let clock: ManualClock;
  let ids: Record<string, string>;
  let atelie: string;

  async function one<T extends object>(sql: string, params: (string | number)[] = []): Promise<T> {
    const rows = await services.db.query<T>(sql, params);
    const row = rows[0];
    if (row === undefined) throw new Error(`sem linha: ${sql}`);
    return row;
  }

  async function count(table: string): Promise<number> {
    return (await one<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)).n;
  }

  async function balance(sku: string, locationId = atelie): Promise<number> {
    return services.stock.balance(services.db, ids[sku] ?? 'x', locationId);
  }

  function sku(name: string): string {
    const id = ids[name];
    if (id === undefined) throw new Error(`SKU ${name} não está no seed`);
    return id;
  }

  /** Estado que uma venda recusada não pode mudar. */
  async function snapshot(): Promise<number[]> {
    return [
      await count('sales'),
      await count('sale_items'),
      await count('payments'),
      await count('stock_movements'),
      await count('outbox'),
      (await one<{ n: number }>('SELECT last_sale_seq AS n FROM devices')).n,
    ];
  }

  beforeEach(async () => {
    clock = new ManualClock(T0);
    services = await createServices(await open(), { clock, idGen: new SequentialIdGen() });
    expect(await services.importSeed(EXAMPLE)).toMatchObject({ ok: true });
    clock.advance(60_000);
    const rows = await services.db.query<{ sku: string; id: string }>(
      'SELECT sku, id FROM variants',
    );
    ids = Object.fromEntries(rows.map((r) => [r.sku, r.id]));
    atelie = (await one<{ id: string }>("SELECT id FROM stock_locations WHERE type = 'warehouse'"))
      .id;
  });

  afterEach(async () => {
    await services.close();
  });

  it('venda em dinheiro com troco: uma transação grava venda, snapshot, pagamento, baixa e outbox', async () => {
    const outboxBefore = await count('outbox');
    const result = await services.registerSale({
      items: [
        { kind: 'variant', variantId: sku('BR001-P-SILKTRI'), qty: 2 },
        { kind: 'variant', variantId: sku('CH001'), qty: 1 },
      ],
      discountCents: 500,
      discountReason: '  cliente fiel ',
      customerOrigin: 'Instagram',
      payments: [{ method: 'cash', amountCents: 6000, receivedCents: 10000 }],
    });
    expect(result).toEqual({
      ok: true,
      sale: {
        saleId: expect.any(String) as string,
        shortCode: 'V-A-0001',
        totalCents: 6000,
        changeCents: 4000,
        divergentVariantIds: [],
      },
    });
    if (!result.ok) return;
    const saleId = result.sale.saleId;

    expect(await services.db.query('SELECT * FROM sales')).toEqual([
      {
        id: saleId,
        device_id: services.device.id,
        short_code: 'V-A-0001',
        event_id: null,
        customer_origin: 'Instagram',
        subtotal_cents: 6500,
        discount_cents: 500,
        total_cents: 6000,
        discount_reason: 'cliente fiel',
        created_at: '2026-12-03T12:01:00.000Z',
      },
    ]);
    expect(
      await services.db.query(
        'SELECT variant_id, bundle_id, qty, unit_price_cents_snapshot, unit_cost_micro_snapshot, ' +
          'discount_cents FROM sale_items WHERE sale_id = ? ORDER BY id',
        [saleId],
      ),
    ).toEqual([
      {
        variant_id: sku('BR001-P-SILKTRI'),
        bundle_id: null,
        qty: 2,
        unit_price_cents_snapshot: 2500,
        unit_cost_micro_snapshot: 6364000,
        discount_cents: 0,
      },
      {
        variant_id: sku('CH001'),
        bundle_id: null,
        qty: 1,
        unit_price_cents_snapshot: 1500,
        unit_cost_micro_snapshot: 2158000,
        discount_cents: 0,
      },
    ]);
    expect(
      await services.db.query(
        'SELECT method, amount_cents, received_cents, change_cents, card_type, status FROM payments',
      ),
    ).toEqual([
      {
        method: 'cash',
        amount_cents: 6000,
        received_cents: 10000,
        change_cents: 4000,
        card_type: null,
        status: 'confirmed',
      },
    ]);
    expect(
      await services.db.query(
        "SELECT variant_id, location_id, qty, ref_type, ref_id, reason FROM stock_movements WHERE type = 'sale' ORDER BY id",
      ),
    ).toEqual([
      {
        variant_id: sku('BR001-P-SILKTRI'),
        location_id: atelie,
        qty: -2,
        ref_type: 'sale',
        ref_id: saleId,
        reason: null,
      },
      {
        variant_id: sku('CH001'),
        location_id: atelie,
        qty: -1,
        ref_type: 'sale',
        ref_id: saleId,
        reason: null,
      },
    ]);
    expect(await balance('BR001-P-SILKTRI')).toBe(4);
    expect(await balance('CH001')).toBe(11);
    expect(
      await one('SELECT last_sale_seq, updated_at FROM devices WHERE id = ?', [services.device.id]),
    ).toEqual({ last_sale_seq: 1, updated_at: '2026-12-03T12:01:00.000Z' });

    // devices (update) + sales + 2 itens + 1 pagamento + 2 movimentações
    expect(await count('outbox')).toBe(outboxBefore + 7);
    const outbox = await services.db.query<{ entity: string; op: string; payload: string }>(
      'SELECT entity, op, payload FROM outbox ORDER BY id DESC LIMIT 7',
    );
    expect(outbox.map((o) => `${o.op} ${o.entity}`).sort()).toEqual([
      'insert payments',
      'insert sale_items',
      'insert sale_items',
      'insert sales',
      'insert stock_movements',
      'insert stock_movements',
      'update devices',
    ]);
    const devicePayload = outbox.find((o) => o.entity === 'devices')?.payload ?? '';
    expect(JSON.parse(devicePayload)).toEqual({
      id: services.device.id,
      last_sale_seq: 1,
      updated_at: '2026-12-03T12:01:00.000Z',
    });
  });

  it('short_code segue a sequência do aparelho', async () => {
    const cmd: RegisterSaleCommand = {
      items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
      payments: [{ method: 'cash', amountCents: 500 }],
    };
    const codes = [];
    for (let i = 0; i < 3; i += 1) {
      const result = await services.registerSale(cmd);
      codes.push(result.ok ? result.sale.shortCode : result.error);
    }
    expect(codes).toEqual(['V-A-0001', 'V-A-0002', 'V-A-0003']);
  });

  it('id da venda vindo da tela vira o id da venda gravada', async () => {
    const saleId = '01JEZZZZZZZZZZZZZZZZZZZZZ1';
    const result = await services.registerSale({
      saleId,
      items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
      payments: [{ method: 'cash', amountCents: 500 }],
    });
    expect(result).toMatchObject({ ok: true, sale: { saleId, shortCode: 'V-A-0001' } });
    expect(await services.db.query('SELECT id FROM sales')).toEqual([{ id: saleId }]);
  });

  it('mesmo id de novo (toque duplo no Concluir) é recusado sem criar outra venda', async () => {
    const cmd: RegisterSaleCommand = {
      saleId: '01JEZZZZZZZZZZZZZZZZZZZZZ2',
      items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
      payments: [{ method: 'cash', amountCents: 500 }],
    };
    expect(await services.registerSale(cmd)).toMatchObject({ ok: true });
    const before = await snapshot();
    const stockBefore = await balance('MS001');
    expect(await services.registerSale(cmd)).toEqual({
      ok: false,
      error: 'sale_already_registered',
      saleId: '01JEZZZZZZZZZZZZZZZZZZZZZ2',
      shortCode: 'V-A-0001',
    });
    expect(await snapshot()).toEqual(before);
    expect(await balance('MS001')).toBe(stockBefore);
  });

  it('dois Concluir ao mesmo tempo com o mesmo id: um grava, o outro é recusado', async () => {
    const cmd: RegisterSaleCommand = {
      saleId: '01JEZZZZZZZZZZZZZZZZZZZZZ3',
      items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
      payments: [{ method: 'cash', amountCents: 500 }],
    };
    const results = await Promise.all([services.registerSale(cmd), services.registerSale(cmd)]);
    expect(results.map((r) => (r.ok ? 'ok' : r.error)).sort()).toEqual([
      'ok',
      'sale_already_registered',
    ]);
    expect(await count('sales')).toBe(1);
    expect(await count('payments')).toBe(1);
    expect(
      (await one<{ n: number }>("SELECT count(*) AS n FROM stock_movements WHERE type = 'sale'")).n,
    ).toBe(1);
  });

  it('dividido: Pix nasce a conferir, cartão de crédito parcelado confirmado, conta e NSU gravados', async () => {
    const result = await services.registerSale({
      items: [{ kind: 'variant', variantId: sku('BR001-G-SILKTRI'), qty: 2 }],
      payments: [
        { method: 'pix_static', amountCents: 4000, bankAccount: 'Nubank PJ' },
        {
          method: 'card_machine',
          amountCents: 5000,
          cardType: 'credit',
          installments: 2,
          cardBrand: 'Visa',
          externalRef: '123456',
          bankAccount: '',
        },
      ],
    });
    expect(result).toMatchObject({ ok: true, sale: { totalCents: 9000, changeCents: 0 } });
    expect(
      await services.db.query(
        'SELECT method, amount_cents, received_cents, change_cents, bank_account, card_type, ' +
          'card_brand, installments, external_ref, status FROM payments ORDER BY id',
      ),
    ).toEqual([
      {
        method: 'pix_static',
        amount_cents: 4000,
        received_cents: null,
        change_cents: null,
        bank_account: 'Nubank PJ',
        card_type: null,
        card_brand: null,
        installments: null,
        external_ref: null,
        status: 'pending_confirmation',
      },
      {
        method: 'card_machine',
        amount_cents: 5000,
        received_cents: null,
        change_cents: null,
        bank_account: null,
        card_type: 'credit',
        card_brand: 'Visa',
        installments: 2,
        external_ref: '123456',
        status: 'confirmed',
      },
    ]);
  });

  it('total zero (100% de desconto) não tem pagamento', async () => {
    const result = await services.registerSale({
      items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
      discountCents: 500,
      payments: [],
    });
    expect(result).toMatchObject({ ok: true, sale: { totalCents: 0 } });
    expect(await count('payments')).toBe(0);
  });

  describe('recusas não gravam nada nem gastam número de venda', () => {
    const cases: [string, () => RegisterSaleCommand, () => object][] = [
      ['carrinho vazio', () => ({ items: [], payments: [] }), () => ({ error: 'empty_cart' })],
      [
        'sem saldo',
        () => ({
          items: [{ kind: 'variant', variantId: sku('BR002-BRANCO'), qty: 2 }],
          payments: [{ method: 'cash', amountCents: 4000 }],
        }),
        () => ({ error: 'insufficient_stock', variantIds: [sku('BR002-BRANCO')] }),
      ],
      [
        'saldo somado entre linhas da mesma variante',
        () => ({
          items: [
            { kind: 'variant', variantId: sku('BR001-G-SILKTRI'), qty: 2 },
            { kind: 'variant', variantId: sku('BR001-G-SILKTRI'), qty: 1 },
          ],
          payments: [{ method: 'cash', amountCents: 13500 }],
        }),
        () => ({ error: 'insufficient_stock' }),
      ],
      [
        'variante sem preço',
        () => ({
          items: [{ kind: 'variant', variantId: sku('DC001'), qty: 1 }],
          payments: [],
        }),
        () => ({ error: 'no_price', variantId: sku('DC001') }),
      ],
      [
        'variante inexistente',
        () => ({
          items: [{ kind: 'variant', variantId: '01JE9999999999999999999999', qty: 1 }],
          payments: [],
        }),
        () => ({ error: 'variant_unavailable' }),
      ],
      [
        'kit inexistente',
        () => ({
          items: [{ kind: 'bundle', bundleId: '01JE9999999999999999999999', qty: 1 }],
          payments: [],
        }),
        () => ({ error: 'bundle_unavailable' }),
      ],
      [
        'pagamento não fecha o total',
        () => ({
          items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
          payments: [{ method: 'pix_static', amountCents: 400 }],
        }),
        () => ({ error: 'payments_mismatch' }),
      ],
      [
        'dinheiro recebido a menos',
        () => ({
          items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
          payments: [{ method: 'cash', amountCents: 500, receivedCents: 200 }],
        }),
        () => ({ error: 'cash_received_short', index: 0 }),
      ],
      [
        'cartão sem débito/crédito',
        () => ({
          items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
          payments: [{ method: 'card_machine', amountCents: 500 }],
        }),
        () => ({ error: 'card_type_required', index: 0 }),
      ],
      [
        'desconto maior que o subtotal',
        () => ({
          items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
          discountCents: 501,
          payments: [],
        }),
        () => ({ error: 'discount_exceeds_subtotal' }),
      ],
      [
        'feira que não está aberta',
        () => ({
          items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
          eventId: '01JE9999999999999999999999',
          payments: [{ method: 'cash', amountCents: 500 }],
        }),
        () => ({ error: 'event_not_open' }),
      ],
    ];

    it.each(cases)('%s', async (_name, cmd, expected) => {
      const before = await snapshot();
      expect(await services.registerSale(cmd())).toMatchObject({ ok: false, ...expected() });
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('"vender mesmo assim" (D-26)', () => {
    const cmd = (): RegisterSaleCommand => ({
      items: [{ kind: 'variant', variantId: sku('BR002-BRANCO'), qty: 3 }],
      payments: [{ method: 'cash', amountCents: 6000 }],
      sellAnyway: true,
    });

    it('com o "sim": vende, marca a divergência na movimentação e o saldo fica negativo', async () => {
      const result = await services.registerSale(cmd());
      expect(result).toMatchObject({
        ok: true,
        sale: { divergentVariantIds: [sku('BR002-BRANCO')] },
      });
      expect(await one("SELECT qty, reason FROM stock_movements WHERE type = 'sale'")).toEqual({
        qty: -3,
        reason: 'Vendido sem saldo',
      });
      expect(await balance('BR002-BRANCO')).toBe(-2);
    });

    it('com saldo, o sinal não marca divergência', async () => {
      const result = await services.registerSale({
        ...cmd(),
        items: [{ kind: 'variant', variantId: sku('BR002-ROSA'), qty: 3 }],
      });
      expect(result).toMatchObject({ ok: true, sale: { divergentVariantIds: [] } });
      expect(await one("SELECT reason FROM stock_movements WHERE type = 'sale'")).toEqual({
        reason: null,
      });
    });

    it('ajudante também vende com o "sim" do aviso (D-26)', async () => {
      await services.db.execute("UPDATE devices SET role = 'helper'");
      expect(await services.registerSale(cmd())).toMatchObject({
        ok: true,
        sale: { divergentVariantIds: [sku('BR002-BRANCO')] },
      });
    });

    it('sem o "sim" do aviso: sem saldo continua recusado e nada é gravado', async () => {
      const before = await snapshot();
      const withoutSignal = { ...cmd(), sellAnyway: false };
      expect(await services.registerSale(withoutSignal)).toMatchObject({
        ok: false,
        error: 'insufficient_stock',
      });
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('kit (D-25)', () => {
    const KIT = '01JK0000000000000000000001';

    beforeEach(async () => {
      const meta = [services.device.id, T0, T0];
      await services.db.execute(
        'INSERT INTO bundles (id, device_id, created_at, updated_at, name, price_cents) VALUES (?, ?, ?, ?, ?, ?)',
        [KIT, ...meta, 'Kit exemplo', 3500],
      );
      for (const [n, name] of ['BR001-P-SILKTRI', 'CH001', 'MS001'].entries()) {
        await services.db.execute(
          'INSERT INTO bundle_items (id, device_id, created_at, updated_at, bundle_id, variant_id, qty) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [`01JK000000000000000000010${String(n)}`, ...meta, KIT, sku(name), 1],
        );
      }
    });

    it('um item por componente com preço cheio e o rateio no desconto; soma = preço do kit', async () => {
      // 3500 em 2500/1500/500 → partes 1946/1166/388 → rateio 554/334/112
      const result = await services.registerSale({
        items: [
          { kind: 'bundle', bundleId: KIT, qty: 1 },
          { kind: 'variant', variantId: sku('MS001'), qty: 1 },
        ],
        payments: [{ method: 'cash', amountCents: 4000 }],
      });
      expect(result).toMatchObject({ ok: true, sale: { totalCents: 4000 } });
      expect(
        await services.db.query(
          'SELECT variant_id, bundle_id, qty, unit_price_cents_snapshot AS price, ' +
            'unit_cost_micro_snapshot AS cost, discount_cents FROM sale_items ORDER BY id',
        ),
      ).toEqual([
        {
          variant_id: sku('BR001-P-SILKTRI'),
          bundle_id: KIT,
          qty: 1,
          price: 2500,
          cost: 6364000,
          discount_cents: 554,
        },
        {
          variant_id: sku('CH001'),
          bundle_id: KIT,
          qty: 1,
          price: 1500,
          cost: 2158000,
          discount_cents: 334,
        },
        {
          variant_id: sku('MS001'),
          bundle_id: KIT,
          qty: 1,
          price: 500,
          cost: 229333,
          discount_cents: 112,
        },
        {
          variant_id: sku('MS001'),
          bundle_id: null,
          qty: 1,
          price: 500,
          cost: 229333,
          discount_cents: 0,
        },
      ]);
      // Relatório: rateio do kit separado pelo bundle_id, desconto concedido zero.
      expect(
        await one(
          'SELECT s.discount_cents + coalesce(sum(CASE WHEN i.bundle_id IS NULL THEN i.discount_cents END), 0) AS granted, ' +
            'coalesce(sum(CASE WHEN i.bundle_id IS NOT NULL THEN i.discount_cents END), 0) AS kit ' +
            'FROM sales s JOIN sale_items i ON i.sale_id = s.id GROUP BY s.id',
        ),
      ).toEqual({ granted: 0, kit: 1000 });
      // A baixa soma a mesma variante do kit e do item solto: uma movimentação de −2.
      expect(
        await one("SELECT qty FROM stock_movements WHERE type = 'sale' AND variant_id = ?", [
          sku('MS001'),
        ]),
      ).toEqual({ qty: -2 });
      expect(await balance('MS001')).toBe(18);
    });

    it('kit com componente sem saldo é recusado', async () => {
      const result = await services.registerSale({
        items: [{ kind: 'bundle', bundleId: KIT, qty: 13 }],
        payments: [{ method: 'cash', amountCents: 45500 }],
      });
      expect(result).toEqual({
        ok: false,
        error: 'insufficient_stock',
        variantIds: [sku('BR001-P-SILKTRI'), sku('CH001')],
      });
    });
  });

  it('feira aberta: a baixa sai do local da feira', async () => {
    const EVENT = '01JF0000000000000000000001';
    const LOCATION = '01JF0000000000000000000002';
    const meta = [services.device.id, T0, T0];
    await services.db.execute(
      'INSERT INTO events (id, device_id, created_at, updated_at, name, starts_on, ends_on, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [EVENT, ...meta, 'Feira de teste', '2026-12-05', '2026-12-06', 'open'],
    );
    await services.db.execute(
      "INSERT INTO stock_locations (id, device_id, created_at, updated_at, type, name, event_id) VALUES (?, ?, ?, ?, 'event', ?, ?)",
      [LOCATION, ...meta, 'Feira de teste', EVENT],
    );
    await services.db.execute(
      "INSERT INTO stock_movements (id, device_id, created_at, variant_id, location_id, qty, type) VALUES (?, ?, ?, ?, ?, 3, 'allocate_in')",
      ['01JF0000000000000000000003', services.device.id, T0, sku('MS001'), LOCATION],
    );
    const result = await services.registerSale({
      items: [{ kind: 'variant', variantId: sku('MS001'), qty: 2 }],
      eventId: EVENT,
      payments: [{ method: 'cash', amountCents: 1000 }],
    });
    expect(result).toMatchObject({ ok: true });
    expect(await balance('MS001', LOCATION)).toBe(1);
    expect(await balance('MS001')).toBe(20);
    expect(await one('SELECT event_id FROM sales')).toEqual({ event_id: EVENT });
  });

  it('falha no meio da gravação desfaz tudo e não gasta o número da venda', async () => {
    const failing: Outbox = {
      async enqueue(op, tx) {
        if (op.entity === 'payments') throw new Error('disco cheio');
        await services.outbox.enqueue(op, tx);
      },
    };
    const deps = {
      db: services.db,
      clock,
      idGen: services.idGen,
      outbox: failing,
      catalog: services.catalog,
      stock: services.stock,
      sales: services.sales,
      devices: services.devices,
      settings: services.settings,
      deviceId: services.device.id,
    };
    const cmd: RegisterSaleCommand = {
      items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
      payments: [{ method: 'cash', amountCents: 500 }],
    };
    const before = await snapshot();
    await expect(registerSale(deps, cmd)).rejects.toThrow('disco cheio');
    expect(await snapshot()).toEqual(before);
    expect(await services.registerSale(cmd)).toMatchObject({
      ok: true,
      sale: { shortCode: 'V-A-0001' },
    });
  });
});

describe('registerSale sem catálogo', () => {
  it('sem Ateliê (seed não importado) a venda é recusada', async () => {
    const services = await createServices(openBetterSqliteDb(), {
      clock: new ManualClock(T0),
      idGen: new SequentialIdGen(),
    });
    expect(
      await services.registerSale({
        items: [{ kind: 'variant', variantId: '01JE9999999999999999999999', qty: 1 }],
        payments: [],
      }),
    ).toEqual({ ok: false, error: 'no_warehouse' });
    await services.close();
  });
});
