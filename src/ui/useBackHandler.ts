// Liga uma tela ou folha ao Voltar do Android (backStack.ts). Sem `handler`, não registra.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { backStack, type BackLayer } from './backStack';

export function useBackHandler(layer: BackLayer, handler: (() => void) | undefined): void {
  const latest = useRef(handler);
  // Sempre o tratador do último render, sem tirar e pôr de novo na pilha (a ordem importa).
  useLayoutEffect(() => {
    latest.current = handler;
  });
  const active = handler !== undefined;
  useEffect(() => {
    if (!active) return;
    return backStack.push(layer, () => {
      latest.current?.();
    });
  }, [layer, active]);
}
