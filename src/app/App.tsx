// Tela provisória até o passo 1.5 (Vender); mostra "Banco pronto" (1.2) e o catálogo (1.3), com o
// caminho para Ajustes (#/ajustes, carregada sob demanda, no build também).
// A tela /design abre por #/design (hash funciona no WebView do Capacitor sem servidor), é carregada sob demanda e existe só no `npm run dev`: no build de produção (e no APK)
// `import.meta.env.DEV` vira `false` e o Vite tira a tela, o import dela e o botão.
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '@/ui/Button.tsx';
import type { BootResult } from './bootstrap';

const DesignPage = import.meta.env.DEV
  ? lazy(() => import('@/features/design/DesignPage.tsx'))
  : null;

const SettingsPage = lazy(() => import('@/features/settings/SettingsPage.tsx'));

const DESIGN_HASH = '#/design';
const SETTINGS_HASH = '#/ajustes';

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
  const hash = useSyncExternalStore(subscribeHash, readHash);
  const [products, setProducts] = useState<number | null>(null);

  useEffect(() => {
    if (hash === SETTINGS_HASH) return;
    let alive = true;
    void services.catalog.countProducts(services.db).then((n) => {
      if (alive) setProducts(n);
    });
    return () => {
      alive = false;
    };
  }, [hash, services]);

  if (DesignPage && hash === DESIGN_HASH) {
    return (
      <Suspense fallback={null}>
        <DesignPage />
      </Suspense>
    );
  }

  if (hash === SETTINGS_HASH) {
    return (
      <Suspense fallback={null}>
        <SettingsPage
          countProducts={() => services.catalog.countProducts(services.db)}
          importSeed={services.importSeed}
          onBack={() => {
            go('');
          }}
        />
      </Suspense>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-3xl font-bold">Mimoo PDV</h1>
      <p className="text-lg font-semibold">Vendas em feiras, sem internet.</p>
      <p role="status" className="text-lg font-semibold">
        Banco pronto · versão {services.schemaVersion}
      </p>
      <p className="text-texto-suave text-sm">
        Aparelho {services.device.letter} · {DATABASE_LABEL[databaseKind]}
      </p>
      <p className="text-lg">
        {products === null
          ? 'Contando produtos…'
          : `Catálogo: ${String(products)} ${products === 1 ? 'produto' : 'produtos'}`}
        {devSeed && ` · ${DEV_SEED_LABEL[devSeed]}`}
      </p>
      <Button
        onClick={() => {
          go(SETTINGS_HASH);
        }}
      >
        Ajustes
      </Button>
      {import.meta.env.DEV && (
        <Button
          variant="primary"
          onClick={() => {
            go(DESIGN_HASH);
          }}
        >
          Ver design system
        </Button>
      )}
    </main>
  );
}
