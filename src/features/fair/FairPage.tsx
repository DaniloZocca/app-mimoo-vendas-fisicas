// Tela Feira (passo 1.8, CONTEXTO §9 e §7.5; D-30), carregada sob demanda em #/feira. Sem feira
// aberta: "Abrir feira" (dados → Levar estoque) e as feiras anteriores. Com feira aberta: o painel do
// dia, "Levar mais" e "Fechar feira" (aviso se antes do último dia → contagem já preenchida com a
// sobra esperada → resumo → Fechar). Feira fechada: o resumo, em #/feira/<id>.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type {
  CloseFairCommand,
  CloseFairResult,
  ConfirmPixResult,
} from '@/application/fair/closeFair';
import type { FairInfo, FairReport, TakeProduct } from '@/application/fair/fairReport';
import type {
  OpenFairCommand,
  OpenFairResult,
  TakeLine,
  TakeStockResult,
} from '@/application/fair/openFair';
import type { BackupResult } from '@/application/export/exportData';
import { isEarlyClose, type CheckedFair } from '@/domain/fair';
import { ExportActions, type ExportActionsProps } from '@/features/export/ExportActions.tsx';
import { autoBackupToast } from '@/features/export/exportText';
import { BottomSheet } from '@/ui/BottomSheet.tsx';
import { Button } from '@/ui/Button.tsx';
import { TabBar, type Tab } from '@/ui/TabBar.tsx';
import { Toast } from '@/ui/Toast.tsx';
import { CountView } from './CountView.tsx';
import { FairPanel } from './FairPanel.tsx';
import { FairSummary } from './FairSummary.tsx';
import {
  fairOpenedText,
  earlyCloseQuestion,
  fairDates,
  fairErrorMessage,
  piecesText,
} from './fairText';
import { FAIR_KEY } from './keys';
import { OpenFairForm } from './OpenFairForm.tsx';
import { BottomBar, PageHeader } from './parts.tsx';
import { TakeStockView } from './TakeStockView.tsx';

export interface FairPageProps {
  /** Feira fechada para mostrar o resumo (#/feira/<id>); `null` = feira aberta ou abrir. */
  readonly reportId: string | null;
  /** `aaaa-mm-dd` de hoje no fuso do aparelho. */
  readonly today: () => string;
  readonly loadOpenFair: () => Promise<FairInfo | null>;
  readonly listFairs: () => Promise<FairInfo[]>;
  readonly loadFairReport: (eventId: string) => Promise<FairReport | null>;
  readonly loadTakeStock: (eventId: string | null) => Promise<TakeProduct[]>;
  readonly openFair: (cmd: OpenFairCommand) => Promise<OpenFairResult>;
  readonly takeStock: (eventId: string, take: readonly TakeLine[]) => Promise<TakeStockResult>;
  readonly confirmPix: (paymentId: string) => Promise<ConfirmPixResult>;
  readonly closeFair: (cmd: CloseFairCommand) => Promise<CloseFairResult>;
  readonly onOpenReport: (eventId: string) => void;
  readonly onOpenSales: () => void;
  readonly onBack: () => void;
  /** Barra de abas (1.9) no painel e na tela sem feira. */
  readonly onNavigate: (tab: Tab) => void;
  /** Modo Banca (1.10, D-32): o resumo fica sem lucro nem CMV. */
  readonly banca: boolean;
  /** Backup automático ao fechar a feira (1.11, pedido do dono): só grava, vale também na Banca. */
  readonly backupAfterClose: () => Promise<BackupResult>;
  /** Exportar CSV e backup no resumo da feira fechada (1.11; some na Banca). */
  readonly exportActions: Omit<ExportActionsProps, 'scope' | 'csvLabel'>;
}

type View =
  | { readonly kind: 'main' }
  | { readonly kind: 'open_form'; readonly fair: CheckedFair | null }
  | { readonly kind: 'open_take'; readonly fair: CheckedFair }
  | { readonly kind: 'take_more' }
  | { readonly kind: 'early_close' }
  | { readonly kind: 'count'; readonly counted: ReadonlyMap<string, number> }
  | { readonly kind: 'review'; readonly counted: ReadonlyMap<string, number> };

const TOAST_MS = 5000;

export default function FairPage(props: FairPageProps) {
  const { reportId } = props;
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>({ kind: 'main' });
  const tabBar = <TabBar active="feira" onSelect={props.onNavigate} />;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  const openFairQuery = useQuery({
    queryKey: [...FAIR_KEY, 'open'],
    queryFn: props.loadOpenFair,
    enabled: reportId === null,
  });
  const fairId = reportId ?? openFairQuery.data?.id ?? null;
  const report = useQuery({
    queryKey: [...FAIR_KEY, 'report', fairId],
    queryFn: () => props.loadFairReport(fairId ?? ''),
    enabled: fairId !== null,
  });
  const fairs = useQuery({
    queryKey: [...FAIR_KEY, 'list'],
    queryFn: props.listFairs,
    enabled: reportId === null && openFairQuery.data === null,
  });
  const takeList = useQuery({
    queryKey: [...FAIR_KEY, 'take', view.kind === 'take_more' ? fairId : null],
    queryFn: () => props.loadTakeStock(view.kind === 'take_more' ? fairId : null),
    enabled: view.kind === 'open_take' || view.kind === 'take_more',
  });

  useEffect(() => {
    if (toast === null) return;
    const id = window.setTimeout(() => {
      setToast(null);
    }, TOAST_MS);
    return () => {
      window.clearTimeout(id);
    };
  }, [toast]);

  function go(next: View): void {
    setError(null);
    setView(next);
    window.scrollTo(0, 0);
  }

  function showToast(text: string): void {
    setToast((prev) => ({ id: (prev?.id ?? 0) + 1, text }));
  }

  async function refresh(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: FAIR_KEY });
  }

  /** Roda uma gravação com trava (toque duplo não grava duas vezes). */
  async function run<R extends { ok: boolean }>(
    action: () => Promise<R>,
    onDone: (result: Extract<R, { ok: true }>) => void,
    onFail: (result: Exclude<R, { ok: true }>) => void,
  ): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      await refresh();
      if (result.ok) onDone(result as Extract<R, { ok: true }>);
      else onFail(result as Exclude<R, { ok: true }>);
    } catch {
      setError('Não deu para gravar. Tente de novo.');
    } finally {
      setBusy(false);
    }
  }

  // ----- Abrir

  if (view.kind === 'open_form') {
    return (
      <OpenFairForm
        today={props.today()}
        initial={view.fair}
        onBack={() => {
          go({ kind: 'main' });
        }}
        onNext={(fair) => {
          go({ kind: 'open_take', fair });
        }}
      />
    );
  }

  if (view.kind === 'open_take' || view.kind === 'take_more') {
    const opening = view.kind === 'open_take';
    const name = opening ? view.fair.name : (report.data?.fair.name ?? '');
    return (
      <TakeStockView
        key={view.kind}
        title={opening ? 'Levar estoque' : 'Levar mais'}
        subtitle={opening ? `2 de 2 · ${name}` : `do Ateliê para ${name}`}
        products={takeList.data ?? []}
        showAtFair={!opening}
        allowEmpty={opening}
        confirmLabel={(qty) =>
          opening
            ? qty === 0
              ? 'Abrir feira sem estoque'
              : `Abrir feira · ${piecesText(qty)}`
            : `Levar ${piecesText(qty)}`
        }
        busy={busy || takeList.isPending}
        error={error}
        onBack={() => {
          go(opening ? { kind: 'open_form', fair: view.fair } : { kind: 'main' });
        }}
        onConfirm={(lines) => {
          if (view.kind === 'open_take') {
            const fair = view.fair;
            void run(
              () =>
                props.openFair({
                  name: fair.name,
                  venue: fair.venue ?? '',
                  city: fair.city ?? '',
                  startsOn: fair.startsOn,
                  endsOn: fair.endsOn,
                  boothCostCents: fair.boothCostCents,
                  travelCostCents: fair.travelCostCents,
                  cashFundCents: fair.cashFundCents,
                  take: lines,
                }),
              (result) => {
                go({ kind: 'main' });
                showToast(`${fairOpenedText(fair.name)} · ${piecesText(result.takenQty)} levadas`);
              },
              (result) => {
                setError(fairErrorMessage(result));
                void takeList.refetch();
              },
            );
          } else if (fairId !== null) {
            void run(
              () => props.takeStock(fairId, lines),
              (result) => {
                go({ kind: 'main' });
                showToast(`${piecesText(result.takenQty)} levadas para a feira`);
              },
              (result) => {
                setError(fairErrorMessage(result));
                void takeList.refetch();
              },
            );
          }
        }}
      />
    );
  }

  // ----- Fechar

  const data = report.data ?? null;

  if (data !== null && data.fair.status === 'open' && view.kind === 'count') {
    return (
      <CountView
        report={data}
        counted={view.counted}
        onBack={() => {
          go({ kind: 'main' });
        }}
        onNext={(counted) => {
          go({ kind: 'review', counted });
        }}
      />
    );
  }

  if (data !== null && data.fair.status === 'open' && view.kind === 'review') {
    const counted = view.counted;
    return (
      <div className="flex min-h-dvh flex-col">
        <PageHeader
          title="Fechar feira"
          subtitle={`${data.fair.name} · confira o resumo`}
          onBack={() => {
            go({ kind: 'count', counted });
          }}
        />
        <main className="flex flex-1 flex-col gap-3 px-4 pt-3 pb-[calc(9rem+var(--safe-bottom))]">
          <FairSummary report={data} counted={counted} hideProfit={props.banca} />
        </main>
        <BottomBar>
          {error !== null && (
            <p
              role="alert"
              className="border-chunky rounded-chunky bg-erro px-3 py-2 font-bold text-tinta"
            >
              {error}
            </p>
          )}
          <p className="text-center font-bold">
            {piecesText([...counted.values()].reduce((a, b) => a + b, 0))} voltam ao Ateliê
          </p>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={busy}
            onClick={() => {
              const changed = [...counted].map(([variantId, qty]) => ({ variantId, qty }));
              void run(
                () => props.closeFair({ eventId: data.fair.id, counted: changed }),
                (result) => {
                  go({ kind: 'main' });
                  const closed = `Feira fechada · ${piecesText(result.returnedQty)} voltaram ao Ateliê`;
                  showToast(closed);
                  props.onOpenReport(data.fair.id);
                  props.backupAfterClose().then(
                    (backup) => {
                      showToast(`${closed} · ${autoBackupToast(true, backup.outcome)}`);
                    },
                    () => {
                      showToast(`${closed} · ${autoBackupToast(false, null)}`);
                    },
                  );
                },
                (result) => {
                  setError(fairErrorMessage(result));
                },
              );
            }}
          >
            {busy ? 'Fechando…' : 'Fechar feira'}
          </Button>
        </BottomBar>
      </div>
    );
  }

  // ----- Principal: painel, resumo da feira fechada ou abrir

  const loading =
    (reportId === null && openFairQuery.isPending) || (fairId !== null && report.isPending);
  const failed = openFairQuery.isError || report.isError;

  let body;
  if (loading) {
    body = (
      <Centered>
        <p role="status" className="text-lg font-semibold">
          Carregando a feira…
        </p>
      </Centered>
    );
  } else if (failed) {
    body = (
      <Centered>
        <p className="text-lg font-semibold">Não deu para ler a feira.</p>
        <Button variant="primary" onClick={() => void refresh()}>
          Tentar de novo
        </Button>
      </Centered>
    );
  } else if (data !== null && data.fair.status === 'open' && reportId === null) {
    body = (
      <FairPanel
        report={data}
        confirming={confirming}
        tabBar={tabBar}
        onOpenSales={props.onOpenSales}
        onTakeMore={() => {
          go({ kind: 'take_more' });
        }}
        onClose={() => {
          go(
            isEarlyClose(data.fair.endsOn, data.today)
              ? { kind: 'early_close' }
              : { kind: 'count', counted: new Map() },
          );
        }}
        onConfirmPix={(paymentId) => {
          if (confirming !== null) return;
          setConfirming(paymentId);
          props
            .confirmPix(paymentId)
            .then(async (result) => {
              await refresh();
              showToast(result.ok ? 'Pix conferido' : 'Este Pix já não está a conferir');
            })
            .catch(() => {
              showToast('Não deu para gravar. Tente de novo.');
            })
            .finally(() => {
              setConfirming(null);
            });
        }}
      />
    );
  } else if (data !== null) {
    body = (
      <div className="flex min-h-dvh flex-col">
        <PageHeader
          title={data.fair.name}
          subtitle={`${fairDates(data.fair.startsOn, data.fair.endsOn)} · ${
            data.fair.status === 'closed' ? 'fechada' : 'aberta'
          }`}
          onBack={props.onBack}
        />
        <main className="flex flex-1 flex-col gap-3 px-4 pt-3 pb-[calc(1.5rem+var(--safe-bottom))]">
          <FairSummary report={data} hideProfit={props.banca} />
          {!props.banca && data.fair.status === 'closed' && (
            <section className="flex flex-col gap-2">
              <h2 className="font-display text-lg font-semibold">Exportar e backup</h2>
              <ExportActions
                {...props.exportActions}
                scope={data.fair.id}
                csvLabel="Exportar CSV da feira"
              />
            </section>
          )}
        </main>
      </div>
    );
  } else if (reportId !== null) {
    body = (
      <Centered>
        <p className="text-lg font-semibold">Feira não encontrada.</p>
        <Button onClick={props.onBack}>Voltar</Button>
      </Centered>
    );
  } else {
    const previous = fairs.data ?? [];
    body = (
      <div className="flex min-h-dvh flex-col">
        <PageHeader title="Feira" subtitle="Nenhuma feira aberta" />
        <main className="flex flex-1 flex-col gap-3 px-4 pt-3 pb-[calc(6.5rem+var(--safe-bottom))]">
          <p className="text-lg font-semibold">
            Sem feira aberta, as vendas saem do Ateliê. Abra a feira para levar o estoque e ver o
            painel do dia.
          </p>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => {
              go({ kind: 'open_form', fair: null });
            }}
          >
            Abrir feira
          </Button>
          {previous.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="font-display text-lg font-semibold">Feiras anteriores</h2>
              <ul className="flex flex-col gap-2">
                {previous.map((fair) => (
                  <li key={fair.id}>
                    <button
                      type="button"
                      onClick={() => {
                        props.onOpenReport(fair.id);
                      }}
                      className={[
                        'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky',
                        'flex min-h-toque w-full flex-col justify-center bg-papel px-4 py-2 text-left text-tinta',
                      ].join(' ')}
                    >
                      <span className="font-display text-lg font-semibold">{fair.name} ›</span>
                      <span className="text-sm font-bold">
                        {fairDates(fair.startsOn, fair.endsOn)}
                        {fair.city === null ? '' : ` · ${fair.city}`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </main>
        {tabBar}
      </div>
    );
  }

  return (
    <>
      {body}
      {view.kind === 'early_close' && data !== null && (
        <BottomSheet
          title="Fechar a feira?"
          onClose={() => {
            go({ kind: 'main' });
          }}
          footer={
            <div className="grid grid-cols-2 gap-3">
              <Button
                size="lg"
                onClick={() => {
                  go({ kind: 'main' });
                }}
              >
                Não
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => {
                  go({ kind: 'count', counted: new Map() });
                }}
              >
                Sim
              </Button>
            </div>
          }
        >
          <p className="text-2xl font-semibold">{earlyCloseQuestion(data.fair.endsOn)}</p>
        </BottomSheet>
      )}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+var(--safe-bottom))] z-30 flex justify-center px-4">
          <Toast key={toast.id}>{toast.text}</Toast>
        </div>
      )}
    </>
  );
}

function Centered({ children }: { readonly children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      {children}
    </div>
  );
}
