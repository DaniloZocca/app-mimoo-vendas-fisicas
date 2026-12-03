// O que um toque no card faz e o que o card mostra (passo 1.5, CONTEXTO §9 e §7.4; D-26).
import type { SellProduct, SellVariant } from '@/application/sales/loadSellGrid';
import { formatBRL, type Cents } from '@/domain/money';
import { checkAdd } from './cart';

export type TapAction =
  | { readonly kind: 'add'; readonly variant: SellVariant }
  | { readonly kind: 'confirm_no_stock'; readonly variant: SellVariant }
  | { readonly kind: 'choose' }
  | { readonly kind: 'no_price' };

function priced(product: SellProduct): SellVariant[] {
  return product.variants.filter((v) => v.priceCents !== null);
}

/**
 * Um toque = +1. Só uma variante com preço: +1 nela, ou o aviso "Vender mesmo assim?" se o carrinho
 * já chegou no saldo. Várias: se só uma ainda tem saldo, +1 nela; senão abre a folha de variação.
 */
export function tapAction(product: SellProduct, inCart: (variantId: string) => number): TapAction {
  const sellable = priced(product);
  const only = sellable.length === 1 ? sellable[0] : undefined;
  if (only !== undefined) {
    return checkAdd(only, inCart(only.id)) === 'ok'
      ? { kind: 'add', variant: only }
      : { kind: 'confirm_no_stock', variant: only };
  }
  if (sellable.length === 0) return { kind: 'no_price' };
  const available = sellable.filter((v) => checkAdd(v, inCart(v.id)) === 'ok');
  const single = available.length === 1 ? available[0] : undefined;
  return single === undefined ? { kind: 'choose' } : { kind: 'add', variant: single };
}

export interface TileView {
  readonly priceLabel: string;
  /** "desde" quando as variações vendáveis têm preços diferentes (fica na linha do preço). */
  readonly pricePrefix: string | null;
  readonly colorLabel: string;
  /** Até 3 cores do chip, sem repetir. */
  readonly colors: readonly string[];
  /** Saldo somado das variantes com preço (negativo conta 0). */
  readonly stock: number;
  readonly noPrice: boolean;
}

const MAX_COLORS = 3;

export function tileView(product: SellProduct): TileView {
  const sellable = priced(product);
  const shown = sellable.length > 0 ? sellable : product.variants;
  const labels = [...new Set(shown.map((v) => v.colorLabel ?? 'sem cor'))];
  const colors = [...new Set(shown.flatMap((v) => v.swatch))].slice(0, MAX_COLORS);
  const stock = shown.reduce((sum, v) => sum + Math.max(0, v.stock), 0);
  const prices = sellable.flatMap((v) => (v.priceCents === null ? [] : [v.priceCents]));
  const min = prices.reduce<Cents | null>((low, p) => (low === null || p < low ? p : low), null);
  return {
    priceLabel: min === null ? 'sem preço' : formatBRL(min),
    pricePrefix: min !== null && prices.some((p) => p !== min) ? 'desde' : null,
    colorLabel: labels.length === 1 ? (labels[0] ?? 'sem cor') : `${String(labels.length)} cores`,
    colors,
    stock,
    noPrice: sellable.length === 0,
  };
}

/** Categorias na ordem em que aparecem na grade (sort_order), sem repetir. */
export function categoriesOf(products: readonly SellProduct[]): string[] {
  return [...new Set(products.map((p) => p.category))];
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** Categoria (`null` = todas) e busca sem acento no nome, nome curto ou código. */
export function filterProducts(
  products: readonly SellProduct[],
  category: string | null,
  search: string,
): SellProduct[] {
  const term = normalize(search);
  return products.filter(
    (p) =>
      (category === null || p.category === category) &&
      (term === '' || normalize(`${p.name} ${p.shortName} ${p.code}`).includes(term)),
  );
}
