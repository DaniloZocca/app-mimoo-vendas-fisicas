// Textos da exportação (passo 1.11): onde o arquivo ficou, quantas vendas saíram e a data do último
// backup. Lógica pura, testada.
import type { BackupStatus, ExportCsvResult } from '@/application/export/exportData';
import type { SaveOutcome } from '@/application/ports/FileExport';
import { dayMonth } from '@/domain/fair';

export interface ExportMessage {
  readonly tone: 'ok' | 'alerta' | 'erro';
  readonly title: string;
  readonly lines: readonly string[];
}

function whereText(outcome: SaveOutcome): string {
  switch (outcome.where) {
    case 'documents':
      return 'Salvo em Documentos › MimooPDV.';
    case 'app_folder':
      return 'Não deu para salvar em Documentos: ficou na pasta do app. Compartilhe para guardar fora do celular.';
    case 'download':
      return 'Baixado pelo navegador.';
  }
}

function salesText(n: number): string {
  return `${String(n)} ${n === 1 ? 'venda exportada' : 'vendas exportadas'}`;
}

export function csvMessage(result: ExportCsvResult): ExportMessage {
  if (!result.ok) {
    return {
      tone: 'alerta',
      title: 'Nenhuma venda para exportar',
      lines: ['Vendas estornadas não entram no CSV.'],
    };
  }
  return {
    tone: result.outcome.where === 'app_folder' ? 'alerta' : 'ok',
    title: salesText(result.saleCount),
    lines: [whereText(result.outcome), ...result.fileNames],
  };
}

export function backupMessage(fileName: string, outcome: SaveOutcome): ExportMessage {
  return {
    tone: outcome.where === 'app_folder' ? 'alerta' : 'ok',
    title: 'Backup feito',
    lines: [whereText(outcome), fileName],
  };
}

export function fileErrorMessage(error: unknown): ExportMessage {
  return {
    tone: 'erro',
    title: 'Não deu para salvar o arquivo',
    lines: [error instanceof Error ? error.message : String(error), 'Tente de novo.'],
  };
}

export function lastBackupText(status: BackupStatus): string {
  if (status.last === null) return 'Nenhum backup feito neste aparelho.';
  const day = status.last.today ? 'hoje' : `em ${dayMonth(status.last.date)}`;
  return `Último backup ${day} às ${status.last.time}.`;
}

/** Toast depois de fechar a feira com o backup automático. */
export function autoBackupToast(ok: boolean, outcome: SaveOutcome | null): string {
  if (!ok || outcome === null) return 'Backup não foi salvo: faça pelo resumo da feira.';
  return outcome.where === 'app_folder' ? 'Backup salvo na pasta do app' : 'Backup salvo';
}
