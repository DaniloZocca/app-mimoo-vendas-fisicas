// Indicador do sync no cabeçalho de Vender (RF19, passo 2.3): pendentes, recusas e backup velho na
// feira. Só aparece com o aparelho conectado ao site; um toque abre #/sync. Leve: lê só contagens
// (sem Zod), e a cor muda sem animação.
import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import type { SyncRunnerState } from '@/application/sync/syncRunner';
import type { SyncStatus } from '@/application/sync/syncStatus';
import { SYNC_STATUS_KEY } from './keys';
import { syncChipState, type ChipTone } from './chipState';

export interface SyncRunnerView {
  readonly getState: () => SyncRunnerState;
  readonly subscribe: (listener: () => void) => () => void;
}

export interface SyncChipProps {
  readonly loadStatus: () => Promise<SyncStatus>;
  readonly runner: SyncRunnerView;
  readonly fairOpen: boolean;
  readonly nowIso: () => string;
  readonly onOpen: () => void;
}

const TONE_CLASS: Record<ChipTone, string> = {
  ok: 'bg-papel',
  pending: 'bg-alerta',
  alert: 'bg-erro',
};

export function SyncChip({ loadStatus, runner, fairOpen, nowIso, onOpen }: SyncChipProps) {
  const status = useQuery({ queryKey: SYNC_STATUS_KEY, queryFn: loadStatus });
  const state = useSyncExternalStore(runner.subscribe, runner.getState);
  if (status.data === undefined) return null;
  const chip = syncChipState(status.data, { fairOpen, nowIso: nowIso(), running: state.running });
  if (chip === null) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={chip.label}
      className={[
        'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky',
        'min-h-toque min-w-toque shrink-0 px-2 font-display text-lg font-semibold whitespace-nowrap',
        'text-tinta tabular-nums',
        TONE_CLASS[chip.tone],
      ].join(' ')}
    >
      {chip.text}
    </button>
  );
}
