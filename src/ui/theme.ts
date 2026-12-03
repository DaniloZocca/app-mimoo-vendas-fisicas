import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

/** Temas do app (CONTEXTO §8). O valor vai em `data-tema` no `<html>` e troca as variáveis de tokens.css. */
export const THEMES = ['padrao', 'sol', 'noite'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_LABEL: Record<Theme, string> = {
  padrao: 'Padrão',
  sol: 'Sol',
  noite: 'Noite',
};

/**
 * Cor dos ícones das barras do sistema (relógio, bateria, navegação) para cada tema. O app é edge-to-edge e escolhe o
 * tema por conta própria, então não segue o modo escuro do celular: fundo claro pede ícones escuros.
 */
export function systemBarsStyleFor(theme: Theme): SystemBarsStyle {
  return theme === 'noite' ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
}

export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  root.dataset.tema = theme;
  if (Capacitor.isNativePlatform()) {
    // Só visual: se falhar, o app segue funcionando com os ícones na cor anterior.
    SystemBars.setStyle({ style: systemBarsStyleFor(theme) }).catch(() => undefined);
  }
}
