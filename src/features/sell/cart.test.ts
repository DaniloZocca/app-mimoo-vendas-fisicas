// Carrinho da tela Vender (passo 1.5): funções puras, em memória (adicionar < 50 ms, RNF02).
import { describe, expect, it } from 'vitest';
import type { SellProduct, SellVariant } from '@/application/sales/loadSellGrid';
import { cents } from '@/domain/money';
import {
  addToCart,
  cartCount,
  cartTotals,
  checkAdd,
  EMPTY_CART,
  qtyOf,
  qtyOfProduct,
  setLineDiscount,
  setLineQty,
  setSaleDiscount,
  toSaleCommand,
  type Cart,
} from './cart';

function variant(over: Partial<SellVariant> = {}): SellVariant {
  return {
    id: 'v1',
    sku: 'BR001-P',
    size: 'P',
    colorLabel: 'Silk Tricolor',
    swatch: [],
    priceCents: cents(2500),
    stock: 3,
    ...over,
  };
}

function product(variants: SellVariant[], over: Partial<SellProduct> = {}): SellProduct {
  return {
    id: 'p1',
    code: 'BR001',
    name: 'Polvo Articulado',
    shortName: 'Polvo',
    category: 'Brinquedos',
    photoPath: null,
    variants,
    ...over,
  };
}

const POLVO_P = variant();
const POLVO_G = variant({ id: 'v2', sku: 'BR001-G', size: 'G', priceCents: cents(4500), stock: 1 });
const POLVO = product([POLVO_P, POLVO_G]);
const PALHETA_V = variant({
  id: 'v3',
  sku: 'MS001',
  size: null,
  colorLabel: 'Preto',
  priceCents: cents(500),
  stock: 20,
});
const PALHETA = product([PALHETA_V], { id: 'p2', code: 'MS001', shortName: 'Palheta' });

function add(cart: Cart, p: SellProduct, v: SellVariant, qty = 1, sellAnyway = false): Cart {
  return addToCart(cart, p, v, qty, { sellAnyway });
}

describe('checkAdd', () => {
  it('com saldo e preço: ok', () => {
    expect(checkAdd(POLVO_P, 0)).toBe('ok');
    expect(checkAdd(POLVO_P, 2)).toBe('ok');
  });

  it('carrinho chegou no saldo: no_stock (aviso "Vender mesmo assim?")', () => {
    expect(checkAdd(POLVO_P, 3)).toBe('no_stock');
    expect(checkAdd(POLVO_P, 1, 3)).toBe('no_stock');
    expect(checkAdd(variant({ stock: 0 }), 0)).toBe('no_stock');
    expect(checkAdd(variant({ stock: -2 }), 0)).toBe('no_stock');
  });

  it('sem preço: no_price, mesmo com saldo', () => {
    expect(checkAdd(variant({ priceCents: null }), 0)).toBe('no_price');
  });
});

describe('addToCart', () => {
  it('soma na mesma linha e guarda o preço só para mostrar', () => {
    let cart = add(EMPTY_CART, POLVO, POLVO_P);
    cart = add(cart, PALHETA, PALHETA_V, 2);
    cart = add(cart, POLVO, POLVO_P);
    expect(cart.lines).toEqual([
      {
        variantId: 'v1',
        productId: 'p1',
        name: 'Polvo',
        variantLabel: 'P · Silk Tricolor',
        unitPriceCents: 2500,
        qty: 2,
        discountCents: 0,
      },
      {
        variantId: 'v3',
        productId: 'p2',
        name: 'Palheta',
        variantLabel: 'Preto',
        unitPriceCents: 500,
        qty: 2,
        discountCents: 0,
      },
    ]);
    expect(cart.sellAnyway).toBe(false);
    expect(EMPTY_CART.lines).toEqual([]);
  });

  it('o "Sim" do aviso marca o carrinho; a marca fica até limpar', () => {
    let cart = add(EMPTY_CART, POLVO, POLVO_G, 2, true);
    expect(cart.sellAnyway).toBe(true);
    cart = add(cart, PALHETA, PALHETA_V);
    expect(cart.sellAnyway).toBe(true);
  });

  it('rótulo da variante: tamanho e cor; sem os dois, o SKU', () => {
    const semNada = variant({ id: 'v9', size: null, colorLabel: null, sku: 'DC001' });
    expect(add(EMPTY_CART, POLVO, semNada).lines[0]?.variantLabel).toBe('DC001');
  });

  it('variante sem preço ou qty inválida não entra', () => {
    expect(() => add(EMPTY_CART, POLVO, variant({ priceCents: null }))).toThrow(RangeError);
    expect(() => add(EMPTY_CART, POLVO, POLVO_P, 0)).toThrow(RangeError);
    expect(() => add(EMPTY_CART, POLVO, POLVO_P, 1.5)).toThrow(RangeError);
  });
});

describe('quantidades', () => {
  const cart = add(add(add(EMPTY_CART, POLVO, POLVO_P, 2), POLVO, POLVO_G), PALHETA, PALHETA_V, 4);

  it('por variante, por produto e total de unidades', () => {
    expect(qtyOf(cart, 'v1')).toBe(2);
    expect(qtyOf(cart, 'nada')).toBe(0);
    expect(qtyOfProduct(cart, 'p1')).toBe(3);
    expect(qtyOfProduct(cart, 'p2')).toBe(4);
    expect(qtyOfProduct(cart, 'nada')).toBe(0);
    expect(cartCount(cart)).toBe(7);
    expect(cartCount(EMPTY_CART)).toBe(0);
  });

  it('setLineQty troca a quantidade; 0 remove a linha', () => {
    expect(qtyOf(setLineQty(cart, 'v1', 5), 'v1')).toBe(5);
    const removed = setLineQty(cart, 'v1', 0);
    expect(removed.lines.map((l) => l.variantId)).toEqual(['v2', 'v3']);
    expect(setLineQty(cart, 'nada', 3)).toBe(cart);
    expect(() => setLineQty(cart, 'v1', -1)).toThrow(RangeError);
  });

  it('esvaziar o carrinho tira a marca de "vender mesmo assim" e o desconto', () => {
    let marked = setSaleDiscount(add(EMPTY_CART, POLVO, POLVO_G, 3, true), cents(100), 'amigo');
    marked = setLineQty(marked, 'v2', 0);
    expect(marked).toEqual(EMPTY_CART);
  });
});

describe('cartTotals (domínio saleTotals, §7.3)', () => {
  it('subtotal = Σ(qty × preço − desconto do item); total = subtotal − desconto da venda', () => {
    let cart = add(add(EMPTY_CART, POLVO, POLVO_P, 2), PALHETA, PALHETA_V);
    cart = setLineDiscount(cart, 'v1', cents(500));
    cart = setSaleDiscount(cart, cents(300), ' cliente fiel ');
    expect(cartTotals(cart)).toEqual({
      ok: true,
      totals: {
        subtotal: 5000,
        discount: 300,
        total: 4700,
        grantedDiscount: 800,
        kitAllocation: 0,
      },
    });
  });

  it('carrinho vazio e desconto maior que o subtotal são erros do domínio', () => {
    expect(cartTotals(EMPTY_CART)).toEqual({ ok: false, error: 'empty_cart' });
    const cart = setSaleDiscount(add(EMPTY_CART, PALHETA, PALHETA_V), cents(600), '');
    expect(cartTotals(cart)).toEqual({ ok: false, error: 'discount_exceeds_subtotal' });
  });

  it('desconto de linha inexistente não muda nada', () => {
    const cart = add(EMPTY_CART, PALHETA, PALHETA_V);
    expect(setLineDiscount(cart, 'nada', cents(100))).toBe(cart);
  });
});

describe('toSaleCommand', () => {
  it('leva itens, descontos, motivo, pagamentos e o "vender mesmo assim"', () => {
    let cart = add(add(EMPTY_CART, POLVO, POLVO_G, 2, true), PALHETA, PALHETA_V);
    cart = setLineDiscount(cart, 'v3', cents(100));
    cart = setSaleDiscount(cart, cents(200), 'amigo');
    expect(toSaleCommand(cart, [{ method: 'cash', amountCents: 9100 }])).toEqual({
      items: [
        { kind: 'variant', variantId: 'v2', qty: 2, discountCents: 0 },
        { kind: 'variant', variantId: 'v3', qty: 1, discountCents: 100 },
      ],
      payments: [{ method: 'cash', amountCents: 9100 }],
      discountCents: 200,
      discountReason: 'amigo',
      sellAnyway: true,
    });
  });

  it('motivo vazio vira null', () => {
    const cart = add(EMPTY_CART, PALHETA, PALHETA_V);
    expect(toSaleCommand(cart, []).discountReason).toBeNull();
  });
});
