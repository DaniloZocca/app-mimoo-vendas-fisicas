// Porta da tabela `devices` (CONTEXTO §6): cada aparelho tem uma letra (A, B…) usada no short_code
// das vendas (`V-A-0042`) e um papel (dono ou ajudante).
import type { Db } from './Db';

export type DeviceRole = 'owner' | 'helper';

export interface Device {
  readonly id: string;
  readonly name: string;
  readonly letter: string;
  readonly role: DeviceRole;
  readonly lastSaleSeq: number;
}

export interface DeviceRepo {
  findById(db: Db, id: string): Promise<Device | null>;
  /** Cadastra o aparelho; `id` também vai em `device_id` (é ele quem cria o próprio registro). */
  insert(db: Db, device: Omit<Device, 'lastSaleSeq'>): Promise<void>;
  /**
   * Próximo número de venda (na transação da venda), grava em `last_sale_seq` e devolve o valor e o
   * `updated_at`. Parte do maior `last_sale_seq` entre os aparelhos com a mesma letra (celular novo
   * que substitui o antigo, 2.5) e pula o número que `taken` disser que já tem venda. Aparelho
   * inexistente é erro.
   */
  nextSaleSeq(
    db: Db,
    id: string,
    taken: (seq: number) => Promise<boolean>,
  ): Promise<{ readonly lastSaleSeq: number; readonly updatedAt: string }>;
}
