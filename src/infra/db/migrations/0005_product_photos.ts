// Migration v5 (passo 2.6, D-42): foto do produto. IMUTÁVEL depois do merge (hash congelado em
// migrate.test.ts).
//
// - `product_photos`: uma foto por produto, só deste aparelho. Fica **fora do sync** (o site ainda não
//   guarda foto; revisar na Fase 3) e entra no backup JSON como as outras tabelas.
// - A foto é a data URL WebP 400×400 (≤ ~60 KB de imagem, ≈ 80 mil caracteres em base64), que vai
//   direto no `<img src>`. É cadastro local: trocar = UPDATE, tirar = DELETE (não é livro-razão).
import type { Migration } from './types';

const sql = `
CREATE TABLE product_photos (
  product_id  TEXT PRIMARY KEY REFERENCES products (id),
  data_url    TEXT NOT NULL CHECK (substr(data_url, 1, 23) = 'data:image/webp;base64,' AND length(data_url) <= 80023),
  bytes       INTEGER NOT NULL CHECK (bytes > 0),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;
`;

export const migration0005: Migration = { version: 5, name: 'product_photos', sql };
