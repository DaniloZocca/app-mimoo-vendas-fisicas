// Mapas revisados pelo dono (data/mapa-materiais.json e data/mapa-produtos.json). Ficam no git:
// só têm nomes e códigos, nenhum valor em dinheiro. Validados com Zod (entrada externa).
import { z } from 'zod';

const confidence = z.enum(['exata', 'provavel', 'ambigua', 'sem_correspondencia', 'sem_filamento']);

export const materialMapSchema = z.object({
  $comment: z.string().optional(),
  /** O dono muda para true depois de conferir (critério de pronto da Fase 0). */
  aprovado: z.boolean(),
  materiais: z.array(
    z.object({
      /** Texto exatamente como está na coluna Material da Precificação (aparado). */
      texto: z.string(),
      /** Chave do filamento (ver `filamentos`) ou null quando a peça não tem custo de filamento. */
      filamento: z.string().min(1).nullable(),
      confianca: confidence,
      candidatos: z.array(z.string()),
      nota: z.string(),
    }),
  ),
  /** Filamentos conhecidos (chave → nome e marca), para o dono ler o mapa sem abrir a planilha. */
  filamentos: z.array(
    z.object({ chave: z.string().min(1), nome: z.string().min(1), marca: z.string().min(1) }),
  ),
});
export type MaterialMap = z.infer<typeof materialMapSchema>;

const productStatus = z.enum(['active', 'paused', 'archived']);
const size = z.enum(['P', 'M', 'G']).nullable();

export const productMapSchema = z.object({
  $comment: z.string().optional(),
  aprovado: z.boolean(),
  /** Produtos que não estão no Catálogo e ganham código provisório. */
  novos: z.array(
    z.object({
      codigo: z.string().regex(/^[A-Z]{2}\d{3}$/),
      nome: z.string().min(1),
      categoria: z.string().min(1),
      status: productStatus,
      tags: z.array(z.string()),
      nota: z.string(),
    }),
  ),
  /** Linhas da Precificação e do Estoque → produto (do Catálogo ou novo) e tamanho. */
  linhas: z.array(
    z.object({
      aba: z.enum(['precificacao', 'estoque']),
      nome: z.string().min(1),
      /** Código do produto, ou null para ignorar a linha (ex.: item que não é vendido). */
      produto: z
        .string()
        .regex(/^[A-Z]{2}\d{3}$/)
        .nullable(),
      tamanho: size,
      nota: z.string(),
    }),
  ),
});
export type ProductMap = z.infer<typeof productMapSchema>;
