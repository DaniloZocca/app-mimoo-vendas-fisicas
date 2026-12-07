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
