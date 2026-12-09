// Portas do retorno físico do aparelho (passo 1.12, D-34): vibração curta ao tocar e tela ligada
// enquanto Vender está aberta. Os adaptadores ficam em `src/infra/device/`.

/** Vibração curta (impacto leve, CONTEXTO §8). Pode falhar: quem chama ignora o erro. */
export interface Haptics {
  tap(): Promise<void>;
}

/** Liga ou desliga a flag que impede a tela de apagar sozinha. */
export interface ScreenAwake {
  setKeepOn(on: boolean): Promise<void>;
}

/**
 * Botão Voltar do Android (ensaio de 2026-12-09). Sem ninguém ouvindo, o Android fecha o app em
 * qualquer tela; `listen` faz o Voltar chegar ao app e `leaveApp` só põe o app em segundo plano
 * (o carrinho na memória continua lá ao voltar).
 */
export interface SystemBack {
  /** Devolve a função que para de ouvir. */
  listen(onBack: () => void): () => void;
  leaveApp(): void;
}
