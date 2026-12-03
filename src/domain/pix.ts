// Pix estático (BR Code) gerado offline (CONTEXTO §7.6, D-7). Só monta o texto do QR: o app
// nunca afirma que o Pix foi recebido (o pagamento nasce `pending_confirmation`).
import type { Cents } from './money';

/** txid usado quando a venda não tem short_code (configurável no app). */
export const PIX_TXID_FALLBACK = '***';

const GUI = 'br.gov.bcb.pix';
const MAX_KEY_LENGTH = 77;
const MAX_NAME_LENGTH = 25;
const MAX_CITY_LENGTH = 15;
const MAX_AMOUNT_LENGTH = 13;
const TXID_PATTERN = /^[A-Za-z0-9]{1,25}$/;
const PRINTABLE_ASCII = /^[\x21-\x7e]+$/;

export interface PixStaticInput {
  /** Chave Pix (CPF, CNPJ, e-mail, telefone ou aleatória), vinda de `settings`. */
  readonly key: string;
  /** Nome do recebedor; acentos são removidos e o texto é cortado em 25 caracteres. */
  readonly merchantName: string;
  /** Cidade do recebedor; acentos são removidos e o texto é cortado em 15 caracteres. */
  readonly merchantCity: string;
  /** Valor da cobrança. Sem valor = QR para placa impressa (o comprador digita). */
  readonly amount?: Cents;
  /** Identificador `[A-Za-z0-9]{1,25}` ou `***`. Padrão: {@link PIX_TXID_FALLBACK}. */
  readonly txid?: string;
}

/** CRC16-CCITT-FALSE (poly 0x1021, inicial 0xFFFF, sem reflexão, sem XOR final) sobre UTF-8. */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Valor do campo 54: ponto decimal e 2 casas (`37.50`), feito com inteiros. */
export function formatPixAmount(amount: Cents): string {
  if (amount <= 0) {
    throw new RangeError(`Valor Pix precisa ser positivo, recebeu ${String(amount)}`);
  }
  const digits = String(amount).padStart(3, '0');
  const text = `${digits.slice(0, -2)}.${digits.slice(-2)}`;
  if (text.length > MAX_AMOUNT_LENGTH) {
    throw new RangeError(`Valor Pix não cabe em ${String(MAX_AMOUNT_LENGTH)} caracteres: ${text}`);
  }
  return text;
}

/** Texto para nome e cidade: sem acento, só ASCII imprimível, espaços juntados, cortado no limite. */
export function pixText(text: string, maxLength: number): string {
  return text
    .normalize('NFD')
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, maxLength)
    .trimEnd();
}

/** txid a partir do short_code da venda (`VA-0042` → `VA0042`). */
export function txidFromShortCode(shortCode: string): string {
  return validTxid(shortCode.replace(/[^A-Za-z0-9]/g, ''));
}

/** Monta o payload do BR Code estático, com o CRC16 no fim (campo 63). */
export function buildPixPayload(input: PixStaticInput): string {
  const key = input.key.trim();
  if (key.length > MAX_KEY_LENGTH || !PRINTABLE_ASCII.test(key)) {
    throw new RangeError('Chave Pix inválida: use até 77 caracteres ASCII, sem espaços');
  }
  const name = requiredText(input.merchantName, MAX_NAME_LENGTH, 'Nome do recebedor');
  const city = requiredText(input.merchantCity, MAX_CITY_LENGTH, 'Cidade do recebedor');
  const txid = input.txid === undefined ? PIX_TXID_FALLBACK : validTxid(input.txid);

  const body =
    tlv('00', '01') +
    tlv('01', '11') +
    tlv('26', tlv('00', GUI) + tlv('01', key)) +
    tlv('52', '0000') +
    tlv('53', '986') +
    (input.amount === undefined ? '' : tlv('54', formatPixAmount(input.amount))) +
    tlv('58', 'BR') +
    tlv('59', name) +
    tlv('60', city) +
    tlv('62', tlv('05', txid)) +
    '6304';
  return body + crc16(body);
}

// Todos os valores chegam aqui já validados como ASCII e com no máximo 99 caracteres,
// então o comprimento em caracteres é igual ao comprimento em bytes.
function tlv(id: string, value: string): string {
  return id + String(value.length).padStart(2, '0') + value;
}

function validTxid(txid: string): string {
  if (txid !== PIX_TXID_FALLBACK && !TXID_PATTERN.test(txid)) {
    throw new RangeError(`txid inválido: use 1 a 25 letras ou números, recebeu "${txid}"`);
  }
  return txid;
}

function requiredText(text: string, maxLength: number, what: string): string {
  const clean = pixText(text, maxLength);
  if (clean === '') {
    throw new RangeError(`${what} fica vazio depois de tirar acentos e símbolos`);
  }
  return clean;
}
