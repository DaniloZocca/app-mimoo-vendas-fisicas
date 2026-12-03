// Testes do domínio stock (CONTEXTO §7.3 e §7.4). Os vetores do CONTEXTO aparecem literalmente aqui.
import { describe, expect, it } from 'vitest';
import { cents, type Cents } from './money';
import {
  adjustMovement,
  allocateKitPrice,
  balanceOf,
  balances,
  checkSaleStock,
  kitAvailable,
  kitLines,
  lossMovement,
  productionInMovement,
  saleMovements,
  transferMovements,
  voidSaleMovements,
  type StockMovementDraft,
} from './stock';

const ATELIE = 'loc-atelie';
const FEIRA = 'loc-feira';
const FLOR = 'var-flor';
const COBRINHA = 'var-cobrinha';

function move(
  variantId: string,
  locationId: string,
  qty: number,
  type: StockMovementDraft['type'] = 'adjust',
): StockMovementDraft {
  return { variantId, locationId, qty, type, refId: null, reason: 'teste' };
}

function values(list: readonly Cents[]): number[] {
  return list.map(Number);
}

describe('saldo = SUM(qty) GROUP BY variant_id, location_id', () => {
  const ledger = [
    move(FLOR, ATELIE, 10, 'production_in'),
    move(FLOR, ATELIE, -4, 'allocate_out'),
    move(FLOR, FEIRA, 4, 'allocate_in'),
    move(FLOR, FEIRA, -1, 'sale'),
    move(COBRINHA, ATELIE, 3, 'production_in'),
  ];

  it('soma as movimentações do par variação + local', () => {
    expect(balanceOf(ledger, FLOR, ATELIE)).toBe(6);
    expect(balanceOf(ledger, FLOR, FEIRA)).toBe(3);
    expect(balanceOf(ledger, COBRINHA, ATELIE)).toBe(3);
  });

  it('sem movimentação o saldo é 0', () => {
    expect(balanceOf(ledger, COBRINHA, FEIRA)).toBe(0);
    expect(balanceOf([], FLOR, ATELIE)).toBe(0);
  });

  it('balances() agrupa todos os pares', () => {
    const all = balances(ledger);
    expect(all.get(FLOR)?.get(ATELIE)).toBe(6);
    expect(all.get(FLOR)?.get(FEIRA)).toBe(3);
    expect(all.get(COBRINHA)?.get(ATELIE)).toBe(3);
    expect(all.get(COBRINHA)?.get(FEIRA)).toBeUndefined();
  });

  it('quantidade não inteira no livro é erro', () => {
    expect(() => balanceOf([move(FLOR, ATELIE, 0.5)], FLOR, ATELIE)).toThrow(RangeError);
  });
});

describe('vender exige saldo ≥ qty no local do aparelho', () => {
  it('com saldo: pode vender, sem divergência', () => {
    expect(checkSaleStock({ balance: 3, qty: 3, isOwner: false, sellAnyway: false })).toEqual({
      ok: true,
      divergence: false,
    });
  });

  it('sem saldo: bloqueia (card desabilitado)', () => {
    expect(checkSaleStock({ balance: 0, qty: 1, isOwner: false, sellAnyway: false })).toEqual({
      ok: false,
      error: 'insufficient_stock',
    });
  });

  it('"vender mesmo assim" só para o dono, marcando divergência', () => {
    expect(checkSaleStock({ balance: 1, qty: 2, isOwner: true, sellAnyway: true })).toEqual({
      ok: true,
      divergence: true,
    });
  });

  it('ajudante não pode vender sem saldo, nem pedindo "mesmo assim"', () => {
    expect(checkSaleStock({ balance: 1, qty: 2, isOwner: false, sellAnyway: true })).toEqual({
      ok: false,
      error: 'insufficient_stock',
    });
  });

  it('dono sem pedir "mesmo assim" também é bloqueado', () => {
    expect(checkSaleStock({ balance: 0, qty: 1, isOwner: true, sellAnyway: false })).toEqual({
      ok: false,
      error: 'insufficient_stock',
    });
  });

  it.each([0, -1, 1.5])('qty %s é inválida', (qty) => {
    expect(checkSaleStock({ balance: 5, qty, isOwner: true, sellAnyway: true })).toEqual({
      ok: false,
      error: 'invalid_qty',
    });
  });
});

describe('movimentações de venda e estorno', () => {
  it('venda baixa cada linha no local do aparelho, com o mesmo ref', () => {
    expect(
      saleMovements({
        locationId: FEIRA,
        refId: 'sale-1',
        lines: [
          { variantId: FLOR, qty: 2 },
          { variantId: COBRINHA, qty: 1 },
        ],
      }),
    ).toEqual([
      { variantId: FLOR, locationId: FEIRA, qty: -2, type: 'sale', refId: 'sale-1', reason: null },
      {
        variantId: COBRINHA,
        locationId: FEIRA,
        qty: -1,
        type: 'sale',
        refId: 'sale-1',
        reason: null,
      },
    ]);
  });

  it('venda com qty inválida é erro', () => {
    expect(() =>
      saleMovements({ locationId: FEIRA, refId: 's', lines: [{ variantId: FLOR, qty: 0 }] }),
    ).toThrow(RangeError);
  });

  it('estorno devolve o estoque ao mesmo local (novos registros, nada é apagado)', () => {
    const sale = saleMovements({
      locationId: FEIRA,
      refId: 'sale-1',
      lines: [{ variantId: FLOR, qty: 2 }],
    });
    const voided = voidSaleMovements(sale, 'void-1');
    expect(voided).toEqual([
      {
        variantId: FLOR,
        locationId: FEIRA,
        qty: 2,
        type: 'sale_void',
        refId: 'void-1',
        reason: null,
      },
    ]);
    expect(balanceOf([move(FLOR, FEIRA, 5), ...sale, ...voided], FLOR, FEIRA)).toBe(5);
  });

  it('estorno só aceita movimentações de venda', () => {
    expect(() => voidSaleMovements([move(FLOR, FEIRA, -1, 'loss')], 'void-1')).toThrow(RangeError);
  });
});

describe('entrada de produção', () => {
  it('soma no local', () => {
    expect(productionInMovement({ variantId: FLOR, locationId: ATELIE, qty: 12 })).toEqual({
      variantId: FLOR,
      locationId: ATELIE,
      qty: 12,
      type: 'production_in',
      refId: null,
      reason: null,
    });
  });

  it.each([0, -3, 2.5])('qty %s é erro', (qty) => {
    expect(() => productionInMovement({ variantId: FLOR, locationId: ATELIE, qty })).toThrow(
      RangeError,
    );
  });
});

describe('ajuste e perda exigem motivo', () => {
  it('ajuste aceita qty positiva ou negativa, com motivo', () => {
    expect(
      adjustMovement({ variantId: FLOR, locationId: ATELIE, qty: -2, reason: ' contagem ' }),
    ).toEqual({
      variantId: FLOR,
      locationId: ATELIE,
      qty: -2,
      type: 'adjust',
      refId: null,
      reason: 'contagem',
    });
    expect(
      adjustMovement({ variantId: FLOR, locationId: ATELIE, qty: 3, reason: 'achei' }).qty,
    ).toBe(3);
  });

  it.each(['', '   '])('ajuste sem motivo (%j) é erro', (reason) => {
    expect(() => adjustMovement({ variantId: FLOR, locationId: ATELIE, qty: 1, reason })).toThrow(
      RangeError,
    );
  });

  it.each([0, 1.5])('ajuste com qty %s é erro', (qty) => {
    expect(() => adjustMovement({ variantId: FLOR, locationId: ATELIE, qty, reason: 'x' })).toThrow(
      RangeError,
    );
  });

  it('perda baixa a quantidade, com motivo', () => {
    expect(lossMovement({ variantId: FLOR, locationId: FEIRA, qty: 1, reason: 'quebrou' })).toEqual(
      {
        variantId: FLOR,
        locationId: FEIRA,
        qty: -1,
        type: 'loss',
        refId: null,
        reason: 'quebrou',
      },
    );
  });

  it('perda sem motivo é erro', () => {
    expect(() => lossMovement({ variantId: FLOR, locationId: FEIRA, qty: 1, reason: ' ' })).toThrow(
      RangeError,
    );
  });

  it.each([0, -1])('perda com qty %s é erro (informe quanto perdeu, positivo)', (qty) => {
    expect(() => lossMovement({ variantId: FLOR, locationId: FEIRA, qty, reason: 'x' })).toThrow(
      RangeError,
    );
  });
});

describe('transferência: qty > 0 e ≤ saldo da origem, par de movimentações', () => {
  const base = { variantId: FLOR, fromLocationId: ATELIE, toLocationId: FEIRA, refId: 'tr-1' };

  it('alocação (Ateliê → feira) gera allocate_out e allocate_in com o mesmo ref', () => {
    const result = transferMovements({ ...base, qty: 4, sourceBalance: 10, kind: 'allocate' });
    expect(result).toEqual({
      ok: true,
      movements: [
        {
          variantId: FLOR,
          locationId: ATELIE,
          qty: -4,
          type: 'allocate_out',
          refId: 'tr-1',
          reason: null,
        },
        {
          variantId: FLOR,
          locationId: FEIRA,
          qty: 4,
          type: 'allocate_in',
          refId: 'tr-1',
          reason: null,
        },
      ],
    });
  });

  it('devolução (feira → Ateliê) gera return_out e return_in', () => {
    const result = transferMovements({
      variantId: FLOR,
      fromLocationId: FEIRA,
      toLocationId: ATELIE,
      refId: 'tr-2',
      qty: 3,
      sourceBalance: 3,
      kind: 'return',
    });
    expect(result.ok && result.movements.map((m) => [m.type, m.qty])).toEqual([
      ['return_out', -3],
      ['return_in', 3],
    ]);
  });

  it('o par soma zero: o total da variação não muda', () => {
    const result = transferMovements({ ...base, qty: 4, sourceBalance: 10, kind: 'allocate' });
    expect(result.ok && result.movements.reduce((sum, m) => sum + m.qty, 0)).toBe(0);
  });

  it('qty igual ao saldo da origem é permitida', () => {
    expect(transferMovements({ ...base, qty: 10, sourceBalance: 10, kind: 'allocate' }).ok).toBe(
      true,
    );
  });

  it('qty maior que o saldo da origem é recusada', () => {
    expect(transferMovements({ ...base, qty: 11, sourceBalance: 10, kind: 'allocate' })).toEqual({
      ok: false,
      error: 'insufficient_stock',
    });
  });

  it.each([0, -1, 1.5])('qty %s é recusada', (qty) => {
    expect(transferMovements({ ...base, qty, sourceBalance: 10, kind: 'allocate' })).toEqual({
      ok: false,
      error: 'invalid_qty',
    });
  });

  it('origem igual ao destino é recusada', () => {
    expect(
      transferMovements({
        ...base,
        toLocationId: ATELIE,
        qty: 1,
        sourceBalance: 10,
        kind: 'allocate',
      }),
    ).toEqual({ ok: false, error: 'same_location' });
  });
});

describe('kit: disponível = min(⌊saldo / qty⌋) dos componentes', () => {
  it('pega o componente mais escasso', () => {
    expect(
      kitAvailable([
        { qty: 1, balance: 10 },
        { qty: 2, balance: 7 },
        { qty: 3, balance: 9 },
      ]),
    ).toBe(3);
  });

  it('saldo menor que a qty do componente → 0', () => {
    expect(kitAvailable([{ qty: 2, balance: 1 }])).toBe(0);
  });

  it('saldo negativo (divergência) conta como 0', () => {
    expect(kitAvailable([{ qty: 1, balance: -2 }])).toBe(0);
  });

  it('kit sem componentes é erro', () => {
    expect(() => kitAvailable([])).toThrow(RangeError);
  });

  it('componente com qty ≤ 0 é erro', () => {
    expect(() => kitAvailable([{ qty: 0, balance: 5 }])).toThrow(RangeError);
  });

  it('kitLines baixa cada componente × quantidade de kits', () => {
    expect(
      kitLines(
        [
          { variantId: FLOR, qty: 2 },
          { variantId: COBRINHA, qty: 1 },
        ],
        3,
      ),
    ).toEqual([
      { variantId: FLOR, qty: 6 },
      { variantId: COBRINHA, qty: 3 },
    ]);
  });

  it('kitLines com quantidade de kits inválida é erro', () => {
    expect(() => kitLines([{ variantId: FLOR, qty: 1 }], 0)).toThrow(RangeError);
  });
});

describe('kit: rateio do preço proporcional ao preço cheio', () => {
  it('3 itens e preço indivisível: R$ 10,00 em 3 × R$ 5,00 → centavo que sobra no primeiro', () => {
    const shares = allocateKitPrice(cents(1000), [
      { unitPrice: cents(500), qty: 1 },
      { unitPrice: cents(500), qty: 1 },
      { unitPrice: cents(500), qty: 1 },
    ]);
    expect(values(shares)).toEqual([334, 333, 333]);
    expect(shares.reduce((sum, s) => sum + s, 0)).toBe(1000);
  });

  it('3 itens com preços diferentes: R$ 25,00 em R$ 10 + R$ 15 + R$ 20', () => {
    const shares = allocateKitPrice(cents(2500), [
      { unitPrice: cents(1000), qty: 1 },
      { unitPrice: cents(1500), qty: 1 },
      { unitPrice: cents(2000), qty: 1 },
    ]);
    // 555,55 → 555; 833,33 → 833; 1111,11 → 1111; sobra 1 centavo → primeiro item.
    expect(values(shares)).toEqual([556, 833, 1111]);
    expect(shares.reduce((sum, s) => sum + s, 0)).toBe(2500);
  });

  it('o peso de cada linha é preço cheio × qty', () => {
    expect(
      values(
        allocateKitPrice(cents(900), [
          { unitPrice: cents(300), qty: 2 },
          { unitPrice: cents(600), qty: 1 },
        ]),
      ),
    ).toEqual([450, 450]);
  });

  it('kit grátis rateia zero', () => {
    expect(values(allocateKitPrice(cents(0), [{ unitPrice: cents(500), qty: 1 }]))).toEqual([0]);
  });

  it('kit sem itens é erro', () => {
    expect(() => allocateKitPrice(cents(1000), [])).toThrow(RangeError);
  });

  it('kit com preço cheio total zero é erro (não há como ratear)', () => {
    expect(() => allocateKitPrice(cents(1000), [{ unitPrice: cents(0), qty: 1 }])).toThrow(
      RangeError,
    );
  });

  it('preço de kit negativo é erro', () => {
    expect(() => allocateKitPrice(cents(-1), [{ unitPrice: cents(500), qty: 1 }])).toThrow(
      RangeError,
    );
  });

  it('preço cheio negativo é erro', () => {
    expect(() =>
      allocateKitPrice(cents(100), [
        { unitPrice: cents(500), qty: 1 },
        { unitPrice: cents(-100), qty: 1 },
      ]),
    ).toThrow(RangeError);
  });

  it('item com qty inválida é erro', () => {
    expect(() => allocateKitPrice(cents(100), [{ unitPrice: cents(500), qty: 0 }])).toThrow(
      RangeError,
    );
  });

  it('estouro do inteiro seguro na conta do rateio é erro, não perda silenciosa', () => {
    expect(() =>
      allocateKitPrice(cents(Number.MAX_SAFE_INTEGER), [
        { unitPrice: cents(1_000_000_000), qty: 1 },
        { unitPrice: cents(1), qty: 1 },
      ]),
    ).toThrow(RangeError);
  });
});
