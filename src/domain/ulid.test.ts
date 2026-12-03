// Testes do gerador de ULID (passo 1.2, D-22). Escritos antes do código.
// Referência: https://github.com/ulid/spec (Crockford base32, 48 bits de tempo + 80 aleatórios).
import { describe, expect, it } from 'vitest';
import {
  ULID_MAX_TIME,
  createMonotonicUlid,
  encodeRandom,
  encodeTime,
  incrementBase32,
} from './ulid';

const ZEROS = new Uint8Array(10);
const ONES = new Uint8Array(10).fill(0xff);

/** Fonte "aleatória" previsível: devolve as sequências dadas, na ordem. */
function bytesFrom(...lists: (readonly number[])[]): () => Uint8Array {
  let index = 0;
  return () => {
    const list = lists[index];
    index += 1;
    if (list === undefined) {
      throw new Error('fonte de teste esgotada');
    }
    return Uint8Array.from(list);
  };
}

describe('encodeTime', () => {
  it('vetor da especificação: 1469918176385 → 01ARYZ6S41', () => {
    expect(encodeTime(1469918176385)).toBe('01ARYZ6S41');
  });

  it('limites: 0 → 0000000000 e 2^48 − 1 → 7ZZZZZZZZZ', () => {
    expect(encodeTime(0)).toBe('0000000000');
    expect(ULID_MAX_TIME).toBe(281474976710655);
    expect(encodeTime(ULID_MAX_TIME)).toBe('7ZZZZZZZZZ');
  });

  it('recusa tempo negativo, fracionário ou acima de 2^48 − 1', () => {
    expect(() => encodeTime(-1)).toThrow(RangeError);
    expect(() => encodeTime(1.5)).toThrow(RangeError);
    expect(() => encodeTime(ULID_MAX_TIME + 1)).toThrow(RangeError);
    expect(() => encodeTime(Number.NaN)).toThrow(RangeError);
  });
});

describe('encodeRandom', () => {
  it('80 bits em 16 dígitos base32', () => {
    expect(encodeRandom(ZEROS)).toBe('0000000000000000');
    expect(encodeRandom(ONES)).toBe('ZZZZZZZZZZZZZZZZ');
    expect(
      encodeRandom(Uint8Array.from([0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xcd, 0xef, 0x01, 0x23])),
    ).toBe('04HMASW9NF6YY093');
  });

  it('recusa quantidade de bytes diferente de 10', () => {
    expect(() => encodeRandom(new Uint8Array(9))).toThrow(RangeError);
    expect(() => encodeRandom(new Uint8Array(11))).toThrow(RangeError);
  });
});

describe('incrementBase32', () => {
  it('soma 1 no último dígito', () => {
    expect(incrementBase32('0000000000000000')).toBe('0000000000000001');
    expect(incrementBase32('000000000000000Y')).toBe('000000000000000Z');
  });

  it('leva o "vai um" para a esquerda', () => {
    expect(incrementBase32('000000000000000Z')).toBe('0000000000000010');
    expect(incrementBase32('0ZZZZZZZZZZZZZZZ')).toBe('1000000000000000');
  });

  it('estouro: ZZZZZZZZZZZZZZZZ não tem sucessor', () => {
    expect(() => incrementBase32('ZZZZZZZZZZZZZZZZ')).toThrow(RangeError);
  });
});

describe('createMonotonicUlid', () => {
  it('ULID = 10 dígitos de tempo + 16 aleatórios', () => {
    const next = createMonotonicUlid();
    expect(next(1469918176385, bytesFrom([...ZEROS]))).toBe('01ARYZ6S410000000000000000');
  });

  it('no mesmo ms, incrementa a parte aleatória sem pedir bytes novos', () => {
    const next = createMonotonicUlid();
    const random = bytesFrom([...ZEROS]);
    expect(next(1469918176385, random)).toBe('01ARYZ6S410000000000000000');
    expect(next(1469918176385, random)).toBe('01ARYZ6S410000000000000001');
    expect(next(1469918176385, random)).toBe('01ARYZ6S410000000000000002');
  });

  it('em ms novo, usa bytes novos', () => {
    const next = createMonotonicUlid();
    const random = bytesFrom([...ONES], [...ZEROS]);
    expect(next(1000, random)).toBe('00000000Z8ZZZZZZZZZZZZZZZZ');
    expect(next(1001, random)).toBe('00000000Z90000000000000000');
  });

  it('relógio que volta para trás: segue no último tempo e incrementa (nunca sai de ordem)', () => {
    const next = createMonotonicUlid();
    const random = bytesFrom([...ZEROS]);
    const first = next(5000, random);
    const second = next(4000, random);
    expect(first).toBe('00000004W80000000000000000');
    expect(second).toBe('00000004W80000000000000001');
    expect(second > first).toBe(true);
  });

  it('estouro da parte aleatória no mesmo ms vira RangeError', () => {
    const next = createMonotonicUlid();
    const random = bytesFrom([...ONES]);
    expect(next(1000, random)).toBe('00000000Z8ZZZZZZZZZZZZZZZZ');
    expect(() => next(1000, random)).toThrow(RangeError);
  });

  it('recusa tempo inválido antes de gerar', () => {
    const next = createMonotonicUlid();
    expect(() => next(-1, bytesFrom([...ZEROS]))).toThrow(RangeError);
  });

  it('cada gerador guarda o próprio estado', () => {
    const a = createMonotonicUlid();
    const b = createMonotonicUlid();
    expect(a(1000, bytesFrom([...ZEROS]))).toBe('00000000Z80000000000000000');
    expect(b(1000, bytesFrom([...ZEROS]))).toBe('00000000Z80000000000000000');
  });
});
