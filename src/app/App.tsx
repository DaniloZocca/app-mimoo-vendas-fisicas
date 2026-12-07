// Raiz das telas: abre direto em Vender (passo 1.5, CONTEXTO §9). Rotas por hash (funciona no WebView
// do Capacitor sem servidor): #/ajustes, #/vendas, #/feira[/<id>], #/estoque, #/precos e #/exportar (lazy, no build também) e #/design (lazy, só no `npm run dev`:
// no build `import.meta.env.DEV` vira `false` e o Vite tira a tela, o import dela e o botão).
import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useState, useSyncExternalStore } from 'react';
import SellPage, { PAYMENT_ACCOUNTS_KEY, SELL_GRID_KEY } from '@/features/sell/SellPage.tsx';
import type { VoidSaleCommand, VoidSaleResult } from '@/application/sales/voidSale';
import { applyTheme, type Theme } from '@/ui/theme';
import type { Tab } from '@/ui/TabBar.tsx';
import { FAIR_KEY } from '@/features/fair/keys';
import { SALES_HISTORY_KEY } from '@/features/history/keys';
import { BACKUP_STATUS_KEY } from '@/features/export/keys';
import { localDayRange } from '@/domain/localTime';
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

const DESIGN_HASH = '#/design';
const SETTINGS_HASH = '#/ajustes';
const SALES_HASH = '#/vendas';
const FAIR_HASH = '#/feira';
const STOCK_HASH = '#/estoque';
const PRICING_HASH = '#/precos';
const EXPORT_HASH = '#/exportar';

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
    backupNow: services.backupNow,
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
          onBack={() => {
            go(SETTINGS_HASH);
          }}
          onNavigate={navigate}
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
    />
  );
}
