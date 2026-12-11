// Textos da tela "Trocar de celular" (passo 2.5, D-41): o que impede apagar e o que fazer. Funções
// puras, fora do JS inicial.
import type { WipeResult } from '@/application/device/dataWipe';
import type { WipeBlocker } from '@/domain/dataWipe';

export type BlockerAction = 'sync' | 'fair' | 'settings' | 'backup';

export function blockerText(
  blocker: WipeBlocker,
  pendingOps: number,
): { readonly text: string; readonly action: BlockerAction; readonly label: string } {
  switch (blocker) {
    case 'banca':
      return {
        text: 'O modo Banca está ligado. Só o dono apaga os dados: desligue a Banca em Mais.',
        action: 'settings',
        label: 'Ir para Mais',
      };
    case 'fair_open':
      return {
        text: 'Tem uma feira aberta neste celular. Feche a feira antes.',
        action: 'fair',
        label: 'Ir para Feira',
      };
    case 'pending_sync':
      return {
        text:
          pendingOps === 1
            ? '1 registro ainda não foi para o site. Sincronize antes.'
            : `${String(pendingOps)} registros ainda não foram para o site. Sincronize antes.`,
        action: 'sync',
        label: 'Sincronizar agora',
      };
    case 'backup_missing':
      return {
        text: 'Este celular não está conectado ao site e nunca fez backup. Faça um backup e guarde fora do celular.',
        action: 'backup',
        label: 'Fazer backup',
      };
    case 'backup_outdated':
      return {
        text: 'Teve venda ou movimento depois do último backup. Faça um backup novo e guarde fora do celular.',
        action: 'backup',
        label: 'Fazer backup',
      };
  }
}

export function rejectionsText(n: number): string {
  return n === 1
    ? '1 registro foi recusado pelo site e só existe aqui. Ele se perde ao apagar: exporte um backup se quiser guardar.'
    : `${String(n)} registros foram recusados pelo site e só existem aqui. Eles se perdem ao apagar: exporte um backup se quiser guardar.`;
}

export function wipeErrorText(error: Extract<WipeResult, { ok: false }>['error']): string {
  switch (error) {
    case 'blocked':
      return 'Algo mudou: confira a lista acima antes de apagar.';
    case 'word_mismatch':
      return 'Digite APAGAR, em maiúsculas, para confirmar.';
    case 'backup_not_outside':
      return 'Confirme que o backup já está fora deste celular.';
    case 'unavailable':
      return 'Apagar os dados só funciona no app do celular.';
  }
}
