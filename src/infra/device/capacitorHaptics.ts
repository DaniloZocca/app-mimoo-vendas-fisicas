// Vibração do 1.12 (D-34) pelo `@capacitor/haptics` oficial: impacto leve, como no CONTEXTO §8. No
// navegador do dev o próprio plugin cai no `navigator.vibrate` (20 ms); sem ele, a chamada falha e
// quem chama ignora.
import { Haptics as HapticsPlugin, ImpactStyle } from '@capacitor/haptics';
import type { Haptics } from '@/application/ports/DeviceFeedback';

export interface ImpactPlugin {
  impact(options: { style: ImpactStyle }): Promise<void>;
}

export function createCapacitorHaptics(plugin: ImpactPlugin = HapticsPlugin): Haptics {
  return {
    tap: () => plugin.impact({ style: ImpactStyle.Light }),
  };
}
