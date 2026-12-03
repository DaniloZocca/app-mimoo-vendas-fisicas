// Telas da abertura do app (passo 1.2): carregando o banco e erro ao abrir.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/ui/Button.tsx';

export function BootLoading() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-2 p-6 text-center">
      <h1 className="text-3xl font-bold">Mimoo PDV</h1>
      <p role="status" className="text-lg font-semibold">
        Abrindo o banco…
      </p>
    </main>
  );
}

export function BootError({ error }: { readonly error: unknown }) {
  const detail = error instanceof Error ? error.message : String(error);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-3xl font-bold">Não deu para abrir o banco</h1>
      <p className="text-lg">Nenhuma venda foi perdida. Feche e abra o app de novo.</p>
      <p className="text-texto-suave max-w-md text-sm break-words">{detail}</p>
      <Button
        variant="primary"
        size="lg"
        fullWidth
        onClick={() => {
          window.location.reload();
        }}
      >
        Tentar de novo
      </Button>
    </main>
  );
}

interface BoundaryProps {
  readonly fallback: (error: unknown) => ReactNode;
  readonly children: ReactNode;
}

interface BoundaryState {
  readonly failed: boolean;
  readonly error: unknown;
}

export class BootErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false, error: null };

  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { failed: true, error };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('Falha na abertura do app', error, info.componentStack);
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback(this.state.error) : this.props.children;
  }
}
