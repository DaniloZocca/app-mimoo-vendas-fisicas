// Composition root (passo 1.2): liga a infra às portas e entrega tudo pronto para as telas.
// Independente de plataforma: recebe a conexão já aberta (Android, navegador ou testes).
import type { ImportSeedResult } from '@/application/catalog/importSeed';
import type { ProductPhotoResult } from '@/application/catalog/productPhoto';
import type { CatalogRepo } from '@/application/ports/CatalogRepo';
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import type { Device, DeviceRepo } from '@/application/ports/DeviceRepo';
import type { IdGen } from '@/application/ports/IdGen';
import type { Outbox } from '@/application/ports/Outbox';
import type { PhotoEncoder } from '@/application/ports/PhotoEncoder';
import type { SettingsRepo } from '@/application/ports/SettingsRepo';
import type { SalesRepo } from '@/application/ports/SalesRepo';
import type { StockRepo } from '@/application/ports/StockRepo';
import type { FairRepo } from '@/application/ports/FairRepo';
import type { ExportScope } from '@/application/ports/ExportRepo';
import type { FileExport } from '@/application/ports/FileExport';
import type {
  BackupResult,
  BackupStatus,
  ExportCsvResult,
  ExportDeps,
} from '@/application/export/exportData';
import {
  openFair,
  takeStock,
  type OpenFairCommand,
  type OpenFairResult,
  type TakeLine,
  type TakeStockResult,
} from '@/application/fair/openFair';
import {
  closeFair,
  confirmPix,
  type CloseFairCommand,
  type CloseFairResult,
  type ConfirmPixResult,
} from '@/application/fair/closeFair';
import {
  listFairs,
  loadFairReport,
  loadOpenFair,
  loadTakeStock,
  type FairInfo,
  type FairReport,
  type TakeProduct,
} from '@/application/fair/fairReport';
import {
  registerSale,
  type RegisterSaleCommand,
  type RegisterSaleResult,
} from '@/application/sales/registerSale';
import { loadSellGrid, type SellGrid } from '@/application/sales/loadSellGrid';
import {
  loadSaleDetail,
  loadSalesDay,
  type SaleDetail,
  type SalesDay,
} from '@/application/sales/salesHistory';
import { voidSale, type VoidSaleCommand, type VoidSaleResult } from '@/application/sales/voidSale';
import {
  adjustStock,
  recordProduction,
  registerLoss,
  type CountAdjustCommand,
  type LossCommand,
  type ProductionCommand,
  type StockEntryResult,
} from '@/application/stock/stockEntries';
import {
  loadSkuHistory,
  loadStock,
  type StockHistoryEntry,
  type StockOverview,
} from '@/application/stock/stockView';
import {
  loadPricing,
  saveCostSettings,
  setFilamentPrice,
  setPrice,
  updateVariantCost,
  type PricingOverview,
  type PricingResult,
  type SetFilamentPriceCommand,
  type SetPriceCommand,
  type UpdateVariantCostCommand,
} from '@/application/pricing/pricing';
import type { CostSettings } from '@/domain/cost';
import { ensureDevice } from '@/application/device/ensureDevice';
import { SyncNetworkError, type SyncTransport } from '@/application/ports/SyncTransport';
import type { SyncStore } from '@/application/ports/SyncStore';
import type { DataWiper } from '@/application/ports/DataWiper';
import type { WipeCommand, WipeResult, WipeStatus } from '@/application/device/dataWipe';
import type { Timer } from '@/application/ports/Timer';
import type { PairResult } from '@/application/sync/pairDevice';
import type { SyncKind, SyncOutcome } from '@/application/sync/syncNow';
import { createSyncRunner, type SyncRunner } from '@/application/sync/syncRunner';
import type { SyncStatus } from '@/application/sync/syncStatus';
import {
  loadDevicePreferences,
  saveDevicePreference,
  type DevicePreferenceKey,
  type DevicePreferences,
} from '@/application/device/preferences';
import {
  loadPaymentAccounts,
  rememberLastAccounts,
  saveBankAccount,
  type BankAccountInput,
  type PaymentAccounts,
} from '@/application/payment/bankAccounts';
import type { AccountMethod, BankAccountsResult } from '@/domain/bankAccount';
import { migrate } from '@/infra/db/migrate';
import type { SqlConnection } from '@/infra/db/serialDb';
import { createSqlOutbox } from '@/infra/outbox/sqlOutbox';
import { createSqlCatalogRepo } from '@/infra/repos/sqlCatalogRepo';
import { createSqlDeviceRepo } from '@/infra/repos/sqlDeviceRepo';
import { createSqlFairRepo } from '@/infra/repos/sqlFairRepo';
import { createSqlPhotoRepo } from '@/infra/repos/sqlPhotoRepo';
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
  readonly fairs: FairRepo;
  /** Feira (1.8, D-30): abrir com o estoque levado, levar mais, conferir Pix e fechar. */
  readonly openFair: (cmd: OpenFairCommand) => Promise<OpenFairResult>;
  readonly takeStock: (eventId: string, take: readonly TakeLine[]) => Promise<TakeStockResult>;
  readonly confirmPix: (paymentId: string) => Promise<ConfirmPixResult>;
  readonly closeFair: (cmd: CloseFairCommand) => Promise<CloseFairResult>;
  readonly loadOpenFair: () => Promise<FairInfo | null>;
  readonly listFairs: () => Promise<FairInfo[]>;
  readonly loadFairReport: (eventId: string) => Promise<FairReport | null>;
  /** Lista de "Levar estoque": saldo no Ateliê e na feira (`null` = abrindo a feira). */
  readonly loadTakeStock: (eventId: string | null) => Promise<TakeProduct[]>;
  /** Estoque (1.9): saldos por local, histórico do SKU, entrada de produção, ajuste e perda. */
  readonly loadStock: () => Promise<StockOverview>;
  readonly loadSkuHistory: (variantId: string) => Promise<StockHistoryEntry[]>;
  readonly recordProduction: (cmd: ProductionCommand) => Promise<StockEntryResult>;
  readonly adjustStock: (cmd: CountAdjustCommand) => Promise<StockEntryResult>;
  readonly registerLoss: (cmd: LossCommand) => Promise<StockEntryResult>;
  /** Preços e custos (1.10, D-32): leitura da tela e as escritas do dono. */
  readonly loadPricing: () => Promise<PricingOverview>;
  readonly setPrice: (cmd: SetPriceCommand) => Promise<PricingResult>;
  readonly updateVariantCost: (cmd: UpdateVariantCostCommand) => Promise<PricingResult>;
  readonly setFilamentPrice: (cmd: SetFilamentPriceCommand) => Promise<PricingResult>;
  readonly saveCostSettings: (settings: CostSettings) => Promise<PricingResult>;
  /** Foto do produto (2.6, D-42): só deste aparelho, fora do sync. */
  readonly setProductPhoto: (productId: string, source: Blob) => Promise<ProductPhotoResult>;
  readonly removeProductPhoto: (productId: string) => Promise<ProductPhotoResult>;
  /** Modo Banca (1.10, D-32) em `settings.banca_mode`: sobrevive a fechar e reabrir o app. */
  readonly loadBancaMode: () => Promise<boolean>;
  readonly saveBancaMode: (on: boolean) => Promise<void>;
  /** Caso de uso do 1.4: registra a venda numa transação (D-25). */
  readonly registerSale: (cmd: RegisterSaleCommand) => Promise<RegisterSaleResult>;
  /** Caso de uso do 1.7: estorno (Desfazer do toast ou histórico), só registros novos. */
  readonly voidSale: (cmd: VoidSaleCommand) => Promise<VoidSaleResult>;
  /** Histórico (1.7): vendas de um dia no fuso do aparelho (0 = hoje, −1 = ontem…). */
  readonly loadSalesDay: (daysBack: number) => Promise<SalesDay>;
  readonly loadSaleDetail: (saleId: string) => Promise<SaleDetail | null>;
  /** Leitura da tela Vender (1.5): produtos, preço vigente e saldo no local da venda. */
  readonly loadSellGrid: () => Promise<SellGrid>;
  /** Contas bancárias do pagamento e a última usada em cada forma (1.6, D-28). */
  readonly loadPaymentAccounts: () => Promise<PaymentAccounts>;
  readonly saveBankAccount: (input: BankAccountInput) => Promise<BankAccountsResult>;
  readonly rememberLastAccounts: (
    used: readonly { readonly method: AccountMethod; readonly accountId: string }[],
  ) => Promise<void>;
  /** Tema salvo em `settings.theme` (texto cru; quem valida é a tela). */
  readonly loadTheme: () => Promise<string | null>;
  readonly saveTheme: (theme: string) => Promise<void>;
  /** Tela ligada em Vender e vibração (1.12, D-34): ausente = ligado. */
  readonly loadDevicePreferences: () => Promise<DevicePreferences>;
  readonly saveDevicePreference: (key: DevicePreferenceKey, on: boolean) => Promise<void>;
  /** Exportar (1.11, D-33): CSV de vendas + por item de uma feira (id) ou de todas (`null`). */
  readonly exportSalesCsv: (scope: ExportScope, share: boolean) => Promise<ExportCsvResult>;
  /** Backup JSON de todas as tabelas; `share: false` ao fechar a feira (só grava). */
  readonly backupNow: (share: boolean) => Promise<BackupResult>;
  readonly loadBackupStatus: () => Promise<BackupStatus>;
  /** Caso de uso do 1.3: grava o seed do catálogo (validado com Zod) num banco sem produtos. */
  readonly importSeed: (input: unknown) => Promise<ImportSeedResult>;
  /**
   * Sync com o site (2.3, D-39). `syncRunner` roda um sync por vez (fila de 1, backoff); `autoSync`
   * só dispara se o aparelho estiver conectado e não bloqueado (abrir/fechar feira, voltar ao app).
   */
  readonly syncRunner: SyncRunner;
  readonly syncNow: (kind: SyncKind) => Promise<SyncOutcome>;
  readonly autoSync: (kind: SyncKind) => Promise<void>;
  /** Voltar ao app: com feira aberta só o push; sem feira, push e pull (pedido do dono). */
  readonly syncOnResume: () => Promise<void>;
  readonly pairDevice: (text: string) => Promise<PairResult>;
  readonly loadSyncStatus: () => Promise<SyncStatus>;
  /**
   * Trocar de celular / apagar os dados (2.5, D-41): o que falta para liberar e o apagar de verdade
   * (confere tudo de novo, exige APAGAR).
   */
  readonly loadWipeStatus: () => Promise<WipeStatus>;
  readonly wipeDeviceData: (cmd: WipeCommand) => Promise<WipeResult>;
  /** Este aparelho (criado na primeira abertura: letra A, dono). */
  readonly device: Device;
  /** Versão do banco depois das migrations. */
  readonly schemaVersion: number;
  readonly close: () => Promise<void>;
}

const BANCA_ON = 'on';
const BANCA_OFF = 'off';

export interface CoreDeps {
  readonly clock: Clock;
  readonly idGen: IdGen;
  /** Onde o CSV e o backup são gravados (1.11); sem ele, exportar falha com aviso. */
  readonly files?: FileExport;
  /** Rede do sync (2.3): sem ele, todo pedido falha como "sem conexão". */
  readonly transport?: SyncTransport;
  /** Temporizador do backoff do sync (padrão: `setTimeout`). */
  readonly timer?: Timer;
  /** Versão do app no cabeçalho `X-App-Version`. */
  readonly appVersion?: string;
  /** Apagar os dados do app (2.5): sem ele, a tela avisa que só funciona no celular. */
  readonly wiper?: DataWiper;
  /** Foto do produto (2.6): canvas do WebView; sem ele, escolher foto falha como "não é imagem". */
  readonly photoEncoder?: PhotoEncoder;
}

const NO_FILES: FileExport = {
  save: () => Promise.reject(new Error('Exportar arquivos não está disponível aqui')),
};

const NO_TRANSPORT: SyncTransport = {
  request: () => Promise.reject(new SyncNetworkError()),
};

const NO_WIPER: DataWiper = {
  available: false,
  wipe: () => Promise.reject(new Error('Apagar os dados só funciona no celular')),
};

const NO_PHOTO_ENCODER: PhotoEncoder = {
  decode: () => Promise.resolve(null),
};

const SYSTEM_TIMER: Timer = {
  schedule: (fn, ms) => setTimeout(fn, ms),
  cancel: (handle) => {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

/** Sobe as migrations, garante o aparelho e monta as portas sobre a conexão. */
export async function createServices(
  connection: SqlConnection,
  {
    clock,
    idGen,
    files = NO_FILES,
    transport = NO_TRANSPORT,
    timer = SYSTEM_TIMER,
    appVersion = '0.0.0',
    wiper = NO_WIPER,
    photoEncoder = NO_PHOTO_ENCODER,
  }: CoreDeps,
): Promise<AppServices> {
  const { to } = await migrate(connection);
  const settings = createSqlSettingsRepo(clock);
  const devices = createSqlDeviceRepo(clock);
  const device = await ensureDevice({ db: connection, idGen, settings, devices });
  const outbox = createSqlOutbox({ clock, idGen, deviceId: device.id });
  const catalog = createSqlCatalogRepo({ clock, deviceId: device.id });
  const stock = createSqlStockRepo({ clock, deviceId: device.id });
  const sales = createSqlSalesRepo({ clock, deviceId: device.id });
  const fairs = createSqlFairRepo({ clock, deviceId: device.id });
  const photos = createSqlPhotoRepo(clock);
  const fairDeps = { db: connection, clock, idGen, outbox, fairs, stock };
  const stockDeps = { ...fairDeps, catalog, photos };
  // Sob demanda (1.11): o CSV e o backup ficam fora do JS inicial (só Mais e a feira fechada usam).
  async function loadExport() {
    const [module, { createSqlExportRepo }] = await Promise.all([
      import('@/application/export/exportData'),
      import('@/infra/repos/sqlExportRepo'),
    ]);
    const deps: ExportDeps = {
      db: connection,
      clock,
      exports: createSqlExportRepo(),
      files,
      deviceLetter: device.letter,
    };
    return { module, deps };
  }
  let syncStore: SyncStore | null = null;
  // Sob demanda (2.3): o sync (Zod, protocolo) fica fora do JS inicial; nada disso no caminho da venda.
  async function loadSyncStore(): Promise<SyncStore> {
    const { createSqlSyncStore } = await import('@/infra/sync/sqlSyncStore');
    syncStore ??= createSqlSyncStore();
    return syncStore;
  }
  async function loadSync() {
    const [{ syncNow }, { pairDevice }, store] = await Promise.all([
      import('@/application/sync/syncNow'),
      import('@/application/sync/pairDevice'),
      loadSyncStore(),
    ]);
    const base = { db: connection, settings, store, transport, deviceId: device.id };
    return {
      run: (kind: SyncKind) => syncNow({ ...base, clock, appVersion, schemaVersion: to }, kind),
      pair: (text: string) => pairDevice(base, text),
    };
  }
  const syncRunner = createSyncRunner(async (kind) => (await loadSync()).run(kind), timer);
  async function autoSync(kind: SyncKind): Promise<void> {
    const token = await settings.get(connection, 'sync_token');
    const blocked = await settings.get(connection, 'sync_auth_error');
    if (token === null || token === '' || (blocked !== null && blocked !== '')) return;
    await syncRunner.request(kind);
  }
  /** Gatilho que não pode atrapalhar quem chamou: erro aqui nunca chega à tela. */
  function fireSync(kind: SyncKind): void {
    autoSync(kind).catch(() => undefined);
  }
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
    fairs,
    openFair: async (cmd) => {
      const result = await openFair(fairDeps, cmd);
      if (result.ok) fireSync('full');
      return result;
    },
    takeStock: (eventId, take) => takeStock(fairDeps, { eventId, take }),
    confirmPix: (paymentId) => confirmPix({ db: connection, idGen, outbox, sales }, { paymentId }),
    closeFair: async (cmd) => {
      const result = await closeFair(fairDeps, cmd);
      if (result.ok) fireSync('full');
      return result;
    },
    loadOpenFair: () => loadOpenFair(fairDeps),
    listFairs: () => listFairs(fairDeps),
    loadFairReport: (eventId) => loadFairReport(fairDeps, eventId),
    loadTakeStock: (eventId) => loadTakeStock({ ...fairDeps, catalog }, eventId),
    loadStock: () => loadStock(stockDeps),
    loadSkuHistory: (variantId) => loadSkuHistory(stockDeps, variantId),
    recordProduction: (cmd) => recordProduction(stockDeps, cmd),
    adjustStock: (cmd) => adjustStock(stockDeps, cmd),
    registerLoss: (cmd) => registerLoss(stockDeps, cmd),
    loadPricing: () => loadPricing(stockDeps),
    setPrice: (cmd) => setPrice(stockDeps, cmd),
    updateVariantCost: (cmd) => updateVariantCost(stockDeps, cmd),
    setFilamentPrice: (cmd) => setFilamentPrice(stockDeps, cmd),
    saveCostSettings: (settings) => saveCostSettings(stockDeps, settings),
    // Sob demanda: só Preços e custos usa (fora do JS inicial).
    setProductPhoto: async (productId, source) => {
      const { setProductPhoto } = await import('@/application/catalog/productPhoto');
      return setProductPhoto(
        { db: connection, photos, encoder: photoEncoder },
        { productId, source },
      );
    },
    removeProductPhoto: async (productId) => {
      const { removeProductPhoto } = await import('@/application/catalog/productPhoto');
      return removeProductPhoto({ db: connection, photos }, productId);
    },
    loadBancaMode: async () => (await settings.get(connection, 'banca_mode')) === BANCA_ON,
    saveBancaMode: (on) => settings.set(connection, 'banca_mode', on ? BANCA_ON : BANCA_OFF),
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
          settings,
          deviceId: device.id,
        },
        cmd,
      ),
    voidSale: (cmd) => voidSale({ db: connection, clock, idGen, outbox, sales, stock }, cmd),
    loadSalesDay: (daysBack) => loadSalesDay({ db: connection, clock, sales }, daysBack),
    loadSaleDetail: (saleId) => loadSaleDetail({ db: connection, clock, sales }, saleId),
    loadSellGrid: () => loadSellGrid({ db: connection, clock, catalog, stock, fairs, photos }),
    loadPaymentAccounts: () => loadPaymentAccounts({ db: connection, settings }),
    saveBankAccount: (input) => saveBankAccount({ db: connection, settings, idGen }, input),
    rememberLastAccounts: (used) => rememberLastAccounts({ db: connection, settings }, used),
    loadTheme: () => settings.get(connection, 'theme'),
    saveTheme: (theme) => settings.set(connection, 'theme', theme),
    loadDevicePreferences: () => loadDevicePreferences({ db: connection, settings }),
    saveDevicePreference: (key, on) => saveDevicePreference({ db: connection, settings }, key, on),
    exportSalesCsv: async (scope, share) => {
      const { module, deps } = await loadExport();
      return module.exportSalesCsv(deps, { scope, share });
    },
    backupNow: async (share) => {
      const { module, deps } = await loadExport();
      return module.backupNow(deps, { share });
    },
    loadBackupStatus: async () => {
      const { module, deps } = await loadExport();
      return module.loadBackupStatus(deps);
    },
    // Sob demanda: o Zod do schema (~25 KB gzip) fica fora do JS inicial (só Ajustes e o dev usam).
    importSeed: async (input) => {
      const { importSeed } = await import('@/application/catalog/importSeed');
      return importSeed({ db: connection, clock, idGen, outbox, catalog, stock }, input);
    },
    syncRunner,
    syncNow: (kind) => syncRunner.request(kind),
    autoSync,
    syncOnResume: async () => {
      const fair = await loadOpenFair(fairDeps);
      await autoSync(fair === null ? 'full' : 'push');
    },
    // Conectou: já manda o que estava guardado e traz o que o site tem.
    pairDevice: async (text) => {
      const result = await (await loadSync()).pair(text);
      if (result.ok) fireSync('full');
      return result;
    },
    // O chip de Vender lê isto: sem Zod (só a leitura das tabelas do sync).
    loadSyncStatus: async () => {
      const [{ loadSyncStatus }, store] = await Promise.all([
        import('@/application/sync/syncStatus'),
        loadSyncStore(),
      ]);
      return loadSyncStatus({ db: connection, settings, store });
    },
    // Sob demanda: só a tela de trocar de celular usa.
    loadWipeStatus: async () => {
      const [{ loadWipeStatus }, store] = await Promise.all([
        import('@/application/device/dataWipe'),
        loadSyncStore(),
      ]);
      return loadWipeStatus({ db: connection, settings, store, fairs, wiper });
    },
    wipeDeviceData: async (cmd) => {
      const [{ wipeDeviceData }, store] = await Promise.all([
        import('@/application/device/dataWipe'),
        loadSyncStore(),
      ]);
      return wipeDeviceData({ db: connection, settings, store, fairs, wiper }, cmd);
    },
    device,
    schemaVersion: to,
    close: () => connection.close(),
  };
}
