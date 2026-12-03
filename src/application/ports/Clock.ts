// Porta do relógio (CONTEXTO §5, CLAUDE.md regra 5). Toda data gravada vem daqui, nunca de
// `Date.now()`/`new Date()` espalhados pelo código.

export interface Clock {
  /** Agora em ISO-8601 UTC com milissegundos (`2026-12-03T12:00:00.000Z`). */
  nowIso(): string;
  /**
   * Fuso do aparelho naquele instante, em minutos a leste de UTC (São Paulo = −180). Só para
   * mostrar e agrupar por dia local (1.7: vendas do dia; 1.11: data do CSV); gravar é sempre UTC.
   */
  offsetMinutesAt(iso: string): number;
}
