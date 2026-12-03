// Composition root (passo 1.2): liga a infra às portas e entrega tudo pronto para as telas.
// Independente de plataforma: recebe a conexão já aberta (Android, navegador ou testes).
import type { ImportSeedResult } from '@/application/catalog/importSeed';
import type { CatalogRepo } from '@/application/ports/CatalogRepo';
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import type { Device, DeviceRepo } from '@/application/ports/DeviceRepo';
import type { IdGen } from '@/application/ports/IdGen';
import type { Outbox } from '@/application/ports/Outbox';
import type { SettingsRepo } from '@/application/ports/SettingsRepo';
import type { SalesRepo } from '@/application/ports/SalesRepo';
import type { StockRepo } from '@/application/ports/StockRepo';
import {
  registerSale,
  type RegisterSaleCommand,
  type RegisterSaleResult,
} from '@/application/sales/registerSale';
import { ensureDevice } from '@/application/device/ensureDevice';
import { migrate } from '@/infra/db/migrate';
import type { SqlConnection } from '@/infra/db/serialDb';
import { createSqlOutbox } from '@/infra/outbox/sqlOutbox';
import { createSqlCatalogRepo } from '@/infra/repos/sqlCatalogRepo';
import { createSqlDeviceRepo } from '@/infra/repos/sqlDeviceRepo';
import { createSqlSettingsRepo } from '@/infra/repos/sqlSettingsRepo';
import { createSqlSalesRepo } from '@/infra/repos/sqlSalesRepo';
import { createSqlStockRepo } from '@/infra/repos/sqlStockRepo';

export interface AppServices {
  readonly db: Db;
  readonly clock: Clock;
  readonly idGen: IdGen;
  readonly outbox: Outbox;
  readonly settings: SettingsRepo;
  readonly devices: DeviceRepo;
  readonly catalog: CatalogRepo;
  readonly stock: StockRepo;
  readonly sales: SalesRepo;
  /** Caso de uso do 1.4: registra a venda numa transação (D-25). */
  readonly registerSale: (cmd: RegisterSaleCommand) => Promise<RegisterSaleResult>;
  /** Caso de uso do 1.3: grava o seed do catálogo (validado com Zod) num banco sem produtos. */
  readonly importSeed: (input: unknown) => Promise<ImportSeedResult>;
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
  const outbox = createSqlOutbox({ clock, idGen, deviceId: device.id });
  const catalog = createSqlCatalogRepo({ clock, deviceId: device.id });
  const stock = createSqlStockRepo({ clock, deviceId: device.id });
  const sales = createSqlSalesRepo({ clock, deviceId: device.id });
  return {
    db: connection,
    clock,
    idGen,
    outbox,
    settings,
    devices,
    catalog,
    stock,
    sales,
    // Caminho da venda: import estático (sem Zod, sem rede; precisa ser rápido).
    registerSale: (cmd) =>
      registerSale(
        {
          db: connection,
          clock,
          idGen,
          outbox,
          catalog,
          stock,
          sales,
          devices,
          deviceId: device.id,
        },
        cmd,
      ),
    // Sob demanda: o Zod do schema (~25 KB gzip) fica fora do JS inicial (só Ajustes e o dev usam).
    importSeed: async (input) => {
      const { importSeed } = await import('@/application/catalog/importSeed');
      return importSeed({ db: connection, clock, idGen, outbox, catalog, stock }, input);
    },
    device,
    schemaVersion: to,
    close: () => connection.close(),
  };
}
