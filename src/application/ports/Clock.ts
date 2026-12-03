// Porta do relógio (CONTEXTO §5, CLAUDE.md regra 5). Toda data gravada vem daqui, nunca de
// `Date.now()`/`new Date()` espalhados pelo código.

export interface Clock {
  /** Agora em ISO-8601 UTC com milissegundos (`2026-12-03T12:00:00.000Z`). */
  nowIso(): string;
}
