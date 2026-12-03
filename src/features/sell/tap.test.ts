// O que um toque no card faz (passo 1.5, CONTEXTO §9 e §7.4; D-26) e o que o card mostra.
import { describe, expect, it } from 'vitest';
import type { SellProduct, SellVariant } from '@/application/sales/loadSellGrid';
import { cents } from '@/domain/money';
import { categoriesOf, filterProducts, tapAction, tileView } from './tap';

function variant(id: string, over: Partial<SellVariant> = {}): SellVariant {
  return {
    id,
    sku: id.toUpperCase(),
    size: null,
    colorLabel: 'Rosa',
    swatch: ['#ff85b2'],
    priceCents: cents(2000),
    stock: 3,
    ...over,
  };
}

function product(variants: SellVariant[], over: Partial<SellProduct> = {}): SellProduct {
  return {
    id: 'p1',
    code: 'BR002',
    name: 'Cobrinha Articulada',
    shortName: 'Cobrinha',
    category: 'Brinquedos',
    photoPath: null,
    variants,
    ...over,
  };
}

const none = (): number => 0;

describe('tapAction', () => {
  it('uma variante com saldo: +1 direto', () => {
    const v = variant('a');
    expect(tapAction(product([v]), none)).toEqual({ kind: 'add', variant: v });
  });

  it('uma variante, carrinho no limite ou esgotada: aviso "Vender mesmo assim?"', () => {
    const v = variant('a', { stock: 2 });
    expect(tapAction(product([v]), () => 2)).toEqual({ kind: 'confirm_no_stock', variant: v });
    const out = variant('b', { stock: 0 });
    expect(tapAction(product([out]), none)).toEqual({ kind: 'confirm_no_stock', variant: out });
  });

  it('várias variantes com saldo: abre a folha de variação', () => {
    expect(tapAction(product([variant('a'), variant('b')]), none)).toEqual({ kind: 'choose' });
  });

  it('várias variantes mas só uma com saldo (contando o carrinho): +1 nela', () => {
    const a = variant('a', { stock: 1 });
    const b = variant('b', { stock: 4 });
    expect(tapAction(product([a, b]), (id) => (id === 'a' ? 1 : 0))).toEqual({
      kind: 'add',
      variant: b,
    });
  });

  it('várias variantes, todas sem saldo: folha (cada botão leva ao aviso)', () => {
    const p = product([variant('a', { stock: 0 }), variant('b', { stock: 0 })]);
    expect(tapAction(p, none)).toEqual({ kind: 'choose' });
  });

  it('variante sem preço não conta; nenhuma com preço: no_price', () => {
    const semPreco = variant('a', { priceCents: null });
    const b = variant('b');
    expect(tapAction(product([semPreco, b]), none)).toEqual({ kind: 'add', variant: b });
    expect(tapAction(product([semPreco]), none)).toEqual({ kind: 'no_price' });
    expect(tapAction(product([]), none)).toEqual({ kind: 'no_price' });
  });
});

describe('tileView', () => {
  it('uma variante: cor, preço e saldo dela', () => {
    expect(tileView(product([variant('a', { stock: 5 })]))).toEqual({
      priceLabel: 'R$ 20,00',
      pricePrefix: null,
      colorLabel: 'Rosa',
      colors: ['#ff85b2'],
      stock: 5,
      noPrice: false,
    });
  });

  it('várias: "N cores" quando a cor muda, menor preço com "desde", saldo somado só do que vende', () => {
    const view = tileView(
      product([
        variant('a', { stock: 2, priceCents: cents(2500), swatch: ['#111111'] }),
        variant('b', {
          stock: -1,
          colorLabel: 'Branco',
          priceCents: cents(4500),
          swatch: ['#eeeeee', '#111111'],
        }),
        variant('c', { stock: 7, colorLabel: 'Azul', priceCents: null, swatch: ['#0000ff'] }),
      ]),
    );
    expect(view).toEqual({
      priceLabel: 'R$ 25,00',
      pricePrefix: 'desde',
      colorLabel: '2 cores',
      colors: ['#111111', '#eeeeee'],
      stock: 2,
      noPrice: false,
    });
  });

  it('mesma cor em tamanhos diferentes: mostra a cor; mesmo preço: sem "desde"', () => {
    const view = tileView(
      product([variant('a', { size: 'P' }), variant('b', { size: 'G', swatch: ['#ff85b2'] })]),
    );
    expect(view.colorLabel).toBe('Rosa');
    expect(view.priceLabel).toBe('R$ 20,00');
    expect(view.pricePrefix).toBeNull();
    expect(view.colors).toEqual(['#ff85b2']);
  });

  it('sem cor cadastrada: "sem cor"; nenhuma variante com preço: "sem preço"', () => {
    const view = tileView(
      product([variant('a', { colorLabel: null, priceCents: null, stock: 3, swatch: [] })]),
    );
    expect(view).toEqual({
      priceLabel: 'sem preço',
      pricePrefix: null,
      colorLabel: 'sem cor',
      colors: [],
      stock: 3,
      noPrice: true,
    });
  });
});

describe('categorias e filtro', () => {
  const products = [
    product([], {
      id: '1',
      category: 'Brinquedos',
      shortName: 'Polvo',
      name: 'Polvo Articulado',
      code: 'BR001',
    }),
    product([], {
      id: '2',
      category: 'Chaveiros',
      shortName: 'Vaquinha',
      name: 'Chaveiro Vaquinha',
      code: 'CH001',
    }),
    product([], {
      id: '3',
      category: 'Brinquedos',
      shortName: 'Cobrinha',
      name: 'Cobrinha',
      code: 'BR002',
    }),
    product([], {
      id: '4',
      category: 'Música',
      shortName: 'Palheta',
      name: 'Palheta Coração',
      code: 'MS001',
    }),
  ];

  it('categorias na ordem em que aparecem na grade (sort_order), sem repetir', () => {
    expect(categoriesOf(products)).toEqual(['Brinquedos', 'Chaveiros', 'Música']);
  });

  it('filtra por categoria (null = todas) e por busca sem acento, no nome ou no código', () => {
    expect(filterProducts(products, null, '').map((p) => p.id)).toEqual(['1', '2', '3', '4']);
    expect(filterProducts(products, 'Brinquedos', '').map((p) => p.id)).toEqual(['1', '3']);
    expect(filterProducts(products, null, 'coracao').map((p) => p.id)).toEqual(['4']);
    expect(filterProducts(products, null, ' ch001 ').map((p) => p.id)).toEqual(['2']);
    expect(filterProducts(products, 'Música', 'polvo')).toEqual([]);
  });
});
