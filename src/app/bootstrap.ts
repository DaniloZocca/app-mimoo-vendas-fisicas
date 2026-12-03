// Abre o banco e monta os serviços uma única vez por carregamento da página (o StrictMode do React
// monta os componentes duas vezes em dev; a promessa fica guardada aqui).
import { systemClock } from '@/infra/clock/systemClock';
import { createUlidIdGen } from '@/infra/clock/ulidIdGen';
import { openDatabase, type DatabaseKind } from './openDatabase';
import type { DevSeedSource } from './devSeed';
import { createServices, type AppServices } from './services';

export interface BootResult {
  readonly services: AppServices;
  readonly databaseKind: DatabaseKind;
  /** Só no `npm run dev` com o banco em memória: de onde veio o catálogo importado na abertura. */
  readonly devSeed: DevSeedSource | null;
}

async function boot(): Promise<BootResult> {
  const { kind, connection } = await openDatabase();
  const services = await createServices(connection, {
    clock: systemClock,
    idGen: createUlidIdGen(systemClock),
  });
  let devSeed: DevSeedSource | null = null;
  // `import.meta.env.DEV` vira `false` no build: o Vite tira este ramo, o devSeed.ts e os JSON.
  if (import.meta.env.DEV && kind === 'sqljs-memoria') {
    const { importDevSeed } = await import('./devSeed');
    devSeed = (await importDevSeed(services.importSeed)).source;
  }
  return { services, databaseKind: kind, devSeed };
}

let pending: Promise<BootResult> | null = null;

export function bootOnce(): Promise<BootResult> {
  pending ??= boot();
  return pending;
}
