// Aviso curto acima da barra de baixo (CONTEXTO §9): "V-A-0042 · R$ 95,00". O "Desfazer" entra no 1.7.
import type { ReactNode } from 'react';

export interface ToastProps {
  readonly children: ReactNode;
  readonly tone?: 'ok' | 'erro';
}

const TONE_CLASS = { ok: 'bg-ok', erro: 'bg-erro' } as const;

export function Toast({ children, tone = 'ok' }: ToastProps) {
  return (
    <div
      role="status"
      className={[
        'border-chunky rounded-chunky shadow-chunky px-4 py-3 text-tinta',
        'font-display text-lg font-semibold tabular-nums',
        'transition-[opacity,transform] duration-150 starting:translate-y-2 starting:opacity-0',
        TONE_CLASS[tone],
      ].join(' ')}
    >
      {children}
    </div>
  );
}
