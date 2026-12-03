// Contas bancárias do pagamento (passo 1.6, D-28). O app só registra em que conta o dinheiro
// entrou (D-24). Cada conta tem id estável e fica ativa ou inativa: conta já usada nunca é apagada.
// O pagamento grava o NOME da conta como estava na hora (`payments.bank_account`, coluna "Banco"
// do CSV), então renomear ou desativar não muda vendas antigas. Lista guardada em
// `settings.bank_accounts` (JSON); leitura tolerante: configuração quebrada nunca trava a venda.
import type { PaymentMethod } from './sale';

/** Formas que entram numa conta bancária (dinheiro vai para o caixa da banca). */
export type AccountMethod = Exclude<PaymentMethod, 'cash'>;

export const ACCOUNT_METHODS: readonly AccountMethod[] = ['pix_static', 'card_machine', 'other'];

export const ACCOUNT_NAME_MAX = 40;

export interface BankAccount {
  readonly id: string;
  readonly name: string;
  readonly methods: readonly AccountMethod[];
  readonly active: boolean;
}

export type BankAccountError = 'empty_name' | 'name_too_long' | 'duplicate_name' | 'no_methods';

export type BankAccountsResult =
  | { readonly ok: true; readonly accounts: readonly BankAccount[] }
  | { readonly ok: false; readonly error: BankAccountError | 'not_found' };

/** Última conta usada em cada forma (`settings.last_bank_accounts`). */
export type LastAccounts = Partial<Record<AccountMethod, string>>;

/** Formas sem repetição, na ordem de ACCOUNT_METHODS. */
function normalizeMethods(methods: readonly unknown[]): AccountMethod[] {
  return ACCOUNT_METHODS.filter((m) => methods.includes(m));
}

function parseJson(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseBankAccounts(raw: string | null): BankAccount[] {
  const value = parseJson(raw);
  if (!Array.isArray(value)) return [];
  const accounts: BankAccount[] = [];
  for (const entry of value as unknown[]) {
    if (!isRecord(entry)) continue;
    const { id, name, methods, active } = entry;
    if (typeof id !== 'string' || typeof name !== 'string') continue;
    if (!Array.isArray(methods) || typeof active !== 'boolean') continue;
    accounts.push({ id, name, methods: normalizeMethods(methods as unknown[]), active });
  }
  return accounts;
}

export function serializeBankAccounts(accounts: readonly BankAccount[]): string {
  return JSON.stringify(accounts);
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR');
}

function validate(
  others: readonly BankAccount[],
  name: string,
  methods: readonly AccountMethod[],
): BankAccountError | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'empty_name';
  if (trimmed.length > ACCOUNT_NAME_MAX) return 'name_too_long';
  if (others.some((a) => sameName(a.name, trimmed))) return 'duplicate_name';
  if (methods.length === 0) return 'no_methods';
  return null;
}

/** Nova conta, já ativa. O id vem do IdGen do caso de uso. */
export function addBankAccount(
  accounts: readonly BankAccount[],
  input: { readonly id: string; readonly name: string; readonly methods: readonly AccountMethod[] },
): BankAccountsResult {
  if (accounts.some((a) => a.id === input.id)) {
    throw new RangeError(`Conta ${input.id} já existe`);
  }
  const methods = normalizeMethods(input.methods);
  const error = validate(accounts, input.name, methods);
  if (error !== null) return { ok: false, error };
  return {
    ok: true,
    accounts: [...accounts, { id: input.id, name: input.name.trim(), methods, active: true }],
  };
}

/** Troca nome, formas e ativa/inativa. Não existe apagar (D-28). */
export function updateBankAccount(
  accounts: readonly BankAccount[],
  id: string,
  change: {
    readonly name: string;
    readonly methods: readonly AccountMethod[];
    readonly active: boolean;
  },
): BankAccountsResult {
  if (!accounts.some((a) => a.id === id)) return { ok: false, error: 'not_found' };
  const methods = normalizeMethods(change.methods);
  const error = validate(
    accounts.filter((a) => a.id !== id),
    change.name,
    methods,
  );
  if (error !== null) return { ok: false, error };
  return {
    ok: true,
    accounts: accounts.map((a) =>
      a.id === id ? { id, name: change.name.trim(), methods, active: change.active } : a,
    ),
  };
}

/** Contas ativas que valem para a forma (dinheiro: nenhuma). */
export function accountsFor(
  accounts: readonly BankAccount[],
  method: PaymentMethod,
): BankAccount[] {
  return accounts.filter((a) => a.active && a.methods.some((m) => m === method));
}

/** Pré-marcada: a última usada, se ainda vale para a forma; senão a única; senão nenhuma. */
export function defaultAccountId(
  accounts: readonly BankAccount[],
  method: PaymentMethod,
  lastId: string | null,
): string | null {
  const options = accountsFor(accounts, method);
  if (lastId !== null && options.some((a) => a.id === lastId)) return lastId;
  const [only, ...rest] = options;
  return only !== undefined && rest.length === 0 ? only.id : null;
}

export function parseLastAccounts(raw: string | null): LastAccounts {
  const value = parseJson(raw);
  if (!isRecord(value)) return {};
  const last: LastAccounts = {};
  for (const method of ACCOUNT_METHODS) {
    const id = value[method];
    if (typeof id === 'string') last[method] = id;
  }
  return last;
}

export function rememberLastAccount(
  last: LastAccounts,
  method: AccountMethod,
  accountId: string,
): LastAccounts {
  return { ...last, [method]: accountId };
}
