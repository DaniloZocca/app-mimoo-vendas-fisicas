// Carrinho da tela Vender (passo 1.5): funções puras sobre um objeto imutável, em memória
// (adicionar < 50 ms, RNF02). O preço guardado aqui só serve para mostrar: o registerSale lê o
// preço vigente do banco na transação (D-25). O estado vive no Zustand (cartStore.ts).
import type { PaymentCommand, RegisterSaleCommand } from '@/application/sales/registerSale';
import type { SellProduct, SellVariant } from '@/application/sales/loadSellGrid';
import { cents, type Cents } from '@/domain/money';
import { saleTotals, type SaleTotalsResult } from '@/domain/sale';

export interface CartLine {
  readonly variantId: string;
  readonly productId: string;
  /** Nome curto do produto. */
  readonly name: string;
  /** "P · Silk Tricolor"; sem tamanho nem cor, o SKU. */
  readonly variantLabel: string;
  readonly unitPriceCents: Cents;
  readonly qty: number;
  readonly discountCents: Cents;
}

export interface Cart {
  /** Na ordem em que entraram. */
  readonly lines: readonly CartLine[];
  readonly discountCents: Cents;
  readonly discountReason: string;
  /** O operador respondeu "Sim" ao aviso "Vender mesmo assim?" (D-26). */
  readonly sellAnyway: boolean;
}

export const EMPTY_CART: Cart = {
  lines: [],
  discountCents: cents(0),
  discountReason: '',
  sellAnyway: false,
};

export type AddCheck = 'ok' | 'no_stock' | 'no_price';

/** Dá para somar `qty` sem passar do saldo do local? (o carrinho conta como já vendido) */
export function checkAdd(variant: SellVariant, inCart: number, qty = 1): AddCheck {
  if (variant.priceCents === null) return 'no_price';
  return inCart + qty > variant.stock ? 'no_stock' : 'ok';
}

export function variantLabel(variant: SellVariant): string {
  const parts = [variant.size, variant.colorLabel].filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(' · ') : variant.sku;
}

function assertQty(qty: number, min: number): void {
  if (!Number.isSafeInteger(qty) || qty < min) {
    throw new RangeError(`Quantidade precisa ser inteira ≥ ${String(min)}, recebeu ${String(qty)}`);
  }
}

/** Soma `qty` na linha da variante (ou cria a linha). `sellAnyway` = veio do "Sim" do aviso. */
export function addToCart(
  cart: Cart,
  product: SellProduct,
  variant: SellVariant,
  qty: number,
  { sellAnyway }: { readonly sellAnyway: boolean },
): Cart {
  assertQty(qty, 1);
  if (variant.priceCents === null) throw new RangeError(`Variante ${variant.sku} sem preço`);
  const existing = cart.lines.find((l) => l.variantId === variant.id);
  const lines =
    existing === undefined
      ? [
          ...cart.lines,
          {
            variantId: variant.id,
            productId: product.id,
            name: product.shortName,
            variantLabel: variantLabel(variant),
            unitPriceCents: variant.priceCents,
            qty,
            discountCents: cents(0),
          },
        ]
      : cart.lines.map((l) => (l === existing ? { ...l, qty: l.qty + qty } : l));
  return { ...cart, lines, sellAnyway: cart.sellAnyway || sellAnyway };
}

/** Troca a quantidade da linha; 0 remove. Carrinho vazio volta ao estado inicial. */
export function setLineQty(cart: Cart, variantId: string, qty: number): Cart {
  assertQty(qty, 0);
  if (!cart.lines.some((l) => l.variantId === variantId)) return cart;
  const lines =
    qty === 0
      ? cart.lines.filter((l) => l.variantId !== variantId)
      : cart.lines.map((l) => (l.variantId === variantId ? { ...l, qty } : l));
  return lines.length === 0 ? EMPTY_CART : { ...cart, lines };
}

export function setLineDiscount(cart: Cart, variantId: string, discount: Cents): Cart {
  if (!cart.lines.some((l) => l.variantId === variantId)) return cart;
  return {
    ...cart,
    lines: cart.lines.map((l) =>
      l.variantId === variantId ? { ...l, discountCents: discount } : l,
    ),
  };
}

export function setSaleDiscount(cart: Cart, discount: Cents, reason: string): Cart {
  return { ...cart, discountCents: discount, discountReason: reason };
}

export function qtyOf(cart: Cart, variantId: string): number {
  return cart.lines.find((l) => l.variantId === variantId)?.qty ?? 0;
}

export function qtyOfProduct(cart: Cart, productId: string): number {
  let total = 0;
  for (const line of cart.lines) if (line.productId === productId) total += line.qty;
  return total;
}

export function cartCount(cart: Cart): number {
  let total = 0;
  for (const line of cart.lines) total += line.qty;
  return total;
}

/** Totais pelo domínio (§7.3), com os preços mostrados na grade. */
export function cartTotals(cart: Cart): SaleTotalsResult {
  return saleTotals(
    cart.lines.map((l) => ({
      qty: l.qty,
      unitPrice: l.unitPriceCents,
      discount: l.discountCents,
      bundleId: null,
    })),
    cart.discountCents,
  );
}

export function toSaleCommand(
  cart: Cart,
  payments: readonly PaymentCommand[],
): RegisterSaleCommand {
  const reason = cart.discountReason.trim();
  return {
    items: cart.lines.map((l) => ({
      kind: 'variant',
      variantId: l.variantId,
      qty: l.qty,
      discountCents: l.discountCents,
    })),
    payments,
    discountCents: cart.discountCents,
    discountReason: reason === '' ? null : reason,
    sellAnyway: cart.sellAnyway,
  };
}
