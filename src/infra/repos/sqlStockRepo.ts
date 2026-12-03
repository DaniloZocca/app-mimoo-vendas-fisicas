// `StockRepo` sobre stock_locations e stock_movements (passo 1.3). Movimentação é evento: só INSERT.
import type { Stamped } from '@/application/ports/CatalogRepo';
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import type { StockMovementRow, StockRepo, WarehouseRow } from '@/application/ports/StockRepo';
import { insertRow } from './insertRow';

export interface SqlStockRepoDeps {
  readonly clock: Clock;
  readonly deviceId: string;
}

export function createSqlStockRepo({ clock, deviceId }: SqlStockRepoDeps): StockRepo {
  return {
    async findWarehouseId(db: Db): Promise<string | null> {
      const rows = await db.query<{ id: string }>(
        "SELECT id FROM stock_locations WHERE type = 'warehouse' AND deleted_at IS NULL " +
          'ORDER BY created_at, id LIMIT 1',
      );
      return rows[0]?.id ?? null;
    },
    async insertWarehouse(db: Db, row: WarehouseRow): Promise<WarehouseRow & Stamped> {
      const now = clock.nowIso();
      const stored = { ...row, device_id: deviceId, created_at: now, updated_at: now };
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
