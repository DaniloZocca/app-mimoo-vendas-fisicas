/** Temas do app (CONTEXTO §8). O valor vai em `data-tema` no `<html>` e troca as variáveis de tokens.css. */
export const THEMES = ['padrao', 'sol', 'noite'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_LABEL: Record<Theme, string> = {
  padrao: 'Padrão',
  sol: 'Sol',
  noite: 'Noite',
};

export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  root.dataset.tema = theme;
}
