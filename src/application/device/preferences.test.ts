// Preferências do 1.12 (D-34): leitura tolerante, gravação on/off, tela ligada só em Vender e
// vibração só quando ligada. Portas substituídas por dublês.
import { describe, expect, it } from 'vitest';
import type { Db } from '../ports/Db';
import type { Haptics, ScreenAwake } from '../ports/DeviceFeedback';
import type { SettingKey, SettingsRepo } from '../ports/SettingsRepo';
import {
  createScreenAwakeSync,
  loadDevicePreferences,
  readToggle,
  saveDevicePreference,
  tapFeedback,
  toggleValue,
  wantsScreenOn,
} from './preferences';

const db = {} as Db;

function memorySettings(initial: Partial<Record<SettingKey, string>> = {}): SettingsRepo & {
  values: Partial<Record<SettingKey, string>>;
} {
  const values = { ...initial };
  return {
    values,
    get: (_db, key) => Promise.resolve(values[key] ?? null),
    set: (_db, key, value) => {
      values[key] = value;
      return Promise.resolve();
    },
  };
}

/** Plugin falso: guarda as chamadas; `fail` faz a próxima chamada falhar. */
function fakeScreen() {
  const calls: boolean[] = [];
  let failNext = false;
  const port: ScreenAwake = {
    setKeepOn: (on) => {
      calls.push(on);
      if (failNext) {
        failNext = false;
        return Promise.reject(new Error('sem activity'));
      }
      return Promise.resolve();
    },
  };
  return {
    port,
    calls,
    failNext: () => {
      failNext = true;
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('readToggle e toggleValue', () => {
  it('ausente, ligado e valor estranho valem ligado; só "off" desliga', () => {
    expect(readToggle(null)).toBe(true);
    expect(readToggle('on')).toBe(true);
    expect(readToggle('talvez')).toBe(true);
    expect(readToggle('')).toBe(true);
    expect(readToggle('off')).toBe(false);
  });

  it('grava "on" e "off" e lê de volta igual', () => {
    expect(toggleValue(true)).toBe('on');
    expect(toggleValue(false)).toBe('off');
    expect(readToggle(toggleValue(false))).toBe(false);
    expect(readToggle(toggleValue(true))).toBe(true);
  });
});

describe('loadDevicePreferences e saveDevicePreference', () => {
  it('aparelho novo: tela ligada e vibração ligadas', async () => {
    const settings = memorySettings();
    expect(await loadDevicePreferences({ db, settings })).toEqual({
      keepScreenOn: true,
      vibration: true,
    });
  });

  it('desligar cada um grava "off" na própria chave e sobrevive a reler', async () => {
    const settings = memorySettings();
    await saveDevicePreference({ db, settings }, 'vibration', false);
    expect(settings.values.vibration).toBe('off');
    expect(await loadDevicePreferences({ db, settings })).toEqual({
      keepScreenOn: true,
      vibration: false,
    });
    await saveDevicePreference({ db, settings }, 'keep_screen_on', false);
    await saveDevicePreference({ db, settings }, 'vibration', true);
    expect(settings.values).toEqual({ keep_screen_on: 'off', vibration: 'on' });
    expect(await loadDevicePreferences({ db, settings })).toEqual({
      keepScreenOn: false,
      vibration: true,
    });
  });
});

describe('wantsScreenOn', () => {
  it('só com o ajuste ligado e Vender na tela', () => {
    expect(wantsScreenOn(true, true)).toBe(true);
    expect(wantsScreenOn(true, false)).toBe(false);
    expect(wantsScreenOn(false, true)).toBe(false);
    expect(wantsScreenOn(false, false)).toBe(false);
  });
});

describe('createScreenAwakeSync', () => {
  it('liga ao entrar em Vender, não repete a cada redesenho e limpa ao sair', () => {
    const screen = fakeScreen();
    const sync = createScreenAwakeSync(screen.port);
    sync.update(true);
    sync.update(true);
    sync.update(true);
    expect(screen.calls).toEqual([true]);
    sync.update(false);
    sync.update(false);
    expect(screen.calls).toEqual([true, false]);
  });

  it('abrir o app fora de Vender também limpa a flag (estado desconhecido no começo)', () => {
    const screen = fakeScreen();
    createScreenAwakeSync(screen.port).update(false);
    expect(screen.calls).toEqual([false]);
  });

  it('voltar do segundo plano com Vender aberta reaplica; fora de Vender não chama', () => {
    const screen = fakeScreen();
    const sync = createScreenAwakeSync(screen.port);
    sync.update(true);
    sync.resume();
    expect(screen.calls).toEqual([true, true]);
    sync.update(false);
    sync.resume();
    expect(screen.calls).toEqual([true, true, false]);
  });

  it('falha do aparelho: a próxima atualização tenta de novo', async () => {
    const screen = fakeScreen();
    const sync = createScreenAwakeSync(screen.port);
    screen.failNext();
    sync.update(true);
    await flush();
    sync.update(true);
    expect(screen.calls).toEqual([true, true]);
  });

  it('falha atrasada de uma chamada antiga não apaga o estado novo', async () => {
    const screen = fakeScreen();
    const sync = createScreenAwakeSync(screen.port);
    screen.failNext();
    sync.update(true);
    sync.update(false);
    await flush();
    sync.update(false);
    expect(screen.calls).toEqual([true, false]);
  });
});

describe('tapFeedback', () => {
  function fakeHaptics(fail = false) {
    let taps = 0;
    const haptics: Haptics = {
      tap: () => {
        taps += 1;
        return fail ? Promise.reject(new Error('sem vibração')) : Promise.resolve();
      },
    };
    return { haptics, taps: () => taps };
  }

  it('vibra só com o ajuste ligado', () => {
    const on = fakeHaptics();
    tapFeedback(on.haptics, true);
    tapFeedback(on.haptics, false);
    expect(on.taps()).toBe(1);
  });

  it('celular sem vibração: o erro é engolido', async () => {
    const broken = fakeHaptics(true);
    expect(() => {
      tapFeedback(broken.haptics, true);
    }).not.toThrow();
    await flush();
    expect(broken.taps()).toBe(1);
  });
});
