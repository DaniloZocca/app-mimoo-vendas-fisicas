// Porta de arquivos exportados (passo 1.11, CONTEXTO §7.7; D-33): grava o CSV e o backup e, se
// pedido, abre o menu de compartilhar do Android. No APK o adaptador grava em Documents/MimooPDV/ e,
// se o Android recusar (permissão, Android 10), na pasta do app; no navegador do dev, baixa.

export interface ExportFile {
  /** Só o nome (sem pasta), ex. `mimoo-vendas-A-2026-12-07-1432.csv`. */
  readonly name: string;
  readonly mimeType: string;
  /** Texto UTF-8 (o CSV já vem com o BOM). */
  readonly content: string;
}

/** Onde os arquivos ficaram. */
export type SavedWhere = 'documents' | 'app_folder' | 'download';

export interface SaveOutcome {
  readonly where: SavedWhere;
  /** O menu de compartilhar abriu (cancelar no menu também conta: o arquivo está salvo). */
  readonly shared: boolean;
}

export interface FileExport {
  /** Grava todos os arquivos no mesmo lugar; lança se não conseguir gravar em lugar nenhum. */
  save(files: readonly ExportFile[], options: { readonly share: boolean }): Promise<SaveOutcome>;
}
