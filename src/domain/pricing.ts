// Preços e custos (passo 1.10, CONTEXTO §7.2 e §9): o que o dono digita na tela vira inteiro (mg,
// segundos, micro, pontos-base) sem passar por float, e volta a texto pt-BR sem perder nada. Também
// monta a "ficha" de uma variante: custo aberto, sugerido e margem real.
import { basisPoints, cents, micro, parseCents, type BasisPoints, type Cents } from './money.ts';
import {
  realMarginBp,
  suggestedPrice,
  unitCost,
  type CostSettings,
  type UnitCostBreakdown,
  type VariantCostInput,
} from './cost.ts';

// Inteiro sem milhar, com vírgula ou ponto e até N casas ("6,87", "0.2", "12").
const DECIMAL_TEXT = /^\d+(?:[.,]\d+)?$/;

/**
 * Texto positivo com até `fractionDigits` casas → inteiro escalado por 10^fractionDigits
 * ("6,87" com 3 → 6870). Vazio, negativo, milhar, casas demais ou grande demais → `null`.
 */
export function parseDecimal(input: string, fractionDigits: number): number | null {
  const text = input.trim();
  if (!DECIMAL_TEXT.test(text)) return null;
  const separator = text.search(/[.,]/);
  const intDigits = separator < 0 ? text : text.slice(0, separator);
  const fracDigits = separator < 0 ? '' : text.slice(separator + 1);
  if (fracDigits.length > fractionDigits) return null;
  const value = Number(intDigits + fracDigits.padEnd(fractionDigits, '0'));
  return Number.isSafeInteger(value) ? value : null;
}

/** Inteiro escalado → texto pt-BR sem zeros à direita (6870 com 3 → "6,87"; 0 → "0"). */
export function formatDecimal(scaled: number, fractionDigits: number): string {
  if (!Number.isSafeInteger(scaled) || scaled < 0) {
    throw new RangeError(`Valor precisa ser um inteiro ≥ 0, recebeu ${String(scaled)}`);
  }
  const text = String(scaled).padStart(fractionDigits + 1, '0');
  const intPart = text.slice(0, text.length - fractionDigits);
  const fracPart = text.slice(text.length - fractionDigits).replace(/0+$/, '');
  return fracPart === '' ? intPart : `${intPart},${fracPart}`;
}

/** a / b com half-up (a ≥ 0, b > 0), pelo resto exato. */
function divideHalfUp(a: number, b: number): number {
  const remainder = a % b;
  const whole = (a - remainder) / b;
  return remainder * 2 >= b ? whole + 1 : whole;
}

// Horas com até 4 casas: 1 h = 10.000 décimos de milésimo = 3600 s → s = x × 36 / 100.
const HOUR_FRACTION_DIGITS = 4;

/** Horas digitadas ("1,36") → segundos (4896), half-up no segundo. */
export function parseHours(input: string): number | null {
  const scaled = parseDecimal(input, HOUR_FRACTION_DIGITS);
  return scaled === null ? null : divideHalfUp(scaled * 36, 100);
}

/** Segundos → horas com até 4 casas ("1,36"). Ida e volta pelo `parseHours` dá o mesmo segundo. */
export function formatHours(seconds: number): string {
  if (!Number.isSafeInteger(seconds) || seconds < 0) {
    throw new RangeError(`Segundos precisam ser um inteiro ≥ 0, recebeu ${String(seconds)}`);
  }
  return formatDecimal(divideHalfUp(seconds * 100, 36), HOUR_FRACTION_DIGITS);
}

/** Limites do que a tela aceita (evitam estouro nas contas do §7.2 e erro de digitação absurdo). */
export const PRICING_LIMITS = {
  /** 10 kg. */
  weightMg: 10_000_000,
  /** 999 h. */
  printSeconds: 999 * 3600,
  /** 100 h de montagem. */
  assemblyMinutes: 6000,
  /** R$ 100.000,00. */
  priceCents: 10_000_000,
  /** R$ 100.000,00 por kg. */
  pricePerKgCents: 10_000_000,
  /** R$ 100 por kWh. */
  kwhPriceMicro: 100_000_000,
  /** 100 kWh por hora. */
  printerKwhPerHourMilli: 100_000,
  /** R$ 10.000,00 por hora. */
  laborPerHourCents: 1_000_000,
  /** 10.000 %. */
  marginBp: 1_000_000,
} as const;

function within(value: number | null, max: number): value is number {
  return value !== null && Number.isSafeInteger(value) && value >= 0 && value <= max;
}

/** Preço de venda em centavos aceito pela tela (> 0 e até o limite). */
export function isValidPrice(value: number): boolean {
  return value > 0 && within(value, PRICING_LIMITS.priceCents);
}

/** Preço por kg em centavos aceito pela tela (≥ 0 e até o limite). */
export function isValidPricePerKg(value: number): boolean {
  return within(value, PRICING_LIMITS.pricePerKgCents);
}

/** Entradas do custo já em inteiros (o caso de uso confere de novo o que a tela mandou). */
export function isValidVariantCost(fields: VariantCostFields): boolean {
  return (
    within(fields.weightMg, PRICING_LIMITS.weightMg) &&
    within(fields.printSeconds, PRICING_LIMITS.printSeconds) &&
    within(fields.assemblyMinutes, PRICING_LIMITS.assemblyMinutes)
  );
}

/** Parâmetros de custo já em inteiros. */
export function isValidCostSettings(settings: CostSettings): boolean {
  return (
    within(settings.kwhPriceMicro, PRICING_LIMITS.kwhPriceMicro) &&
    within(settings.printerKwhPerHourMilli, PRICING_LIMITS.printerKwhPerHourMilli) &&
    within(settings.laborPerHourCents, PRICING_LIMITS.laborPerHourCents) &&
    within(settings.defaultMarginBp, PRICING_LIMITS.marginBp)
  );
}

/** Mesmos parâmetros (salvar de novo sem mudar nada não cria versão). */
export function sameCostSettings(a: CostSettings, b: CostSettings): boolean {
  return (
    a.kwhPriceMicro === b.kwhPriceMicro &&
    a.printerKwhPerHourMilli === b.printerKwhPerHourMilli &&
    a.laborPerHourCents === b.laborPerHourCents &&
    a.defaultMarginBp === b.defaultMarginBp
  );
}

/** Preço de venda digitado (R$). Zero ou negativo é recusado: peça grátis vira desconto na venda. */
export function parsePrice(input: string): Cents | null {
  const value = parseCents(input);
  return value !== null && value > 0 && value <= PRICING_LIMITS.priceCents ? value : null;
}

/** Preço do filamento por kg digitado (R$, pode ser zero: filamento ganho). */
export function parsePricePerKg(input: string): Cents | null {
  const value = parseCents(input);
  return within(value, PRICING_LIMITS.pricePerKgCents) ? value : null;
}

export interface VariantCostText {
  /** Gramas ("6,87"). */
  readonly weight: string;
  /** Horas de impressão ("1,36"). */
  readonly hours: string;
  /** Minutos de montagem ("2"). */
  readonly assemblyMinutes: string;
}

export interface VariantCostFields {
  readonly weightMg: number;
  readonly printSeconds: number;
  readonly assemblyMinutes: number;
}

export type VariantCostField = keyof VariantCostText;

export type CheckedVariantCost =
  | { readonly ok: true; readonly fields: VariantCostFields }
  | { readonly ok: false; readonly error: 'invalid_field'; readonly field: VariantCostField };

/** Peso, tempo e montagem digitados → inteiros do banco (mg, s, min). */
export function checkVariantCost(text: VariantCostText): CheckedVariantCost {
  const weightMg = parseDecimal(text.weight, 3);
  if (!within(weightMg, PRICING_LIMITS.weightMg)) {
    return { ok: false, error: 'invalid_field', field: 'weight' };
  }
  const printSeconds = parseHours(text.hours);
  if (!within(printSeconds, PRICING_LIMITS.printSeconds)) {
    return { ok: false, error: 'invalid_field', field: 'hours' };
  }
  const assemblyMinutes = parseDecimal(text.assemblyMinutes, 0);
  if (!within(assemblyMinutes, PRICING_LIMITS.assemblyMinutes)) {
    return { ok: false, error: 'invalid_field', field: 'assemblyMinutes' };
  }
  return { ok: true, fields: { weightMg, printSeconds, assemblyMinutes } };
}

/** Campos da variante como a tela mostra para editar. */
export function variantCostText(fields: VariantCostFields): VariantCostText {
  return {
    weight: formatDecimal(fields.weightMg, 3),
    hours: formatHours(fields.printSeconds),
    assemblyMinutes: String(fields.assemblyMinutes),
  };
}

export interface CostSettingsText {
  /** R$ por kWh ("0,88"). */
  readonly kwhPrice: string;
  /** kWh por hora de impressão ("0,2"). */
  readonly printerKwhPerHour: string;
  /** R$ por hora de trabalho ("30,00"). */
  readonly laborPerHour: string;
  /** Margem padrão em % ("200"). */
  readonly marginPercent: string;
}

export type CostSettingsField = keyof CostSettingsText;

export type CheckedCostSettings =
  | { readonly ok: true; readonly settings: CostSettings }
  | { readonly ok: false; readonly error: 'invalid_field'; readonly field: CostSettingsField };

/** Parâmetros digitados → `CostSettings` (micro, milésimos, centavos, pontos-base). */
export function checkCostSettings(text: CostSettingsText): CheckedCostSettings {
  const kwhPriceMicro = parseDecimal(text.kwhPrice, 6);
  if (!within(kwhPriceMicro, PRICING_LIMITS.kwhPriceMicro)) {
    return { ok: false, error: 'invalid_field', field: 'kwhPrice' };
  }
  const printerKwhPerHourMilli = parseDecimal(text.printerKwhPerHour, 3);
  if (!within(printerKwhPerHourMilli, PRICING_LIMITS.printerKwhPerHourMilli)) {
    return { ok: false, error: 'invalid_field', field: 'printerKwhPerHour' };
  }
  const laborPerHourCents = parseCents(text.laborPerHour);
  if (!within(laborPerHourCents, PRICING_LIMITS.laborPerHourCents)) {
    return { ok: false, error: 'invalid_field', field: 'laborPerHour' };
  }
  const marginBp = parseDecimal(text.marginPercent, 2);
  if (!within(marginBp, PRICING_LIMITS.marginBp)) {
    return { ok: false, error: 'invalid_field', field: 'marginPercent' };
  }
  return {
    ok: true,
    settings: {
      kwhPriceMicro: micro(kwhPriceMicro),
      printerKwhPerHourMilli,
      laborPerHourCents: cents(laborPerHourCents),
      defaultMarginBp: basisPoints(marginBp),
    },
  };
}

/** Parâmetros como a tela mostra para editar. */
export function costSettingsText(settings: CostSettings): CostSettingsText {
  return {
    kwhPrice: formatDecimal(settings.kwhPriceMicro, 6),
    printerKwhPerHour: formatDecimal(settings.printerKwhPerHourMilli, 3),
    laborPerHour: formatDecimal(settings.laborPerHourCents, 2),
    marginPercent: formatDecimal(settings.defaultMarginBp, 2),
  };
}

/** Margem em pontos-base → "275%" / "−12,5%" (até 1 casa, half-up simétrico). */
export function formatMarginPercent(bp: BasisPoints): string {
  const tenths = divideHalfUp(Math.abs(bp), 10);
  const text = formatDecimal(tenths, 1);
  return bp < 0 && tenths > 0 ? `−${text}%` : `${text}%`;
}

export interface PriceSheet {
  readonly cost: UnitCostBreakdown;
  /** Preço sugerido com a margem padrão vigente. */
  readonly suggestedCents: Cents;
  /** `null` sem preço ou com custo zero. */
  readonly marginBp: BasisPoints | null;
}

/** Ficha de preço de uma variante: custo aberto, sugerido e margem real do preço atual. */
export function priceSheet(
  input: VariantCostInput,
  settings: CostSettings,
  priceCents: Cents | null,
): PriceSheet {
  const cost = unitCost(input, settings);
  return {
    cost,
    suggestedCents: suggestedPrice(cost.total, settings.defaultMarginBp),
    marginBp: priceCents === null ? null : realMarginBp(priceCents, cost.total),
  };
}

export type PriceChangePlan =
  | { readonly ok: true; readonly priceCents: Cents }
  | { readonly ok: false; readonly error: 'unchanged' };

/** Preço novo só grava se for diferente do vigente (a tabela de preços guarda cada troca). */
export function planPriceChange(current: Cents | null, next: Cents): PriceChangePlan {
  return current === next ? { ok: false, error: 'unchanged' } : { ok: true, priceCents: next };
}
