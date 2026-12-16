// Lista ordenada das migrations do app. Para mudar o esquema: crie `000N_nome.ts`, acrescente aqui
// e congele o hash em migrate.test.ts. Nunca edite uma migration já mergeada (CLAUDE.md, regra 7).
import { migration0001 } from './0001_initial';
import { migration0002 } from './0002_payment_card_type';
import { migration0003 } from './0003_fair';
import { migration0004 } from './0004_sync';
import { migration0005 } from './0005_product_photos';
import type { Migration } from './types';

export type { Migration } from './types';

export const migrations: readonly Migration[] = [
  migration0001,
  migration0002,
  migration0003,
  migration0004,
  migration0005,
];
