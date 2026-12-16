// Foto do produto (passo 2.6, D-42): transforma a imagem escolhida na galeria ou na câmera num WebP
// quadrado. No app é um canvas do WebView (`src/infra/files/canvasPhotoEncoder.ts`); nos testes, um
// fake. A regra (recorte, tamanho, qualidade) fica em `src/domain/photo.ts`.

/** Imagem decodificada, pronta para ser codificada várias vezes (uma por qualidade tentada). */
export interface DecodedPhoto {
  readonly width: number;
  readonly height: number;
  /**
   * Desenha o recorte `side`×`side` a partir de (`sx`, `sy`) em `size`×`size` e codifica em WebP
   * com a qualidade dada (0–1). Devolve a data URL e o tamanho do arquivo em bytes.
   */
  encode(
    crop: { readonly sx: number; readonly sy: number; readonly side: number },
    size: number,
    quality: number,
  ): Promise<{ readonly dataUrl: string; readonly bytes: number }>;
  /** Solta a memória da imagem (fotos de câmera têm 12–50 MP). */
  release(): void;
}

export interface PhotoEncoder {
  /** `null` = o arquivo não é uma imagem que o aparelho saiba abrir. */
  decode(source: Blob): Promise<DecodedPhoto | null>;
}
