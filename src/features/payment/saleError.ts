// Erro do registerSale em frase humana + o que fazer (CONTEXTO §9: erro ao gravar venda é bloqueante).
import type { RegisterSaleError } from '@/application/sales/registerSale';

export function saleErrorMessage(result: RegisterSaleError): string {
  switch (result.error) {
    case 'empty_cart':
      return 'O carrinho está vazio.';
    case 'invalid_qty':
      return 'Tem uma quantidade inválida no carrinho. Confira os itens.';
    case 'invalid_discount':
    case 'item_discount_exceeds_line':
    case 'discount_exceeds_subtotal':
      return 'O desconto passou do valor dos itens. Ajuste no carrinho.';
    case 'kit_price_above_items':
    case 'bundle_unavailable':
      return 'Este kit não está disponível. Tire do carrinho e venda as peças.';
    case 'variant_unavailable':
      return 'Um produto do carrinho saiu do catálogo. Tire do carrinho e tente de novo.';
    case 'no_price':
      return 'Um produto do carrinho está sem preço. Tire do carrinho e tente de novo.';
    case 'insufficient_stock':
      return 'Acabou o saldo de um produto do carrinho.';
    case 'event_not_open':
      return 'A feira desta venda já foi fechada.';
    case 'awaiting_first_sync':
      return 'Este celular acabou de ser conectado ao site. Espere a primeira sincronização terminar (Mais › Sincronizar) para vender.';
    case 'no_warehouse':
    case 'no_cost_settings':
      return 'O catálogo ainda não foi importado. Importe em Ajustes antes de vender.';
    case 'sale_already_registered':
      return `Esta venda já foi registrada (${result.shortCode}).`;
    case 'payments_mismatch':
      return 'O pagamento não fecha com o total. Feche e cobre de novo.';
    default:
      return 'O pagamento não foi aceito. Feche e cobre de novo.';
  }
}
