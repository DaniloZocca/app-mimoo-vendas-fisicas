// Card da grade ligado ao carrinho: lê só a quantidade do próprio produto (seletor do Zustand),
// então um toque redesenha este card e a barra de baixo, não a grade inteira.
import type { SellProduct } from '@/application/sales/loadSellGrid';
import { ProductTile } from '@/ui/ProductTile.tsx';
import { qtyOfProduct } from './cart';
import { useCartStore } from './cartStore';
import { tileView } from './tap';

export interface SellTileProps {
  readonly product: SellProduct;
  readonly onTap: (product: SellProduct) => void;
  readonly onLongPress: (product: SellProduct) => void;
}

export function SellTile({ product, onTap, onLongPress }: SellTileProps) {
  const cartQty = useCartStore((s) => qtyOfProduct(s.cart, product.id));
  const view = tileView(product);
  return (
    <ProductTile
      name={product.shortName}
      priceLabel={view.priceLabel}
      pricePrefix={view.pricePrefix ?? undefined}
      colors={view.colors}
      colorLabel={view.colorLabel}
      stock={view.stock}
      cartQty={cartQty}
      noPrice={view.noPrice}
      imageSrc={product.photoPath ?? undefined}
      onAdd={() => {
        onTap(product);
      }}
      onLongPress={() => {
        onLongPress(product);
      }}
    />
  );
}
