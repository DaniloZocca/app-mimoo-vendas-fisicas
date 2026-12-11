// O que a tela de sync e o chip do cabeçalho mostram (RF19, passo 2.3): conectado ou não, aparelho
// bloqueado, pendentes, recusas (definitivas e as retentáveis com mais de 10 tentativas, pedido do
// dono) e o último sync. Só leitura.
import type { Db } from '../ports/Db';
import type { SettingsRepo } from '../ports/SettingsRepo';
import type { SyncProblem, SyncStore } from '../ports/SyncStore';

/** Recusa retentável com mais tentativas que isto aparece no app (pedido do dono). */
export const PROBLEM_ATTEMPTS = 10;

export interface SyncStatusDeps {
  readonly db: Db;
  readonly settings: SettingsRepo;
  readonly store: SyncStore;
}

export interface SyncStatus {
  readonly paired: boolean;
  /** Código do 401/403 do site (`device_revoked`…) até conectar de novo, ou `null`. */
  readonly authError: string | null;
  readonly pending: number;
  readonly problems: readonly SyncProblem[];
  /** Último sync sem erro (ISO), ou `null`. */
  readonly lastOkAt: string | null;
  /** Último backup JSON (ISO), ou `null` = nunca (RF19). */
  readonly lastBackupAt: string | null;
}

function present(value: string | null): string | null {
  return value === null || value === '' ? null : value;
}

export async function loadSyncStatus(deps: SyncStatusDeps): Promise<SyncStatus> {
  return deps.db.transaction(async (tx) => {
    const token = present(await deps.settings.get(tx, 'sync_token'));
    return {
      paired: token !== null,
      authError: present(await deps.settings.get(tx, 'sync_auth_error')),
      pending: await deps.store.countPending(tx),
      problems: await deps.store.listProblems(tx, PROBLEM_ATTEMPTS),
      lastOkAt: present(await deps.settings.get(tx, 'sync_last_ok_at')),
      lastBackupAt: await deps.store.lastBackupAt(tx),
    };
  });
}
