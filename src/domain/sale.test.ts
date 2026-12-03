// Testes do domínio sale (CONTEXTO §7.3, §7.4 e §10; D-24 e D-25). Vetores do CONTEXTO literais.
import { describe, expect, it } from 'vitest';
import { cents } from './money';
import {
  aggregateStockLines,
  checkPayments,
  formatShortCode,
  kitSaleLines,
  paymentStatus,
  saleTotals,
  type PaymentInput,
  type SaleLine,
} from './sale';

const c = cents;

function line(qty: number, unitPrice: number, discount = 0, bundleId: string | null = null) {
  return { qty, unitPrice: c(unitPrice), discount: c(discount), bundleId } satisfies SaleLine;
}

function pay(
  method: PaymentInput['method'],
  amount: number,
  extra: Partial<PaymentInput> = {},
): PaymentInput {
  return {
    method,
    amount: c(amount),
    received: null,
    cardType: method === 'card_machine' ? 'debit' : null,
    installments: null,
    ...extra,
  };
}

describe('short_code V-{letra}-{seq:4}', () => {
  it('V-A-0042', () => {
    expect(formatShortCode('A', 42)).toBe('V-A-0042');
  });

  it('primeira venda e sequência com mais de 4 dígitos', () => {
    expect(formatShortCode('B', 1)).toBe('V-B-0001');
    expect(formatShortCode('A', 9999)).toBe('V-A-9999');
    expect(formatShortCode('A', 10000)).toBe('V-A-10000');
  });

  it('letra fora de A–Z ou sequência < 1 é erro', () => {
    expect(() => formatShortCode('a', 1)).toThrow(RangeError);
    expect(() => formatShortCode('AB', 1)).toThrow(RangeError);
    expect(() => formatShortCode('A', 0)).toThrow(RangeError);
    expect(() => formatShortCode('A', 1.5)).toThrow(RangeError);
  });
});

describe('subtotal = Σ(qty × preço − desconto do item); total = subtotal − desconto da venda ≥ 0', () => {
  it('soma itens com desconto e tira o desconto da venda', () => {
    // 2 × R$ 35,00 − R$ 5,00 = 65,00; 1 × R$ 25,00 = 25,00 → subtotal 90,00; − 10,00 → 80,00
    expect(saleTotals([line(2, 3500, 500), line(1, 2500)], c(1000))).toEqual({
      ok: true,
      totals: {
        subtotal: 9000,
        discount: 1000,
        total: 8000,
        grantedDiscount: 1500,
        kitAllocation: 0,
      },
    });
  });

  it('desconto da venda igual ao subtotal → total zero', () => {
    expect(saleTotals([line(1, 2500)], c(2500))).toMatchObject({
      ok: true,
      totals: { total: 0 },
    });
  });

  it('carrinho vazio', () => {
    expect(saleTotals([], c(0))).toEqual({ ok: false, error: 'empty_cart' });
  });

  it('quantidade precisa ser inteira > 0', () => {
    expect(saleTotals([line(0, 2500)], c(0))).toEqual({ ok: false, error: 'invalid_qty' });
    expect(saleTotals([line(1.5, 2500)], c(0))).toEqual({ ok: false, error: 'invalid_qty' });
  });

  it('desconto negativo é recusado', () => {
    expect(saleTotals([line(1, 2500, -1)], c(0))).toEqual({
      ok: false,
      error: 'invalid_discount',
    });
    expect(saleTotals([line(1, 2500)], c(-1))).toEqual({ ok: false, error: 'invalid_discount' });
  });

  it('desconto do item maior que a linha é recusado', () => {
    expect(saleTotals([line(2, 1000, 2001)], c(0))).toEqual({
      ok: false,
      error: 'item_discount_exceeds_line',
    });
  });

  it('total < 0 é recusado', () => {
    expect(saleTotals([line(1, 2500)], c(2501))).toEqual({
      ok: false,
      error: 'discount_exceeds_subtotal',
    });
  });

  it('preço negativo no item é erro de programação', () => {
    expect(() => saleTotals([line(1, -1)], c(0))).toThrow(RangeError);
  });

  it('rateio do kit não conta como desconto concedido (separado pelo bundle_id)', () => {
    const lines = [line(1, 500, 166, 'kit'), line(1, 500, 167, 'kit'), line(1, 3000, 500)];
    expect(saleTotals(lines, c(200))).toEqual({
      ok: true,
      totals: {
        subtotal: 3167,
        discount: 200,
        total: 2967,
        grantedDiscount: 700,
        kitAllocation: 333,
      },
    });
  });
});

describe('kit: um item por componente, preço cheio no snapshot e rateio no desconto', () => {
  it('1000 em 3 × 500 → partes 334/333/333, descontos 166/167/167, soma = preço do kit', () => {
    const lines = kitSaleLines({
      bundleId: 'kit',
      kitPrice: c(1000),
      kitQty: 1,
      items: [
        { variantId: 'a', unitPrice: c(500), qty: 1 },
        { variantId: 'b', unitPrice: c(500), qty: 1 },
        { variantId: 'c', unitPrice: c(500), qty: 1 },
      ],
    });
    expect(lines).toEqual({
      ok: true,
      lines: [
        { variantId: 'a', qty: 1, unitPrice: 500, discount: 166, bundleId: 'kit' },
        { variantId: 'b', qty: 1, unitPrice: 500, discount: 167, bundleId: 'kit' },
        { variantId: 'c', qty: 1, unitPrice: 500, discount: 167, bundleId: 'kit' },
      ],
    });
    if (!lines.ok) throw new Error('kit');
    expect(saleTotals(lines.lines, c(0))).toMatchObject({
      ok: true,
      totals: { total: 1000, grantedDiscount: 0, kitAllocation: 500 },
    });
  });

  it('2 kits multiplicam quantidades e preço (2500 em 1000/1500/2000 → 556/833/1111, × 2)', () => {
    const result = kitSaleLines({
      bundleId: 'kit',
      kitPrice: c(2500),
      kitQty: 2,
      items: [
        { variantId: 'a', unitPrice: c(1000), qty: 1 },
        { variantId: 'b', unitPrice: c(1500), qty: 1 },
        { variantId: 'c', unitPrice: c(2000), qty: 1 },
      ],
    });
    expect(result).toEqual({
      ok: true,
      lines: [
        { variantId: 'a', qty: 2, unitPrice: 1000, discount: 888, bundleId: 'kit' },
        { variantId: 'b', qty: 2, unitPrice: 1500, discount: 1334, bundleId: 'kit' },
        { variantId: 'c', qty: 2, unitPrice: 2000, discount: 1778, bundleId: 'kit' },
      ],
    });
  });

  it('kit mais caro que a soma dos itens é recusado (o desconto ficaria negativo)', () => {
    expect(
      kitSaleLines({
        bundleId: 'kit',
        kitPrice: c(1001),
        kitQty: 1,
        items: [{ variantId: 'a', unitPrice: c(1000), qty: 1 }],
      }),
    ).toEqual({ ok: false, error: 'kit_price_above_items' });
  });

  it('quantidade de kits inválida', () => {
    expect(
      kitSaleLines({
        bundleId: 'kit',
        kitPrice: c(1000),
        kitQty: 0,
        items: [{ variantId: 'a', unitPrice: c(1000), qty: 1 }],
      }),
    ).toEqual({ ok: false, error: 'invalid_qty' });
  });
});

describe('baixa de estoque somada por variante', () => {
  it('soma a mesma variante vinda de itens soltos e de kits, na ordem em que aparece', () => {
    expect(
      aggregateStockLines([
        { variantId: 'a', qty: 1 },
        { variantId: 'b', qty: 2 },
        { variantId: 'a', qty: 3 },
      ]),
    ).toEqual([
      { variantId: 'a', qty: 4 },
      { variantId: 'b', qty: 2 },
    ]);
  });
});

describe('pagamentos: soma = total; o app só registra (D-24)', () => {
  it('Pix nasce a conferir; dinheiro, cartão e outro nascem confirmados', () => {
    expect(paymentStatus('pix_static')).toBe('pending_confirmation');
    expect(paymentStatus('cash')).toBe('confirmed');
    expect(paymentStatus('card_machine')).toBe('confirmed');
    expect(paymentStatus('other')).toBe('confirmed');
  });

  it('dinheiro: troco = recebido − valor', () => {
    expect(checkPayments(c(8000), [pay('cash', 8000, { received: c(10000) })])).toEqual({
      ok: true,
      change: 2000,
      payments: [
        {
          method: 'cash',
          amount: 8000,
          received: 10000,
          change: 2000,
          cardType: null,
          installments: null,
          status: 'confirmed',
        },
      ],
    });
  });

  it('dinheiro sem recebido informado = valor exato, troco zero', () => {
    expect(checkPayments(c(2500), [pay('cash', 2500)])).toMatchObject({
      ok: true,
      change: 0,
      payments: [{ received: 2500, change: 0 }],
    });
  });

  it('dinheiro: recebido < valor é recusado', () => {
    expect(checkPayments(c(2500), [pay('cash', 2500, { received: c(2000) })])).toEqual({
      ok: false,
      error: 'cash_received_short',
      index: 0,
    });
  });

  it('dividido: Pix + cartão de crédito parcelado fecham o total', () => {
    const result = checkPayments(c(9500), [
      pay('pix_static', 4500),
      pay('card_machine', 5000, { cardType: 'credit', installments: 2 }),
    ]);
    expect(result).toEqual({
      ok: true,
      change: 0,
      payments: [
        {
          method: 'pix_static',
          amount: 4500,
          received: null,
          change: null,
          cardType: null,
          installments: null,
          status: 'pending_confirmation',
        },
        {
          method: 'card_machine',
          amount: 5000,
          received: null,
          change: null,
          cardType: 'credit',
          installments: 2,
          status: 'confirmed',
        },
      ],
    });
  });

  it('soma diferente do total é recusada (a menos ou a mais)', () => {
    expect(checkPayments(c(9500), [pay('pix_static', 9000)])).toEqual({
      ok: false,
      error: 'payments_mismatch',
    });
    expect(checkPayments(c(9500), [pay('pix_static', 9000), pay('other', 1000)])).toEqual({
      ok: false,
      error: 'payments_mismatch',
    });
    expect(checkPayments(c(9500), [])).toEqual({ ok: false, error: 'payments_mismatch' });
  });

  it('total zero: sem pagamento', () => {
    expect(checkPayments(c(0), [])).toEqual({ ok: true, change: 0, payments: [] });
    expect(checkPayments(c(0), [pay('cash', 100)])).toEqual({
      ok: false,
      error: 'payments_mismatch',
    });
  });

  it('valor precisa ser > 0', () => {
    expect(checkPayments(c(0), [pay('other', 0)])).toEqual({
      ok: false,
      error: 'invalid_amount',
      index: 0,
    });
  });

  it('recebido só em dinheiro', () => {
    expect(checkPayments(c(100), [pay('pix_static', 100, { received: c(100) })])).toEqual({
      ok: false,
      error: 'received_not_cash',
      index: 0,
    });
  });

  it('cartão exige débito ou crédito; tipo de cartão só em cartão', () => {
    expect(checkPayments(c(100), [pay('card_machine', 100, { cardType: null })])).toEqual({
      ok: false,
      error: 'card_type_required',
      index: 0,
    });
    expect(checkPayments(c(100), [pay('other', 100, { cardType: 'debit' })])).toEqual({
      ok: false,
      error: 'card_type_not_card',
      index: 0,
    });
  });

  it('parcelas só no crédito e inteiras ≥ 1', () => {
    expect(checkPayments(c(100), [pay('card_machine', 100, { installments: 2 })])).toEqual({
      ok: false,
      error: 'installments_not_credit',
      index: 0,
    });
    expect(
      checkPayments(c(100), [pay('card_machine', 100, { cardType: 'credit', installments: 0 })]),
    ).toEqual({ ok: false, error: 'invalid_installments', index: 0 });
  });
});
