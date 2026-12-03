// Chave das leituras do histórico (1.7): quem grava venda ou estorno invalida. Fica num arquivo à
// parte para a tela Vender invalidar sem puxar a tela de histórico (lazy) para o JS inicial.
export const SALES_HISTORY_KEY = ['sales-history'] as const;

/** Vendas de hoje: o contador de Vender e o histórico (dia 0) dividem a mesma leitura. */
export const TODAY_SALES_KEY = [...SALES_HISTORY_KEY, 'day', 0] as const;
