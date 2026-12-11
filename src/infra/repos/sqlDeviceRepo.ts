// `DeviceRepo` sobre a tabela `devices` (passo 1.2).
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import type { Device, DeviceRepo, DeviceRole } from '@/application/ports/DeviceRepo';

interface DeviceRow {
  readonly id: string;
  readonly name: string;
  readonly letter: string;
  readonly role: DeviceRole;
  readonly last_sale_seq: number;
}

export function createSqlDeviceRepo(clock: Clock): DeviceRepo {
  return {
    async findById(db: Db, id: string): Promise<Device | null> {
      const rows = await db.query<DeviceRow>(
        'SELECT id, name, letter, role, last_sale_seq FROM devices ' +
          'WHERE id = ? AND deleted_at IS NULL',
        [id],
      );
      const row = rows[0];
      return row === undefined
        ? null
        : {
            id: row.id,
            name: row.name,
            letter: row.letter,
            role: row.role,
            lastSaleSeq: row.last_sale_seq,
          };
    },
    async nextSaleSeq(db: Db, id: string, taken: (seq: number) => Promise<boolean>) {
      const rows = await db.query<{ last: number | null }>(
        'SELECT max(d.last_sale_seq) AS last FROM devices d ' +
          'JOIN devices me ON me.id = ? AND me.deleted_at IS NULL WHERE d.letter = me.letter',
        [id],
      );
      const last = rows[0]?.last;
      if (last === undefined || last === null) {
        throw new Error(`Aparelho ${id} não está em devices`);
      }
      let seq = last + 1;
      while (await taken(seq)) seq += 1;
      const updatedAt = clock.nowIso();
      await db.execute('UPDATE devices SET last_sale_seq = ?, updated_at = ? WHERE id = ?', [
        seq,
        updatedAt,
        id,
      ]);
      return { lastSaleSeq: seq, updatedAt };
    },
    async insert(db: Db, device: Omit<Device, 'lastSaleSeq'>): Promise<void> {
      const now = clock.nowIso();
      await db.execute(
        'INSERT INTO devices (id, device_id, name, letter, role, last_sale_seq, created_at, updated_at) ' +
          'VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
        [device.id, device.id, device.name, device.letter, device.role, now, now],
      );
    },
  };
}
