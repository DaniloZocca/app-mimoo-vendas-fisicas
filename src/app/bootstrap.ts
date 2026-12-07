// Abre o banco e monta os serviços uma única vez por carregamento da página (o StrictMode do React
// monta os componentes duas vezes em dev; a promessa fica guardada aqui).
import type { FileExport } from '@/application/ports/FileExport';
import { systemClock } from '@/infra/clock/systemClock';
import { createUlidIdGen } from '@/infra/clock/ulidIdGen';
import { applyTheme, THEMES, type Theme } from '@/ui/theme';
import { openDatabase, type DatabaseKind } from './openDatabase';
import { openFileExport } from './openFileExport';
import type { DevSeedSource } from './devSeed';
import { createServices, type AppServices } from './services';

export interface BootResult {
  readonly services: AppServices;
  readonly databaseKind: DatabaseKind;
  /** Só no `npm run dev` com o banco em memória: de onde veio o catálogo importado na abertura. */
  readonly devSeed: DevSeedSource | null;
  /** Tema salvo em `settings` (Padrão se nunca escolhido), já aplicado no `<html>`. */
  readonly theme: Theme;
  /** Modo Banca salvo em `settings` (1.10, D-32): fechar e reabrir não tira o celular da Banca. */
  readonly banca: boolean;
}

function isTheme(value: string | null): value is Theme {
  return THEMES.some((t) => t === value);
}

/** Os plugins de arquivo só carregam no primeiro exportar (fora do caminho da abertura). */
function lazyFileExport(): FileExport {
  let opened: Promise<FileExport> | null = null;
  return {
    save: async (files, options) => {
      opened ??= openFileExport().catch((error: unknown) => {
        opened = null;
        throw error;
      });
      return (await opened).save(files, options);
    },
  };
}

async function boot(): Promise<BootResult> {
  const { kind, connection } = await openDatabase();
  const services = await createServices(connection, {
    clock: systemClock,
    idGen: createUlidIdGen(systemClock),
    files: lazyFileExport(),
  });
  let devSeed: DevSeedSource | null = null;
  // `import.meta.env.DEV` vira `false` no build: o Vite tira este ramo, o devSeed.ts e os JSON.
  if (import.meta.env.DEV && kind === 'sqljs-memoria') {
    const { importDevSeed } = await import('./devSeed');
    devSeed = (await importDevSeed(services.importSeed)).source;
  }
  const saved = await services.loadTheme();
  const theme: Theme = isTheme(saved) ? saved : 'padrao';
  applyTheme(theme);
  const banca = await services.loadBancaMode();
  return { services, databaseKind: kind, devSeed, theme, banca };
}

let pending: Promise<BootResult> | null = null;

export function bootOnce(): Promise<BootResult> {
  pending ??= boot();
  return pending;
}
