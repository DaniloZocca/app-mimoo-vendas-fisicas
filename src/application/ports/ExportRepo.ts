// Leituras da exportação (passo 1.11, CONTEXTO §7.7): vendas não estornadas com itens e pagamentos
// (de uma feira ou todas), a cópia de todas as tabelas para o backup e a data do último backup em
// `sync_state` (linha única, não é evento: o UPDATE é permitido).
import type { CardType, PaymentMethod, PaymentStatus } from '@/domain/sale';
import type { Db, SqlRow } from './Db';

export interface ExportSaleRow {
  readonly id: string;
  readonly short_code: string;
  readonly created_at: string;
  readonly total_cents: number;
  /** Nome da feira, ou `null` = venda do Ateliê. */
  readonly event_name: string | null;
}

export interface ExportItemRow {
  readonly sale_id: string;
  readonly product_code: string;
  readonly product_name: string;
  readonly sku: string;
  readonly color_label: string | null;
  readonly size: string | null;
  readonly qty: number;
  readonly unit_price_cents_snapshot: number;
  readonly discount_cents: number;
  readonly unit_cost_micro_snapshot: number;
  readonly bundle_id: string | null;
}

export interface ExportPaymentRow {
  readonly sale_id: string;
  readonly method: PaymentMethod;
  readonly card_type: CardType | null;
  readonly amount_cents: number;
  readonly bank_account: string | null;
  readonly installments: number | null;
  readonly status: PaymentStatus;
  /** 1 = tem `payment_confirmations`. */
  readonly confirmed: number;
}

/** `eventId` = só as vendas da feira; `null` = todas. */
export type ExportScope = string | null;

export interface ExportRepo {
  /** Vendas não estornadas, da mais antiga para a mais nova. */
  listSales(db: Db, scope: ExportScope): Promise<ExportSaleRow[]>;
  /** Itens dessas vendas, na ordem em que foram gravados. */
  listItems(db: Db, scope: ExportScope): Promise<ExportItemRow[]>;
  /** Pagamentos dessas vendas, na ordem em que foram gravados. */
  listPayments(db: Db, scope: ExportScope): Promise<ExportPaymentRow[]>;
  /** Nomes de todas as tabelas do banco (sem as internas do SQLite), em ordem alfabética. */
  listTables(db: Db): Promise<string[]>;
  /** Todas as linhas de uma tabela de `listTables`. */
  dumpTable(db: Db, table: string): Promise<SqlRow[]>;
  /** Versão do banco (maior `schema_version.version`). */
  schemaVersion(db: Db): Promise<number>;
  lastBackupAt(db: Db): Promise<string | null>;
  setLastBackupAt(db: Db, iso: string): Promise<void>;
}
