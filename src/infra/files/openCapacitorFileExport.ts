// Liga os plugins de verdade (Filesystem e Share, D-33) ao adaptador. Fica separado para os testes
// não carregarem os plugins e para o composition root trazê-los só por import().
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { FileExport } from '@/application/ports/FileExport';
import { createCapacitorFileExport } from './capacitorFileExport';

export function openCapacitorFileExport(): FileExport {
  return createCapacitorFileExport({
    writeText: ({ target, path, data }) =>
      Filesystem.writeFile({
        path,
        data,
        directory: target === 'documents' ? Directory.Documents : Directory.Data,
        encoding: Encoding.UTF8,
        recursive: true,
      }),
    share: Share,
  });
}
