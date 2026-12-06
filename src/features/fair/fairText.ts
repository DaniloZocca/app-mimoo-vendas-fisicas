// Textos e contas pequenas das telas da feira (passo 1.8): mensagens de erro em frase humana, campo
// de dinheiro, linhas de "Levar estoque" e da contagem. Lógica pura, testada.
import type { CloseFairResult } from '@/application/fair/closeFair';
import type { OpenFairResult, TakeLine, TakeStockResult } from '@/application/fair/openFair';
import { dayMonth } from '@/domain/fair';

type Failure<R> = Extract<R, { ok: false }>;

export function fairErrorMessage(
  result: Failure<OpenFairResult> | Failure<TakeStockResult> | Failure<CloseFairResult>,
): string {
  switch (result.error) {
    case 'name_required':
      return 'Dê um nome para a feira.';
    case 'name_too_long':
      return 'O nome da feira está comprido demais (até 60 letras).';
    case 'invalid_date':
      return 'Confira as datas da feira.';
    case 'ends_before_starts':
      return 'O último dia não pode ser antes do primeiro.';
    case 'invalid_amount':
      return 'Confira os valores em reais.';
    case 'fair_already_open':
      return `A feira ${result.name} ainda está aberta. Feche antes de abrir outra.`;
    case 'fair_not_open':
      return 'Esta feira já foi fechada.';
    case 'no_warehouse':
      return 'O catálogo ainda não foi importado. Importe em Ajustes.';
    case 'insufficient_stock':
      return 'O Ateliê não tem tudo isso. A lista foi atualizada: confira e tente de novo.';
    case 'invalid_qty':
    case 'invalid_count':
      return 'Tem uma quantidade inválida. Confira a lista.';
    case 'unknown_variant':
      return 'A lista mudou. Volte e conte de novo.';
  }
}

/** Quantidade do − e + entre 0 e o máximo (o saldo do Ateliê, ao levar). */
export function clampQty(qty: number, max: number): number {
  return Math.min(Math.max(qty, 0), Math.max(max, 0));
}

/** Linhas de "Levar estoque" com quantidade > 0. */
export function takeLines(qtys: ReadonlyMap<string, number>): TakeLine[] {
  return [...qtys].filter(([, qty]) => qty > 0).map(([variantId, qty]) => ({ variantId, qty }));
}

export function totalQty(qtys: ReadonlyMap<string, number>): number {
  let total = 0;
  for (const qty of qtys.values()) total += qty;
  return total;
}

/** Só as linhas contadas diferente da sobra esperada (o resto confere). */
export function changedCounts(
  expected: readonly { readonly variantId: string; readonly expectedLeft: number }[],
  counted: ReadonlyMap<string, number>,
): { variantId: string; qty: number }[] {
  return expected
    .map(({ variantId, expectedLeft }) => ({
      variantId,
      expected: Math.max(expectedLeft, 0),
      qty: counted.get(variantId),
    }))
    .filter((line): line is { variantId: string; expected: number; qty: number } => {
      return line.qty !== undefined && line.qty !== line.expected;
    })
    .map(({ variantId, qty }) => ({ variantId, qty }));
}

export function piecesText(qty: number): string {
  return qty === 1 ? '1 peça' : `${String(qty)} peças`;
}

/** "05/12" ou "05/12 a 07/12". */
export function fairDates(startsOn: string, endsOn: string): string {
  return startsOn === endsOn ? dayMonth(startsOn) : `${dayMonth(startsOn)} a ${dayMonth(endsOn)}`;
}

/** Chip do local no topo de Vender (pedido do dono). */
export function locationChipLabel(locationName: string, eventId: string | null): string {
  return eventId === null ? `${locationName} ▸` : `Feira: ${locationName} ▸`;
}

export function earlyCloseQuestion(endsOn: string): string {
  return `A feira vai até ${dayMonth(endsOn)}. Fechar mesmo assim?`;
}

/** "Feira AnimeCon aberta", sem repetir quando o nome já começa com "Feira". */
export function fairOpenedText(name: string): string {
  return /^feira(\s|$)/i.test(name.trim())
    ? `${name.trim()} aberta`
    : `Feira ${name.trim()} aberta`;
}
