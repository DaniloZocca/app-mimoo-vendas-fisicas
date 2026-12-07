// Barra inferior fixa (CONTEXTO §9; decisão do dono no 1.9): Vender · Feira · Estoque · Mais nas
// telas principais. Em Vender, com item no carrinho, a barra Cobrar fica no lugar dela (a grade
// continua com 6 cards inteiros em 360×800). Alvos de 56 px, safe area embaixo.
export type Tab = 'vender' | 'feira' | 'estoque' | 'mais';

export const TABS: readonly { readonly tab: Tab; readonly label: string }[] = [
  { tab: 'vender', label: 'Vender' },
  { tab: 'feira', label: 'Feira' },
  { tab: 'estoque', label: 'Estoque' },
  { tab: 'mais', label: 'Mais' },
];

export interface TabBarProps {
  readonly active: Tab;
  readonly onSelect: (tab: Tab) => void;
}

export function TabBar({ active, onSelect }: TabBarProps) {
  return (
    <nav
      aria-label="Telas"
      className={[
        'pb-safe fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t-[length:var(--espessura-borda)] border-borda bg-fundo pt-1',
        'pr-[calc(0.75rem+var(--safe-right))] pl-[calc(0.75rem+var(--safe-left))]',
      ].join(' ')}
    >
      {TABS.map(({ tab, label }) => {
        const current = tab === active;
        return (
          <button
            key={tab}
            type="button"
            aria-current={current ? 'page' : undefined}
            onClick={() => {
              if (!current) onSelect(tab);
            }}
            className={[
              'toque pressiona foco-chunky rounded-chunky mb-1 min-h-toque flex-1 px-1 font-display text-lg font-semibold',
              current
                ? 'border-chunky bg-roxo text-papel'
                : 'border-[length:var(--espessura-borda)] border-transparent text-texto',
            ].join(' ')}
          >
            {label}
          </button>
        );
      })}
    </nav>
  );
}
