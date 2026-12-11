import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

// Lint de trechos "virtuais" como se estivessem em cada pasta de src/: garante que o ESLint bloqueia
// as violações de camada do CONTEXTO §5 e as regras 2 e 5 do CLAUDE.md. Os arquivos não existem em disco,
// então o project service não os acha: desligamos só as regras que dependem de tipos (as testadas aqui não
// dependem).
const eslint = new ESLint({
  cwd: import.meta.dirname,
  overrideConfig: tseslint.configs.disableTypeChecked,
});

async function ruleIds(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  if (!result) throw new Error('ESLint não devolveu resultado');
  const fatal = result.messages.find((m) => m.fatal);
  if (fatal) throw new Error(`Erro de parse em ${filePath}: ${fatal.message}`);
  return result.messages.map((m) => m.ruleId ?? 'sem-regra');
}

const importOf = (spec: string) => `import * as m from '${spec}';\nexport const x = m;\n`;

describe('fronteiras de camada (CONTEXTO §5)', () => {
  const blocked: [file: string, spec: string][] = [
    ['src/domain/money/x.ts', '@/application/ports/db'],
    ['src/domain/money/x.ts', '@/infra/sqlite/db'],
    ['src/domain/money/x.ts', '@/features/sell/page'],
    ['src/domain/money/x.ts', '@/ui/button'],
    ['src/domain/money/x.ts', '@/app/main'],
    ['src/domain/money/x.ts', '../../infra/sqlite/db'],
    ['src/domain/money/x.ts', 'react'],
    ['src/domain/money/x.ts', '@capacitor/core'],
    ['src/application/sales/x.ts', '@/infra/sqlite/db'],
    ['src/application/sales/x.ts', '../../features/sell/page'],
    ['src/application/sales/x.ts', '@/ui/button'],
    ['src/application/sales/x.ts', 'react-dom'],
    ['src/application/sales/x.ts', '@capacitor-community/sqlite'],
    ['src/infra/sqlite/x.ts', '@/features/sell/page'],
    ['src/infra/sqlite/x.ts', '../../ui/button'],
    ['src/infra/sqlite/x.ts', '@/app/main'],
    ['src/features/sell/x.tsx', '@/infra/sqlite/db'],
    ['src/features/sell/x.tsx', '../../infra/sqlite/db'],
    ['src/features/sell/x.tsx', '@/app/main'],
    ['src/ui/button/x.tsx', '@/infra/sqlite/db'],
    ['src/ui/button/x.tsx', '@/features/sell/page'],
  ];

  it.each(blocked)('%s não pode importar %s', async (file, spec) => {
    expect(await ruleIds(file, importOf(spec))).toContain('no-restricted-imports');
  });

  const allowed: [file: string, spec: string][] = [
    ['src/domain/money/x.ts', '@/domain/stock/ledger'],
    ['src/domain/money/x.ts', '../stock/ledger'],
    ['src/application/sales/x.ts', '@/domain/money/money'],
    ['src/application/sales/x.ts', '../ports/db'],
    ['src/infra/sqlite/x.ts', '@/application/ports/db'],
    ['src/infra/sqlite/x.ts', '@capacitor-community/sqlite'],
    ['src/features/sell/x.tsx', '@/application/sales/register-sale'],
    ['src/features/sell/x.tsx', '@/ui/button'],
    ['src/features/sell/x.tsx', 'react'],
    ['src/ui/button/x.tsx', '@/domain/money/money'],
    ['src/app/x.tsx', '@/infra/sqlite/db'],
    ['src/app/x.tsx', '@/features/sell/page'],
  ];

  it.each(allowed)('%s pode importar %s', async (file, spec) => {
    expect(await ruleIds(file, importOf(spec))).not.toContain('no-restricted-imports');
  });
});

describe('rede só em src/infra/sync (regra 2)', () => {
  const code = "export const r = fetch('https://exemplo.invalid');\n";

  it.each([
    'src/domain/x.ts',
    'src/application/x.ts',
    'src/infra/sqlite/x.ts',
    'src/features/x.tsx',
  ])('fetch é proibido em %s', async (file) => {
    expect(await ruleIds(file, code)).toContain('no-restricted-globals');
  });

  it('fetch é permitido em src/infra/sync', async () => {
    expect(await ruleIds('src/infra/sync/x.ts', code)).not.toContain('no-restricted-globals');
  });

  const http =
    "import { CapacitorHttp } from '@capacitor/core';\nexport const h = CapacitorHttp;\n";

  it.each([
    'src/infra/sqlite/x.ts',
    'src/infra/device/x.ts',
    'src/features/x.tsx',
    'src/ui/x.tsx',
    'src/app/x.ts',
  ])('CapacitorHttp é proibido em %s', async (file) => {
    expect(await ruleIds(file, http)).toContain('no-restricted-imports');
  });

  it('CapacitorHttp é permitido em src/infra/sync, que segue sem importar telas', async () => {
    expect(await ruleIds('src/infra/sync/x.ts', http)).not.toContain('no-restricted-imports');
    expect(await ruleIds('src/infra/sync/x.ts', importOf('@/features/sell/page'))).toContain(
      'no-restricted-imports',
    );
  });

  it('o resto do @capacitor/core continua permitido na infra e no app', async () => {
    const core = "import { Capacitor } from '@capacitor/core';\nexport const c = Capacitor;\n";
    expect(await ruleIds('src/infra/device/x.ts', core)).not.toContain('no-restricted-imports');
    expect(await ruleIds('src/app/x.ts', core)).not.toContain('no-restricted-imports');
  });
});

describe('Clock e IdGen injetados (regra 5)', () => {
  const cases: [name: string, code: string, rule: string][] = [
    ['Date.now()', 'export const t = Date.now();\n', 'no-restricted-properties'],
    ['Math.random()', 'export const r = Math.random();\n', 'no-restricted-properties'],
    ['new Date()', 'export const d = new Date();\n', 'no-restricted-syntax'],
    ['Date()', 'export const d = Date();\n', 'no-restricted-syntax'],
  ];

  it.each(cases)('%s é proibido em src/domain', async (_name, code, rule) => {
    expect(await ruleIds('src/domain/x.ts', code)).toContain(rule);
  });

  it.each(cases)('%s é proibido em testes', async (_name, code, rule) => {
    expect(await ruleIds('src/infra/sqlite/x.test.ts', code)).toContain(rule);
  });

  it.each(cases)('%s é proibido nos roteiros E2E (e2e/)', async (_name, code, rule) => {
    expect(await ruleIds('e2e/x.spec.ts', code)).toContain(rule);
  });

  it('new Date(iso) com argumento continua permitido no domínio', async () => {
    const ids = await ruleIds('src/domain/x.ts', "export const d = new Date('2026-12-02');\n");
    expect(ids).not.toContain('no-restricted-syntax');
  });

  it('Date.now() é permitido fora do domínio (adaptador de Clock)', async () => {
    const ids = await ruleIds('src/infra/clock/x.ts', 'export const t = Date.now();\n');
    expect(ids).not.toContain('no-restricted-properties');
  });
});
