// TanStack Query (D-27) só para ler o SQLite local. `networkMode: 'always'`: no padrão ('online') a
// biblioteca pausa consultas quando o celular está sem rede, e o app roda em modo avião (RNF01).
import { QueryClient } from '@tanstack/react-query';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: 'always',
        // O banco só muda pelo próprio app: quem grava invalida a consulta.
        staleTime: Infinity,
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      },
      mutations: { networkMode: 'always', retry: false },
    },
  });
}
