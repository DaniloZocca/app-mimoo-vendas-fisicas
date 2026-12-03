import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'neutral' | 'danger';
export type ButtonSize = 'compact' | 'md' | 'lg';

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  // Sobre roxo, texto branco; no resto, texto preto (CONTEXTO §8).
  primary: 'bg-roxo text-papel',
  secondary: 'bg-rosa text-tinta',
  neutral: 'bg-papel text-tinta',
  danger: 'bg-erro text-tinta',
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  // Mesmo alvo de 56 px, menos recuo e texto menor (cabeçalho com vários botões).
  compact: 'min-h-toque px-3 text-base',
  md: 'min-h-toque px-5 text-lg',
  lg: 'min-h-toque-lg px-6 text-xl',
};

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  variant?: ButtonVariant;
  /** md = 56 px (alvo mínimo); compact = 56 px com menos recuo; lg = 64 px (ação principal da tela). */
  size?: ButtonSize;
  fullWidth?: boolean;
  children: ReactNode;
}

export function Button({
  variant = 'neutral',
  size = 'md',
  fullWidth = false,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={[
        'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky',
        'inline-flex items-center justify-center gap-2 font-display font-semibold',
        'disabled:bg-cinza disabled:text-tinta-suave disabled:shadow-none',
        VARIANT_CLASS[variant],
        SIZE_CLASS[size],
        fullWidth ? 'w-full' : '',
      ].join(' ')}
      {...rest}
    >
      {children}
    </button>
  );
}
