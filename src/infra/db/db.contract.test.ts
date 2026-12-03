// Contrato da porta `Db` (passo 1.1): o mesmo comportamento em better-sqlite3, sql.js e no adaptador
// do Capacitor (sobre o plugin falso). Um caso de uso testado aqui funciona igual no celular.
import { afterEach, describe, expect, it } from 'vitest';
import { createCapacitorSqliteDb } from './capacitorSqliteDb';
import { migrate } from './migrate';
import { QueueTimeoutError, type SqlConnection } from './serialDb';
import { adapters } from './testing/adapters';
import { FakeCapacitorConnection } from './testing/fakeCapacitorConnection';

const CREATE_PARENT_CHILD = `
CREATE TABLE parent (id TEXT PRIMARY KEY) STRICT;
CREATE TABLE child (id TEXT PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parent (id)) STRICT;
CREATE TABLE item (id INTEGER PRIMARY KEY, label TEXT, amount_cents INTEGER) STRICT;
`;

/** Deixa a fila andar: microtarefas e um giro do laço de eventos. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}

describe.each(adapters)('contrato Db: $name', ({ open }) => {
  let db: SqlConnection;

  async function openWithTables(queueTimeoutMs?: number): Promise<SqlConnection> {
    db = await open(queueTimeoutMs === undefined ? {} : { queueTimeoutMs });
    await db.exec(CREATE_PARENT_CHILD);
    return db;
  }

  async function countItems(): Promise<number> {
    const rows = await db.query<{ n: number }>('SELECT count(*) AS n FROM item');
    return rows[0]?.n ?? -1;
  }

  afterEach(async () => {
    await db.close();
  });

  it('abre com PRAGMA foreign_keys = 1 e a chave estrangeira vale', async () => {
    await openWithTables();
    expect(await db.query('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
    await expect(
      db.execute('INSERT INTO child (id, parent_id) VALUES (?, ?)', ['c1', 'nao-existe']),
    ).rejects.toThrow(/FOREIGN KEY constraint failed/);
  });

  it('execute devolve changes e query devolve linhas com parâmetros (inclusive NULL)', async () => {
    await openWithTables();
    expect(
      await db.execute('INSERT INTO item (id, label, amount_cents) VALUES (?, ?, ?), (?, ?, ?)', [
        1,
        'Flor',
        1250,
        2,
        null,
        9_007_199_254_740_991,
      ]),
    ).toEqual({ changes: 2 });
    expect(await db.query('SELECT id, label, amount_cents FROM item ORDER BY id')).toEqual([
      { id: 1, label: 'Flor', amount_cents: 1250 },
      { id: 2, label: null, amount_cents: 9_007_199_254_740_991 },
    ]);
    expect(await db.query('SELECT label FROM item WHERE id = ?', [99])).toEqual([]);
    expect(await db.execute('UPDATE item SET label = ? WHERE id > ?', ['x', 0])).toEqual({
      changes: 2,
    });
  });

  it('exec roda um script de vários comandos', async () => {
    await openWithTables();
    await db.exec('INSERT INTO item (id) VALUES (1);\nINSERT INTO item (id) VALUES (2);\n');
    expect(await countItems()).toBe(2);
  });

  it('erro de SQL vira Promise rejeitada', async () => {
    await openWithTables();
    await expect(db.query('SELECT * FROM nao_existe')).rejects.toThrow(/no such table/);
    await expect(db.execute('INSERT INTO nao_existe VALUES (1)')).rejects.toThrow(/no such table/);
    expect(await countItems()).toBe(0);
  });

  it('transaction confirma tudo e devolve o resultado de fn', async () => {
    await openWithTables();
    const result = await db.transaction(async (tx) => {
      await tx.execute('INSERT INTO parent (id) VALUES (?)', ['p1']);
      await tx.execute('INSERT INTO child (id, parent_id) VALUES (?, ?)', ['c1', 'p1']);
      await tx.exec('INSERT INTO item (id) VALUES (1);\n');
      return tx.query<{ n: number }>('SELECT count(*) AS n FROM child');
    });
    expect(result).toEqual([{ n: 1 }]);
    expect(await db.query('SELECT id FROM parent')).toEqual([{ id: 'p1' }]);
    expect(await countItems()).toBe(1);
  });

  it('transaction desfaz tudo e relança o mesmo erro quando fn lança', async () => {
    await openWithTables();
    const boom = new Error('falhou no meio da venda');
    await expect(
      db.transaction(async (tx) => {
        await tx.execute('INSERT INTO item (id) VALUES (1)');
        throw boom;
      }),
    ).rejects.toBe(boom);
    expect(await countItems()).toBe(0);
  });

  it('transaction desfaz tudo quando um comando de SQL falha', async () => {
    await openWithTables();
    await expect(
      db.transaction(async (tx) => {
        await tx.execute('INSERT INTO item (id) VALUES (1)');
        await tx.execute('INSERT INTO child (id, parent_id) VALUES (?, ?)', ['c1', 'nao-existe']);
      }),
    ).rejects.toThrow(/FOREIGN KEY constraint failed/);
    expect(await countItems()).toBe(0);
    // O banco segue utilizável: nenhuma transação ficou aberta.
    await db.transaction((tx) => tx.execute('INSERT INTO item (id) VALUES (2)'));
    expect(await countItems()).toBe(1);
  });

  it('transação dentro de transação é recusada e não deixa nada pela metade', async () => {
    await openWithTables();
    await expect(
      db.transaction(async (tx) => {
        await tx.execute('INSERT INTO item (id) VALUES (1)');
        await tx.transaction(() => Promise.resolve());
      }),
    ).rejects.toThrow(/Transação dentro de transação/);
    expect(await countItems()).toBe(0);
  });

  it('o tx não funciona depois que a transação terminou', async () => {
    await openWithTables();
    const leaked = await db.transaction((tx) => Promise.resolve(tx));
    await expect(leaked.query('SELECT 1')).rejects.toThrow(/já terminou/);
    await expect(leaked.execute('INSERT INTO item (id) VALUES (1)')).rejects.toThrow(/já terminou/);
    await expect(leaked.exec('INSERT INTO item (id) VALUES (1);\n')).rejects.toThrow(/já terminou/);
    expect(await countItems()).toBe(0);
  });

  it('operação de fora espera a transação acabar e não vê dado pela metade', async () => {
    await openWithTables();
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const transaction = db.transaction(async (tx) => {
      await tx.execute('INSERT INTO item (id) VALUES (1)');
      await gate;
      await tx.execute('INSERT INTO item (id) VALUES (2)');
    });
    let outsideDone = false;
    const outside = countItems().then((n) => {
      outsideDone = true;
      return n;
    });
    await settle();
    expect(outsideDone).toBe(false);
    release();
    await transaction;
    expect(await outside).toBe(2);
  });

  it('usar o db de fora dentro da transação vira erro claro em vez de travar', async () => {
    await openWithTables(50);
    let caught: unknown;
    await expect(
      db.transaction(async (tx) => {
        await tx.execute('INSERT INTO item (id) VALUES (1)');
        try {
          await db.query('SELECT count(*) AS n FROM item');
        } catch (error) {
          caught = error;
          throw error;
        }
      }),
    ).rejects.toThrow(QueueTimeoutError);
    expect(caught).toBeInstanceOf(QueueTimeoutError);
    expect(String(caught)).toMatch(/use o tx recebido por fn/);
    expect(await countItems()).toBe(0);
  });

  it('esperar atrás de comandos avulsos lentos não dispara o erro da transação', async () => {
    await openWithTables(5);
    // Muitos comandos avulsos na fila: o último espera mais que o limite, mas nenhum é transação.
    const many = Array.from({ length: 200 }, (_, index) =>
      db.execute('INSERT INTO item (id) VALUES (?)', [index + 1]),
    );
    await Promise.all(many);
    expect(await countItems()).toBe(200);
  });

  it('com o limite desligado (null) a fila só espera', async () => {
    db = await open({ queueTimeoutMs: null });
    await db.exec(CREATE_PARENT_CHILD);
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const transaction = db.transaction(() => gate);
    const outside = countItems();
    await settle();
    release();
    await transaction;
    expect(await outside).toBe(0);
  });
});

describe('adaptador do Capacitor e o padrão de transação do plugin', () => {
  it('o plugin falso imita o plugin: transaction=true com outra ativa dá erro', async () => {
    const connection = new FakeCapacitorConnection();
    await connection.execute('CREATE TABLE t (x INTEGER) STRICT;\n');
    await connection.beginTransaction();
    await expect(connection.run('INSERT INTO t (x) VALUES (?)', [1])).rejects.toThrow(
      /Already in transaction/,
    );
    await expect(connection.run('INSERT INTO t (x) VALUES (?)', [1], true)).rejects.toThrow(
      /Already in transaction/,
    );
    await expect(connection.execute('INSERT INTO t (x) VALUES (1);\n')).rejects.toThrow(
      /Already in transaction/,
    );
    await expect(
      connection.executeSet([{ statement: 'INSERT INTO t (x) VALUES (?)', values: [1] }]),
    ).rejects.toThrow(/Already in transaction/);
    await expect(connection.beginTransaction()).rejects.toThrow(/Already in transaction/);
    await connection.run('INSERT INTO t (x) VALUES (?)', [1], false);
    await connection.rollbackTransaction();
    await expect(connection.commitTransaction()).rejects.toThrow(/No transaction active/);
    // Sem transação ativa, o padrão (true) abre e fecha uma própria.
    await connection.executeSet([{ statement: 'INSERT INTO t (x) VALUES (?)', values: [2] }]);
    await expect(connection.execute('INSERT INTO t (x) VALUES ("x");\n')).rejects.toThrow();
    expect((await connection.query('SELECT x FROM t')).values).toEqual([{ x: 2 }]);
  });

  it('o adaptador nunca deixa o plugin abrir transação própria', async () => {
    const connection = new FakeCapacitorConnection();
    const db = await createCapacitorSqliteDb(connection);
    await migrate(db);
    await db.transaction(async (tx) => {
      await tx.execute('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)', [
        'theme',
        'sol',
        '2026-12-03T12:00:00.000Z',
      ]);
      await tx.exec("UPDATE settings SET value = 'noite';\n");
    });
    await db.execute('DELETE FROM settings WHERE key = ?', ['theme']);
    await expect(
      db.transaction(async (tx) => {
        await tx.execute('INSERT INTO nao_existe VALUES (1)');
      }),
    ).rejects.toThrow(/no such table/);
    expect(connection.calls.length).toBeGreaterThan(0);
    expect(connection.calls.filter((call) => call.transaction)).toEqual([]);
    await db.close();
  });

  it('close chama o fechamento do plugin', async () => {
    let closed = 0;
    const db = await createCapacitorSqliteDb(new FakeCapacitorConnection(), {
      close: () => {
        closed += 1;
        return Promise.resolve();
      },
    });
    await db.close();
    expect(closed).toBe(1);
  });
});
