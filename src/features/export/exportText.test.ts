import { describe, expect, it } from 'vitest';
import {
  autoBackupToast,
  backupMessage,
  csvMessage,
  fileErrorMessage,
  lastBackupText,
} from './exportText';

const DOCS = { where: 'documents', shared: true } as const;
const APP = { where: 'app_folder', shared: true } as const;

describe('csvMessage', () => {
  it('sem vendas', () => {
    expect(csvMessage({ ok: false, error: 'no_sales' })).toMatchObject({
      tone: 'alerta',
      title: 'Nenhuma venda para exportar',
    });
  });

  it('quantas vendas, onde ficou e os arquivos', () => {
    expect(
      csvMessage({ ok: true, saleCount: 1, fileNames: ['a.csv', 'b.csv'], outcome: DOCS }),
    ).toEqual({
      tone: 'ok',
      title: '1 venda exportada',
      lines: ['Salvo em Documentos › MimooPDV.', 'a.csv', 'b.csv'],
    });
    const app = csvMessage({ ok: true, saleCount: 3, fileNames: [], outcome: APP });
    expect(app.tone).toBe('alerta');
    expect(app.title).toBe('3 vendas exportadas');
    expect(app.lines[0]).toMatch(/pasta do app/);
    expect(
      csvMessage({
        ok: true,
        saleCount: 2,
        fileNames: [],
        outcome: { where: 'download', shared: false },
      }).lines,
    ).toEqual(['Baixado pelo navegador.']);
  });
});

describe('backupMessage e fileErrorMessage', () => {
  it('backup feito', () => {
    expect(backupMessage('b.json', DOCS)).toEqual({
      tone: 'ok',
      title: 'Backup feito',
      lines: ['Salvo em Documentos › MimooPDV.', 'b.json'],
    });
    expect(backupMessage('b.json', APP).tone).toBe('alerta');
  });

  it('erro em frase humana', () => {
    expect(fileErrorMessage(new Error('disco cheio')).lines).toEqual([
      'disco cheio',
      'Tente de novo.',
    ]);
    expect(fileErrorMessage('x').title).toBe('Não deu para salvar o arquivo');
  });
});

describe('lastBackupText', () => {
  it('nunca, hoje e outro dia', () => {
    expect(lastBackupText({ last: null })).toBe('Nenhum backup feito neste aparelho.');
    expect(lastBackupText({ last: { date: '2026-12-07', time: '14:32', today: true } })).toBe(
      'Último backup hoje às 14:32.',
    );
    expect(lastBackupText({ last: { date: '2026-12-05', time: '10:01', today: false } })).toBe(
      'Último backup em 05/12 às 10:01.',
    );
  });
});

describe('autoBackupToast', () => {
  it('salvo, na pasta do app ou falhou', () => {
    expect(autoBackupToast(true, DOCS)).toBe('Backup salvo');
    expect(autoBackupToast(true, APP)).toBe('Backup salvo na pasta do app');
    expect(autoBackupToast(false, null)).toMatch(/não foi salvo/);
  });
});
