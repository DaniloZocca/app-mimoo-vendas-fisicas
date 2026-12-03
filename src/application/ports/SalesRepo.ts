// Porta das tabelas de venda (CONTEXTO §6): sales, sale_items e payments, todas eventos
// (append-only, só INSERT). Nasceu com o caso de uso registerSale (passo 1.4, D-25). O repositório
// completa device_id e created_at e devolve a linha gravada (que também vai para o outbox).
import type { CardType, PaymentMethod, PaymentStatus } from '@/domain/sale';
import type { Db } from './Db';

export interface SaleRow {
  readonly id: string;
  readonly short_code: string;
  readonly event_id: string | null;
  readonly customer_origin: string | null;
  readonly subtotal_cents: number;
  readonly discount_cents: number;
  readonly total_cents: number;
  readonly discount_reason: string | null;
}

export interface SaleItemRow {
  readonly id: string;
  readonly sale_id: string;
  readonly variant_id: string;
  /** Preenchido = componente de kit; aí `discount_cents` é o rateio do kit (D-25). */
  readonly bundle_id: string | null;
  readonly qty: number;
  readonly unit_price_cents_snapshot: number;
  readonly unit_cost_micro_snapshot: number;
  readonly discount_cents: number;
}

export interface PaymentRow {
  readonly id: string;
  readonly sale_id: string;
  readonly method: PaymentMethod;
  readonly amount_cents: number;
  readonly received_cents: number | null;
  readonly change_cents: number | null;
  readonly bank_account: string | null;
  readonly card_type: CardType | null;
  readonly card_brand: string | null;
  readonly installments: number | null;
  readonly external_ref: string | null;
  readonly status: PaymentStatus;
}

/** Colunas que o repositório completa em todo evento. */
export interface EventStamp {
  readonly device_id: string;
  readonly created_at: string;
}

export interface SalesRepo {
  /** `short_code` da venda com este id, ou `null` se não existe (id repetido = toque duplo). */
  findShortCode(db: Db, saleId: string): Promise<string | null>;
  insertSale(db: Db, row: SaleRow): Promise<SaleRow & EventStamp>;
  insertItem(db: Db, row: SaleItemRow): Promise<SaleItemRow & EventStamp>;
  insertPayment(db: Db, row: PaymentRow): Promise<PaymentRow & EventStamp>;
}
