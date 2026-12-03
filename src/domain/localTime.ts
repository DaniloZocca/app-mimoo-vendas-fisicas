// Dia e hora no fuso do aparelho (passo 1.7). Datas são gravadas em UTC (Clock), mas "vendas do
// dia", a hora no histórico e a data do CSV (1.11) usam o dia local: uma venda às 22:30 em São Paulo
// (01:30 UTC do dia seguinte) é do dia em que aconteceu. O fuso chega como deslocamento em minutos
// a leste de UTC (São Paulo = −180), lido pela infra no instante em questão; aqui só aritmética.

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const MAX_OFFSET_MINUTES = 14 * 60;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export interface LocalParts {
  /** `aaaa-mm-dd` no fuso do aparelho. */
  readonly date: string;
  /** `hh:mm` no fuso do aparelho. */
  readonly time: string;
}

export interface LocalDayRange {
  readonly date: string;
  /** Início do dia local em UTC (inclusivo). */
  readonly fromIso: string;
  /** Início do dia local seguinte em UTC (exclusivo). */
  readonly toIso: string;
}

function parseIso(iso: string): number {
  const ms = ISO_UTC.test(iso) ? Date.parse(iso) : Number.NaN;
  if (Number.isNaN(ms)) throw new RangeError(`Data ISO UTC inválida: ${iso}`);
  return ms;
}

function offsetMs(offsetMinutes: number): number {
  if (!Number.isSafeInteger(offsetMinutes) || Math.abs(offsetMinutes) > MAX_OFFSET_MINUTES) {
    throw new RangeError(`Fuso inválido: ${String(offsetMinutes)} min`);
  }
  return offsetMinutes * MINUTE_MS;
}

/** Data e hora locais de um instante UTC. */
export function localParts(iso: string, offsetMinutes: number): LocalParts {
  // O "relógio de parede" local escrito como se fosse UTC.
  const wall = new Date(parseIso(iso) + offsetMs(offsetMinutes)).toISOString();
  return { date: wall.slice(0, 10), time: wall.slice(11, 16) };
}

/** O dia local que contém o instante, como intervalo UTC [fromIso, toIso). */
export function localDayRange(iso: string, offsetMinutes: number): LocalDayRange {
  const shift = offsetMs(offsetMinutes);
  const wall = parseIso(iso) + shift;
  const startWall = wall - (((wall % DAY_MS) + DAY_MS) % DAY_MS);
  return {
    date: new Date(startWall).toISOString().slice(0, 10),
    fromIso: new Date(startWall - shift).toISOString(),
    toIso: new Date(startWall + DAY_MS - shift).toISOString(),
  };
}

/** O mesmo instante `days` dias antes (negativo) ou depois: navegar entre dias no histórico. */
export function shiftLocalDay(iso: string, days: number): string {
  if (!Number.isSafeInteger(days)) throw new RangeError(`Dias inválidos: ${String(days)}`);
  return new Date(parseIso(iso) + days * DAY_MS).toISOString();
}
