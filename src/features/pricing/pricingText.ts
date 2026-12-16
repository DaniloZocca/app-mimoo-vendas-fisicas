// Textos da tela Preços e custos (1.10): valores em reais a partir de micro, margem, rótulos dos
// campos e mensagens de erro em frase humana.
import type { PricingResult } from '@/application/pricing/pricing';
import { formatBRL, microToCents, type BasisPoints, type Micro } from '@/domain/money';
import {
  formatMarginPercent,
  type CostSettingsField,
  type VariantCostField,
} from '@/domain/pricing';

/** Custo em micro → "R$ 2,16" (half-up só aqui, na conversão para centavos). */
export function microBRL(value: Micro): string {
  return formatBRL(microToCents(value));
}

export type MarginTone = 'none' | 'below' | 'ok';

/** Margem negativa = preço abaixo do custo (vermelho na tela). */
export function marginTone(bp: BasisPoints | null): MarginTone {
  if (bp === null) return 'none';
  return bp < 0 ? 'below' : 'ok';
}

/** "margem 275%" / "abaixo do custo (−12,5%)" / "" sem margem. */
export function marginText(bp: BasisPoints | null): string {
  if (bp === null) return '';
  const percent = formatMarginPercent(bp);
  return bp < 0 ? `abaixo do custo (${percent})` : `margem ${percent}`;
}

export const VARIANT_FIELD_LABEL: Record<VariantCostField, string> = {
  weight: 'Peso (g)',
  hours: 'Tempo de impressão (h)',
  assemblyMinutes: 'Montagem (min)',
};

export const SETTINGS_FIELD_LABEL: Record<CostSettingsField, string> = {
  kwhPrice: 'Preço do kWh (R$)',
  printerKwhPerHour: 'Consumo da impressora (kWh por hora)',
  laborPerHour: 'Hora de trabalho (R$)',
  marginPercent: 'Margem padrão (%)',
};

export function invalidFieldMessage(label: string): string {
  return `Confira o campo "${label}".`;
}

type PricingError = Extract<PricingResult, { ok: false }>['error'];

export function pricingErrorMessage(error: PricingError): string {
  switch (error) {
    case 'unchanged':
      return 'Nada mudou: o valor é igual ao atual.';
    case 'invalid_value':
      return 'Valor fora do aceito. Confira e tente de novo.';
    case 'variant_not_found':
      return 'Esta variação não existe mais. Volte e abra de novo.';
    case 'filament_not_found':
      return 'Este filamento não existe mais. Escolha outro.';
    case 'no_cost_settings':
      return 'Importe o catálogo antes de mexer nos parâmetros.';
  }
}

/** Resultado de trocar ou tirar a foto (2.6, D-42) → frase para a linha de status do produto. */
export function photoResultText(
  result:
    { readonly ok: true; readonly bytes: number } | { readonly ok: false; readonly error: string },
  removed: boolean,
): { readonly tone: 'ok' | 'erro'; readonly text: string } {
  if (result.ok) return { tone: 'ok', text: removed ? 'Foto tirada.' : 'Foto salva.' };
  switch (result.error) {
    case 'too_big':
      return { tone: 'erro', text: 'Foto grande demais. Tente outra imagem.' };
    case 'product_not_found':
      return { tone: 'erro', text: 'Produto não encontrado. Volte e abra de novo.' };
    case 'no_photo':
      return { tone: 'erro', text: 'Este produto já está sem foto.' };
    default:
      return {
        tone: 'erro',
        text: 'Não deu para abrir essa imagem. Escolha uma foto JPG, PNG ou WebP.',
      };
  }
}
