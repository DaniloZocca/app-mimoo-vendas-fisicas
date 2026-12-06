// Feira (passo 1.8, D-30) de ponta a ponta: composition root, repositórios, migration v3 e outbox de
// verdade, nos três adaptadores do Db. Catálogo = data/seed-exemplo.json (fictício). Relógio em São
// Paulo (−180): "hoje" do painel é o dia local.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { OpenFairCommand } from '@/application/fair/openFair';
import type { RegisterSaleCommand } from '@/application/sales/registerSale';
import { ManualClock, SequentialIdGen } from '@/application/testing/fakes';
import { COUNT_ADJUST_REASON } from '@/domain/fair';
import { adapters } from '@/infra/db/testing/adapters';
import { createServices, type AppServices } from './services';

const SP = -180;
/** 05/12 (sábado) às 09:00 em São Paulo. */
const T0 = '2026-12-05T12:00:00.000Z';
const HOUR = 3_600_000;
const NAMES = {
  BR001: 'Polvo Articulado (exemplo)',
  BR002: 'Cobrinha Articulada (exemplo)',
  MS001: 'Palheta (exemplo)',
};
const EXAMPLE: unknown = JSON.parse(
  readFileSync(new URL('../../data/seed-exemplo.json', import.meta.url), 'utf8'),
);

describe.each(adapters)('feira: $name', ({ open }) => {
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

  async function snapshot(): Promise<number[]> {
    return Promise.all(
      ['events', 'stock_locations', 'stock_movements', 'cash_entries', 'outbox'].map(count),
    );
  }

  function sku(name: string): string {
    const id = ids[name];
    if (id === undefined) throw new Error(`SKU ${name} não está no seed`);
    return id;
  }

  async function atAtelie(name: string): Promise<number> {
    return services.stock.balance(services.db, sku(name), atelie);
  }

  const FAIR: OpenFairCommand = {
    name: 'AnimeCon',
    venue: 'Expo Center',
    city: 'São Paulo',
    startsOn: '2026-12-05',
    endsOn: '2026-12-06',
    boothCostCents: 3000,
    travelCostCents: 800,
    cashFundCents: 10000,
    take: [],
  };

  async function openWith(take: OpenFairCommand['take'], extra: Partial<OpenFairCommand> = {}) {
    const result = await services.openFair({ ...FAIR, ...extra, take });
    if (!result.ok) throw new Error(`feira recusada: ${result.error}`);
    return result.eventId;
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

  describe('openFair', () => {
    it('cria a feira aberta, o local dela, o fundo de troco e a alocação numa transação', async () => {
      const result = await services.openFair({
        ...FAIR,
        name: '  AnimeCon ',
        take: [
          { variantId: sku('BR001-P-SILKTRI'), qty: 4 },
          { variantId: sku('MS001'), qty: 10 },
          { variantId: sku('BR001-P-SILKTRI'), qty: 1 },
        ],
      });
      expect(result).toEqual({ ok: true, eventId: expect.any(String) as string, takenQty: 15 });
      if (!result.ok) return;

      expect(await services.db.query('SELECT * FROM events')).toEqual([
        {
          id: result.eventId,
          device_id: services.device.id,
          name: 'AnimeCon',
          venue: 'Expo Center',
          city: 'São Paulo',
          starts_on: '2026-12-05',
          ends_on: '2026-12-06',
          booth_cost_cents: 3000,
          travel_cost_cents: 800,
          status: 'open',
          created_at: '2026-12-05T12:01:00.000Z',
          updated_at: '2026-12-05T12:01:00.000Z',
          deleted_at: null,
        },
      ]);
      const location = await one<{ id: string; name: string; event_id: string }>(
        "SELECT id, name, event_id FROM stock_locations WHERE type = 'event'",
      );
      expect(location).toMatchObject({ name: 'Feira: AnimeCon', event_id: result.eventId });
      expect(
        await services.db.query('SELECT type, amount_cents, event_id FROM cash_entries'),
      ).toEqual([{ type: 'change_fund', amount_cents: 10000, event_id: result.eventId }]);

      // Pares saída/entrada com o mesmo ref_id; a mesma variante duas vezes vira uma linha só.
      const moves = await services.db.query<{
        variant_id: string;
        location_id: string;
        qty: number;
        type: string;
        ref_type: string;
        ref_id: string;
      }>(
        'SELECT variant_id, location_id, qty, type, ref_type, ref_id FROM stock_movements ' +
          "WHERE ref_type = 'allocation' ORDER BY rowid",
      );
      expect(moves.map((m) => [m.variant_id, m.location_id, m.qty, m.type])).toEqual([
        [sku('BR001-P-SILKTRI'), atelie, -5, 'allocate_out'],
        [sku('BR001-P-SILKTRI'), location.id, 5, 'allocate_in'],
        [sku('MS001'), atelie, -10, 'allocate_out'],
        [sku('MS001'), location.id, 10, 'allocate_in'],
      ]);
      expect(new Set(moves.map((m) => m.ref_id)).size).toBe(1);
      expect(await atAtelie('BR001-P-SILKTRI')).toBe(1);
      expect(await services.stock.balance(services.db, sku('MS001'), location.id)).toBe(10);

      expect(
        await services.db.query(
          "SELECT entity, op FROM outbox WHERE created_at >= '2026-12-05T12:01:00.000Z' ORDER BY rowid",
        ),
      ).toEqual([
        { entity: 'events', op: 'insert' },
        { entity: 'stock_locations', op: 'insert' },
        { entity: 'cash_entries', op: 'insert' },
        ...Array.from({ length: 4 }, () => ({ entity: 'stock_movements', op: 'insert' })),
      ]);
    });

    it('datas ausentes = hoje no fuso do aparelho; sem fundo de troco não grava cash_entries', async () => {
      // 05/12 às 23:30 em São Paulo = 06/12 02:30 UTC: a feira é do dia 05.
      clock.advance(14 * HOUR + 29 * 60_000);
      const result = await services.openFair({
        ...FAIR,
        startsOn: undefined,
        endsOn: undefined,
        cashFundCents: 0,
      });
      expect(result).toMatchObject({ ok: true, takenQty: 0 });
      expect(await services.db.query('SELECT starts_on, ends_on FROM events')).toEqual([
        { starts_on: '2026-12-05', ends_on: '2026-12-05' },
      ]);
      expect(await count('cash_entries')).toBe(0);
    });

    it('recusa sem gravar nada: dados inválidos, saldo insuficiente, quantidade inválida', async () => {
      const before = await snapshot();
      expect(await services.openFair({ ...FAIR, name: ' ' })).toEqual({
        ok: false,
        error: 'name_required',
      });
      expect(await services.openFair({ ...FAIR, endsOn: '2026-12-04' })).toEqual({
        ok: false,
        error: 'ends_before_starts',
      });
      expect(
        await services.openFair({
          ...FAIR,
          take: [
            { variantId: sku('BR001-G-SILKTRI'), qty: 3 },
            { variantId: sku('MS001'), qty: 1 },
            { variantId: sku('LT001'), qty: 1 },
          ],
        }),
      ).toEqual({
        ok: false,
        error: 'insufficient_stock',
        variantIds: [sku('BR001-G-SILKTRI'), sku('LT001')],
      });
      expect(
        await services.openFair({ ...FAIR, take: [{ variantId: sku('MS001'), qty: 0 }] }),
      ).toEqual({ ok: false, error: 'invalid_qty', variantId: sku('MS001') });
      expect(await snapshot()).toEqual(before);
    });

    it('uma feira aberta por vez (caso de uso e índice da migration v3)', async () => {
      await openWith([]);
      const before = await snapshot();
      expect(await services.openFair({ ...FAIR, name: 'Outra' })).toEqual({
        ok: false,
        error: 'fair_already_open',
        name: 'AnimeCon',
      });
      expect(await snapshot()).toEqual(before);
      await expect(
        services.db.execute(
          'INSERT INTO events (id, device_id, name, starts_on, ends_on, status, created_at, updated_at) ' +
            "VALUES (?, ?, 'Outra', '2026-12-05', '2026-12-05', 'open', ?, ?)",
          ['01JE9999999999999999999999', services.device.id, T0, T0],
        ),
      ).rejects.toThrow(/UNIQUE/);
    });
  });

  describe('venda durante a feira', () => {
    it('a grade e a baixa usam o local da feira; o registerSale recebe o id dela', async () => {
      const eventId = await openWith([{ variantId: sku('MS001'), qty: 3 }]);
      const grid = await services.loadSellGrid();
      expect(grid.locationName).toBe('AnimeCon');
      expect(grid.eventId).toBe(eventId);
      const palheta = grid.products.flatMap((p) => p.variants).find((v) => v.id === sku('MS001'));
      expect(palheta?.stock).toBe(3);
      expect(
        grid.products.flatMap((p) => p.variants).find((v) => v.id === sku('CH001'))?.stock,
      ).toBe(0);

      await sell({
        eventId,
        items: [{ kind: 'variant', variantId: sku('MS001'), qty: 2 }],
        payments: [{ method: 'cash', amountCents: 1000 }],
      });
      const after = await services.loadSellGrid();
      expect(
        after.products.flatMap((p) => p.variants).find((v) => v.id === sku('MS001'))?.stock,
      ).toBe(1);
      expect(await atAtelie('MS001')).toBe(17);
      expect(await one('SELECT event_id FROM sales')).toEqual({ event_id: eventId });
    });

    it('sem feira aberta a grade volta ao Ateliê', async () => {
      const grid = await services.loadSellGrid();
      expect(grid).toMatchObject({ locationName: 'Ateliê', eventId: null });
      expect(await services.loadOpenFair()).toBeNull();
    });
  });

  describe('takeStock', () => {
    it('leva mais no meio da feira; recusa feira fechada ou saldo insuficiente', async () => {
      const eventId = await openWith([{ variantId: sku('CH001'), qty: 2 }]);
      expect(await services.takeStock(eventId, [{ variantId: sku('CH001'), qty: 3 }])).toEqual({
        ok: true,
        takenQty: 3,
      });
      expect(await atAtelie('CH001')).toBe(7);
      const before = await snapshot();
      expect(await services.takeStock(eventId, [{ variantId: sku('CH001'), qty: 8 }])).toEqual({
        ok: false,
        error: 'insufficient_stock',
        variantIds: [sku('CH001')],
      });
      expect(await services.takeStock('01JE9999999999999999999999', [])).toEqual({
        ok: false,
        error: 'fair_not_open',
      });
      expect(await snapshot()).toEqual(before);

      const take = await services.loadTakeStock(eventId);
      const chaveiro = take.flatMap((p) => p.variants).find((v) => v.id === sku('CH001'));
      expect(chaveiro).toMatchObject({ atelier: 7, atFair: 5 });
      // Sem saldo em lugar nenhum não aparece (LT001 Marcador).
      expect(take.flatMap((p) => p.variants).some((v) => v.id === sku('LT001'))).toBe(false);
    });
  });

  describe('painel e fechamento', () => {
    async function busyFair(): Promise<string> {
      const eventId = await openWith([
        { variantId: sku('BR001-P-SILKTRI'), qty: 4 },
        { variantId: sku('MS001'), qty: 10 },
        { variantId: sku('BR002-BRANCO'), qty: 1 },
      ]);
      // Dia 1 (05/12)
      await sell({
        eventId,
        items: [
          { kind: 'variant', variantId: sku('BR001-P-SILKTRI'), qty: 2 },
          { kind: 'variant', variantId: sku('MS001'), qty: 1 },
        ],
        payments: [{ method: 'cash', amountCents: 5500, receivedCents: 6000 }],
      });
      const pix = await sell({
        eventId,
        items: [{ kind: 'variant', variantId: sku('MS001'), qty: 4 }],
        payments: [{ method: 'pix_static', amountCents: 2000, bankAccount: 'Nubank PJ' }],
      });
      const voided = await sell({
        eventId,
        items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
        payments: [{ method: 'cash', amountCents: 500 }],
      });
      expect(
        await services.voidSale({ saleId: voided.saleId, reason: 'Cliente desistiu' }),
      ).toMatchObject({ ok: true });
      // Dia 2 (06/12 às 10:00 local)
      clock.advance(25 * HOUR);
      await sell({
        eventId,
        items: [{ kind: 'variant', variantId: sku('BR002-BRANCO'), qty: 2 }],
        payments: [
          { method: 'card_machine', cardType: 'credit', amountCents: 4000, installments: 2 },
        ],
        sellAnyway: true,
      });
      await sell({
        eventId,
        items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
        payments: [{ method: 'card_machine', cardType: 'debit', amountCents: 500 }],
      });
      expect(pix.shortCode).toBe('V-A-0002');
      return eventId;
    }

    it('painel: hoje e feira toda, por forma, top 5, Pix a conferir, CMV e lucros', async () => {
      const eventId = await busyFair();
      const report = await services.loadFairReport(eventId);
      expect(report).not.toBeNull();
      if (report === null) return;
      expect(report.today).toBe('2026-12-06');
      expect(report.todayStats).toEqual({ salesCount: 2, revenueCents: 4500 });
      expect(report.result).toMatchObject({
        salesCount: 4,
        voidedCount: 1,
        revenueCents: 5500 + 2000 + 4000 + 500,
        boothCostCents: 3000,
        travelCostCents: 800,
        cardFeesCents: 0,
      });
      expect(report.result.grossProfitCents).toBe(
        report.result.revenueCents - report.result.cmvCents,
      );
      expect(report.result.netProfitCents).toBe(report.result.grossProfitCents - 3800);
      expect(report.payments).toEqual({
        cash: 5500,
        pix: 2000,
        debit: 500,
        credit: 4000,
        other: 0,
      });
      expect(report.cashFundCents).toBe(10000);
      expect(report.expectedCashCents).toBe(15500);
      expect(report.pixToCheck).toEqual([
        {
          paymentId: expect.any(String) as string,
          shortCode: 'V-A-0002',
          time: '09:01',
          date: '2026-12-05',
          amountCents: 2000,
          bankAccount: 'Nubank PJ',
        },
      ]);
      expect(report.top.map((t) => [t.name, t.qty])).toEqual([
        [NAMES.MS001, 6],
        [NAMES.BR001, 2],
        [NAMES.BR002, 2],
      ]);
      const palheta = report.stock.find((l) => l.variantId === sku('MS001'));
      expect(palheta).toMatchObject({
        taken: 10,
        sold: 7,
        voided: 1,
        expectedLeft: 4,
        divergent: false,
      });
      const branco = report.stock.find((l) => l.variantId === sku('BR002-BRANCO'));
      expect(branco).toMatchObject({
        taken: 1,
        sold: 2,
        expectedLeft: -1,
        soldWithoutStock: true,
        divergent: true,
      });
      expect(report.divergentCount).toBe(1);
      // Ordem do catálogo: Polvo P, Cobrinha Branco, Palheta.
      expect(report.stock.map((l) => l.label.sku)).toEqual([
        'BR001-P-SILKTRI',
        'BR002-BRANCO',
        'MS001',
      ]);
    });

    it('conferir Pix: 1 registro; recusa repetido, estornado e o que não é Pix', async () => {
      const eventId = await busyFair();
      const report = await services.loadFairReport(eventId);
      const paymentId = report?.pixToCheck[0]?.paymentId ?? '';
      const before = await count('outbox');
      expect(await services.confirmPix(paymentId)).toEqual({
        ok: true,
        confirmationId: expect.any(String) as string,
      });
      expect(await count('payment_confirmations')).toBe(1);
      expect(await count('outbox')).toBe(before + 1);
      expect((await services.loadFairReport(eventId))?.pixToCheck).toEqual([]);
      expect(await services.confirmPix(paymentId)).toEqual({
        ok: false,
        error: 'already_confirmed',
      });
      expect(await services.confirmPix('01JE9999999999999999999999')).toEqual({
        ok: false,
        error: 'payment_not_found',
      });
      const cash = await one<{ id: string }>(
        "SELECT id FROM payments WHERE method = 'cash' LIMIT 1",
      );
      expect(await services.confirmPix(cash.id)).toEqual({ ok: false, error: 'not_pending_pix' });

      const voidedPix = await sell({
        eventId,
        items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
        payments: [{ method: 'pix_static', amountCents: 500 }],
      });
      await services.voidSale({ saleId: voidedPix.saleId, reason: 'Pix não caiu' });
      const p = await one<{ id: string }>('SELECT id FROM payments WHERE sale_id = ?', [
        voidedPix.saleId,
      ]);
      expect(await services.confirmPix(p.id)).toEqual({ ok: false, error: 'sale_voided' });
      expect(await count('payment_confirmations')).toBe(1);
    });

    it('"Tudo confere": devolve a sobra esperada ao Ateliê e fecha a feira', async () => {
      const eventId = await busyFair();
      const ateliePolvo = await atAtelie('BR001-P-SILKTRI');
      clock.advance(HOUR);
      const result = await services.closeFair({ eventId, counted: null });
      // Polvo 2 + Palheta 4 voltam; Cobrinha Branco (−1) conta 0 e vira ajuste de +1.
      expect(result).toEqual({ ok: true, returnedQty: 6, countDiffs: 1 });
      expect(await atAtelie('BR001-P-SILKTRI')).toBe(ateliePolvo + 2);
      expect(await one('SELECT status, updated_at FROM events')).toEqual({
        status: 'closed',
        updated_at: '2026-12-06T14:01:00.000Z',
      });
      const location = await one<{ id: string }>(
        "SELECT id FROM stock_locations WHERE type = 'event'",
      );
      expect(await services.stock.balancesAt(services.db, location.id)).toEqual(
        new Map([
          [sku('BR001-P-SILKTRI'), 0],
          [sku('BR002-BRANCO'), 0],
          [sku('MS001'), 0],
        ]),
      );
      expect(
        await services.db.query(
          "SELECT variant_id, qty, reason, ref_type, ref_id FROM stock_movements WHERE type = 'adjust'",
        ),
      ).toEqual([
        {
          variant_id: sku('BR002-BRANCO'),
          qty: 1,
          reason: COUNT_ADJUST_REASON,
          ref_type: 'event',
          ref_id: eventId,
        },
      ]);
      expect(
        await services.db.query(
          "SELECT entity, op, payload FROM outbox WHERE entity = 'events' AND op = 'update'",
        ),
      ).toEqual([
        {
          entity: 'events',
          op: 'update',
          payload: JSON.stringify({
            id: eventId,
            status: 'closed',
            updated_at: '2026-12-06T14:01:00.000Z',
          }),
        },
      ]);

      const report = await services.loadFairReport(eventId);
      expect(report?.fair.status).toBe('closed');
      expect(report?.stock.find((l) => l.variantId === sku('MS001'))).toMatchObject({
        expectedLeft: 4,
        countDiff: 0,
        returned: 4,
        balance: 0,
      });
      expect(await services.loadOpenFair()).toBeNull();
      expect((await services.loadSellGrid()).eventId).toBeNull();
      // Feira fechada: vender nela é recusado; outra feira pode abrir.
      expect(
        await services.registerSale({
          eventId,
          items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
          payments: [{ method: 'cash', amountCents: 500 }],
        }),
      ).toEqual({ ok: false, error: 'event_not_open' });
      expect(await services.openFair({ ...FAIR, name: 'Outra', take: [] })).toMatchObject({
        ok: true,
      });
      expect((await services.listFairs()).map((f) => [f.name, f.status])).toEqual([
        ['Outra', 'open'],
        ['AnimeCon', 'closed'],
      ]);
    });

    it('contagem diferente vira ajuste e só o contado volta', async () => {
      const eventId = await busyFair();
      const palhetaAntes = await atAtelie('MS001');
      expect(
        await services.closeFair({ eventId, counted: [{ variantId: sku('MS001'), qty: 3 }] }),
      ).toEqual({ ok: true, returnedQty: 5, countDiffs: 2 });
      expect(await atAtelie('MS001')).toBe(palhetaAntes + 3);
      const report = await services.loadFairReport(eventId);
      expect(report?.stock.find((l) => l.variantId === sku('MS001'))).toMatchObject({
        expectedLeft: 4,
        countDiff: -1,
        returned: 3,
        balance: 0,
        divergent: true,
      });
    });

    it('recusa sem gravar nada: feira fechada ou inexistente, contagem inválida', async () => {
      const eventId = await busyFair();
      const before = await snapshot();
      expect(
        await services.closeFair({ eventId, counted: [{ variantId: sku('MS001'), qty: -1 }] }),
      ).toEqual({ ok: false, error: 'invalid_count', variantId: sku('MS001') });
      expect(
        await services.closeFair({ eventId, counted: [{ variantId: sku('CH001'), qty: 1 }] }),
      ).toEqual({ ok: false, error: 'unknown_variant', variantId: sku('CH001') });
      expect(
        await services.closeFair({ eventId: '01JE9999999999999999999999', counted: null }),
      ).toEqual({ ok: false, error: 'fair_not_open' });
      expect(await snapshot()).toEqual(before);
      expect(await services.closeFair({ eventId, counted: null })).toMatchObject({ ok: true });
      expect(await services.closeFair({ eventId, counted: null })).toEqual({
        ok: false,
        error: 'fair_not_open',
      });
    });
  });
});
