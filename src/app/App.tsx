// Raiz das telas: abre direto em Vender (passo 1.5, CONTEXTO §9). Rotas por hash (funciona no WebView
// do Capacitor sem servidor): #/ajustes, #/vendas, #/feira[/<id>], #/estoque, #/precos e #/exportar (lazy, no build também) e #/design (lazy, só no `npm run dev`:
// no build `import.meta.env.DEV` vira `false` e o Vite tira a tela, o import dela e o botão).
import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import SellPage, { PAYMENT_ACCOUNTS_KEY, SELL_GRID_KEY } from '@/features/sell/SellPage.tsx';
import type { VoidSaleCommand, VoidSaleResult } from '@/application/sales/voidSale';
import { applyTheme, type Theme } from '@/ui/theme';
import { backStack } from '@/ui/backStack';
import type { Tab } from '@/ui/TabBar.tsx';
import { FAIR_KEY } from '@/features/fair/keys';
import { SALES_HISTORY_KEY } from '@/features/history/keys';
import { BACKUP_STATUS_KEY } from '@/features/export/keys';
import { SYNC_STATUS_KEY } from '@/features/sync/keys';
import { SyncChip } from '@/features/sync/SyncChip.tsx';
import type { AppServices } from './services';
import { localDayRange } from '@/domain/localTime';
import {
  tapFeedback,
  wantsScreenOn,
  type DevicePreferenceKey,
  type DevicePreferences,
  type ScreenAwakeSync,
} from '@/application/device/preferences';
import type { ManageSpaceRequests, SystemBack } from '@/application/ports/DeviceFeedback';
import type { BootResult } from './bootstrap';

const DesignPage = import.meta.env.DEV
  ? lazy(() => import('@/features/design/DesignPage.tsx'))
  : null;

const SettingsPage = lazy(() => import('@/features/settings/SettingsPage.tsx'));
const HistoryPage = lazy(() => import('@/features/history/HistoryPage.tsx'));
const FairPage = lazy(() => import('@/features/fair/FairPage.tsx'));
const StockPage = lazy(() => import('@/features/stock/StockPage.tsx'));
const PricingPage = lazy(() => import('@/features/pricing/PricingPage.tsx'));
const ExportPage = lazy(() => import('@/features/export/ExportPage.tsx'));
const SyncPage = lazy(() => import('@/features/sync/SyncPage.tsx'));
const WipePage = lazy(() => import('@/features/sync/WipePage.tsx'));

const DESIGN_HASH = '#/design';
const SETTINGS_HASH = '#/ajustes';
const SALES_HASH = '#/vendas';
const FAIR_HASH = '#/feira';
const STOCK_HASH = '#/estoque';
const PRICING_HASH = '#/precos';
const EXPORT_HASH = '#/exportar';
const SYNC_HASH = '#/sync';
const WIPE_HASH = '#/trocar-celular';

/** Barra de abas (1.9): Vender · Feira · Estoque · Mais (Ajustes). */
const TAB_HASH: Record<Tab, string> = {
  vender: '',
  feira: FAIR_HASH,
  estoque: STOCK_HASH,
  mais: SETTINGS_HASH,
};

function navigate(tab: Tab): void {
  go(TAB_HASH[tab]);
}

/** Vender é a tela de qualquer endereço que não é de outra tela (como no roteamento abaixo). */
export function isSellHash(hash: string, dev: boolean): boolean {
  if (dev && hash === DESIGN_HASH) return false;
  if (hash === FAIR_HASH || hash.startsWith(`${FAIR_HASH}/`)) return false;
  return ![
    SETTINGS_HASH,
    SALES_HASH,
    STOCK_HASH,
    PRICING_HASH,
    EXPORT_HASH,
    SYNC_HASH,
    WIPE_HASH,
  ].includes(hash);
}

/**
 * Tela ligada (1.12, D-34): liga em Vender, limpa ao sair e reaplica quando o app volta do segundo
 * plano com Vender aberta (o plugin nativo também reaplica no onResume).
 */
function useScreenAwake(sync: ScreenAwakeSync, want: boolean): void {
  useEffect(() => {
    sync.update(want);
  }, [sync, want]);
  useEffect(() => {
    function onVisibility(): void {
      if (document.visibilityState === 'visible') sync.resume();
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sync]);
}

/**
 * Voltar do Android quando nenhuma folha nem subtela tratou (backStack.ts): de Feira, Estoque, Mais e
 * Vendas vai para Vender; em Vender sai do app (minimiza).
 */
export function backTarget(hash: string, dev: boolean): { readonly go: string } | 'leave' {
  return isSellHash(hash, dev) ? 'leave' : { go: '' };
}

function useSystemBack(systemBack: SystemBack): void {
  useEffect(
    () =>
      systemBack.listen(() => {
        if (backStack.handle()) return;
        const target = backTarget(readHash(), import.meta.env.DEV);
        if (target === 'leave') systemBack.leaveApp();
        else go(target.go);
      }),
    [systemBack],
  );
}

/** "Gerenciar espaço" do Android (2.5): abre a tela de trocar de celular, nunca apaga direto. */
function useManageSpace(manageSpace: ManageSpaceRequests): void {
  useEffect(
    () =>
      manageSpace.listen(() => {
        go(WIPE_HASH);
      }),
    [manageSpace],
  );
}

/**
 * Sync (2.3): voltar ao app dispara o sync (com feira aberta, só o push; pedido do dono) e cada
 * rodada que termina relê o indicador. Sem polling.
 */
function useSyncTriggers(services: AppServices, onSettled: () => void): void {
  useEffect(() => {
    function onVisibility(): void {
      if (document.visibilityState === 'visible') services.syncOnResume().catch(() => undefined);
    }
    document.addEventListener('visibilitychange', onVisibility);
    let wasRunning = services.syncRunner.getState().running;
    const stop = services.syncRunner.subscribe(() => {
      const running = services.syncRunner.getState().running;
      if (wasRunning && !running) onSettled();
      wasRunning = running;
    });
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [services, onSettled]);
}

function go(hash: string): void {
  window.location.hash = hash;
}

function subscribeHash(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
  };
}

function readHash(): string {
  return window.location.hash;
}

const DATABASE_LABEL = {
  'sqlite-nativo': 'SQLite do aparelho',
  'sqljs-memoria': 'banco em memória do navegador',
} as const;

const DEV_SEED_LABEL = {
  privado: 'seed da planilha (data/privado)',
  exemplo: 'seed de exemplo',
} as const;

export function App({ boot }: { readonly boot: BootResult }) {
  const { services, databaseKind, devSeed } = boot;
  const queryClient = useQueryClient();
  const hash = useSyncExternalStore(subscribeHash, readHash);
  const [theme, setTheme] = useState<Theme>(boot.theme);
  const [banca, setBanca] = useState(boot.banca);
  const [preferences, setPreferences] = useState<DevicePreferences>(boot.preferences);
  useSystemBack(boot.systemBack);
  useManageSpace(boot.manageSpace);
  const onSell = isSellHash(hash, import.meta.env.DEV);
  // Voltar para Vender relê o indicador (preços, estoque e importação também geram envios).
  useEffect(() => {
    if (onSell) void queryClient.invalidateQueries({ queryKey: SYNC_STATUS_KEY });
  }, [onSell, queryClient]);
  useSyncTriggers(services, () => {
    // O pull pode trazer preço e catálogo novos: a grade e o indicador releem.
    void queryClient.invalidateQueries({ queryKey: SYNC_STATUS_KEY });
    void queryClient.invalidateQueries({ queryKey: SELL_GRID_KEY });
  });
  useScreenAwake(
    boot.screenAwake,
    wantsScreenOn(preferences.keepScreenOn, isSellHash(hash, import.meta.env.DEV)),
  );

  function changePreference(key: DevicePreferenceKey, on: boolean): void {
    const field = key === 'keep_screen_on' ? 'keepScreenOn' : 'vibration';
    setPreferences((prev) => ({ ...prev, [field]: on }));
    // Se não gravar, volta ao que estava (como o modo Banca).
    services.saveDevicePreference(key, on).catch(() => {
      setPreferences((prev) => ({ ...prev, [field]: !on }));
    });
  }

  function changeTheme(next: Theme): void {
    setTheme(next);
    applyTheme(next);
    // Só visual: se não gravar, o tema volta ao salvo na próxima abertura.
    services.saveTheme(next).catch(() => undefined);
  }

  function changeBanca(on: boolean): void {
    setBanca(on);
    // Se não gravar, a tela avisa e volta ao que estava gravado.
    services.saveBancaMode(on).catch(() => {
      setBanca(!on);
    });
  }

  const exportActions = {
    exportSalesCsv: services.exportSalesCsv,
    backupNow: async (share: boolean) => {
      const result = await services.backupNow(share);
      void queryClient.invalidateQueries({ queryKey: SYNC_STATUS_KEY });
      return result;
    },
    loadBackupStatus: services.loadBackupStatus,
  };

  if (DesignPage && hash === DESIGN_HASH) {
    return (
      <Suspense fallback={null}>
        <DesignPage />
      </Suspense>
    );
  }

  // Estorno também mexe no estoque: a grade de Vender e a feira releem.
  async function voidSale(cmd: VoidSaleCommand): Promise<VoidSaleResult> {
    const result = await services.voidSale(cmd);
    void queryClient.invalidateQueries({ queryKey: SELL_GRID_KEY });
    void queryClient.invalidateQueries({ queryKey: FAIR_KEY });
    void queryClient.invalidateQueries({ queryKey: SYNC_STATUS_KEY });
    return result;
  }

  /**
   * Abrir, levar ou fechar a feira e os lançamentos do Estoque (1.9) mudam o local e o saldo: a grade
   * de Vender, o histórico e o painel da feira releem.
   */
  function touchingStock<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
    return async (...args: A): Promise<R> => {
      const result = await fn(...args);
      void queryClient.invalidateQueries({ queryKey: SELL_GRID_KEY });
      void queryClient.invalidateQueries({ queryKey: SALES_HISTORY_KEY });
      void queryClient.invalidateQueries({ queryKey: FAIR_KEY });
      void queryClient.invalidateQueries({ queryKey: SYNC_STATUS_KEY });
      return result;
    };
  }

  if (hash === FAIR_HASH || hash.startsWith(`${FAIR_HASH}/`)) {
    const reportId = hash.startsWith(`${FAIR_HASH}/`) ? hash.slice(FAIR_HASH.length + 1) : null;
    return (
      <Suspense fallback={null}>
        <FairPage
          reportId={reportId === '' ? null : reportId}
          today={() => {
            const now = services.clock.nowIso();
            return localDayRange(now, services.clock.offsetMinutesAt(now)).date;
          }}
          loadOpenFair={services.loadOpenFair}
          listFairs={services.listFairs}
          loadFairReport={services.loadFairReport}
          loadTakeStock={services.loadTakeStock}
          openFair={touchingStock(services.openFair)}
          takeStock={touchingStock(services.takeStock)}
          confirmPix={touchingStock(services.confirmPix)}
          closeFair={touchingStock(services.closeFair)}
          onOpenReport={(eventId) => {
            go(`${FAIR_HASH}/${eventId}`);
          }}
          onOpenSales={() => {
            go(SALES_HASH);
          }}
          onBack={() => {
            go(reportId === null || reportId === '' ? '' : FAIR_HASH);
          }}
          onNavigate={navigate}
          banca={banca}
          backupAfterClose={async () => {
            const result = await services.backupNow(false);
            void queryClient.invalidateQueries({ queryKey: BACKUP_STATUS_KEY });
            void queryClient.invalidateQueries({ queryKey: SYNC_STATUS_KEY });
            return result;
          }}
          exportActions={exportActions}
        />
      </Suspense>
    );
  }

  // Exportar e backup (1.11) é só do dono: no modo Banca o endereço cai em Ajustes.
  if (hash === EXPORT_HASH && !banca) {
    return (
      <Suspense fallback={null}>
        <ExportPage
          {...exportActions}
          listFairs={services.listFairs}
          onBack={() => {
            go(SETTINGS_HASH);
          }}
          onNavigate={navigate}
        />
      </Suspense>
    );
  }

  // Preços e custos (1.10) é só do dono: no modo Banca o endereço cai em Ajustes.
  if (hash === PRICING_HASH && !banca) {
    // Preço novo muda a grade de Vender (preço e variante sem preço que passa a vender).
    const touchingGrid = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => {
      return async (...args: A): Promise<R> => {
        const result = await fn(...args);
        void queryClient.invalidateQueries({ queryKey: SELL_GRID_KEY });
        return result;
      };
    };
    return (
      <Suspense fallback={null}>
        <PricingPage
          loadPricing={services.loadPricing}
          setPrice={touchingGrid(services.setPrice)}
          updateVariantCost={services.updateVariantCost}
          setFilamentPrice={services.setFilamentPrice}
          saveCostSettings={services.saveCostSettings}
          setProductPhoto={touchingGrid(services.setProductPhoto)}
          removeProductPhoto={touchingGrid(services.removeProductPhoto)}
          onBack={() => {
            go(SETTINGS_HASH);
          }}
          onNavigate={navigate}
        />
      </Suspense>
    );
  }

  if (hash === SYNC_HASH) {
    return (
      <Suspense fallback={null}>
        <SyncPage
          loadStatus={services.loadSyncStatus}
          runner={services.syncRunner}
          syncNow={() => services.syncNow('full')}
          pairDevice={services.pairDevice}
          nowIso={() => services.clock.nowIso()}
          offsetMinutesAt={(iso) => services.clock.offsetMinutesAt(iso)}
          banca={banca}
          onBack={() => {
            window.history.back();
          }}
          onNavigate={navigate}
          onOpenWipe={() => {
            go(WIPE_HASH);
          }}
        />
      </Suspense>
    );
  }

  // Trocar de celular / apagar (2.5, D-41). Também na Banca: a própria tela mostra o bloqueio.
  if (hash === WIPE_HASH) {
    return (
      <Suspense fallback={null}>
        <WipePage
          loadStatus={services.loadWipeStatus}
          wipe={services.wipeDeviceData}
          syncNow={() => services.syncNow('full')}
          backupNow={() => exportActions.backupNow(true)}
          deviceLetter={services.device.letter}
          onBack={() => {
            go(SYNC_HASH);
          }}
          onOpenFair={() => {
            go(FAIR_HASH);
          }}
          onOpenSettings={() => {
            go(SETTINGS_HASH);
          }}
        />
      </Suspense>
    );
  }

  if (hash === STOCK_HASH) {
    return (
      <Suspense fallback={null}>
        <StockPage
          loadStock={services.loadStock}
          loadSkuHistory={services.loadSkuHistory}
          recordProduction={touchingStock(services.recordProduction)}
          adjustStock={touchingStock(services.adjustStock)}
          registerLoss={touchingStock(services.registerLoss)}
          onNavigate={navigate}
          banca={banca}
        />
      </Suspense>
    );
  }

  if (hash === SALES_HASH) {
    return (
      <Suspense fallback={null}>
        <HistoryPage
          loadSalesDay={services.loadSalesDay}
          loadSaleDetail={services.loadSaleDetail}
          voidSale={voidSale}
          onBack={() => {
            go('');
          }}
        />
      </Suspense>
    );
  }

  if (hash === SETTINGS_HASH || hash === PRICING_HASH || hash === EXPORT_HASH) {
    const about = [
      `Banco pronto · versão ${String(services.schemaVersion)}`,
      `Aparelho ${services.device.letter} · ${DATABASE_LABEL[databaseKind]}`,
      ...(devSeed ? [`Dev: ${DEV_SEED_LABEL[devSeed]}`] : []),
    ];
    return (
      <Suspense fallback={null}>
        <SettingsPage
          countProducts={() => services.catalog.countProducts(services.db)}
          importSeed={async (input) => {
            const result = await services.importSeed(input);
            await queryClient.invalidateQueries({ queryKey: SELL_GRID_KEY });
            return result;
          }}
          loadPaymentAccounts={services.loadPaymentAccounts}
          saveBankAccount={async (input) => {
            const result = await services.saveBankAccount(input);
            await queryClient.invalidateQueries({ queryKey: PAYMENT_ACCOUNTS_KEY });
            return result;
          }}
          about={about}
          onOpenDesign={
            import.meta.env.DEV
              ? () => {
                  go(DESIGN_HASH);
                }
              : undefined
          }
          onNavigate={navigate}
          banca={banca}
          onBancaChange={changeBanca}
          onOpenPricing={() => {
            go(PRICING_HASH);
          }}
          onOpenExport={() => {
            go(EXPORT_HASH);
          }}
          onOpenSync={() => {
            go(SYNC_HASH);
          }}
          theme={theme}
          onThemeChange={changeTheme}
          preferences={preferences}
          onPreferenceChange={changePreference}
        />
      </Suspense>
    );
  }

  return (
    <SellPage
      loadGrid={services.loadSellGrid}
      registerSale={services.registerSale}
      voidSale={voidSale}
      newSaleId={() => services.idGen.newId()}
      loadPaymentAccounts={services.loadPaymentAccounts}
      rememberLastAccounts={services.rememberLastAccounts}
      deviceLetter={services.device.letter}
      theme={theme}
      onThemeChange={changeTheme}
      onOpenSettings={() => {
        go(SETTINGS_HASH);
      }}
      onOpenSales={() => {
        go(SALES_HASH);
      }}
      onOpenFair={() => {
        go(FAIR_HASH);
      }}
      loadTodaySales={() => services.loadSalesDay(0)}
      onNavigate={navigate}
      banca={banca}
      onTapFeedback={() => {
        tapFeedback(boot.haptics, preferences.vibration);
      }}
      syncChip={(fairOpen) => (
        <SyncChip
          loadStatus={services.loadSyncStatus}
          runner={services.syncRunner}
          fairOpen={fairOpen}
          nowIso={() => services.clock.nowIso()}
          onOpen={() => {
            go(SYNC_HASH);
          }}
        />
      )}
    />
  );
}
