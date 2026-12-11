// Transporte do sync (passo 2.3): endereço fixo, cabeçalhos, tempo limite e erro de rede sem vazar
// detalhes. O CapacitorHttp é trocado por um falso.
import { describe, expect, it } from 'vitest';
import type { HttpOptions, HttpResponse } from '@capacitor/core';
import { SyncNetworkError } from '@/application/ports/SyncTransport';
import {
  createCapacitorHttpTransport,
  SYNC_API_URL,
  SYNC_TIMEOUT_MS,
} from './capacitorHttpTransport';

function fakeHttp(response: Partial<HttpResponse> | Error = {}) {
  const calls: HttpOptions[] = [];
  return {
    calls,
    request(options: HttpOptions): Promise<HttpResponse> {
      calls.push(options);
      if (response instanceof Error) return Promise.reject(response);
      return Promise.resolve({
        data: null,
        status: 200,
        headers: {},
        url: options.url,
        ...response,
      });
    },
  };
}

describe('createCapacitorHttpTransport', () => {
  it('monta o POST no endereço fixo, com JSON, tempo limite e sem redirecionar', async () => {
    const http = fakeHttp({ status: 201, data: { ok: 1 } });
    const transport = createCapacitorHttpTransport(http);
    const res = await transport.request({
      method: 'POST',
      path: '/sync/push',
      headers: { Authorization: 'Bearer abc' },
      body: { ops: [] },
    });
    expect(res).toEqual({ status: 201, data: { ok: 1 } });
    expect(http.calls).toEqual([
      {
        url: `${SYNC_API_URL}/sync/push`,
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: 'Bearer abc',
        },
        connectTimeout: SYNC_TIMEOUT_MS,
        readTimeout: SYNC_TIMEOUT_MS,
        disableRedirects: true,
        responseType: 'json',
        data: { ops: [] },
      },
    ]);
    expect(SYNC_API_URL).toBe('https://api.mimoolab.com.br/api/pos');
  });

  it('GET leva a consulta em params e devolve qualquer status (quem decide é o caso de uso)', async () => {
    const http = fakeHttp({ status: 422, data: undefined });
    const res = await createCapacitorHttpTransport(http).request({
      method: 'GET',
      path: '/sync/pull',
      query: { limit: '500' },
      headers: {},
    });
    expect(res).toEqual({ status: 422, data: null });
    expect(http.calls[0]).toMatchObject({ params: { limit: '500' }, method: 'GET' });
    expect(http.calls[0]?.headers).toEqual({ Accept: 'application/json' });
  });

  it('caminho com domínio, volta de pasta ou base sem https é recusado', async () => {
    const transport = createCapacitorHttpTransport(fakeHttp());
    for (const path of ['https://golpe.example/x', '//golpe.example', '/sync/../x', 'sync/push']) {
      await expect(transport.request({ method: 'GET', path, headers: {} })).rejects.toThrow(
        RangeError,
      );
    }
    expect(() => createCapacitorHttpTransport(fakeHttp(), 'http://api.mimoolab.com.br')).toThrow(
      /https/,
    );
  });

  it('falha de rede vira SyncNetworkError sem a mensagem original', async () => {
    const http = fakeHttp(new Error('timeout em https://api... Bearer segredo'));
    const error = await createCapacitorHttpTransport(http)
      .request({ method: 'GET', path: '/sync/pull', headers: {} })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SyncNetworkError);
    expect(String(error)).not.toContain('segredo');
  });
});
