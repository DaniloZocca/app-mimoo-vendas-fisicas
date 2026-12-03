// Importador da planilha (passo 0.10). Uso: npm run importar:planilha [-- --propor-mapa]
//   Lê a única .xlsx de data/privado/, os mapas data/mapa-materiais.json e data/mapa-produtos.json
//   e grava data/privado/seed.json e data/privado/pendencias.md (privados, fora do git).
//   --propor-mapa: (re)gera a proposta de data/mapa-materiais.json mantendo o que já foi revisado.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { buildSeed, proposeMaterialMap, renderPending } from './build.ts';
import { materialMapSchema, productMapSchema, type MaterialMap } from './maps.ts';
import { seedSchema } from './seed.ts';
import { readSheets } from './sheets.ts';
import { readWorkbook } from './xlsx.ts';

export interface RunOptions {
  readonly root: string;
  readonly proposeMap: boolean;
  readonly log: (line: string) => void;
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export function findSpreadsheet(privateDir: string): string {
  const files = existsSync(privateDir)
    ? readdirSync(privateDir).filter((name) => /\.xlsx$/i.test(name) && !name.startsWith('~$'))
    : [];
  if (files.length !== 1 || files[0] === undefined) {
    throw new Error(
      `Coloque exatamente uma planilha .xlsx em ${privateDir} (achei ${String(files.length)}).`,
    );
  }
  return join(privateDir, files[0]);
}

export function run(options: RunOptions): void {
  const dataDir = join(options.root, 'data');
  const privateDir = join(dataDir, 'privado');
  const spreadsheet = findSpreadsheet(privateDir);
  const data = readSheets(readWorkbook(readFileSync(spreadsheet)));

  const materialPath = join(dataDir, 'mapa-materiais.json');
  const productPath = join(dataDir, 'mapa-produtos.json');
  const existing: MaterialMap | null = existsSync(materialPath)
    ? materialMapSchema.parse(readJson(materialPath))
    : null;
  if (options.proposeMap || existing === null) {
    writeJson(materialPath, proposeMaterialMap(data, existing));
    options.log(`Proposta do mapa de materiais gravada em ${materialPath}`);
  }
  const materialMap = materialMapSchema.parse(readJson(materialPath));
  if (!existsSync(productPath)) throw new Error(`Falta ${productPath}.`);
  const productMap = productMapSchema.parse(readJson(productPath));

  const { seed, pending } = buildSeed(data, materialMap, productMap, basename(spreadsheet));
  writeJson(join(privateDir, 'seed.json'), seedSchema.parse(seed));
  writeFileSync(join(privateDir, 'pendencias.md'), renderPending(pending, data.ignoredSheets));

  const withCost = seed.variants.filter((v) => v.cost !== null).length;
  options.log(`Abas ignoradas: ${data.ignoredSheets.join(', ')}`);
  options.log(
    `Seed: ${String(seed.products.length)} produtos, ${String(seed.variants.length)} variantes ` +
      `(${String(withCost)} com custo), ${String(seed.filaments.length)} filamentos, ` +
      `${String(seed.stock.length)} saldos de estoque.`,
  );
  options.log(
    `Pendências: ${String(pending.reduce((n, p) => n + p.items.length, 0))} itens em data/privado/pendencias.md`,
  );
}

if (import.meta.main) {
  try {
    run({
      root: resolve(import.meta.dirname, '..', '..'),
      proposeMap: process.argv.includes('--propor-mapa'),
      log: (line) => {
        process.stdout.write(`${line}\n`);
      },
    });
  } catch (error) {
    process.stderr.write(`Erro: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
