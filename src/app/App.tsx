// Raiz das telas: abre direto em Vender (passo 1.5, CONTEXTO §9). Rotas por hash (funciona no WebView
// do Capacitor sem servidor): #/ajustes e #/vendas (lazy, no build também) e #/design (lazy, só no `npm run dev`:
// no build `import.meta.env.DEV` vira `false` e o Vite tira a tela, o import dela e o botão).
import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useState, useSyncExternalStore } from 'react';
import SellPage, { PAYMENT_ACCOUNTS_KEY, SELL_GRID_KEY } from '@/features/sell/SellPage.tsx';
import type { VoidSaleCommand, VoidSaleResult } from '@/application/sales/voidSale';
import { applyTheme, type Theme } from '@/ui/theme';
import type { BootResult } from './bootstrap';

const DesignPage = import.meta.env.DEV
  ? lazy(() => import('@/features/design/DesignPage.tsx'))
  : null;

const SettingsPage = lazy(() => import('@/features/settings/SettingsPage.tsx'));
const HistoryPage = lazy(() => import('@/features/history/HistoryPage.tsx'));

const DESIGN_HASH = '#/design';
const SETTINGS_HASH = '#/ajustes';
const SALES_HASH = '#/vendas';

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

  function changeTheme(next: Theme): void {
    setTheme(next);
    applyTheme(next);
    // Só visual: se não gravar, o tema volta ao salvo na próxima abertura.
    services.saveTheme(next).catch(() => undefined);
  }

  if (DesignPage && hash === DESIGN_HASH) {
    return (
      <Suspense fallback={null}>
        <DesignPage />
      </Suspense>
    );
  }

  // Estorno também mexe no estoque: a grade de Vender relê.
  async function voidSale(cmd: VoidSaleCommand): Promise<VoidSaleResult> {
    const result = await services.voidSale(cmd);
    void queryClient.invalidateQueries({ queryKey: SELL_GRID_KEY });
    return result;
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

  if (hash === SETTINGS_HASH) {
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
          onBack={() => {
            go('');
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
      loadTodaySales={() => services.loadSalesDay(0)}
    />
  );
}
