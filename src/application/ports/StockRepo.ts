// Porta do estoque (CONTEXTO §6): locais e o livro-razão de movimentações (append-only, só INSERT).
// Nasceu com o importSeed (passo 1.3, D-22); a venda (1.4) e o estoque (1.9) completam.
import type { StockMovementType } from '@/domain/stock';
import type { Db } from './Db';
import type { Stamped } from './CatalogRepo';

/** Nome do depósito que sempre existe (CONTEXTO §6). */
export const WAREHOUSE_NAME = 'Ateliê';

export interface WarehouseRow {
  readonly id: string;
  readonly type: 'warehouse';
  readonly name: string;
}

export interface StockMovementRow {
  readonly id: string;
  readonly variant_id: string;
  readonly location_id: string;
  readonly qty: number;
  readonly type: StockMovementType;
  readonly ref_type: string | null;
  readonly ref_id: string | null;
  readonly reason: string | null;
}

export interface StockRepo {
  /** O depósito (Ateliê) ainda não apagado, ou null num banco novo. */
  findWarehouseId(db: Db): Promise<string | null>;
  /** Local de estoque da feira, só se ela estiver aberta (`open`). */
  findOpenEventLocationId(db: Db, eventId: string): Promise<string | null>;
  /** Saldo = SUM(qty) das movimentações da variante no local. */
  balance(db: Db, variantId: string, locationId: string): Promise<number>;
  /** Saldo de todas as variantes com movimentação no local (um `GROUP BY`). */
  balancesAt(db: Db, locationId: string): Promise<Map<string, number>>;
  /** Movimentações de um documento (ex.: a baixa `sale` de uma venda), na ordem gravada. */
  listMovementsByRef(db: Db, refType: string, refId: string): Promise<StockMovementRow[]>;
  insertWarehouse(db: Db, row: WarehouseRow): Promise<WarehouseRow & Stamped>;
  /** Movimentação é evento: grava só created_at (não tem updated_at). */
  insertMovement(
    db: Db,
    row: StockMovementRow,
  ): Promise<StockMovementRow & Omit<Stamped, 'updated_at'>>;
}
