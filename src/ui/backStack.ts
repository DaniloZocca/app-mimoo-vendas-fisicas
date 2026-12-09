// Quem responde ao Voltar do Android (ensaio de 2026-12-09): a folha aberta fecha antes de tudo;
// sem folha, a subtela com botão Voltar volta; sem nenhum, o App decide (aba → Vender, Vender → sair).
// Camada maior ganha; na mesma camada, quem se registrou por último (a ordem dos efeitos do React
// roda filhos antes dos pais, por isso a camada e não só a ordem).
export type BackLayer = 'screen' | 'sheet';

const RANK: Record<BackLayer, number> = { screen: 0, sheet: 1 };

export interface BackStack {
  /** Registra um tratador; devolve a função que o tira. */
  push(layer: BackLayer, handler: () => void): () => void;
  /** Roda o tratador do topo. false = ninguém tratou. */
  handle(): boolean;
}

export function createBackStack(): BackStack {
  let seq = 0;
  const entries: { id: number; rank: number; handler: () => void }[] = [];
  return {
    push(layer, handler) {
      const entry = { id: ++seq, rank: RANK[layer], handler };
      entries.push(entry);
      return () => {
        const i = entries.indexOf(entry);
        if (i >= 0) entries.splice(i, 1);
      };
    },
    handle() {
      let top: (typeof entries)[number] | null = null;
      for (const e of entries) {
        if (top === null || e.rank > top.rank || (e.rank === top.rank && e.id > top.id)) top = e;
      }
      if (top === null) return false;
      top.handler();
      return true;
    },
  };
}

/** A pilha do app (uma só tela por vez). */
export const backStack: BackStack = createBackStack();
