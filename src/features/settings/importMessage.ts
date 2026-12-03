// Texto que a tela de Ajustes mostra depois de importar o catálogo (passo 1.3). Função pura para
// testar as frases sem montar a tela.
import type { ImportSeedResult } from '@/application/catalog/importSeed';

export interface ImportMessage {
  readonly tone: 'ok' | 'erro';
  readonly title: string;
  readonly lines: readonly string[];
}

/** Quantas mensagens de erro do arquivo mostrar (o resto vira "e mais N"). */
export const MAX_ISSUES = 5;

function plural(n: number, one: string, many: string): string {
  return `${String(n)} ${n === 1 ? one : many}`;
}

export function notJsonMessage(): ImportMessage {
  return {
    tone: 'erro',
    title: 'Esse arquivo não é um catálogo',
    lines: ['Escolha o seed.json gerado por "npm run importar:planilha".'],
  };
}

export function importMessage(result: ImportSeedResult): ImportMessage {
  if (!result.ok) {
    if (result.error === 'catalog_not_empty') {
      return {
        tone: 'erro',
        title: 'Este aparelho já tem catálogo',
        lines: [
          `${result.products === 1 ? 'Já existe' : 'Já existem'} ${plural(result.products, 'produto', 'produtos')}. Importar de novo duplicaria o estoque.`,
          'Nada foi alterado.',
        ],
      };
    }
    const extra = result.issues.length - MAX_ISSUES;
    return {
      tone: 'erro',
      title: 'O catálogo tem problemas',
      lines: [
        ...result.issues.slice(0, MAX_ISSUES),
        ...(extra > 0 ? [`e mais ${String(extra)}`] : []),
        'Nada foi alterado. Corrija a planilha ou os mapas e gere o seed de novo.',
      ],
    };
  }
  const s = result.summary;
  const lines = [
    `${plural(s.products, 'produto', 'produtos')} e ${plural(s.variants, 'variação', 'variações')}.`,
    `${plural(s.stockUnits, 'unidade', 'unidades')} no Ateliê.`,
  ];
  if (s.variantsWithoutPrice.length > 0) {
    lines.push(
      `${plural(s.variantsWithoutPrice.length, 'variação está', 'variações estão')} sem preço de venda.`,
    );
  }
  if (s.skippedComponents.length > 0) {
    lines.push(`Sem custo, ficaram de fora: ${s.skippedComponents.join(', ')}.`);
  }
  return { tone: 'ok', title: 'Catálogo importado', lines };
}
