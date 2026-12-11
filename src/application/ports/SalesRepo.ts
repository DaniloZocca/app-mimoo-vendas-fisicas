// Porta das tabelas de venda (CONTEXTO §6): sales, sale_items, payments e sale_voids, todas eventos
// (append-only, só INSERT). Nasceu com o caso de uso registerSale (passo 1.4, D-25); o estorno e as
// leituras do histórico vieram no 1.7 e a confirmação do Pix no 1.8. O repositório completa device_id e created_at e devolve a
// linha gravada (que também vai para o outbox).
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

export interface SaleVoidRow {
  readonly id: string;
  readonly sale_id: string;
  readonly reason: string;
}

/** Confirmação manual de um Pix (1.8): registro novo, o pagamento nunca muda. */
export interface PaymentConfirmationRow {
  readonly id: string;
  readonly payment_id: string;
  readonly note: string | null;
}

/** O que a confirmação do Pix precisa saber do pagamento. */
export interface PaymentToConfirmRow {
  readonly id: string;
  readonly sale_id: string;
  readonly method: PaymentMethod;
  readonly status: PaymentStatus;
  /** 1 = já tem `payment_confirmations`. */
  readonly confirmed: number;
  /** 1 = a venda foi estornada. */
  readonly voided: number;
}

/** Venda no histórico: cabeçalho, peças e o estorno (se houver). */
export interface HistorySaleRow {
  readonly id: string;
  readonly short_code: string;
  readonly created_at: string;
  readonly total_cents: number;
  /** Soma das quantidades dos itens. */
  readonly item_qty: number;
  readonly void_reason: string | null;
}

/** Pagamento no histórico, com a confirmação do Pix (se houver). */
export interface HistoryPaymentRow {
  readonly sale_id: string;
  readonly method: PaymentMethod;
  readonly card_type: CardType | null;
  readonly amount_cents: number;
  readonly status: PaymentStatus;
  /** 1 = tem `payment_confirmations`. */
  readonly confirmed: number;
}

export interface SaleDetailItemRow {
  readonly variant_id: string;
  readonly product_name: string;
  readonly sku: string;
  readonly size: string | null;
  readonly color_label: string | null;
  readonly bundle_id: string | null;
  readonly qty: number;
  readonly unit_price_cents_snapshot: number;
  readonly discount_cents: number;
}

export interface SaleDetailPaymentRow extends HistoryPaymentRow {
  readonly received_cents: number | null;
  readonly change_cents: number | null;
  readonly bank_account: string | null;
  readonly installments: number | null;
  readonly external_ref: string | null;
}

export interface SaleDetailRow {
  readonly sale: HistorySaleRow & {
    readonly subtotal_cents: number;
    readonly discount_cents: number;
    readonly discount_reason: string | null;
    readonly void_created_at: string | null;
  };
  readonly items: readonly SaleDetailItemRow[];
  readonly payments: readonly SaleDetailPaymentRow[];
}

/** Colunas que o repositório completa em todo evento. */
export interface EventStamp {
  readonly device_id: string;
  readonly created_at: string;
}

export interface SalesRepo {
  /** `short_code` da venda com este id, ou `null` se não existe (id repetido = toque duplo). */
  findShortCode(db: Db, saleId: string): Promise<string | null>;
  /** Já existe venda (deste ou de outro aparelho) com este short_code? */
  shortCodeTaken(db: Db, shortCode: string): Promise<boolean>;
  insertSale(db: Db, row: SaleRow): Promise<SaleRow & EventStamp>;
  insertItem(db: Db, row: SaleItemRow): Promise<SaleItemRow & EventStamp>;
  insertPayment(db: Db, row: PaymentRow): Promise<PaymentRow & EventStamp>;
  /** Estorno da venda, ou `null` se não foi estornada (`sale_voids.sale_id` é UNIQUE). */
  findVoid(db: Db, saleId: string): Promise<{ readonly id: string } | null>;
  insertVoid(db: Db, row: SaleVoidRow): Promise<SaleVoidRow & EventStamp>;
  findPaymentToConfirm(db: Db, paymentId: string): Promise<PaymentToConfirmRow | null>;
  insertPaymentConfirmation(
    db: Db,
    row: PaymentConfirmationRow,
  ): Promise<PaymentConfirmationRow & EventStamp>;
  /** Vendas com `created_at` em [fromIso, toIso), mais recentes primeiro. */
  listSalesBetween(db: Db, fromIso: string, toIso: string): Promise<HistorySaleRow[]>;
  /** Pagamentos das vendas com `created_at` em [fromIso, toIso). */
  listPaymentsBetween(db: Db, fromIso: string, toIso: string): Promise<HistoryPaymentRow[]>;
  /** Venda com itens (nome, cor, tamanho), pagamentos e estorno; `null` se não existe. */
  findSaleDetail(db: Db, saleId: string): Promise<SaleDetailRow | null>;
}
