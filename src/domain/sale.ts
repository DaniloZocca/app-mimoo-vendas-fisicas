// Regras da venda (CONTEXTO §7.3, §7.4 e §10; D-24 e D-25). Só calcula e confere: quem lê o
// banco, gera ids e grava tudo numa transação é o caso de uso registerSale em src/application/.
// O app não recebe nem gera pagamento: registra forma, valor e conta (D-24).
import { allocateKitPriceItems, type StockLine } from './stock';
import { cents, multiplyCents, subtractCents, sumCents, type Cents } from './money';

// ---------------------------------------------------------------------------------------------
// short_code

/** `V-{letra}-{seq:4}`: `formatShortCode('A', 42)` → `V-A-0042`. Passa de 4 dígitos sem cortar. */
export function formatShortCode(letter: string, seq: number): string {
  if (!/^[A-Z]$/.test(letter)) {
    throw new RangeError(`Letra do aparelho precisa ser A–Z, recebeu ${letter}`);
  }
  if (!Number.isSafeInteger(seq) || seq < 1) {
    throw new RangeError(`Sequência da venda precisa ser inteira ≥ 1, recebeu ${String(seq)}`);
  }
  return `V-${letter}-${String(seq).padStart(4, '0')}`;
}

// ---------------------------------------------------------------------------------------------
// Totais

/** Uma linha do carrinho já com o preço vigente. `bundleId` preenchido = componente de kit. */
export interface SaleLine {
  readonly qty: number;
  readonly unitPrice: Cents;
  /** Desconto manual do item; em item de kit, o rateio do preço do kit (não é desconto concedido). */
  readonly discount: Cents;
  readonly bundleId: string | null;
}

export interface SaleTotals {
  readonly subtotal: Cents;
  /** Desconto da venda (sobre o subtotal). */
  readonly discount: Cents;
  readonly total: Cents;
  /** Desconto concedido de fato: desconto da venda + descontos de itens fora de kit. */
  readonly grantedDiscount: Cents;
  /** Diferença entre o preço cheio dos itens de kit e o preço do kit (separado pelo bundle_id). */
  readonly kitAllocation: Cents;
}

export type SaleTotalsError =
  | 'empty_cart'
  | 'invalid_qty'
  | 'invalid_discount'
  | 'item_discount_exceeds_line'
  | 'discount_exceeds_subtotal';

export type SaleTotalsResult =
  | { readonly ok: true; readonly totals: SaleTotals }
  | { readonly ok: false; readonly error: SaleTotalsError };

function isPositiveInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

/** subtotal = Σ(qty × preço − desconto do item); total = subtotal − desconto da venda ≥ 0. */
export function saleTotals(lines: readonly SaleLine[], saleDiscount: Cents): SaleTotalsResult {
  if (lines.length === 0) return { ok: false, error: 'empty_cart' };
  if (saleDiscount < 0) return { ok: false, error: 'invalid_discount' };
  const lineTotals: Cents[] = [];
  for (const line of lines) {
    if (!isPositiveInteger(line.qty)) return { ok: false, error: 'invalid_qty' };
    if (line.unitPrice < 0) throw new RangeError('Preço do item não pode ser negativo');
    if (line.discount < 0) return { ok: false, error: 'invalid_discount' };
    const full = multiplyCents(line.unitPrice, line.qty);
    if (line.discount > full) return { ok: false, error: 'item_discount_exceeds_line' };
    lineTotals.push(subtractCents(full, line.discount));
  }
  const subtotal = sumCents(lineTotals);
  if (saleDiscount > subtotal) return { ok: false, error: 'discount_exceeds_subtotal' };
  const looseDiscounts = sumCents(lines.filter((l) => l.bundleId === null).map((l) => l.discount));
  const kitAllocation = sumCents(lines.filter((l) => l.bundleId !== null).map((l) => l.discount));
  return {
    ok: true,
    totals: {
      subtotal,
      discount: saleDiscount,
      total: subtractCents(subtotal, saleDiscount),
      grantedDiscount: cents(saleDiscount + looseDiscounts),
      kitAllocation,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Kits

export interface KitSaleLine extends SaleLine {
  readonly variantId: string;
  readonly bundleId: string;
}

export interface KitItem {
  readonly variantId: string;
  readonly unitPrice: Cents;
  readonly qty: number;
}

export type KitSaleLinesResult<Item extends KitItem> =
  | { readonly ok: true; readonly lines: readonly (Item & KitSaleLine)[] }
  | { readonly ok: false; readonly error: 'invalid_qty' | 'kit_price_above_items' };

/**
 * `kitQty` kits viram um item por componente: quantidade × kits, preço cheio no snapshot e o
 * rateio (§7.4, sobra no primeiro item) como desconto, de modo que as linhas somam o preço dos kits.
 * Campos extras de cada item (ex.: custo) seguem na linha.
 */
export function kitSaleLines<Item extends KitItem>(input: {
  readonly bundleId: string;
  readonly kitPrice: Cents;
  readonly kitQty: number;
  readonly items: readonly Item[];
}): KitSaleLinesResult<Item> {
  if (!isPositiveInteger(input.kitQty)) return { ok: false, error: 'invalid_qty' };
  const items = input.items.map((item) => ({ ...item, qty: item.qty * input.kitQty }));
  const lines: (Item & KitSaleLine)[] = [];
  const kitTotal = multiplyCents(input.kitPrice, input.kitQty);
  for (const { item, share } of allocateKitPriceItems(kitTotal, items)) {
    const discount = multiplyCents(item.unitPrice, item.qty) - share;
    if (discount < 0) return { ok: false, error: 'kit_price_above_items' };
    lines.push({ ...item, discount: cents(discount), bundleId: input.bundleId });
  }
  return { ok: true, lines };
}

// ---------------------------------------------------------------------------------------------
// Estoque

/** Motivo da movimentação `sale` vendida sem saldo ("vender mesmo assim"): marca a divergência. */
export const SOLD_WITHOUT_STOCK_REASON = 'Vendido sem saldo';

/** Soma a baixa por variante (itens soltos e componentes de kit), na ordem em que aparecem. */
export function aggregateStockLines(lines: readonly StockLine[]): StockLine[] {
  const totals = new Map<string, number>();
  for (const line of lines) {
    totals.set(line.variantId, (totals.get(line.variantId) ?? 0) + line.qty);
  }
  return [...totals].map(([variantId, qty]) => ({ variantId, qty }));
}

// ---------------------------------------------------------------------------------------------
// Pagamentos (só registro, D-24)

export type PaymentMethod = 'cash' | 'pix_static' | 'card_machine' | 'other';
export type CardType = 'debit' | 'credit';
export type PaymentStatus = 'confirmed' | 'pending_confirmation';

export interface PaymentInput {
  readonly method: PaymentMethod;
  readonly amount: Cents;
  /** Só dinheiro: quanto o cliente entregou. `null` = valor exato. */
  readonly received: Cents | null;
  /** Obrigatório e só em cartão. */
  readonly cardType: CardType | null;
  /** Só no crédito. */
  readonly installments: number | null;
}

export interface CheckedPayment {
  readonly method: PaymentMethod;
  readonly amount: Cents;
  readonly received: Cents | null;
  readonly change: Cents | null;
  readonly cardType: CardType | null;
  readonly installments: number | null;
  readonly status: PaymentStatus;
}

export type PaymentError =
  | 'invalid_amount'
  | 'received_not_cash'
  | 'cash_received_short'
  | 'card_type_required'
  | 'card_type_not_card'
  | 'installments_not_credit'
  | 'invalid_installments';

export type CheckPaymentsResult =
  | { readonly ok: true; readonly payments: readonly CheckedPayment[]; readonly change: Cents }
  | { readonly ok: false; readonly error: PaymentError; readonly index: number }
  | { readonly ok: false; readonly error: 'payments_mismatch' };

/** Pix nasce "a conferir" (contra comprovante falso); o app nunca afirma que o Pix caiu. */
export function paymentStatus(method: PaymentMethod): PaymentStatus {
  return method === 'pix_static' ? 'pending_confirmation' : 'confirmed';
}

function checkPayment(p: PaymentInput): CheckedPayment | PaymentError {
  if (p.amount <= 0) return 'invalid_amount';
  if (p.method === 'card_machine' && p.cardType === null) return 'card_type_required';
  if (p.method !== 'card_machine' && p.cardType !== null) return 'card_type_not_card';
  if (p.installments !== null) {
    if (p.cardType !== 'credit') return 'installments_not_credit';
    if (!isPositiveInteger(p.installments)) return 'invalid_installments';
  }
  let received: Cents | null = null;
  let change: Cents | null = null;
  if (p.method === 'cash') {
    received = p.received ?? p.amount;
    if (received < p.amount) return 'cash_received_short';
    change = subtractCents(received, p.amount);
  } else if (p.received !== null) {
    return 'received_not_cash';
  }
  return {
    method: p.method,
    amount: p.amount,
    received,
    change,
    cardType: p.cardType,
    installments: p.installments,
    status: paymentStatus(p.method),
  };
}

/** Soma dos pagamentos = total (total zero = nenhum pagamento). Troco = recebido − valor. */
export function checkPayments(
  total: Cents,
  payments: readonly PaymentInput[],
): CheckPaymentsResult {
  const checked: CheckedPayment[] = [];
  for (const [index, payment] of payments.entries()) {
    const result = checkPayment(payment);
    if (typeof result === 'string') return { ok: false, error: result, index };
    checked.push(result);
  }
  if (sumCents(checked.map((p) => p.amount)) !== total) {
    return { ok: false, error: 'payments_mismatch' };
  }
  return {
    ok: true,
    payments: checked,
    change: sumCents(checked.map((p) => p.change ?? cents(0))),
  };
}
