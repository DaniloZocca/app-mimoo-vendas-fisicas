// Fotos dos produtos (passo 2.6, D-42) na tabela `product_photos`: só deste aparelho, fora do sync e do
// outbox (o site ainda não guarda foto). É cadastro local: gravar de novo substitui.
import type { Db } from './Db';

export interface ProductPhotoRow {
  readonly product_id: string;
  /** Data URL WebP (`data:image/webp;base64,...`), vai direto no `<img src>`. */
  readonly data_url: string;
  readonly bytes: number;
}

export interface PhotoRepo {
  /** Todas as fotos (uma consulta só, para a grade de Vender e a tela de preços). */
  listAll(db: Db): Promise<ProductPhotoRow[]>;
  /** Grava ou troca a foto do produto. */
  save(db: Db, row: ProductPhotoRow): Promise<void>;
  /** Tira a foto (volta a vaquinha). `false` = o produto não tinha foto. */
  remove(db: Db, productId: string): Promise<boolean>;
  /** O produto existe e não foi apagado. */
  productExists(db: Db, productId: string): Promise<boolean>;
}
