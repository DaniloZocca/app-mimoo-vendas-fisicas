// Aviso curto acima da barra de baixo (CONTEXTO §9): "V-A-0042 · R$ 95,00 · Desfazer". A ação
// (Desfazer, 1.7) é um botão de 56 px dentro do aviso; o resto do aviso não captura toques.
import type { ReactNode } from 'react';

export interface ToastAction {
  readonly label: string;
  readonly onClick: () => void;
  readonly disabled?: boolean;
}

export interface ToastProps {
  readonly children: ReactNode;
  readonly tone?: 'ok' | 'erro';
  readonly action?: ToastAction;
}

const TONE_CLASS = { ok: 'bg-ok', erro: 'bg-erro' } as const;

export function Toast({ children, tone = 'ok', action }: ToastProps) {
  return (
    <div
      role="status"
      className={[
        'border-chunky rounded-chunky shadow-chunky flex items-center gap-3 py-2 pr-2 pl-4 text-tinta',
        'font-display text-lg font-semibold tabular-nums',
        'transition-[opacity,transform] duration-150 starting:translate-y-2 starting:opacity-0',
        action ? '' : 'min-h-toque pr-4',
        TONE_CLASS[tone],
      ].join(' ')}
    >
      <span className="min-w-0 flex-1">{children}</span>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          disabled={action.disabled}
          className={[
            'toque pressiona foco-chunky border-chunky rounded-chunky-sm shadow-chunky-sm',
            'pointer-events-auto min-h-toque shrink-0 bg-papel px-4 text-tinta',
            'disabled:bg-cinza disabled:shadow-none',
          ].join(' ')}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
