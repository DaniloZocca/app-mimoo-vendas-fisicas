// Dia e hora no fuso do aparelho (passo 1.7, pedido do dono): "vendas do dia" e a data do CSV (1.11)
// usam o dia local, não o dia UTC. O fuso entra como deslocamento em minutos (São Paulo = −180).
import { describe, expect, it } from 'vitest';
import { localDayRange, localParts, shiftLocalDay } from './localTime';

const SP = -180;

describe('localParts', () => {
  it('venda às 22:30 em São Paulo (01:30 UTC do dia seguinte) é do dia local 03/12', () => {
    expect(localParts('2026-12-04T01:30:00.000Z', SP)).toEqual({
      date: '2026-12-03',
      time: '22:30',
    });
  });

  it('meia-noite local já é o dia seguinte', () => {
    expect(localParts('2026-12-04T03:00:00.000Z', SP)).toEqual({
      date: '2026-12-04',
      time: '00:00',
    });
  });

  it('fuso a leste de UTC e virada de ano', () => {
    expect(localParts('2026-12-31T23:30:00.000Z', 60)).toEqual({
      date: '2027-01-01',
      time: '00:30',
    });
  });

  it('UTC sem deslocamento', () => {
    expect(localParts('2026-12-03T09:05:59.999Z', 0)).toEqual({
      date: '2026-12-03',
      time: '09:05',
    });
  });

  it('recusa data inválida e deslocamento fora de ±14 h ou fracionário', () => {
    expect(() => localParts('ontem', SP)).toThrow(RangeError);
    expect(() => localParts('2026-12-03T12:00:00.000Z', 15 * 60)).toThrow(RangeError);
    expect(() => localParts('2026-12-03T12:00:00.000Z', 1.5)).toThrow(RangeError);
  });
});

describe('localDayRange', () => {
  it('às 22:30 local o dia vai de 03:00 UTC de 03/12 a 03:00 UTC de 04/12', () => {
    expect(localDayRange('2026-12-04T01:30:00.000Z', SP)).toEqual({
      date: '2026-12-03',
      fromIso: '2026-12-03T03:00:00.000Z',
      toIso: '2026-12-04T03:00:00.000Z',
    });
  });

  it('às 01:00 local (04:00 UTC) já é o dia 04/12', () => {
    expect(localDayRange('2026-12-04T04:00:00.000Z', SP)).toEqual({
      date: '2026-12-04',
      fromIso: '2026-12-04T03:00:00.000Z',
      toIso: '2026-12-05T03:00:00.000Z',
    });
  });

  it('início é inclusivo e fim exclusivo (00:00 local entra no dia novo)', () => {
    const range = localDayRange('2026-12-04T03:00:00.000Z', SP);
    expect(range.fromIso).toBe('2026-12-04T03:00:00.000Z');
  });
});

describe('shiftLocalDay', () => {
  it('anda dias inteiros para trás e para frente', () => {
    expect(shiftLocalDay('2026-12-04T01:30:00.000Z', -1)).toBe('2026-12-03T01:30:00.000Z');
    expect(shiftLocalDay('2026-12-04T01:30:00.000Z', 2)).toBe('2026-12-06T01:30:00.000Z');
  });

  it('recusa passo fracionário', () => {
    expect(() => shiftLocalDay('2026-12-04T01:30:00.000Z', 0.5)).toThrow(RangeError);
  });
});
