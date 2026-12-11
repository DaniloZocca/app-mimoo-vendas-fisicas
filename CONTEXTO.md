# CONTEXTO — Mimoo PDV

Contexto completo do projeto: negócio, requisitos, arquitetura, dados, regras, identidade visual e UX.
É a **especificação**. O andamento (fase atual, tarefas, decisões novas) fica em `COORDENACAO.md`.
Se uma decisão mudar, atualize este arquivo no mesmo commit da mudança e registre a decisão em `COORDENACAO.md`.

Sumário: 1 Negócio · 2 Usuários · 3 Requisitos · 4 Stack e decisões · 5 Arquitetura · 6 Modelo de dados ·
7 Regras de negócio · 8 Identidade visual · 9 UX do PDV · 10 Pagamentos · 11 Sync (Fase 2) · 12 Planilha atual ·
13 Fora de escopo

---

## 1. Negócio

A **MimooLab** (MIMOO LAB 3D Studio, MEI em Piracicaba/SP) vende peças impressas em 3D (Bambu Lab A1, Snapmaker U1):
brinquedos articulados/fidget (polvo, cobra, T-Rex, dragões, estrela sensorial), chaveiros, itens de música
(palhetas, porta-palhetas), decoração geek (Harry Potter, Star Wars) e sazonais (Natal).

- O **site** mimoolab.com.br vende **por encomenda** (React 19 + Vite + Tailwind; API Laravel + Filament + MariaDB em
  api.mimoolab.com.br; Hostinger compartilhada; Mercado Pago). **Este repositório não é o site.**
- Este app é o **PDV de vendas físicas** em **feiras e convenções**, com **estoque já produzido**.
- Ticket típico R$ 10–100, fila na frente da banca, **sem internet nem 4G/5G** por horas ou o dia inteiro.
- Hoje tudo é controlado numa planilha Excel (Catálogo, Precificação, Configurações, Estoque, Vendas). O app substitui
  essa planilha para as vendas físicas e exporta no mesmo formato.

## 2. Usuários

| Papel | Quem | Precisa |
|---|---|---|
| Dono | dono da loja | vender rápido, ver custo, preço e lucro por feira, ajustar preços |
| Ajudante | familiar/amigo na banca | vender sem errar; **não** vê custos/lucro nem ajustes (modo Banca) |
| Desenvolvedor | estudante de Ciência da Computação | código sustentável e testável — **nada de "vibe code"** |

## 3. Requisitos

### Funcionais
**Vender (prioridade máxima)**
- RF01 Grade de produtos com foto, nome curto, **chip de cor/material**, preço e **saldo** ("restam N").
- RF02 Um toque = +1 unidade; produto com variações abre seletor (cor/material/tamanho) com botões grandes.
- RF03 Carrinho: quantidade, desconto por item ou no total (motivo opcional), kits/combos.
- RF04 Pagamento: o app **só registra** a forma (dinheiro com troco, Pix, cartão débito/crédito, outro), o valor e a
  conta bancária; não recebe nem gera pagamento (D-24). Vários pagamentos por venda.
- RF05 Concluir grava na hora; toast **Desfazer** por 5 s; depois só **estorno auditado** com motivo.
- RF06 Origem do cliente opcional (Feira, WhatsApp, Instagram, Indicação…).

**Estoque**
- RF07 Estoque por **variação** (SKU = produto + cor/material + tamanho) e por **local** (Ateliê, feira, aparelho).
- RF08 Entrada de produção, alocação para feira/aparelho, ajuste (com motivo), perda/quebra.
- RF09 Histórico de movimentações por SKU (quem, quando, por quê).

**Custos e preços**
- RF10 Custo de produção calculado (filamento, energia, montagem, componentes, embalagem).
- RF11 Preço definido pelo dono; o app **sugere** preço = custo × (1 + margem).
- RF12 Cada venda guarda **snapshot** de preço e custo do momento.
- RF13 Modo Banca esconde custos, lucro, preços e lançamentos de estoque; liga e desliga com 1 toque, **sem PIN**
  (decisão do dono, D-32).

**Feiras**
- RF14 Abrir feira (nome, local, datas, custo da banca e deslocamento) e alocar o estoque levado.
- RF15 Durante: total, por forma de pagamento, mais vendidos, Pix a conferir.
- RF16 Fechar: levado × vendido × sobra, faturamento, CMV, lucro bruto e líquido, divergências.
- RF17 Exportar CSV no formato da aba "📈 Vendas" + backup JSON completo.

**Sync (Fase 2+)**
- RF18 Sincronizar com a API Laravel do site quando houver internet (manual + ao abrir/fechar feira).
- RF19 Indicador permanente de pendências e data do último backup.

### Não funcionais (metas verificáveis)
| Id | Requisito | Meta |
|---|---|---|
| RNF01 | 100% offline | venda, estoque e feira funcionam em modo avião |
| RNF02 | Responsividade | feedback de toque < 100 ms; adicionar ao carrinho < 50 ms; concluir venda < 300 ms (Android de entrada) |
| RNF03 | Partida | app frio até a grade < 2 s |
| RNF04 | Durabilidade | nenhuma venda perdida ao matar o app, reiniciar ou acabar a bateria logo após "Concluir" |
| RNF05 | Peso | JS inicial < 250 KB gzip; fotos WebP ≤ 40 KB |
| RNF06 | Aparelhos | Android 7.0+ (API 24) **com o Android System WebView atualizado (Chrome 111+, exigência do Tailwind v4 e do JS gerado)**; com WebView de fábrica antigo o app abre em branco (visto no emulador Android 9/10 em 2026-12-07); testar em aparelho de entrada real (2–4 GB RAM): Poco M8 Pro (P6) |
| RNF07 | Bateria | sem polling de rede; tela sempre ligada só na tela Vender (opcional) |
| RNF08 | Legibilidade | contraste AA; temas Sol e Noite; alvos ≥ 48 px (padrão 56 px) |
| RNF09 | Auditoria | vendas e movimentações append-only; estorno = novo registro |
| RNF10 | Manutenção | 100% dos ramos de regra do domínio testados; `npm run check` verde em todo commit |
| RNF11 | Privacidade | sem analytics/tracking; dados no aparelho até o sync autenticado |

## 4. Stack e decisões (resumo — histórico em `COORDENACAO.md` › Decisões)

| Tema | Decisão | Por quê |
|---|---|---|
| App | **Capacitor 8.x** (APK Android, API 24+) + **React 19 + Vite + TypeScript strict + Tailwind v4** | mesmo stack e visual do site; SQLite nativo não é apagado como o armazenamento de PWA; acesso a plugins nativos (câmera, haptics, impressora Bluetooth clássica) |
| Banco local | **SQLite nativo** (`@capacitor-community/sqlite` 8.x) atrás da interface `Db`; testes com `better-sqlite3` em memória, mesmo SQL e mesmas migrations | durável, transacional, testável sem emulador |
| Estado | TanStack Query (leitura do SQLite, `networkMode: 'always'`) + Zustand só para UI efêmera (carrinho) + React Compiler (D-27) | banco é a fonte única; um toque redesenha só o card e a barra |
| Validação | Zod em toda entrada externa (planilha, CSV, QR, API) | |
| Testes | Vitest (unit + integração), Playwright (E2E no build web) | |
| Estoque | **livro-razão append-only**, IDs **ULID** gerados no aparelho | sync sem conflito, auditoria |
| Dinheiro | inteiros: `Cents` e `Micro` (milionésimos de real) | sem erro de float |
| Sync | protocolo próprio outbox → push/pull no **Laravel da Hostinger** (Fase 2) | motores prontos (PowerSync, Electric, Zero) não rodam em hospedagem compartilhada |
| Vários celulares | **alocação de estoque por aparelho** + transferência por QR (Fase 3) | impossível vender a mesma unidade duas vezes |
| Pagamentos | o app só registra forma, valor e conta (D-24); maquininha avulsa com chip próprio | venda nunca depende de rede |
| Repositório | separado do site | ciclo de release próprio, zero risco ao site |
| Versões | Node **24 LTS**, Capacitor **8.x** (não o 9.0, lançado em 30/11/2026, até os plugins suportarem), TypeScript **6.0.x** (o `typescript-eslint` ainda exige TS < 6.1), demais na última estável com **versão exata** | builds reproduzíveis |

Alternativas descartadas: PWA pura (armazenamento "best-effort", riscos do SQLite WASM/OPFS, sem Bluetooth clássico —
pode existir depois só como apoio); React Native/Expo (perde Tailwind/CSS do site); Flutter/Kotlin (reescrever todo o
visual).

Capacitor 8 exige Android Studio recente (Otter 2025.2.1+), **JDK 21** e compile/target SDK 36. O Android Studio de
dez/2026 traz JBR 25, que o Gradle 8.14.3 do Capacitor 8 não roda: instalar o JDK 21 à parte (D-20). Android 15+ é
edge-to-edge: safe areas desde o início, pelas variáveis `--safe-*` de `index.css` (o Capacitor injeta os valores
certos onde o `env(safe-area-inset-*)` do WebView falha).

## 5. Arquitetura

```
┌──────────────────────────── APK Android (Capacitor 8) ────────────────────────────┐
│ src/features/*  telas (Vender, Pagamento, Feira, Estoque, Preços, Relatórios...)  │
│ src/ui/*        componentes visuais (Button, ProductTile, BottomSheet, Keypad...) │
│      │ hooks: TanStack Query (leitura) / mutations (casos de uso)                 │
│ src/application casos de uso + portas: registrarVenda, estornarVenda, alocar...   │
│ src/domain      TS puro: money, cost, stock, pix, regras de venda/feira           │
│ src/infra       adaptadores: SQLite (Db), repositórios, outbox, sync, impressora  │
│ src/app         composition root: monta a infra e injeta nos casos de uso         │
│ SQLite nativo (arquivo do app) ← fonte da verdade durante a feira                 │
└───────────────────────────────────────────────────────────────────────────────────┘
          │ Fase 2: HTTPS + token próprio por aparelho, lotes idempotentes
          ▼
api.mimoolab.com.br — Laravel + MariaDB + Filament (Hostinger compartilhada)
```

**Regras de dependência (o ESLint deve bloquear violações):**
| Camada | Pode importar | Não pode importar |
|---|---|---|
| `domain/` | só `domain/` | React, Capacitor, `application`, `infra`, `features`, `ui` |
| `application/` | `domain/` | React, Capacitor, `infra`, `features`, `ui` |
| `infra/` | `domain/`, `application/` (portas) | `features`, `ui` |
| `features/`, `ui/` | `domain/`, `application/`, `ui/` | `infra/` |
| `app/` | tudo | — |

**Portas previstas** (`src/application/ports/`):
```ts
interface Db {
  query<T>(sql: string, params?: readonly unknown[]): Promise<T[]>;
  execute(sql: string, params?: readonly unknown[]): Promise<{ changes: number }>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}
interface Clock { nowIso(): string; offsetMinutesAt(iso: string): number }   // fuso só para o dia local (D-29)
interface IdGen { newId(): string }   // ULID monotônico; a ordem não é regra de negócio (D-22)
interface Outbox { enqueue(op: OutboxOp, tx: Db): Promise<void> }
// + repositórios que recebem o Db/tx por método (SettingsRepo e DeviceRepo no 1.2; SalesRepo, StockRepo,
// CatalogRepo... junto dos casos de uso), SyncTransport (Fase 2), ReceiptPrinter (Fase 4)
```

**Fluxo de uma venda (sem rede):**
```
"Concluir" → registrarVenda(cmd)
   valida carrinho (domain, sem I/O)
   db.transaction(tx => {
     grava sale + sale_items (snapshot preço/custo) + payments
     grava stock_movements (gerados pelo domain)
     outbox.enqueue(...)
   })
→ invalida queries locais → toast "V-A-0042 registrada · Desfazer"
```
Ou grava tudo, ou nada.

**Não fazer:** dados de negócio em `localStorage`/`IndexedDB`; `fetch` fora de `src/infra/sync/`; float para
dinheiro; `Date.now()`/`new Date()` no domínio; libs de UI pesadas (MUI, Ant, Chakra, Framer Motion);
`backdrop-filter`/sombras com blur; CDN de fontes/ícones (o app roda offline).

**Configuração:** `VITE_API_BASE_URL` em `.env` (Fase 2, nunca versionado). Chave Pix, nome e cidade do recebedor na
tabela `settings`, editáveis em Ajustes só na Fase 4, junto do QR Pix opcional (D-24; decisão do dono no 1.12).
Preferências do aparelho em `settings`: `theme`, `keep_screen_on` e `vibration` (`on`/`off`, ausente = ligado; D-34).

## 6. Modelo de dados

As mesmas tabelas existem no SQLite do celular e (Fase 2) no MariaDB do site, lá com o prefixo `pos_` (`pos_sales`,
`pos_variants`...; D-37), o mesmo id ULID e as colunas do servidor `received_at` (eventos) e `server_updated_at`
(cadastro). `settings`, `outbox`, `sync_state`, `sync_versions` e `sync_deferred` existem só no celular.

**Convenções:** `id` = ULID (TEXT 26) gerado no aparelho; `created_at`/`updated_at` ISO-8601 UTC com ms vindos do
`Clock`; `deleted_at` (soft delete) só em cadastro; `device_id` em tudo; dinheiro `INTEGER` com sufixo `_cents` ou
`_micro`; JSON em `TEXT` validado com Zod. Tabelas de **evento** (`sales`, `sale_items`, `payments`, `sale_voids`,
`payment_confirmations`, `stock_movements`, `cash_entries`, `outbox`) são **append-only** (sem update/delete, exceto
`outbox.sent_at/attempts/last_error/rejected_at/rejected_reason`, migration v4).

**Catálogo e custos**
- `products`: code (`BR001`, `MS001`, `CH001`, `LT001`, `DC001`…), name, short_name (≤ 22 caracteres), category
  (Brinquedos, Música, Chaveiros, Literatura, Decoração), tags JSON, photo_path, status (`active|paused|archived`),
  sort_order, note.
- `variants` (SKU vendável): product_id, sku (`BR003-G-SILKTRI`), size (P/M/G/NULL), color_label ("Silk Tricolor"),
  swatch JSON (1–3 cores hex do chip), filament_id, **weight_mg**, **print_seconds**, assembly_minutes, packaging_id,
  barcode, active.
- `materials` (PLA Silk, PLA Matte, PLA Basic, PETG, PLA-CF…); `filaments`: material_id, brand (Multifila, VOOLT,
  ELEGOO, Fulljoy, Bambu Lab, SUNLU…), color, price_per_kg_cents, active.
- `components`: name, kind (`part|packaging`), unit_cost_micro; `variant_components`: variant_id, component_id, qty.
- `cost_settings` (versionada por `valid_from`, nunca editar a vigente): kwh_price_micro (R$ 0,88 → 880000),
  printer_kwh_per_hour_milli (0,2 → 200), labor_per_hour_cents (R$ 30 → 3000), default_margin_bp (200% → 20000).
- `price_list`: variant_id, sale_price_cents, valid_from, valid_to.

**Estoque**
- `stock_locations`: type (`warehouse|event|device`), name, event_id (só em `event`), holder_device_id (o aparelho que
  guarda o estoque, só em `device`; o `device_id` segue a convenção de "aparelho que criou"). Sempre existe o
  warehouse "Ateliê".
- `stock_movements`: variant_id, location_id, qty (+/−), type (`production_in`, `allocate_out`, `allocate_in`, `sale`,
  `sale_void`, `adjust`, `return_out`, `return_in`, `loss`), ref_type/ref_id, reason (obrigatório em adjust/loss).
- Saldo = `SUM(qty) GROUP BY variant_id, location_id`. Transferência = par de movimentações com o mesmo `ref_id`.

**Feiras e vendas**
- `events`: name, venue, city, starts_on, ends_on, booth_cost_cents, travel_cost_cents, status (`planned|open|closed`).
  Uma feira aberta por vez neste aparelho (índice parcial da migration v3, D-30; revisar na Fase 2/3).
- `devices`: name, letter (A, B…), role (`owner|helper`), last_sale_seq.
- `sales`: short_code (`V-{letra}-{seq:4}`, ex. `V-A-0042`), event_id, device_id, customer_origin, subtotal_cents,
  discount_cents, total_cents, discount_reason.
- `sale_items`: sale_id, variant_id, bundle_id, qty, **unit_price_cents_snapshot**, **unit_cost_micro_snapshot**,
  discount_cents. Em item de kit (`bundle_id` preenchido) o `discount_cents` é o **rateio do preço do kit** (preço
  cheio × qty − parte do kit), não desconto concedido: relatórios separam pelo `bundle_id` (D-25).
- `payments`: sale_id, method (`cash|pix_static|card_machine|other`; `pix_static` = Pix para a chave da loja, o app
  não gera QR, D-24), card_type (`debit|credit`, obrigatório e só em `card_machine`, migration v2), amount_cents,
  received_cents, change_cents, bank_account (Itaú PF, Nubank PJ…), card_brand, installments (só crédito),
  external_ref (NSU), status (`confirmed|pending_confirmation`; Pix nasce pendente). Confirmação de Pix = novo
  registro em `payment_confirmations`.
- `sale_voids`: sale_id, reason (estorno não altera a venda; gera também movimentações `sale_void`).
- `bundles` (kits): name, price_cents; `bundle_items`: bundle_id, variant_id, qty.
- `cash_entries`: aporte/fundo de troco (type, amount_cents, bank_account, note, event_id; o fundo de troco da feira
  é `change_fund` com o `event_id`, migration v3, D-30).

**Configuração e sync**: `settings` (chave/valor: pix_key, pix_merchant_name, pix_merchant_city, owner_pin_hash,
theme, keep_screen_on, device_id, bank_accounts, last_bank_accounts — contas do pagamento, D-28; sync_token,
sync_last_ok_at, sync_auth_error — sync, D-39; sync_pulled_at — fim do primeiro pull, D-41; o `sync_token` nunca
vai para o backup), `outbox` (entity, entity_id,
op, payload, attempts, last_error, sent_at; na v4 `base_server_updated_at`, gravada na edição, e `rejected_at`/
`rejected_reason` da recusa definitiva), `sync_state` (linha única: checkpoint, server_time_offset_ms,
last_backup_at), `sync_versions` (entity, entity_id, server_updated_at: a versão do servidor de cada cadastro, do
pull), `sync_deferred` (versão do servidor adiada porque o registro tinha operação pendente), `schema_version`
(version, name, applied_at; criada pelo runner de migrations).

**No banco (migration v1, passo 1.1):** todas as tabelas `STRICT`; `CHECK` nos tipos fixos, nos valores ≥ 0, em
`total = subtotal − desconto`, no troco (`change = received − amount`, só em dinheiro) e no motivo de ajuste/perda;
códigos únicos (`code`, `sku`, `letter`) só entre os não apagados (índice parcial); gatilhos bloqueiam `UPDATE` e
`DELETE` nas tabelas de evento. O adaptador do Android nunca usa colunas `sql_deleted`/`last_modified` (o plugin
transforma `DELETE` em `UPDATE` quando elas existem).

## 7. Regras de negócio (especificação testável — vive em `src/domain/`)

### 7.1 Dinheiro
- `Cents` (R$ 12,50 → 1250) e `Micro` (R$ 0,3977 → 397700), tipos *branded*.
- Parse aceita `"12"`, `"12,5"`, `"12,50"`, `"R$ 1.234,56"`, `"1234.56"`, `"-3,10"`; rejeita `""`, `"abc"`,
  `"12,345"`, `"1,2,3"`, `"R$"`. De `number` da planilha: `0.1 + 0.2` → 30 centavos; `97.12` → 9712.
- Arredondamento **half-up** simétrico (−0,5 → −1), nunca `-0`, só na conversão `Micro → Cents`
  (3.981.210 → 398; 3.985.000 → 399; 3.984.999 → 398).
- Formato `R$ 1.234,56` (nos testes, normalizar o espaço ` ` do `Intl`). Porcentagem em pontos-base.

### 7.2 Custo de produção (por unidade)
```
filamento   = round(weight_mg × price_per_kg_cents / 100)                                  [micro]
energia     = round(print_seconds × printer_kwh_per_hour_milli × kwh_price_micro / 3_600_000)
mão de obra = round(assembly_minutes × labor_per_hour_cents × 10_000 / 60)
componentes = Σ qty × unit_cost_micro   (inclui a embalagem padrão)
custo       = soma de tudo                                                                  [micro]
sugerido_cents = roundHalfUp(custo × (10_000 + margem_bp) / 10_000 / 10_000)
```
**Vetores conferidos com a planilha** (kWh R$ 0,88; 0,2 kWh/h; hora R$ 30; sem embalagem):
- Flor Passador de Linha — 6,87 g **sem filamento**, 1,36 h (4896 s), 2 min → energia 239.360 + mão de obra
  1.000.000 = **1.239.360 micro**.
- Cobrinha Articulada (Mr. Snek) — 16,82 g de PLA Matte Rainbow Lolipop a R$ 160,50/kg, 1,6 h (5760 s), 2 min →
  2.699.610 + 281.600 + 1.000.000 = **3.981.210 micro**.

O preço é decisão do dono; a tela mostra custo, sugerido, preço atual e margem real.

### 7.3 Venda
- `subtotal = Σ(qty × preço − desconto do item)`; `total = subtotal − desconto da venda ≥ 0`.
- **Soma dos pagamentos = total.** Dinheiro: recebido ≥ valor; troco = recebido − valor. Atalhos: R$ 10, 20, 50, 100,
  200 e "exato".
- `short_code` incrementa na mesma transação da venda (`V-A-0042`). Snapshot de preço e custo obrigatório em cada
  item, lidos do banco na transação (preço vigente; custo pelo §7.2 com os custos vigentes).
- Pix nasce `pending_confirmation` (só "a conferir" no fechamento, contra comprovante falso); dinheiro e cartão,
  `confirmed`. Venda com total zero não tem pagamento.
- Kit: item por componente com o `bundle_id`; desconto manual só fora do kit (no kit, use o desconto da venda).
  Desconto concedido = desconto da venda + descontos de itens fora de kit.
- **Desfazer** (5 s) não apaga: cria estorno "desfeita pelo operador". Depois, estorno pelo histórico com motivo (sem
  PIN, também no modo Banca, D-32). Estorno devolve o estoque ao mesmo local.

### 7.4 Estoque
- Vender exige saldo ≥ qty no local do aparelho (local da feira; sem feira, o Ateliê). Sem saldo: card desabilitado;
  aviso "Sem saldo. Vender mesmo assim?" com Sim/Não, em qualquer aparelho (D-26); o "Sim" vira um sinal explícito
  no caso de uso e a movimentação `sale` sai com motivo "Vendido sem saldo", que marca a **divergência** no
  fechamento. Também no **modo Banca** o "Sim" basta, sem PIN (D-32).
- Kit: disponível = min(⌊saldo / qty⌋) dos componentes; baixa cada componente; preço rateado proporcional ao preço
  cheio, centavos que sobram no primeiro item; soma rateada = preço do kit (testar com 3 itens e preço indivisível).
- Ajuste e perda exigem motivo. Transferência: qty > 0 e ≤ saldo da origem, par de movimentações na mesma transação.

### 7.5 Feira
Abrir (cria evento + local + alocação a partir do Ateliê) → durante (total, por forma de pagamento, top 5, Pix a
conferir) → fechar (levado, vendido, estornado, sobra por SKU, faturamento, CMV = Σ custo snapshot, lucro bruto,
lucro líquido = bruto − banca − deslocamento, divergências; sobra volta ao Ateliê).

### 7.6 Pix estático (BR Code) — **fora da Fase 1** (D-24)
O app não gera QR Pix na Fase 1: o comprador paga para a chave da loja (placa impressa) e o app só registra. O
módulo `src/domain/pix.ts` (0.8) fica pronto e sem uso em tela; gerar o QR com valor é opcional na Fase 4.
TLV EMV: `00`=`01` · `01`=`11` (estático) · `26` = { `00`=`br.gov.bcb.pix`, `01`=chave } · `52`=`0000` · `53`=`986`
· `54`=valor com ponto e 2 casas (`37.50`) · `58`=`BR` · `59`=nome ≤ 25 sem acento · `60`=cidade ≤ 15 sem acento ·
`62` = { `05`=txid ≤ 25 `[A-Za-z0-9]`, usar o short_code sem hífen (`VA0042`); fallback configurável `***` } ·
`63`=CRC16 em 4 hex maiúsculos, calculado sobre o payload inteiro **incluindo** `6304`.
CRC16-CCITT-FALSE: polinômio `0x1021`, inicial `0xFFFF`, sem reflexão, sem XOR final, bytes UTF-8.
**Vetores:** `crc16("123456789")` = `29B1`; exemplo do manual do BR Code do Banco Central
`00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304`
→ `1D3D`.
O Pix nasce `pending_confirmation`; o app **nunca** afirma que o Pix foi recebido.

### 7.7 Exportação
CSV UTF-8 **com BOM**, `;`, decimal com vírgula sem "R$" e sem separador de milhar, data `dd/mm/aaaa` no fuso do
aparelho (abre direto no Excel pt-BR), colunas da aba "📈 Vendas" + `Obs.`:
`ID; Data; Entrada; Tipo; Cliente/Origem; Produto; Unidades; Forma de Pgmt.; Banco; Obs.` (D-33).
- Tipo = "Venda"; Cliente/Origem = nome da feira ou "Ateliê"; produtos concatenados com " + " (sem repetir).
- Formas como na planilha: "Dinheiro", "PIX", "Débito", "Crédito", "Outro" (sem parcelas no nome); `Obs.` leva as
  parcelas ("3x") e "Pix a conferir".
- **Venda dividida = uma linha por pagamento**: `V-A-0042/1`, `/2`…, com Entrada, Forma e Banco daquela parte;
  Produto e Unidades só na /1 e "-" nas outras (nunca " + " em Forma e Banco: quebra as somas da planilha).
- Vendas estornadas ficam de fora; texto que começa com `=`, `+`, `-` ou `@` ganha `'` na frente (só colunas de texto).
Mais um CSV por item (preço, desconto, total, custo e kit). Backup JSON de todas as tabelas + versão do schema (sem
`owner_pin_hash`), nome com a letra do aparelho + data e hora, em `Documents/MimooPDV/` (se o Android recusar, na
pasta do app), compartilhável pelo menu do Android; automático ao fechar a feira. Exportar some no modo Banca.

## 8. Identidade visual — "Kawaii Chunky"

Fofo, chunky, contorno preto grosso, roxo + rosa — o mesmo estilo do site. No PDV o estilo serve à velocidade.
Se o site tiver tokens oficiais (tema do Tailwind, fontes), **os do site vencem**: alinhe estes a eles. Nunca altere o
estilo do site por causa do app.

**Marca** (arquivos em `assets/brand/`):
| Arquivo | Uso |
|---|---|
| `logo-completo.png` (vaquinha + MIMOO LAB) | splash, "Sobre", cabeçalho do recibo |
| `logo-texto.png` (MIMOO LAB) | cabeçalho de fechamento/relatórios |
| `icone-piscando.png` (vaquinha piscando) | ícone do app, estados vazios, placeholder de produto sem foto, toast de sucesso |
Nunca distorcer ou recolorir. Ícone adaptativo do Android: vaquinha sobre branco, margem de segurança 18%. Gerar
versões WebP leves para uso no app.

**Cores** (alinhadas ao tema do site em `docs/referencia-site/`, D-16; os logos mantêm o roxo próprio deles):
| Token | Hex | Origem no site | Uso |
|---|---|---|---|
| roxo | `#7C3AED` | `mimoo.purple` | ação primária (Cobrar, Concluir), seleção, foco |
| roxo-escuro | `#6D28D9` | `mimoo.purple-dark` | pressionado; texto roxo sobre claro |
| roxo-claro | `#F3E8FF` | `mimoo.purple-soft` | fundo de item selecionado |
| rosa | `#FF85B2` | `mimoo.pink` | ação secundária, chips, destaques; sombra no tema Noite |
| rosa-claro | `#FFF0F6` | `mimoo.pink-light` | fundo da foto no card, fundo rosado |
| tinta | `#18181B` | `mimoo.dark` | contorno, texto, sombra dura |
| tinta-suave | `#52525B` | — | texto secundário sobre claro |
| papel | `#FFFFFF` | `mimoo.card` | superfícies, texto sobre roxo |
| cinza | `#E4E4E7` | — | esgotado, desabilitado |
| ok | `#34D399` | `mimoo.mint` | saldo ok, concluído (texto tinta) |
| alerta | `#FBBF24` | `mimoo.yellow` | estoque baixo (≤ 2), Pix pendente (texto tinta) |
| erro | `#FF6B6B` | — (o site não tem) | esgotado, erro, estorno (texto tinta) |
| claro | `#FAFAFE` | fundo do `body` | fundo do tema Padrão |
| noite | `#121019` | — | fundo do tema Noite |

Contraste (calculado pelo teste `src/styles/contrast.test.ts`, que falha abaixo de AA): branco sobre roxo 5,7:1 ✓;
**tinta sobre roxo 3,1:1 ✗ (não usar em texto)**; tinta sobre rosa 7,8:1, ok 9,2:1, alerta 10,6:1, erro 6,4:1.
Regra: **sobre roxo, texto branco; no resto, texto tinta**. Nunca texto rosa sobre branco (o site usa texto branco
sobre rosa em `btn-chunky-pink`, 2,3:1; o app não copia isso). Texto ≥ 4,5:1; contorno, foco e componentes ≥ 3:1
(WCAG 1.4.11).

**Tipografia** (local, offline — `@fontsource-variable/fredoka` e `@fontsource-variable/nunito`): Fredoka 600–700
para títulos, preços e números (total/troco 40–56 px, `tabular-nums`); Nunito 600–800 para texto (16–18 px, mínimo
14 px).

**Forma chunky:** borda 3 px tinta (4 px no tema Sol; o site usa 2 px, o app engrossa para ler sob sol); raio
20 px (cards/botões) e 14 px (chips/inputs); sombra **dura sem blur** `4px 4px 0` tinta (pequena `2px 2px 0`; rosa
no tema Noite); pressionado = `translate(3px,3px)` em 80 ms (só o transform anima) + sombra `1px 1px 0`. Grade de 4 px; gap da grade de produtos 12 px.

**Temas** (variáveis CSS em `[data-tema]` no `<html>`, troca com 1 toque): **Padrão** (fundo `#FAFAFE`, o do site), **Sol**
(fundo branco, borda 4 px, para luz forte), **Noite** (fundo `#121019`, cards claros, sombra e foco rosa, para salões escuros).

**Movimento:** só `transform`/`opacity`, 80–150 ms, `ease-out`; nada contínuo; respeitar `prefers-reduced-motion`;
vibração curta (impacto leve do `@capacitor/haptics`) ao adicionar item e concluir venda (desligável em Ajustes,
D-34).

**Ícones:** um conjunto de traço grosso arredondado, empacotado com import por ícone (Lucide ou Phosphor), traço
2,5 px, sempre com texto nas ações principais.

**Componentes base (`src/ui/`):** Button (primário/secundário/neutro/perigo) · IconButton · ProductTile (foto, nome
curto, chip de cor, preço, badge "restam N", contador) · ColorChip (1–3 faixas) · BottomSheet · Keypad · Toast (com
"Desfazer") · Badge · StatTile · EmptyState (vaquinha + frase) · SyncIndicator. Uma tela `/design` (`#/design`)
mostra todos nos três temas; existe só no `npm run dev` (`import.meta.env.DEV`), fora do build de produção e do APK.
O `ProductTile` recebe o preço como texto pronto (`priceLabel`): a formatação de `Cents` fica em `features/`.

**Tokens (Tailwind v4):** a fonte da verdade é `src/styles/tokens.css` (paleta em `@theme`, variáveis semânticas
por tema em `[data-tema]` — `fundo`, `texto`, `texto-suave`, `borda`, `sombra`, `foco`, `espessura-borda` — e as
utilidades `border-chunky`, `shadow-chunky`, `rounded-chunky`, `toque`, `pressiona`, `foco-chunky`). Alvos de toque
usam `toque` (`-webkit-tap-highlight-color: transparent`, `touch-action: manipulation`, `user-select: none`); a
imagem do tile tem `draggable={false}` e `pointer-events: none` (o toque longo abrirá o seletor de quantidade).

## 9. UX do PDV — rápido e fácil

Objetivo único: **vender rápido, sem errar, com fila**, num celular barato, com sol ou no escuro, sem internet.
Toda tela é julgada por: *quantos toques?* e *dá para usar com uma mão?*

**Navegação:** barra inferior fixa (64 px) — `Vender` · `Feira` · `Estoque` · `Mais`; em Vender, com item no
carrinho, a barra Cobrar fica no lugar dela (D-31) — (Mais: Catálogo, Preços e custos,
Relatórios, Ajustes, Backup, Sobre). Abre **direto em Vender**; sem login; logo por < 500 ms enquanto o SQLite abre.
**Modo Banca** (D-32, sem PIN): liga e desliga com 1 toque em Mais e continua ligado depois de reabrir o app; esconde
Preços e custos, CMV e lucro da feira, Entrada/Ajuste/Perda do Estoque, Importar catálogo, contas bancárias e
Exportar e backup (o backup automático ao fechar a feira continua, D-33). Vender, Desfazer, estorno, "vender mesmo assim", abrir/fechar feira e conferir Pix continuam iguais.

**Tela Vender:**
```
┌──────────────────────────────────────┐
│ Feira: AnimeCon · 12 vendas  ☀️ 🔄3  │ ← tema (1 toque) · pendências
│ [Todos][Brinquedos][Chaveiros][Música]│ ← chips de categoria
├──────────────────────────────────────┤
│ ┌───────────┐ ┌───────────┐          │
│ │  (foto)   │ │  (foto)   │ 2 colunas│
│ │ restam 3  │ │ esgotado  │          │
│ │ Estrela   │ │ Polvo     │          │
│ │ ◉ Silk Tri│ │ ◉ Matte   │          │
│ │ R$ 35,00 2│ │ R$ 25,00  │ ← contador no carrinho
│ └───────────┘ └───────────┘          │
├──────────────────────────────────────┤
│ 🛒 3 itens            [ Cobrar R$ 95 ]│ ← fixa, 64 px, roxo
└──────────────────────────────────────┘
```
- 1 toque no card = +1, só no toque completo (`click`), nunca no pointerdown: rolar a grade com o dedo no card não
  soma. Produto com várias variações com saldo → bottom sheet com botões grandes (chip de cor + tamanho + saldo);
  toque = +1 e fecha (se só uma ainda tem saldo, +1 direto nela). Toque longo (~450 ms, cancelado se o dedo mexer
  > 10 px ou a lista rolar; soltar depois dele não soma) = a mesma folha com − e + por variação.
- Ordem por `sort_order` (mais vendidos primeiro); busca só se o catálogo passar de 40 itens.
- Esgotado: cinza, e o toque abre o aviso "Vender mesmo assim?" (§7.4); sem preço: cinza e desabilitado; saldo ≤ 2:
  badge amarelo.
- Grade: 2 colunas em celular (≤ 430 px), 3 em celular grande/deitado, 4+ em tablet.

**Cobrança:**
```
Cobrar → [Dinheiro] [Pix] [Cartão] [Dividir]
 Dinheiro → teclado + R$10/20/50/100/200/exato → TROCO gigante → Concluir
 Pix      → conta que recebe → Concluir (fica "a conferir" até o fechamento)
 Cartão   → débito/crédito (+parcelas) + NSU opcional → Concluir
 Dividir  → somar formas até fechar o total
```
O app **não recebe nem gera pagamento** (D-24): registra forma, valor e conta bancária.
Meta: venda de 1 item sem variação, dinheiro exato = **4 toques**. Ao concluir: vibração, toast verde
"V-A-0042 · R$ 95,00 · Desfazer" (5 s), carrinho limpo, grade na mesma rolagem. Sem tela de sucesso.

**Feira:** abrir (dados + "Levar estoque" com +/− e "levar tudo") → painel do dia em cartões grandes → histórico →
fechar (contagem opcional da sobra, resumo, Exportar CSV, Backup, Sincronizar).
**Estoque:** produto → variações com saldo por local; entrada (no Ateliê), ajuste por contagem (digita o saldo
contado, grava a diferença), perda (até o saldo), com motivo; histórico por SKU (D-31). Transferir = alocação da
feira (1.8); entre aparelhos na Fase 3.
**Preços e custos** (só dono, `#/precos` em Mais; D-32): produto → variações com custo, preço e margem real (sem
preço primeiro); folha da variação com preço novo (linha nova em `price_list` valendo agora), "Usar sugerido", custo
aberto e "Editar custo" (peso em g, tempo em h, montagem em min, filamento); filamentos (preço por kg, cadastro) e
parâmetros (versão nova em `cost_settings`).

**Estados:** vazio = vaquinha + frase + ação; erro = frase humana + o que fazer; erro ao gravar venda é bloqueante.
Indicador de sync/backup sempre visível depois de conectar ao site (chip ☁ no cabeçalho de Vender: pendentes em
amarelo; vermelho com recusa, aparelho bloqueado ou backup > 24 h durante feira; 2.3). Textos curtos em pt-BR.

**Performance (aceite de toda tela):** feedback via CSS `:active` < 100 ms; carrinho em memória; concluir venda em
1 transação < 300 ms; imagens WebP 400×400 ≤ 40 KB com `width/height`, `loading="lazy"`; telas fora de Vender com
`React.lazy`; nada de lib de gráficos no bundle inicial; medir no aparelho real via `chrome://inspect`.
Acessibilidade: foco roxo 3 px, rótulos em todos os botões, "manter tela ligada" só em Vender,
`env(safe-area-inset-*)` em cabeçalho, barra e sheets.

## 10. Pagamentos

- O app **não recebe nem gera pagamento** (D-24): só registra a forma (dinheiro, Pix, cartão débito/crédito, outro),
  o valor e a conta bancária.
- **Pix** para a chave da loja (placa com QR estático **sem valor** impressa); nasce "a conferir" e a conferência é
  manual (app do banco ou extrato no fechamento), contra comprovante falso. QR com valor gerado no app: opcional na
  Fase 4 (seção 7.6).
- **Cartão:** maquininha avulsa com chip próprio (ex.: Point Smart 2, Ton T3 Smart, Moderninha Smart 2); o app só
  registra método, valor e NSU. "Cartão offline" nas maquininhas brasileiras **não é garantido** — não planejar o
  caixa contando com isso.
- **Dinheiro** com troco.
- Integração Mercado Pago (Point em modo PDV / QR) exige sistema e terminal online → adaptador opcional na Fase 4.
- Plano B: papel e caneta.

## 11. Sync com o site (Fase 2 — não implementar antes)

- Celular é dono das vendas/movimentações que criou; o servidor é dono de catálogo, preços, custos e aparelhos.
- Ordem: mutex → **push** do outbox em lotes (≤ 200) → **pull** paginado desde o checkpoint → aplicar em transação.
  Gatilhos: botão, abrir/fechar feira, voltar ao app com internet. Sem polling. Backoff 5 s/30 s/2 min/10 min.
- `POST /api/pos/sync/push`: `{device_id, ops:[{op_id, entity, entity_id, op, created_at, payload,
  base_server_updated_at?}]}` → `{accepted, duplicates, rejected:[{op_id, reason, retryable, fields?}],
  server_time}`. Idempotente por `op_id` (`processed_ops` UNIQUE). O cliente marca enviado só em accepted +
  duplicates. Lote até 200 operações **e 128 KB** (o cliente divide por bytes; acima disso, 413
  `payload_too_large`). Recusa só dado malformado; referência que ainda não chegou é retentável; fato offline
  que contraria o servidor (saldo negativo, segunda feira aberta, venda em feira fechada) entra e vira
  divergência (D-38).
- `GET /api/pos/sync/pull?checkpoint=&limit=500` → `{changes:{tabela:{upserted, deleted}}, checkpoint, has_more,
  server_time}`. Ordem (horário do servidor, tabela na ordem das dependências, id); checkpoint opaco, **nunca** o
  relógio do celular; só até 2 s atrás; sem eco dos eventos do próprio aparelho. Validar com Zod antes de aplicar.
- Auth: **token próprio por aparelho** (sem Sanctum, D-38), ganho no pareamento pelo QR
  (`POST /api/pos/devices/pair`); headers `Authorization: Bearer`, `X-Device-Id`, `X-App-Version`,
  `X-Schema-Version`. O token nunca vai para o backup JSON, o CSV nem log.
- Cadastro editado em dois lugares: o update leva `base_server_updated_at` (a versão do último pull); se outra
  origem gravou depois, `conflict` e vale a do servidor. Saldo negativo após o merge = **divergência** a
  resolver, não erro.
- Tabelas no MariaDB do site (2.1, D-37): `pos_*` + `pos_devices` (com `revoked_at`, `last_seen_at`, `app_version`,
  `schema_version`) + `pos_processed_ops` (`op_id` = id da linha do outbox). Os CHECKs do §6 viram validação do push.
- Os endpoints moram no **repositório do site** (M-105); o contrato é o `docs/api/pos-sync.yaml` (OpenAPI).
- Bloquear "limpar dados"/trocar aparelho com outbox pendente (2.5, D-41): tela **Trocar de celular**
  (`#/trocar-celular`); conectado, só apaga sem nada pendente; sem conexão, só com backup posterior à última
  operação e confirmado fora do celular; feira aberta e modo Banca bloqueiam; confirmação digitando APAGAR. O
  "Limpar armazenamento" do Android vira "Gerenciar espaço" (`manageSpaceActivity`) e abre a tela; backup automático
  do Android desligado (Google e Smart Switch não clonam o banco). Desinstalar não dá para bloquear. Celular novo com
  a mesma letra: o antigo entra inativo no pull, a numeração continua (maior da letra, pulando `short_code`
  existente) e o recém-conectado só vende depois do primeiro pull.
- **Cliente no app (2.3, D-39):** `src/application/sync/` (protocolo, casos de uso, mutex) + `src/infra/sync/`
  (`CapacitorHttp` nativo, fora do CORS do WebView; endereço fixo do build, o `api` do QR é ignorado). Um sync por
  vez, fila de no máximo 1 (`full` vence `push`). Push em lotes de até 200 operações e 120 KB (413 divide ao meio;
  uma operação sozinha grande demais é recusada no app). Pull: baixa todas as páginas e aplica numa transação com
  `defer_foreign_keys`; cadastro com operação pendente no outbox **não** é sobrescrito: a versão fica em
  `sync_deferred` e vale se o push for recusado (ex.: `conflict`), é descartada se for aceito. Gatilhos: botão,
  abrir/fechar feira, conectar e voltar ao app; **com feira aberta, voltar ao app faz só o push**; push que falha
  não deixa o pull rodar. Recusa retentável com mais de 10 tentativas aparece no app (e continua sendo tentada).
  401/403 param o sync automático até conectar de novo.
- **Painel no site (2.4, D-40, M-106):** grupo "Mimoo PDV" no Filament edita catálogo, custos e preços (preço e
  parâmetros de custo sempre em linha nova), gera o convite do celular (Aparelhos → Gerar convite) e bloqueia
  aparelho; feiras e vendas só leitura; "Vendas por canal" (Site, cada feira, Ateliê); divergências resolvidas com
  nota. Cadastro criado lá chega no pull com `device_id` = aparelho fixo **"Painel"** (letra **Z**, reservada).

## 12. Planilha atual (`MimooLab_Controle_Financeiro.xlsx`)

Abas úteis para importar: **📦 Catálogo** (ID, Produto, Categoria, Coleção, Materiais, Status, Nota), **💲
Precificação** (~30 produtos: material, peso g, impressão h, montagem min, componentes, margem), **⚙️ Configurações**
(kWh, consumo, hora de trabalho, ~59 filamentos com R$/kg, componentes, embalagens) e **Estoque** (produto + qtd).
A aba **📈 Vendas** define o formato de exportação. A aba Financeiro **não** entra no app.

Problemas encontrados (o importador deve tratar e o dono deve confirmar):
1. **Bug de referência relativa** na mão de obra: as fórmulas apontam para `'⚙️Configurações'!H10`, `H11`… em vez de
   `$H$9`; a maioria dos produtos ficou com mão de obra = 0.
2. O `XLOOKUP` de material só funciona se o texto for idêntico; "PLA Matte Bege - Elegoo" ≠ "PLA Matte - Bege" →
   só 2 produtos têm custo total calculado (Flor e Cobrinha, usados como vetores de teste). O importador gera um
   **mapa explícito material → filamento** para o dono aprovar.
3. A planilha não soma embalagem; o app soma.
4. Estoque está por produto, sem cor/material: na importação, cada produto vira uma variante padrão até o dono
   detalhar as variações.

A planilha fica em `data/privado/` (no `.gitignore` — tem dados financeiros); o importador lê dali e grava ali
`seed.json` e `pendencias.md`. O dono aprova dois mapas versionados (sem dinheiro): `data/mapa-materiais.json`
(texto do material → filamento) e `data/mapa-produtos.json` (linha da Precificação/Estoque → produto e tamanho;
produtos fora do Catálogo ganham código provisório). Retiradas pessoais (PF) e alimentação estão só na aba
Financeiro, que não é lida.

O `seed.json` entra no app pelo caso de uso `importSeed` (passo 1.3, D-23): em Ajustes, "Importar catálogo"
escolhe o arquivo, só com o catálogo vazio. No `npm run dev` o seed é importado sozinho a cada abertura (o privado,
se existir, ou o `data/seed-exemplo.json` fictício, versionado e usado também nos testes).

## 13. Fora de escopo (até decisão em contrário)

iOS · nota fiscal (confirmar com contador) · venda por encomenda (fica no site) · PWA como app principal · pagamento
integrado obrigatório · contas de usuário/login · analytics.
