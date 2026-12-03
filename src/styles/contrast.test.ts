import { describe, expect, it } from 'vitest';
import {
  contrastChecks,
  contrastRatio,
  parseTokens,
  relativeLuminance,
  THEME_NAMES,
} from './contrast.ts';
import tokensCss from './tokens.css?raw';

describe('contrastRatio (WCAG 2.x)', () => {
  it('preto sobre branco é 21:1 e branco sobre branco é 1:1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });

  it('é simétrico e usa a luminância relativa', () => {
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#7c3aed', '#ffffff')).toBeCloseTo(
      contrastRatio('#ffffff', '#7c3aed'),
      10,
    );
    // Valor de referência: #767676 sobre branco ≈ 4,54:1 (o cinza mais claro que passa AA).
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });
});

describe('tokens.css', () => {
  const tokens = parseTokens(tokensCss);

  it('define os três temas com as mesmas variáveis semânticas', () => {
    for (const theme of THEME_NAMES) {
      expect(Object.keys(tokens.themes[theme] ?? {}).sort()).toEqual([
        'borda',
        'foco',
        'fundo',
        'sombra',
        'texto',
        'texto-suave',
      ]);
    }
  });

  const checks = contrastChecks(tokens);

  it.each(checks.map((c) => [c.theme, c.kind, c.label, c] as const))(
    '%s · %s · %s',
    (_theme, _kind, _label, check) => {
      expect(check.ratio).toBeGreaterThanOrEqual(check.min);
    },
  );
});
