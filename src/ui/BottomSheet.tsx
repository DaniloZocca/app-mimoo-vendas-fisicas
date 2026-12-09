// Folha de baixo (CONTEXTO §8): variação, carrinho, aviso e cobrança. Ao alcance do polegar, com a
// safe area embaixo. Entra deslizando (só transform, 120 ms); fundo escurecido sem blur.
import { useEffect, useId, useState, type ReactNode } from 'react';
import { createBackdropGuard } from './backdrop';
import { useBackHandler } from './useBackHandler';

export interface BottomSheetProps {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** Ações fixas no pé da folha (Concluir, Sim/Não). */
  readonly footer?: ReactNode;
}

export function BottomSheet({ title, onClose, children, footer }: BottomSheetProps) {
  const titleId = useId();
  // O fundo só fecha com um toque que começou nele (backdrop.ts).
  const [guard] = useState(createBackdropGuard);
  // Voltar do Android fecha a folha antes de mexer na tela embaixo.
  useBackHandler('sheet', onClose);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end">
      <button
        type="button"
        aria-label="Fechar"
        tabIndex={-1}
        onPointerDown={() => {
          guard.pointerDown();
        }}
        onClick={() => {
          if (guard.click()) onClose();
        }}
        className="toque absolute inset-0 bg-tinta/60 transition-opacity duration-150 starting:opacity-0"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={[
          'border-chunky relative flex max-h-[85dvh] flex-col rounded-t-chunky border-b-0 bg-fundo text-texto',
          'transition-transform duration-150 ease-chunky starting:translate-y-full',
          'pr-[calc(1rem+var(--safe-right))] pl-[calc(1rem+var(--safe-left))]',
        ].join(' ')}
      >
        <header className="flex items-center justify-between gap-3 pt-4 pb-2">
          <h2 id={titleId} className="min-w-0 text-2xl font-semibold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky-sm min-h-toque min-w-toque shrink-0 bg-papel px-3 font-display text-lg font-semibold text-tinta"
          >
            Fechar
          </button>
        </header>
        {/* Folga à direita e embaixo para a sombra dura (4 px) não ser cortada pela rolagem. */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain pt-2 pr-1.5 pb-4">
          {children}
        </div>
        {footer && <footer className="pb-safe flex flex-col gap-3 pt-2">{footer}</footer>}
        {!footer && <div className="pb-safe" />}
      </section>
    </div>
  );
}
