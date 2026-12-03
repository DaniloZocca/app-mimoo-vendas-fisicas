// Núcleo comum dos adaptadores de banco (passo 1.1). Cada adaptador só entrega um `SqlDriver`
// (comandos crus numa conexão única); aqui ficam a fila, as transações e as mensagens de erro, para
// que better-sqlite3, sql.js e o SQLite nativo do Capacitor se comportem igual.
//
// Por que uma fila: os três motores têm uma conexão só. Se uma leitura de fora entrasse no meio de
// uma transação aberta, ela veria (e no caso de escrita, faria parte de) dados ainda não confirmados.
// Então toda operação espera a vez; dentro da transação, só o `tx` passa direto.
import type { Db, ExecuteResult, SqlRow, SqlValue } from '@/application/ports/Db';

/** Comandos crus de uma conexão. Nenhum deles abre transação por conta própria. */
export interface SqlDriver {
  query(sql: string, params: readonly SqlValue[]): Promise<SqlRow[]>;
  run(sql: string, params: readonly SqlValue[]): Promise<ExecuteResult>;
  /** Vários comandos separados por `;`, sem parâmetros (migrations). */
  exec(script: string): Promise<void>;
  begin(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  close(): Promise<void>;
}

/** `Db` com o que só a infra usa: script de vários comandos (migrations). */
export interface SqlDb extends Db {
  exec(script: string): Promise<void>;
  transaction<T>(fn: (tx: SqlDb) => Promise<T>): Promise<T>;
}

/** Conexão aberta: o composition root (src/app/) é quem fecha. */
export interface SqlConnection extends SqlDb {
  close(): Promise<void>;
}

/** Quanto uma operação espera na fila, com uma transação aberta, antes de virar erro (dev e testes). */
export const DEFAULT_QUEUE_TIMEOUT_MS = 5_000;

export interface SerialDbOptions {
  /**
   * Limite de espera na fila enquanto uma transação está aberta. Passado o limite, a operação falha
   * com `QueueTimeoutError` em vez de travar para sempre (o caso típico é usar o `db` de fora dentro
   * de `transaction`). `null` desliga o limite.
   */
  readonly queueTimeoutMs?: number | null;
}

export class QueueTimeoutError extends Error {
  constructor(waitedMs: number) {
    super(
      `Operação esperou ${String(waitedMs)} ms na fila com uma transação aberta. ` +
        'Dentro de db.transaction(fn), use o tx recebido por fn, não o db: ' +
        'senão a operação espera a própria transação acabar e trava.',
    );
    this.name = 'QueueTimeoutError';
  }
}

/** Transforma um comando síncrono (que pode lançar) numa Promise rejeitada em vez de exceção. */
export function later<T>(fn: () => T): Promise<T> {
  return new Promise((resolve) => {
    resolve(fn());
  });
}

interface Waiter {
  readonly isTransaction: boolean;
  readonly grant: () => void;
}

/** Fila de uma vaga só. Sabe se quem está com a vez é uma transação (para o erro de espera). */
class Queue {
  private held = false;
  private holderIsTransaction = false;
  private readonly waiters: Waiter[] = [];
  private readonly timeoutMs: number | null;

  constructor(timeoutMs: number | null) {
    this.timeoutMs = timeoutMs;
  }

  acquire(isTransaction: boolean): Promise<void> {
    if (!this.held) {
      this.held = true;
      this.holderIsTransaction = isTransaction;
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const waiter: Waiter = {
        isTransaction,
        grant: () => {
          clearTimeout(timer);
          resolve();
        },
      };
      const timeoutMs = this.timeoutMs;
      if (timeoutMs !== null) {
        const arm = (): void => {
          timer = setTimeout(() => {
            if (!this.holderIsTransaction) {
              // Quem está com a vez é um comando avulso (rápido): só continua esperando.
              arm();
              return;
            }
            this.waiters.splice(this.waiters.indexOf(waiter), 1);
            reject(new QueueTimeoutError(timeoutMs));
          }, timeoutMs);
        };
        arm();
      }
      this.waiters.push(waiter);
    });
  }

  release(): void {
    const next = this.waiters.shift();
    if (next === undefined) {
      this.held = false;
      this.holderIsTransaction = false;
      return;
    }
    this.holderIsTransaction = next.isTransaction;
    next.grant();
  }
}

/** O `tx` entregue a `transaction(fn)`: fala direto com o driver e morre quando `fn` termina. */
class TransactionHandle implements SqlDb {
  private active = true;
  private readonly driver: SqlDriver;

  constructor(driver: SqlDriver) {
    this.driver = driver;
  }

  finish(): void {
    this.active = false;
  }

  private ensureActive(): void {
    if (!this.active) {
      throw new Error('Este tx pertence a uma transação que já terminou.');
    }
  }

  query<T extends object = SqlRow>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    return later(() => {
      this.ensureActive();
    }).then(() => this.driver.query(sql, params) as Promise<T[]>);
  }

  execute(sql: string, params: readonly SqlValue[] = []): Promise<ExecuteResult> {
    return later(() => {
      this.ensureActive();
    }).then(() => this.driver.run(sql, params));
  }

  exec(script: string): Promise<void> {
    return later(() => {
      this.ensureActive();
    }).then(() => this.driver.exec(script));
  }

  transaction<T>(): Promise<T> {
    return Promise.reject(
      new Error('Transação dentro de transação não é suportada: use o mesmo tx.'),
    );
  }
}

class SerialDb implements SqlConnection {
  private readonly queue: Queue;
  private readonly driver: SqlDriver;

  constructor(driver: SqlDriver, options: SerialDbOptions) {
    this.driver = driver;
    this.queue = new Queue(
      options.queueTimeoutMs === undefined ? DEFAULT_QUEUE_TIMEOUT_MS : options.queueTimeoutMs,
    );
  }

  private async withTurn<T>(isTransaction: boolean, op: () => Promise<T>): Promise<T> {
    await this.queue.acquire(isTransaction);
    try {
      return await op();
    } finally {
      this.queue.release();
    }
  }

  query<T extends object = SqlRow>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    return this.withTurn(false, () => this.driver.query(sql, params) as Promise<T[]>);
  }

  execute(sql: string, params: readonly SqlValue[] = []): Promise<ExecuteResult> {
    return this.withTurn(false, () => this.driver.run(sql, params));
  }

  exec(script: string): Promise<void> {
    return this.withTurn(false, () => this.driver.exec(script));
  }

  transaction<T>(fn: (tx: SqlDb) => Promise<T>): Promise<T> {
    return this.withTurn(true, async () => {
      const tx = new TransactionHandle(this.driver);
      await this.driver.begin();
      let result: T;
      try {
        result = await fn(tx);
      } catch (error) {
        tx.finish();
        await this.rollbackQuietly();
        throw error;
      }
      tx.finish();
      try {
        await this.driver.commit();
      } catch (error) {
        await this.rollbackQuietly();
        throw error;
      }
      return result;
    });
  }

  close(): Promise<void> {
    return this.withTurn(false, () => this.driver.close());
  }

  /** O erro original é o que importa; se o motor já desfez a transação, o ROLLBACK falha à toa. */
  private async rollbackQuietly(): Promise<void> {
    try {
      await this.driver.rollback();
    } catch {
      // Sem transação ativa (o SQLite já desfez): nada a fazer.
    }
  }
}

export function createSerialDb(driver: SqlDriver, options: SerialDbOptions = {}): SqlConnection {
  return new SerialDb(driver, options);
}
