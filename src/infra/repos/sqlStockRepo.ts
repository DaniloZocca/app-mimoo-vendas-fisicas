// `StockRepo` sobre stock_locations e stock_movements (passo 1.3). Movimentação é evento: só INSERT.
import type { Stamped } from '@/application/ports/CatalogRepo';
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import type {
  EventLocationRow,
  StockHistoryRow,
  StockMovementRow,
  StockRepo,
  WarehouseRow,
} from '@/application/ports/StockRepo';
import { insertRow } from './insertRow';

export interface SqlStockRepoDeps {
  readonly clock: Clock;
  readonly deviceId: string;
}

const MOVEMENT_COLUMNS = 'id, variant_id, location_id, qty, type, ref_type, ref_id, reason';

export function createSqlStockRepo({ clock, deviceId }: SqlStockRepoDeps): StockRepo {
  function stamp(): Stamped {
    const now = clock.nowIso();
    return { device_id: deviceId, created_at: now, updated_at: now };
  }

  return {
    async findWarehouseId(db: Db): Promise<string | null> {
      const rows = await db.query<{ id: string }>(
        "SELECT id FROM stock_locations WHERE type = 'warehouse' AND deleted_at IS NULL " +
          'ORDER BY created_at, id LIMIT 1',
      );
      return rows[0]?.id ?? null;
    },
    async findOpenEventLocationId(db: Db, eventId: string): Promise<string | null> {
      const rows = await db.query<{ id: string }>(
        'SELECT l.id FROM stock_locations l JOIN events e ON e.id = l.event_id ' +
          "WHERE e.id = ? AND e.status = 'open' AND e.deleted_at IS NULL " +
          "AND l.type = 'event' AND l.deleted_at IS NULL ORDER BY l.created_at, l.id LIMIT 1",
        [eventId],
      );
      return rows[0]?.id ?? null;
    },
    async balance(db: Db, variantId: string, locationId: string): Promise<number> {
      const rows = await db.query<{ n: number }>(
        'SELECT coalesce(sum(qty), 0) AS n FROM stock_movements WHERE variant_id = ? AND location_id = ?',
        [variantId, locationId],
      );
      return rows[0]?.n ?? 0;
    },
    async balancesAt(db: Db, locationId: string): Promise<Map<string, number>> {
      const rows = await db.query<{ variant_id: string; n: number }>(
        'SELECT variant_id, sum(qty) AS n FROM stock_movements WHERE location_id = ? ' +
          'GROUP BY variant_id',
        [locationId],
      );
      return new Map(rows.map((r) => [r.variant_id, r.n]));
    },
    listMovementsByRef: (db, refType, refId) =>
      db.query<StockMovementRow>(
        `SELECT ${MOVEMENT_COLUMNS} FROM stock_movements WHERE ref_type = ? AND ref_id = ? ` +
          'ORDER BY created_at, id',
        [refType, refId],
      ),
    listMovementsAt: (db, locationId) =>
      db.query<StockMovementRow>(
        `SELECT ${MOVEMENT_COLUMNS} FROM stock_movements WHERE location_id = ? ` +
          'ORDER BY created_at, id',
        [locationId],
      ),
    listVariantHistory: (db, variantId) =>
      db.query<StockHistoryRow>(
        'SELECT m.id, m.variant_id, m.location_id, m.qty, m.type, m.ref_type, m.ref_id, m.reason, ' +
          'm.created_at, l.name AS location_name, d.letter AS device_letter, ' +
          'coalesce(s.short_code, vs.short_code) AS sale_code ' +
          'FROM stock_movements m ' +
          'JOIN stock_locations l ON l.id = m.location_id ' +
          'LEFT JOIN devices d ON d.id = m.device_id ' +
          "LEFT JOIN sales s ON m.ref_type = 'sale' AND s.id = m.ref_id " +
          "LEFT JOIN sale_voids v ON m.ref_type = 'sale_void' AND v.id = m.ref_id " +
          'LEFT JOIN sales vs ON vs.id = v.sale_id ' +
          'WHERE m.variant_id = ? ORDER BY m.created_at DESC, m.id DESC',
        [variantId],
      ),
    async insertWarehouse(db: Db, row: WarehouseRow): Promise<WarehouseRow & Stamped> {
      const stored = { ...row, ...stamp() };
      await insertRow(db, 'stock_locations', stored);
      return stored;
    },
    async insertEventLocation(db: Db, row: EventLocationRow): Promise<EventLocationRow & Stamped> {
      const stored = { ...row, ...stamp() };
      await insertRow(db, 'stock_locations', stored);
      return stored;
    },
    async insertMovement(db: Db, row: StockMovementRow) {
      const stored = { ...row, device_id: deviceId, created_at: clock.nowIso() };
      await insertRow(db, 'stock_movements', stored);
      return stored;
    },
  };
}
