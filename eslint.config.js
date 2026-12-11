// ESLint flat config do Mimoo PDV (passo 0.2).
// Fronteiras de camada do CONTEXTO §5 e regras 2 (rede) e 5 (Clock/IdGen) do CLAUDE.md.
// Cada regra "no-restricted-*" é declarada uma única vez por grupo de arquivos, porque no flat config
// a última configuração que casa com o arquivo substitui as opções da regra (não soma).
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

const TEST_FILES = ['**/*.test.{ts,tsx}', 'e2e/**/*.ts'];

/** Bloqueia `@/<camada>` e `../<camada>` (import relativo que sobe até a camada). */
function layer(name) {
  return {
    regex: `^(?:@/|(?:\\.\\./)+)${name}(?:/|$)`,
    message: `Violação de camada: esta pasta não pode importar src/${name} (CONTEXTO §5).`,
  };
}

const FRAMEWORKS = {
  regex: '^(?:react(?:-dom)?|@capacitor(?:-community)?/[^/]+)(?:/|$)',
  message: 'domain/ e application/ são TS puro: sem React nem Capacitor (CONTEXTO §5).',
};

/** O CapacitorHttp é rede: só em src/infra/sync/ (regra 2, D-39). */
const CAPACITOR_HTTP = {
  name: '@capacitor/core',
  importNames: ['CapacitorHttp'],
  message:
    'Rede só em src/infra/sync/: CapacitorHttp não pode ser importado aqui (CLAUDE.md, regra 2).',
};

/** Camada → camadas e libs que ela NÃO pode importar (CONTEXTO §5). */
const LAYER_RULES = {
  domain: [
    layer('application'),
    layer('infra'),
    layer('features'),
    layer('ui'),
    layer('app'),
    FRAMEWORKS,
  ],
  application: [layer('infra'), layer('features'), layer('ui'), layer('app'), FRAMEWORKS],
  infra: [layer('features'), layer('ui'), layer('app')],
  features: [layer('infra'), layer('app')],
  ui: [layer('infra'), layer('features'), layer('app')],
};

const FETCH_MESSAGE =
  'Nada de rede no caminho da venda: fetch só em src/infra/sync/ (CLAUDE.md, regra 2).';
const FETCH_PROPERTIES = ['window', 'globalThis', 'self'].map((object) => ({
  object,
  property: 'fetch',
  message: FETCH_MESSAGE,
}));

const CLOCK_MESSAGE = 'Use Clock/IdGen injetados (CLAUDE.md, regra 5).';
const CLOCK_PROPERTIES = [
  { object: 'Date', property: 'now', message: CLOCK_MESSAGE },
  { object: 'Math', property: 'random', message: CLOCK_MESSAGE },
];
const CLOCK_SYNTAX = [
  { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: CLOCK_MESSAGE },
  { selector: "CallExpression[callee.name='Date']", message: CLOCK_MESSAGE },
];

export default defineConfig(
  globalIgnores([
    'dist/',
    'dist-e2e/',
    'test-results/',
    'playwright-report/',
    'coverage/',
    'android/',
    'node_modules/',
    'docs/referencia-site/',
  ]),

  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
  },
  {
    // Arquivos .js (este config) ficam fora dos tsconfig: sem regras que dependem de tipos.
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },

  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest']],
  },

  // Fronteiras de camada (CONTEXTO §5). src/app/ (composition root) pode importar tudo, menos o
  // CapacitorHttp, que só src/infra/sync/ usa.
  ...Object.entries(LAYER_RULES).map(([name, patterns]) => ({
    files: [`src/${name}/**/*.{ts,tsx}`],
    rules: { 'no-restricted-imports': ['error', { patterns, paths: [CAPACITOR_HTTP] }] },
  })),
  {
    files: ['src/app/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { paths: [CAPACITOR_HTTP] }] },
  },
  {
    files: ['src/infra/sync/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: LAYER_RULES.infra }] },
  },

  // Rede só em src/infra/sync/ (regra 2).
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': ['error', { name: 'fetch', message: FETCH_MESSAGE }],
      'no-restricted-properties': ['error', ...FETCH_PROPERTIES],
    },
  },
  {
    files: ['src/infra/sync/**/*.{ts,tsx}'],
    rules: { 'no-restricted-globals': 'off', 'no-restricted-properties': 'off' },
  },

  // Domínio e testes sem relógio nem aleatoriedade (regra 5).
  {
    files: ['src/domain/**/*.{ts,tsx}', ...TEST_FILES],
    rules: {
      'no-restricted-properties': ['error', ...FETCH_PROPERTIES, ...CLOCK_PROPERTIES],
      'no-restricted-syntax': ['error', ...CLOCK_SYNTAX],
    },
  },
);
