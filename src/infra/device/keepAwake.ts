// Tela ligada do 1.12 (D-34): plugin próprio `KeepAwake` (android/.../KeepAwakePlugin.java) que liga
// ou limpa a `FLAG_KEEP_SCREEN_ON` da janela na thread de interface e a reaplica quando o app volta
// do segundo plano. Sem dependência. No navegador do dev não faz nada.
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { ScreenAwake } from '@/application/ports/DeviceFeedback';

export interface KeepAwakePlugin {
  setKeepOn(options: { on: boolean }): Promise<void>;
}

const KeepAwake = registerPlugin<KeepAwakePlugin>('KeepAwake');

export function createKeepAwake(
  plugin: KeepAwakePlugin = KeepAwake,
  native: boolean = Capacitor.isNativePlatform(),
): ScreenAwake {
  if (!native) return { setKeepOn: () => Promise.resolve() };
  return { setKeepOn: (on) => plugin.setKeepOn({ on }) };
}
