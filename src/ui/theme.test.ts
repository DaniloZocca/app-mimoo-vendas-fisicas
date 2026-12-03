import { SystemBarsStyle } from '@capacitor/core';
import { describe, expect, it } from 'vitest';

import { systemBarsStyleFor } from './theme.ts';

describe('systemBarsStyleFor', () => {
  it('usa ícones escuros nos temas de fundo claro', () => {
    expect(systemBarsStyleFor('padrao')).toBe(SystemBarsStyle.Light);
    expect(systemBarsStyleFor('sol')).toBe(SystemBarsStyle.Light);
  });

  it('usa ícones claros no tema Noite', () => {
    expect(systemBarsStyleFor('noite')).toBe(SystemBarsStyle.Dark);
  });
});
