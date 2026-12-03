// INSERT de uma linha com parâmetros `?`. Tabela e colunas vêm do código dos repositórios (nunca de
// entrada externa); mesmo assim só aceitamos identificadores simples.
import type { Db } from '@/application/ports/Db';

export type SqlValue = string | number | null;

const IDENTIFIER = /^[a-z_]+$/;

export async function insertRow(
  db: Db,
  table: string,
  row: Readonly<Record<string, SqlValue>>,
): Promise<void> {
  const columns = Object.keys(row);
  for (const name of [table, ...columns]) {
    if (!IDENTIFIER.test(name)) {
      throw new Error(`Identificador SQL inválido: ${name}`);
    }
  }
  const values = columns.map((column) => row[column] ?? null);
  await db.execute(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    values,
  );
}
