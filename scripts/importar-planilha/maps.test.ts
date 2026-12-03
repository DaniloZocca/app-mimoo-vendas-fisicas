// Os mapas versionados (propostas para o dono aprovar) precisam ser válidos e coerentes.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { materialMapSchema, productMapSchema } from './maps.ts';

const DATA = join(import.meta.dirname, '..', '..', 'data');
const read = (name: string): unknown => JSON.parse(readFileSync(join(DATA, name), 'utf8'));

describe('data/mapa-materiais.json', () => {
  const map = materialMapSchema.parse(read('mapa-materiais.json'));

  it('todo filamento proposto existe na lista de filamentos', () => {
    const keys = new Set(map.filamentos.map((f) => f.chave));
    for (const entry of map.materiais) {
      if (entry.filamento !== null) expect(keys).toContain(entry.filamento);
    }
  });

  it('textos únicos', () => {
    const texts = map.materiais.map((m) => m.texto);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('não guarda dinheiro (preços ficam só na planilha privada)', () => {
    expect(JSON.stringify(map)).not.toMatch(/preco|price|R\$/i);
  });
});

describe('data/mapa-produtos.json', () => {
  const map = productMapSchema.parse(read('mapa-produtos.json'));

  it('códigos novos únicos e linhas sem repetição', () => {
    const codes = map.novos.map((n) => n.codigo);
    expect(new Set(codes).size).toBe(codes.length);
    const lines = map.linhas.map((l) => `${l.aba}:${l.nome}`);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('todo produto novo é usado por alguma linha', () => {
    const used = new Set(map.linhas.map((l) => l.produto));
    for (const novo of map.novos) expect(used).toContain(novo.codigo);
  });
});
