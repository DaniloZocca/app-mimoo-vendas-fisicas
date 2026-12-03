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
  | 'keep_screen_on';

export interface SettingsRepo {
  get(db: Db, key: SettingKey): Promise<string | null>;
  set(db: Db, key: SettingKey, value: string): Promise<void>;
}
