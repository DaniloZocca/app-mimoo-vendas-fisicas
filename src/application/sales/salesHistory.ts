// Leituras do histórico de vendas (passo 1.7, CONTEXTO §9). "Vendas do dia" é o dia no fuso do
// aparelho (pedido do dono): o Clock dá o fuso e o domínio converte em intervalo UTC. Venda estornada
// continua na lista (marcada), mas sai do total do dia e o Pix dela sai do "a conferir".
import { localDayRange, localParts, shiftLocalDay } from '@/domain/localTime';
import { addCents, cents, type Cents } from '@/domain/money';
import type { CardType, PaymentMethod } from '@/domain/sale';
import { isPixToCheck } from '@/domain/saleVoid';
import type { Clock } from '../ports/Clock';
import type { Db } from '../ports/Db';
import type { HistoryPaymentRow, SalesRepo } from '../ports/SalesRepo';

export interface SalesHistoryDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly sales: SalesRepo;
}

export interface HistoryPayment {
  readonly method: PaymentMethod;
  readonly cardType: CardType | null;
  readonly amountCents: Cents;
  /** Pix pendente, sem confirmação, de venda não estornada. */
  readonly toCheck: boolean;
}

export interface HistorySale {
  readonly id: string;
  readonly shortCode: string;
  /** `hh:mm` no fuso do aparelho. */
  readonly time: string;
  readonly totalCents: Cents;
  readonly itemQty: number;
  readonly payments: readonly HistoryPayment[];
  /** Motivo do estorno; `null` = venda válida. */
  readonly voidReason: string | null;
}

export interface SalesDay {
  /** `aaaa-mm-dd` no fuso do aparelho. */
  readonly date: string;
  /** 0 = hoje, −1 = ontem… */
  readonly daysBack: number;
  /** Mais recentes primeiro. */
  readonly sales: readonly HistorySale[];
  /** Só vendas não estornadas. */
  readonly validCount: number;
  readonly totalCents: Cents;
  readonly voidedCount: number;
  readonly pixToCheckCount: number;
  readonly pixToCheckCents: Cents;
}

function toPayment(row: HistoryPaymentRow, saleVoided: boolean): HistoryPayment {
  return {
    method: row.method,
    cardType: row.card_type,
    amountCents: cents(row.amount_cents),
    toCheck: isPixToCheck(
      { method: row.method, status: row.status, confirmed: row.confirmed !== 0 },
      saleVoided,
    ),
  };
}

/** Vendas de um dia local: `daysBack` 0 = hoje, −1 = ontem (nunca no futuro). */
export async function loadSalesDay(deps: SalesHistoryDeps, daysBack: number): Promise<SalesDay> {
  if (!Number.isSafeInteger(daysBack) || daysBack > 0) {
    throw new RangeError(`daysBack precisa ser inteiro ≤ 0, recebeu ${String(daysBack)}`);
  }
  const at = shiftLocalDay(deps.clock.nowIso(), daysBack);
  const range = localDayRange(at, deps.clock.offsetMinutesAt(at));
  const saleRows = await deps.sales.listSalesBetween(deps.db, range.fromIso, range.toIso);
  const paymentRows = await deps.sales.listPaymentsBetween(deps.db, range.fromIso, range.toIso);

  const voided = new Set(saleRows.filter((s) => s.void_reason !== null).map((s) => s.id));
  const bySale = new Map<string, HistoryPayment[]>();
  for (const row of paymentRows) {
    const list = bySale.get(row.sale_id) ?? [];
    list.push(toPayment(row, voided.has(row.sale_id)));
    bySale.set(row.sale_id, list);
  }

  let totalCents = cents(0);
  let pixToCheckCents = cents(0);
  let pixToCheckCount = 0;
  const sales = saleRows.map((row): HistorySale => {
    const payments = bySale.get(row.id) ?? [];
    if (row.void_reason === null) totalCents = addCents(totalCents, cents(row.total_cents));
    for (const p of payments) {
      if (p.toCheck) {
        pixToCheckCount += 1;
        pixToCheckCents = addCents(pixToCheckCents, p.amountCents);
      }
    }
    return {
      id: row.id,
      shortCode: row.short_code,
      time: localParts(row.created_at, deps.clock.offsetMinutesAt(row.created_at)).time,
      totalCents: cents(row.total_cents),
      itemQty: row.item_qty,
      payments,
      voidReason: row.void_reason,
    };
  });

  return {
    date: range.date,
    daysBack,
    sales,
    validCount: saleRows.length - voided.size,
    totalCents,
    voidedCount: voided.size,
    pixToCheckCount,
    pixToCheckCents,
  };
}

export interface SaleDetailItem {
  readonly variantId: string;
  readonly productName: string;
  readonly sku: string;
  readonly size: string | null;
  readonly colorLabel: string | null;
  readonly inKit: boolean;
  readonly qty: number;
  readonly unitPriceCents: Cents;
  readonly discountCents: Cents;
}

export interface SaleDetailPayment extends HistoryPayment {
  readonly receivedCents: Cents | null;
  readonly changeCents: Cents | null;
  readonly bankAccount: string | null;
  readonly installments: number | null;
  readonly externalRef: string | null;
}

export interface SaleDetail {
  readonly id: string;
  readonly shortCode: string;
  /** Data e hora no fuso do aparelho. */
  readonly date: string;
  readonly time: string;
  readonly subtotalCents: Cents;
  readonly discountCents: Cents;
  readonly discountReason: string | null;
  readonly totalCents: Cents;
  readonly items: readonly SaleDetailItem[];
  readonly payments: readonly SaleDetailPayment[];
  readonly voided: { readonly reason: string; readonly time: string } | null;
}

export async function loadSaleDetail(
  deps: SalesHistoryDeps,
  saleId: string,
): Promise<SaleDetail | null> {
  const row = await deps.sales.findSaleDetail(deps.db, saleId);
  if (row === null) return null;
  const { sale } = row;
  const local = (iso: string) => localParts(iso, deps.clock.offsetMinutesAt(iso));
  const when = local(sale.created_at);
  const isVoided = sale.void_reason !== null;
  return {
    id: sale.id,
    shortCode: sale.short_code,
    date: when.date,
    time: when.time,
    subtotalCents: cents(sale.subtotal_cents),
    discountCents: cents(sale.discount_cents),
    discountReason: sale.discount_reason,
    totalCents: cents(sale.total_cents),
    items: row.items.map((i) => ({
      variantId: i.variant_id,
      productName: i.product_name,
      sku: i.sku,
      size: i.size,
      colorLabel: i.color_label,
      inKit: i.bundle_id !== null,
      qty: i.qty,
      unitPriceCents: cents(i.unit_price_cents_snapshot),
      discountCents: cents(i.discount_cents),
    })),
    payments: row.payments.map((p) => ({
      ...toPayment(p, isVoided),
      receivedCents: p.received_cents === null ? null : cents(p.received_cents),
      changeCents: p.change_cents === null ? null : cents(p.change_cents),
      bankAccount: p.bank_account,
      installments: p.installments,
      externalRef: p.external_ref,
    })),
    voided:
      sale.void_reason === null || sale.void_created_at === null
        ? null
        : { reason: sale.void_reason, time: local(sale.void_created_at).time },
  };
}
