// Adaptador `Db` sobre o sql.js (SQLite em WebAssembly), só para o navegador em dev e para o E2E do
// build web (1.13). O banco vive na memória: recarregar a página começa do zero (nada vai para
// localStorage/IndexedDB, CLAUDE.md regra 10). Carregue este módulo com `import()` para o WASM
// ficar fora do JS inicial.
import initSqlJs, { type BindParams } from 'sql.js';
import type { SqlRow } from '@/application/ports/Db';
import { createSerialDb, later, type SerialDbOptions, type SqlConnection } from './serialDb';

export interface SqlJsOptions extends SerialDbOptions {
  /** Onde achar o `sql-wasm.wasm` no navegador (no Node o sql.js acha sozinho). */
  readonly locateFile?: (file: string) => string;
}

export async function openSqlJsDb(options: SqlJsOptions = {}): Promise<SqlConnection> {
  const SQL = await initSqlJs(
    options.locateFile === undefined ? undefined : { locateFile: options.locateFile },
  );
  const raw = new SQL.Database();
  // O pragma vale por conexão e é ignorado dentro de transação: liga logo ao abrir.
  raw.run('PRAGMA foreign_keys = ON');
  return createSerialDb(
    {
      query: (sql, params) =>
        later(() => {
          const statement = raw.prepare(sql);
          try {
            statement.bind(params as BindParams);
            const rows: SqlRow[] = [];
            while (statement.step()) {
              rows.push(statement.getAsObject() as SqlRow);
            }
            return rows;
          } finally {
            statement.free();
          }
        }),
      run: (sql, params) =>
        later(() => {
          raw.run(sql, params as BindParams);
          return { changes: raw.getRowsModified() };
        }),
      exec: (script) =>
        later(() => {
          raw.exec(script);
        }),
      begin: () =>
        later(() => {
          raw.run('BEGIN');
        }),
      commit: () =>
        later(() => {
          raw.run('COMMIT');
        }),
      rollback: () =>
        later(() => {
          raw.run('ROLLBACK');
        }),
      close: () =>
        later(() => {
          raw.close();
        }),
    },
    options,
  );
}
