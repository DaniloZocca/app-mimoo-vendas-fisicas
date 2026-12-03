// O carrinho no Zustand: cada card assina só a quantidade do próprio produto. Somar num produto não
// muda o valor lido pelos outros cards, então só aquele card (e a barra) redesenha.
import { afterEach, describe, expect, it } from 'vitest';
import type { SellProduct } from '@/application/sales/loadSellGrid';
import { cents } from '@/domain/money';
import { qtyOfProduct } from './cart';
import { useCartStore } from './cartStore';

function product(id: string): SellProduct {
  return {
    id,
    code: id,
    name: id,
    shortName: id,
    category: 'Brinquedos',
    photoPath: null,
    variants: [
      {
        id: `${id}-v`,
        sku: `${id}-v`,
        size: null,
        colorLabel: 'Rosa',
        swatch: [],
        priceCents: cents(1000),
        stock: 5,
      },
    ],
  };
}

describe('useCartStore', () => {
  afterEach(() => {
    useCartStore.getState().clear();
  });

  it('somar no produto A não muda a quantidade lida pelo card B', () => {
    const a = product('A');
    const b = product('B');
    const seen: number[] = [];
    let last = qtyOfProduct(useCartStore.getState().cart, 'B');
    const unsubscribe = useCartStore.subscribe((s) => {
      const qty = qtyOfProduct(s.cart, 'B');
      if (qty !== last) seen.push(qty);
      last = qty;
    });
    const variantA = a.variants[0];
    const variantB = b.variants[0];
    if (variantA === undefined || variantB === undefined) throw new Error('fixture');
    useCartStore.getState().add(a, variantA, 1, false);
    useCartStore.getState().add(a, variantA, 1, false);
    expect(seen).toEqual([]);
    useCartStore.getState().add(b, variantB, 1, false);
    expect(seen).toEqual([1]);
    unsubscribe();
  });

  it('setQty, descontos e clear passam pelas funções puras', () => {
    const a = product('A');
    const variant = a.variants[0];
    if (variant === undefined) throw new Error('fixture');
    const store = useCartStore.getState();
    store.add(a, variant, 2, true);
    store.setLineDiscount(variant.id, cents(100));
    store.setSaleDiscount(cents(50), 'amigo');
    store.setQty(variant.id, 3);
    expect(useCartStore.getState().cart).toMatchObject({
      lines: [{ variantId: 'A-v', qty: 3, discountCents: 100 }],
      discountCents: 50,
      discountReason: 'amigo',
      sellAnyway: true,
    });
    store.clear();
    expect(useCartStore.getState().cart.lines).toEqual([]);
  });

  it('restore devolve o carrinho inteiro como estava (Desfazer, 1.7)', () => {
    const a = product('A');
    const variant = a.variants[0];
    if (variant === undefined) throw new Error('fixture');
    const store = useCartStore.getState();
    store.add(a, variant, 2, false);
    store.setSaleDiscount(cents(50), 'amigo');
    const saved = useCartStore.getState().cart;
    store.clear();
    store.restore(saved);
    expect(useCartStore.getState().cart).toBe(saved);
  });
});
