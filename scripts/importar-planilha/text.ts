// Normalização de textos da planilha para comparar nomes escritos de jeitos diferentes
// ("PLA Silk  - Azul Safira" × "pla silk azul safira", "Configurações" × "configuracoes").

/** Minúsculas, sem acento, sem emoji/pontuação, espaços simples. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function tokens(text: string): string[] {
  const normalized = normalize(text);
  return normalized === '' ? [] : normalized.split(' ');
}

/** Espaços repetidos viram um; pontas aparadas. Mantém acentos e maiúsculas. */
export function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** "pla-matte-bege-elegoo": chave estável, legível e sem acento. */
export function slug(text: string): string {
  return normalize(text).replaceAll(' ', '-');
}

/** Lista separada por ";" ou quebra de linha ("Fidget;\nArticulado;") → itens aparados. */
export function splitList(text: string): string[] {
  return text
    .split(/[;\n]/)
    .map(tidy)
    .filter((item) => item !== '');
}

/** Palavras que não terminam bem um nome cortado ("Potenciômetros de"). */
const CONNECTORS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'para', 'com']);

/** Nome curto para o card (≤ max caracteres), cortado em palavra inteira e sem "(" aberto. */
export function shortName(name: string, max = 22): string {
  const clean = tidy(name);
  if (clean.length <= max) return clean;
  const words: string[] = [];
  for (const word of clean.split(' ')) {
    if ([...words, word].join(' ').length > max) break;
    words.push(word);
  }
  if (words.length === 0) return clean.slice(0, max);
  const open = words.findIndex((word) => word.includes('(') && !word.includes(')'));
  if (open > 0) words.length = open;
  while (words.length > 1) {
    const last = words[words.length - 1] ?? '';
    if (!CONNECTORS.has(last.toLowerCase()) && !/^[-–]$/.test(last)) break;
    words.pop();
  }
  return words.join(' ');
}
