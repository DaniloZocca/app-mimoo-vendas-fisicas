// Quem dispara o sync (passo 2.3, D-39): um sync por vez (mutex); pedido durante um sync em
// andamento espera na fila, que tem **no máximo 1** (pedidos seguidos reaproveitam o mesmo; `full`
// vence `push`), pedido do dono. Falha passageira (rede, 429, 5xx) tenta de novo sozinha em 5 s,
// 30 s, 2 min e 10 min e para (sem polling); qualquer pedido novo recomeça a contagem.
import type { Timer } from '../ports/Timer';
import type { SyncKind, SyncOutcome } from './syncNow';

export const BACKOFF_MS: readonly number[] = [5_000, 30_000, 120_000, 600_000];

export interface SyncRunnerState {
  readonly running: boolean;
  /** Resultado da última rodada (ou `null` se ainda não rodou desde que o app abriu). */
  readonly last: SyncOutcome | null;
  /** Próxima tentativa automática agendada? */
  readonly retryScheduled: boolean;
}

export interface SyncRunner {
  /** Pede uma rodada. Se já há uma rodando, entra na fila (no máximo 1) e resolve com ela. */
  readonly request: (kind: SyncKind) => Promise<SyncOutcome>;
  readonly getState: () => SyncRunnerState;
  /** Avisa a cada mudança de estado; devolve a função que para de avisar. */
  readonly subscribe: (listener: () => void) => () => void;
}

function merge(a: SyncKind | null, b: SyncKind): SyncKind {
  return a === 'full' || b === 'full' ? 'full' : 'push';
}

export function createSyncRunner(
  run: (kind: SyncKind) => Promise<SyncOutcome>,
  timer: Timer,
): SyncRunner {
  let state: SyncRunnerState = { running: false, last: null, retryScheduled: false };
  const listeners = new Set<() => void>();
  let queuedKind: SyncKind | null = null;
  let queued: Promise<SyncOutcome> | null = null;
  let resolveQueued: ((outcome: SyncOutcome) => void) | null = null;
  let retryHandle: unknown = null;
  let retryAttempt = 0;

  function setState(next: Partial<SyncRunnerState>): void {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  }

  function cancelRetry(): void {
    if (retryHandle !== null) timer.cancel(retryHandle);
    retryHandle = null;
  }

  function scheduleRetry(kind: SyncKind): void {
    const delay = BACKOFF_MS[retryAttempt];
    if (delay === undefined) {
      setState({ retryScheduled: false });
      return;
    }
    retryAttempt += 1;
    retryHandle = timer.schedule(() => {
      retryHandle = null;
      setState({ retryScheduled: false });
      void start(kind, true);
    }, delay);
    setState({ retryScheduled: true });
  }

  async function runSafely(kind: SyncKind): Promise<SyncOutcome> {
    try {
      return await run(kind);
    } catch {
      // Erro inesperado (bug ou banco): não derruba o app; tenta de novo depois.
      return { ok: false, kind, error: 'server', transient: true, code: 'unexpected' };
    }
  }

  async function start(kind: SyncKind, isRetry: boolean): Promise<SyncOutcome> {
    if (!isRetry) retryAttempt = 0;
    cancelRetry();
    setState({ running: true, retryScheduled: false });
    const outcome = await runSafely(kind);
    if (outcome.ok) retryAttempt = 0;
    const next = queuedKind;
    if (next === null) {
      setState({ running: false, last: outcome });
      if (!outcome.ok && outcome.transient) scheduleRetry(kind);
      return outcome;
    }
    // Há pedido na fila: roda já (ele recomeça o backoff).
    const resolve = resolveQueued;
    queuedKind = null;
    queued = null;
    resolveQueued = null;
    setState({ last: outcome });
    void start(next, false).then((queuedOutcome) => resolve?.(queuedOutcome));
    return outcome;
  }

  return {
    request: (kind) => {
      if (!state.running) return start(kind, false);
      queuedKind = merge(queuedKind, kind);
      queued ??= new Promise<SyncOutcome>((resolve) => {
        resolveQueued = resolve;
      });
      return queued;
    },
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
