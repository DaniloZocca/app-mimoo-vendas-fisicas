// Porta do banco local (CONTEXTO §5, D-2). Os casos de uso só conhecem esta interface; os
// adaptadores (better-sqlite3 nos testes, SQLite nativo no Android, sql.js no navegador em dev)
// ficam em src/infra/db/. SQL sempre parametrizado com `?` (CLAUDE.md, regra 7).

/** Valores aceitos como parâmetro: texto, número inteiro (dinheiro em Cents/Micro) ou NULL. */
export type SqlValue = string | number | null;

/** Uma linha devolvida por `query`, indexada pelo nome da coluna. */
export type SqlRow = Record<string, SqlValue>;

export interface ExecuteResult {
  /** Linhas inseridas, alteradas ou apagadas pelo comando. */
  readonly changes: number;
}

export interface Db {
  /** Roda um SELECT (ou PRAGMA de leitura) e devolve as linhas. */
  query<T extends object = SqlRow>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  /** Roda um único INSERT/UPDATE/DELETE/DDL. */
  execute(sql: string, params?: readonly SqlValue[]): Promise<ExecuteResult>;
  /**
   * Roda `fn` numa transação: confirma se `fn` terminar, desfaz tudo se `fn` lançar (e relança).
   * Dentro de `fn`, use **só o `tx` recebido**: o `db` de fora espera a transação acabar.
   * Transação dentro de transação não é suportada.
   */
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}
