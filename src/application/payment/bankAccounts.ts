// Casos de uso das contas bancárias do pagamento (passo 1.6, D-28). A lista e a última conta usada
// em cada forma ficam em `settings` (configuração do aparelho, não evento). Ler, mudar e gravar a
// lista acontece numa transação para duas telas não perderem a mudança uma da outra.
import {
  addBankAccount,
  parseBankAccounts,
  parseLastAccounts,
  rememberLastAccount,
  serializeBankAccounts,
  updateBankAccount,
  type AccountMethod,
  type BankAccount,
  type BankAccountsResult,
  type LastAccounts,
} from '@/domain/bankAccount';
import type { Db } from '../ports/Db';
import type { IdGen } from '../ports/IdGen';
import type { SettingsRepo } from '../ports/SettingsRepo';

export interface BankAccountDeps {
  readonly db: Db;
  readonly settings: SettingsRepo;
}

export interface PaymentAccounts {
  /** Todas, ativas e inativas, na ordem do cadastro. */
  readonly accounts: readonly BankAccount[];
  readonly last: LastAccounts;
}

export async function loadPaymentAccounts({
  db,
  settings,
}: BankAccountDeps): Promise<PaymentAccounts> {
  return {
    accounts: parseBankAccounts(await settings.get(db, 'bank_accounts')),
    last: parseLastAccounts(await settings.get(db, 'last_bank_accounts')),
  };
}

export interface BankAccountInput {
  /** Ausente = conta nova (ativa). */
  readonly id?: string;
  readonly name: string;
  readonly methods: readonly AccountMethod[];
  readonly active?: boolean;
}

/** Cadastra ou altera uma conta. Não existe apagar: desative (D-28). */
export function saveBankAccount(
  { db, settings, idGen }: BankAccountDeps & { readonly idGen: IdGen },
  input: BankAccountInput,
): Promise<BankAccountsResult> {
  return db.transaction(async (tx) => {
    const accounts = parseBankAccounts(await settings.get(tx, 'bank_accounts'));
    const result =
      input.id === undefined
        ? addBankAccount(accounts, { id: idGen.newId(), name: input.name, methods: input.methods })
        : updateBankAccount(accounts, input.id, {
            name: input.name,
            methods: input.methods,
            active: input.active ?? true,
          });
    if (result.ok) await settings.set(tx, 'bank_accounts', serializeBankAccounts(result.accounts));
    return result;
  });
}

/** Guarda as contas usadas numa venda: continuam pré-marcadas depois de fechar o app. */
export function rememberLastAccounts(
  { db, settings }: BankAccountDeps,
  used: readonly { readonly method: AccountMethod; readonly accountId: string }[],
): Promise<void> {
  if (used.length === 0) return Promise.resolve();
  return db.transaction(async (tx) => {
    let last = parseLastAccounts(await settings.get(tx, 'last_bank_accounts'));
    for (const { method, accountId } of used) last = rememberLastAccount(last, method, accountId);
    await settings.set(tx, 'last_bank_accounts', JSON.stringify(last));
  });
}
