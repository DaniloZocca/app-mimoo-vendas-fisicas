// Aviso "Sem saldo. Vender mesmo assim?" (CONTEXTO §7.4, D-26): Sim/Não, em qualquer aparelho. O Sim
// põe o item no carrinho e a venda vai com o sinal; a baixa sai com "Vendido sem saldo".
import type { SellProduct, SellVariant } from '@/application/sales/loadSellGrid';
import { BottomSheet } from '@/ui/BottomSheet.tsx';
import { Button } from '@/ui/Button.tsx';
import { stockLabel } from '@/ui/ProductTile.tsx';
import { variantLabel } from './cart';

export interface NoStockSheetProps {
  readonly product: SellProduct;
  readonly variant: SellVariant;
  readonly inCart: number;
  readonly onYes: () => void;
  readonly onNo: () => void;
}

export function NoStockSheet({ product, variant, inCart, onYes, onNo }: NoStockSheetProps) {
  const label = variantLabel(variant);
  return (
    <BottomSheet
      title="Sem saldo"
      onClose={onNo}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button size="lg" onClick={onNo}>
            Não
          </Button>
          <Button variant="secondary" size="lg" onClick={onYes}>
            Sim
          </Button>
        </div>
      }
    >
      <p className="text-xl font-bold">
        {product.shortName}
        {label === variant.sku && product.variants.length === 1 ? '' : ` · ${label}`}:{' '}
        {stockLabel(variant.stock)}
        {inCart > 0 ? `, ${String(inCart)} no carrinho` : ''}.
      </p>
      <p className="text-2xl font-semibold">Vender mesmo assim?</p>
      <p className="text-texto-suave">
        A venda fica marcada como divergência no fechamento da feira.
      </p>
    </BottomSheet>
  );
}
