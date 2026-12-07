// Barra fixa de baixo (CONTEXTO §9): resumo do carrinho (abre o carrinho) e "Cobrar", 64 px, com a
// safe area. Só ela e o card tocado redesenham a cada +1. Com o carrinho vazio, a barra de abas
// fica no lugar dela (decisão do dono no 1.9): o primeiro +1 troca as abas pelo Cobrar.
import type { ReactNode } from 'react';
import { formatBRL } from '@/domain/money';
import { Button } from '@/ui/Button.tsx';
import { cartCount, cartTotals } from './cart';
import { useCartStore } from './cartStore';

export interface CartBarProps {
  readonly onOpenCart: () => void;
  readonly onCharge: () => void;
  /** Mostrado no lugar da barra com o carrinho vazio (as abas). */
  readonly whenEmpty?: ReactNode;
}

export function CartBar({ onOpenCart, onCharge, whenEmpty }: CartBarProps) {
  const cart = useCartStore((s) => s.cart);
  const count = cartCount(cart);
  const totals = cartTotals(cart);
  if (count === 0 && whenEmpty !== undefined) return whenEmpty;
  return (
    <div
      className={[
        'pb-safe fixed inset-x-0 bottom-0 z-30 flex gap-3 border-t-[length:var(--espessura-borda)] border-borda bg-fundo pt-2',
        'pr-[calc(1rem+var(--safe-right))] pl-[calc(1rem+var(--safe-left))]',
      ].join(' ')}
    >
      <button
        type="button"
        onClick={onOpenCart}
        aria-label={`Carrinho: ${String(count)} ${count === 1 ? 'item' : 'itens'}`}
        className={[
          'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky',
          'flex min-h-toque-lg w-28 shrink-0 flex-col items-center justify-center bg-papel px-2 text-tinta',
        ].join(' ')}
      >
        <span className="font-display text-2xl leading-none font-bold tabular-nums">{count}</span>
        <span className="text-sm font-extrabold">{count === 1 ? 'item' : 'itens'}</span>
      </button>
      <div className="flex-1">
        <Button
          variant="primary"
          size="lg"
          fullWidth
          disabled={count === 0 || !totals.ok}
          onClick={onCharge}
        >
          {count === 0
            ? 'Cobrar'
            : totals.ok
              ? `Cobrar ${formatBRL(totals.totals.total)}`
              : 'Confira o desconto'}
        </Button>
      </div>
    </div>
  );
}
