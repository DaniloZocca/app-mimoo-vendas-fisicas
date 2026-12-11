// Textos da tela #/sync (passo 2.3): recusas, resultado do sync e erros. Funções puras, fora do JS
// inicial (só a tela, carregada sob demanda, usa).
import type { SyncProblem } from '@/application/ports/SyncStore';
import type { PairError } from '@/application/sync/pairDevice';
import type { SyncOutcome } from '@/application/sync/syncNow';

function problemCount(n: number): string {
  return n === 1 ? '1 recusa' : `${String(n)} recusas`;
}

const ENTITY_TEXT: Readonly<Record<string, string>> = {
  sales: 'Venda',
  sale_items: 'Item de venda',
  payments: 'Pagamento',
  payment_confirmations: 'Pix conferido',
  sale_voids: 'Estorno',
  cash_entries: 'Caixa',
  stock_movements: 'Movimento de estoque',
  materials: 'Material',
  filaments: 'Filamento',
  components: 'Componente',
  cost_settings: 'Parâmetros de custo',
  products: 'Produto',
  variants: 'Variação',
  variant_components: 'Componente da variação',
  price_list: 'Preço',
  bundles: 'Kit',
  bundle_items: 'Item de kit',
  events: 'Feira',
  stock_locations: 'Local de estoque',
  devices: 'Aparelho',
};

const REASON_TEXT: Readonly<Record<string, string>> = {
  conflict: 'alterado no site depois; vale a versão do site',
  missing_reference: 'falta um registro ligado a este; tento de novo',
  payload_too_large: 'grande demais para enviar',
  invalid_payload: 'dados que o site não aceita',
  unknown_fields: 'campos que o site não conhece',
  unknown_entity: 'tipo de registro que o site não conhece',
  op_not_allowed: 'operação que o site não permite',
  device_mismatch: 'registro de outro aparelho',
  already_exists: 'já existe no site',
  unique_violation: 'repete um código que já existe no site',
  op_id_taken: 'número de operação repetido',
  no_answer: 'o site não respondeu; tento de novo',
};

export function problemText(problem: SyncProblem): {
  readonly title: string;
  readonly detail: string;
} {
  const entity = ENTITY_TEXT[problem.entity] ?? problem.entity;
  const reason = REASON_TEXT[problem.reason] ?? problem.reason;
  return {
    title: entity,
    detail: problem.final
      ? `Recusado pelo site: ${reason}.`
      : `Ainda não aceito (${String(problem.attempts)} tentativas): ${reason}.`,
  };
}

const AUTH_TEXT: Readonly<Record<string, string>> = {
  device_revoked: 'O site bloqueou este aparelho.',
  device_token_invalid: 'O site não reconhece mais este aparelho.',
  device_token_required: 'O site não reconhece mais este aparelho.',
  device_mismatch: 'O site ligou este acesso a outro aparelho.',
};

export function authErrorText(code: string): string {
  return `${AUTH_TEXT[code] ?? 'O site recusou o acesso deste aparelho.'} Conecte de novo com um código novo.`;
}

/** Frase do último sync desta sessão do app. */
export function outcomeText(outcome: SyncOutcome): {
  readonly tone: 'ok' | 'alerta' | 'erro';
  readonly text: string;
} {
  if (outcome.ok) {
    const parts = [
      outcome.sent === 1 ? '1 enviado' : `${String(outcome.sent)} enviados`,
      ...(outcome.kind === 'full'
        ? [outcome.pulled === 1 ? '1 recebido' : `${String(outcome.pulled)} recebidos`]
        : []),
      ...(outcome.rejected > 0 ? [problemCount(outcome.rejected)] : []),
    ];
    return {
      tone: outcome.rejected > 0 ? 'alerta' : 'ok',
      text: `Sincronizado: ${parts.join(', ')}.`,
    };
  }
  const text: Record<typeof outcome.error, string> = {
    not_paired: 'Este aparelho ainda não está conectado ao site.',
    unauthorized: authErrorText(outcome.code ?? ''),
    network: 'Sem internet ou o site não respondeu. Tento de novo sozinho daqui a pouco.',
    rate_limited: 'O site pediu para esperar um pouco. Tento de novo sozinho.',
    server: 'O site teve um problema. Tento de novo sozinho daqui a pouco.',
    request_refused: 'O site recusou o envio. Avise quem cuida do app.',
    apply_failed: 'Não deu para gravar o que veio do site. Avise quem cuida do app.',
  };
  return { tone: 'erro', text: text[outcome.error] };
}

export function pairErrorText(error: PairError): string {
  const text: Record<PairError, string> = {
    invalid_text: 'Isso não parece o texto do QR nem o código. Copie de novo.',
    code_invalid: 'Código errado, vencido (vale 15 minutos) ou já usado. Gere outro no site.',
    letter_in_use: 'Outro aparelho já usa a letra deste celular no site.',
    rate_limited: 'Muitas tentativas. Espere um minuto e tente de novo.',
    network: 'Sem internet ou o site não respondeu. Tente de novo com internet.',
    server: 'O site respondeu algo inesperado. Tente de novo.',
  };
  return text[error];
}
