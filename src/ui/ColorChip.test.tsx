// ColorChip: sem cor cadastrada não desenha o círculo (um círculo vazio parece "branco").
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ColorChip, stripesBackground } from './ColorChip';

describe('ColorChip', () => {
  it('sem swatch: só o nome', () => {
    const html = renderToStaticMarkup(<ColorChip colors={[]} label="Preto" />);
    expect(html).not.toContain('rounded-full');
    expect(html).toContain('Preto');
  });

  it('com swatch: círculo com as faixas', () => {
    const html = renderToStaticMarkup(<ColorChip colors={['#1f1f1f']} label="Preto" />);
    expect(html).toContain('rounded-full');
    expect(html).toContain('#1f1f1f');
  });

  it('faixas duras, no máximo 3', () => {
    expect(stripesBackground([])).toBe('transparent');
    expect(stripesBackground(['#a', '#b', '#c', '#d'])).toBe(
      'linear-gradient(90deg, #a 0% 33.333333333333336%, #b 33.333333333333336% 66.66666666666667%, #c 66.66666666666667% 100%)',
    );
  });
});
