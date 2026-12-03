// Dinheiro em inteiros (CONTEXTO §7.1, D-4). Nada de float, toFixed ou parseFloat:
// valores são inteiros seguros e o arredondamento half-up simétrico é feito em texto ou em
// aritmética inteira exata.

declare const centsBrand: unique symbol;
declare const microBrand: unique symbol;
declare const basisPointsBrand: unique symbol;

/** Centavos de real: R$ 12,50 → 1250. */
export type Cents = number & { readonly [centsBrand]: true };
/** Milionésimos de real: R$ 0,3977 → 397700. Usado em custos. */
export type Micro = number & { readonly [microBrand]: true };
/** Pontos-base: 1% → 100; 200% → 20000. */
export type BasisPoints = number & { readonly [basisPointsBrand]: true };

const MICRO_PER_CENT = 10_000;

/** Garante inteiro seguro e troca -0 por 0. */
function safeInteger(value: number, what: string): number {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${what} precisa ser um inteiro seguro, recebeu ${String(value)}`);
  }
  return value === 0 ? 0 : value;
}

export function cents(value: number): Cents {
  return safeInteger(value, 'Cents') as Cents;
}

export function micro(value: number): Micro {
  return safeInteger(value, 'Micro') as Micro;
}

export function basisPoints(value: number): BasisPoints {
  return safeInteger(value, 'BasisPoints') as BasisPoints;
}

// ---------------------------------------------------------------------------------------------
// Aritmética (sempre volta a checar o inteiro seguro: estouro vira erro, não perda silenciosa)

export function addCents(a: Cents, b: Cents): Cents {
  return cents(a + b);
}

export function subtractCents(a: Cents, b: Cents): Cents {
  return cents(a - b);
}

/** Valor × quantidade inteira. */
export function multiplyCents(value: Cents, qty: number): Cents {
  return cents(value * safeInteger(qty, 'Quantidade'));
}

export function sumCents(values: readonly Cents[]): Cents {
  return values.reduce(addCents, cents(0));
}

export function addMicro(a: Micro, b: Micro): Micro {
  return micro(a + b);
}

/** Valor × quantidade inteira. */
export function multiplyMicro(value: Micro, qty: number): Micro {
  return micro(value * safeInteger(qty, 'Quantidade'));
}

export function sumMicro(values: readonly Micro[]): Micro {
  return values.reduce(addMicro, micro(0));
}

// ---------------------------------------------------------------------------------------------
// Conversões

/** Micro → Cents com half-up simétrico (−0,5 centavo → −1). Único arredondamento de dinheiro. */
export function microToCents(value: Micro): Cents {
  const magnitude = Math.abs(value);
  const remainder = magnitude % MICRO_PER_CENT;
  // (magnitude − resto) é múltiplo exato de 10.000: a divisão não tem erro de ponto flutuante.
  const whole = (magnitude - remainder) / MICRO_PER_CENT;
  const rounded = remainder * 2 >= MICRO_PER_CENT ? whole + 1 : whole;
  return cents(value < 0 ? -rounded : rounded);
}

export function centsToMicro(value: Cents): Micro {
  return micro(value * MICRO_PER_CENT);
}

/**
 * Arredonda half-up simétrico um número decimal escrito em texto para `scale` casas e devolve o
 * inteiro escalado (ex.: "1.005", 2 → 101). Só manipula dígitos: nenhuma conta em float.
 */
function scaleDecimalText(
  negative: boolean,
  intDigits: string,
  fracDigits: string,
  exponent: number,
  scale: number,
): number | null {
  const digits = intDigits + fracDigits;
  // valor = digits × 10^(exponent − fracDigits.length); queremos valor × 10^scale.
  const shift = exponent - fracDigits.length + scale;
  let magnitude: number;
  if (shift >= 0) {
    magnitude = Number(digits + '0'.repeat(shift));
  } else {
    const keepLength = digits.length + shift;
    const kept = keepLength > 0 ? digits.slice(0, keepLength) : '0';
    const firstDropped = keepLength >= 0 ? digits.charAt(keepLength) : '0';
    magnitude = Number(kept) + (firstDropped >= '5' ? 1 : 0);
  }
  if (!Number.isSafeInteger(magnitude)) return null;
  const signed = negative ? -magnitude : magnitude;
  return signed === 0 ? 0 : signed;
}

function fromSheetNumber(value: number, scale: number): number | null {
  if (!Number.isFinite(value)) return null;
  // String(number) dá a menor representação decimal que identifica o número: é o que a planilha
  // mostra (0.1 + 0.2 → "0.30000000000000004", 97.12 → "97.12"; extremos: "1e+21", "4.9e-7").
  const text = String(value);
  const negative = text.startsWith('-');
  const unsigned = negative ? text.slice(1) : text;
  const eIndex = unsigned.indexOf('e');
  const mantissa = eIndex < 0 ? unsigned : unsigned.slice(0, eIndex);
  const exponent = eIndex < 0 ? 0 : Number(unsigned.slice(eIndex + 1));
  const dot = mantissa.indexOf('.');
  const intDigits = dot < 0 ? mantissa : mantissa.slice(0, dot);
  const fracDigits = dot < 0 ? '' : mantissa.slice(dot + 1);
  return scaleDecimalText(negative, intDigits, fracDigits, exponent, scale);
}

/**
 * Number da planilha → inteiro escalado por 10^`scale`, half-up simétrico sobre o texto que o
 * número mostra (gramas → mg com scale 3; horas → micro-horas com scale 6; 0,2 kWh/h → 200).
 * Para dinheiro, prefira `centsFromSheet`/`microFromSheet`, que devolvem o tipo certo.
 */
export function scaledFromSheet(value: number, scale: number): number {
  if (!Number.isSafeInteger(scale) || scale < 0 || scale > 9) {
    throw new RangeError(`Escala inválida: ${String(scale)}`);
  }
  const scaled = fromSheetNumber(value, scale);
  if (scaled === null) throw sheetError('Número', value);
  return scaled;
}

function sheetError(what: string, value: number): RangeError {
  return new RangeError(`${what}: número da planilha inválido ou grande demais: ${String(value)}`);
}

/** Number da planilha (reais) → Cents, half-up em 2 casas: 97.12 → 9712; 0.1 + 0.2 → 30. */
export function centsFromSheet(value: number): Cents {
  const scaled = fromSheetNumber(value, 2);
  if (scaled === null) throw sheetError('Cents', value);
  return cents(scaled);
}

/** Number da planilha (reais) → Micro, half-up em 6 casas: 0.3977 → 397700. */
export function microFromSheet(value: number): Micro {
  const scaled = fromSheetNumber(value, 6);
  if (scaled === null) throw sheetError('Micro', value);
  return micro(scaled);
}

// ---------------------------------------------------------------------------------------------
// Texto digitado ou importado

// Um sinal opcional (antes ou depois de "R$"), depois:
//  - inteiro com pontos de milhar + vírgula opcional com 1–2 casas ("1.234,56", "1.234");
//  - inteiro sem milhar + vírgula ou ponto com 1–2 casas ("12,5", "1234.56", "12").
// Como grupo de milhar tem sempre 3 dígitos, "1.234" é milhar e "12.5" é decimal.
const MONEY_TEXT =
  /^(?!.*-.*-)-?(?:R\$\s*)?-?(?:\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)$/;
const MONEY_PREFIX = /^-?(?:R\$\s*)?-?/;
const DECIMAL_SEPARATOR = /[.,]\d{1,2}$/;

/** Lê valor em reais digitado ou importado ("R$ 1.234,56", "12,5", "1234.56"). Inválido → null. */
export function parseCents(input: string): Cents | null {
  const text = input.trim();
  if (!MONEY_TEXT.test(text)) return null;
  const body = text.replace(MONEY_PREFIX, '');
  const separator = body.search(DECIMAL_SEPARATOR);
  const intEnd = separator < 0 ? body.length : separator;
  const intDigits = body.slice(0, intEnd).replaceAll('.', '');
  const fracDigits = body.slice(intEnd + 1);
  const scaled = scaleDecimalText(text.includes('-'), intDigits, fracDigits, 0, 2);
  return scaled === null ? null : cents(scaled);
}

// ---------------------------------------------------------------------------------------------
// Formato

const NBSP = '\u00a0';

/**
 * Cents → "R$ 1.234,56" (espaço não separável depois de "R$", igual ao Intl pt-BR; negativo
 * "-R$ 3,10"). Feito à mão para não depender da versão do ICU do WebView nem dividir em float.
 */
export function formatBRL(value: Cents): string {
  const magnitude = Math.abs(value);
  const centsPart = magnitude % 100;
  const reais = String((magnitude - centsPart) / 100).replace(/\B(?=(\d{3})+$)/g, '.');
  const sign = value < 0 ? '-' : '';
  return `${sign}R$${NBSP}${reais},${String(centsPart).padStart(2, '0')}`;
}
