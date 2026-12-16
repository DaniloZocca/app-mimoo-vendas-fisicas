// Migrations (passo 1.1, CLAUDE.md regra 7): sobem de v0 a vN uma versão por vez, em todos os
// adaptadores, são atômicas e imutáveis (hash congelado).
import { afterEach, describe, expect, it } from 'vitest';
import { currentSchemaVersion, migrate, SchemaTooNewError, validateMigrations } from './migrate';
import { migrations, type Migration } from './migrations';
import type { SqlConnection, SqlDb } from './serialDb';
import { adapters } from './testing/adapters';

/**
 * SHA-256 do SQL de cada migration já mergeada. Se este teste quebrou, você editou uma migration
 * publicada: desfaça e crie uma migration nova. Só acrescente linhas aqui (versão nova).
 */
const FROZEN_SHA256: Readonly<Record<number, string>> = {
  1: 'e78cea09c8207b1d9d93e20aedc2ea4ddf59298f9443624384620c6fb06c89e5',
  2: '959a11b051f553763d089a085ece5138a6b43090bce1ca16e0ebaff7a4a613fa',
  3: 'ab5e8afadb04bd3ba275297acdfe11d10941285870aadfb37810dcd031f451e3',
  4: '320e5b42ffe3b504157aa15219baa30c25bbb54260cd83143150bb312d120107',
  5: 'fe0eafc707d2555e41592465d7a0e0b3e11f8272efc3c6f0f77804aaff048995',
};

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Tudo que o esquema tem (tabelas, índices, gatilhos), para comparar bancos. */
function schemaOf(db: SqlDb): Promise<unknown[]> {
  return db.query(
    "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
  );
}

const LATEST = migrations.length;

describe('lista de migrations do app', () => {
  it('é válida: 1, 2, 3… sem buracos', () => {
    expect(() => {
      validateMigrations(migrations);
    }).not.toThrow();
    expect(LATEST).toBeGreaterThanOrEqual(1);
  });

  it('nenhuma migration publicada mudou (hash congelado)', async () => {
    const hashes = await Promise.all(migrations.map((m) => sha256(m.sql)));
    expect(Object.fromEntries(migrations.map((m, i) => [m.version, hashes[i]]))).toEqual(
      FROZEN_SHA256,
    );
  });

  it('recusa lista fora de ordem, com buraco, nome ruim ou sem SQL', () => {
    const ok: Migration = { version: 1, name: 'a', sql: 'SELECT 1;\n' };
    expect(() => {
      validateMigrations([{ ...ok, version: 2 }]);
    }).toThrow(RangeError);
    expect(() => {
      validateMigrations([ok, { ...ok, version: 3 }]);
    }).toThrow(/sem buracos/);
    expect(() => {
      validateMigrations([{ ...ok, name: 'Com Espaço' }]);
    }).toThrow(/snake_case/);
    expect(() => {
      validateMigrations([{ ...ok, sql: '  \n' }]);
    }).toThrow(/sem SQL/);
  });
});

describe.each(adapters)('migrate: $name', ({ open }) => {
  let db: SqlConnection;

  afterEach(async () => {
    await db.close();
  });

  it('banco novo sobe até a última versão e registra cada uma', async () => {
    db = await open();
    expect(await currentSchemaVersion(db)).toBe(0);
    expect(await migrate(db)).toEqual({ from: 0, to: LATEST });
    expect(await currentSchemaVersion(db)).toBe(LATEST);
    const rows = await db.query<{ version: number; name: string; applied_at: string }>(
      'SELECT version, name, applied_at FROM schema_version ORDER BY version',
    );
    expect(rows.map((r) => [r.version, r.name])).toEqual(
      migrations.map((m) => [m.version, m.name]),
    );
    for (const row of rows) {
      expect(row.applied_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    }
  });

  it('rodar de novo não muda nada', async () => {
    db = await open();
    await migrate(db);
    const before = await schemaOf(db);
    expect(await migrate(db)).toEqual({ from: LATEST, to: LATEST });
    expect(await schemaOf(db)).toEqual(before);
    expect(await db.query('SELECT count(*) AS n FROM schema_version')).toEqual([{ n: LATEST }]);
  });

  it('subir v1→vN uma versão por vez dá o mesmo esquema que subir de uma vez', async () => {
    const reference = await open();
    await migrate(reference);
    const expected = await schemaOf(reference);
    await reference.close();

    db = await open();
    for (let version = 1; version <= LATEST; version += 1) {
      expect(await migrate(db, migrations.slice(0, version))).toEqual({
        from: version - 1,
        to: version,
      });
      expect(await currentSchemaVersion(db)).toBe(version);
    }
    expect(await schemaOf(db)).toEqual(expected);
  });

  it('migration que falha no meio não deixa nada dela e mantém a versão', async () => {
    db = await open();
    await migrate(db);
    const before = await schemaOf(db);
    const broken: Migration = {
      version: LATEST + 1,
      name: 'quebrada',
      sql: 'CREATE TABLE parcial (x INTEGER) STRICT;\nCREATE TABLE parcial (x INTEGER) STRICT;\n',
    };
    await expect(migrate(db, [...migrations, broken])).rejects.toThrow(/already exists/);
    expect(await currentSchemaVersion(db)).toBe(LATEST);
    expect(await schemaOf(db)).toEqual(before);
  });

  it('recusa banco mais novo que o app', async () => {
    db = await open();
    await migrate(db);
    await db.execute('INSERT INTO schema_version (version, name) VALUES (?, ?)', [
      LATEST + 1,
      'do_futuro',
    ]);
    await expect(migrate(db)).rejects.toThrow(SchemaTooNewError);
    await expect(migrate(db)).rejects.toThrow(/Atualize o app/);
  });
});
