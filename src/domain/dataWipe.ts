// Apagar os dados deste celular (passo 2.5, D-41): só quando nada se perde. Conectado ao site, tudo
// precisa ter subido; sem conexão (nunca conectado ou bloqueado no painel), só com um backup feito
// depois da última operação e que o dono confirma estar fora do celular (o backup em Documents não
// sobrevive a reset nem a perda, e o app ainda não restaura). Feira aberta e modo Banca bloqueiam.
// Recusa definitiva do site não bloqueia (vale a versão do site), mas aparece como aviso.

/** O que impede apagar agora. */
export type WipeBlocker =
  /** Modo Banca ligado: só o dono apaga. */
  | 'banca'
  /** Feira aberta neste celular: feche antes. */
  | 'fair_open'
  /** Conectado ao site com operações ainda não enviadas. */
  | 'pending_sync'
  /** Sem conexão com o site, com operações e nenhum backup. */
  | 'backup_missing'
  /** Sem conexão com o site e o último backup é anterior à última operação. */
  | 'backup_outdated';

export interface WipeFacts {
  readonly banca: boolean;
  readonly fairOpen: boolean;
  /** Conectado ao site e não bloqueado (o sync consegue enviar). */
  readonly canSync: boolean;
  /** Operações nem enviadas nem recusadas. */
  readonly pendingOps: number;
  /** `created_at` (ISO UTC) da operação pendente mais recente, ou `null`. */
  readonly lastPendingAt: string | null;
  /** Último backup JSON (ISO UTC), ou `null`. */
  readonly lastBackupAt: string | null;
  /** Recusas definitivas do site (ficam só neste celular). */
  readonly finalRejections: number;
}

export interface WipeCheck {
  readonly blockers: readonly WipeBlocker[];
  /** Liberado pelo backup: o dono precisa confirmar que ele já está fora do celular. */
  readonly needsOutsideBackup: boolean;
  /** Aviso (não bloqueia): recusas que se perdem ao apagar. */
  readonly finalRejections: number;
}

/** Palavra que o dono digita para confirmar (pedido do dono: não basta Sim/Não). */
export const WIPE_WORD = 'APAGAR';

export function checkWipe(facts: WipeFacts): WipeCheck {
  const blockers: WipeBlocker[] = [];
  if (facts.banca) blockers.push('banca');
  if (facts.fairOpen) blockers.push('fair_open');
  let needsOutsideBackup = false;
  if (facts.pendingOps > 0) {
    if (facts.canSync) {
      blockers.push('pending_sync');
    } else if (facts.lastBackupAt === null) {
      blockers.push('backup_missing');
    } else if (facts.lastPendingAt !== null && facts.lastBackupAt < facts.lastPendingAt) {
      // ISO UTC do mesmo Clock: a ordem do texto é a ordem do tempo.
      blockers.push('backup_outdated');
    } else {
      needsOutsideBackup = true;
    }
  }
  return { blockers, needsOutsideBackup, finalRejections: facts.finalRejections };
}

/** A palavra digitada confere (sem diferenciar espaços nas pontas; maiúsculas exigidas). */
export function isWipeWord(typed: string): boolean {
  return typed.trim() === WIPE_WORD;
}
