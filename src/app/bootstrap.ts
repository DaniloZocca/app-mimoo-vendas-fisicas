// Abre o banco e monta os serviços uma única vez por carregamento da página (o StrictMode do React
// monta os componentes duas vezes em dev; a promessa fica guardada aqui).
import {
  createScreenAwakeSync,
  type DevicePreferences,
  type ScreenAwakeSync,
} from '@/application/device/preferences';
import type { Haptics, ManageSpaceRequests, SystemBack } from '@/application/ports/DeviceFeedback';
import type { FileExport } from '@/application/ports/FileExport';
import type { PhotoEncoder } from '@/application/ports/PhotoEncoder';
import type { SyncTransport } from '@/application/ports/SyncTransport';
import { systemClock } from '@/infra/clock/systemClock';
import { createUlidIdGen } from '@/infra/clock/ulidIdGen';
import { createCapacitorHaptics } from '@/infra/device/capacitorHaptics';
import { createKeepAwake } from '@/infra/device/keepAwake';
import { createSystemBack } from '@/infra/device/systemBack';
import { createDataWiper, createManageSpaceRequests } from '@/infra/device/dataGuard';
import { applyTheme, THEMES, type Theme } from '@/ui/theme';
import { openDatabase, type DatabaseKind } from './openDatabase';
import { openFileExport } from './openFileExport';
import { APP_VERSION } from './appVersion';
import type { DevSeedSource } from './devSeed';
import { createServices, type AppServices } from './services';

export interface BootResult {
  readonly services: AppServices;
  readonly databaseKind: DatabaseKind;
  /** Só no `npm run dev` com o banco em memória: de onde veio o catálogo importado na abertura. */
  readonly devSeed: DevSeedSource | null;
  /** Tema salvo em `settings` (Padrão se nunca escolhido), já aplicado no `<html>`. */
  readonly theme: Theme;
  /** Modo Banca salvo em `settings` (1.10, D-32): fechar e reabrir não tira o celular da Banca. */
  readonly banca: boolean;
  /** Tela ligada em Vender e vibração (1.12, D-34), lidas de `settings`. */
  readonly preferences: DevicePreferences;
  /** Vibração curta (plugin Haptics; no navegador, `navigator.vibrate`). */
  readonly haptics: Haptics;
  /** Flag de tela ligada do aparelho (plugin próprio KeepAwake; no navegador, nada). */
  readonly screenAwake: ScreenAwakeSync;
  /** Botão Voltar do Android (`@capacitor/app`; no navegador, nada). */
  readonly systemBack: SystemBack;
  /** "Gerenciar espaço" do Android abre a tela de trocar de celular (2.5; no navegador, nada). */
  readonly manageSpace: ManageSpaceRequests;
}

function isTheme(value: string | null): value is Theme {
  return THEMES.some((t) => t === value);
}

/** Os plugins de arquivo só carregam no primeiro exportar (fora do caminho da abertura). */
function lazyFileExport(): FileExport {
  let opened: Promise<FileExport> | null = null;
  return {
    save: async (files, options) => {
      opened ??= openFileExport().catch((error: unknown) => {
        opened = null;
        throw error;
      });
      return (await opened).save(files, options);
    },
  };
}

/** O transporte do sync só carrega no primeiro pedido (nunca na abertura nem na venda). */
function lazySyncTransport(): SyncTransport {
  let opened: Promise<SyncTransport> | null = null;
  return {
    request: async (req) => {
      opened ??= import('@/infra/sync/capacitorHttpTransport').then((m) =>
        m.createCapacitorHttpTransport(),
      );
      return (await opened).request(req);
    },
  };
}

/** O codificador de foto (2.6) só carrega quando o dono escolhe uma foto em Preços e custos. */
function lazyPhotoEncoder(): PhotoEncoder {
  return {
    decode: async (source) => {
      const { createCanvasPhotoEncoder } = await import('@/infra/files/canvasPhotoEncoder');
      return createCanvasPhotoEncoder().decode(source);
    },
  };
}

async function boot(): Promise<BootResult> {
  const { kind, connection } = await openDatabase();
  const services = await createServices(connection, {
    clock: systemClock,
    idGen: createUlidIdGen(systemClock),
    files: lazyFileExport(),
    transport: lazySyncTransport(),
    appVersion: APP_VERSION,
    wiper: createDataWiper(),
    photoEncoder: lazyPhotoEncoder(),
  });
  let devSeed: DevSeedSource | null = null;
  // `import.meta.env.DEV` vira `false` no build: o Vite tira este ramo, o devSeed.ts e os JSON.
  if (import.meta.env.DEV && kind === 'sqljs-memoria') {
    const { importDevSeed } = await import('./devSeed');
    devSeed = (await importDevSeed(services.importSeed)).source;
  }
  // Build de E2E (`vite build --mode e2e`, D-35): sempre o catálogo de exemplo. No build de produção
  // o `MODE` é 'production' e o Vite tira este ramo e o e2eSeed.ts.
  if (import.meta.env.MODE === 'e2e' && kind === 'sqljs-memoria') {
    const { importE2eSeed } = await import('./e2eSeed');
    await importE2eSeed(services.importSeed);
  }
  // APK com catálogo embutido (feira de 18/12): só age se o build trouxe data/privado/apk/.
  if (import.meta.env.MODE !== 'e2e' && kind !== 'sqljs-memoria') {
    const { importBundledCatalog } = await import('./bundledCatalog');
    await importBundledCatalog(services);
  }
  const saved = await services.loadTheme();
  const theme: Theme = isTheme(saved) ? saved : 'padrao';
  applyTheme(theme);
  const banca = await services.loadBancaMode();
  const preferences = await services.loadDevicePreferences();
  return {
    services,
    databaseKind: kind,
    devSeed,
    theme,
    banca,
    preferences,
    haptics: createCapacitorHaptics(),
    screenAwake: createScreenAwakeSync(createKeepAwake()),
    systemBack: createSystemBack(),
    manageSpace: createManageSpaceRequests(),
  };
}

let pending: Promise<BootResult> | null = null;

export function bootOnce(): Promise<BootResult> {
  pending ??= boot();
  return pending;
}
