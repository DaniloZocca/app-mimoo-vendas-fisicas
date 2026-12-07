// Adaptadores do 1.12 (D-34) com os plugins do Capacitor substituídos por dublês.
import { ImpactStyle } from '@capacitor/haptics';
import { describe, expect, it } from 'vitest';
import { createCapacitorHaptics } from './capacitorHaptics';
import { createKeepAwake } from './keepAwake';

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
