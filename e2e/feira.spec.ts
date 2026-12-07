// Roteiro de feira de ponta a ponta (passo 1.13): abrir feira → 3 vendas → conferir Pix → estorno →
// fechar. Roda no build de produção (modo e2e) com o catálogo de data/seed-exemplo.json e o banco em
// memória: cada teste começa do zero. Os valores esperados saem do seed de exemplo:
// Chaveiro Vaquinha R$ 15 (12 un.), Polvo G R$ 45 (2) e P R$ 25 (6), Cobrinha Rosa R$ 20 (5) e
// Branco (1), Palheta R$ 5 (20), Estrela sem preço (3), Marcador esgotado; 49 peças no Ateliê.
import { readFile } from 'node:fs/promises';
import { button, expect, test, tapCounter, tile } from './fixtures';

interface Backup {
  readonly app: string;
  readonly deviceLetter: string;
  readonly tables: Readonly<Record<string, readonly Readonly<Record<string, unknown>>[]>>;
}

test('feira completa: abrir, 3 vendas, Pix conferido, estorno e fechamento', async ({ page }) => {
  const taps = tapCounter();
  const toast = page.getByRole('status');
  const tabs = page.getByRole('navigation', { name: 'Telas' });

  await test.step('abre em Vender, no Ateliê, com o catálogo de exemplo', async () => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Vender', level: 1 })).toBeVisible();
    await expect(button(page, /^Vendendo do Ateliê/)).toBeVisible();
    await expect(tile(page, 'Chaveiro Vaquinha')).toHaveAccessibleName(/restam 12$/);
    await expect(tile(page, 'Estrela')).toBeDisabled();
  });

  await test.step('abre a feira com fundo de troco e leva todo o estoque', async () => {
    await button(page, /^Vendendo do Ateliê/).click();
    await button(page, 'Abrir feira').click();
    await page.getByLabel('Nome da feira').fill('Feira E2E');
    await expect(page.getByLabel('Primeiro dia')).toHaveValue('2026-12-12');
    await expect(page.getByLabel('Último dia')).toHaveValue('2026-12-12');
    await page.getByLabel('Custo da banca').fill('30,00');
    await page.getByLabel('Fundo de troco (opcional)').fill('50,00');
    await button(page, 'Escolher o estoque ›').click();
    await button(page, 'Levar tudo do Ateliê').click();
    await expect(page.getByText('49 peças para levar')).toBeVisible();
    await button(page, 'Abrir feira · 49 peças').click();

    await expect(page.getByRole('heading', { name: 'Feira E2E', level: 1 })).toBeVisible();
    await expect(toast).toHaveText('Feira E2E aberta · 49 peças levadas');
    await expect(page.getByText('Inclui o fundo de troco de R$ 50,00.')).toBeVisible();
  });

  await test.step('venda 1: 1 item em dinheiro exato em 4 toques', async () => {
    await tabs.getByRole('button', { name: 'Vender' }).click();
    await expect(button(page, /^Feira aberta: Feira E2E/)).toBeVisible();

    taps.take();
    await taps.tap(tile(page, 'Chaveiro Vaquinha'));
    await taps.tap(button(page, 'Cobrar R$ 15,00'));
    await taps.tap(
      page.getByRole('dialog', { name: 'Cobrar' }).getByRole('button', { name: 'Dinheiro' }),
    );
    await taps.tap(button(page, 'Concluir'));

    await expect(toast).toContainText('V-A-0001 · R$ 15,00');
    expect(taps.take()).toBe(4);
    await expect(tile(page, 'Chaveiro Vaquinha')).toHaveAccessibleName(/restam 11$/);
  });

  await test.step('venda 2: variação + 2º item, dinheiro com troco', async () => {
    await tile(page, 'Polvo').click();
    await page
      .getByRole('dialog', { name: 'Polvo' })
      .getByRole('button', { name: /^G · / })
      .click();
    await tile(page, 'Palheta').click();
    await button(page, 'Cobrar R$ 50,00').click();
    const charge = page.getByRole('dialog', { name: 'Cobrar' });
    await charge.getByRole('button', { name: 'Dinheiro' }).click();
    await charge.getByRole('button', { name: 'R$ 100' }).click();
    await expect(charge.getByText('Troco')).toBeVisible();
    await button(charge, 'Concluir').click();

    await expect(toast).toContainText('V-A-0002 · R$ 50,00 · troco R$ 50,00');
    await expect(tile(page, 'Polvo')).toHaveAccessibleName(/restam 7$/);
    await expect(tile(page, 'Palheta')).toHaveAccessibleName(/restam 19$/);
  });

  await test.step('venda 3: Pix nasce a conferir', async () => {
    await tile(page, 'Cobrinha').click();
    await page
      .getByRole('dialog', { name: 'Cobrinha' })
      .getByRole('button', { name: /^Rosa/ })
      .click();
    await button(page, 'Cobrar R$ 20,00').click();
    const charge = page.getByRole('dialog', { name: 'Cobrar' });
    await charge.getByRole('button', { name: 'Pix' }).click();
    await expect(charge.getByText('a conferir')).toBeVisible();
    await button(charge, 'Concluir').click();

    await expect(toast).toContainText('V-A-0003 · R$ 20,00');
    await expect(button(page, /^3 vendas hoje/)).toBeVisible();
  });

  await test.step('painel da feira: confere o Pix com 1 toque', async () => {
    await button(page, /^Feira aberta: Feira E2E/).click();
    await expect(page.getByRole('main')).toMatchAriaSnapshot(
      '- text: Hoje R$ 85,00 3 vendas Feira toda R$ 85,00 3 vendas',
    );
    await expect(page.getByRole('heading', { name: 'Pix a conferir (1)' })).toBeVisible();

    await button(page, 'Conferir Pix V-A-0003 de R$ 20,00').click();
    await expect(page.getByText('Nenhum Pix a conferir.')).toBeVisible();
    await expect(page.getByRole('main')).toMatchAriaSnapshot(`
      - term: Dinheiro
      - definition: R$ 65,00
      - term: Pix
      - definition: R$ 20,00
      - term: Dinheiro esperado em caixa
      - definition: R$ 115,00
    `);
  });

  await test.step('estorna a venda com troco pelo histórico', async () => {
    await button(page, 'Vendas ›').click();
    await expect(page.getByRole('heading', { name: 'Vendas', level: 1 })).toBeVisible();
    await button(page, /^V-A-0002 · 13:00/).click();
    const detail = page.getByRole('dialog', { name: /^V-A-0002/ });
    await expect(detail.getByRole('button', { name: 'Estornar R$ 50,00' })).toBeDisabled();
    await button(detail, 'Cliente desistiu').click();
    await button(detail, 'Estornar R$ 50,00').click();

    await expect(toast).toHaveText('V-A-0002 estornada');
    await expect(button(page, /^V-A-0002 · 13:00 .* estornada$/)).toBeVisible();
    await expect(page.getByRole('main')).toMatchAriaSnapshot(
      '- text: 2 vendas R$ 35,00 total 1 estornada',
    );

    await button(page, 'Voltar').click();
    await expect(page.getByRole('heading', { name: 'Vender', level: 1 })).toBeVisible();
    await expect(tile(page, 'Polvo')).toHaveAccessibleName(/restam 8$/);
    await expect(tile(page, 'Palheta')).toHaveAccessibleName(/restam 20$/);
  });

  await test.step('fecha a feira: contagem confere, resumo e backup automático', async () => {
    await tabs.getByRole('button', { name: 'Feira' }).click();
    await button(page, 'Fechar feira').click();
    await expect(page.getByRole('heading', { name: 'Contar a sobra', level: 1 })).toBeVisible();
    await button(page, 'Tudo confere ›').click();

    const main = page.getByRole('main');
    await expect(page.getByRole('heading', { name: 'Fechar feira', level: 1 })).toBeVisible();
    await expect(main).toMatchAriaSnapshot(`
      - text: /^Faturamento R\\$ 35,00 2 vendas .* Dinheiro esperado R\\$ 65,00 Divergências 0$/
      - heading "Resultado" [level=2]
      - term: Faturamento
      - definition: R$ 35,00
      - term: Banca
      - definition: − R$ 30,00
      - paragraph: As taxas da maquininha ainda não entram nesta conta.
      - heading "Caixa" [level=2]
      - term: Dinheiro das vendas
      - definition: R$ 15,00
      - term: Fundo de troco
      - definition: R$ 50,00
      - term: Dinheiro esperado
      - definition: R$ 65,00
      - term: Pix
      - definition: R$ 20,00
    `);
    await expect(
      main.getByRole('listitem').filter({ hasText: 'Chaveiro Vaquinha (exemplo) · Branco' }),
    ).toHaveText(/levou 12 · vendeu 1 · sobra 11$/);
    await expect(
      main
        .getByRole('listitem')
        .filter({ hasText: 'Polvo Articulado (exemplo) · Silk Tricolor · G' }),
    ).toHaveText(/levou 2 · vendeu 1 · estornou 1 · sobra 2$/);
    await expect(
      main.getByRole('listitem').filter({ hasText: 'Cobrinha Articulada (exemplo) · Rosa' }),
    ).toHaveText(/levou 5 · vendeu 1 · sobra 4$/);
    await expect(page.getByText('47 peças voltam ao Ateliê')).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await button(page, 'Fechar feira').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('mimoo-backup-A-2026-12-12-1300.json');
    await expect(toast).toContainText('Backup salvo');

    const backup = JSON.parse(await readFile(await download.path(), 'utf8')) as Backup;
    expect(backup.app).toBe('Mimoo PDV');
    expect(backup.deviceLetter).toBe('A');
    expect(backup.tables.sales).toHaveLength(3);
    expect(backup.tables.sale_voids).toHaveLength(1);
    expect(backup.tables.events).toEqual([
      expect.objectContaining({ name: 'Feira E2E', status: 'closed' }),
    ]);
  });

  await test.step('depois de fechar, Vender volta ao Ateliê com a sobra', async () => {
    await expect(page.getByText('12/12 · fechada')).toBeVisible();
    await button(page, 'Voltar').click();
    await tabs.getByRole('button', { name: 'Vender' }).click();
    await expect(button(page, /^Vendendo do Ateliê/)).toBeVisible();
    await expect(tile(page, 'Chaveiro Vaquinha')).toHaveAccessibleName(/restam 11$/);
    await expect(tile(page, 'Cobrinha')).toHaveAccessibleName(/restam 5$/);
    await expect(tile(page, 'Polvo')).toHaveAccessibleName(/restam 8$/);
    await expect(tile(page, 'Palheta')).toHaveAccessibleName(/restam 20$/);
  });
});
