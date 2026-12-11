// Chip do sync no cabeçalho de Vender (passo 2.3, RF19): cor, texto e frase do leitor de tela.
// Função pura e pequena (vai no JS inicial com Vender).
import type { SyncStatus } from '@/application/sync/syncStatus';

const DAY_MS = 86_400_000;

export type ChipTone = 'ok' | 'pending' | 'alert';

export interface ChipState {
  readonly tone: ChipTone;
  /** O que aparece no chip (curto). */
  readonly text: string;
  /** Frase para o leitor de tela. */
  readonly label: string;
}

/** Backup com mais de 24 h (ou nunca feito) durante a feira fica vermelho (CONTEXTO §9). */
export function backupOverdue(lastBackupAt: string | null, nowIso: string): boolean {
  if (lastBackupAt === null) return true;
  return Date.parse(nowIso) - Date.parse(lastBackupAt) > DAY_MS;
}

/** Chip de Vender: só aparece com o aparelho conectado ao site (`null` = não mostrar). */
export function syncChipState(
  status: SyncStatus,
  ctx: { readonly fairOpen: boolean; readonly nowIso: string; readonly running: boolean },
): ChipState | null {
  if (!status.paired) return null;
  const problems: string[] = [];
  if (status.authError !== null) problems.push('aparelho desconectado do site');
  if (status.problems.length > 0) problems.push(problemCount(status.problems.length));
  if (ctx.fairOpen && backupOverdue(status.lastBackupAt, ctx.nowIso)) {
    problems.push('backup com mais de 24 horas');
  }
  const pendingText =
    status.pending === 1 ? '1 alteração a enviar' : `${String(status.pending)} alterações a enviar`;
  const base = status.pending > 0 ? pendingText : 'tudo enviado';
  const text = ctx.running ? '☁ …' : status.pending > 0 ? `☁ ${String(status.pending)}` : '☁ ok';
  const suffix = ctx.running ? '. Sincronizando' : '';
  if (problems.length > 0) {
    return {
      tone: 'alert',
      text: ctx.running ? text : '☁ !',
      label: `Sync com o site: ${problems.join(', ')}; ${base}${suffix}. Abrir o sync`,
    };
  }
  return {
    tone: status.pending > 0 ? 'pending' : 'ok',
    text,
    label: `Sync com o site: ${base}${suffix}. Abrir o sync`,
  };
}

function problemCount(n: number): string {
  return n === 1 ? '1 recusa' : `${String(n)} recusas`;
}
