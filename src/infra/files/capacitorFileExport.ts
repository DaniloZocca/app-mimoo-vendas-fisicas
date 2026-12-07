// Arquivos exportados no Android (passo 1.11, D-33): grava em Documents/MimooPDV/ pelo plugin
// Filesystem (que pede a permissão de armazenamento sozinho no Android ≤ 10) e, se o Android recusar,
// grava na pasta do app (pedido do dono); depois abre o menu de compartilhar com os arquivos. Os
// plugins entram por parâmetro para o teste usar dublês (openCapacitorFileExport liga os de verdade).
import type { ExportFile, FileExport, SavedWhere } from '@/application/ports/FileExport';

/** Pasta dentro de Documents e da pasta do app. */
export const EXPORT_FOLDER = 'MimooPDV';

/** Grava um texto UTF-8 em Documents ou na pasta do app (`path` relativo, a pasta é criada). */
export interface WriteTextOptions {
  readonly target: Exclude<SavedWhere, 'download'>;
  readonly path: string;
  readonly data: string;
}

export type WriteText = (options: WriteTextOptions) => Promise<{ readonly uri: string }>;

export interface ShareLike {
  share(options: {
    readonly title: string;
    readonly files: string[];
    readonly dialogTitle: string;
  }): Promise<unknown>;
}

export interface CapacitorFileExportDeps {
  readonly writeText: WriteText;
  readonly share: ShareLike;
}

const SHARE_TITLE = 'Mimoo PDV';

export function createCapacitorFileExport(deps: CapacitorFileExportDeps): FileExport {
  async function writeAll(
    files: readonly ExportFile[],
    target: WriteTextOptions['target'],
  ): Promise<string[]> {
    const uris: string[] = [];
    for (const file of files) {
      const { uri } = await deps.writeText({
        target,
        path: `${EXPORT_FOLDER}/${file.name}`,
        data: file.content,
      });
      uris.push(uri);
    }
    return uris;
  }

  return {
    async save(files, { share }) {
      let where: SavedWhere = 'documents';
      let uris: string[];
      try {
        uris = await writeAll(files, 'documents');
      } catch {
        // Permissão negada (Android ≤ 9) ou Documents fora do alcance (Android 10): pasta do app.
        where = 'app_folder';
        uris = await writeAll(files, 'app_folder');
      }
      if (!share) return { where, shared: false };
      try {
        await deps.share.share({ title: SHARE_TITLE, files: uris, dialogTitle: 'Compartilhar' });
        return { where, shared: true };
      } catch (error) {
        // Fechar o menu sem escolher rejeita com "Share canceled": o menu abriu, o arquivo está salvo.
        const canceled = error instanceof Error && /cancel/i.test(error.message);
        return { where, shared: canceled };
      }
    },
  };
}
