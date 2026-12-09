// Peças comuns das telas da feira (1.8): cabeçalho com Voltar, barra fixa de baixo (64 px, safe area),
// cartão de número grande e a linha com − e + (alvos de 56 px).
import type { ReactNode } from 'react';
import { Button } from '@/ui/Button.tsx';
import { useBackHandler } from '@/ui/useBackHandler';

export function PageHeader({
  title,
  subtitle,
  onBack,
  backLabel = 'Voltar',
}: {
  readonly title: string;
  readonly subtitle?: string;
  /** Sem `onBack`: tela principal de uma aba (a barra de abas faz a navegação). */
  readonly onBack?: () => void;
  readonly backLabel?: string;
}) {
  // O Voltar do Android faz o mesmo que o botão Voltar do cabeçalho.
  useBackHandler('screen', onBack);
  return (
    <header
      className={[
        'sticky top-0 z-20 -mt-[var(--safe-top)] bg-fundo px-4 pt-[calc(0.5rem+var(--safe-top))]',
        'border-b-[length:var(--espessura-borda)] border-borda',
      ].join(' ')}
    >
      <div className="flex items-center gap-2 pb-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl leading-tight font-bold">{title}</h1>
          {subtitle !== undefined && (
            <p className="text-texto-suave truncate text-sm font-bold">{subtitle}</p>
          )}
        </div>
        {onBack !== undefined && (
          <Button size="compact" onClick={onBack}>
            {backLabel}
          </Button>
        )}
      </div>
    </header>
  );
}

export function BottomBar({ children }: { readonly children: ReactNode }) {
  return (
    <div
      className={[
        'pb-safe fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 border-t-[length:var(--espessura-borda)] border-borda bg-fundo pt-2',
        'pr-[calc(1rem+var(--safe-right))] pl-[calc(1rem+var(--safe-left))]',
      ].join(' ')}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  detail,
  tone = 'papel',
}: {
  readonly label: string;
  readonly value: string | number;
  readonly detail?: string;
  readonly tone?: 'papel' | 'alerta' | 'erro' | 'rosa';
}) {
  const bg = { papel: 'bg-papel', alerta: 'bg-alerta', erro: 'bg-erro', rosa: 'bg-rosa' }[tone];
  return (
    <div
      className={[
        'border-chunky rounded-chunky shadow-chunky-sm flex min-w-0 flex-col px-3 py-2 text-tinta',
        bg,
      ].join(' ')}
    >
      <span className="text-sm font-bold">{label}</span>
      <span className="truncate font-display text-2xl font-semibold tabular-nums">{value}</span>
      {detail !== undefined && <span className="truncate text-sm font-bold">{detail}</span>}
    </div>
  );
}

/** Cartão com título e linhas "rótulo … valor". */
export function ListCard({
  title,
  rows,
  footnote,
}: {
  readonly title: string;
  readonly rows: readonly {
    readonly label: string;
    readonly value: string;
    readonly strong?: boolean;
  }[];
  readonly footnote?: string;
}) {
  return (
    <section className="border-chunky rounded-chunky shadow-chunky-sm bg-papel px-3 py-2 text-tinta">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      <dl className="flex flex-col">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3 py-0.5">
            <dt className={row.strong === true ? 'font-extrabold' : 'font-semibold'}>
              {row.label}
            </dt>
            <dd
              className={[
                'font-display tabular-nums',
                row.strong === true ? 'text-xl font-bold' : 'text-lg font-semibold',
              ].join(' ')}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      {footnote !== undefined && <p className="pt-1 text-sm font-bold">{footnote}</p>}
    </section>
  );
}

/** Linha de quantidade com − e +: levar estoque e contagem do fechamento. */
export function QtyRow({
  title,
  detail,
  qty,
  max,
  highlight = false,
  onChange,
}: {
  readonly title: string;
  readonly detail: string;
  readonly qty: number;
  readonly max: number;
  readonly highlight?: boolean;
  readonly onChange: (qty: number) => void;
}) {
  const step =
    'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky-sm min-h-toque min-w-toque ' +
    'bg-papel font-display text-2xl font-bold text-tinta disabled:bg-cinza disabled:text-tinta-suave disabled:shadow-none';
  return (
    <li
      className={[
        'border-chunky rounded-chunky shadow-chunky-sm flex items-center gap-2 px-3 py-2 text-tinta',
        highlight ? 'bg-alerta' : 'bg-papel',
      ].join(' ')}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-bold">{title}</span>
        <span className="truncate text-sm font-semibold">{detail}</span>
      </span>
      <button
        type="button"
        aria-label={`Menos ${title}`}
        disabled={qty <= 0}
        onClick={() => {
          onChange(qty - 1);
        }}
        className={step}
      >
        −
      </button>
      <span
        className="w-10 text-center font-display text-2xl font-bold tabular-nums"
        aria-live="polite"
      >
        {qty}
      </span>
      <button
        type="button"
        aria-label={`Mais ${title}`}
        disabled={qty >= max}
        onClick={() => {
          onChange(qty + 1);
        }}
        className={step}
      >
        +
      </button>
    </li>
  );
}
