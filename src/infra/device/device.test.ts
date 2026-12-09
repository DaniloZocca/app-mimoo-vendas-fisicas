// Adaptadores do 1.12 (D-34) com os plugins do Capacitor substituídos por dublês.
import { ImpactStyle } from '@capacitor/haptics';
import { describe, expect, it } from 'vitest';
import { createCapacitorHaptics } from './capacitorHaptics';
import { createKeepAwake } from './keepAwake';
import { createSystemBack } from './systemBack';

describe('createCapacitorHaptics', () => {
  it('cada toque é um impacto leve', async () => {
    const styles: ImpactStyle[] = [];
    const haptics = createCapacitorHaptics({
      impact: ({ style }) => {
        styles.push(style);
        return Promise.resolve();
      },
    });
    await haptics.tap();
    await haptics.tap();
    expect(styles).toEqual([ImpactStyle.Light, ImpactStyle.Light]);
  });
});

describe('createKeepAwake', () => {
  function fakePlugin() {
    const calls: boolean[] = [];
    return {
      calls,
      plugin: {
        setKeepOn: ({ on }: { on: boolean }) => {
          calls.push(on);
          return Promise.resolve();
        },
      },
    };
  }

  it('no Android repassa liga e desliga ao plugin', async () => {
    const fake = fakePlugin();
    const screen = createKeepAwake(fake.plugin, true);
    await screen.setKeepOn(true);
    await screen.setKeepOn(false);
    expect(fake.calls).toEqual([true, false]);
  });

  it('no navegador não chama o plugin', async () => {
    const fake = fakePlugin();
    await createKeepAwake(fake.plugin, false).setKeepOn(true);
    expect(fake.calls).toEqual([]);
  });
});

describe('createSystemBack', () => {
  function fakeApp() {
    const state = { listener: null as (() => void) | null, removed: 0, minimized: 0 };
    return {
      state,
      plugin: {
        addListener: (_event: 'backButton', listener: () => void) => {
          state.listener = listener;
          return Promise.resolve({
            remove: () => {
              state.removed++;
              return Promise.resolve();
            },
          });
        },
        minimizeApp: () => {
          state.minimized++;
          return Promise.resolve();
        },
      },
    };
  }

  it('no Android o Voltar chega a quem ouve e parar remove o ouvinte', async () => {
    const fake = fakeApp();
    const back = createSystemBack(fake.plugin, true);
    let presses = 0;
    const stop = back.listen(() => presses++);
    await Promise.resolve();
    fake.state.listener?.();
    expect(presses).toBe(1);
    stop();
    expect(fake.state.removed).toBe(1);
  });

  it('parar antes de o plugin responder também remove o ouvinte', async () => {
    const fake = fakeApp();
    const stop = createSystemBack(fake.plugin, true).listen(() => undefined);
    stop();
    await Promise.resolve();
    await Promise.resolve();
    expect(fake.state.removed).toBe(1);
  });

  it('sair minimiza; no navegador nada acontece', () => {
    const fake = fakeApp();
    createSystemBack(fake.plugin, true).leaveApp();
    createSystemBack(fake.plugin, false).leaveApp();
    createSystemBack(fake.plugin, false).listen(() => undefined);
    expect(fake.state.minimized).toBe(1);
    expect(fake.state.listener).toBeNull();
  });
});
