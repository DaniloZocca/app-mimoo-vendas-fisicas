// Toque e toque longo sem somar item por engano (passo 1.5). O +1 sai no `click` (toque completo),
// nunca no pointerdown/touchstart: rolar a grade com o dedo em cima de um card não soma. O toque
// longo (~450 ms) é cancelado se o dedo mexer mais de ~10 px, a lista rolar ou o navegador mandar
// pointercancel; o click que vem ao soltar depois dele é ignorado. Lógica pura: o hook usePress
// liga isto aos eventos e ao setTimeout.

export const LONG_PRESS_MS = 450;
export const MOVE_TOLERANCE_PX = 10;

/** Agenda `fn` depois de `ms`; devolve a função que cancela. */
export type Schedule = (fn: () => void, ms: number) => () => void;

export interface PressPoint {
  readonly clientX: number;
  readonly clientY: number;
}

export interface PressOptions {
  readonly onTap: () => void;
  /** Sem ele, segurar e soltar é um toque normal. */
  readonly onLongPress?: () => void;
  readonly schedule: Schedule;
}

export interface Press {
  pointerDown(point: PressPoint): void;
  pointerMove(point: PressPoint): void;
  pointerUp(): void;
  pointerCancel(): void;
  /** A grade (ou a página) rolou. */
  scroll(): void;
  click(): void;
  dispose(): void;
}

type State = 'idle' | 'pressing' | 'cancelled' | 'long';

export function createPress({ onTap, onLongPress, schedule }: PressOptions): Press {
  let state: State = 'idle';
  let origin: PressPoint = { clientX: 0, clientY: 0 };
  let cancelTimer: (() => void) | null = null;

  function stopTimer(): void {
    cancelTimer?.();
    cancelTimer = null;
  }

  function cancel(): void {
    if (state !== 'pressing') return;
    stopTimer();
    state = 'cancelled';
  }

  return {
    pointerDown(point) {
      stopTimer();
      state = 'pressing';
      origin = point;
      if (onLongPress === undefined) return;
      cancelTimer = schedule(() => {
        cancelTimer = null;
        if (state !== 'pressing') return;
        state = 'long';
        onLongPress();
      }, LONG_PRESS_MS);
    },
    pointerMove(point) {
      if (state !== 'pressing') return;
      const dx = point.clientX - origin.clientX;
      const dy = point.clientY - origin.clientY;
      if (dx * dx + dy * dy > MOVE_TOLERANCE_PX * MOVE_TOLERANCE_PX) cancel();
    },
    pointerUp() {
      stopTimer();
    },
    pointerCancel: cancel,
    scroll: cancel,
    click() {
      const tap = state === 'idle' || state === 'pressing';
      stopTimer();
      state = 'idle';
      if (tap) onTap();
    },
    dispose: stopTimer,
  };
}
