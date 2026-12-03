// Os três adaptadores de `Db`, para rodar o mesmo conjunto de testes em todos (contrato).
import { openBetterSqliteDb } from '../betterSqliteDb';
import { createCapacitorSqliteDb } from '../capacitorSqliteDb';
import type { SerialDbOptions, SqlConnection } from '../serialDb';
import { openSqlJsDb } from '../sqlJsDb';
import { FakeCapacitorConnection } from './fakeCapacitorConnection';

export interface AdapterUnderTest {
  readonly name: string;
  readonly open: (options?: SerialDbOptions) => Promise<SqlConnection>;
}

export const adapters: readonly AdapterUnderTest[] = [
  {
    name: 'better-sqlite3',
    open: (options) => Promise.resolve(openBetterSqliteDb(':memory:', options)),
  },
  { name: 'sql.js', open: (options) => openSqlJsDb(options) },
  {
    name: 'capacitor (plugin falso)',
    open: (options) => createCapacitorSqliteDb(new FakeCapacitorConnection(), options),
  },
];

/** ULID de teste: 26 caracteres, previsível (nada de aleatório nos testes, regra 5). */
export function testId(n: number): string {
  return `01JE${String(n).padStart(22, '0')}`;
}

/** Instante fixo dos testes de banco (o Clock entrou no 1.2; ver application/testing). */
export const T0 = '2026-12-03T12:00:00.000Z';
