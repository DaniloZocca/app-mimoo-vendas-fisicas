// Porta da feira (passo 1.8, CONTEXTO §6 e §7.5; D-30): `events` (cadastro: só a feira muda de
// status), o fundo de troco em `cash_entries` (evento, só INSERT) e as leituras do painel e do
// fechamento (vendas, itens e pagamentos da feira).
import type { CardType, PaymentMethod, PaymentStatus } from '@/domain/sale';
import type { Stamped } from './CatalogRepo';
import type { Db } from './Db';
import type { EventStamp } from './SalesRepo';

export type FairStatus = 'planned' | 'open' | 'closed';

export interface EventRow {
  readonly id: string;
  readonly name: string;
  readonly venue: string | null;
  readonly city: string | null;
  readonly starts_on: string;
  readonly ends_on: string;
  readonly booth_cost_cents: number;
  readonly travel_cost_cents: number;
  readonly status: FairStatus;
}

/** Feira com o local de estoque dela (`stock_locations.type = 'event'`). */
export interface FairRow extends EventRow {
  readonly location_id: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface CashEntryRow {
  readonly id: string;
  /** `change_fund` = fundo de troco levado para a feira. */
  readonly type: string;
  readonly amount_cents: number;
  readonly bank_account: string | null;
  readonly note: string | null;
  readonly event_id: string | null;
}

export interface FairSaleRow {
  readonly id: string;
  readonly short_code: string;
  readonly created_at: string;
  readonly total_cents: number;
  /** 1 = estornada. */
  readonly voided: number;
}

export interface FairItemRow {
  readonly sale_id: string;
  readonly variant_id: string;
  readonly product_id: string;
  readonly qty: number;
  readonly unit_cost_micro_snapshot: number;
  readonly voided: number;
}

export interface FairPaymentRow {
  readonly id: string;
  readonly sale_id: string;
  readonly short_code: string;
  readonly created_at: string;
  readonly method: PaymentMethod;
  readonly card_type: CardType | null;
  readonly amount_cents: number;
  readonly bank_account: string | null;
  readonly status: PaymentStatus;
  /** 1 = tem `payment_confirmations`. */
  readonly confirmed: number;
  readonly voided: number;
}

/** Nome de cada variante (inclusive inativa) para o resumo e o top 5. */
export interface VariantLabelRow {
  readonly variant_id: string;
  readonly product_id: string;
  readonly product_name: string;
  readonly sku: string;
  readonly size: string | null;
  readonly color_label: string | null;
  readonly sort_order: number;
}

export interface FairRepo {
  /** A feira aberta (no máximo uma, D-30), ou `null`. */
  findOpen(db: Db): Promise<FairRow | null>;
  findById(db: Db, id: string): Promise<FairRow | null>;
  /** Todas as feiras não apagadas, mais recentes primeiro. */
  list(db: Db): Promise<FairRow[]>;
  insert(db: Db, row: EventRow): Promise<EventRow & Stamped>;
  /** Muda o status (cadastro); devolve o `updated_at` gravado (vai para o outbox). */
  setStatus(db: Db, id: string, status: FairStatus): Promise<{ readonly updated_at: string }>;
  insertCashEntry(db: Db, row: CashEntryRow): Promise<CashEntryRow & EventStamp>;
  /** Soma do fundo de troco da feira. */
  cashFund(db: Db, eventId: string): Promise<number>;
  listSales(db: Db, eventId: string): Promise<FairSaleRow[]>;
  listItems(db: Db, eventId: string): Promise<FairItemRow[]>;
  listPayments(db: Db, eventId: string): Promise<FairPaymentRow[]>;
  listVariantLabels(db: Db): Promise<VariantLabelRow[]>;
}
