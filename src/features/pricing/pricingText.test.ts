// Textos da tela Preços e custos (1.10).
import { describe, expect, it } from 'vitest';
import { basisPoints, micro } from '@/domain/money';
import { marginText, marginTone, microBRL, pricingErrorMessage } from './pricingText';

describe('pricingText', () => {
  it('custo em micro vira reais com half-up', () => {
    expect(microBRL(micro(2_158_000))).toBe('R$ 2,16');
    expect(microBRL(micro(1_239_360))).toBe('R$ 1,24');
    expect(microBRL(micro(0))).toBe('R$ 0,00');
  });

  it('margem: sem preço, abaixo do custo e normal', () => {
    expect(marginTone(null)).toBe('none');
    expect(marginText(null)).toBe('');
    expect(marginTone(basisPoints(-1250))).toBe('below');
    expect(marginText(basisPoints(-1250))).toBe('abaixo do custo (−12,5%)');
    expect(marginTone(basisPoints(0))).toBe('ok');
    expect(marginText(basisPoints(27_500))).toBe('margem 275%');
  });

  it('toda recusa tem frase', () => {
    for (const error of [
      'unchanged',
      'invalid_value',
      'variant_not_found',
      'filament_not_found',
      'no_cost_settings',
    ] as const) {
      expect(pricingErrorMessage(error)).toMatch(/\.$/);
    }
  });
});
