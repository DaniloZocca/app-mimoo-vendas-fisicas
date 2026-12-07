// Preferências do aparelho do passo 1.12 (D-34): manter a tela ligada em Vender e vibrar ao tocar.
// Ficam em `settings` (configuração do aparelho, não evento) como `on`/`off`; ausente ou valor
// estranho vale **ligado** (o padrão do app). Também o liga/desliga da tela e a vibração, sem
// depender de React nem do Capacitor (as portas vêm de fora).
import type { Db } from '../ports/Db';
import type { Haptics, ScreenAwake } from '../ports/DeviceFeedback';
import type { SettingsRepo } from '../ports/SettingsRepo';

export const TOGGLE_ON = 'on';
export const TOGGLE_OFF = 'off';

export type DevicePreferenceKey = 'keep_screen_on' | 'vibration';

export interface DevicePreferences {
  /** Tela não apaga enquanto Vender (com a folha Cobrar) está aberta. */
  readonly keepScreenOn: boolean;
  /** Vibração curta ao somar item e ao concluir a venda. */
  readonly vibration: boolean;
}

export interface PreferencesDeps {
  readonly db: Db;
  readonly settings: SettingsRepo;
}

/** Só `off` desliga: nunca escolhido, apagado ou corrompido continua ligado. */
export function readToggle(value: string | null): boolean {
  return value !== TOGGLE_OFF;
}

export function toggleValue(on: boolean): string {
  return on ? TOGGLE_ON : TOGGLE_OFF;
}

export async function loadDevicePreferences({
  db,
  settings,
}: PreferencesDeps): Promise<DevicePreferences> {
  return {
    keepScreenOn: readToggle(await settings.get(db, 'keep_screen_on')),
    vibration: readToggle(await settings.get(db, 'vibration')),
  };
}

export function saveDevicePreference(
  { db, settings }: PreferencesDeps,
  key: DevicePreferenceKey,
  on: boolean,
): Promise<void> {
  return settings.set(db, key, toggleValue(on));
}

/** Tela ligada só quando o ajuste está ligado **e** Vender está na tela (CONTEXTO §9). */
export function wantsScreenOn(keepScreenOn: boolean, onSellScreen: boolean): boolean {
  return keepScreenOn && onSellScreen;
}

export interface ScreenAwakeSync {
  /** Estado desejado agora: só chama o aparelho quando muda. */
  update(want: boolean): void;
  /** App voltou do segundo plano: reaplica se a tela deve ficar ligada. */
  resume(): void;
}

/**
 * Mantém a flag do aparelho igual ao desejado sem chamar o plugin a cada redesenho. Se a chamada
 * falhar, esquece o que foi aplicado para a próxima mudança (ou a volta do segundo plano) tentar de
 * novo; a venda nunca depende disso.
 */
export function createScreenAwakeSync(port: ScreenAwake): ScreenAwakeSync {
  let wanted = false;
  let applied: boolean | null = null;

  function send(on: boolean): void {
    applied = on;
    port.setKeepOn(on).catch(() => {
      if (applied === on) applied = null;
    });
  }

  return {
    update(want) {
      wanted = want;
      if (applied !== want) send(want);
    },
    resume() {
      if (wanted) send(true);
    },
  };
}

/** Vibração curta se o ajuste estiver ligado; erro do aparelho é ignorado (só retorno ao toque). */
export function tapFeedback(haptics: Haptics, enabled: boolean): void {
  if (!enabled) return;
  haptics.tap().catch(() => undefined);
}
