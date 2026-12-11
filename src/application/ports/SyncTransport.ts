// Porta do transporte do sync (CONTEXTO §5 e §11, passo 2.3). Só HTTP: o protocolo (lotes, recusas,
// páginas do pull) fica em application/sync. O adaptador mora em src/infra/sync/ (único lugar com
// rede, CLAUDE.md regra 2) e usa o endereço fixo do build: o caminho aqui nunca traz domínio.
import type { JsonValue } from './Outbox';

export interface SyncRequest {
  readonly method: 'GET' | 'POST';
  /** Caminho a partir da base da API (`/sync/push`, `/devices/pair`…). */
  readonly path: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: JsonValue;
}

export interface SyncResponse {
  readonly status: number;
  /** Corpo já lido como JSON (ou `null`); quem valida é o caso de uso, com Zod. */
  readonly data: unknown;
}

/** Sem conexão, tempo esgotado ou DNS: o pedido nem chegou a ter resposta. */
export class SyncNetworkError extends Error {
  constructor(message = 'Sem conexão com o site') {
    super(message);
    this.name = 'SyncNetworkError';
  }
}

export interface SyncTransport {
  /** Resolve com qualquer status HTTP; rejeita com `SyncNetworkError` quando não houve resposta. */
  request(req: SyncRequest): Promise<SyncResponse>;
}
