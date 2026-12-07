// Base dos roteiros E2E (passo 1.13, D-35): cada teste abre o app com o relógio fixo e, no fim, confere
// que nenhuma requisição saiu do próprio app (regra 2: nada de rede no caminho da venda) e que o
// console e a página não registraram erro.
import { expect, test as base, type Locator, type Page } from '@playwright/test';

/** Sábado de feira, 13:00 em São Paulo. Fixo para as datas e horas da tela não dependerem do dia. */
export const FAIR_DAY = '2026-12-12T13:00:00-03:00';

export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const origin = new URL(baseURL ?? '/').origin;
    const outside: string[] = [];
    const errors: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith(origin) && !url.startsWith('blob:') && !url.startsWith('data:')) {
        outside.push(url);
      }
    });
    page.on('console', (message) => {
      const where = message.location().url;
      // O Chromium pede /favicon.ico sozinho (o WebView do APK não pede); o app não tem favicon.
      if (message.type() === 'error' && !where.endsWith('/favicon.ico')) {
        errors.push(`${message.text()} (${where})`);
      }
    });
    page.on('pageerror', (error) => {
      errors.push(error.message);
    });
    await page.clock.install({ time: FAIR_DAY });

    await use(page);

    expect(outside, 'requisições para fora do app').toEqual([]);
    expect(errors, 'erros no console').toEqual([]);
  },
});

export { expect };

/** Conta toques para conferir as metas do CLAUDE.md (ex.: 4 toques para 1 item em dinheiro exato). */
export function tapCounter() {
  let count = 0;
  return {
    async tap(target: Locator): Promise<void> {
      await target.click();
      count += 1;
    },
    /** Quantos toques desde o último `take`, e zera. */
    take(): number {
      const total = count;
      count = 0;
      return total;
    },
  };
}

/** Botão por nome exato (os nomes acessíveis são os textos da tela). */
export function button(scope: Page | Locator, name: string | RegExp): Locator {
  return scope.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name });
}

/** Card da grade de Vender pelo começo do nome acessível ("Polvo, Silk Tricolor, …"). */
export function tile(page: Page, productShortName: string): Locator {
  return page.getByRole('main').getByRole('button', { name: new RegExp(`^${productShortName},`) });
}
