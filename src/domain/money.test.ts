// Testes do domínio money (CONTEXTO §7.1). Os vetores do CONTEXTO aparecem literalmente aqui.
import { describe, expect, it } from 'vitest';
import {
  addCents,
  addMicro,
  basisPoints,
  cents,
  centsFromSheet,
  centsToMicro,
  formatBRL,
  micro,
  microFromSheet,
  microToCents,
  multiplyCents,
  multiplyMicro,
  parseCents,
  scaledFromSheet,
  subtractCents,
  sumCents,
  sumMicro,
  type Cents,
  type Micro,
} from './money';

/** O formatador usa espaço não separável (como o Intl); nos testes comparamos com espaço comum. */
function normalizeSpaces(text: string): string {
  return text.replace(/\u00a0/g, ' ');
}

describe('tipos branded', () => {
  it('não aceitam number cru nem trocam Cents por Micro', () => {
    // @ts-expect-error number cru não é Cents
    const fromNumber: Cents = 1250;
    // @ts-expect-error Micro não é Cents
    const fromMicro: Cents = micro(397700);
    // @ts-expect-error Cents não é Micro
    const fromCents: Micro = cents(1250);
    expect([fromNumber, fromMicro, fromCents]).toEqual([1250, 397700, 1250]);
  });
});

describe('cents()', () => {
  it('R$ 12,50 → 1250', () => {
    expect(cents(1250)).toBe(1250);
  });

  it('nunca devolve -0', () => {
    expect(Object.is(cents(-0), 0)).toBe(true);
  });

  it.each([0.5, -0.1, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'rejeita %s (só inteiros seguros)',
    (value) => {
      expect(() => cents(value)).toThrow(RangeError);
    },
  );
});

describe('micro()', () => {
  it('R$ 0,3977 → 397700', () => {
    expect(micro(397700)).toBe(397700);
  });

  it('nunca devolve -0', () => {
    expect(Object.is(micro(-0), 0)).toBe(true);
  });

  it.each([0.5, Number.NaN, Number.NEGATIVE_INFINITY, Number.MIN_SAFE_INTEGER - 1])(
    'rejeita %s (só inteiros seguros)',
    (value) => {
      expect(() => micro(value)).toThrow(RangeError);
    },
  );
});

describe('basisPoints()', () => {
  it('200% → 20000 pontos-base', () => {
    expect(basisPoints(20000)).toBe(20000);
  });

  it('nunca devolve -0', () => {
    expect(Object.is(basisPoints(-0), 0)).toBe(true);
  });

  it('rejeita fração de ponto-base', () => {
    expect(() => basisPoints(12.5)).toThrow(RangeError);
  });
});

describe('parseCents()', () => {
  it.each([
    ['12', 1200],
    ['12,5', 1250],
    ['12,50', 1250],
    ['R$ 1.234,56', 123456],
    ['1234.56', 123456],
    ['-3,10', -310],
  ])('aceita %j → %i', (input, expected) => {
    expect(parseCents(input)).toBe(expected);
  });

  it.each(['', 'abc', '12,345', '1,2,3', 'R$'])('rejeita %j', (input) => {
    expect(parseCents(input)).toBeNull();
  });

  it.each([
    ['  12,50  ', 1250],
    ['R$12,50', 1250],
    ['R$\u00a01.234,56', 123456],
    ['-R$ 3,10', -310],
    ['R$ -3,10', -310],
    ['1.234', 123400],
    ['1.234.567,89', 123456789],
    ['0,05', 5],
    ['12.5', 1250],
  ])('aceita também %j → %i', (input, expected) => {
    expect(parseCents(input)).toBe(expected);
  });

  it.each(['-', '1.23,45', '12.345,6.7', '--3', '-R$ -3', '12,', ',50', '1 234', '1e3', '+5'])(
    'rejeita também %j',
    (input) => {
      expect(parseCents(input)).toBeNull();
    },
  );

  it('"-0,00" vira 0, nunca -0', () => {
    expect(Object.is(parseCents('-0,00'), 0)).toBe(true);
  });

  it('rejeita valor além do inteiro seguro', () => {
    expect(parseCents('99999999999999999999')).toBeNull();
  });
});

describe('centsFromSheet() — number vindo da planilha', () => {
  it('0.1 + 0.2 → 30 centavos', () => {
    expect(centsFromSheet(0.1 + 0.2)).toBe(30);
  });

  it('97.12 → 9712', () => {
    expect(centsFromSheet(97.12)).toBe(9712);
  });

  it.each([
    [0, 0],
    [12, 1200],
    [1.005, 101],
    [1.004, 100],
    [-1.005, -101],
    [-3.1, -310],
    [0.004, 0],
    [0.005, 1],
    [1e-7, 0],
  ])('%s → %i (half-up no que a planilha mostra)', (value, expected) => {
    expect(centsFromSheet(value)).toBe(expected);
  });

  it('nunca devolve -0', () => {
    expect(Object.is(centsFromSheet(-0.001), 0)).toBe(true);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, 1e21, 1e300])('rejeita %s', (value) => {
    expect(() => centsFromSheet(value)).toThrow(RangeError);
  });
});

describe('microFromSheet() — custo vindo da planilha', () => {
  it.each([
    [0.3977, 397700],
    [3.98121, 3981210],
    [0.00000049, 0],
    [0.0000005, 1],
    [-0.0000005, -1],
  ])('%s → %i', (value, expected) => {
    expect(microFromSheet(value)).toBe(expected);
  });

  it.each([Number.NaN, Number.NEGATIVE_INFINITY, 1e10])('rejeita %s', (value) => {
    expect(() => microFromSheet(value)).toThrow(RangeError);
  });
});

describe('scaledFromSheet() — quantidades vindas da planilha', () => {
  it.each([
    [6.87, 3, 6870],
    [16.82, 3, 16820],
    [1.36, 6, 1360000],
    [0.2, 3, 200],
    [200, 2, 20000],
    [83, 0, 83],
    [0.0005, 3, 1],
    [-0.0005, 3, -1],
  ])('%s com escala %i → %i', (value, scale, expected) => {
    expect(scaledFromSheet(value, scale)).toBe(expected);
  });

  it.each([-1, 10, 1.5])('rejeita escala %s', (scale) => {
    expect(() => scaledFromSheet(1, scale)).toThrow(RangeError);
  });

  it.each([Number.NaN, 1e20])('rejeita %s', (value) => {
    expect(() => scaledFromSheet(value, 3)).toThrow(RangeError);
  });
});

describe('microToCents() — half-up simétrico', () => {
  it.each([
    [3981210, 398],
    [3985000, 399],
    [3984999, 398],
  ])('%i micro → %i centavos', (value, expected) => {
    expect(microToCents(micro(value))).toBe(expected);
  });

  it('−0,5 centavo → −1 (simétrico)', () => {
    expect(microToCents(micro(-5000))).toBe(-1);
  });

  it.each([
    [-3985000, -399],
    [-3984999, -398],
    [0, 0],
  ])('%i micro → %i centavos', (value, expected) => {
    expect(microToCents(micro(value))).toBe(expected);
  });

  it('nunca devolve -0', () => {
    expect(Object.is(microToCents(micro(-4999)), 0)).toBe(true);
  });

  it('é exato no maior inteiro seguro', () => {
    expect(microToCents(micro(Number.MAX_SAFE_INTEGER))).toBe(900719925474);
  });
});

describe('centsToMicro()', () => {
  it('R$ 12,50 → 12.500.000 micro', () => {
    expect(centsToMicro(cents(1250))).toBe(12500000);
  });

  it('rejeita estouro', () => {
    expect(() => centsToMicro(cents(Number.MAX_SAFE_INTEGER))).toThrow(RangeError);
  });
});

describe('aritmética', () => {
  it('soma, subtrai e multiplica centavos', () => {
    expect(addCents(cents(1250), cents(750))).toBe(2000);
    expect(subtractCents(cents(1000), cents(1250))).toBe(-250);
    expect(multiplyCents(cents(1250), 3)).toBe(3750);
    expect(sumCents([cents(100), cents(250), cents(-50)])).toBe(300);
    expect(sumCents([])).toBe(0);
  });

  it('soma e multiplica micro', () => {
    expect(addMicro(micro(2699610), micro(281600))).toBe(2981210);
    expect(multiplyMicro(micro(397700), 2)).toBe(795400);
    expect(sumMicro([micro(2699610), micro(281600), micro(1000000)])).toBe(3981210);
  });

  it('multiplicar por quantidade fracionária é erro', () => {
    expect(() => multiplyCents(cents(100), 1.5)).toThrow(RangeError);
    expect(() => multiplyMicro(micro(100), 0.5)).toThrow(RangeError);
  });

  it('estouro do inteiro seguro é erro, não perda silenciosa', () => {
    const max = cents(Number.MAX_SAFE_INTEGER);
    expect(() => addCents(max, cents(1))).toThrow(RangeError);
    expect(() => multiplyCents(max, 2)).toThrow(RangeError);
  });

  it('nunca devolve -0', () => {
    expect(Object.is(multiplyCents(cents(0), -3), 0)).toBe(true);
  });
});

describe('formatBRL()', () => {
  it.each([
    [123456, 'R$ 1.234,56'],
    [1250, 'R$ 12,50'],
    [5, 'R$ 0,05'],
    [0, 'R$ 0,00'],
    [100000000, 'R$ 1.000.000,00'],
    [-310, '-R$ 3,10'],
  ])('%i → %j', (value, expected) => {
    expect(normalizeSpaces(formatBRL(cents(value)))).toBe(expected);
  });

  it('usa espaço não separável depois de R$ (não quebra a linha)', () => {
    expect(formatBRL(cents(1250))).toBe('R$\u00a012,50');
  });

  it('formatar e ler de volta dá o mesmo valor', () => {
    for (const value of [0, 1, 99, 100, 123456, -310, 987654321]) {
      expect(parseCents(formatBRL(cents(value)))).toBe(value);
    }
  });
});
