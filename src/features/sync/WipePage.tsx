// Tela "Trocar de celular" (passo 2.5, D-41), carregada sob demanda em #/trocar-celular a partir de
// Mais › Sincronizar ou do "Gerenciar espaço" do Android. Mostra o que impede apagar (envio pendente,
// feira aberta, modo Banca, backup), o passo a passo da troca e, liberado, o apagar com a palavra
// APAGAR (e a confirmação do backup fora do celular quando é ele que libera; pedidos do dono).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { WipeCommand, WipeResult, WipeStatus } from '@/application/device/dataWipe';
import { isWipeWord, WIPE_WORD } from '@/domain/dataWipe';
import { BottomBar, PageHeader } from '@/features/fair/parts.tsx';
import { Button } from '@/ui/Button.tsx';
import { Switch } from '@/ui/Switch.tsx';
import { SYNC_STATUS_KEY, WIPE_STATUS_KEY } from './keys';
import { blockerText, rejectionsText, wipeErrorText, type BlockerAction } from './wipeText';

export interface WipePageProps {
  readonly loadStatus: () => Promise<WipeStatus>;
  readonly wipe: (cmd: WipeCommand) => Promise<WipeResult>;
  readonly syncNow: () => Promise<unknown>;
  /** Backup JSON com o menu de compartilhar (Drive, WhatsApp, PC). */
  readonly backupNow: () => Promise<unknown>;
  readonly deviceLetter: string;
  readonly onBack: () => void;
  readonly onOpenFair: () => void;
  readonly onOpenSettings: () => void;
}

const CARD = 'border-chunky rounded-chunky-sm px-3 py-2 font-bold text-tinta';

export default function WipePage({
  loadStatus,
  wipe,
  syncNow,
  backupNow,
  deviceLetter,
  onBack,
  onOpenFair,
  onOpenSettings,
}: WipePageProps) {
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: WIPE_STATUS_KEY, queryFn: loadStatus });
  const [busy, setBusy] = useState<BlockerAction | 'wipe' | null>(null);
  const [typed, setTyped] = useState('');
  const [outside, setOutside] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const data = status.data;

  function refresh(): void {
    void queryClient.invalidateQueries({ queryKey: WIPE_STATUS_KEY });
    void queryClient.invalidateQueries({ queryKey: SYNC_STATUS_KEY });
  }

  async function run(action: BlockerAction): Promise<void> {
    if (action === 'fair') {
      onOpenFair();
      return;
    }
    if (action === 'settings') {
      onOpenSettings();
      return;
    }
    setBusy(action);
    try {
      await (action === 'sync' ? syncNow() : backupNow());
    } catch {
      // O estado relido mostra se deu certo.
    } finally {
      setBusy(null);
      refresh();
    }
  }

  async function confirm(): Promise<void> {
    setBusy('wipe');
    setError(null);
    try {
      const result = await wipe({ typed, backupOutside: outside });
      // No Android o app fecha ao apagar; só volta aqui se não apagou.
      if (!result.ok) setError(wipeErrorText(result.error));
    } catch {
      setError('O Android não apagou os dados. Tente pelo "Gerenciar espaço" de novo.');
    } finally {
      setBusy(null);
      refresh();
    }
  }

  const free = data?.blockers.length === 0;
  const canWipe = free && data.available;
  const ready = canWipe && isWipeWord(typed) && (!data.needsOutsideBackup || outside);

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader title="Trocar de celular" subtitle="ou apagar os dados deste" onBack={onBack} />
      <main className="flex flex-1 flex-col gap-5 px-4 pt-3 pb-[calc(6.5rem+var(--safe-bottom))]">
        {data === undefined ? (
          <p role="status" className="py-10 text-center text-lg font-semibold">
            Conferindo…
          </p>
        ) : (
          <>
            <section className="flex flex-col gap-2" aria-label="O que falta">
              <h2 className="text-2xl font-semibold">
                {free ? 'Nada se perde ao apagar' : 'Antes de apagar'}
              </h2>
              {free ? (
                <p className={`${CARD} bg-ok`}>
                  {data.canSync
                    ? 'Tudo deste celular já está no site.'
                    : 'O backup tem tudo deste celular.'}
                </p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {data.blockers.map((blocker) => {
                    const item = blockerText(blocker, data.pendingOps);
                    return (
                      <li key={blocker} className="flex flex-col gap-2">
                        <p className={`${CARD} bg-alerta`}>{item.text}</p>
                        <Button
                          fullWidth
                          disabled={busy !== null}
                          onClick={() => {
                            void run(item.action);
                          }}
                        >
                          {busy === item.action ? 'Aguarde…' : item.label}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {data.finalRejections > 0 && (
                <p className={`${CARD} bg-alerta`}>{rejectionsText(data.finalRejections)}</p>
              )}
            </section>

            <section className="flex flex-col gap-2">
              <h2 className="text-2xl font-semibold">Passo a passo da troca</h2>
              <ol className="border-chunky rounded-chunky shadow-chunky-sm flex list-decimal flex-col gap-1 bg-papel py-3 pr-4 pl-9 text-tinta">
                <li>Sincronize este celular até não sobrar nada.</li>
                <li>
                  No painel do site, em Aparelhos, bloqueie este celular (letra {deviceLetter}).
                </li>
                <li>
                  No celular novo, instale o app e conecte com um convite novo. Ele continua a
                  numeração das vendas.
                </li>
                <li>Apague os dados aqui.</li>
              </ol>
              <p className="text-texto-suave text-sm font-bold">
                Desinstalar o app apaga tudo sem esta conferência. Use sempre esta tela.
              </p>
            </section>

            {free && !canWipe && (
              <p className={`${CARD} bg-papel`}>Apagar os dados só funciona no app do celular.</p>
            )}

            {canWipe && (
              <section className="flex flex-col gap-3" aria-label="Apagar">
                <h2 className="text-2xl font-semibold">Apagar os dados</h2>
                {data.needsOutsideBackup && (
                  <Switch
                    label="O backup já está fora deste celular"
                    hint="No Drive, no WhatsApp ou no PC"
                    checked={outside}
                    onChange={setOutside}
                  />
                )}
                <label className="flex flex-col gap-1">
                  <span className="font-bold">Digite {WIPE_WORD} para confirmar</span>
                  <input
                    value={typed}
                    autoCapitalize="characters"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(event) => {
                      setTyped(event.target.value);
                    }}
                    className="foco-chunky border-chunky rounded-chunky-sm min-h-toque w-full bg-papel px-3 text-lg text-tinta"
                  />
                </label>
                {error !== null && (
                  <p role="alert" className={`${CARD} bg-erro`}>
                    {error}
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </main>
      {canWipe && (
        <BottomBar>
          <Button
            variant="danger"
            size="lg"
            fullWidth
            disabled={!ready || busy !== null}
            onClick={() => {
              void confirm();
            }}
          >
            {busy === 'wipe' ? 'Apagando…' : 'Apagar tudo deste celular'}
          </Button>
        </BottomBar>
      )}
    </div>
  );
}
