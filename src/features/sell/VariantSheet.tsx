// Folha de variação (CONTEXTO §9). Toque simples no card: um botão grande por variação (chip de cor,
// tamanho, saldo e preço); toque = +1 e fecha. Toque longo: − e + por variação, para a quantidade.
import type { SellProduct, SellVariant } from '@/application/sales/loadSellGrid';
import { formatBRL } from '@/domain/money';
import { BottomSheet } from '@/ui/BottomSheet.tsx';
import { Button } from '@/ui/Button.tsx';
import { ColorChip } from '@/ui/ColorChip.tsx';
import { stockLabel, stockLevel } from '@/ui/ProductTile.tsx';
import { qtyOf, variantLabel } from './cart';
import { useCartStore } from './cartStore';

export interface VariantSheetProps {
  readonly product: SellProduct;
  /** `pick`: toque = +1 e fecha. `qty`: − e + sem fechar (toque longo). */
  readonly mode: 'pick' | 'qty';
  readonly onPick: (variant: SellVariant) => void;
  readonly onIncrement: (variant: SellVariant) => void;
  readonly onClose: () => void;
}

const BADGE_CLASS = { out: 'bg-erro', low: 'bg-alerta', ok: 'bg-papel' } as const;

function StockBadge({ stock }: { readonly stock: number }) {
  return (
    <span
      className={`border-chunky-fino rounded-full px-2 py-0.5 font-display text-sm whitespace-nowrap font-semibold text-tinta tabular-nums ${BADGE_CLASS[stockLevel(stock)]}`}
    >
      {stockLabel(stock)}
    </span>
  );
}

function VariantInfo({ variant }: { readonly variant: SellVariant }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left">
      <ColorChip colors={variant.swatch} label={variantLabel(variant)} />
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <StockBadge stock={variant.stock} />
        <span className="font-display text-lg font-semibold whitespace-nowrap tabular-nums">
          {variant.priceCents === null ? 'sem preço' : formatBRL(variant.priceCents)}
        </span>
      </span>
    </span>
  );
}

function QtyRow({
  variant,
  onIncrement,
}: {
  readonly variant: SellVariant;
  readonly onIncrement: (variant: SellVariant) => void;
}) {
  const qty = useCartStore((s) => qtyOf(s.cart, variant.id));
  const setQty = useCartStore((s) => s.setQty);
  return (
    <div className="border-chunky rounded-chunky flex items-center gap-2 bg-papel p-2 text-tinta">
      <VariantInfo variant={variant} />
      <Button
        aria-label={`Tirar 1 ${variantLabel(variant)}`}
        disabled={qty === 0}
        onClick={() => {
          setQty(variant.id, qty - 1);
        }}
      >
        <span aria-hidden="true" className="text-3xl leading-none">
          −
        </span>
      </Button>
      <span className="w-8 text-center font-display text-2xl font-semibold tabular-nums">
        {qty}
      </span>
      <Button
        variant="primary"
        aria-label={`Pôr 1 ${variantLabel(variant)}`}
        onClick={() => {
          onIncrement(variant);
        }}
      >
        <span aria-hidden="true" className="text-3xl leading-none">
          +
        </span>
      </Button>
    </div>
  );
}

export function VariantSheet({ product, mode, onPick, onIncrement, onClose }: VariantSheetProps) {
  const variants = product.variants.filter((v) => v.priceCents !== null);
  return (
    <BottomSheet
      title={product.shortName}
      onClose={onClose}
      footer={
        mode === 'qty' ? (
          <Button variant="primary" size="lg" fullWidth onClick={onClose}>
            Pronto
          </Button>
        ) : undefined
      }
    >
      {variants.map((variant) =>
        mode === 'qty' ? (
          <QtyRow key={variant.id} variant={variant} onIncrement={onIncrement} />
        ) : (
          <button
            key={variant.id}
            type="button"
            onClick={() => {
              onPick(variant);
            }}
            className={[
              'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky',
              'flex min-h-toque-lg items-center gap-3 p-3 text-tinta',
              variant.stock > 0 ? 'bg-papel' : 'bg-cinza',
            ].join(' ')}
          >
            <VariantInfo variant={variant} />
          </button>
        ),
      )}
    </BottomSheet>
  );
}
