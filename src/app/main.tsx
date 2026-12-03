import { StrictMode, Suspense, use } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { BootError, BootErrorBoundary, BootLoading } from './BootScreens.tsx';
import { bootOnce } from './bootstrap';
import '@/styles/index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Elemento #root não encontrado no index.html');
}

function Ready() {
  const boot = use(bootOnce());
  return <App boot={boot} />;
}

createRoot(rootElement).render(
  <StrictMode>
    <BootErrorBoundary fallback={(error) => <BootError error={error} />}>
      <Suspense fallback={<BootLoading />}>
        <Ready />
      </Suspense>
    </BootErrorBoundary>
  </StrictMode>,
);
