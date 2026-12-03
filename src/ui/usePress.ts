// Liga createPress (press.ts) aos eventos do botão, à rolagem da página e ao setTimeout.
import { useEffect, useRef, type PointerEvent } from 'react';
import { createPress, type Press } from './press';

export interface PressHandlers {
  onPointerDown: (event: PointerEvent) => void;
  onPointerMove: (event: PointerEvent) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onClick: () => void;
  /** Sem o menu de contexto do Android no toque longo. */
  onContextMenu: (event: { preventDefault: () => void }) => void;
}

const schedule = (fn: () => void, ms: number): (() => void) => {
  const id = window.setTimeout(fn, ms);
  return () => {
    window.clearTimeout(id);
  };
};

export function usePress(onTap: () => void, onLongPress?: () => void): PressHandlers {
  // Os callbacks mais novos ficam numa ref: o Press é criado uma vez por botão.
  const callbacks = useRef({ onTap, onLongPress });
  useEffect(() => {
    callbacks.current = { onTap, onLongPress };
  });
  const press = useRef<Press | null>(null);
  const hasLongPress = onLongPress !== undefined;

  function get(): Press {
    press.current ??= createPress({
      onTap: () => {
        callbacks.current.onTap();
      },
      onLongPress: hasLongPress
        ? () => {
            callbacks.current.onLongPress?.();
          }
        : undefined,
      schedule,
    });
    return press.current;
  }

  useEffect(() => {
    // Rolagem de qualquer contêiner (captura) cancela o toque em andamento.
    const onScroll = (): void => press.current?.scroll();
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll, { capture: true });
      press.current?.dispose();
    };
  }, []);

  return {
    onPointerDown: (event) => {
      if (event.button !== 0) return;
      get().pointerDown(event);
    },
    onPointerMove: (event) => {
      get().pointerMove(event);
    },
    onPointerUp: () => {
      get().pointerUp();
    },
    onPointerCancel: () => {
      get().pointerCancel();
    },
    onClick: () => {
      get().click();
    },
    onContextMenu: (event) => {
      if (hasLongPress) event.preventDefault();
    },
  };
}
