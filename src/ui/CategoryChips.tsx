// Chips de categoria da tela Vender (CONTEXTO §9): "Todos" + as do catálogo, rolagem na horizontal.
// `leading` fica fixo à esquerda, fora da rolagem (o chip do local, passo 1.8).
import type { ReactNode } from 'react';

export interface CategoryChipsProps {
  readonly categories: readonly string[];
  /** `null` = Todos. */
  readonly selected: string | null;
  readonly onSelect: (category: string | null) => void;
  readonly leading?: ReactNode;
}

export function CategoryChips({ categories, selected, onSelect, leading }: CategoryChipsProps) {
  const options: (string | null)[] = [null, ...categories];
  const chips = (
    <div
      role="group"
      aria-label="Categorias"
      className={
        leading === undefined
          ? '-mx-4 flex gap-2 overflow-x-auto px-4 pt-1 pb-2'
          : '-mr-4 flex min-w-0 flex-1 gap-2 overflow-x-auto pt-1 pr-4 pb-2'
      }
    >
      {options.map((category) => {
        const active = category === selected;
        return (
          <button
            key={category ?? ''}
            type="button"
            aria-pressed={active}
            onClick={() => {
              onSelect(category);
            }}
            className={[
              'toque pressiona foco-chunky border-chunky shadow-chunky-sm min-h-toque shrink-0 rounded-full px-4',
              'font-display text-lg font-semibold whitespace-nowrap',
              active ? 'bg-roxo text-papel' : 'bg-papel text-tinta',
            ].join(' ')}
          >
            {category ?? 'Todos'}
          </button>
        );
      })}
    </div>
  );
  if (leading === undefined) return chips;
  return (
    <div className="flex items-start gap-2">
      <div className="flex max-w-[55%] shrink-0 pt-1 pb-2">{leading}</div>
      {chips}
    </div>
  );
}
