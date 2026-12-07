// Arquivos exportados no navegador (dev web e E2E, passo 1.11): cada arquivo vira um download. Não
// há menu de compartilhar; o download entra por parâmetro para o teste usar um dublê.
import type { FileExport } from '@/application/ports/FileExport';

export type Download = (blob: Blob, fileName: string) => void;

/** `<a download>` com uma URL de objeto, liberada depois que o navegador começou o download. */
export const browserDownload: Download = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
};

export function createWebFileExport(download: Download): FileExport {
  return {
    save(files) {
      for (const file of files) {
        download(new Blob([file.content], { type: `${file.mimeType};charset=utf-8` }), file.name);
      }
      return Promise.resolve({ where: 'download', shared: false });
    },
  };
}
