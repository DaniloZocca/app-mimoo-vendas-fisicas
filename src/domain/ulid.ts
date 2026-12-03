// Gerador de ULID (passo 1.2, D-22): 48 bits de tempo em ms + 80 bits aleatórios, em Crockford
// base32 (26 caracteres, https://github.com/ulid/spec). Puro: o tempo e os bytes aleatórios chegam
// de fora (Clock e crypto ficam na infra, CLAUDE.md regra 5).
//
// A ordem dos ULIDs serve só para o banco e o sync (índices compactos). Nenhuma regra de negócio
// depende dela: para ordenar use `created_at` ou a sequência do short_code (D-22).

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const TIME_LENGTH = 10;
const RANDOM_LENGTH = 16;
const RANDOM_BYTES = 10;

/** Maior tempo representável em 48 bits (ano 10889). */
export const ULID_MAX_TIME = 2 ** 48 - 1;

function digit(value: number): string {
  return ALPHABET.charAt(value);
}

/** Tempo em ms → 10 dígitos base32. */
export function encodeTime(ms: number): string {
  if (!Number.isSafeInteger(ms) || ms < 0 || ms > ULID_MAX_TIME) {
    throw new RangeError(`Tempo de ULID inválido: ${String(ms)} (inteiro entre 0 e 2^48 − 1).`);
  }
  let rest = ms;
  let out = '';
  for (let i = 0; i < TIME_LENGTH; i += 1) {
    out = digit(rest % 32) + out;
    rest = Math.floor(rest / 32);
  }
  return out;
}

/** 10 bytes (80 bits, big-endian) → 16 dígitos base32. */
export function encodeRandom(bytes: Uint8Array): string {
  if (bytes.length !== RANDOM_BYTES) {
    throw new RangeError(`ULID precisa de ${String(RANDOM_BYTES)} bytes aleatórios.`);
  }
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += digit((buffer >> bits) & 31);
    }
    buffer &= (1 << bits) - 1;
  }
  return out;
}

/** Soma 1 num número em base32; lança `RangeError` se todos os dígitos já forem Z. */
export function incrementBase32(value: string): string {
  let i = value.length - 1;
  while (i >= 0 && value.charAt(i) === 'Z') {
    i -= 1;
  }
  if (i < 0) {
    throw new RangeError('Parte aleatória do ULID estourou neste milissegundo.');
  }
  const bumped = digit(ALPHABET.indexOf(value.charAt(i)) + 1);
  return value.slice(0, i) + bumped + '0'.repeat(value.length - 1 - i);
}

/** Gera ULIDs a partir do tempo atual (ms) e de uma fonte de 10 bytes aleatórios. */
export type UlidFactory = (nowMs: number, randomBytes: () => Uint8Array) => string;

/**
 * ULID monotônico: no mesmo ms (ou se o relógio voltar para trás) mantém o último tempo e soma 1
 * na parte aleatória, então cada id é sempre maior que o anterior deste gerador.
 */
export function createMonotonicUlid(): UlidFactory {
  let lastTime = -1;
  let lastRandom = '';
  return (nowMs, randomBytes) => {
    encodeTime(nowMs);
    if (nowMs <= lastTime) {
      lastRandom = incrementBase32(lastRandom);
    } else {
      lastTime = nowMs;
      lastRandom = encodeRandom(randomBytes());
    }
    return encodeTime(lastTime) + lastRandom;
  };
}

export const ULID_LENGTH = TIME_LENGTH + RANDOM_LENGTH;
