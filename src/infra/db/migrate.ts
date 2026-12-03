// Aplica as migrations pendentes (passo 1.1). Cada versão roda na sua própria transação junto com o
// registro em `schema_version`: ou a versão entra inteira, ou nada dela fica.
import { migrations as appMigrations, type Migration } from './migrations';
import type { SqlDb } from './serialDb';

export interface MigrateResult {
  /** Versão do banco antes (0 = banco novo). */
  readonly from: number;
  /** Versão do banco depois. */
  readonly to: number;
}

export class SchemaTooNewError extends Error {
  constructor(current: number, latest: number) {
    super(
      `O banco está na versão ${String(current)}, mais nova que a ${String(latest)} que este app ` +
        'conhece. Atualize o app antes de abrir este banco.',
    );
    this.name = 'SchemaTooNewError';
  }
}

const CREATE_SCHEMA_VERSION = `
CREATE TABLE IF NOT EXISTS schema_version (
  version     INTEGER PRIMARY KEY CHECK (version >= 1),
  name        TEXT NOT NULL,
  applied_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
`;

/** Recusa lista fora de ordem, com buraco ou sem SQL (erro de programação, não do usuário). */
export function validateMigrations(list: readonly Migration[]): void {
  list.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new RangeError(
        `Migration na posição ${String(index)} tem versão ${String(migration.version)}; ` +
          `esperado ${String(index + 1)} (1, 2, 3… sem buracos).`,
      );
    }
    if (!/^[a-z0-9_]+$/.test(migration.name)) {
      throw new RangeError(`Nome de migration inválido: "${migration.name}" (use snake_case).`);
    }
    if (migration.sql.trim() === '') {
      throw new RangeError(`Migration ${String(migration.version)} sem SQL.`);
    }
  });
}

export async function currentSchemaVersion(db: SqlDb): Promise<number> {
  const exists = await db.query<{ n: number }>(
    "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?",
    ['schema_version'],
  );
  if (exists[0]?.n !== 1) {
    return 0;
  }
  const rows = await db.query<{ v: number | null }>('SELECT max(version) AS v FROM schema_version');
  return rows[0]?.v ?? 0;
}

/** Sobe o banco até a última versão de `list` (por padrão, as migrations do app). */
export async function migrate(
  db: SqlDb,
  list: readonly Migration[] = appMigrations,
): Promise<MigrateResult> {
  validateMigrations(list);
  await db.exec(CREATE_SCHEMA_VERSION);
  const from = await currentSchemaVersion(db);
  const latest = list.length;
  if (from > latest) {
    throw new SchemaTooNewError(from, latest);
  }
  for (const migration of list.slice(from)) {
    await db.transaction(async (tx) => {
      await tx.exec(migration.sql);
      await tx.execute('INSERT INTO schema_version (version, name) VALUES (?, ?)', [
        migration.version,
        migration.name,
      ]);
    });
  }
  return { from, to: latest };
}
