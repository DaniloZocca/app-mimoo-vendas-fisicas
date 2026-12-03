// Adaptador `Db` sobre o SQLite nativo do Android (`@capacitor-community/sqlite`, D-2 e D-21).
//
// Cuidado com o plugin: `run`, `execute` e `executeSet` abrem uma transação própria por padrão
// (`transaction = true`) e falham se já houver uma ativa. Aqui a transação é sempre a nossa, por
// `beginTransaction`/`commitTransaction`/`rollbackTransaction`, e todo comando vai com
// `transaction = false`. Fora de uma transação, o comando roda em autocommit, como nos outros motores.
import type { SQLiteDBConnection } from '@capacitor-community/sqlite';
import type { SqlRow } from '@/application/ports/Db';
import { createSerialDb, type SerialDbOptions, type SqlConnection } from './serialDb';

/** O pedaço da conexão do plugin que o adaptador usa (o teste troca por um falso). */
export type CapacitorConnection = Pick<
  SQLiteDBConnection,
  'query' | 'run' | 'execute' | 'beginTransaction' | 'commitTransaction' | 'rollbackTransaction'
>;

export interface CapacitorSqliteOptions extends SerialDbOptions {
  /** Fecha a conexão no plugin (o `open` passa; o teste pode omitir). */
  readonly close?: () => Promise<void>;
}

/** Sem transação própria do plugin: a transação, quando existe, foi aberta por nós. */
const NO_PLUGIN_TRANSACTION = false;

export async function createCapacitorSqliteDb(
  connection: CapacitorConnection,
  options: CapacitorSqliteOptions = {},
): Promise<SqlConnection> {
  // O pragma vale por conexão e é ignorado dentro de transação: liga logo ao abrir.
  await connection.execute('PRAGMA foreign_keys = ON;', NO_PLUGIN_TRANSACTION);
  const close = options.close ?? (() => Promise.resolve());
  return createSerialDb(
    {
      query: async (sql, params) => {
        const result = await connection.query(sql, [...params]);
        return (result.values ?? []) as SqlRow[];
      },
      run: async (sql, params) => {
        const result = await connection.run(sql, [...params], NO_PLUGIN_TRANSACTION, 'no');
        return { changes: result.changes?.changes ?? 0 };
      },
      exec: async (script) => {
        await connection.execute(script, NO_PLUGIN_TRANSACTION);
      },
      begin: async () => {
        await connection.beginTransaction();
      },
      commit: async () => {
        await connection.commitTransaction();
      },
      rollback: async () => {
        await connection.rollbackTransaction();
      },
      close,
    },
    options,
  );
}
