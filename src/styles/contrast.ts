// Contraste WCAG 2.x dos tokens de tokens.css, por tema. Usado pelo teste de contraste (texto ≥ 4,5:1, WCAG 1.4.3;
// contornos, foco e elementos de UI ≥ 3:1, WCAG 1.4.11). Funções puras: recebem o CSS como texto.

export const MIN_TEXT = 4.5;
export const MIN_UI = 3;

export type ThemeName = 'padrao' | 'sol' | 'noite';
export const THEME_NAMES: readonly ThemeName[] = ['padrao', 'sol', 'noite'];

export interface ParsedTokens {
  /** Paleta: nome do token (sem --color-) → hex. */
  palette: Record<string, string>;
  /** Tema → variável semântica (sem --) → nome do token da paleta. */
  themes: Record<string, Record<string, string>>;
}

export function parseTokens(css: string): ParsedTokens {
  const palette: Record<string, string> = {};
  for (const m of css.matchAll(/--color-([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    const [, name, hex] = m;
    if (name && hex) palette[name] = hex.toLowerCase();
  }
  const themes: Record<string, Record<string, string>> = {};
  for (const m of css.matchAll(/\[data-tema='(\w+)'\]\s*\{([^}]*)\}/g)) {
    const [, theme, body] = m;
    if (!theme || body === undefined) continue;
    const vars: Record<string, string> = {};
    for (const v of body.matchAll(/--([\w-]+):\s*var\(--color-([\w-]+)\)\s*;/g)) {
      const [, name, token] = v;
      if (name && token) vars[name] = token;
    }
    themes[theme] = vars;
  }
  return { palette, themes };
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = channel((n >> 16) & 0xff);
  const g = channel((n >> 8) & 0xff);
  const b = channel(n & 0xff);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Uma cor da lista: token da paleta (ex.: 'roxo') ou variável do tema com '$' (ex.: '$fundo'). */
type ColorRef = string;

export interface TextPair {
  fg: ColorRef;
  bg: ColorRef;
  where: string;
}

/** Todos os pares de texto/fundo usados nos componentes e na tela /design. */
export const TEXT_PAIRS: readonly TextPair[] = [
  { fg: '$texto', bg: '$fundo', where: 'títulos e texto sobre o fundo do tema' },
  { fg: '$texto-suave', bg: '$fundo', where: 'texto secundário sobre o fundo' },
  { fg: 'tinta', bg: 'papel', where: 'cards, botão neutro, badge "restam N"' },
  { fg: 'tinta-suave', bg: 'papel', where: 'texto pequeno em card' },
  { fg: 'tinta-suave', bg: 'cinza', where: 'botão desabilitado' },
  { fg: 'tinta', bg: 'cinza', where: 'card esgotado' },
  { fg: 'papel', bg: 'roxo', where: 'botão primário, contador do carrinho, tema ativo' },
  { fg: 'papel', bg: 'roxo-escuro', where: 'roxo pressionado' },
  { fg: 'papel', bg: 'tinta', where: 'amostra tinta' },
  { fg: 'tinta', bg: 'roxo-claro', where: 'item selecionado' },
  { fg: 'tinta', bg: 'rosa', where: 'botão secundário' },
  { fg: 'tinta', bg: 'rosa-claro', where: 'fundo rosado' },
  { fg: 'tinta', bg: 'ok', where: 'concluído, saldo ok' },
  { fg: 'tinta', bg: 'alerta', where: 'badge "restam N" com saldo ≤ 2' },
  { fg: 'tinta', bg: 'erro', where: 'botão perigo, badge "esgotado"' },
];

/** Preenchimentos de componentes que ficam direto sobre o fundo do tema (botões, cards, chips de tema). */
export const UI_FILLS: readonly string[] = [
  'papel',
  'roxo',
  'rosa',
  'cinza',
  'ok',
  'alerta',
  'erro',
];

export interface Check {
  theme: ThemeName;
  kind: 'texto' | 'ui';
  label: string;
  ratio: number;
  min: number;
}

function resolve(
  tokens: ParsedTokens,
  theme: ThemeName,
  ref: ColorRef,
): { name: string; hex: string } {
  const name = ref.startsWith('$') ? tokens.themes[theme]?.[ref.slice(1)] : ref;
  const hex = name === undefined ? undefined : tokens.palette[name];
  if (name === undefined || hex === undefined) {
    throw new Error(`Cor não encontrada no tema ${theme}: ${ref}`);
  }
  return { name, hex };
}

/** Calcula todos os contrastes exigidos, em cada tema. */
export function contrastChecks(tokens: ParsedTokens): Check[] {
  const checks: Check[] = [];
  for (const theme of THEME_NAMES) {
    for (const pair of TEXT_PAIRS) {
      const fg = resolve(tokens, theme, pair.fg);
      const bg = resolve(tokens, theme, pair.bg);
      checks.push({
        theme,
        kind: 'texto',
        label: `${fg.name} sobre ${bg.name} (${pair.where})`,
        ratio: contrastRatio(fg.hex, bg.hex),
        min: MIN_TEXT,
      });
    }

    const fundo = resolve(tokens, theme, '$fundo');
    const foco = resolve(tokens, theme, '$foco');
    checks.push({
      theme,
      kind: 'ui',
      label: `anel de foco ${foco.name} sobre ${fundo.name}`,
      ratio: contrastRatio(foco.hex, fundo.hex),
      min: MIN_UI,
    });

    // Limite do componente (WCAG 1.4.11): o contorno OU o próprio preenchimento precisa se destacar do fundo.
    const borda = resolve(tokens, theme, '$borda');
    const bordaRatio = contrastRatio(borda.hex, fundo.hex);
    for (const fill of UI_FILLS) {
      const f = resolve(tokens, theme, fill);
      const fillRatio = contrastRatio(f.hex, fundo.hex);
      const viaBorda = bordaRatio >= fillRatio;
      checks.push({
        theme,
        kind: 'ui',
        label: viaBorda
          ? `componente ${f.name}: contorno ${borda.name} sobre ${fundo.name}`
          : `componente ${f.name}: preenchimento sobre ${fundo.name}`,
        ratio: Math.max(bordaRatio, fillRatio),
        min: MIN_UI,
      });
    }

    // Contornos finos de chips e badges dentro dos cards.
    for (const inner of ['papel', 'rosa-claro', 'alerta', 'erro', 'roxo']) {
      checks.push({
        theme,
        kind: 'ui',
        label: `contorno fino tinta em badge/área ${inner}`,
        ratio: contrastRatio(
          resolve(tokens, theme, 'tinta').hex,
          resolve(tokens, theme, inner).hex,
        ),
        min: MIN_UI,
      });
    }
  }
  return checks;
}
