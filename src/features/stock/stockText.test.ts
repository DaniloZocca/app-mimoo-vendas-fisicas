import { describe, expect, it } from 'vitest';
import {
  adjustPreview,
  MOVEMENT_LABEL,
  parseQtyInput,
  piecesText,
  shortDate,
  signedQty,
  stockErrorMessage,
  variantDetail,
} from './stockText';

describe('textos do Estoque', () => {
  it('quantidade com sinal de menos de verdade', () => {
    expect([signedQty(3), signedQty(-2), signedQty(0)]).toEqual(['+3', '−2', '0']);
  });

  it('variação: cor e tamanho, ou o SKU', () => {
    expect(variantDetail({ colorLabel: 'Rosa', size: 'P', sku: 'X' })).toBe('Rosa · P');
    expect(variantDetail({ colorLabel: null, size: null, sku: 'CH001' })).toBe('CH001');
  });

  it('data curta e peças', () => {
    expect(shortDate('2026-12-07')).toBe('07/12');
    expect([piecesText(1), piecesText(-1), piecesText(4)]).toEqual([
      '1 peça',
      '-1 peça',
      '4 peças',
    ]);
  });

  it('campo de quantidade aceita só dígitos', () => {
    expect([
      parseQtyInput('12'),
      parseQtyInput(' 3a'),
      parseQtyInput(''),
      parseQtyInput('1234567'),
    ]).toEqual([12, 3, null, 12345]);
  });

  it('prévia do ajuste', () => {
    expect(adjustPreview(7, 5)).toBe('Grava −2');
    expect(adjustPreview(-1, 0)).toBe('Grava +1');
    expect(adjustPreview(3, 3)).toBe('Igual ao saldo: nada a ajustar');
  });

  it('todo tipo de movimentação tem nome em português', () => {
    expect(Object.values(MOVEMENT_LABEL).every((label) => label.length > 0)).toBe(true);
  });

  it.each([
    'invalid_qty',
    'no_change',
    'insufficient_stock',
    'reason_required',
    'reason_too_long',
    'variant_not_found',
    'no_warehouse',
    'location_unavailable',
  ] as const)('erro %s vira frase', (error) => {
    expect(stockErrorMessage(error)).toMatch(/\.$/);
  });
});
