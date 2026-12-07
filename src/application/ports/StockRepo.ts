// Porta do estoque (CONTEXTO §6): locais e o livro-razão de movimentações (append-only, só INSERT).
// Nasceu com o importSeed (passo 1.3, D-22); a venda (1.4), a feira (1.8) e o estoque (1.9) completam.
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

/** Local de estoque da feira (1.8): um por feira, aberto junto com ela. */
export interface EventLocationRow {
  readonly id: string;
  readonly type: 'event';
  readonly name: string;
  readonly event_id: string;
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

/** Linha do histórico de um SKU (1.9): a movimentação com o nome do local e de onde veio. */
export interface StockHistoryRow extends StockMovementRow {
  readonly created_at: string;
  readonly location_name: string;
  /** Letra do aparelho que gravou; `null` se o aparelho não está cadastrado aqui (sync, Fase 2). */
  readonly device_letter: string | null;
  /** Código da venda (`V-A-0042`) nas movimentações de venda e de estorno. */
  readonly sale_code: string | null;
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
  /** Livro-razão do local, na ordem gravada (resumo da feira, 1.8). */
  listMovementsAt(db: Db, locationId: string): Promise<StockMovementRow[]>;
  /** Todas as movimentações da variante, em todos os locais, da mais nova para a mais antiga. */
  listVariantHistory(db: Db, variantId: string): Promise<StockHistoryRow[]>;
  insertWarehouse(db: Db, row: WarehouseRow): Promise<WarehouseRow & Stamped>;
  insertEventLocation(db: Db, row: EventLocationRow): Promise<EventLocationRow & Stamped>;
  /** Movimentação é evento: grava só created_at (não tem updated_at). */
  insertMovement(
    db: Db,
    row: StockMovementRow,
  ): Promise<StockMovementRow & Omit<Stamped, 'updated_at'>>;
}
