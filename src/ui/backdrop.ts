// Fundo escurecido da folha: fecha só com um toque que começou nele. O click de soltar o dedo depois
// do toque longo que abriu a folha cai no fundo (que nasceu embaixo do dedo) e não pode fechá-la.
export interface BackdropGuard {
  pointerDown(): void;
  /** true = o toque começou no fundo: feche a folha. */
  click(): boolean;
}

export function createBackdropGuard(): BackdropGuard {
  let pressed = false;
  return {
    pointerDown() {
      pressed = true;
    },
    click() {
      const close = pressed;
      pressed = false;
      return close;
    },
  };
}
