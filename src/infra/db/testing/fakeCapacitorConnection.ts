// Conexão falsa do `@capacitor-community/sqlite`, sobre um better-sqlite3 em memória, para testar o
// adaptador do Android no Node. Imita o padrão do plugin que importa: `run`, `execute` e
// `executeSet` abrem transação própria quando `transaction` é `true` ou omitido, e dão erro se já
// houver uma transação ativa.
import Database from 'better-sqlite3';
import type { capSQLiteChanges, capSQLiteSet, DBSQLiteValues } from '@capacitor-community/sqlite';
import type { CapacitorConnection } from '../capacitorSqliteDb';
import { later } from '../serialDb';

/**
 * Porta do `UtilsSQLite.getStatementsArray` do plugin 8.1.1 (Android): troca `end;` por `END;`,
 * divide em `;` + quebra de linha, junta de volta o `END` de gatilhos, corta `--` até o fim de cada
 * linha e junta as linhas com espaço. Um script que quebra aqui quebra no celular.
 */
export function splitLikeAndroidPlugin(statements: string): string[] {
  const parts = statements
    .replaceAll('end;', 'END;')
    .split(';\n')
    .map((part) => part.trim());
  for (let index = parts.indexOf('END'); index > 0; index = parts.indexOf('END')) {
    parts[index - 1] = `${parts[index - 1] ?? ''}; END`;
    parts.splice(index, 1);
  }
  return parts
    .map((part) =>
      part
        .split('\n')
        .map((rawLine) => {
          const line = rawLine.trim();
          const comment = line.indexOf('--');
          return comment > -1 ? line.slice(0, comment) : line;
        })
        .filter((line) => line.length > 0)
        .join(' '),
    )
    .filter((command) => command.trim().length > 0);
}

export interface FakeCall {
  readonly method: 'run' | 'execute' | 'executeSet';
  readonly transaction: boolean;
}

export class FakeCapacitorConnection implements CapacitorConnection {
  readonly raw = new Database(':memory:');
  /** Cada run/execute/executeSet recebido, com o `transaction` efetivo. */
  readonly calls: FakeCall[] = [];
  private transactionActive = false;

  private withPluginTransaction<T>(
    method: FakeCall['method'],
    transaction: boolean | undefined,
    fn: () => T,
  ): Promise<T> {
    return later(() => {
      const own = transaction ?? true;
      this.calls.push({ method, transaction: own });
      if (!own) {
        return fn();
      }
      if (this.transactionActive) {
        throw new Error('Already in transaction (plugin falso: transaction=true com outra ativa)');
      }
      this.raw.exec('BEGIN');
      try {
        const result = fn();
        this.raw.exec('COMMIT');
        return result;
      } catch (error) {
        this.raw.exec('ROLLBACK');
        throw error;
      }
    });
  }

  query(statement: string, values: unknown[] = []): Promise<DBSQLiteValues> {
    return later(() => ({ values: this.raw.prepare(statement).all(...values) }));
  }

  run(statement: string, values: unknown[] = [], transaction?: boolean): Promise<capSQLiteChanges> {
    return this.withPluginTransaction('run', transaction, () => {
      const info = this.raw.prepare(statement).run(...values);
      return { changes: { changes: info.changes, lastId: Number(info.lastInsertRowid) } };
    });
  }

  execute(statements: string, transaction?: boolean): Promise<capSQLiteChanges> {
    return this.withPluginTransaction('execute', transaction, () => {
      const before = this.raw.prepare('SELECT total_changes() AS n').get() as { n: number };
      // Como o plugin no Android: divide o script e roda um comando por vez (prepare recusa dois).
      for (const command of splitLikeAndroidPlugin(statements)) {
        this.raw.prepare(command.endsWith(';') ? command : `${command};`).run();
      }
      const after = this.raw.prepare('SELECT total_changes() AS n').get() as { n: number };
      return { changes: { changes: after.n - before.n } };
    });
  }

  executeSet(set: capSQLiteSet[], transaction?: boolean): Promise<capSQLiteChanges> {
    return this.withPluginTransaction('executeSet', transaction, () => {
      let changes = 0;
      for (const item of set) {
        changes += this.raw
          .prepare(item.statement ?? '')
          .run(...((item.values ?? []) as unknown[])).changes;
      }
      return { changes: { changes } };
    });
  }

  beginTransaction(): Promise<capSQLiteChanges> {
    return later(() => {
      if (this.transactionActive) {
        throw new Error('Already in transaction (plugin falso)');
      }
      this.raw.exec('BEGIN');
      this.transactionActive = true;
      return { changes: { changes: 0 } };
    });
  }

  commitTransaction(): Promise<capSQLiteChanges> {
    return later(() => {
      this.requireTransaction();
      this.raw.exec('COMMIT');
      this.transactionActive = false;
      return { changes: { changes: 0 } };
    });
  }

  rollbackTransaction(): Promise<capSQLiteChanges> {
    return later(() => {
      this.requireTransaction();
      this.raw.exec('ROLLBACK');
      this.transactionActive = false;
      return { changes: { changes: 0 } };
    });
  }

  private requireTransaction(): void {
    if (!this.transactionActive) {
      throw new Error('No transaction active (plugin falso)');
    }
  }
}
