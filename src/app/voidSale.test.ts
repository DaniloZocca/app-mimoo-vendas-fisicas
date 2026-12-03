// Estorno (passo 1.7) e histórico de vendas de ponta a ponta: composition root, repositórios e
// outbox de verdade, nos três adaptadores do Db. Catálogo = data/seed-exemplo.json (fictício).
// Relógio em São Paulo (−180): "vendas do dia" é o dia local, não o dia UTC (pedido do dono).
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Outbox } from '@/application/ports/Outbox';
import type { RegisterSaleCommand } from '@/application/sales/registerSale';
import { voidSale } from '@/application/sales/voidSale';
import { ManualClock, SequentialIdGen } from '@/application/testing/fakes';
import { adapters } from '@/infra/db/testing/adapters';
import { createServices, type AppServices } from './services';

const SP = -180;
/** 03/12 às 09:00 em São Paulo. */
const T0 = '2026-12-03T12:00:00.000Z';
const EXAMPLE: unknown = JSON.parse(
  readFileSync(new URL('../../data/seed-exemplo.json', import.meta.url), 'utf8'),
);

describe.each(adapters)('voidSale e histórico: $name', ({ open }) => {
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

  function sku(name: string): string {
    const id = ids[name];
    if (id === undefined) throw new Error(`SKU ${name} não está no seed`);
    return id;
  }

  async function balance(name: string): Promise<number> {
    return services.stock.balance(services.db, sku(name), atelie);
  }

  async function snapshot(): Promise<number[]> {
    return [
      await count('sales'),
      await count('sale_voids'),
      await count('stock_movements'),
      await count('outbox'),
    ];
  }

  async function sell(cmd: Omit<RegisterSaleCommand, 'payments'> & Partial<RegisterSaleCommand>) {
    const result = await services.registerSale({
      payments: [{ method: 'cash', amountCents: 500 }],
      ...cmd,
    });
    if (!result.ok) throw new Error(`venda recusada: ${result.error}`);
    return result.sale;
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
    atelie = (await one<{ id: string }>("SELECT id FROM stock_locations WHERE type = 'warehouse'"))
      .id;
  });

  afterEach(async () => {
    await services.close();
  });

  describe('voidSale', () => {
    it('grava o estorno, devolve o estoque ao mesmo local e não altera a venda', async () => {
      const sale = await sell({
        items: [
          { kind: 'variant', variantId: sku('BR001-P-SILKTRI'), qty: 2 },
          { kind: 'variant', variantId: sku('MS001'), qty: 1 },
        ],
        payments: [{ method: 'cash', amountCents: 5500 }],
      });
      expect(await balance('BR001-P-SILKTRI')).toBe(4);
      const saleBefore = await services.db.query('SELECT * FROM sales');
      const outboxBefore = await count('outbox');
      clock.advance(3000);

      const result = await services.voidSale({ saleId: sale.saleId, reason: ' Cliente desistiu ' });
      expect(result).toEqual({
        ok: true,
        voidId: expect.any(String) as string,
        shortCode: 'V-A-0001',
      });
      if (!result.ok) return;

      expect(await services.db.query('SELECT * FROM sale_voids')).toEqual([
        {
          id: result.voidId,
          device_id: services.device.id,
          sale_id: sale.saleId,
          reason: 'Cliente desistiu',
          created_at: '2026-12-03T12:01:03.000Z',
        },
      ]);
      expect(
        await services.db.query(
          'SELECT variant_id, location_id, qty, ref_type, ref_id, reason FROM stock_movements ' +
            "WHERE type = 'sale_void' ORDER BY variant_id",
        ),
      ).toEqual(
        [
          { variant_id: sku('BR001-P-SILKTRI'), qty: 2 },
          { variant_id: sku('MS001'), qty: 1 },
        ]
          .sort((a, b) => a.variant_id.localeCompare(b.variant_id))
          .map((m) => ({
            ...m,
            location_id: atelie,
            ref_type: 'sale_void',
            ref_id: result.voidId,
            reason: 'Cliente desistiu',
          })),
      );
      expect(await balance('BR001-P-SILKTRI')).toBe(6);
      expect(await services.db.query('SELECT * FROM sales')).toEqual(saleBefore);
      expect(await count('payments')).toBe(1);
      // outbox: o estorno + uma movimentação por variante
      expect(
        await services.db.query('SELECT entity, op FROM outbox ORDER BY rowid LIMIT -1 OFFSET ?', [
          outboxBefore,
        ]),
      ).toEqual([
        { entity: 'sale_voids', op: 'insert' },
        { entity: 'stock_movements', op: 'insert' },
        { entity: 'stock_movements', op: 'insert' },
      ]);
    });

    it('estornar de novo (toque duplo) é recusado sem gravar nada', async () => {
      const sale = await sell({ items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }] });
      expect(
        await services.voidSale({ saleId: sale.saleId, reason: 'Desfeita pelo operador' }),
      ).toMatchObject({ ok: true });
      const before = await snapshot();
      expect(await services.voidSale({ saleId: sale.saleId, reason: 'Outro motivo' })).toEqual({
        ok: false,
        error: 'sale_already_voided',
        shortCode: 'V-A-0001',
      });
      expect(await snapshot()).toEqual(before);
      expect(await balance('MS001')).toBe(20);
    });

    it('dois estornos ao mesmo tempo: um grava, o outro é recusado', async () => {
      const sale = await sell({ items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }] });
      const results = await Promise.all([
        services.voidSale({ saleId: sale.saleId, reason: 'a' }),
        services.voidSale({ saleId: sale.saleId, reason: 'b' }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await count('sale_voids')).toBe(1);
      expect(await balance('MS001')).toBe(20);
    });

    it('o banco recusa um segundo estorno da mesma venda (sale_voids.sale_id UNIQUE)', async () => {
      const sale = await sell({ items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }] });
      const insert = (id: string) =>
        services.db.execute(
          'INSERT INTO sale_voids (id, device_id, sale_id, reason, created_at) VALUES (?, ?, ?, ?, ?)',
          [id, services.device.id, sale.saleId, 'x', T0],
        );
      await insert('01JV0000000000000000000001');
      await expect(insert('01JV0000000000000000000002')).rejects.toThrow(/UNIQUE/i);
    });

    it('o estorno é append-only: UPDATE e DELETE em sale_voids são bloqueados', async () => {
      const sale = await sell({ items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }] });
      await services.voidSale({ saleId: sale.saleId, reason: 'x' });
      await expect(services.db.execute("UPDATE sale_voids SET reason = 'y'")).rejects.toThrow(
        /append-only/,
      );
      await expect(services.db.execute('DELETE FROM sale_voids')).rejects.toThrow(/append-only/);
    });

    it.each([
      ['motivo vazio', '   ', 'reason_required'],
      ['motivo longo demais', 'x'.repeat(121), 'reason_too_long'],
    ])('%s é recusado sem gravar', async (_name, reason, error) => {
      const sale = await sell({ items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }] });
      const before = await snapshot();
      expect(await services.voidSale({ saleId: sale.saleId, reason })).toEqual({
        ok: false,
        error,
      });
      expect(await snapshot()).toEqual(before);
    });

    it('venda que não existe é recusada', async () => {
      expect(
        await services.voidSale({ saleId: '01JE9999999999999999999999', reason: 'x' }),
      ).toEqual({ ok: false, error: 'sale_not_found' });
    });

    it('venda sem saldo ("vender mesmo assim"): o estorno devolve e o saldo volta ao de antes', async () => {
      const sale = await sell({
        items: [{ kind: 'variant', variantId: sku('BR002-BRANCO'), qty: 3 }],
        payments: [{ method: 'cash', amountCents: 6000 }],
        sellAnyway: true,
      });
      expect(await balance('BR002-BRANCO')).toBe(-2);
      await services.voidSale({ saleId: sale.saleId, reason: 'Registrei errado' });
      expect(await balance('BR002-BRANCO')).toBe(1);
    });

    it('kit: devolve cada componente', async () => {
      const KIT = '01JK0000000000000000000001';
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
      const before = [
        await balance('BR001-P-SILKTRI'),
        await balance('CH001'),
        await balance('MS001'),
      ];
      const sale = await sell({
        items: [
          { kind: 'bundle', bundleId: KIT, qty: 1 },
          { kind: 'variant', variantId: sku('MS001'), qty: 1 },
        ],
        payments: [{ method: 'cash', amountCents: 4000 }],
      });
      expect(await services.voidSale({ saleId: sale.saleId, reason: 'x' })).toMatchObject({
        ok: true,
      });
      expect([
        await balance('BR001-P-SILKTRI'),
        await balance('CH001'),
        await balance('MS001'),
      ]).toEqual(before);
    });

    it('falha no meio da gravação desfaz tudo e o estorno pode ser feito depois', async () => {
      const sale = await sell({ items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }] });
      const failing: Outbox = {
        async enqueue(op, tx) {
          if (op.entity === 'stock_movements') throw new Error('disco cheio');
          await services.outbox.enqueue(op, tx);
        },
      };
      const before = await snapshot();
      await expect(
        voidSale(
          {
            db: services.db,
            clock,
            idGen: services.idGen,
            outbox: failing,
            sales: services.sales,
            stock: services.stock,
          },
          { saleId: sale.saleId, reason: 'x' },
        ),
      ).rejects.toThrow('disco cheio');
      expect(await snapshot()).toEqual(before);
      expect(await services.voidSale({ saleId: sale.saleId, reason: 'x' })).toMatchObject({
        ok: true,
      });
    });
  });

  describe('histórico (vendas do dia no fuso do aparelho)', () => {
    it('venda às 22:30 em São Paulo (01:30 UTC do dia seguinte) é do dia local', async () => {
      // 03/12 às 09:01 local
      const morning = await sell({ items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }] });
      // 03/12 às 22:30 local = 04/12 01:30 UTC
      clock.advance((13 * 60 + 29) * 60_000); // 12:01 UTC → 01:30 UTC do dia seguinte
      const night = await sell({
        items: [{ kind: 'variant', variantId: sku('CH001'), qty: 2 }],
        payments: [{ method: 'cash', amountCents: 3000 }],
      });

      const today = await services.loadSalesDay(0);
      expect(today.date).toBe('2026-12-03');
      expect(today.sales.map((s) => [s.shortCode, s.time, s.itemQty])).toEqual([
        [night.shortCode, '22:30', 2],
        [morning.shortCode, '09:01', 1],
      ]);
      expect(today).toMatchObject({ validCount: 2, totalCents: 3500, voidedCount: 0 });

      // 00:30 local de 04/12: as duas ficam em "ontem"
      clock.advance(2 * 3600_000);
      expect((await services.loadSalesDay(0)).sales).toEqual([]);
      const yesterday = await services.loadSalesDay(-1);
      expect(yesterday.date).toBe('2026-12-03');
      expect(yesterday.sales).toHaveLength(2);
    });

    it('venda estornada fica marcada, sai do total e o Pix dela sai do "a conferir"', async () => {
      const pix = await sell({
        items: [{ kind: 'variant', variantId: sku('CH001'), qty: 1 }],
        payments: [{ method: 'pix_static', amountCents: 1500, bankAccount: 'Nubank PJ' }],
      });
      const otherPix = await sell({
        items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
        payments: [{ method: 'pix_static', amountCents: 500 }],
      });
      await sell({
        items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
        payments: [{ method: 'card_machine', cardType: 'debit', amountCents: 500 }],
      });
      expect(await services.loadSalesDay(0)).toMatchObject({
        validCount: 3,
        totalCents: 2500,
        pixToCheckCount: 2,
        pixToCheckCents: 2000,
      });

      await services.voidSale({ saleId: pix.saleId, reason: 'Cliente desistiu' });
      const day = await services.loadSalesDay(0);
      expect(day).toMatchObject({
        validCount: 2,
        totalCents: 1000,
        voidedCount: 1,
        pixToCheckCount: 1,
        pixToCheckCents: 500,
      });
      const voided = day.sales.find((s) => s.id === pix.saleId);
      expect(voided).toMatchObject({
        voidReason: 'Cliente desistiu',
        payments: [{ method: 'pix_static', amountCents: 1500, toCheck: false }],
      });
      expect(day.sales.find((s) => s.id === otherPix.saleId)?.payments[0]?.toCheck).toBe(true);
    });

    it('Pix confirmado não está a conferir', async () => {
      const pix = await sell({
        items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
        payments: [{ method: 'pix_static', amountCents: 500 }],
      });
      const payment = await one<{ id: string }>('SELECT id FROM payments WHERE sale_id = ?', [
        pix.saleId,
      ]);
      await services.db.execute(
        'INSERT INTO payment_confirmations (id, device_id, payment_id, note, created_at) VALUES (?, ?, ?, ?, ?)',
        ['01JC0000000000000000000001', services.device.id, payment.id, null, T0],
      );
      expect(await services.loadSalesDay(0)).toMatchObject({ pixToCheckCount: 0 });
    });

    it('dia sem vendas e dia no futuro', async () => {
      expect(await services.loadSalesDay(-3)).toMatchObject({
        date: '2026-11-30',
        sales: [],
        validCount: 0,
        totalCents: 0,
      });
      await expect(services.loadSalesDay(1)).rejects.toThrow(RangeError);
    });

    it('detalhe: itens com nome e cor, pagamentos com troco e conta, e o estorno', async () => {
      const sale = await sell({
        items: [
          { kind: 'variant', variantId: sku('BR001-P-SILKTRI'), qty: 1, discountCents: 200 },
          { kind: 'variant', variantId: sku('MS001'), qty: 2 },
        ],
        discountCents: 300,
        discountReason: 'cliente fiel',
        payments: [
          { method: 'cash', amountCents: 2000, receivedCents: 5000 },
          { method: 'pix_static', amountCents: 1000, bankAccount: 'Nubank PJ' },
        ],
      });
      const detail = await services.loadSaleDetail(sale.saleId);
      expect(detail).toMatchObject({
        shortCode: 'V-A-0001',
        date: '2026-12-03',
        time: '09:01',
        subtotalCents: 3300,
        discountCents: 300,
        discountReason: 'cliente fiel',
        totalCents: 3000,
        voided: null,
        payments: [
          {
            method: 'cash',
            amountCents: 2000,
            receivedCents: 5000,
            changeCents: 3000,
            toCheck: false,
          },
          { method: 'pix_static', amountCents: 1000, bankAccount: 'Nubank PJ', toCheck: true },
        ],
      });
      expect(detail?.items).toHaveLength(2);
      expect(detail?.items.find((i) => i.sku === 'BR001-P-SILKTRI')).toMatchObject({
        qty: 1,
        unitPriceCents: 2500,
        discountCents: 200,
        size: 'P',
        inKit: false,
      });

      clock.advance(3600_000);
      await services.voidSale({ saleId: sale.saleId, reason: 'Peça com defeito' });
      expect(await services.loadSaleDetail(sale.saleId)).toMatchObject({
        voided: { reason: 'Peça com defeito', time: '10:01' },
        payments: [{ toCheck: false }, { toCheck: false }],
      });
    });

    it('detalhe de venda que não existe → null', async () => {
      expect(await services.loadSaleDetail('01JE9999999999999999999999')).toBeNull();
    });
  });
});
