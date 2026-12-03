// Porta do outbox (CONTEXTO §5 e §11). Cada escrita de negócio enfileira, na mesma transação, a
// operação que o sync (Fase 2) vai enviar ao site. Nesta fase o outbox só grava; nada sai do aparelho.
import type { Db } from './Db';

/** Valor que cabe em JSON sem perda (dinheiro já em inteiros, CLAUDE.md regra 1). */
export type JsonValue =
  string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

export type OutboxOperation = 'insert' | 'update' | 'delete';

export interface OutboxOp {
  /** Nome da tabela (`sales`, `stock_movements`…). */
  readonly entity: string;
  /** Id (ULID) do registro afetado. */
  readonly entityId: string;
  readonly op: OutboxOperation;
  /** O registro como o servidor deve recebê-lo. */
  readonly payload: JsonValue;
}

export interface Outbox {
  /** Grava a operação usando o `tx` da transação do caso de uso (ou tudo entra, ou nada). */
  enqueue(op: OutboxOp, tx: Db): Promise<void>;
}
