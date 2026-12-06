// `FairRepo` sobre events, cash_entries e as leituras da feira (passo 1.8, D-30). `events` é cadastro
// (o status muda ao fechar, com updated_at); `cash_entries` é evento: só INSERT.
import type { Clock } from '@/application/ports/Clock';
import type {
  FairItemRow,
  FairPaymentRow,
  FairRepo,
  FairRow,
  FairSaleRow,
  VariantLabelRow,
} from '@/application/ports/FairRepo';
import { insertRow } from './insertRow';

export interface SqlFairRepoDeps {
  readonly clock: Clock;
  readonly deviceId: string;
}

const FAIR_SELECT =
  'SELECT e.id, e.name, e.venue, e.city, e.starts_on, e.ends_on, e.booth_cost_cents, ' +
  'e.travel_cost_cents, e.status, e.created_at, e.updated_at, ' +
  "(SELECT l.id FROM stock_locations l WHERE l.event_id = e.id AND l.type = 'event' " +
  'AND l.deleted_at IS NULL ORDER BY l.created_at, l.id LIMIT 1) AS location_id ' +
  'FROM events e WHERE e.deleted_at IS NULL';

const VOIDED = '(EXISTS (SELECT 1 FROM sale_voids v WHERE v.sale_id = s.id)) AS voided';

export function createSqlFairRepo({ clock, deviceId }: SqlFairRepoDeps): FairRepo {
  return {
    async findOpen(db) {
      const rows = await db.query<FairRow>(`${FAIR_SELECT} AND e.status = 'open' LIMIT 1`);
      return rows[0] ?? null;
    },
    async findById(db, id) {
      const rows = await db.query<FairRow>(`${FAIR_SELECT} AND e.id = ?`, [id]);
      return rows[0] ?? null;
    },
    list: (db) =>
      db.query<FairRow>(`${FAIR_SELECT} ORDER BY e.starts_on DESC, e.created_at DESC, e.id DESC`),
    async insert(db, row) {
      const now = clock.nowIso();
      const stored = { ...row, device_id: deviceId, created_at: now, updated_at: now };
      await insertRow(db, 'events', stored);
      return stored;
    },
    async setStatus(db, id, status) {
      const updatedAt = clock.nowIso();
      const result = await db.execute(
        'UPDATE events SET status = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
        [status, updatedAt, id],
      );
      if (result.changes !== 1) throw new Error(`Feira ${id} não encontrada`);
      return { updated_at: updatedAt };
    },
    async insertCashEntry(db, row) {
      const stored = { ...row, device_id: deviceId, created_at: clock.nowIso() };
      await insertRow(db, 'cash_entries', stored);
      return stored;
    },
    async cashFund(db, eventId) {
      const rows = await db.query<{ n: number }>(
        "SELECT coalesce(sum(amount_cents), 0) AS n FROM cash_entries WHERE event_id = ? AND type = 'change_fund'",
        [eventId],
      );
      return rows[0]?.n ?? 0;
    },
    listSales: (db, eventId) =>
      db.query<FairSaleRow>(
        `SELECT s.id, s.short_code, s.created_at, s.total_cents, ${VOIDED} ` +
          'FROM sales s WHERE s.event_id = ? ORDER BY s.created_at, s.id',
        [eventId],
      ),
    listItems: (db, eventId) =>
      db.query<FairItemRow>(
        `SELECT i.sale_id, i.variant_id, v.product_id, i.qty, i.unit_cost_micro_snapshot, ${VOIDED} ` +
          'FROM sale_items i JOIN sales s ON s.id = i.sale_id JOIN variants v ON v.id = i.variant_id ' +
          'WHERE s.event_id = ? ORDER BY s.created_at, s.id, i.rowid',
        [eventId],
      ),
    listPayments: (db, eventId) =>
      db.query<FairPaymentRow>(
        'SELECT p.id, p.sale_id, s.short_code, s.created_at, p.method, p.card_type, p.amount_cents, ' +
          'p.bank_account, p.status, ' +
          '(EXISTS (SELECT 1 FROM payment_confirmations c WHERE c.payment_id = p.id)) AS confirmed, ' +
          `${VOIDED} FROM payments p JOIN sales s ON s.id = p.sale_id ` +
          'WHERE s.event_id = ? ORDER BY s.created_at, s.id, p.rowid',
        [eventId],
      ),
    listVariantLabels: (db) =>
      db.query<VariantLabelRow>(
        'SELECT v.id AS variant_id, p.id AS product_id, p.name AS product_name, v.sku, v.size, ' +
          'v.color_label, p.sort_order FROM variants v JOIN products p ON p.id = v.product_id ' +
          'ORDER BY p.sort_order, p.name, v.sku',
      ),
  };
}
