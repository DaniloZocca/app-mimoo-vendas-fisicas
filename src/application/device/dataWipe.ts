// Trocar de celular / apagar os dados deste celular (passo 2.5, D-41). Só lê o estado (outbox,
// feira aberta, modo Banca, conexão com o site, último backup) e aplica a regra do domínio; apagar
// confere tudo de novo na hora, exige a palavra APAGAR e, quando quem libera é o backup, a
// confirmação de que ele já está fora do celular (pedido do dono).
import { checkWipe, isWipeWord, type WipeCheck } from '@/domain/dataWipe';
import type { DataWiper } from '../ports/DataWiper';
import type { Db } from '../ports/Db';
import type { FairRepo } from '../ports/FairRepo';
import type { SettingsRepo } from '../ports/SettingsRepo';
import type { SyncStore } from '../ports/SyncStore';

export interface DataWipeDeps {
  readonly db: Db;
  readonly settings: SettingsRepo;
  readonly store: SyncStore;
  readonly fairs: FairRepo;
  readonly wiper: DataWiper;
}

export interface WipeStatus extends WipeCheck {
  /** Conectado ao site e não bloqueado. */
  readonly canSync: boolean;
  readonly pendingOps: number;
  readonly lastBackupAt: string | null;
  /** Este ambiente sabe apagar (no navegador do dev, não). */
  readonly available: boolean;
}

export interface WipeCommand {
  /** O que o dono digitou (precisa ser APAGAR). */
  readonly typed: string;
  /** "O backup já está fora deste celular (Drive/WhatsApp/PC)". */
  readonly backupOutside: boolean;
}

export type WipeResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly error: 'blocked' | 'word_mismatch' | 'backup_not_outside' | 'unavailable';
    };

function present(value: string | null): boolean {
  return value !== null && value !== '';
}

export async function loadWipeStatus(deps: DataWipeDeps): Promise<WipeStatus> {
  return deps.db.transaction(async (tx) => {
    const canSync =
      present(await deps.settings.get(tx, 'sync_token')) &&
      !present(await deps.settings.get(tx, 'sync_auth_error'));
    const pendingOps = await deps.store.countPending(tx);
    const lastBackupAt = await deps.store.lastBackupAt(tx);
    const problems = await deps.store.listProblems(tx, Number.MAX_SAFE_INTEGER);
    const check = checkWipe({
      banca: (await deps.settings.get(tx, 'banca_mode')) === 'on',
      fairOpen: (await deps.fairs.findOpen(tx)) !== null,
      canSync,
      pendingOps,
      lastPendingAt: await deps.store.lastPendingAt(tx),
      lastBackupAt,
      finalRejections: problems.filter((p) => p.final).length,
    });
    return { ...check, canSync, pendingOps, lastBackupAt, available: deps.wiper.available };
  });
}

export async function wipeDeviceData(deps: DataWipeDeps, cmd: WipeCommand): Promise<WipeResult> {
  if (!deps.wiper.available) return { ok: false, error: 'unavailable' };
  const status = await loadWipeStatus(deps);
  if (status.blockers.length > 0) return { ok: false, error: 'blocked' };
  if (!isWipeWord(cmd.typed)) return { ok: false, error: 'word_mismatch' };
  if (status.needsOutsideBackup && !cmd.backupOutside) {
    return { ok: false, error: 'backup_not_outside' };
  }
  await deps.wiper.wipe();
  return { ok: true };
}
