// Relógio do sistema e IdGen ULID (passo 1.2).
import { describe, expect, it } from 'vitest';
import { ManualClock } from '@/application/testing/fakes';
import { systemClock } from './systemClock';
import { createUlidIdGen, cryptoRandomBytes } from './ulidIdGen';

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

describe('systemClock', () => {
  it('devolve ISO-8601 UTC com milissegundos', () => {
    expect(systemClock.nowIso()).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('fuso em minutos a leste de UTC, inteiro e dentro de ±14 h', () => {
    const offset = systemClock.offsetMinutesAt('2026-12-04T01:30:00.000Z');
    expect(Number.isSafeInteger(offset)).toBe(true);
    expect(Math.abs(offset)).toBeLessThanOrEqual(14 * 60);
  });
});

describe('cryptoRandomBytes', () => {
  it('entrega 10 bytes', () => {
    expect(cryptoRandomBytes()).toHaveLength(10);
  });
});

describe('createUlidIdGen', () => {
  it('usa o tempo do Clock injetado e os bytes da fonte', () => {
    const clock = new ManualClock('2016-07-30T22:36:16.385Z'); // 1469918176385 ms
    const idGen = createUlidIdGen(clock, () => new Uint8Array(10));
    expect(idGen.newId()).toBe('01ARYZ6S410000000000000000');
    expect(idGen.newId()).toBe('01ARYZ6S410000000000000001');
    clock.advance(1);
    expect(idGen.newId()).toBe('01ARYZ6S420000000000000000');
  });

  it('com o crypto de verdade: 26 caracteres válidos e sempre crescentes', () => {
    const clock = new ManualClock();
    const idGen = createUlidIdGen(clock);
    const ids = Array.from({ length: 50 }, (_, i) => {
      if (i % 10 === 0) {
        clock.advance(1);
      }
      return idGen.newId();
    });
    for (const id of ids) {
      expect(id).toMatch(ULID);
    }
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
