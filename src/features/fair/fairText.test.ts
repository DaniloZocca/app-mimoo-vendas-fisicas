import { describe, expect, it } from 'vitest';
import {
  changedCounts,
  clampQty,
  earlyCloseQuestion,
  fairDates,
  fairErrorMessage,
  fairOpenedText,
  locationChipLabel,
  piecesText,
  takeLines,
  totalQty,
} from './fairText';

describe('fairErrorMessage', () => {
  it('frase humana para cada recusa', () => {
    expect(fairErrorMessage({ ok: false, error: 'name_required' })).toBe(
      'Dê um nome para a feira.',
    );
    expect(fairErrorMessage({ ok: false, error: 'fair_already_open', name: 'AnimeCon' })).toBe(
      'A feira AnimeCon ainda está aberta. Feche antes de abrir outra.',
    );
    for (const error of [
      'name_too_long',
      'invalid_date',
      'ends_before_starts',
      'invalid_amount',
      'fair_not_open',
      'no_warehouse',
    ] as const) {
      expect(fairErrorMessage({ ok: false, error })).not.toBe('');
    }
    expect(
      fairErrorMessage({ ok: false, error: 'insufficient_stock', variantIds: ['a'] }),
    ).toContain('Ateliê');
    expect(fairErrorMessage({ ok: false, error: 'invalid_qty', variantId: 'a' })).toContain(
      'quantidade',
    );
    expect(fairErrorMessage({ ok: false, error: 'invalid_count', variantId: 'a' })).toContain(
      'quantidade',
    );
    expect(fairErrorMessage({ ok: false, error: 'unknown_variant', variantId: 'a' })).toContain(
      'conte',
    );
  });
});

describe('quantidades', () => {
  it('clampQty fica entre 0 e o máximo', () => {
    expect(clampQty(-1, 5)).toBe(0);
    expect(clampQty(6, 5)).toBe(5);
    expect(clampQty(3, 5)).toBe(3);
    expect(clampQty(1, -2)).toBe(0);
  });

  it('takeLines só leva o que é > 0; totalQty soma', () => {
    const qtys = new Map([
      ['a', 2],
      ['b', 0],
      ['c', 3],
    ]);
    expect(takeLines(qtys)).toEqual([
      { variantId: 'a', qty: 2 },
      { variantId: 'c', qty: 3 },
    ]);
    expect(totalQty(qtys)).toBe(5);
  });

  it('changedCounts devolve só o que difere da sobra esperada (negativa = 0)', () => {
    const expected = [
      { variantId: 'a', expectedLeft: 4 },
      { variantId: 'b', expectedLeft: -1 },
      { variantId: 'c', expectedLeft: 2 },
    ];
    expect(
      changedCounts(
        expected,
        new Map([
          ['a', 4],
          ['b', 0],
          ['c', 1],
        ]),
      ),
    ).toEqual([{ variantId: 'c', qty: 1 }]);
    expect(changedCounts(expected, new Map())).toEqual([]);
  });

  it('piecesText', () => {
    expect(piecesText(1)).toBe('1 peça');
    expect(piecesText(0)).toBe('0 peças');
  });
});

describe('rótulos', () => {
  it('datas da feira', () => {
    expect(fairDates('2026-12-05', '2026-12-05')).toBe('05/12');
    expect(fairDates('2026-12-05', '2026-12-07')).toBe('05/12 a 07/12');
  });

  it('chip do local no topo de Vender', () => {
    expect(locationChipLabel('Ateliê', null)).toBe('Ateliê ▸');
    expect(locationChipLabel('AnimeCon', '01JE')).toBe('Feira: AnimeCon ▸');
  });

  it('aviso de fechar antes do último dia', () => {
    expect(earlyCloseQuestion('2026-12-07')).toBe('A feira vai até 07/12. Fechar mesmo assim?');
  });
});

describe('fairOpenedText', () => {
  it('não repete "Feira" quando o nome já começa com ela', () => {
    expect(fairOpenedText('AnimeCon')).toBe('Feira AnimeCon aberta');
    expect(fairOpenedText('Feira Teste')).toBe('Feira Teste aberta');
    expect(fairOpenedText('feira do bairro')).toBe('feira do bairro aberta');
    expect(fairOpenedText('Feiraço')).toBe('Feira Feiraço aberta');
  });
});
