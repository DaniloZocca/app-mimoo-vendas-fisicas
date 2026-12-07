// Tela "Exportar e backup" (passo 1.11, CONTEXTO §7.7 e §9; D-33), carregada sob demanda em
// #/exportar a partir de Mais. Escolhe as vendas (todas ou de uma feira) e exporta o CSV no formato
// da aba "📈 Vendas" + o CSV por item; o backup copia o banco inteiro. Os dois abrem o menu de
// compartilhar do Android. Só fora do modo Banca (o endereço cai em Ajustes na Banca).
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { FairInfo } from '@/application/fair/fairReport';
import { PageHeader } from '@/features/fair/parts.tsx';
import { fairDates } from '@/features/fair/fairText';
import { TabBar, type Tab } from '@/ui/TabBar.tsx';
import { ExportActions, type ExportActionsProps } from './ExportActions.tsx';

export interface ExportPageProps extends Omit<ExportActionsProps, 'scope' | 'csvLabel'> {
  readonly listFairs: () => Promise<FairInfo[]>;
  readonly onBack: () => void;
  readonly onNavigate: (tab: Tab) => void;
}

const STATUS_TEXT = { planned: 'planejada', open: 'aberta', closed: 'fechada' } as const;

function ScopeOption({
  active,
  title,
  detail,
  onSelect,
}: {
  readonly active: boolean;
  readonly title: string;
  readonly detail: string;
  readonly onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={[
        'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky-sm',
        'flex min-h-toque w-full flex-col justify-center px-4 py-2 text-left',
        active ? 'bg-roxo text-papel' : 'bg-papel text-tinta',
      ].join(' ')}
    >
      <span className="font-display text-lg font-semibold">{title}</span>
      <span className="text-sm font-bold">{detail}</span>
    </button>
  );
}

export default function ExportPage({ listFairs, onBack, onNavigate, ...actions }: ExportPageProps) {
  const fairs = useQuery({ queryKey: ['export', 'fairs'], queryFn: listFairs });
  const [scope, setScope] = useState<string | null>(null);
  const chosen = fairs.data?.find((f) => f.id === scope) ?? null;

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader
        title="Exportar e backup"
        subtitle="CSV para a planilha e cópia do banco"
        onBack={onBack}
      />
      <main className="flex flex-1 flex-col gap-5 px-4 pt-3 pb-[calc(6.5rem+var(--safe-bottom))]">
        <section className="flex flex-col gap-2">
          <h2 className="text-2xl font-semibold">Quais vendas</h2>
          <p className="text-texto-suave">
            Sai no formato da aba Vendas da planilha, mais um arquivo com uma linha por peça. Vendas
            estornadas ficam de fora.
          </p>
          <ul className="flex flex-col gap-2">
            <li>
              <ScopeOption
                active={chosen === null}
                title="Todas as vendas"
                detail="Ateliê e todas as feiras"
                onSelect={() => {
                  setScope(null);
                }}
              />
            </li>
            {(fairs.data ?? []).map((fair) => (
              <li key={fair.id}>
                <ScopeOption
                  active={chosen?.id === fair.id}
                  title={fair.name}
                  detail={`${fairDates(fair.startsOn, fair.endsOn)} · ${STATUS_TEXT[fair.status]}`}
                  onSelect={() => {
                    setScope(fair.id);
                  }}
                />
              </li>
            ))}
          </ul>
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-2xl font-semibold">Arquivos</h2>
          <ExportActions
            {...actions}
            scope={chosen?.id ?? null}
            csvLabel={chosen === null ? 'Exportar CSV de tudo' : 'Exportar CSV da feira'}
          />
        </section>
      </main>
      <TabBar active="mais" onSelect={onNavigate} />
    </div>
  );
}
