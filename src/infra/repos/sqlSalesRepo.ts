// `SalesRepo` sobre sales, sale_items, payments, sale_voids e payment_confirmations (passos 1.4,
// 1.7 e 1.8). São eventos: só INSERT, com device_id e created_at carimbados aqui. As leituras do histórico juntam o estorno
// (`sale_voids`) e a confirmação do Pix (`payment_confirmations`) sem alterar nada.
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import type {
  EventStamp,
  HistoryPaymentRow,
  HistorySaleRow,
  PaymentToConfirmRow,
  SaleDetailItemRow,
  SaleDetailPaymentRow,
  SaleDetailRow,
  SalesRepo,
} from '@/application/ports/SalesRepo';
import { insertRow, type SqlValue } from './insertRow';

export interface SqlSalesRepoDeps {
  readonly clock: Clock;
  readonly deviceId: string;
}

const HISTORY_SALE_COLUMNS =
  's.id, s.short_code, s.created_at, s.total_cents, ' +
  '(SELECT coalesce(sum(i.qty), 0) FROM sale_items i WHERE i.sale_id = s.id) AS item_qty, ' +
  'v.reason AS void_reason';

const HISTORY_PAYMENT_COLUMNS =
  'p.sale_id, p.method, p.card_type, p.amount_cents, p.status, ' +
  '(EXISTS (SELECT 1 FROM payment_confirmations c WHERE c.payment_id = p.id)) AS confirmed';

export function createSqlSalesRepo({ clock, deviceId }: SqlSalesRepoDeps): SalesRepo {
  async function insert<Row extends Readonly<Record<keyof Row, SqlValue>>>(
    db: Db,
    table: string,
    row: Row,
  ): Promise<Row & EventStamp> {
    const stored = { ...row, device_id: deviceId, created_at: clock.nowIso() };
    await insertRow(db, table, stored);
    return stored;
  }

  return {
    findShortCode: async (db, saleId) => {
      const rows = await db.query<{ short_code: string }>(
        'SELECT short_code FROM sales WHERE id = ?',
        [saleId],
      );
      return rows[0]?.short_code ?? null;
    },
    shortCodeTaken: async (db, shortCode) => {
      const rows = await db.query<{ n: number }>(
        'SELECT count(*) AS n FROM sales WHERE short_code = ?',
        [shortCode],
      );
      return (rows[0]?.n ?? 0) > 0;
    },
    insertSale: (db, row) => insert(db, 'sales', row),
    insertItem: (db, row) => insert(db, 'sale_items', row),
    insertPayment: (db, row) => insert(db, 'payments', row),
    findVoid: async (db, saleId) => {
      const rows = await db.query<{ id: string }>('SELECT id FROM sale_voids WHERE sale_id = ?', [
        saleId,
      ]);
      return rows[0] ?? null;
    },
    insertVoid: (db, row) => insert(db, 'sale_voids', row),
    findPaymentToConfirm: async (db, paymentId) => {
      const rows = await db.query<PaymentToConfirmRow>(
        'SELECT p.id, p.sale_id, p.method, p.status, ' +
          '(EXISTS (SELECT 1 FROM payment_confirmations c WHERE c.payment_id = p.id)) AS confirmed, ' +
          '(EXISTS (SELECT 1 FROM sale_voids v WHERE v.sale_id = p.sale_id)) AS voided ' +
          'FROM payments p WHERE p.id = ?',
        [paymentId],
      );
      return rows[0] ?? null;
    },
    insertPaymentConfirmation: (db, row) => insert(db, 'payment_confirmations', row),
    listSalesBetween: (db, fromIso, toIso) =>
      db.query<HistorySaleRow>(
        `SELECT ${HISTORY_SALE_COLUMNS} FROM sales s LEFT JOIN sale_voids v ON v.sale_id = s.id ` +
          'WHERE s.created_at >= ? AND s.created_at < ? ORDER BY s.created_at DESC, s.id DESC',
        [fromIso, toIso],
      ),
    listPaymentsBetween: (db, fromIso, toIso) =>
      db.query<HistoryPaymentRow>(
        `SELECT ${HISTORY_PAYMENT_COLUMNS} FROM payments p JOIN sales s ON s.id = p.sale_id ` +
          'WHERE s.created_at >= ? AND s.created_at < ? ORDER BY p.created_at, p.id',
        [fromIso, toIso],
      ),
    async findSaleDetail(db, saleId): Promise<SaleDetailRow | null> {
      const sales = await db.query<SaleDetailRow['sale']>(
        `SELECT ${HISTORY_SALE_COLUMNS}, s.subtotal_cents, s.discount_cents, s.discount_reason, ` +
          'v.created_at AS void_created_at ' +
          'FROM sales s LEFT JOIN sale_voids v ON v.sale_id = s.id WHERE s.id = ?',
        [saleId],
      );
      const sale = sales[0];
      if (sale === undefined) return null;
      const items = await db.query<SaleDetailItemRow>(
        'SELECT i.variant_id, p.name AS product_name, v.sku, v.size, v.color_label, i.bundle_id, ' +
          'i.qty, i.unit_price_cents_snapshot, i.discount_cents ' +
          'FROM sale_items i JOIN variants v ON v.id = i.variant_id ' +
          'JOIN products p ON p.id = v.product_id WHERE i.sale_id = ? ORDER BY i.created_at, i.id',
        [saleId],
      );
      const payments = await db.query<SaleDetailPaymentRow>(
        `SELECT ${HISTORY_PAYMENT_COLUMNS}, p.received_cents, p.change_cents, p.bank_account, ` +
          'p.installments, p.external_ref FROM payments p WHERE p.sale_id = ? ' +
          'ORDER BY p.created_at, p.id',
        [saleId],
      );
      return { sale, items, payments };
    },
  };
}
