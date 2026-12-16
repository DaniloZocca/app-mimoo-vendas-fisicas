// Foto do produto (passo 2.6, D-42): o dono escolhe uma imagem (galeria ou câmera) em Preços e custos
// e ela vira o WebP 400×400 do card. A imagem é codificada **antes** da transação (canvas é lento e
// assíncrono); a transação só confere o produto e grava. Sem outbox: a foto é só deste aparelho até
// o site ter onde guardá-la (Fase 3).
import {
  isPhotoDataUrl,
  nextPhotoStep,
  PHOTO_SIZE,
  squareCrop,
  type PhotoAttempt,
} from '@/domain/photo';
import type { Db } from '../ports/Db';
import type { PhotoEncoder } from '../ports/PhotoEncoder';
import type { PhotoRepo } from '../ports/PhotoRepo';

export interface ProductPhotoDeps {
  readonly db: Db;
  readonly photos: PhotoRepo;
  readonly encoder: PhotoEncoder;
}

export type ProductPhotoResult =
  | { readonly ok: true; readonly bytes: number }
  | {
      readonly ok: false;
      readonly error: 'not_an_image' | 'too_big' | 'product_not_found' | 'no_photo';
    };

export interface SetProductPhotoCommand {
  readonly productId: string;
  readonly source: Blob;
}

/** Codifica a imagem pelo laço de qualidade do domínio. `null` = não é imagem. */
async function encodePhoto(
  encoder: PhotoEncoder,
  source: Blob,
): Promise<{ dataUrl: string; bytes: number } | 'not_an_image' | 'too_big'> {
  const decoded = await encoder.decode(source);
  if (decoded === null) return 'not_an_image';
  try {
    const crop = squareCrop(decoded.width, decoded.height);
    if (crop === null) return 'not_an_image';
    const attempts: PhotoAttempt[] = [];
    const encoded = new Map<number, { dataUrl: string; bytes: number }>();
    for (;;) {
      const step = nextPhotoStep(attempts);
      if (step.kind === 'too_big') return 'too_big';
      if (step.kind === 'accept') {
        const chosen = encoded.get(step.attempt.quality);
        // O domínio só escolhe tentativas já feitas; se não, é erro de programação.
        if (chosen === undefined) throw new Error('Qualidade escolhida sem codificação');
        return chosen;
      }
      const result = await decoded.encode(crop, PHOTO_SIZE, step.quality);
      encoded.set(step.quality, result);
      attempts.push({ quality: step.quality, bytes: result.bytes });
    }
  } finally {
    decoded.release();
  }
}

/** Grava (ou troca) a foto do produto. */
export async function setProductPhoto(
  deps: ProductPhotoDeps,
  cmd: SetProductPhotoCommand,
): Promise<ProductPhotoResult> {
  if (!(await deps.photos.productExists(deps.db, cmd.productId))) {
    return { ok: false, error: 'product_not_found' };
  }
  const photo = await encodePhoto(deps.encoder, cmd.source);
  if (photo === 'not_an_image' || photo === 'too_big') return { ok: false, error: photo };
  // O canvas tem que devolver o que o banco aceita; se não, é o adaptador que está errado.
  if (!isPhotoDataUrl(photo.dataUrl)) return { ok: false, error: 'not_an_image' };
  return deps.db.transaction(async (tx): Promise<ProductPhotoResult> => {
    if (!(await deps.photos.productExists(tx, cmd.productId))) {
      return { ok: false, error: 'product_not_found' };
    }
    await deps.photos.save(tx, {
      product_id: cmd.productId,
      data_url: photo.dataUrl,
      bytes: photo.bytes,
    });
    return { ok: true, bytes: photo.bytes };
  });
}

/** Tira a foto do produto (o card volta a mostrar a vaquinha). */
export function removeProductPhoto(
  deps: Pick<ProductPhotoDeps, 'db' | 'photos'>,
  productId: string,
): Promise<ProductPhotoResult> {
  return deps.db.transaction(async (tx): Promise<ProductPhotoResult> => {
    const removed = await deps.photos.remove(tx, productId);
    return removed ? { ok: true, bytes: 0 } : { ok: false, error: 'no_photo' };
  });
}
