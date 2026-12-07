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
  | 'last_bank_accounts';

export interface SettingsRepo {
  get(db: Db, key: SettingKey): Promise<string | null>;
  set(db: Db, key: SettingKey, value: string): Promise<void>;
}
