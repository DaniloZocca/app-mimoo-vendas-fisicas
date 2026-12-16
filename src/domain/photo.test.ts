import { describe, expect, it } from 'vitest';
import {
  isPhotoDataUrl,
  nextPhotoStep,
  PHOTO_MAX_BYTES,
  PHOTO_PREFIX,
  PHOTO_QUALITIES,
  PHOTO_TARGET_BYTES,
  squareCrop,
  type PhotoAttempt,
} from './photo';

describe('squareCrop', () => {
  it('foto em pé corta em cima e embaixo, centralizado', () => {
    expect(squareCrop(3000, 4000)).toEqual({ sx: 0, sy: 500, side: 3000 });
  });

  it('foto deitada corta dos lados', () => {
    expect(squareCrop(1921, 1080)).toEqual({ sx: 420, sy: 0, side: 1080 });
  });

  it('quadrada fica inteira', () => {
    expect(squareCrop(400, 400)).toEqual({ sx: 0, sy: 0, side: 400 });
  });

  it('sem tamanho ou tamanho quebrado não é imagem', () => {
    expect(squareCrop(0, 400)).toBeNull();
    expect(squareCrop(400, -1)).toBeNull();
    expect(squareCrop(400.5, 400)).toBeNull();
    expect(squareCrop(400, Number.NaN)).toBeNull();
  });
});

describe('nextPhotoStep', () => {
  const q = (i: number): number => {
    const value = PHOTO_QUALITIES[i];
    if (value === undefined) throw new Error('qualidade fora da lista');
    return value;
  };

  it('começa pela melhor qualidade', () => {
    expect(nextPhotoStep([])).toEqual({ kind: 'try', quality: q(0) });
  });

  it('aceita a primeira que cabe em 40 KB', () => {
    const attempt = { quality: q(0), bytes: PHOTO_TARGET_BYTES };
    expect(nextPhotoStep([attempt])).toEqual({ kind: 'accept', attempt });
  });

  it('acima da meta tenta a próxima qualidade', () => {
    expect(nextPhotoStep([{ quality: q(0), bytes: PHOTO_TARGET_BYTES + 1 }])).toEqual({
      kind: 'try',
      quality: q(1),
    });
  });

  it('nenhuma na meta: fica a menor que cabe no teto', () => {
    const attempts: PhotoAttempt[] = PHOTO_QUALITIES.map((quality, i) => ({
      quality,
      bytes: PHOTO_MAX_BYTES - 10 + (i === 2 ? -100 : 0),
    }));
    expect(nextPhotoStep(attempts)).toEqual({
      kind: 'accept',
      attempt: { quality: q(2), bytes: PHOTO_MAX_BYTES - 110 },
    });
  });

  it('nem a pior cabe no teto: recusa', () => {
    const attempts = PHOTO_QUALITIES.map((quality) => ({ quality, bytes: PHOTO_MAX_BYTES + 1 }));
    expect(nextPhotoStep(attempts)).toEqual({ kind: 'too_big' });
  });
});

describe('isPhotoDataUrl', () => {
  it('aceita data URL WebP em base64', () => {
    expect(isPhotoDataUrl(`${PHOTO_PREFIX}UklGRg==`)).toBe(true);
    expect(isPhotoDataUrl(`${PHOTO_PREFIX}${'A'.repeat(80_000)}`)).toBe(true);
  });

  it('recusa outro formato, vazio, lixo ou grande demais', () => {
    expect(isPhotoDataUrl('data:image/png;base64,UklGRg==')).toBe(false);
    expect(isPhotoDataUrl(PHOTO_PREFIX)).toBe(false);
    expect(isPhotoDataUrl(`${PHOTO_PREFIX}não é base64`)).toBe(false);
    expect(isPhotoDataUrl(`${PHOTO_PREFIX}${'A'.repeat(80_004)}`)).toBe(false);
  });
});
