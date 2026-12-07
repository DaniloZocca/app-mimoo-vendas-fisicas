// Estoque como livro-razão append-only (CONTEXTO §6, §7.3, §7.4; D-3). O domínio só calcula
// saldos e monta rascunhos de movimentação: quem grava (numa transação) e gera os IDs é o caso de
// uso em src/application/. Nada aqui altera ou apaga uma movimentação: estorno e ajuste são novas.
import { cents, type Cents } from './money';

export type StockMovementType =
  | 'production_in'
  | 'allocate_out'
  | 'allocate_in'
  | 'sale'
  | 'sale_void'
  | 'adjust'
  | 'return_out'
  | 'return_in'
  | 'loss';

/** Movimentação ainda sem id/data/aparelho (o caso de uso completa). `qty` tem sinal. */
export interface StockMovementDraft {
  readonly variantId: string;
  readonly locationId: string;
  readonly qty: number;
  readonly type: StockMovementType;
  readonly refId: string | null;
  readonly reason: string | null;
}

export type StockError = 'invalid_qty' | 'insufficient_stock' | 'same_location';

function isPositiveQty(qty: number): boolean {
  return Number.isSafeInteger(qty) && qty > 0;
}

function positiveQty(qty: number, what: string): number {
  if (!isPositiveQty(qty)) {
    throw new RangeError(`${what} precisa ser um inteiro maior que zero, recebeu ${String(qty)}`);
  }
  return qty;
}

function requiredReason(reason: string, what: string): string {
  const trimmed = reason.trim();
  if (trimmed === '') throw new RangeError(`${what} exige motivo`);
  return trimmed;
}

function draft(
  variantId: string,
  locationId: string,
  qty: number,
  type: StockMovementType,
  refId: string | null,
  reason: string | null,
): StockMovementDraft {
  return { variantId, locationId, qty, type, refId, reason };
}

// ---------------------------------------------------------------------------------------------
// Saldo = SUM(qty) GROUP BY variant_id, location_id

function addQty(total: number, qty: number): number {
  const sum = total + qty;
  if (!Number.isSafeInteger(qty) || !Number.isSafeInteger(sum)) {
    throw new RangeError(`Quantidade inválida no livro de estoque: ${String(qty)}`);
  }
  return sum;
}

export function balanceOf(
  movements: readonly StockMovementDraft[],
  variantId: string,
  locationId: string,
): number {
  return movements
    .filter((m) => m.variantId === variantId && m.locationId === locationId)
    .reduce((total, m) => addQty(total, m.qty), 0);
}

/** Saldo de todos os pares: variantId → locationId → saldo. */
export function balances(
  movements: readonly StockMovementDraft[],
): Map<string, Map<string, number>> {
  const result = new Map<string, Map<string, number>>();
  for (const m of movements) {
    const byLocation = result.get(m.variantId) ?? new Map<string, number>();
    byLocation.set(m.locationId, addQty(byLocation.get(m.locationId) ?? 0, m.qty));
    result.set(m.variantId, byLocation);
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// Venda e estorno

export type SaleStockCheck =
  | { readonly ok: true; readonly divergence: boolean }
  | { readonly ok: false; readonly error: 'invalid_qty' | 'insufficient_stock' };

/**
 * Vender exige saldo ≥ qty no local do aparelho. Sem saldo, só com "vender mesmo assim" (o
 * operador confirma no aviso, qualquer aparelho, D-26), e a venda fica marcada como divergência.
 */
export function checkSaleStock(input: {
  readonly balance: number;
  readonly qty: number;
  readonly sellAnyway: boolean;
}): SaleStockCheck {
  if (!isPositiveQty(input.qty)) return { ok: false, error: 'invalid_qty' };
  if (input.balance >= input.qty) return { ok: true, divergence: false };
  if (input.sellAnyway) return { ok: true, divergence: true };
  return { ok: false, error: 'insufficient_stock' };
}

export interface StockLine {
  readonly variantId: string;
  readonly qty: number;
}

/** Baixa de cada linha vendida no local do aparelho (kits já expandidos com `kitLines`). */
export function saleMovements(input: {
  readonly locationId: string;
  readonly refId: string;
  readonly lines: readonly StockLine[];
}): StockMovementDraft[] {
  return input.lines.map((line) =>
    draft(
      line.variantId,
      input.locationId,
      0 - positiveQty(line.qty, 'Quantidade vendida'),
      'sale',
      input.refId,
      null,
    ),
  );
}

/** Estorno: devolve ao mesmo local o que a venda baixou (novas movimentações `sale_void`). */
export function voidSaleMovements(
  sale: readonly StockMovementDraft[],
  refId: string,
): StockMovementDraft[] {
  return sale.map((m) => {
    if (m.type !== 'sale') {
      throw new RangeError(`Estorno só desfaz movimentações de venda, recebeu ${m.type}`);
    }
    return draft(m.variantId, m.locationId, 0 - m.qty, 'sale_void', refId, null);
  });
}

// ---------------------------------------------------------------------------------------------
// Produção, ajuste e perda

export function productionInMovement(input: {
  readonly variantId: string;
  readonly locationId: string;
  readonly qty: number;
}): StockMovementDraft {
  const qty = positiveQty(input.qty, 'Quantidade produzida');
  return draft(input.variantId, input.locationId, qty, 'production_in', null, null);
}

/** Ajuste de contagem: qty com sinal (≠ 0) e motivo obrigatório. */
export function adjustMovement(input: {
  readonly variantId: string;
  readonly locationId: string;
  readonly qty: number;
  readonly reason: string;
}): StockMovementDraft {
  if (!Number.isSafeInteger(input.qty) || input.qty === 0) {
    throw new RangeError(`Ajuste precisa de quantidade inteira diferente de zero`);
  }
  const reason = requiredReason(input.reason, 'Ajuste');
  return draft(input.variantId, input.locationId, input.qty, 'adjust', null, reason);
}

/** Perda: informe quanto perdeu (positivo); a movimentação baixa. Motivo obrigatório. */
export function lossMovement(input: {
  readonly variantId: string;
  readonly locationId: string;
  readonly qty: number;
  readonly reason: string;
}): StockMovementDraft {
  const qty = positiveQty(input.qty, 'Quantidade perdida');
  const reason = requiredReason(input.reason, 'Perda');
  return draft(input.variantId, input.locationId, 0 - qty, 'loss', null, reason);
}

// ---------------------------------------------------------------------------------------------
// Tela Estoque (1.9): mesmas regras, mas erro de quem digita volta como `{ ok: false }` (a tela
// mostra) em vez de RangeError.

export const STOCK_REASON_MAX = 120;

export type StockEntryError =
  'invalid_qty' | 'no_change' | 'insufficient_stock' | 'reason_required' | 'reason_too_long';

export type StockEntryPlan =
  | { readonly ok: true; readonly movement: StockMovementDraft }
  | { readonly ok: false; readonly error: StockEntryError };

type ReasonCheck =
  | { readonly ok: true; readonly reason: string }
  | { readonly ok: false; readonly error: 'reason_required' | 'reason_too_long' };

function checkReason(text: string): ReasonCheck {
  const reason = text.trim();
  if (reason === '') return { ok: false, error: 'reason_required' };
  if (reason.length > STOCK_REASON_MAX) return { ok: false, error: 'reason_too_long' };
  return { ok: true, reason };
}

function knownBalance(balance: number): number {
  if (!Number.isSafeInteger(balance)) {
    throw new RangeError(`Saldo inválido no livro de estoque: ${String(balance)}`);
  }
  return balance;
}

export function planProduction(input: {
  readonly variantId: string;
  readonly locationId: string;
  readonly qty: number;
}): StockEntryPlan {
  if (!isPositiveQty(input.qty)) return { ok: false, error: 'invalid_qty' };
  return { ok: true, movement: productionInMovement(input) };
}

/** Ajuste por contagem: grava `contado − saldo` (nada se forem iguais). */
export function planCountAdjust(input: {
  readonly variantId: string;
  readonly locationId: string;
  readonly balance: number;
  readonly counted: number;
  readonly reason: string;
}): StockEntryPlan {
  const balance = knownBalance(input.balance);
  if (!Number.isSafeInteger(input.counted) || input.counted < 0) {
    return { ok: false, error: 'invalid_qty' };
  }
  if (input.counted === balance) return { ok: false, error: 'no_change' };
  const reason = checkReason(input.reason);
  if (!reason.ok) return reason;
  const qty = input.counted - balance;
  return { ok: true, movement: adjustMovement({ ...input, qty, reason: reason.reason }) };
}

/** Perda: quanto perdeu (positivo) e ≤ saldo do local; mais que isso é caso de ajuste. */
export function planLoss(input: {
  readonly variantId: string;
  readonly locationId: string;
  readonly balance: number;
  readonly qty: number;
  readonly reason: string;
}): StockEntryPlan {
  const balance = knownBalance(input.balance);
  if (!isPositiveQty(input.qty)) return { ok: false, error: 'invalid_qty' };
  if (input.qty > balance) return { ok: false, error: 'insufficient_stock' };
  const reason = checkReason(input.reason);
  if (!reason.ok) return reason;
  return { ok: true, movement: lossMovement({ ...input, reason: reason.reason }) };
}

// ---------------------------------------------------------------------------------------------
// Transferência (alocação para a feira ou devolução ao Ateliê)

export type TransferResult =
  | {
      readonly ok: true;
      readonly movements: readonly [StockMovementDraft, StockMovementDraft];
    }
  | { readonly ok: false; readonly error: StockError };

const TRANSFER_TYPES = {
  allocate: ['allocate_out', 'allocate_in'],
  return: ['return_out', 'return_in'],
} as const;

/**
 * qty > 0 e ≤ saldo da origem. Gera o par saída/entrada com o mesmo `refId`; o caso de uso grava
 * os dois na mesma transação.
 */
export function transferMovements(input: {
  readonly variantId: string;
  readonly fromLocationId: string;
  readonly toLocationId: string;
  readonly qty: number;
  readonly sourceBalance: number;
  readonly refId: string;
  readonly kind: keyof typeof TRANSFER_TYPES;
}): TransferResult {
  if (!isPositiveQty(input.qty)) return { ok: false, error: 'invalid_qty' };
  if (input.fromLocationId === input.toLocationId) return { ok: false, error: 'same_location' };
  if (input.qty > input.sourceBalance) return { ok: false, error: 'insufficient_stock' };
  const [outType, inType] = TRANSFER_TYPES[input.kind];
  return {
    ok: true,
    movements: [
      draft(input.variantId, input.fromLocationId, 0 - input.qty, outType, input.refId, null),
      draft(input.variantId, input.toLocationId, input.qty, inType, input.refId, null),
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// Kits

/** Disponível = min(⌊saldo / qty⌋) dos componentes; saldo negativo conta como 0. */
export function kitAvailable(
  components: readonly { readonly qty: number; readonly balance: number }[],
): number {
  if (components.length === 0) throw new RangeError('Kit sem componentes');
  return Math.min(
    ...components.map((c) => {
      const qty = positiveQty(c.qty, 'Quantidade do componente do kit');
      return c.balance <= 0 ? 0 : Math.floor(c.balance / qty);
    }),
  );
}

/** Linhas de baixa de `kitQty` kits: cada componente × quantidade de kits. */
export function kitLines(components: readonly StockLine[], kitQty: number): StockLine[] {
  const kits = positiveQty(kitQty, 'Quantidade de kits');
  return components.map((c) => ({
    variantId: c.variantId,
    qty: positiveQty(c.qty * kits, 'Quantidade do componente do kit'),
  }));
}

function safeProduct(a: number, b: number): number {
  const product = a * b;
  if (!Number.isSafeInteger(product)) {
    throw new RangeError('Rateio do kit estoura o inteiro seguro');
  }
  return product;
}

/**
 * Rateia o preço do kit entre as linhas proporcionalmente ao preço cheio (preço unitário × qty).
 * Cada parte é arredondada para baixo e os centavos que sobram vão para o primeiro item, então a
 * soma das partes é sempre igual ao preço do kit. Devolve o valor total de cada linha.
 */
export function allocateKitPrice(
  kitPrice: Cents,
  items: readonly { readonly unitPrice: Cents; readonly qty: number }[],
): Cents[] {
  return allocateKitPriceItems(kitPrice, items).map(({ share }) => share);
}

/** Igual a `allocateKitPrice`, mas devolve cada item junto da sua parte (mesma ordem). */
export function allocateKitPriceItems<
  Item extends { readonly unitPrice: Cents; readonly qty: number },
>(kitPrice: Cents, items: readonly Item[]): { readonly item: Item; readonly share: Cents }[] {
  if (items.length === 0) throw new RangeError('Kit sem itens');
  if (kitPrice < 0) throw new RangeError('Preço do kit não pode ser negativo');
  const weighted = items.map((item) => {
    if (item.unitPrice < 0) throw new RangeError('Preço cheio não pode ser negativo');
    const weight = safeProduct(item.unitPrice, positiveQty(item.qty, 'Quantidade do item do kit'));
    return { item, weight };
  });
  const totalWeight = weighted.reduce((sum, w) => cents(sum + w.weight), 0);
  if (totalWeight === 0) throw new RangeError('Kit sem preço cheio: não há como ratear');
  // kitPrice × peso é inteiro exato; o resto sai antes da divisão, então ela é exata.
  const shares = weighted.map(({ item, weight }) => {
    const numerator = safeProduct(kitPrice, weight);
    return { item, share: (numerator - (numerator % totalWeight)) / totalWeight };
  });
  const leftover = kitPrice - shares.reduce((sum, s) => sum + s.share, 0);
  return shares.map(({ item, share }, index) => ({
    item,
    share: cents(index === 0 ? share + leftover : share),
  }));
}
