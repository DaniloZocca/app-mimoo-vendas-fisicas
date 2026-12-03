// Escolhe o banco pela plataforma (passo 1.2). Os dois ramos são `import()`: no APK o sql.js (e o
// WASM dele) nunca é carregado; no navegador o plugin nativo também não.
import { Capacitor } from '@capacitor/core';
import type { SqlConnection } from '@/infra/db/serialDb';

export type DatabaseKind = 'sqlite-nativo' | 'sqljs-memoria';

export interface OpenedDatabase {
  readonly kind: DatabaseKind;
  readonly connection: SqlConnection;
}

export async function openDatabase(): Promise<OpenedDatabase> {
  if (Capacitor.isNativePlatform()) {
    const { openCapacitorSqliteDb } = await import('@/infra/db/openCapacitorSqliteDb');
    return { kind: 'sqlite-nativo', connection: await openCapacitorSqliteDb() };
  }
  const { openWebDb } = await import('./openWebDb');
  return { kind: 'sqljs-memoria', connection: await openWebDb() };
}
