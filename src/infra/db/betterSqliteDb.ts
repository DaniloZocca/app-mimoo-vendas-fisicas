// Adaptador `Db` sobre o better-sqlite3 (D-2): só testes e scripts no Node, nunca no app. Mesmo SQL
// e mesmas migrations do SQLite nativo do Android.
import Database from 'better-sqlite3';
import type { SqlRow } from '@/application/ports/Db';
import { createSerialDb, later, type SerialDbOptions, type SqlConnection } from './serialDb';

/** Abre um banco (`:memory:` por padrão) com chaves estrangeiras ligadas. */
export function openBetterSqliteDb(
  filename = ':memory:',
  options: SerialDbOptions = {},
): SqlConnection {
  const raw = new Database(filename);
  // O pragma vale por conexão e é ignorado dentro de transação: liga logo ao abrir.
  raw.pragma('foreign_keys = ON');
  return createSerialDb(
    {
      query: (sql, params) => later(() => raw.prepare(sql).all(...params) as SqlRow[]),
      run: (sql, params) => later(() => ({ changes: raw.prepare(sql).run(...params).changes })),
      exec: (script) =>
        later(() => {
          raw.exec(script);
        }),
      begin: () =>
        later(() => {
          raw.exec('BEGIN');
        }),
      commit: () =>
        later(() => {
          raw.exec('COMMIT');
        }),
      rollback: () =>
        later(() => {
          raw.exec('ROLLBACK');
        }),
      close: () =>
        later(() => {
          raw.close();
        }),
    },
    options,
  );
}
