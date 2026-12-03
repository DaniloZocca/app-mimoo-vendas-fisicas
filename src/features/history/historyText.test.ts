// Textos do histórico de vendas (passo 1.7).
import { describe, expect, it } from 'vitest';
import {
  dayLabel,
  itemLabel,
  paymentLabel,
  paymentsSummary,
  piecesLabel,
  VOID_REASON_CHOICES,
} from './historyText';

describe('paymentLabel', () => {
  it('forma, cartão e parcelas', () => {
    expect(paymentLabel({ method: 'cash', cardType: null })).toBe('Dinheiro');
    expect(paymentLabel({ method: 'pix_static', cardType: null })).toBe('Pix');
    expect(paymentLabel({ method: 'other', cardType: null })).toBe('Outro');
    expect(paymentLabel({ method: 'card_machine', cardType: 'debit' })).toBe('Débito');
    expect(paymentLabel({ method: 'card_machine', cardType: 'credit' })).toBe('Crédito');
    expect(paymentLabel({ method: 'card_machine', cardType: 'credit', installments: 3 })).toBe(
      'Crédito 3x',
    );
    expect(paymentLabel({ method: 'card_machine', cardType: 'credit', installments: 1 })).toBe(
      'Crédito',
    );
  });
});

describe('paymentsSummary', () => {
  it('junta as formas sem repetir; sem pagamento = "Sem pagamento" (total zero)', () => {
    expect(
      paymentsSummary([
        { method: 'cash', cardType: null },
        { method: 'pix_static', cardType: null },
        { method: 'cash', cardType: null },
      ]),
    ).toBe('Dinheiro + Pix');
    expect(paymentsSummary([])).toBe('Sem pagamento');
  });
});

describe('piecesLabel', () => {
  it('singular e plural', () => {
    expect(piecesLabel(1)).toBe('1 peça');
    expect(piecesLabel(3)).toBe('3 peças');
  });
});

describe('dayLabel', () => {
  it('hoje, ontem e outros dias com o dia da semana', () => {
    expect(dayLabel('2026-12-03', 0)).toBe('Hoje · qui 03/12');
    expect(dayLabel('2026-12-02', -1)).toBe('Ontem · qua 02/12');
    expect(dayLabel('2026-11-29', -4)).toBe('dom 29/11/2026');
  });
});

describe('itemLabel', () => {
  it('tamanho e cor; sem os dois, o SKU', () => {
    expect(itemLabel({ size: 'G', colorLabel: 'Silk Tricolor', sku: 'BR001-G' })).toBe(
      'G · Silk Tricolor',
    );
    expect(itemLabel({ size: null, colorLabel: 'Rosa', sku: 'BR002-ROSA' })).toBe('Rosa');
    expect(itemLabel({ size: null, colorLabel: null, sku: 'MS001' })).toBe('MS001');
  });
});

describe('VOID_REASON_CHOICES', () => {
  it('motivos prontos do estorno', () => {
    expect(VOID_REASON_CHOICES).toEqual([
      'Cliente desistiu',
      'Registrei errado',
      'Peça com defeito',
    ]);
  });
});
