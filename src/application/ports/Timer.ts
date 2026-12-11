// Porta do temporizador (passo 2.3): o backoff do sync agenda a próxima tentativa por aqui, para os
// testes controlarem o tempo sem relógio de verdade (CLAUDE.md regra 5).
export interface Timer {
  /** Chama `fn` daqui a `ms` milissegundos; devolve o que `cancel` recebe. */
  schedule(fn: () => void, ms: number): unknown;
  cancel(handle: unknown): void;
}
