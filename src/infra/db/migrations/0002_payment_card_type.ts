// Migration v2 (passo 1.4, D-24): o app só registra o pagamento, e o cartão precisa dizer se foi
// débito ou crédito. IMUTÁVEL depois do merge (hash congelado em migrate.test.ts).
//
// `card_type` é obrigatório em `card_machine` e proibido nas outras formas; parcelas só no crédito.
// Como ADD COLUMN não aceita CHECK entre colunas, as duas regras ficam em gatilhos de INSERT
// (payments é append-only: não há UPDATE para conferir).
import type { Migration } from './types';

const sql = `
ALTER TABLE payments ADD COLUMN card_type TEXT CHECK (card_type IS NULL OR card_type IN ('debit', 'credit'));

CREATE TRIGGER payments_card_type_check BEFORE INSERT ON payments
WHEN (NEW.method = 'card_machine') <> (NEW.card_type IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'payments: card_type é obrigatório em card_machine e só nele'); END;

CREATE TRIGGER payments_installments_check BEFORE INSERT ON payments
WHEN NEW.installments IS NOT NULL AND coalesce(NEW.card_type, '') <> 'credit'
BEGIN SELECT RAISE(ABORT, 'payments: parcelas só no cartão de crédito'); END;
`;

export const migration0002: Migration = { version: 2, name: 'payment_card_type', sql };
