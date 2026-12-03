import { describe, expect, it } from 'vitest';
import { normalize, shortName, slug, splitList, tidy, tokens } from './text.ts';

describe('normalização', () => {
  it('tira acento, emoji, pontuação e espaços extras', () => {
    expect(normalize('⚙️Configurações')).toBe('configuracoes');
    expect(normalize('PLA Silk  - Azul Safira')).toBe('pla silk azul safira');
    expect(normalize('C. Componentes (R$)')).toBe('c componentes r');
    expect(tokens('  ')).toEqual([]);
    expect(tokens('PLA Basic - Bege')).toEqual(['pla', 'basic', 'bege']);
    expect(slug('Saquinho Holográfico (8x13)')).toBe('saquinho-holografico-8x13');
    expect(tidy('  a \n b  ')).toBe('a b');
  });

  it('splitList separa por ";" e quebra de linha', () => {
    expect(splitList('Fidget;\nArticulado;\nSensorial; ')).toEqual([
      'Fidget',
      'Articulado',
      'Sensorial',
    ]);
    expect(splitList('')).toEqual([]);
  });
});

describe('shortName()', () => {
  it.each([
    ['Mola', 'Mola'],
    ['Estrela Fidget Sensorial', 'Estrela Fidget'],
    ['Porta Palhetas (AMP Fender)', 'Porta Palhetas'],
    ['Potênciometros de Guitarra', 'Potênciometros'],
    ['Suporte para Livros - Harry Potter', 'Suporte para Livros'],
    ['Castelo (Pequeno) de Hogwarts Mágico', 'Castelo (Pequeno)'],
    ['Supercalifragilisticexpialidoso', 'Supercalifragilisticex'],
  ])('%s → %s', (name, expected) => {
    const result = shortName(name);
    expect(result).toBe(expected);
    expect(result.length).toBeLessThanOrEqual(22);
  });
});
