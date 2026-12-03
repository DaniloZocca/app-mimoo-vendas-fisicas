// Lógica da folha Cobrar (1.6), sem React: teclado em centavos, notas de atalho, rascunho de cada
// parte do pagamento e o comando que vai para o registerSale. Quem confere de verdade é o domínio
// (checkPayments) dentro da transação; aqui só se evita mandar algo incompleto.
import type { PaymentCommand } from '@/application/sales/registerSale';
import {
  accountsFor,
  defaultAccountId,
  type AccountMethod,
  type BankAccount,
  type LastAccounts,
} from '@/domain/bankAccount';
import { cents, subtractCents, sumCents, type Cents } from '@/domain/money';
import type { CardType, PaymentMethod } from '@/domain/sale';
import type { KeypadKey } from '@/ui/MoneyKeypad.tsx';

/** Maior valor do teclado: R$ 99.999,99. */
export const MAX_KEYPAD_CENTS = 9_999_999;

export const MAX_INSTALLMENTS = 12;

/** Notas de atalho do "Recebido" (§7.3). */
export const CASH_NOTES: readonly Cents[] = [1000, 2000, 5000, 10000, 20000].map((n) => cents(n));

/** Estilo maquininha: o dígito entra à direita dos centavos; ⌫ tira o último; Limpar zera. */
export function pressKey(value: Cents, key: KeypadKey): Cents {
  if (key === 'clear') return cents(0);
  if (key === 'back') return cents(Math.trunc(value / 10));
  const next = value * 10 + Number(key);
  return next > MAX_KEYPAD_CENTS ? value : cents(next);
}

/** Notas maiores que o valor (a nota igual ao valor é o "exato"). */
export function cashShortcuts(amount: Cents): Cents[] {
  return CASH_NOTES.filter((note) => note > amount);
}

export interface PartDraft {
  readonly method: PaymentMethod;
  readonly amount: Cents;
  /** Só dinheiro: `null` = valor exato. */
  readonly received: Cents | null;
  /** Só cartão; começa sem escolha para não gravar o tipo errado. */
  readonly cardType: CardType | null;
  /** Só no crédito (1 = à vista). */
  readonly installments: number;
  /** NSU da maquininha (opcional). */
  readonly nsu: string;
  readonly accountId: string | null;
}

export function newPart(
  method: PaymentMethod,
  amount: Cents,
  accounts: readonly BankAccount[],
  last: LastAccounts,
): PartDraft {
  return {
    method,
    amount,
    received: null,
    cardType: null,
    installments: 1,
    nsu: '',
    accountId: method === 'cash' ? null : defaultAccountId(accounts, method, last[method] ?? null),
  };
}

/** Conta escolhida, se ainda vale para a forma (ativa e com a forma marcada). */
function chosenAccount(part: PartDraft, accounts: readonly BankAccount[]): BankAccount | null {
  return accountsFor(accounts, part.method).find((a) => a.id === part.accountId) ?? null;
}

export type PartProblem = 'zero_amount' | 'received_short' | 'choose_card_type' | 'choose_account';

/** O que falta para a parte poder ser gravada (`null` = pronta). */
export function partProblem(part: PartDraft, accounts: readonly BankAccount[]): PartProblem | null {
  if (part.amount <= 0) return 'zero_amount';
  if (part.method === 'cash') {
    return part.received !== null && part.received < part.amount ? 'received_short' : null;
  }
  if (part.method === 'card_machine' && part.cardType === null) return 'choose_card_type';
  if (accountsFor(accounts, part.method).length > 0 && chosenAccount(part, accounts) === null) {
    return 'choose_account';
  }
  return null;
}

export function changeOf(part: PartDraft): Cents {
  if (part.method !== 'cash' || part.received === null || part.received < part.amount) {
    return cents(0);
  }
  return subtractCents(part.received, part.amount);
}

export function remainingCents(total: Cents, parts: readonly PartDraft[]): Cents {
  const paid = sumCents(parts.map((p) => p.amount));
  return paid >= total ? cents(0) : subtractCents(total, paid);
}

/** O que vai para o registerSale. A conta vai pelo nome de agora (D-28). */
export function toPaymentCommand(
  part: PartDraft,
  accounts: readonly BankAccount[],
): PaymentCommand {
  const account = chosenAccount(part, accounts);
  const nsu = part.nsu.trim();
  return {
    method: part.method,
    amountCents: part.amount,
    ...(part.method === 'cash' && part.received !== null ? { receivedCents: part.received } : {}),
    ...(part.method === 'card_machine' && part.cardType !== null
      ? { cardType: part.cardType }
      : {}),
    ...(part.method === 'card_machine' && part.cardType === 'credit'
      ? { installments: part.installments }
      : {}),
    ...(part.method === 'card_machine' && nsu !== '' ? { externalRef: nsu } : {}),
    ...(account !== null ? { bankAccount: account.name } : {}),
  };
}

/** Contas usadas na venda, para continuarem pré-marcadas (settings). */
export function usedAccounts(
  parts: readonly PartDraft[],
  accounts: readonly BankAccount[],
): { method: AccountMethod; accountId: string }[] {
  const used: { method: AccountMethod; accountId: string }[] = [];
  for (const part of parts) {
    if (part.method === 'cash') continue;
    const account = chosenAccount(part, accounts);
    if (account !== null) used.push({ method: part.method, accountId: account.id });
  }
  return used;
}
