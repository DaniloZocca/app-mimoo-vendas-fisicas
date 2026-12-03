// `SettingsRepo` sobre a tabela `settings` (passo 1.2). Chave/valor de configuração: gravar de novo
// substitui (não é tabela de evento).
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import type { SettingKey, SettingsRepo } from '@/application/ports/SettingsRepo';

export function createSqlSettingsRepo(clock: Clock): SettingsRepo {
  return {
    async get(db: Db, key: SettingKey) {
      const rows = await db.query<{ value: string }>('SELECT value FROM settings WHERE key = ?', [
        key,
      ]);
      return rows[0]?.value ?? null;
    },
    async set(db: Db, key: SettingKey, value: string) {
      await db.execute(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ' +
          'ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
        [key, value, clock.nowIso()],
      );
    },
  };
}
