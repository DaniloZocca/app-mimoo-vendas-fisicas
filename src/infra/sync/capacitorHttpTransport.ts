// Transporte do sync pelo `CapacitorHttp` nativo (passo 2.3, D-39): no APK o pedido sai pelo Java,
// fora do WebView, então o CORS do site não barra a origem `https://localhost`. Único lugar do app
// que fala com a rede (CLAUDE.md regra 2; o ESLint só deixa importar o CapacitorHttp aqui).
//
// O endereço é fixo no build (pedido do dono): o caso de uso manda só o caminho, e nada que venha
// de fora (texto do QR, resposta do site) muda o domínio. Sem redirecionamento, para o token nunca
// seguir para outro endereço. Erro de rede vira `SyncNetworkError` sem a mensagem original.
import { CapacitorHttp, type HttpOptions, type HttpResponse } from '@capacitor/core';
import {
  SyncNetworkError,
  type SyncRequest,
  type SyncResponse,
  type SyncTransport,
} from '@/application/ports/SyncTransport';

/** API do PDV no site (contrato docs/api/pos-sync.yaml). */
export const SYNC_API_URL = 'https://api.mimoolab.com.br/api/pos';
export const SYNC_TIMEOUT_MS = 15_000;

const SAFE_PATH = /^\/[a-z0-9/_-]+$/;

export interface HttpClient {
  request(options: HttpOptions): Promise<HttpResponse>;
}

export function createCapacitorHttpTransport(
  http: HttpClient = CapacitorHttp,
  baseUrl: string = SYNC_API_URL,
): SyncTransport {
  if (!baseUrl.startsWith('https://')) throw new RangeError('O sync só fala com https');
  return {
    async request(req: SyncRequest): Promise<SyncResponse> {
      if (!SAFE_PATH.test(req.path) || req.path.includes('..')) {
        throw new RangeError(`Caminho inválido: ${req.path}`);
      }
      const options: HttpOptions = {
        url: `${baseUrl}${req.path}`,
        method: req.method,
        headers: {
          Accept: 'application/json',
          ...(req.body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...req.headers,
        },
        connectTimeout: SYNC_TIMEOUT_MS,
        readTimeout: SYNC_TIMEOUT_MS,
        disableRedirects: true,
        responseType: 'json',
      };
      if (req.query !== undefined) options.params = { ...req.query };
      if (req.body !== undefined) options.data = req.body;
      let res: HttpResponse;
      try {
        res = await http.request(options);
      } catch {
        throw new SyncNetworkError();
      }
      return { status: res.status, data: (res.data as unknown) ?? null };
    },
  };
}
