// Filamentos da aba Configurações e o mapa "texto de material da Precificação → filamento"
// (CONTEXTO §12, problema 2: o XLOOKUP só achava texto idêntico).
import { normalize, slug, tidy, tokens } from './text.ts';

/** Tipos de material conhecidos, do mais específico para o mais genérico. */
export const MATERIALS = [
  'PLA High Speed',
  'PLA Basic',
  'PLA Matte',
  'PLA Silk',
  'PLA Galaxy',
  'PLA Velvet',
  'PLA-CF',
  'PETG',
  'PLA',
] as const;

export interface ParsedFilamentName {
  readonly material: string;
  readonly color: string;
}

/** "PLA Silk  - Azul Safira" → { material: "PLA Silk", color: "Azul Safira" }. */
export function parseFilamentName(name: string): ParsedFilamentName {
  const clean = tidy(name);
  const lower = normalize(clean);
  const material =
    MATERIALS.find((candidate) => {
      const prefix = normalize(candidate);
      return lower === prefix || lower.startsWith(`${prefix} `);
    }) ?? 'Outro';
  const rest = material === 'Outro' ? clean : clean.slice(material.length);
  const color = tidy(rest.replace(/^[\s\-–]+/, '').replace(/^\([^)]*\)\s*-?\s*/, ''));
  return { material, color: color === '' ? clean : color };
}

/** Chave estável do filamento: material + cor + marca ("pla-matte-bege-elegoo"). */
export function filamentKey(name: string, brand: string): string {
  return slug(`${name} ${brand}`);
}

export interface FilamentRef {
  readonly key: string;
  readonly name: string;
  readonly brand: string;
}

export type Confidence = 'exata' | 'provavel' | 'ambigua' | 'sem_correspondencia' | 'sem_filamento';

export interface FilamentProposal {
  readonly filament: string | null;
  readonly confidence: Confidence;
  readonly candidates: readonly string[];
}

/**
 * Propõe o filamento para um texto de material ("PLA Matte Bege - Elegoo "). A marca, se vier
 * no texto, restringe a busca; o filamento precisa conter todas as outras palavras do texto.
 * Igualdade de palavras → "exata"; um só candidato → "provavel"; vários → "ambigua" (o primeiro
 * vira a proposta); sem candidato com a marca, tenta sem ela.
 */
export function proposeFilament(
  materialText: string,
  filaments: readonly FilamentRef[],
): FilamentProposal {
  const words = tokens(materialText);
  if (words.length === 0) return { filament: null, confidence: 'sem_filamento', candidates: [] };

  const brands = new Set(filaments.flatMap((f) => tokens(f.brand)));
  const brandWords = words.filter((word) => brands.has(word));
  const nameWords = words.filter((word) => !brands.has(word));

  const search = (withBrand: boolean): FilamentRef[] =>
    filaments.filter((f) => {
      const fBrand = new Set(tokens(f.brand));
      if (withBrand && !brandWords.every((word) => fBrand.has(word))) return false;
      const fName = new Set(tokens(f.name));
      return nameWords.every((word) => fName.has(word));
    });

  let candidates = search(true);
  let relaxed = false;
  if (candidates.length === 0 && brandWords.length > 0) {
    candidates = search(false);
    relaxed = true;
  }
  const keys = candidates.map((f) => f.key);
  const first = candidates[0];
  if (first === undefined) {
    return { filament: null, confidence: 'sem_correspondencia', candidates: [] };
  }
  const exact = candidates.find((f) => tokens(f.name).length === nameWords.length);
  if (!relaxed && exact !== undefined) {
    return { filament: exact.key, confidence: 'exata', candidates: keys };
  }
  if (candidates.length === 1) {
    return { filament: first.key, confidence: 'provavel', candidates: keys };
  }
  return { filament: (exact ?? first).key, confidence: 'ambigua', candidates: keys };
}
