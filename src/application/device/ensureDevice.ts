// Caso de uso da primeira abertura (passo 1.2): garante que este aparelho tem um id (ULID) em
// `settings.device_id` e a linha correspondente em `devices`. Na primeira vez cria os dois na mesma
// transação, com letra A e papel dono; nas seguintes só lê.
import type { Db } from '../ports/Db';
import type { Device, DeviceRepo } from '../ports/DeviceRepo';
import type { IdGen } from '../ports/IdGen';
import type { SettingsRepo } from '../ports/SettingsRepo';

export interface EnsureDeviceDeps {
  readonly db: Db;
  readonly idGen: IdGen;
  readonly settings: SettingsRepo;
  readonly devices: DeviceRepo;
}

/** Primeiro aparelho: o celular do dono. Nome e letra mudam em Ajustes (1.12) e na Fase 3. */
export const FIRST_DEVICE = { name: 'Celular do dono', letter: 'A', role: 'owner' } as const;

export class DeviceMissingError extends Error {
  constructor(id: string) {
    super(
      `O aparelho ${id} está em settings.device_id mas não na tabela devices. ` +
        'O banco ficou inconsistente: restaure um backup.',
    );
    this.name = 'DeviceMissingError';
  }
}

export async function ensureDevice(deps: EnsureDeviceDeps): Promise<Device> {
  return deps.db.transaction(async (tx) => {
    const existing = await deps.settings.get(tx, 'device_id');
    if (existing !== null) {
      const device = await deps.devices.findById(tx, existing);
      if (device === null) {
        throw new DeviceMissingError(existing);
      }
      return device;
    }
    const id = deps.idGen.newId();
    await deps.settings.set(tx, 'device_id', id);
    await deps.devices.insert(tx, { id, ...FIRST_DEVICE });
    return { id, ...FIRST_DEVICE, lastSaleSeq: 0 };
  });
}
