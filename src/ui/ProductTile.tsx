import iconePiscando from '@/assets/brand/icone-piscando.webp';
import { ColorChip } from '@/ui/ColorChip.tsx';
import { usePress } from '@/ui/usePress';

/** Saldo a partir do qual o badge "restam N" fica amarelo (CONTEXTO §9). */
export const LOW_STOCK_THRESHOLD = 2;

export interface ProductTileProps {
  name: string;
  /** Preço já formatado pela camada de features (ex.: "R$ 35,00"). O ui/ não conhece Cents. */
  priceLabel: string;
  /** Texto pequeno antes do preço, na mesma linha (ex.: "desde" quando as variações têm preços diferentes). */
  pricePrefix?: string;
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
  pricePrefix,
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
      aria-label={`${name}, ${colorLabel}, ${pricePrefix ? `${pricePrefix} ` : ''}${priceLabel}, ${stockText}${cartText}`}
      className={[
        'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky',
        'relative flex w-full flex-col overflow-hidden text-left text-tinta',
        soldOut ? 'bg-cinza shadow-none' : 'bg-papel',
      ].join(' ')}
    >
      <span
        className={[
          'flex h-16 w-full items-center gap-1 border-b-[length:var(--espessura-borda)] border-borda pr-1.5',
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
            'pointer-events-none size-16 shrink-0 object-contain',
            imageSrc ? '' : 'p-1.5',
            soldOut ? 'grayscale' : '',
          ].join(' ')}
        />
        {/* Selo + contador cabem na faixa de 64 px com folga em cima e embaixo (pendência do 1.5). */}
        <span className="flex min-w-0 flex-1 flex-col items-end gap-1">
          <span
            className={[
              'border-chunky-fino rounded-full px-2 whitespace-nowrap',
              'font-display text-sm leading-tight font-semibold tabular-nums',
              BADGE_CLASS[level],
            ].join(' ')}
          >
            {stockText}
          </span>
          {cartQty > 0 && (
            <span
              aria-hidden="true"
              className={[
                'border-chunky-fino grid h-6 min-w-6 place-items-center rounded-full px-1.5',
                'bg-roxo font-display text-base leading-none font-bold text-papel tabular-nums',
              ].join(' ')}
            >
              {cartQty}
            </span>
          )}
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-0.5 px-2 pt-1.5 pb-2">
        <span className="line-clamp-2 text-sm leading-tight font-extrabold">{name}</span>
        <ColorChip colors={colors} label={colorLabel} />
        <span className="mt-auto flex items-baseline gap-1 whitespace-nowrap">
          {pricePrefix && <span className="text-sm font-bold">{pricePrefix}</span>}
          <span className="font-display text-xl leading-tight font-semibold tabular-nums">
            {priceLabel}
          </span>
        </span>
      </span>
    </button>
  );
}
