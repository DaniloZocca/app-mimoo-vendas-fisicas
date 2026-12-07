// Composition root sobre better-sqlite3 (passo 1.2): migrations, aparelho da primeira abertura e
// portas ligadas.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DeviceMissingError, FIRST_DEVICE } from '@/application/device/ensureDevice';
import { ManualClock, SequentialIdGen } from '@/application/testing/fakes';
import { openBetterSqliteDb } from '@/infra/db/betterSqliteDb';
import { migrate } from '@/infra/db/migrate';
import { migrations } from '@/infra/db/migrations';
import { createServices } from './services';

const T0 = '2026-12-03T12:00:00.000Z';
const FIRST_ID = '01JE0000000000000000000001';

function deps() {
  return { clock: new ManualClock(T0), idGen: new SequentialIdGen() };
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('createServices', () => {
  it('banco novo: sobe as migrations e cria o aparelho A (dono) na primeira abertura', async () => {
    const services = await createServices(openBetterSqliteDb(), deps());
    expect(services.schemaVersion).toBe(migrations.length);
    expect(services.device).toEqual({ id: FIRST_ID, ...FIRST_DEVICE, lastSaleSeq: 0 });
    expect(await services.settings.get(services.db, 'device_id')).toBe(FIRST_ID);
    expect(
      await services.db.query('SELECT id, device_id, letter, role, last_sale_seq FROM devices'),
    ).toEqual([
      { id: FIRST_ID, device_id: FIRST_ID, letter: 'A', role: 'owner', last_sale_seq: 0 },
    ]);
    await services.close();
  });

  it('fechar e reabrir o mesmo arquivo: mesmo aparelho, nada duplicado', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mimoo-pdv-'));
    dirs.push(dir);
    const file = join(dir, 'pdv.db');

    const first = await createServices(openBetterSqliteDb(file), deps());
    await first.close();
    const second = await createServices(openBetterSqliteDb(file), deps());

    expect(second.device.id).toBe(first.device.id);
    expect(await second.db.query('SELECT count(*) AS n FROM devices')).toEqual([{ n: 1 }]);
    expect(await second.db.query('SELECT count(*) AS n FROM schema_version')).toEqual([
      { n: migrations.length },
    ]);
    await second.close();
  });

  it('device_id e devices entram na mesma transação: se o aparelho falha, o id não fica', async () => {
    const db = openBetterSqliteDb();
    await migrate(db);
    // Outra linha já com a letra A: o INSERT do aparelho novo bate no índice único.
    await db.execute(
      "INSERT INTO devices (id, device_id, name, letter, role, created_at, updated_at) VALUES (?, ?, 'Outro', 'A', 'helper', ?, ?)",
      ['01JE9999999999999999999999', '01JE9999999999999999999999', T0, T0],
    );
    await expect(createServices(db, deps())).rejects.toThrow(/UNIQUE/);
    expect(await db.query("SELECT key FROM settings WHERE key = 'device_id'")).toEqual([]);
  });

  it('device_id sem linha em devices é erro claro (banco inconsistente)', async () => {
    const db = openBetterSqliteDb();
    await migrate(db);
    await db.execute("INSERT INTO settings (key, value, updated_at) VALUES ('device_id', ?, ?)", [
      FIRST_ID,
      T0,
    ]);
    await expect(createServices(db, deps())).rejects.toThrow(DeviceMissingError);
  });

  it('o outbox montado grava com o id deste aparelho', async () => {
    const services = await createServices(openBetterSqliteDb(), deps());
    await services.db.transaction((tx) =>
      services.outbox.enqueue(
        { entity: 'devices', entityId: services.device.id, op: 'insert', payload: null },
        tx,
      ),
    );
    expect(await services.db.query('SELECT device_id FROM outbox')).toEqual([
      { device_id: services.device.id },
    ]);
  });
});

describe('preferências do aparelho (1.12, D-34)', () => {
  it('banco novo: tela ligada e vibração ligadas; desligar sobrevive a reabrir', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mimoo-prefs-'));
    dirs.push(dir);
    const file = join(dir, 'pdv.db');
    const first = await createServices(openBetterSqliteDb(file), deps());
    expect(await first.loadDevicePreferences()).toEqual({ keepScreenOn: true, vibration: true });
    await first.saveDevicePreference('keep_screen_on', false);
    await first.saveDevicePreference('vibration', false);
    await first.close();

    const again = await createServices(openBetterSqliteDb(file), deps());
    expect(await again.loadDevicePreferences()).toEqual({ keepScreenOn: false, vibration: false });
    await again.saveDevicePreference('vibration', true);
    expect(await again.loadDevicePreferences()).toEqual({ keepScreenOn: false, vibration: true });
    await again.close();
  });
});
