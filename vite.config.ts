import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Caminhos relativos: o build roda dentro do WebView do Capacitor (file/https local).
  base: './',
  plugins: [react(), tailwindcss()],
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
    // O teste de contraste lê tokens.css como texto (?raw); sem isto o Vitest entrega CSS vazio.
    css: { include: [/tokens\.css/] },
  },
});
