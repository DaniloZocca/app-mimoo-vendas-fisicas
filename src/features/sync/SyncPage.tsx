// Tela "Sincronizar com o site" (passo 2.3, D-39), carregada sob demanda em #/sync a partir do chip
// de Vender ou de Mais. Conectar (só o dono, fora do modo Banca): colar o texto do QR ou o código
// gerado no site. Conectado: pendentes, último sync, último backup, recusas e "Sincronizar agora".
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, useSyncExternalStore } from 'react';
import type { PairResult } from '@/application/sync/pairDevice';
import type { SyncOutcome } from '@/application/sync/syncNow';
import type { SyncStatus } from '@/application/sync/syncStatus';
import { localParts } from '@/domain/localTime';
import { BottomBar, PageHeader } from '@/features/fair/parts.tsx';
import { Button } from '@/ui/Button.tsx';
import { TabBar, type Tab } from '@/ui/TabBar.tsx';
import { SYNC_STATUS_KEY } from './keys';
import type { SyncRunnerView } from './SyncChip.tsx';
import { authErrorText, outcomeText, pairErrorText, problemText } from './syncText';

export interface SyncPageProps {
  readonly loadStatus: () => Promise<SyncStatus>;
  readonly runner: SyncRunnerView;
  readonly syncNow: () => Promise<SyncOutcome>;
  readonly pairDevice: (text: string) => Promise<PairResult>;
  readonly nowIso: () => string;
  readonly offsetMinutesAt: (iso: string) => number;
  readonly banca: boolean;
  readonly onBack: () => void;
  readonly onNavigate: (tab: Tab) => void;
  /** Trocar de celular / apagar os dados (2.5): só o dono, fora do modo Banca. */
  readonly onOpenWipe: () => void;
}

const TONE_CLASS = {
  ok: 'bg-ok text-tinta',
  alerta: 'bg-alerta text-tinta',
  erro: 'bg-erro text-tinta',
} as const;

function whenText(
  iso: string | null,
  nowIso: string,
  offsetMinutesAt: (iso: string) => number,
): string {
  if (iso === null) return 'nunca';
  const at = localParts(iso, offsetMinutesAt(iso));
  const today = localParts(nowIso, offsetMinutesAt(nowIso));
  if (at.date === today.date) return `hoje às ${at.time}`;
  const [year, month, day] = at.date.split('-');
  return `${day ?? ''}/${month ?? ''}/${year ?? ''} às ${at.time}`;
}

function PairForm({
  pairDevice,
  onPaired,
}: {
  readonly pairDevice: (text: string) => Promise<PairResult>;
  readonly onPaired: () => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const result = await pairDevice(text);
      if (result.ok) {
        setText('');
        onPaired();
      } else {
        setError(pairErrorText(result.error));
      }
    } catch {
      setError(pairErrorText('server'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-2xl font-semibold">Conectar ao site</h2>
      <p className="text-texto-suave">
        No site, gere o convite deste aparelho. Copie o texto do QR (ou só o código) e cole aqui. O
        código vale 15 minutos e só uma vez.
      </p>
      <label className="flex flex-col gap-1">
        <span className="font-bold">Texto do QR ou código</span>
        <textarea
          value={text}
          rows={3}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => {
            setText(event.target.value);
          }}
          className="foco-chunky border-chunky rounded-chunky-sm min-h-toque w-full bg-papel px-3 py-2 text-lg text-tinta"
        />
      </label>
      {error !== null && (
        <p
          role="alert"
          className={`border-chunky rounded-chunky-sm px-3 py-2 font-bold ${TONE_CLASS.erro}`}
        >
          {error}
        </p>
      )}
      <Button
        variant="primary"
        size="lg"
        fullWidth
        disabled={busy || text.trim() === ''}
        onClick={() => {
          void connect();
        }}
      >
        {busy ? 'Conectando…' : 'Conectar'}
      </Button>
    </section>
  );
}

export default function SyncPage({
  loadStatus,
  runner,
  syncNow,
  pairDevice,
  nowIso,
  offsetMinutesAt,
  banca,
  onBack,
  onNavigate,
  onOpenWipe,
}: SyncPageProps) {
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: SYNC_STATUS_KEY, queryFn: loadStatus });
  const state = useSyncExternalStore(runner.subscribe, runner.getState);
  const [repair, setRepair] = useState(false);
  const data = status.data;
  const now = nowIso();
  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: SYNC_STATUS_KEY });
  };
  const last = state.last === null ? null : outcomeText(state.last);
  const showForm =
    !banca && data !== undefined && (!data.paired || data.authError !== null || repair);

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader
        title="Sincronizar com o site"
        subtitle="Vendas e estoque no painel"
        onBack={onBack}
      />
      <main className="flex flex-1 flex-col gap-5 px-4 pt-3 pb-[calc(6.5rem+var(--safe-bottom))]">
        {data === undefined ? (
          <p role="status" className="py-10 text-center text-lg font-semibold">
            Lendo…
          </p>
        ) : (
          <>
            {!data.paired && banca && (
              <p className="text-lg font-semibold">
                Este aparelho ainda não está conectado ao site. Peça ao dono para conectar (fora do
                modo Banca).
              </p>
            )}
            {data.authError !== null && (
              <p
                role="alert"
                className={`border-chunky rounded-chunky-sm px-3 py-2 font-bold ${TONE_CLASS.erro}`}
              >
                {authErrorText(data.authError)}
              </p>
            )}
            {data.paired && (
              <section className="flex flex-col gap-2" aria-label="Estado do sync">
                <dl className="border-chunky rounded-chunky shadow-chunky-sm grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 bg-papel px-4 py-3 text-tinta">
                  <dt className="font-bold">A enviar</dt>
                  <dd className="text-right font-display text-lg font-semibold tabular-nums">
                    {data.pending}
                  </dd>
                  <dt className="font-bold">Último sync</dt>
                  <dd className="text-right tabular-nums">
                    {whenText(data.lastOkAt, now, offsetMinutesAt)}
                  </dd>
                  <dt className="font-bold">Último backup</dt>
                  <dd className="text-right tabular-nums">
                    {whenText(data.lastBackupAt, now, offsetMinutesAt)}
                  </dd>
                </dl>
                {last !== null && !state.running && (
                  <p
                    role="status"
                    className={`border-chunky rounded-chunky-sm px-3 py-2 font-bold ${TONE_CLASS[last.tone]}`}
                  >
                    {last.text}
                  </p>
                )}
              </section>
            )}
            {data.problems.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="text-2xl font-semibold">Recusas</h2>
                <ul className="flex flex-col gap-2">
                  {data.problems.map((problem) => {
                    const text = problemText(problem);
                    return (
                      <li
                        key={problem.opId}
                        className={[
                          'border-chunky rounded-chunky-sm px-3 py-2 text-tinta',
                          problem.final ? 'bg-erro' : 'bg-alerta',
                        ].join(' ')}
                      >
                        <p className="font-display text-lg font-semibold">{text.title}</p>
                        <p className="text-sm font-bold">{text.detail}</p>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {showForm && (
              <PairForm
                pairDevice={pairDevice}
                onPaired={() => {
                  setRepair(false);
                  refresh();
                }}
              />
            )}
            {data.paired && data.authError === null && !banca && !repair && (
              <Button
                fullWidth
                onClick={() => {
                  setRepair(true);
                }}
              >
                Conectar de novo
              </Button>
            )}
            {!banca && (
              <Button fullWidth onClick={onOpenWipe}>
                Trocar de celular ›
              </Button>
            )}
          </>
        )}
      </main>
      {data?.paired === true && data.authError === null ? (
        <BottomBar>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={state.running}
            onClick={() => {
              void syncNow().finally(refresh);
            }}
          >
            {state.running ? 'Sincronizando…' : 'Sincronizar agora'}
          </Button>
        </BottomBar>
      ) : (
        <TabBar active="mais" onSelect={onNavigate} />
      )}
    </div>
  );
}
