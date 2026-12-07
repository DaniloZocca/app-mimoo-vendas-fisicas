// Adaptadores de arquivo (passo 1.11, D-33): Documents/MimooPDV com recuo para a pasta do app,
// menu de compartilhar e download no navegador. Plugins do Capacitor substituídos por dublês.
import { describe, expect, it } from 'vitest';
import {
  createCapacitorFileExport,
  EXPORT_FOLDER,
  type CapacitorFileExportDeps,
  type WriteTextOptions,
} from './capacitorFileExport';
import { createWebFileExport } from './webFileExport';

const FILES = [
  { name: 'a.csv', mimeType: 'text/csv', content: '﻿ID;Data\r\n' },
  { name: 'b.csv', mimeType: 'text/csv', content: 'x' },
];

function fakeDeps(opts: { documentsFails?: boolean; shareError?: Error } = {}) {
  const writes: WriteTextOptions[] = [];
  const shared: string[][] = [];
  const deps: CapacitorFileExportDeps = {
    writeText: (options) => {
      if (opts.documentsFails === true && options.target === 'documents') {
        return Promise.reject(new Error('Permission denied'));
      }
      writes.push(options);
      return Promise.resolve({ uri: `file:///${options.target}/${options.path}` });
    },
    share: {
      share: (options) => {
        shared.push(options.files);
        return opts.shareError ? Promise.reject(opts.shareError) : Promise.resolve({});
      },
    },
  };
  return { deps, writes, shared };
}

describe('createCapacitorFileExport', () => {
  it('grava em Documents/MimooPDV e compartilha os dois arquivos', async () => {
    const { deps, writes, shared } = fakeDeps();
    expect(EXPORT_FOLDER).toBe('MimooPDV');
    const outcome = await createCapacitorFileExport(deps).save(FILES, { share: true });
    expect(outcome).toEqual({ where: 'documents', shared: true });
    expect(writes).toEqual([
      { target: 'documents', path: 'MimooPDV/a.csv', data: FILES[0]?.content },
      { target: 'documents', path: 'MimooPDV/b.csv', data: 'x' },
    ]);
    expect(shared).toEqual([
      ['file:///documents/MimooPDV/a.csv', 'file:///documents/MimooPDV/b.csv'],
    ]);
  });

  it('sem compartilhar (backup ao fechar a feira): só grava', async () => {
    const { deps, shared } = fakeDeps();
    expect(await createCapacitorFileExport(deps).save(FILES, { share: false })).toEqual({
      where: 'documents',
      shared: false,
    });
    expect(shared).toEqual([]);
  });

  it('Documents recusado: grava tudo na pasta do app e compartilha de lá', async () => {
    const { deps, writes, shared } = fakeDeps({ documentsFails: true });
    expect(await createCapacitorFileExport(deps).save(FILES, { share: true })).toEqual({
      where: 'app_folder',
      shared: true,
    });
    expect(writes.map((w) => w.target)).toEqual(['app_folder', 'app_folder']);
    expect(shared).toEqual([
      ['file:///app_folder/MimooPDV/a.csv', 'file:///app_folder/MimooPDV/b.csv'],
    ]);
  });

  it('as duas pastas recusadas: o erro sobe (a tela avisa)', async () => {
    const { deps } = fakeDeps();
    const failing: CapacitorFileExportDeps = {
      ...deps,
      writeText: () => Promise.reject(new Error('disco cheio')),
    };
    await expect(createCapacitorFileExport(failing).save(FILES, { share: true })).rejects.toThrow(
      'disco cheio',
    );
  });

  it('fechar o menu sem escolher conta como compartilhado; outro erro não', async () => {
    const canceled = fakeDeps({ shareError: new Error('Share canceled') });
    expect(await createCapacitorFileExport(canceled.deps).save(FILES, { share: true })).toEqual({
      where: 'documents',
      shared: true,
    });
    const broken = fakeDeps({ shareError: new Error('No activity found') });
    expect(await createCapacitorFileExport(broken.deps).save(FILES, { share: true })).toEqual({
      where: 'documents',
      shared: false,
    });
  });
});

describe('createWebFileExport', () => {
  it('cada arquivo vira um download com o tipo em UTF-8', async () => {
    const downloads: { name: string; type: string; text: string }[] = [];
    const files = createWebFileExport((blob, name) => {
      void blob.text().then((text) => downloads.push({ name, type: blob.type, text }));
    });
    expect(await files.save(FILES, { share: true })).toEqual({ where: 'download', shared: false });
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(downloads.map((d) => d.name)).toEqual(['a.csv', 'b.csv']);
    expect(downloads[0]?.type).toBe('text/csv;charset=utf-8');
    expect(downloads[1]?.text).toBe('x');
  });
});
