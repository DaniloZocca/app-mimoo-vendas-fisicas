// Feira (passo 1.8, CONTEXTO §7.5): dados da abertura, resumo de estoque da feira, contagem no
// fechamento, resultado (faturamento, CMV, lucros), formas de pagamento, caixa esperado e top 5.
import { describe, expect, it } from 'vitest';
import {
  checkFairInput,
  closingPlan,
  COUNT_ADJUST_REASON,
  dayMonth,
  expectedCash,
  fairResult,
  fairStockSummary,
  FAIR_NAME_MAX,
  isEarlyClose,
  paymentBreakdown,
  topByQty,
  type FairMovement,
} from './fair';
import { cents, micro } from './money';
import { SOLD_WITHOUT_STOCK_REASON } from './sale';

const VALID = {
  name: '  AnimeCon  ',
  venue: ' Expo Center ',
  city: '',
  startsOn: '2026-12-05',
  endsOn: '2026-12-07',
  boothCostCents: 30000,
  travelCostCents: 8000,
  cashFundCents: 10000,
};

describe('checkFairInput', () => {
  it('apara os textos e troca vazio por null', () => {
    expect(checkFairInput(VALID)).toEqual({
      ok: true,
      fair: {
        name: 'AnimeCon',
        venue: 'Expo Center',
        city: null,
        startsOn: '2026-12-05',
        endsOn: '2026-12-07',
        boothCostCents: 30000,
        travelCostCents: 8000,
        cashFundCents: 10000,
      },
    });
  });

  it('feira de um dia só é válida', () => {
    expect(checkFairInput({ ...VALID, endsOn: '2026-12-05' })).toMatchObject({ ok: true });
  });

  it('exige nome de até FAIR_NAME_MAX caracteres', () => {
    expect(FAIR_NAME_MAX).toBe(60);
    expect(checkFairInput({ ...VALID, name: '   ' })).toEqual({
      ok: false,
      error: 'name_required',
    });
    expect(checkFairInput({ ...VALID, name: 'a'.repeat(60) })).toMatchObject({ ok: true });
    expect(checkFairInput({ ...VALID, name: 'a'.repeat(61) })).toEqual({
      ok: false,
      error: 'name_too_long',
    });
  });

  it('recusa data fora do formato aaaa-mm-dd ou que não existe', () => {
    for (const bad of ['', '05/12/2026', '2026-12-5', '2026-13-01', '2026-02-29', '2026-04-31']) {
      expect(checkFairInput({ ...VALID, startsOn: bad })).toEqual({
        ok: false,
        error: 'invalid_date',
      });
    }
    expect(checkFairInput({ ...VALID, endsOn: '2026-00-10' })).toEqual({
      ok: false,
      error: 'invalid_date',
    });
    // 2028 é bissexto
    expect(
      checkFairInput({ ...VALID, startsOn: '2028-02-29', endsOn: '2028-02-29' }),
    ).toMatchObject({ ok: true });
  });

  it('recusa término antes do início', () => {
    expect(checkFairInput({ ...VALID, endsOn: '2026-12-04' })).toEqual({
      ok: false,
      error: 'ends_before_starts',
    });
  });

  it('valores em centavos inteiros e ≥ 0', () => {
    expect(checkFairInput({ ...VALID, boothCostCents: -1 })).toEqual({
      ok: false,
      error: 'invalid_amount',
    });
    expect(checkFairInput({ ...VALID, travelCostCents: 1.5 })).toEqual({
      ok: false,
      error: 'invalid_amount',
    });
    expect(checkFairInput({ ...VALID, cashFundCents: Number.MAX_SAFE_INTEGER + 1 })).toEqual({
      ok: false,
      error: 'invalid_amount',
    });
    expect(
      checkFairInput({ ...VALID, boothCostCents: 0, travelCostCents: 0, cashFundCents: 0 }),
    ).toMatchObject({ ok: true });
  });
});

function mv(
  variantId: string,
  type: FairMovement['type'],
  qty: number,
  reason: string | null = null,
): FairMovement {
  return { variantId, type, qty, reason };
}

describe('fairStockSummary', () => {
  it('levado, vendido, estornado, ajustes, contagem, devolvido e sobra por SKU', () => {
    const lines = fairStockSummary([
      mv('A', 'allocate_in', 10),
      mv('B', 'allocate_in', 2),
      mv('A', 'sale', -3),
      mv('A', 'sale_void', 1),
      mv('A', 'allocate_in', 2),
      mv('A', 'loss', -1, 'Quebrou'),
      mv('B', 'sale', -3, SOLD_WITHOUT_STOCK_REASON),
      mv('A', 'adjust', -1, COUNT_ADJUST_REASON),
      mv('B', 'adjust', 1, COUNT_ADJUST_REASON),
      mv('A', 'return_out', -7),
    ]);
    expect(lines).toEqual([
      {
        variantId: 'A',
        taken: 12,
        sold: 3,
        voided: 1,
        adjusted: -1,
        expectedLeft: 9,
        countDiff: -1,
        returned: 7,
        balance: 1,
        soldWithoutStock: false,
        divergent: true,
      },
      {
        variantId: 'B',
        taken: 2,
        sold: 3,
        voided: 0,
        adjusted: 0,
        expectedLeft: -1,
        countDiff: 1,
        returned: 0,
        balance: 0,
        soldWithoutStock: true,
        divergent: true,
      },
    ]);
  });

  it('feira sem diferença não tem divergência', () => {
    expect(
      fairStockSummary([mv('A', 'allocate_in', 5), mv('A', 'sale', -2), mv('A', 'return_out', -3)]),
    ).toEqual([
      {
        variantId: 'A',
        taken: 5,
        sold: 2,
        voided: 0,
        adjusted: 0,
        expectedLeft: 3,
        countDiff: 0,
        returned: 3,
        balance: 0,
        soldWithoutStock: false,
        divergent: false,
      },
    ]);
  });

  it('allocate_out na feira desconta do levado; return_in e produção contam como ajuste', () => {
    expect(
      fairStockSummary([
        mv('A', 'allocate_in', 5),
        mv('A', 'allocate_out', -1),
        mv('A', 'production_in', 2),
        mv('A', 'return_in', 1),
        mv('A', 'adjust', -1, 'Achei uma quebrada'),
      ]),
    ).toMatchObject([{ taken: 4, adjusted: 2, countDiff: 0, expectedLeft: 6, balance: 6 }]);
  });

  it('sem movimentações, nenhuma linha', () => {
    expect(fairStockSummary([])).toEqual([]);
  });
});

describe('closingPlan', () => {
  const expected = [
    { variantId: 'A', expectedLeft: 4 },
    { variantId: 'B', expectedLeft: -1 },
    { variantId: 'C', expectedLeft: 0 },
  ];

  it('sem contagem, tudo confere: devolve a sobra esperada (negativa vira 0)', () => {
    expect(closingPlan(expected, null)).toEqual({
      ok: true,
      lines: [
        { variantId: 'A', expectedLeft: 4, counted: 4, diff: 0 },
        { variantId: 'B', expectedLeft: -1, counted: 0, diff: 1 },
        { variantId: 'C', expectedLeft: 0, counted: 0, diff: 0 },
      ],
    });
  });

  it('a contagem só muda as linhas informadas', () => {
    expect(closingPlan(expected, [{ variantId: 'A', qty: 3 }])).toEqual({
      ok: true,
      lines: [
        { variantId: 'A', expectedLeft: 4, counted: 3, diff: -1 },
        { variantId: 'B', expectedLeft: -1, counted: 0, diff: 1 },
        { variantId: 'C', expectedLeft: 0, counted: 0, diff: 0 },
      ],
    });
  });

  it('recusa contagem negativa, fracionada ou de SKU que não está na feira', () => {
    expect(closingPlan(expected, [{ variantId: 'A', qty: -1 }])).toEqual({
      ok: false,
      error: 'invalid_count',
      variantId: 'A',
    });
    expect(closingPlan(expected, [{ variantId: 'A', qty: 1.5 }])).toEqual({
      ok: false,
      error: 'invalid_count',
      variantId: 'A',
    });
    expect(closingPlan(expected, [{ variantId: 'Z', qty: 1 }])).toEqual({
      ok: false,
      error: 'unknown_variant',
      variantId: 'Z',
    });
  });
});

describe('fairResult', () => {
  it('faturamento e CMV só de vendas não estornadas; lucro bruto e líquido', () => {
    const result = fairResult({
      sales: [
        { totalCents: cents(5000), voided: false },
        { totalCents: cents(2000), voided: true },
        { totalCents: cents(1500), voided: false },
      ],
      items: [
        // Cobrinha (vetor do §7.2): 3.981.210 micro × 2
        { qty: 2, unitCostMicro: micro(3_981_210), voided: false },
        { qty: 1, unitCostMicro: micro(1_239_360), voided: true },
        { qty: 1, unitCostMicro: micro(1_239_360), voided: false },
      ],
      boothCostCents: cents(3000),
      travelCostCents: cents(800),
      cardFeesCents: cents(0),
    });
    // CMV = 7.962.420 + 1.239.360 = 9.201.780 micro → R$ 9,20 (half-up só no fim)
    expect(result).toEqual({
      salesCount: 2,
      voidedCount: 1,
      revenueCents: 6500,
      cmvCents: 920,
      grossProfitCents: 5580,
      boothCostCents: 3000,
      travelCostCents: 800,
      cardFeesCents: 0,
      netProfitCents: 1780,
    });
  });

  it('arredonda o CMV uma vez só, na soma (não item a item)', () => {
    const result = fairResult({
      sales: [{ totalCents: cents(1000), voided: false }],
      items: [
        { qty: 1, unitCostMicro: micro(4_000), voided: false },
        { qty: 1, unitCostMicro: micro(4_000), voided: false },
      ],
      boothCostCents: cents(0),
      travelCostCents: cents(0),
      cardFeesCents: cents(0),
    });
    // 0,4 + 0,4 centavo = 0,8 → 1 (item a item daria 0)
    expect(result.cmvCents).toBe(1);
  });

  it('lucro líquido pode ser negativo e desconta as taxas (P8: hoje 0)', () => {
    expect(
      fairResult({
        sales: [],
        items: [],
        boothCostCents: cents(3000),
        travelCostCents: cents(500),
        cardFeesCents: cents(100),
      }),
    ).toMatchObject({ revenueCents: 0, cmvCents: 0, grossProfitCents: 0, netProfitCents: -3600 });
  });
});

describe('paymentBreakdown e expectedCash', () => {
  const payments = [
    { method: 'cash', cardType: null, amountCents: cents(5000), voided: false },
    { method: 'cash', cardType: null, amountCents: cents(1000), voided: true },
    { method: 'pix_static', cardType: null, amountCents: cents(2500), voided: false },
    { method: 'card_machine', cardType: 'debit', amountCents: cents(1200), voided: false },
    { method: 'card_machine', cardType: 'credit', amountCents: cents(3000), voided: false },
    { method: 'other', cardType: null, amountCents: cents(700), voided: false },
  ] as const;

  it('soma por forma só das vendas não estornadas', () => {
    expect(paymentBreakdown(payments)).toEqual({
      cash: 5000,
      pix: 2500,
      debit: 1200,
      credit: 3000,
      other: 700,
    });
  });

  it('caixa esperado = dinheiro das vendas válidas + fundo de troco', () => {
    expect(expectedCash(paymentBreakdown(payments), cents(10000))).toBe(15000);
    expect(expectedCash(paymentBreakdown([]), cents(0))).toBe(0);
  });
});

describe('topByQty', () => {
  it('os N mais vendidos por quantidade; empate pela ordem de chegada', () => {
    expect(
      topByQty(
        [
          { key: 'polvo', qty: 2 },
          { key: 'cobra', qty: 1 },
          { key: 'estrela', qty: 3 },
          { key: 'cobra', qty: 2 },
          { key: 'palheta', qty: 1 },
          { key: 'vaca', qty: 1 },
          { key: 'flor', qty: 1 },
        ],
        5,
      ),
    ).toEqual([
      { key: 'cobra', qty: 3 },
      { key: 'estrela', qty: 3 },
      { key: 'polvo', qty: 2 },
      { key: 'palheta', qty: 1 },
      { key: 'vaca', qty: 1 },
    ]);
  });

  it('lista vazia', () => {
    expect(topByQty([], 5)).toEqual([]);
  });
});

describe('isEarlyClose e dayMonth', () => {
  it('fechar antes do último dia pede confirmação', () => {
    expect(isEarlyClose('2026-12-07', '2026-12-06')).toBe(true);
    expect(isEarlyClose('2026-12-07', '2026-12-07')).toBe(false);
    expect(isEarlyClose('2026-12-07', '2026-12-08')).toBe(false);
  });

  it('dd/mm para o aviso "A feira vai até dd/mm"', () => {
    expect(dayMonth('2026-12-07')).toBe('07/12');
    expect(() => dayMonth('7/12')).toThrow(RangeError);
  });
});
