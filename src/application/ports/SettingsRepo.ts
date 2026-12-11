// Porta da tabela `settings` (CONTEXTO §6): configuração chave/valor do aparelho. Não é tabela de
// evento: gravar de novo a mesma chave substitui o valor. Os métodos recebem o `Db` (ou o `tx`)
// para participar da transação de quem chama.
import type { Db } from './Db';

export type SettingKey =
  | 'device_id'
  | 'pix_key'
  | 'pix_merchant_name'
  | 'pix_merchant_city'
  | 'owner_pin_hash'
  | 'theme'
  /** Manter a tela ligada em Vender (`on`/`off`, ausente = ligado; 1.12, D-34). */
  | 'keep_screen_on'
  /** Vibrar ao somar item e concluir a venda (`on`/`off`, ausente = ligado; 1.12, D-34). */
  | 'vibration'
  /** Modo Banca ligado (`on`) ou desligado (1.10, D-32). */
  | 'banca_mode'
  /** Contas bancárias do pagamento (JSON, domain/bankAccount, D-28). */
  | 'bank_accounts'
  /** Última conta usada em cada forma de pagamento (JSON). */
  | 'last_bank_accounts'
  /** Token do aparelho no site (2.3, D-39). Nunca vai para o backup, o CSV nem log. */
  | 'sync_token'
  /** Último sync que terminou sem erro (ISO). */
  | 'sync_last_ok_at'
  /** Código do 401/403 do site (aparelho bloqueado ou token inválido): para o sync automático. */
  | 'sync_auth_error'
  /**
   * Fim do primeiro pull aplicado (ISO; 2.5, D-41). Conectado sem ele = celular recém-pareado: a
   * venda espera o pull trazer as vendas e a sequência dos outros aparelhos (pedido do dono).
   */
  | 'sync_pulled_at';

export interface SettingsRepo {
  get(db: Db, key: SettingKey): Promise<string | null>;
  set(db: Db, key: SettingKey, value: string): Promise<void>;
}
