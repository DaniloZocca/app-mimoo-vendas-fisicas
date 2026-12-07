// Botões Exportar CSV e Fazer backup (passo 1.11) com a mensagem de onde o arquivo ficou. Usado na
// tela "Exportar e backup" (Mais) e no resumo da feira fechada. Trava no primeiro toque: dois toques
// não gravam dois arquivos. Some no modo Banca (o CSV por item e o backup têm custo e lucro, D-33).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { BackupResult, BackupStatus, ExportCsvResult } from '@/application/export/exportData';
import { Button } from '@/ui/Button.tsx';
import {
  backupMessage,
  csvMessage,
  fileErrorMessage,
  lastBackupText,
  type ExportMessage,
} from './exportText';
import { BACKUP_STATUS_KEY } from './keys';

export interface ExportActionsProps {
  /** Escopo do CSV: id da feira ou `null` = todas as vendas. */
  readonly scope: string | null;
  readonly csvLabel: string;
  readonly exportSalesCsv: (scope: string | null, share: boolean) => Promise<ExportCsvResult>;
  readonly backupNow: (share: boolean) => Promise<BackupResult>;
  readonly loadBackupStatus: () => Promise<BackupStatus>;
}

const TONE_CLASS = {
  ok: 'bg-ok',
  alerta: 'bg-alerta',
  erro: 'bg-erro',
} as const;

export function ExportActions(props: ExportActionsProps) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<'csv' | 'backup' | null>(null);
  const [message, setMessage] = useState<ExportMessage | null>(null);
  const status = useQuery({ queryKey: BACKUP_STATUS_KEY, queryFn: props.loadBackupStatus });

  async function run(kind: 'csv' | 'backup'): Promise<void> {
    if (busy !== null) return;
    setBusy(kind);
    setMessage(null);
    try {
      if (kind === 'csv') {
        setMessage(csvMessage(await props.exportSalesCsv(props.scope, true)));
      } else {
        const result = await props.backupNow(true);
        setMessage(backupMessage(result.fileName, result.outcome));
        await queryClient.invalidateQueries({ queryKey: BACKUP_STATUS_KEY });
      }
    } catch (error) {
      setMessage(fileErrorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="primary"
        size="lg"
        fullWidth
        disabled={busy !== null}
        onClick={() => void run('csv')}
      >
        {busy === 'csv' ? 'Exportando…' : props.csvLabel}
      </Button>
      <Button size="lg" fullWidth disabled={busy !== null} onClick={() => void run('backup')}>
        {busy === 'backup' ? 'Salvando…' : 'Fazer backup'}
      </Button>
      <p className="text-texto-suave font-semibold" aria-live="polite">
        {status.data === undefined ? 'Lendo o último backup…' : lastBackupText(status.data)}
      </p>
      {message !== null && (
        <div
          role="status"
          className={[
            'border-chunky rounded-chunky shadow-chunky-sm flex flex-col gap-1 p-4 text-tinta',
            TONE_CLASS[message.tone],
          ].join(' ')}
        >
          <p className="font-display text-xl font-semibold">{message.title}</p>
          {message.lines.map((line) => (
            <p key={line} className="text-sm font-semibold break-all">
              {line}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
