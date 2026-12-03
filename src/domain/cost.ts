// Custo de produção por unidade (CONTEXTO §7.2). Tudo em inteiros: cada parcela é uma divisão
// inteira com half-up, feita sobre o resto exato (sem divisão em float que possa errar).
import {
  basisPoints,
  cents,
  micro,
  multiplyMicro,
  sumMicro,
  type BasisPoints,
  type Cents,
  type Micro,
} from './money.ts';

/** Parâmetros de custo vigentes (tabela `cost_settings`). */
export interface CostSettings {
  /** Preço do kWh: R$ 0,88 → 880.000. */
  readonly kwhPriceMicro: Micro;
  /** Consumo da impressora em milésimos de kWh por hora: 0,2 → 200. */
  readonly printerKwhPerHourMilli: number;
  /** Hora de trabalho: R$ 30 → 3000. */
  readonly laborPerHourCents: Cents;
  /** Margem padrão sobre o custo: 200% → 20.000. */
  readonly defaultMarginBp: BasisPoints;
}

/** Componente (peça extra ou embalagem) usado por unidade. */
export interface ComponentUse {
  readonly qty: number;
  readonly unitCostMicro: Micro;
}

/** O que uma variante (SKU) consome para ser produzida. */
export interface VariantCostInput {
  readonly weightMg: number;
  /** Preço do filamento por kg; `null` quando o custo do filamento não entra (ex.: Flor). */
  readonly filamentPricePerKgCents: Cents | null;
  readonly printSeconds: number;
  readonly assemblyMinutes: number;
  /** Peças e embalagem padrão. */
  readonly components: readonly ComponentUse[];
}

export interface UnitCostBreakdown {
  readonly filament: Micro;
  readonly energy: Micro;
  readonly assembly: Micro;
  readonly components: Micro;
  readonly total: Micro;
}

const MILLIGRAMS_PER_KG_OVER_MICRO_PER_CENT = 100; // (mg/kg = 10^6) / (micro/centavo = 10^4)
const SECONDS_PER_HOUR_TIMES_MILLI = 3_600_000;
const MICRO_PER_CENT = 10_000;
const MINUTES_PER_HOUR = 60;
const BP_PER_UNIT = 10_000;

function nonNegativeInteger(value: number, what: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${what} precisa ser um inteiro ≥ 0, recebeu ${String(value)}`);
  }
  return value;
}

function safeProduct(factors: readonly number[], what: string): number {
  const product = factors.reduce((acc, factor) => acc * factor, 1);
  if (!Number.isSafeInteger(product)) {
    throw new RangeError(`${what}: conta passou do inteiro seguro`);
  }
  return product;
}

/**
 * numerator / denominator com half-up simétrico (−x,5 → −(x+1)). `denominator` > 0.
 * Usa o resto (exato para inteiros seguros) para que a divisão final seja exata.
 */
function divideHalfUp(numerator: number, denominator: number): number {
  const magnitude = Math.abs(numerator);
  const remainder = magnitude % denominator;
  const whole = (magnitude - remainder) / denominator;
  const rounded = remainder * 2 >= denominator ? whole + 1 : whole;
  return numerator < 0 ? -rounded : rounded; // −0 vira 0 em micro()/cents()/basisPoints()
}

/** filamento = round(weight_mg × price_per_kg_cents / 100) [micro]. */
export function filamentCost(weightMg: number, pricePerKgCents: Cents | null): Micro {
  nonNegativeInteger(weightMg, 'Peso (mg)');
  if (pricePerKgCents === null) return micro(0);
  nonNegativeInteger(pricePerKgCents, 'Preço do filamento (centavos/kg)');
  const numerator = safeProduct([weightMg, pricePerKgCents], 'Filamento');
  return micro(divideHalfUp(numerator, MILLIGRAMS_PER_KG_OVER_MICRO_PER_CENT));
}

/** energia = round(print_seconds × kwh_per_hour_milli × kwh_price_micro / 3.600.000) [micro]. */
export function energyCost(
  printSeconds: number,
  printerKwhPerHourMilli: number,
  kwhPriceMicro: Micro,
): Micro {
  nonNegativeInteger(printSeconds, 'Tempo de impressão (s)');
  nonNegativeInteger(printerKwhPerHourMilli, 'Consumo (milésimos de kWh/h)');
  nonNegativeInteger(kwhPriceMicro, 'Preço do kWh (micro)');
  const numerator = safeProduct([printSeconds, printerKwhPerHourMilli, kwhPriceMicro], 'Energia');
  return micro(divideHalfUp(numerator, SECONDS_PER_HOUR_TIMES_MILLI));
}

/** mão de obra = round(assembly_minutes × labor_per_hour_cents × 10.000 / 60) [micro]. */
export function assemblyCost(assemblyMinutes: number, laborPerHourCents: Cents): Micro {
  nonNegativeInteger(assemblyMinutes, 'Montagem (min)');
  nonNegativeInteger(laborPerHourCents, 'Hora de trabalho (centavos)');
  const numerator = safeProduct(
    [assemblyMinutes, laborPerHourCents, MICRO_PER_CENT],
    'Mão de obra',
  );
  return micro(divideHalfUp(numerator, MINUTES_PER_HOUR));
}

/** componentes = Σ qty × unit_cost_micro (inclui a embalagem padrão) [micro]. */
export function componentsCost(components: readonly ComponentUse[]): Micro {
  return sumMicro(
    components.map(({ qty, unitCostMicro }) => {
      nonNegativeInteger(qty, 'Quantidade do componente');
      nonNegativeInteger(unitCostMicro, 'Custo do componente (micro)');
      return multiplyMicro(unitCostMicro, qty);
    }),
  );
}

/** Custo de produção de uma unidade, parcela por parcela. */
export function unitCost(input: VariantCostInput, settings: CostSettings): UnitCostBreakdown {
  const filament = filamentCost(input.weightMg, input.filamentPricePerKgCents);
  const energy = energyCost(
    input.printSeconds,
    settings.printerKwhPerHourMilli,
    settings.kwhPriceMicro,
  );
  const assembly = assemblyCost(input.assemblyMinutes, settings.laborPerHourCents);
  const components = componentsCost(input.components);
  const total = sumMicro([filament, energy, assembly, components]);
  return { filament, energy, assembly, components, total };
}

/**
 * sugerido_cents = roundHalfUp(custo × (10.000 + margem_bp) / 10.000 / 10.000): um único
 * arredondamento, direto de micro × fator para centavos. Margem mínima −100% (preço zero).
 */
export function suggestedPrice(costMicro: Micro, marginBp: BasisPoints): Cents {
  nonNegativeInteger(costMicro, 'Custo (micro)');
  const factor = nonNegativeInteger(BP_PER_UNIT + marginBp, 'Margem (10.000 + bp)');
  const numerator = safeProduct([costMicro, factor], 'Preço sugerido');
  return cents(divideHalfUp(numerator, BP_PER_UNIT * MICRO_PER_CENT));
}

/**
 * Margem real sobre o custo, em pontos-base: (preço − custo) / custo × 10.000, half-up
 * simétrico. Preço abaixo do custo dá margem negativa. Custo zero → `null` (indefinida).
 */
export function realMarginBp(priceCents: Cents, costMicro: Micro): BasisPoints | null {
  nonNegativeInteger(priceCents, 'Preço (centavos)');
  nonNegativeInteger(costMicro, 'Custo (micro)');
  if (costMicro === 0) return null;
  const priceMicro = safeProduct([priceCents, MICRO_PER_CENT], 'Margem real');
  const numerator = safeProduct([priceMicro - costMicro, BP_PER_UNIT], 'Margem real');
  return basisPoints(divideHalfUp(numerator, costMicro));
}
