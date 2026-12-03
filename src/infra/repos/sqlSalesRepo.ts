// `SalesRepo` sobre sales, sale_items e payments (passo 1.4). São eventos: só INSERT, com
// device_id e created_at carimbados aqui.
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import type { EventStamp, SalesRepo } from '@/application/ports/SalesRepo';
import { insertRow, type SqlValue } from './insertRow';

export interface SqlSalesRepoDeps {
  readonly clock: Clock;
  readonly deviceId: string;
}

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
    insertSale: (db, row) => insert(db, 'sales', row),
    insertItem: (db, row) => insert(db, 'sale_items', row),
    insertPayment: (db, row) => insert(db, 'payments', row),
  };
}
