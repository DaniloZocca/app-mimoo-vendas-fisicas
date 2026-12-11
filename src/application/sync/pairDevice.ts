// Conectar o aparelho ao site (passo 2.3, D-38/D-39): o dono cola o texto do QR (ou só o código)
// gerado no site; o app manda a própria linha de `devices` e guarda o token que volta, só em
// `settings.sync_token` (fora do backup, do CSV e de log). O endereço é sempre o do build: o campo
// `api` do texto colado é ignorado (pedido do dono).
import type { Db } from '../ports/Db';
import type { SettingsRepo } from '../ports/SettingsRepo';
import type { SyncStore } from '../ports/SyncStore';
import { SyncNetworkError, type SyncTransport } from '../ports/SyncTransport';
import { errorCode, pairResponseSchema, parsePairingText } from './protocol';

export interface PairDeps {
  readonly db: Db;
  readonly settings: SettingsRepo;
  readonly store: SyncStore;
  readonly transport: SyncTransport;
  readonly deviceId: string;
}

export type PairError =
  /** O texto não é um QR do Mimoo nem um código. */
  | 'invalid_text'
  /** Código errado, vencido (15 min) ou já usado. */
  | 'code_invalid'
  /** Outro aparelho ativo já usa a mesma letra. */
  | 'letter_in_use'
  /** Mais de 5 tentativas por minuto. */
  | 'rate_limited'
  | 'network'
  /** Resposta fora do contrato ou de outro aparelho. */
  | 'server';

export type PairResult = { readonly ok: true } | { readonly ok: false; readonly error: PairError };

export async function pairDevice(deps: PairDeps, text: string): Promise<PairResult> {
  const code = parsePairingText(text);
  if (code === null) return { ok: false, error: 'invalid_text' };
  const device = await deps.store.deviceRecord(deps.db, deps.deviceId);
  if (device === null) return { ok: false, error: 'server' };
  let res;
  try {
    res = await deps.transport.request({
      method: 'POST',
      path: '/devices/pair',
      headers: {},
      body: { code, device: { ...device } },
    });
  } catch (error) {
    if (error instanceof SyncNetworkError) return { ok: false, error: 'network' };
    throw error;
  }
  if (res.status === 409) return { ok: false, error: 'letter_in_use' };
  if (res.status === 429) return { ok: false, error: 'rate_limited' };
  if (res.status === 422) {
    return {
      ok: false,
      error: errorCode(res.data) === 'pairing_code_invalid' ? 'code_invalid' : 'server',
    };
  }
  if (res.status !== 201 && res.status !== 200) return { ok: false, error: 'server' };
  const parsed = pairResponseSchema.safeParse(res.data);
  if (!parsed.success || parsed.data.device_id !== deps.deviceId) {
    return { ok: false, error: 'server' };
  }
  const { token } = parsed.data;
  await deps.db.transaction(async (tx) => {
    await deps.settings.set(tx, 'sync_token', token);
    await deps.settings.set(tx, 'sync_auth_error', '');
  });
  return { ok: true };
}
