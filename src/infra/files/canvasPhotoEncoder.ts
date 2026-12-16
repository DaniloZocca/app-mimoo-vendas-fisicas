// Foto do produto (passo 2.6, D-42) no WebView: `createImageBitmap` abre a imagem já virada como a
// câmera gravou (EXIF), um `<canvas>` recorta e reduz, e `toBlob` codifica em WebP. Tudo no aparelho,
// sem rede e sem dependência nova. As contas (recorte e qualidade) ficam no domínio.
import type { DecodedPhoto, PhotoEncoder } from '@/application/ports/PhotoEncoder';

const WEBP = 'image/webp';

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Não deu para ler a foto'));
    };
    reader.readAsDataURL(blob);
  });
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, WEBP, quality);
  });
}

export function createCanvasPhotoEncoder(): PhotoEncoder {
  return {
    async decode(source: Blob): Promise<DecodedPhoto | null> {
      let bitmap: ImageBitmap;
      try {
        bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
      } catch {
        return null;
      }
      const canvas = document.createElement('canvas');
      return {
        width: bitmap.width,
        height: bitmap.height,
        async encode(crop, size, quality) {
          canvas.width = size;
          canvas.height = size;
          const context = canvas.getContext('2d');
          if (context === null) throw new Error('Canvas indisponível');
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          // Fundo branco: PNG transparente não vira preto no WebP com perda.
          context.fillStyle = 'white';
          context.fillRect(0, 0, size, size);
          context.drawImage(bitmap, crop.sx, crop.sy, crop.side, crop.side, 0, 0, size, size);
          const blob = await toBlob(canvas, quality);
          // WebView sem WebP devolve PNG: o caso de uso recusa (não é o formato do banco).
          if (blob?.type !== WEBP) return { dataUrl: '', bytes: 1 };
          return { dataUrl: await readAsDataUrl(blob), bytes: blob.size };
        },
        release() {
          bitmap.close();
          canvas.width = 0;
          canvas.height = 0;
        },
      };
    },
  };
}
