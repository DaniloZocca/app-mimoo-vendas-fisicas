import iconePiscando from '@/assets/brand/icone-piscando.webp';
import { ColorChip } from '@/ui/ColorChip.tsx';
import { usePress } from '@/ui/usePress';

/** Saldo a partir do qual o badge "restam N" fica amarelo (CONTEXTO §9). */
export const LOW_STOCK_THRESHOLD = 2;

export interface ProductTileProps {
  name: string;
  /** Preço já formatado pela camada de features (ex.: "R$ 35,00"). O ui/ não conhece Cents. */
  priceLabel: string;
  colors: readonly string[];
  colorLabel: string;
  /** Saldo disponível no local da venda. 0 = esgotado. */
  stock: number;
  /** Unidades deste produto já no carrinho. */
  cartQty?: number;
  /** Foto WebP 400×400. Sem foto, aparece a vaquinha. */
  imageSrc?: string;
  /**
   * Toque completo (click), nunca no pointerdown: rolar a grade com o dedo no card não soma. Esgotado
   * continua tocável (cinza): quem chama mostra o aviso "Vender mesmo assim?" (D-26).
   */
  onAdd?: () => void;
  /** Toque longo (~450 ms): escolher variação e quantidade. */
  onLongPress?: () => void;
  /** Sem preço vigente: card cinza e desabilitado (o dono define o preço no 1.10). */
  noPrice?: boolean;
}

export type StockLevel = 'out' | 'low' | 'ok';

export function stockLevel(stock: number): StockLevel {
  if (stock <= 0) return 'out';
  if (stock <= LOW_STOCK_THRESHOLD) return 'low';
  return 'ok';
}

export function stockLabel(stock: number): string {
  if (stock <= 0) return 'esgotado';
  return stock === 1 ? 'resta 1' : `restam ${String(stock)}`;
}

const BADGE_CLASS: Record<StockLevel, string> = {
  out: 'bg-erro',
  low: 'bg-alerta',
  ok: 'bg-papel',
};

export function ProductTile({
  name,
  priceLabel,
  colors,
  colorLabel,
  stock,
  cartQty = 0,
  imageSrc,
  onAdd,
  onLongPress,
  noPrice = false,
}: ProductTileProps) {
  const level = stockLevel(stock);
  const soldOut = level === 'out' || noPrice;
  const stockText = stockLabel(stock);
  const cartText = cartQty > 0 ? `, ${String(cartQty)} no carrinho` : '';
  const press = usePress(() => onAdd?.(), onLongPress);

  return (
    <button
      type="button"
      disabled={noPrice}
      {...press}
      aria-label={`${name}, ${colorLabel}, ${priceLabel}, ${stockText}${cartText}`}
      className={[
        'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky',
        'relative flex w-full flex-col overflow-hidden text-left text-tinta',
        soldOut ? 'bg-cinza shadow-none' : 'bg-papel',
      ].join(' ')}
    >
      <span
        className={[
          'relative block aspect-square w-full border-b-[length:var(--espessura-borda)] border-borda',
          soldOut ? 'bg-cinza' : 'bg-rosa-claro',
        ].join(' ')}
      >
        <img
          src={imageSrc ?? iconePiscando}
          alt=""
          width={400}
          height={400}
          loading="lazy"
          decoding="async"
          draggable={false}
          className={[
            'pointer-events-none size-full object-contain',
            imageSrc ? '' : 'p-5',
            soldOut ? 'grayscale' : '',
          ].join(' ')}
        />
        <span
          className={[
            'border-chunky-fino absolute top-2 left-2 rounded-full px-2 py-0.5',
            'font-display text-sm font-semibold tabular-nums',
            BADGE_CLASS[level],
          ].join(' ')}
        >
          {stockText}
        </span>
        {cartQty > 0 && (
          <span
            aria-hidden="true"
            className={[
              'border-chunky-fino absolute top-2 right-2 grid size-9 place-items-center rounded-full',
              'bg-roxo font-display text-lg font-bold text-papel tabular-nums',
            ].join(' ')}
          >
            {cartQty}
          </span>
        )}
      </span>
      <span className="flex flex-1 flex-col gap-1 p-3">
        <span className="line-clamp-2 text-base leading-tight font-extrabold">{name}</span>
        <ColorChip colors={colors} label={colorLabel} />
        <span className="mt-auto font-display text-xl font-semibold tabular-nums">
          {priceLabel}
        </span>
      </span>
    </button>
  );
}
