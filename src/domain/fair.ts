// Feira (passo 1.8, CONTEXTO §7.5; D-30). Regras puras: dados da abertura, resumo do estoque da
// feira a partir do livro-razão do local dela, contagem no fechamento, resultado (faturamento, CMV,
// lucros), soma por forma de pagamento, caixa esperado e mais vendidos. Quem grava (numa transação)
// é o caso de uso em src/application/fair/.
import {
  addCents,
  cents,
  microToCents,
  multiplyMicro,
  subtractCents,
  sumMicro,
  type Cents,
  type Micro,
} from './money';
import { SOLD_WITHOUT_STOCK_REASON, type CardType, type PaymentMethod } from './sale';
import type { StockMovementType } from './stock';

export const FAIR_NAME_MAX = 60;

/** Motivo do ajuste que a contagem do fechamento grava onde a sobra difere da esperada. */
export const COUNT_ADJUST_REASON = 'Contagem no fechamento';

// ---------------------------------------------------------------------------------------------
// Abertura

export interface FairInput {
  readonly name: string;
  readonly venue: string;
  readonly city: string;
  /** `aaaa-mm-dd` (dia local). */
  readonly startsOn: string;
  readonly endsOn: string;
  readonly boothCostCents: number;
  readonly travelCostCents: number;
  /** Fundo de troco levado (0 = nenhum). */
  readonly cashFundCents: number;
}

export interface CheckedFair {
  readonly name: string;
  readonly venue: string | null;
  readonly city: string | null;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly boothCostCents: Cents;
  readonly travelCostCents: Cents;
  readonly cashFundCents: Cents;
}

export type FairInputError =
  'name_required' | 'name_too_long' | 'invalid_date' | 'ends_before_starts' | 'invalid_amount';

export type FairInputResult =
  | { readonly ok: true; readonly fair: CheckedFair }
  | { readonly ok: false; readonly error: FairInputError };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Data de calendário que existe, no formato `aaaa-mm-dd`. */
export function isValidDate(text: string): boolean {
  if (!DATE.test(text)) return false;
  const year = Number(text.slice(0, 4));
  const month = Number(text.slice(5, 7));
  const day = Number(text.slice(8, 10));
  if (month < 1 || month > 12) return false;
  // Dia 0 do mês seguinte = último dia deste (data fixa, não é o relógio).
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day >= 1 && day <= daysInMonth;
}

function isAmount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function optionalText(text: string): string | null {
  const trimmed = text.trim();
  return trimmed === '' ? null : trimmed;
}

export function checkFairInput(input: FairInput): FairInputResult {
  const name = input.name.trim();
  if (name === '') return { ok: false, error: 'name_required' };
  if (name.length > FAIR_NAME_MAX) return { ok: false, error: 'name_too_long' };
  if (!isValidDate(input.startsOn) || !isValidDate(input.endsOn)) {
    return { ok: false, error: 'invalid_date' };
  }
  if (input.endsOn < input.startsOn) return { ok: false, error: 'ends_before_starts' };
  if (
    !isAmount(input.boothCostCents) ||
    !isAmount(input.travelCostCents) ||
    !isAmount(input.cashFundCents)
  ) {
    return { ok: false, error: 'invalid_amount' };
  }
  return {
    ok: true,
    fair: {
      name,
      venue: optionalText(input.venue),
      city: optionalText(input.city),
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      boothCostCents: cents(input.boothCostCents),
      travelCostCents: cents(input.travelCostCents),
      cashFundCents: cents(input.cashFundCents),
    },
  };
}

/** Fechar antes do último dia da feira pede confirmação (pedido do dono). */
export function isEarlyClose(endsOn: string, todayLocal: string): boolean {
  return todayLocal < endsOn;
}

/** `2026-12-07` → `07/12` (aviso "A feira vai até dd/mm"). */
export function dayMonth(date: string): string {
  if (!DATE.test(date)) throw new RangeError(`Data inválida: ${date}`);
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

// ---------------------------------------------------------------------------------------------
// Estoque da feira (livro-razão do local da feira)

export interface FairMovement {
  readonly variantId: string;
  readonly type: StockMovementType;
  /** Com sinal. */
  readonly qty: number;
  readonly reason: string | null;
}

export interface FairStockLine {
  readonly variantId: string;
  /** Levado do Ateliê (alocações). */
  readonly taken: number;
  readonly sold: number;
  /** Devolvido à feira por estorno. */
  readonly voided: number;
  /** Ajustes e perdas durante a feira (fora a contagem do fechamento). */
  readonly adjusted: number;
  /** Sobra esperada antes da contagem: levado − vendido + estornado + ajustes. */
  readonly expectedLeft: number;
  /** Diferença da contagem do fechamento (contado − esperado). */
  readonly countDiff: number;
  /** Voltou ao Ateliê no fechamento. */
  readonly returned: number;
  /** Saldo atual no local da feira (0 depois de fechar). */
  readonly balance: number;
  readonly soldWithoutStock: boolean;
  /** Vendido sem saldo, sobra esperada negativa ou contagem diferente. */
  readonly divergent: boolean;
}

interface MutableLine {
  taken: number;
  sold: number;
  voided: number;
  adjusted: number;
  countDiff: number;
  returned: number;
  soldWithoutStock: boolean;
}

/** Resumo por SKU, na ordem em que cada SKU aparece no livro-razão. */
export function fairStockSummary(movements: readonly FairMovement[]): FairStockLine[] {
  const lines = new Map<string, MutableLine>();
  for (const m of movements) {
    let line = lines.get(m.variantId);
    if (line === undefined) {
      line = {
        taken: 0,
        sold: 0,
        voided: 0,
        adjusted: 0,
        countDiff: 0,
        returned: 0,
        soldWithoutStock: false,
      };
      lines.set(m.variantId, line);
    }
    switch (m.type) {
      case 'allocate_in':
      case 'allocate_out':
        line.taken += m.qty;
        break;
      case 'sale':
        line.sold -= m.qty;
        if (m.reason === SOLD_WITHOUT_STOCK_REASON) line.soldWithoutStock = true;
        break;
      case 'sale_void':
        line.voided += m.qty;
        break;
      case 'return_out':
        line.returned -= m.qty;
        break;
      case 'adjust':
        if (m.reason === COUNT_ADJUST_REASON) line.countDiff += m.qty;
        else line.adjusted += m.qty;
        break;
      default:
        line.adjusted += m.qty;
    }
  }
  return [...lines].map(([variantId, l]) => {
    const expectedLeft = l.taken - l.sold + l.voided + l.adjusted;
    return {
      variantId,
      ...l,
      expectedLeft,
      balance: expectedLeft + l.countDiff - l.returned,
      divergent: l.soldWithoutStock || expectedLeft < 0 || l.countDiff !== 0,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Fechamento

export interface ClosingLine {
  readonly variantId: string;
  readonly expectedLeft: number;
  /** Contado (padrão: a sobra esperada; negativa vira 0). Volta inteiro ao Ateliê. */
  readonly counted: number;
  /** contado − esperado: vira ajuste "Contagem no fechamento" quando ≠ 0. */
  readonly diff: number;
}

export type ClosingPlanResult =
  | { readonly ok: true; readonly lines: readonly ClosingLine[] }
  | {
      readonly ok: false;
      readonly error: 'invalid_count' | 'unknown_variant';
      readonly variantId: string;
    };

/**
 * A contagem vem preenchida com a sobra esperada (pedido do dono): `counted` só traz as linhas que
 * o operador mudou; `null` = "Tudo confere".
 */
export function closingPlan(
  expected: readonly { readonly variantId: string; readonly expectedLeft: number }[],
  counted: readonly { readonly variantId: string; readonly qty: number }[] | null,
): ClosingPlanResult {
  const counts = new Map<string, number>();
  for (const c of counted ?? []) {
    if (!expected.some((e) => e.variantId === c.variantId)) {
      return { ok: false, error: 'unknown_variant', variantId: c.variantId };
    }
    if (!Number.isSafeInteger(c.qty) || c.qty < 0) {
      return { ok: false, error: 'invalid_count', variantId: c.variantId };
    }
    counts.set(c.variantId, c.qty);
  }
  return {
    ok: true,
    lines: expected.map(({ variantId, expectedLeft }) => {
      const count = counts.get(variantId) ?? Math.max(expectedLeft, 0);
      return { variantId, expectedLeft, counted: count, diff: count - expectedLeft };
    }),
  };
}

// ---------------------------------------------------------------------------------------------
// Resultado

export interface FairResultInput {
  readonly sales: readonly { readonly totalCents: Cents; readonly voided: boolean }[];
  readonly items: readonly {
    readonly qty: number;
    readonly unitCostMicro: Micro;
    readonly voided: boolean;
  }[];
  readonly boothCostCents: Cents;
  readonly travelCostCents: Cents;
  /** Taxas da maquininha: 0 enquanto a P8 estiver aberta (a tela avisa). */
  readonly cardFeesCents: Cents;
}

export interface FairResult {
  readonly salesCount: number;
  readonly voidedCount: number;
  readonly revenueCents: Cents;
  /** Σ qty × custo snapshot, arredondado half-up uma vez só, na soma. */
  readonly cmvCents: Cents;
  readonly grossProfitCents: Cents;
  readonly boothCostCents: Cents;
  readonly travelCostCents: Cents;
  readonly cardFeesCents: Cents;
  /** bruto − banca − deslocamento − taxas. */
  readonly netProfitCents: Cents;
}

export function fairResult(input: FairResultInput): FairResult {
  const valid = input.sales.filter((s) => !s.voided);
  const revenue = valid.reduce((sum, s) => addCents(sum, s.totalCents), cents(0));
  const cmv = microToCents(
    sumMicro(
      input.items.filter((i) => !i.voided).map((i) => multiplyMicro(i.unitCostMicro, i.qty)),
    ),
  );
  const gross = subtractCents(revenue, cmv);
  const costs = [input.boothCostCents, input.travelCostCents, input.cardFeesCents];
  return {
    salesCount: valid.length,
    voidedCount: input.sales.length - valid.length,
    revenueCents: revenue,
    cmvCents: cmv,
    grossProfitCents: gross,
    boothCostCents: input.boothCostCents,
    travelCostCents: input.travelCostCents,
    cardFeesCents: input.cardFeesCents,
    netProfitCents: costs.reduce(subtractCents, gross),
  };
}

// ---------------------------------------------------------------------------------------------
// Formas de pagamento e caixa

export interface PaymentTotals {
  readonly cash: Cents;
  readonly pix: Cents;
  readonly debit: Cents;
  readonly credit: Cents;
  readonly other: Cents;
}

export type PaymentBucket = keyof PaymentTotals;

function bucketOf(method: PaymentMethod, cardType: CardType | null): PaymentBucket {
  switch (method) {
    case 'cash':
      return 'cash';
    case 'pix_static':
      return 'pix';
    case 'card_machine':
      return cardType === 'credit' ? 'credit' : 'debit';
    case 'other':
      return 'other';
  }
}

/** Soma por forma, só dos pagamentos de vendas não estornadas. */
export function paymentBreakdown(
  payments: readonly {
    readonly method: PaymentMethod;
    readonly cardType: CardType | null;
    readonly amountCents: Cents;
    readonly voided: boolean;
  }[],
): PaymentTotals {
  const totals = {
    cash: cents(0),
    pix: cents(0),
    debit: cents(0),
    credit: cents(0),
    other: cents(0),
  };
  for (const p of payments) {
    if (p.voided) continue;
    const bucket = bucketOf(p.method, p.cardType);
    totals[bucket] = addCents(totals[bucket], p.amountCents);
  }
  return totals;
}

/** Dinheiro que deve estar na caixa: vendas em dinheiro não estornadas + fundo de troco. */
export function expectedCash(totals: PaymentTotals, cashFundCents: Cents): Cents {
  return addCents(totals.cash, cashFundCents);
}

// ---------------------------------------------------------------------------------------------
// Mais vendidos

/** Soma por chave e devolve as `n` maiores; empate pela ordem em que a chave apareceu. */
export function topByQty(
  entries: readonly { readonly key: string; readonly qty: number }[],
  n: number,
): { key: string; qty: number }[] {
  const totals = new Map<string, number>();
  for (const e of entries) totals.set(e.key, (totals.get(e.key) ?? 0) + e.qty);
  return [...totals]
    .map(([key, qty], order) => ({ key, qty, order }))
    .sort((a, b) => b.qty - a.qty || a.order - b.order)
    .slice(0, n)
    .map(({ key, qty }) => ({ key, qty }));
}
