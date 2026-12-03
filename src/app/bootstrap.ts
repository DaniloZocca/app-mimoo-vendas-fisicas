// Abre o banco e monta os serviços uma única vez por carregamento da página (o StrictMode do React
// monta os componentes duas vezes em dev; a promessa fica guardada aqui).
import { systemClock } from '@/infra/clock/systemClock';
import { createUlidIdGen } from '@/infra/clock/ulidIdGen';
import { openDatabase, type DatabaseKind } from './openDatabase';
import { createServices, type AppServices } from './services';

export interface BootResult {
  readonly services: AppServices;
  readonly databaseKind: DatabaseKind;
}

async function boot(): Promise<BootResult> {
  const { kind, connection } = await openDatabase();
  const services = await createServices(connection, {
    clock: systemClock,
    idGen: createUlidIdGen(systemClock),
  });
  return { services, databaseKind: kind };
}

let pending: Promise<BootResult> | null = null;

export function bootOnce(): Promise<BootResult> {
  pending ??= boot();
  return pending;
}
