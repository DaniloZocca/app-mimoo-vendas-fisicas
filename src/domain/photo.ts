// Foto do produto (passo 2.6, D-42): a regra de como uma imagem da galeria ou da câmera vira a foto
// do card. Recorte quadrado no centro, 400×400 WebP e a menor perda de qualidade que caiba em
// ~40 KB (CONTEXTO RNF05). Quem desenha e codifica a imagem é o adaptador; aqui só a conta.

/** Lado da foto gravada, em pixels (o card mostra 64 px; 400 dá folga para telas densas). */
export const PHOTO_SIZE = 400;

/** Meta de tamanho da foto (RNF05: WebP ≤ 40 KB). */
export const PHOTO_TARGET_BYTES = 40_000;

/** Teto absoluto: acima disso nem a pior qualidade serve e a foto é recusada. */
export const PHOTO_MAX_BYTES = 60_000;

/** Qualidades tentadas, da melhor para a pior; para na primeira que cabe na meta. */
export const PHOTO_QUALITIES: readonly number[] = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35];

/** Prefixo do texto gravado no banco (data URL WebP em base64, vai direto no `<img src>`). */
export const PHOTO_PREFIX = 'data:image/webp;base64,';

/** Quadrado de origem (na imagem original) que vira a foto: o maior possível, centralizado. */
export interface SquareCrop {
  readonly sx: number;
  readonly sy: number;
  readonly side: number;
}

/** Recorte central: em pé corta em cima e embaixo; deitada corta dos lados. `null` = sem imagem. */
export function squareCrop(width: number, height: number): SquareCrop | null {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height)) return null;
  if (width <= 0 || height <= 0) return null;
  const side = Math.min(width, height);
  return { sx: Math.floor((width - side) / 2), sy: Math.floor((height - side) / 2), side };
}

/** Uma tentativa de codificação: a qualidade usada e quantos bytes deu. */
export interface PhotoAttempt {
  readonly quality: number;
  readonly bytes: number;
}

/**
 * Próximo passo do laço de qualidade, dadas as tentativas até aqui (na ordem de PHOTO_QUALITIES):
 * `accept` com a tentativa escolhida, `try` com a próxima qualidade, ou `too_big` se nem a pior
 * coube no teto.
 */
export type PhotoStep =
  | { readonly kind: 'accept'; readonly attempt: PhotoAttempt }
  | { readonly kind: 'try'; readonly quality: number }
  | { readonly kind: 'too_big' };

export function nextPhotoStep(attempts: readonly PhotoAttempt[]): PhotoStep {
  const last = attempts.at(-1);
  if (last !== undefined && last.bytes <= PHOTO_TARGET_BYTES) {
    return { kind: 'accept', attempt: last };
  }
  const next = PHOTO_QUALITIES[attempts.length];
  if (next !== undefined) return { kind: 'try', quality: next };
  // Nenhuma coube na meta: fica a menor que couber no teto.
  const smallest = attempts.reduce<PhotoAttempt | null>(
    (best, a) => (best === null || a.bytes < best.bytes ? a : best),
    null,
  );
  return smallest !== null && smallest.bytes <= PHOTO_MAX_BYTES
    ? { kind: 'accept', attempt: smallest }
    : { kind: 'too_big' };
}

/** Texto aceito como foto: data URL WebP, base64 e dentro do teto (≈ 4/3 dos bytes). */
export function isPhotoDataUrl(text: string): boolean {
  if (!text.startsWith(PHOTO_PREFIX)) return false;
  const body = text.slice(PHOTO_PREFIX.length);
  if (body.length === 0 || body.length > Math.ceil(PHOTO_MAX_BYTES / 3) * 4) return false;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(body);
}
