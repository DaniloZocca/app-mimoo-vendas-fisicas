// Repositórios de settings e devices sobre o banco migrado (passo 1.2).
import { beforeEach, describe, expect, it } from 'vitest';
import { ManualClock } from '@/application/testing/fakes';
import { openBetterSqliteDb } from '../db/betterSqliteDb';
import { migrate } from '../db/migrate';
import type { SqlConnection } from '../db/serialDb';
import { createSqlDeviceRepo } from './sqlDeviceRepo';
import { insertRow } from './insertRow';
import { createSqlSettingsRepo } from './sqlSettingsRepo';

const DEVICE_ID = '01JE0000000000000000000001';

let db: SqlConnection;
let clock: ManualClock;

beforeEach(async () => {
  db = openBetterSqliteDb();
  await migrate(db);
  clock = new ManualClock('2026-12-03T12:00:00.000Z');
});

describe('SqlSettingsRepo', () => {
  it('chave ausente → null', async () => {
    expect(await createSqlSettingsRepo(clock).get(db, 'pix_key')).toBeNull();
  });

  it('grava, lê e substitui com updated_at do Clock', async () => {
    const settings = createSqlSettingsRepo(clock);
    await settings.set(db, 'theme', 'sol');
    expect(await settings.get(db, 'theme')).toBe('sol');

    clock.advance(1000);
    await settings.set(db, 'theme', 'noite');
    expect(await settings.get(db, 'theme')).toBe('noite');
    expect(await db.query('SELECT key, value, updated_at FROM settings')).toEqual([
      { key: 'theme', value: 'noite', updated_at: '2026-12-03T12:00:01.000Z' },
    ]);
  });
});

describe('SqlDeviceRepo', () => {
  it('não encontrado → null', async () => {
    expect(await createSqlDeviceRepo(clock).findById(db, DEVICE_ID)).toBeNull();
  });

  it('cadastra com device_id = id e last_sale_seq 0', async () => {
    const devices = createSqlDeviceRepo(clock);
    await devices.insert(db, {
      id: DEVICE_ID,
      name: 'Celular do dono',
      letter: 'A',
      role: 'owner',
    });
    expect(await devices.findById(db, DEVICE_ID)).toEqual({
      id: DEVICE_ID,
      name: 'Celular do dono',
      letter: 'A',
      role: 'owner',
      lastSaleSeq: 0,
    });
    expect(await db.query('SELECT device_id, created_at, updated_at FROM devices')).toEqual([
      {
        device_id: DEVICE_ID,
        created_at: '2026-12-03T12:00:00.000Z',
        updated_at: '2026-12-03T12:00:00.000Z',
      },
    ]);
  });

  it('aparelho apagado (soft delete) não é encontrado', async () => {
    const devices = createSqlDeviceRepo(clock);
    await devices.insert(db, { id: DEVICE_ID, name: 'Velho', letter: 'B', role: 'helper' });
    await db.execute('UPDATE devices SET deleted_at = ? WHERE id = ?', [clock.nowIso(), DEVICE_ID]);
    expect(await devices.findById(db, DEVICE_ID)).toBeNull();
  });
});

describe('insertRow', () => {
  it('recusa identificador que não é nome simples de tabela/coluna', async () => {
    await expect(insertRow(db, 'settings; DROP TABLE x', { key: 'a' })).rejects.toThrow(
      /Identificador SQL inválido/,
    );
    await expect(insertRow(db, 'settings', { 'key) --': 'a' })).rejects.toThrow(
      /Identificador SQL inválido/,
    );
  });
});
