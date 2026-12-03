// Tela provisória até o passo 1.5 (Vender). A tela /design abre por #/design (hash funciona no WebView do
// Capacitor sem servidor), é carregada sob demanda e existe só no `npm run dev`: no build de produção (e no APK)
// `import.meta.env.DEV` vira `false` e o Vite tira a tela, o import dela e o botão.
import { lazy, Suspense, useSyncExternalStore } from 'react';
import { Button } from '@/ui/Button.tsx';

const DesignPage = import.meta.env.DEV
  ? lazy(() => import('@/features/design/DesignPage.tsx'))
  : null;

const DESIGN_HASH = '#/design';

function subscribeHash(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
  };
}

function readHash(): string {
  return window.location.hash;
}

export function App() {
  const hash = useSyncExternalStore(subscribeHash, readHash);

  if (DesignPage && hash === DESIGN_HASH) {
    return (
      <Suspense fallback={null}>
        <DesignPage />
      </Suspense>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-3xl font-bold">Mimoo PDV</h1>
      <p className="text-lg font-semibold">Vendas em feiras, sem internet.</p>
      {import.meta.env.DEV && (
        <Button
          variant="primary"
          onClick={() => {
            window.location.hash = DESIGN_HASH;
          }}
        >
          Ver design system
        </Button>
      )}
    </main>
  );
}
