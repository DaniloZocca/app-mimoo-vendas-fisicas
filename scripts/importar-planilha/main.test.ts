// CLI do importador num diretório temporário (planilha sintética, nada do dono).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FIXTURE_SHEETS, makeXlsx } from './fixture.ts';
import { findSpreadsheet, run } from './main.ts';
import { seedSchema } from './seed.ts';

const dirs: string[] = [];
const silenced: string[] = [];
const quiet = (line: string): void => {
  silenced.push(line);
};
function project(): string {
  const root = mkdtempSync(join(tmpdir(), 'mimoo-import-'));
  dirs.push(root);
  mkdirSync(join(root, 'data', 'privado'), { recursive: true });
  return root;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const PRODUCT_MAP = {
  aprovado: false,
  novos: [],
  linhas: [
    {
      aba: 'precificacao',
      nome: 'Cobrinha Articulada (Mr. Snek)',
      produto: 'BR001',
      tamanho: null,
      nota: '',
    },
  ],
};

describe('run()', () => {
  it('gera mapa proposto, seed e pendências', () => {
    const root = project();
    writeFileSync(join(root, 'data', 'privado', 'planilha.xlsx'), makeXlsx(FIXTURE_SHEETS));
    writeFileSync(join(root, 'data', 'mapa-produtos.json'), JSON.stringify(PRODUCT_MAP));
    const log: string[] = [];
    run({ root, proposeMap: false, log: (line) => log.push(line) });

    expect(existsSync(join(root, 'data', 'mapa-materiais.json'))).toBe(true);
    const seed = seedSchema.parse(
      JSON.parse(readFileSync(join(root, 'data', 'privado', 'seed.json'), 'utf8')),
    );
    expect(seed.variants.find((v) => v.product_code === 'BR001')?.cost?.total_micro).toBe(
      3_981_210,
    );
    const pending = readFileSync(join(root, 'data', 'privado', 'pendencias.md'), 'utf8');
    expect(pending).toContain('# Pendências da importação da planilha');
    expect(log.join('\n')).toContain(
      'Abas ignoradas: 🏡 Dashboard, 📈 Vendas, 💰 Financeiro, Orçamento',
    );

    // Segunda rodada reaproveita o mapa existente; --propor-mapa regrava.
    const before = readFileSync(join(root, 'data', 'mapa-materiais.json'), 'utf8');
    run({ root, proposeMap: false, log: quiet });
    run({ root, proposeMap: true, log: (line) => log.push(line) });
    expect(readFileSync(join(root, 'data', 'mapa-materiais.json'), 'utf8')).toBe(before);
    expect(log.filter((line) => line.startsWith('Proposta'))).toHaveLength(2);
  });

  it('exige o mapa de produtos', () => {
    const root = project();
    writeFileSync(join(root, 'data', 'privado', 'planilha.xlsx'), makeXlsx(FIXTURE_SHEETS));
    expect(() => {
      run({ root, proposeMap: false, log: quiet });
    }).toThrow(/mapa-produtos/);
  });
});

describe('findSpreadsheet()', () => {
  it('exige exatamente uma .xlsx (ignora o arquivo de trava "~$" do Excel)', () => {
    const root = project();
    const dir = join(root, 'data', 'privado');
    expect(() => findSpreadsheet(dir)).toThrow(/achei 0/);
    expect(() => findSpreadsheet(join(root, 'nao-existe'))).toThrow(/achei 0/);
    writeFileSync(join(dir, 'a.xlsx'), '');
    writeFileSync(join(dir, '~$a.xlsx'), '');
    expect(findSpreadsheet(dir)).toBe(join(dir, 'a.xlsx'));
    writeFileSync(join(dir, 'b.XLSX'), '');
    expect(() => findSpreadsheet(dir)).toThrow(/achei 2/);
  });
});
