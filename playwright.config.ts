// Playwright do Mimoo PDV (passo 1.13, D-35): roteiros de ponta a ponta no build de produção feito no
// modo `e2e` (só acrescenta o catálogo de exemplo, ver src/app/e2eSeed.ts), servido pelo `vite preview`.
// Só Chromium: é o motor do WebView do Android. Celular em pé de 360×800, toque, pt-BR e fuso de São
// Paulo; o relógio de cada roteiro é fixado com `page.clock`.
import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const isCi = process.env.CI !== undefined;
// Opcional: Chromium já instalado na máquina (ex.: o da nuvem). Sem isto, use o do
// `npx playwright install chromium`.
const chromiumPath = process.env.PW_CHROMIUM_PATH;

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: false,
  forbidOnly: isCi,
  retries: 0,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 5_000 },
  reporter: isCi ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Pixel 7'],
    viewport: { width: 360, height: 800 },
    deviceScaleFactor: 1,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    baseURL: `http://localhost:${String(PORT)}/`,
    acceptDownloads: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: chromiumPath === undefined ? {} : { executablePath: chromiumPath },
  },
  projects: [{ name: 'chromium-celular' }],
  webServer: {
    command: `npm run build:e2e && npx vite preview --outDir dist-e2e --port ${String(PORT)} --strictPort`,
    url: `http://localhost:${String(PORT)}/`,
    reuseExistingServer: !isCi,
    timeout: 120_000,
  },
});
