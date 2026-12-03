// Composition root (passo 1.2): liga a infra às portas e entrega tudo pronto para as telas.
// Independente de plataforma: recebe a conexão já aberta (Android, navegador ou testes).
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import type { Device, DeviceRepo } from '@/application/ports/DeviceRepo';
import type { IdGen } from '@/application/ports/IdGen';
import type { Outbox } from '@/application/ports/Outbox';
import type { SettingsRepo } from '@/application/ports/SettingsRepo';
import { ensureDevice } from '@/application/device/ensureDevice';
import { migrate } from '@/infra/db/migrate';
import type { SqlConnection } from '@/infra/db/serialDb';
import { createSqlOutbox } from '@/infra/outbox/sqlOutbox';
import { createSqlDeviceRepo } from '@/infra/repos/sqlDeviceRepo';
import { createSqlSettingsRepo } from '@/infra/repos/sqlSettingsRepo';

export interface AppServices {
  readonly db: Db;
  readonly clock: Clock;
  readonly idGen: IdGen;
  readonly outbox: Outbox;
  readonly settings: SettingsRepo;
  readonly devices: DeviceRepo;
  /** Este aparelho (criado na primeira abertura: letra A, dono). */
  readonly device: Device;
  /** Versão do banco depois das migrations. */
  readonly schemaVersion: number;
  readonly close: () => Promise<void>;
}

export interface CoreDeps {
  readonly clock: Clock;
  readonly idGen: IdGen;
}

/** Sobe as migrations, garante o aparelho e monta as portas sobre a conexão. */
export async function createServices(
  connection: SqlConnection,
  { clock, idGen }: CoreDeps,
): Promise<AppServices> {
  const { to } = await migrate(connection);
  const settings = createSqlSettingsRepo(clock);
  const devices = createSqlDeviceRepo(clock);
  const device = await ensureDevice({ db: connection, idGen, settings, devices });
  return {
    db: connection,
    clock,
    idGen,
    outbox: createSqlOutbox({ clock, idGen, deviceId: device.id }),
    settings,
    devices,
    device,
    schemaVersion: to,
    close: () => connection.close(),
  };
}
