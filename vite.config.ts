import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export default defineConfig({
  // Versão do app no cabeçalho X-App-Version do sync (2.3).
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Caminhos relativos: o build roda dentro do WebView do Capacitor (file/https local).
  base: './',
  // React Compiler (D-27): memoiza componentes e hooks sozinho; um toque redesenha só o que mudou.
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // Expõe na rede local para abrir no celular durante o desenvolvimento.
    host: true,
    port: 5173,
    strictPort: true,
  },
  test: {
    include: [
      'src/**/*.test.ts',
      'src/**/*.test.tsx',
      'scripts/**/*.test.ts',
      'eslint.config.test.ts',
    ],
    environment: 'node',
    coverage: {
      // Fase 0: 100% dos ramos de src/domain/ testados (COORDENACAO, D-17).
      provider: 'v8',
      include: ['src/domain/**/*.ts'],
      exclude: ['src/domain/**/*.test.ts'],
      reporter: ['text'],
      thresholds: { branches: 100, functions: 100, lines: 100, statements: 100 },
    },
    // O teste de contraste lê tokens.css como texto (?raw); sem isto o Vitest entrega CSS vazio.
    css: { include: [/tokens\.css/] },
  },
});
