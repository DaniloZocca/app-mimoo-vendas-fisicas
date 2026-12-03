import { describe, expect, it } from 'vitest';
import { cents } from '@/domain/money';
import { discountText, parseDiscount } from './discount';

describe('parseDiscount', () => {
  it('vazio = 0; valor em reais pt-BR ou com ponto', () => {
    expect(parseDiscount('  ')).toBe(0);
    expect(parseDiscount('5')).toBe(500);
    expect(parseDiscount('2,5')).toBe(250);
    expect(parseDiscount('R$ 1.234,56')).toBe(123456);
  });

  it('negativo ou ilegível: null (campo marcado, carrinho não muda)', () => {
    expect(parseDiscount('-1')).toBeNull();
    expect(parseDiscount('abc')).toBeNull();
    expect(parseDiscount('1,234')).toBeNull();
  });
});

describe('discountText', () => {
  it('zero vira vazio; centavos com vírgula', () => {
    expect(discountText(cents(0))).toBe('');
    expect(discountText(cents(500))).toBe('5,00');
    expect(discountText(cents(123456))).toBe('1234,56');
    expect(discountText(cents(7))).toBe('0,07');
  });
});
