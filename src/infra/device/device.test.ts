// Adaptadores do 1.12 (D-34) com os plugins do Capacitor substituídos por dublês.
import { ImpactStyle } from '@capacitor/haptics';
import { describe, expect, it } from 'vitest';
import { createCapacitorHaptics } from './capacitorHaptics';
import { createKeepAwake } from './keepAwake';
import { createDataWiper, createManageSpaceRequests, MANAGE_SPACE_URL } from './dataGuard';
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

describe('createDataWiper (2.5)', () => {
  it('no Android chama o plugin; no navegador não existe', async () => {
    let calls = 0;
    const plugin = {
      clearAppData: () => {
        calls += 1;
        return Promise.resolve();
      },
    };
    const native = createDataWiper(plugin, true);
    expect(native.available).toBe(true);
    await native.wipe();
    expect(calls).toBe(1);
    const web = createDataWiper(plugin, false);
    expect(web.available).toBe(false);
    await expect(web.wipe()).rejects.toThrow('só funciona no celular');
    expect(calls).toBe(1);
  });
});

describe('createManageSpaceRequests (2.5)', () => {
  function fakePlugin(launchUrl: string | null) {
    const listeners: ((event: { url: string }) => void)[] = [];
    let removed = 0;
    return {
      listeners,
      removed: () => removed,
      plugin: {
        getLaunchUrl: () => Promise.resolve(launchUrl === null ? undefined : { url: launchUrl }),
        addListener: (_event: 'appUrlOpen', listener: (event: { url: string }) => void) => {
          listeners.push(listener);
          return Promise.resolve({
            remove: () => {
              removed += 1;
              return Promise.resolve();
            },
          });
        },
      },
    };
  }

  it('app aberto pelo "Gerenciar espaço": avisa uma vez só, mesmo ouvindo de novo', async () => {
    const fake = fakePlugin(MANAGE_SPACE_URL);
    const requests = createManageSpaceRequests(fake.plugin, true);
    let n = 0;
    const stop = requests.listen(() => (n += 1));
    await expect.poll(() => n).toBe(1);
    stop();
    requests.listen(() => (n += 1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(n).toBe(1);
  });

  it('com o app aberto, o botão chega pelo appUrlOpen; outro endereço é ignorado', async () => {
    const fake = fakePlugin(null);
    let n = 0;
    const stop = createManageSpaceRequests(fake.plugin, true).listen(() => (n += 1));
    await expect.poll(() => fake.listeners.length).toBe(1);
    fake.listeners[0]?.({ url: 'mimoopdv://outra-coisa' });
    fake.listeners[0]?.({ url: MANAGE_SPACE_URL });
    expect(n).toBe(1);
    stop();
    await expect.poll(() => fake.removed()).toBe(1);
  });

  it('parar antes do registro terminar remove a escuta', async () => {
    const fake = fakePlugin(null);
    createManageSpaceRequests(fake.plugin, true).listen(() => undefined)();
    await expect.poll(() => fake.removed()).toBe(1);
  });

  it('no navegador do dev não faz nada', () => {
    const fake = fakePlugin(MANAGE_SPACE_URL);
    createManageSpaceRequests(fake.plugin, false).listen(() => undefined)();
    expect(fake.listeners).toEqual([]);
  });
});
