// `PhotoRepo` sobre `product_photos` (passo 2.6, D-42): cadastro local, fora do outbox. Gravar de novo
// troca a foto (UPSERT); tirar apaga a linha.
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import type { PhotoRepo, ProductPhotoRow } from '@/application/ports/PhotoRepo';

export function createSqlPhotoRepo(clock: Clock): PhotoRepo {
  return {
    listAll(db: Db): Promise<ProductPhotoRow[]> {
      return db.query<ProductPhotoRow>(
        'SELECT ph.product_id, ph.data_url, ph.bytes FROM product_photos ph ' +
          'JOIN products p ON p.id = ph.product_id WHERE p.deleted_at IS NULL ' +
          'ORDER BY ph.product_id',
      );
    },
    async save(db: Db, row: ProductPhotoRow): Promise<void> {
      const now = clock.nowIso();
      await db.execute(
        'INSERT INTO product_photos (product_id, data_url, bytes, created_at, updated_at) ' +
          'VALUES (?, ?, ?, ?, ?) ON CONFLICT (product_id) DO UPDATE SET ' +
          'data_url = excluded.data_url, bytes = excluded.bytes, updated_at = excluded.updated_at',
        [row.product_id, row.data_url, row.bytes, now, now],
      );
    },
    async remove(db: Db, productId: string): Promise<boolean> {
      const { changes } = await db.execute('DELETE FROM product_photos WHERE product_id = ?', [
        productId,
      ]);
      return changes > 0;
    },
    async productExists(db: Db, productId: string): Promise<boolean> {
      const rows = await db.query<{ n: number }>(
        'SELECT count(*) AS n FROM products WHERE id = ? AND deleted_at IS NULL',
        [productId],
      );
      return (rows[0]?.n ?? 0) > 0;
    },
  };
}
