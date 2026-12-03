import { describe, expect, it } from 'vitest';
import { filamentKey, parseFilamentName, proposeFilament, type FilamentRef } from './filaments.ts';

describe('parseFilamentName()', () => {
  it.each([
    ['PLA Silk  - Azul Safira', 'PLA Silk', 'Azul Safira'],
    ['PLA Matte Rainbow Lolipop', 'PLA Matte', 'Rainbow Lolipop'],
    ['PLA Galaxy (Glitter) - Peacock Blue ', 'PLA Galaxy', 'Peacock Blue'],
    ['PLA High Speed - Roxo', 'PLA High Speed', 'Roxo'],
    ['PETG Preto', 'PETG', 'Preto'],
    ['PLA Vermelho', 'PLA', 'Vermelho'],
    ['PLA Basic', 'PLA Basic', 'PLA Basic'],
    ['ABS Cinza', 'Outro', 'ABS Cinza'],
  ])('%s → %s / %s', (name, material, color) => {
    expect(parseFilamentName(name)).toEqual({ material, color });
  });

  it('chave junta nome e marca sem acento', () => {
    expect(filamentKey('PLA Matte - Bege', 'ELEGOO')).toBe('pla-matte-bege-elegoo');
    expect(filamentKey('PLA Matte Bege', 'Elegoo')).toBe('pla-matte-bege-elegoo');
  });
});

const ref = (name: string, brand: string): FilamentRef => ({
  key: filamentKey(name, brand),
  name,
  brand,
});

const FILAMENTS = [
  ref('PLA Matte - Bege', 'ELEGOO'),
  ref('PLA Basic - Vermelho', 'Multifila'),
  ref('PLA Vermelho', 'Multifila'),
  ref('PLA Matte - Verde Oliva', 'Multifila'),
  ref('PLA Silk - Duocolor Red Blue', 'Fulljoy'),
  ref('PLA Silk - Duocolor Blue Green', 'Fulljoy'),
  ref('PLA Silk - Tricolor', 'VOOLT'),
  ref('PLA Silk Tricolor Dourado', 'Multifila'),
];

describe('proposeFilament()', () => {
  it('texto vazio: sem filamento (ex.: Flor)', () => {
    expect(proposeFilament('  ', FILAMENTS)).toEqual({
      filament: null,
      confidence: 'sem_filamento',
      candidates: [],
    });
  });

  it('mesmas palavras + marca: exata', () => {
    expect(proposeFilament('PLA Matte Bege - Elegoo ', FILAMENTS)).toEqual({
      filament: 'pla-matte-bege-elegoo',
      confidence: 'exata',
      candidates: ['pla-matte-bege-elegoo'],
    });
    expect(proposeFilament('PLA Silk Tricolor - Voolt', FILAMENTS).filament).toBe(
      'pla-silk-tricolor-voolt',
    );
  });

  it('exata mesmo com outros candidatos mais longos', () => {
    const result = proposeFilament('PLA Vermelho - Multifila', FILAMENTS);
    expect(result.filament).toBe('pla-vermelho-multifila');
    expect(result.confidence).toBe('exata');
    expect(result.candidates).toHaveLength(2);
  });

  it('um candidato que contém o texto: provável', () => {
    expect(proposeFilament('PLA Verde - Multifila', FILAMENTS)).toEqual({
      filament: 'pla-matte-verde-oliva-multifila',
      confidence: 'provavel',
      candidates: ['pla-matte-verde-oliva-multifila'],
    });
  });

  it('vários candidatos: ambígua, propõe o primeiro', () => {
    const result = proposeFilament('PLA Silk Duocolor', FILAMENTS);
    expect(result.confidence).toBe('ambigua');
    expect(result.filament).toBe('pla-silk-duocolor-red-blue-fulljoy');
  });

  it('marca errada: procura sem a marca e não chama de exata', () => {
    const result = proposeFilament('PLA Matte Bege - Multifila', FILAMENTS);
    expect(result).toEqual({
      filament: 'pla-matte-bege-elegoo',
      confidence: 'provavel',
      candidates: ['pla-matte-bege-elegoo'],
    });
    expect(proposeFilament('PLA Vermelho - Fulljoy', FILAMENTS).confidence).toBe('ambigua');
  });

  it('nada parecido: sem correspondência', () => {
    expect(proposeFilament('PETG Azul', FILAMENTS)).toEqual({
      filament: null,
      confidence: 'sem_correspondencia',
      candidates: [],
    });
  });
});
