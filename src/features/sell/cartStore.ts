// Estado do carrinho (UI efêmera, Zustand). Só a memória: nada em localStorage (regra 10). Cada card
// lê só a própria quantidade (seletor por produto), então um toque redesenha aquele card e a barra.
import { create } from 'zustand';
import type { SellProduct, SellVariant } from '@/application/sales/loadSellGrid';
import type { Cents } from '@/domain/money';
import {
  addToCart,
  EMPTY_CART,
  setLineDiscount,
  setLineQty,
  setSaleDiscount,
  type Cart,
} from './cart';

interface CartStore {
  readonly cart: Cart;
  readonly add: (
    product: SellProduct,
    variant: SellVariant,
    qty: number,
    sellAnyway: boolean,
  ) => void;
  readonly setQty: (variantId: string, qty: number) => void;
  readonly setLineDiscount: (variantId: string, discount: Cents) => void;
  readonly setSaleDiscount: (discount: Cents, reason: string) => void;
  readonly clear: () => void;
  /** Devolve um carrinho inteiro (Desfazer da venda, 1.7). */
  readonly restore: (cart: Cart) => void;
}

export const useCartStore = create<CartStore>()((set) => ({
  cart: EMPTY_CART,
  add: (product, variant, qty, sellAnyway) => {
    set((s) => ({ cart: addToCart(s.cart, product, variant, qty, { sellAnyway }) }));
  },
  setQty: (variantId, qty) => {
    set((s) => ({ cart: setLineQty(s.cart, variantId, qty) }));
  },
  setLineDiscount: (variantId, discount) => {
    set((s) => ({ cart: setLineDiscount(s.cart, variantId, discount) }));
  },
  setSaleDiscount: (discount, reason) => {
    set((s) => ({ cart: setSaleDiscount(s.cart, discount, reason) }));
  },
  clear: () => {
    set({ cart: EMPTY_CART });
  },
  restore: (cart) => {
    set({ cart });
  },
}));
