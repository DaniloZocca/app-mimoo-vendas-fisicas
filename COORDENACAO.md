# COORDENAÇÃO — Mimoo PDV

Painel de controle do desenvolvimento. O Claude **lê este arquivo no início de toda sessão** e **atualiza** as seções
"Estado atual", checklists, "Perguntas em aberto", "Decisões" e "Diário" no fim de cada bloco de trabalho.
A especificação está em `CONTEXTO.md`.

---

## Estado atual

- **Fase:** 2 — Sync com o site (a Fase 1 espera só o roteiro no Poco M8 Pro de verdade)
- **Último passo concluído:** 2.6 (extra, pedido para a feira de 18/12) foto do produto (D-42): escolher foto em
  Preços e custos, WebP 400×400 só neste celular, foto no card de Vender. Antes: 2.5 Trocar de celular (D-41)
- **Próximo passo:** fechar a Fase 2 com o primeiro sync de verdade (critério "Pronto quando" abaixo) e conferir o
  2.5 no S24 e no Poco (roteiro `docs/ensaio-de-feira.md`). Em paralelo: deploy das M-103,
  M-105 e M-106 (backup pelo hPanel antes) e o primeiro sync de verdade no APK (sessão no Windows; o convite sai do
  painel em Aparelhos); o Zocca roda o roteiro `docs/ensaio-de-feira.md` no Poco M8 Pro real (vibração, bateria em
  1 h, Pix, CSV no Excel)
- **Bloqueios / aguardando o dono:** respostas P1, P3, P4, P7 e P8; resultado do ensaio no Poco M8 Pro

---

## Como trabalhamos (ciclo de cada tarefa)

1. **Ler** `COORDENACAO.md` (estado) e as seções do `CONTEXTO.md` ligadas à tarefa.
2. **Planejar** (modo Plan): listar arquivos que serão criados/alterados, testes que serão escritos e riscos. Esperar
   aprovação. Plano de um passo do roadmap, não da fase inteira.
3. **Testes primeiro** nas regras de negócio (o teste falha antes do código existir).
4. **Implementar** o mínimo para passar, no padrão de camadas do `CONTEXTO.md §5`.
5. **Verificar**: `npm run check` verde. Em tela nova: conferir no Browser pane em 360×800, nos temas Padrão, Sol e
   Noite, e contar os toques do fluxo.
6. **Revisar** o próprio diff contra a checklist "Revisão antes do commit" (abaixo). Pode usar `/code-review`.
7. **Commit** pequeno, Conventional Commits em pt-BR (`feat(venda): ...`, `fix(estoque): ...`, `test(...)`,
   `docs(...)`, `chore(...)`).
8. **Atualizar este arquivo**: marcar `[x]`, mover "Próximo passo", registrar decisões e uma linha no Diário.

Regras de coordenação:
- **Um passo por vez**, na ordem. Não adiantar trabalho de fase futura (nem "já que estou aqui").
- Dúvida de **negócio** (preço, regra, texto de tela, fluxo) → registrar em "Perguntas em aberto" e **perguntar**;
  não inventar.
- Dúvida **técnica** com mais de uma saída razoável → propor 2 opções com prós/contras e recomendar uma.
- Decisão nova de arquitetura, biblioteca ou versão → registrar em "Decisões" **antes** do código.
- Se algo do `CONTEXTO.md` estiver errado ou impossível, parar e avisar; corrigir o `CONTEXTO.md` junto com a mudança.
- Sessão longa ou troca de assunto → atualizar este arquivo e começar sessão nova (contexto limpo rende mais).

### Definição de pronto (todo passo)
- `npm run check` verde (typecheck + lint + format + testes), sem `.skip`/`.only`, sem `any` novo, sem `eslint-disable`
  sem justificativa.
- Regras de negócio com teste; vetores do `CONTEXTO.md §7` presentes literalmente nos testes.
- Nenhuma violação de camada; nenhuma rede no caminho da venda; dinheiro só em inteiros.
- Telas: tokens do design system, alvos ≥ 56 px, contraste AA nos 3 temas, safe areas, textos em pt-BR.
- `CONTEXTO.md` e `COORDENACAO.md` atualizados se algo mudou.

### Revisão antes do commit
- [ ] O diff faz só o que o passo pede?
- [ ] Algum `Date.now()`, `new Date()`, `Math.random()`, `fetch`, float de dinheiro ou SQL concatenado?
- [ ] `UPDATE`/`DELETE` em tabela de evento?
- [ ] Escrita de negócio fora de transação ou fora de caso de uso?
- [ ] Cor hex solta, sombra com blur, animação pesada, lib nova não registrada em "Decisões"?
- [ ] Algum segredo (`.env`, keystore, chave Pix real) no diff?

---

## Roadmap

### Fase 0 — Fundamentos (sem telas de negócio)
- [x] 0.1 Scaffold: Vite + React 19 + TypeScript 6.0.x strict (`noUncheckedIndexedAccess`) + Tailwind v4
      (`@tailwindcss/vite`), alias `@/`, `base: './'`, `server.host: true`. Scripts **cross-platform** (Windows):
      `dev`, `build`, `typecheck`, `lint`, `format`, `format:check`, `test`, `check`. Versões exatas;
      `package-lock.json` versionado. `.gitignore` (node_modules, dist, builds Android, `.env*` exceto
      `.env.example`, keystores, **`data/privado/`**, `CLAUDE.local.md`), `.gitattributes` (LF), `.editorconfig`,
      `.nvmrc` (24), `.env.example`.
      *Feito:* o `check` ainda é `typecheck && format:check && test` (sem lint) e o `test` usa `--passWithNoTests`.
- [x] 0.2 ESLint flat config (`typescript-eslint` strict type-checked, react-hooks) com **fronteiras de camada** +
      Prettier.
      *Feito:* `eslint.config.js` com `no-restricted-imports` por camada (pega `@/x` e `../x`), `fetch` só em
      `src/infra/sync/`, `Date.now()`/`new Date()`/`Date()`/`Math.random()` proibidos em `src/domain/` e testes;
      `eslint.config.test.ts` cobre cada regra; `check` = `typecheck && lint && format:check && test`; `.npmrc` com
      `engine-strict=true`.
- [x] 0.3 Pastas `src/{domain,application,infra,features,ui,app,styles}` com um README de 3 linhas em cada.
      *Feito:* cada README diz o que fica na pasta e o que ela pode ou não importar (CONTEXTO §5). `App.tsx` e
      `main.tsx` seguem na raiz de `src/` até o 1.2 montar o composition root em `src/app/`.
- [x] 0.4 Design system: tokens, fontes locais, temas Padrão/Sol/Noite, `Button`, `ColorChip`, `ProductTile`, tela
      `/design` (dev) com tudo nos 3 temas. Logos de `assets/brand/` convertidos para WebP leve.
      *Feito:* cores e fontes alinhadas ao tema do site (D-16); `src/styles/tokens.css` com temas em `[data-tema]`;
      `ProductTile` com saldo sempre visível ("restam N" neutro, amarelo ≤ 2, "esgotado"), preço como `priceLabel`;
      `/design` em `#/design` com `React.lazy`; teste de contraste (texto ≥ 4,5:1, UI ≥ 3:1) nos 3 temas; WebP de
      15–29 KB. JS inicial 70 KB gzip.
      *Feito depois do 0.9:* a `/design` existe só no `npm run dev` (`import.meta.env.DEV` no `App.tsx`); o build de
      produção e o APK não têm a tela, o chunk dela nem o botão. JS inicial 68,7 KB gzip.
- [x] 0.5 Domínio `money` (§7.1).
      *Feito:* `src/domain/money.ts` com `Cents`, `Micro` e `BasisPoints` branded (só inteiros seguros, nunca
      `-0`), `parseCents` (pt-BR e ponto decimal), `centsFromSheet`/`microFromSheet` (half-up sobre o texto que o
      número mostra, sem conta em float), `microToCents` half-up simétrico com divisão inteira exata, aritmética que
      falha no estouro e `formatBRL` feito à mão (NBSP igual ao Intl, sem depender do ICU do WebView). Testes
      escritos antes, com os vetores do §7.1 literais. `test` sem `--passWithNoTests`; `check` roda
      `test:coverage`, que exige 100% de ramos, linhas, funções e comandos em `src/domain/` (D-17).
- [x] 0.6 Domínio `cost` (§7.2 — vetores Flor e Cobrinha).
      *Feito:* `src/domain/cost.ts` com `filamentCost`, `energyCost`, `assemblyCost`, `componentsCost`, `unitCost`
      (parcelas + total em `Micro`), `suggestedPrice` (um único half-up de micro × fator direto para centavos) e
      `realMarginBp` (margem real sobre o custo, half-up simétrico; custo zero → `null`). Divisões inteiras pelo resto
      exato, entradas negativas/fracionárias e estouro viram `RangeError`. Flor (1.239.360) e Cobrinha (3.981.210)
      literais nos testes, escritos antes do código.
- [x] 0.7 Domínio `stock` (saldo, transferência, kit e rateio — §7.3–7.4).
      *Feito:* `src/domain/stock.ts` só calcula e monta rascunhos de movimentação (`StockMovementDraft`, qty com
      sinal); id, data, aparelho e gravação ficam no caso de uso. Saldo = soma por variação + local; venda exige
      saldo ≥ qty e "vender mesmo assim" marca divergência (só o dono até a D-26); estorno gera `sale_void` no mesmo local;
      ajuste (qty ≠ 0) e perda exigem motivo; transferência (`allocate`/`return`) recusa qty ≤ 0, qty > saldo e
      origem = destino, e gera o par com o mesmo `refId`; kit: disponível = min(⌊saldo/qty⌋), saldo negativo
      conta 0; rateio proporcional a preço cheio × qty, arredondado para baixo, sobra no primeiro item (vetores
      1000 em 3 × 500 → 334/333/333 e 2500 em 1000/1500/2000 → 556/833/1111). Erros de regra que a tela mostra
      voltam como `{ ok: false, error }`; entrada impossível lança `RangeError`.
- [x] 0.8 Domínio `pix` (BR Code + CRC16 — §7.6).
      *Feito:* `src/domain/pix.ts` com `crc16` (CCITT-FALSE sobre UTF-8), `buildPixPayload` (TLV na ordem do §7.6,
      campo 54 opcional para a placa sem valor, txid `***` por padrão), `formatPixAmount` só com inteiros,
      `pixText` (tira acento, só ASCII, corta em 25/15) e `txidFromShortCode` (`VA-0042` → `VA0042`). Vetores
      `29B1` e `1D3D` literais nos testes; chave de teste é a do manual do Banco Central (a real depende da P4).
- [x] 0.9 Capacitor 8.x: appId `br.com.mimoolab.pdv`, nome "Mimoo PDV", Android, ícone e splash da marca, safe areas.
      APK debug abre a tela `/design` no celular.
      *Feito:* Capacitor 8.6.3 (D-20), `capacitor.config.ts` sem `server.url` (abre o `dist/` local), `android/`
      versionado (minSdk 24, compile/target 36, Gradle 8.14.3). Ícone adaptativo (vaquinha piscando sobre roxo) e
      splash (logo completo, claro e Noite) gerados uma vez; receita em `assets/brand/README.md`. Safe areas pelo
      SystemBars do Capacitor (`insetsHandling: 'css'`): `--safe-top|right|bottom|left` e `pb-safe` em
      `index.css`; `applyTheme` troca a cor dos ícones das barras (escuros em Padrão/Sol, claros em Noite).
      Scripts `android:sync` e `android:run`. APK debug instalado num Galaxy S24 Ultra (Android 16, API 36):
      `/design` abre, nada sob a barra de status nem sob a navegação, nos 3 temas.
      *Pendente:* testar num Android de entrada (P6) e no Android 7–11 (splash com logo); `npm audit` acusa o `tar`
      7.5.24 que vem do `@capacitor/cli` (só dev, extrai os modelos do próprio Capacitor; a correção é o `tar` 8,
      fora da faixa `^7.5.3` do CLI). Rever quando sair um 8.x do CLI.
- [x] 0.10 Importador da planilha (`scripts/`, Node + Zod) lendo `data/privado/*.xlsx` → seed do schema novo +
      `data/mapa-materiais.json` proposto + lista de pendências para o dono.
      *Feito:* `npm run importar:planilha` (`scripts/importar-planilha/`) lê só Catálogo, Precificação, Estoque e
      Configurações; Vendas, Financeiro (retiradas PF, alimentação), Orçamento e Dashboard ficam de fora por
      construção. Leitor de .xlsx próprio que mantém os números como texto (D-18); custos com o domínio `cost`
      (Flor 1.239.360 e Cobrinha 3.981.210 batem). Gera `data/privado/seed.json` (validado com Zod) e
      `data/privado/pendencias.md`. Propostas versionadas, sem valores em dinheiro: `data/mapa-materiais.json` (P2) e
      `data/mapa-produtos.json` (linhas da Precificação/Estoque → produto do Catálogo ou novo com código
      provisório). Mapas aprovados pelo dono em 2026-12-03 (ajustes de produtos e valores ficam para o app).
- [x] 0.11 CI no GitHub Actions: `npm ci` + `npm run check` em push/PR.
      *Feito:* `.github/workflows/ci.yml` (D-19) roda `npm ci`, `npm run check` e `npm run build` no Ubuntu e no
      Windows, em todo PR, push no `master` e manualmente. Node do `.nvmrc`, cache do npm, actions fixadas por hash,
      permissão só de leitura, cancela execução antiga do mesmo PR, limite de 15 min.

**Pronto quando:** CI verde; 100% dos ramos de `src/domain/` testados; Flor e Cobrinha batem com a planilha; APK
debug abre no celular; mapa de materiais **aprovado pelo dono**.

### Fase 1 — MVP offline, 1 celular
- [x] 1.1 Interface `Db` + adaptador `better-sqlite3` (testes) + `@capacitor-community/sqlite` (Android) + adaptador
      web só para dev; migrations v1 com teste v1→vN.
      *Feito:* porta `src/application/ports/Db.ts` (§5, parâmetros `string | number | null`). Em `src/infra/db/`, um
      núcleo comum (`serialDb.ts`) põe toda operação numa fila: a de fora espera a transação acabar, o `tx` passa
      direto, transação aninhada e `tx` usado depois do fim dão erro, e uma operação presa na fila mais de 5 s com
      uma transação aberta vira `QueueTimeoutError` ("use o tx recebido por fn") em vez de travar (`null` desliga).
      Adaptadores: `better-sqlite3` (testes), `sql.js` em memória (dev web e E2E, carregado com `import()`; WASM de
      340 KB gzip fora do JS inicial, conferido num build de teste no Chromium) e Capacitor, que abre a transação
      com `beginTransaction`/`commit`/`rollback` do plugin e passa `transaction = false` em todo comando. Os três
      ligam `PRAGMA foreign_keys = ON` ao abrir. Migration v1 (`migrations/0001_initial.ts`) com todas as tabelas
      do §6, `STRICT`, `CHECK`s de negócio, índices e gatilhos append-only; runner `migrate.ts` (uma transação
      por versão, recusa banco mais novo que o app). Testes nos três adaptadores (o do Capacitor sobre um plugin
      falso em better-sqlite3 que imita o padrão `transaction = true` e a divisão de script do Android): contrato,
      fila travada, v0→v1→vN, rodar duas vezes, falha no meio, gatilhos e restrições; hash SHA-256 congelado de
      cada migration. `cap sync` registrou o plugin no `android/`. Ainda não ligado no app (1.2).
      *Pendente:* build do APK com o plugin e teste no celular quando o 1.2 ligar o banco (sessão no Windows);
      `npm ci` no Windows para confirmar o binário do better-sqlite3 (o CI também roda no Windows).
      *Para o 1.3:* carregar o seed automaticamente no dev web (o sql.js em memória perde tudo ao recarregar).
- [x] 1.2 Portas e composition root (`Clock`, `IdGen` ULID, repositórios, `Outbox` que só grava).
      *Feito:* `src/domain/ulid.ts` (D-22) monotônico, com o vetor `01ARYZ6S41` da especificação, estouro da parte
      aleatória no mesmo ms e relógio voltando para trás testados (100% de ramos). Portas `Clock`, `IdGen`,
      `Outbox` (`OutboxOp` com payload JSON), `SettingsRepo` e `DeviceRepo`; dublês `ManualClock` e
      `SequentialIdGen` em `src/application/testing/`. Infra: `systemClock`, `createUlidIdGen` (Clock +
      `crypto.getRandomValues`), `SqlSettingsRepo`, `SqlDeviceRepo` e `SqlOutbox` (só grava, no `tx` do caso de uso).
      Caso de uso `ensureDevice`: na primeira abertura grava `settings.device_id` e a linha em `devices` (letra A,
      dono, `last_sale_seq` 0) na mesma transação; nas seguintes só lê, e `device_id` sem linha em `devices` é erro.
      Composition root em `src/app/` (`main.tsx` e `App.tsx` saíram da raiz): `openDatabase` escolhe o SQLite
      nativo no Android ou o sql.js em memória no navegador, os dois por `import()` (no APK o chunk do sql.js e o
      WASM nunca são carregados); `createServices` roda as migrations, garante o aparelho e monta as portas; telas
      "Abrindo o banco…" e de erro com "Tentar de novo". A tela provisória mostra "Banco pronto · versão 1". JS
      inicial 78 KB gzip. Catálogo, estoque e vendas ganham repositório junto dos casos de uso (1.3 e 1.4).
      *Conferido no S24 Ultra (2026-12-03):* "Banco pronto" e o mesmo aparelho depois de fechar e reabrir.
      Notas do teste: o plugin de SQLite gera muito log (desligar no build release); o Capacitor loga "Error
      injecting safe area CSS" 3 vezes ao abrir, inofensivo; no Windows o `adb` só achou o celular com
      `ADB_LIBUSB=0`.
- [x] 1.3 Seed: importar o catálogo aprovado (script + botão em Ajustes).
      *Feito:* o schema Zod do seed virou contrato do app (`src/application/catalog/seedSchema.ts`, o importador
      da planilha reexporta), agora conferindo chaves repetidas e ligações (produto, filamento, material,
      componente, SKU do estoque). Caso de uso `importSeed` (D-23): uma transação grava materiais, filamentos,
      componentes com custo, `cost_settings` vigente desde agora, produtos, variantes, componentes da variante,
      preços (só onde o seed tem), o Ateliê (se não existir) e um `production_in` por saldo (`ref_type`
      `seed_import`), tudo no outbox; recusa se já houver produto. Portas `CatalogRepo` e `StockRepo` com SQL em
      `src/infra/repos/`. Dev web: `npm run dev` importa sozinho a cada abertura o `data/privado/seed.json` (se
      existir) ou o `data/seed-exemplo.json` fictício; nada disso entra no build. Tela `#/ajustes` (lazy) com
      "Importar catálogo" pelo seletor de arquivo; a tela inicial mostra o total de produtos. O Zod vai junto
      do caso de uso por `import()`: JS inicial 79 KB gzip.
      *Conferido no emulador (Pixel 7, API 36, 2026-12-03):* seletor de arquivo do Android abre, o seed de exemplo
      importa (6 produtos, 8 variações, 49 unidades) e continua lá depois de forçar parada e reabrir; logcat sem
      erro do Capacitor nem do SQLite.
      *Pendente:* importar o `seed.json` real (da planilha) no celular.
- [x] 1.4 Caso de uso `registrarVenda` (transação única, snapshot, short_code, movimentações, outbox) + integração.
      *Feito:* domínio `src/domain/sale.ts` (testes primeiro, 100% de ramos): totais do §7.3, `kitSaleLines` (rateio
      do §7.4 como desconto do item de kit, separado do desconto concedido pelo `bundle_id`), `checkPayments` (soma
      = total, troco, débito/crédito, parcelas só no crédito, Pix `pending_confirmation`) e `formatShortCode`
      (`V-A-0042`). `allocateKitPrice` ganhou `allocateKitPriceItems` (mesma conta, devolve item + parte). Caso de
      uso `src/application/sales/registerSale.ts` (D-25): numa transação lê aparelho, local (feira aberta ou
      Ateliê), custos vigentes, preço vigente e custo de cada variante, confere totais, pagamentos e saldo (somado
      por variante) e só então sobe `last_sale_seq` e grava venda, itens, pagamentos, movimentações e outbox.
      "Vender mesmo assim" é o sinal explícito do "Sim" no aviso, em qualquer aparelho (D-26). Porta `SalesRepo` e leituras
      novas em `CatalogRepo`, `StockRepo` e `DeviceRepo`. Migration v2 (`card_type`, D-24). `registerSale` no
      composition root (import estático, sem Zod). Testes de ponta a ponta nos três adaptadores: snapshot, outbox,
      sequência, dividido, total zero, 11 recusas sem gravar nada, divergência, kit, feira e falha no meio que
      desfaz tudo sem gastar número. JS inicial 83 KB gzip. Sem tela nova (a venda aparece no 1.5).
      *Pendente:* medir "concluir venda < 300 ms" no celular quando a tela existir (1.5/1.6).
- [x] 1.5 Tela **Vender**: grade, filtros, sheet de variação, carrinho, barra "Cobrar".
      *Feito:* o app abre direto em Vender (`src/features/sell/`); a tela provisória saiu e "Banco pronto", aparelho
      e o botão da `/design` (só dev) foram para "Sobre este aparelho" em Ajustes. Leitura pelo caso de uso
      `loadSellGrid` (2 consultas: variantes ativas com preço vigente + saldos do Ateliê num `GROUP BY`; portas
      `CatalogRepo.listSellableVariants` e `StockRepo.balancesAt`), com TanStack Query (D-27). Cabeçalho com o
      local ("Ateliê" até o 1.8), tema com 1 toque (Padrão → Sol → Noite, salvo em `settings.theme` e aplicado na
      abertura) e "Mais" (Ajustes). Chips de categoria; busca só com mais de 40 produtos; grade 2/3/4/5 colunas.
      Toque: `click` completo soma +1; toque longo de 450 ms cancelado por movimento > 10 px, rolagem ou
      `pointercancel`, e o click ao soltar depois dele é ignorado (`src/ui/press.ts`, testado). Uma variação com
      preço: +1 direto; várias: folha de variação (se só uma ainda tem saldo, +1 nela); toque longo: a mesma folha
      com − e +. Sem saldo (esgotado ou carrinho no limite): aviso "Sem saldo. Vender mesmo assim?" Sim/Não
      (D-26); o Sim marca o carrinho e a venda vai com `sellAnyway`. Sem preço: card cinza desabilitado. Carrinho
      em funções puras (`cart.ts`, testes primeiro) num store Zustand; cada card lê só a quantidade do próprio
      produto (seletor) e o React Compiler está ligado (D-27). Folha do carrinho com − e +, desconto por item e na
      venda (motivo opcional). Barra fixa (64 px, safe area) com o total e **Cobrar**, que abre a primeira peça da
      tela de pagamento: Dinheiro → valor exato → Concluir (venda de total zero conclui sem pagamento). Erro ao
      gravar fica na folha (bloqueante) com frase humana; sem saldo na hora de gravar oferece "Vender mesmo
      assim". Depois de concluir: carrinho limpo, toast verde "V-A-0001 · R$ 15,00" por 5 s e a grade na mesma
      rolagem (não desmonta; a leitura é invalidada e troca só os números). Componentes novos em `src/ui/`:
      `BottomSheet`, `Toast`, `CategoryChips`, `usePress`; `ProductTile` com toque longo e `noPrice` (esgotado
      continua tocável). Conferido no Chromium em 360×800 nos 3 temas: **4 toques** (card → Cobrar → Dinheiro →
      Concluir), 85 ms do Concluir ao toast no dev, arrastar com o dedo no card não soma, toque longo abre a folha
      e não soma, rolagem igual antes e depois da venda. JS inicial 106 KB gzip (era 83).
      *Pendente:* conferir no emulador/celular e medir "concluir < 300 ms" num Android de entrada (P6); vibração ao
      somar e concluir (§8) fica para o 1.12 junto do ajuste de desligar; kits na grade quando o 1.10 permitir
      criar kits (o seed não tem); o "Desfazer" do toast é o 1.7.
      *Revisão do PR #17 (pedidos do Zocca):* ColorChip sem círculo quando a variante não tem cor; mapa nome da
      cor → swatch proposto em `data/mapa-cores.json` (38 cores do mapa de materiais, `"aprovado": false`; P7);
      card com faixa de foto de 64 px e "desde" na linha do preço: **6 cards inteiros acima da barra** em 360×800
      nos 3 temas, mesmo com nomes de 2 linhas; no carrinho, desconto do item e da venda recolhidos atrás de
      "Desconto"; botão "Tema: Padrão" (`Button` ganhou o tamanho `compact`, 56 px). Bug achado na conferência:
      soltar o dedo depois do toque longo fechava a folha recém-aberta (click no fundo); o fundo agora só fecha com
      toque que começou nele (`src/ui/backdrop.ts`, com teste).
- [x] 1.6 Pagamento (só registro, D-24): dinheiro com troco, Pix (conta, nasce "a conferir"), cartão débito/crédito
      (+parcelas, NSU), outro, dividir. Sem QR Pix.
      *Feito:* a folha Cobrar (`src/features/payment/ChargeSheet.tsx`) tem Dinheiro, Pix, Cartão, Outro e Dividir.
      Dinheiro já entra em "Exato" (continua **4 toques**); notas R$ 10/20/50/100/200 só acima do valor e "Outro
      valor" com teclado; **troco** em Fredoka 56 px. Pix: conta pré-marcada e o aviso "fica a conferir até o
      fechamento" (nunca "recebido"). Cartão: Débito ou Crédito sem padrão (para não gravar errado), conta, parcelas
      com − e + só no crédito (à vista a 12x) e NSU opcional. Outro: conta, se houver. Dividir: escolhe a forma, o
      teclado vem com o que falta, "Adicionar" no pé da folha, lista com ✕ e "Falta R$ X" até "Total fechado".
      Teclado próprio estilo maquininha com ⌫ e Limpar (`src/ui/MoneyKeypad.tsx`). Lógica pura com testes primeiro
      (`paymentDraft.ts`). **À prova de toque duplo** (pedido do dono): o id da venda é gerado quando a folha abre, o
      Concluir trava no primeiro toque (ref síncrona) e o `registerSale` recusa id repetido
      (`sale_already_registered`, sem gravar nada; testado em sequência e com dois envios ao mesmo tempo nos três
      adaptadores); a tela trata essa recusa como venda concluída. **Contas bancárias** (D-28): cadastro em Ajustes
      (nome + Pix/Cartão/Outro, desativar em vez de apagar), domínio `bankAccount.ts` (100% de ramos), casos de uso
      em `src/application/payment/`; o pagamento grava o nome da conta da hora; a última conta de cada forma fica em
      `settings` e continua pré-marcada depois de fechar o app. Toast com o troco ("V-A-0002 · R$ 15,00 · troco
      R$ 5,00"). Conferido no Chromium em 360×800 nos 3 temas: dinheiro exato **4 toques**, Pix com conta
      pré-marcada 4, débito 5; duplo clique no Concluir grava uma venda só. JS inicial 112 KB gzip (era 106).
      *Conferido no emulador (Pixel 7, API 36, 2026-12-03):* conta salva, dinheiro exato em 4 toques, troco, Pix
      com a conta marcada e `pending_confirmation` no banco, crédito 2x; depois de forçar parada e reabrir, estoque,
      sequência (V-A-0005) e a conta pré-marcada continuam; venda num único begin/commit; nada sob as barras do
      sistema. Ajustes depois do teste: − e + das parcelas com 56 px e "à vista" sem quebrar linha; folga na rolagem
      das folhas para a sombra dura não ser cortada à direita; botão Editar da conta afastado da borda.
      *Pendente:* repetir a memória da última conta com 2 contas cadastradas; bandeira do cartão (`card_brand`) sem
      campo na tela (coluna mantida); no card do 1.5 o selo "restam N" encosta na borda de cima quando o contador
      do carrinho aparece; desligar o log verbose do plugin de SQLite no release (já anotado no 1.2).
- [x] 1.7 Desfazer (5 s) + histórico + estorno com motivo.
      *Feito:* domínio `saleVoid` (motivo obrigatório até 120 caracteres, "Desfeita pelo operador", Pix de venda
      estornada fora do "a conferir") e `localTime` (dia e hora no fuso do aparelho); `Clock.offsetMinutesAt`.
      Caso de uso `voidSale` numa transação, só INSERT: `sale_voids` + movimentações `sale_void` montadas do
      livro-razão da própria venda (devolve ao mesmo local, inclusive venda sem saldo e componentes de kit) +
      outbox; venda inexistente, já estornada (toque duplo) e motivo inválido são recusados sem gravar.
      `sale_voids.sale_id` já era `UNIQUE` desde a v1 (teste novo confirma a recusa no banco), sem migration.
      Telas: toast com **Desfazer** (56 px, 5 s; o carrinho volta só se o atual estiver vazio, senão "V-A-0042
      desfeita (carrinho atual mantido)"); contador "N vendas ›" no topo de Vender abre `#/vendas` (lazy): vendas
      do dia local, dia anterior/próximo, total, Pix a conferir e estornadas; detalhe com itens, pagamentos e
      Estornar com motivo pronto ou "Outro". Conferido no Chromium em 360×800 nos 3 temas: Desfazer = **1 toque**,
      estorno pelo histórico = **4 toques** (contador → venda → motivo → Estornar). JS inicial 115 KB gzip (era 112).
      De carona (commits separados): selo "restam N" com folga quando aparece o contador do carrinho; memória da
      última conta repetida no navegador com 2 contas (Pix e Cartão separados, troca certa).
      *Pendente:* conferir no emulador (Desfazer, estorno, contador e a última conta com 2 contas depois de
      reabrir o app); estorno sem PIN também no modo Banca (D-32); o fechamento (1.8) tira as estornadas do
      esperado em caixa; o CSV (1.11) usa `localParts` para a data (mesmo critério do histórico).
- [x] 1.8 **Feira**: abrir, levar estoque, painel do dia, fechar (resumo, divergências, sobra volta ao Ateliê).
      *Feito:* domínio `fair.ts` com testes primeiro (dados da abertura, resumo por SKU a partir do livro-razão
      do local da feira, contagem no fechamento, faturamento e CMV só de vendas não estornadas com half-up só na
      soma, lucro bruto e líquido, soma por forma, caixa esperado = dinheiro + fundo de troco, top 5). Migration
      v3 (D-30): uma feira aberta por vez (regra **local do aparelho**, revisar na Fase 2/3) e
      `cash_entries.event_id`. Casos de uso em `src/application/fair/`, cada um numa transação, só INSERT no
      livro-razão + outbox: `openFair` (feira + local + fundo de troco + alocação), `takeStock` ("Levar mais"),
      `confirmPix` (`payment_confirmations`) e `closeFair` (contagem → ajuste "Contagem no fechamento", sobra
      contada volta ao Ateliê, `events.status = 'closed'` com outbox `update`). 36 testes de ponta a ponta nos três
      adaptadores. Vender: com feira aberta a grade e a baixa usam o local dela; **chip-botão** do local ("Ateliê ▸"
      / "Feira: AnimeCon ▸", pedido do dono) ao lado dos chips de categoria abre `#/feira` (lazy). Feira: abrir em 2
      passos (dados com hoje por padrão → Levar estoque com − e + e "Levar tudo"); painel com **hoje e feira toda**
      lado a lado, Pix a conferir com "Conferir" (1 toque), por forma de pagamento, mais vendidos, Vendas › e Levar
      mais; Fechar feira: antes do último dia pergunta "A feira vai até dd/mm. Fechar mesmo assim?", a **contagem
      vem preenchida com a sobra esperada** (só − e + onde difere; "Tudo confere" ou "Seguir com N diferenças"),
      o resumo mostra resultado, caixa, divergências e o aviso de que as taxas da maquininha ainda não entram
      (P8); feiras fechadas em `#/feira/<id>` a partir de "Feiras anteriores". Conferido no Chromium em 360×800 nos
      3 temas: abrir = **5 toques** fora a digitação (chip → Abrir feira → Escolher o estoque → Levar tudo → Abrir
      feira), fechar = **3 toques** com "Tudo confere" (4 antes do último dia), conferir Pix = 1. JS inicial 121 KB
      gzip (era 115). Capturas em `passo-1.8/` dos arquivos do projeto.
      *Conferido no emulador (Pixel 7, API 36, 2026-12-06):* abrir com fundo de troco e Levar tudo, chip "Feira: …",
      vendas em dinheiro (4 toques), Pix e cartão na feira, Desfazer (1 toque) e estorno pelo histórico (4); depois de
      forçar parada e reabrir, contador, histórico, feira aberta e a **última conta de Pix e de Cartão com 2 contas**
      continuam certos (fecha o pendente do 1.7); painel, Conferir Pix, aviso antes do último dia, contagem com 1
      diferença, resumo (CMV e lucro batem) e saldo de volta no Ateliê; nada sob as barras do sistema, logcat sem
      erros, grade pronta em 1,4–1,7 s a frio. Ajustes depois do teste: a linha do aviso da folha Cobrar ("Escolha
      débito ou crédito") fica reservada para o conteúdo não pular e o toque seguinte não cair na conta errada;
      toast "Feira … aberta" sem repetir "Feira"; folga no fim do painel para o toast não cobrir os botões; espaço
      para o leitor de tela no resumo. O Desfazer sumiu antes de ~3 s numa tentativa: o prazo no código é 5 s (a
      conferir no celular de entrada).
      *Pendente:* taxas da maquininha no lucro líquido quando a P8 for respondida;
      exportar/backup no fechamento é o 1.11; o "Sim" de fechar antes do fim e o estorno ficam sem PIN no modo Banca
      (D-32); barra inferior Vender · Feira · Estoque · Mais a decidir no 1.9.
- [x] 1.9 **Estoque**: entrada de produção, ajuste, perda, histórico por SKU.
      *Feito:* domínio `planProduction`, `planCountAdjust` (o dono digita o **saldo contado** e o app grava
      `contado − saldo`; igual ao saldo não grava) e `planLoss` (perda ≤ saldo do local), motivo obrigatório até 120
      caracteres, erros como `{ ok: false }` (testes primeiro, 100% de ramos). Casos de uso em
      `src/application/stock/` (D-31): `recordProduction` (sempre no Ateliê), `adjustStock` e `registerLoss` (Ateliê
      ou local da feira aberta; feira fechada recusa), cada um numa transação só com INSERT + outbox,
      `ref_type = 'stock_entry'`; leituras `loadStock` (saldo no Ateliê e na feira) e `loadSkuHistory` (todas as
      movimentações do SKU com local, motivo, dia/hora local, letra do aparelho e o código da venda em venda e
      estorno; porta `StockRepo.listVariantHistory`). Testes de ponta a ponta nos três adaptadores. Sem migration nem
      dependência. Tela `#/estoque` (lazy): chips de categoria, produto → variações com Ateliê e Feira; folha do SKU
      com saldos, Entrada de produção, Ajuste, Perda (motivos prontos Contagem / Erro de lançamento / Outro e
      Quebrou / Defeito / Sumiu / Outro; com feira aberta ajuste e perda começam na feira) e histórico.
      **Barra de abas** Vender · Feira · Estoque · Mais (decisão do dono): em Vender, com item no carrinho, a barra
      Cobrar fica no lugar dela (6 cards inteiros continuam); "Mais" = Ajustes; o botão "Mais" do cabeçalho de Vender
      saiu; "Abrir feira" e "Fechar feira" saíram da barra de baixo para o conteúdo da Feira. Conferido no Chromium em
      360×800 nos 3 temas: entrada de 1 peça = **4 toques** (Estoque → variação → Entrada de produção → Entrar),
      perda = 5 (… → Perda → motivo → Registrar), ajuste = 5 mais o número; Vender continua **4 toques**. De carona:
      botão Fechar da folha não encolhe com título longo. JS inicial 122 KB gzip (era 121). Capturas em `passo-1.9/`.
      *Pendente:* conferir no emulador; ~~esconder ajuste e perda no modo Banca~~ (feito no 1.10); transferir entre locais fora da
      feira fica para a Fase 3 (aparelhos).
- [x] 1.10 **Preços e custos** (dono) + **modo Banca** (sem PIN, decisão do dono, D-32).
      *Feito:* domínio `pricing.ts` com testes primeiro (100% de ramos): campos da tela ↔ inteiros do banco sem
      float (gramas → mg, horas com até 4 casas → segundos com ida e volta exata, kWh, consumo, hora de trabalho,
      margem em %), limites contra digitação absurda e estouro, ficha da variante (custo aberto, sugerido, margem
      real; Flor e Cobrinha nos testes) e "preço igual não grava". Casos de uso em `src/application/pricing/`, cada
      um numa transação com outbox: `setPrice` (linha nova em `price_list` valendo agora, nunca UPDATE),
      `updateVariantCost` (peso, tempo, montagem e filamento; cadastro com outbox `update`), `setFilamentPrice`
      (cadastro) e `saveCostSettings` (versão nova em `cost_settings`); leitura `loadPricing` em 4 consultas fixas.
      Porta `CatalogRepo` com `listPricingVariants`, `listVariantComponentCosts`, `listFilaments`, `findFilament`,
      `updateVariantCost` e `updateFilamentPrice`. Testes de ponta a ponta nos três adaptadores (snapshot da venda
      seguinte com o custo novo, a antiga sem mudar; recusas sem gravar). Sem migration nem dependência. Tela
      `#/precos` (lazy, em Mais): parâmetros numa linha, Parâmetros e Filamentos em folhas, produto → variações com
      custo, preço e margem (sem preço primeiro, em amarelo; abaixo do custo em vermelho); folha da variação com preço
      atual, preço novo, "Usar sugerido", custo aberto e "Editar custo". **Modo Banca** em `settings.banca_mode`
      (continua ligado depois de reabrir): liga e desliga com 1 toque em Mais; esconde Preços e custos (o endereço
      cai em Ajustes), CMV e lucro do resumo da feira, Entrada/Ajuste/Perda do Estoque (fica saldo e histórico),
      Importar catálogo e contas bancárias; "modo Banca" no contador de Vender. Conferido no Chromium em 360×800 nos
      3 temas: preço sugerido = **5 toques** (Mais → Preços e custos → variação → Usar sugerido → Salvar preço);
      Vender continua **4 toques**. JS inicial 125 KB gzip (era 122). Capturas em `passo-1.10/`.
      *Pendente:* conferir no emulador; kits, cadastro de produto/variação, cor do chip (P7) e foto ficam para um
      passo próprio (decisão do dono); custo dos componentes (peças extras) ainda sem tela; preço com o teclado de
      texto do Android (não o teclado da maquininha da Cobrar).
- [x] 1.11 Exportar CSV + backup JSON + compartilhar (D-33).
      *Feito:* domínio `exportCsv.ts` com testes primeiro (100% de ramos): CSV UTF-8 com BOM, `;`, CRLF, vírgula
      decimal sem "R$" e sem separador de milhar, dd/mm/aaaa; colunas da aba "📈 Vendas" + **Obs.** no fim
      (parcelas "3x" e "Pix a conferir"); formas como na planilha ("Dinheiro", "PIX", "Débito", "Crédito",
      "Outro", sem parcelas no nome); **venda dividida = uma linha por pagamento** (`V-A-0042/1`, `/2`…, Entrada,
      Forma e Banco da parte; Produto e Unidades só na /1 e "-" nas outras); Cliente/Origem = nome da feira ou
      "Ateliê"; texto que começa com = + - @ neutralizado com ' só nas colunas de texto; CSV por item com preço,
      desconto, total, custo (half-up só no fim) e kit. Vendas estornadas ficam fora dos dois CSVs. Casos de uso em
      `src/application/export/` (lidos numa transação, carregados por `import()`): `exportSalesCsv` (todas as
      vendas ou de uma feira), `backupNow` (todas as tabelas + versão do banco, **sem `owner_pin_hash`**, nome
      `mimoo-backup-A-aaaa-mm-dd-hhmm.json`; só depois de gravar marca `sync_state.last_backup_at`) e
      `loadBackupStatus`. Portas `ExportRepo` (SQL em `sqlExportRepo.ts`; nome de tabela só se veio do
      `sqlite_master`) e `FileExport`: no APK grava em `Documents/MimooPDV/` e, se o Android recusar, na pasta do
      app (pedido do dono), e abre o menu de compartilhar; no navegador, download. Plugins `@capacitor/filesystem`
      8.1.6 e `@capacitor/share` 8.0.3 (D-33), carregados no primeiro exportar; manifesto com
      `WRITE_EXTERNAL_STORAGE` até a API 29, `READ_EXTERNAL_STORAGE` até a 32 e `requestLegacyExternalStorage`
      (Android 10); `file_paths.xml` com a pasta do app. Telas: "Exportar e backup" em Mais (`#/exportar`, lazy;
      todas as vendas ou uma feira; Exportar CSV, Fazer backup e "Último backup hoje às 14:32"); o resumo da feira
      fechada ganhou os mesmos botões; **ao fechar a feira o backup é automático** (grava sem compartilhar, também
      no modo Banca) e o toast diz "· Backup salvo". No modo Banca a tela e os botões somem (custo e lucro). Testes
      de ponta a ponta nos três adaptadores (formato exato, dividido, estornada, escopo da feira, Pix conferido,
      backup sem o hash, falha ao gravar não marca backup). Conferido no Chromium em 360×800 nos 3 temas: exportar
      = **3 toques** (Mais → Exportar e backup → Exportar CSV de tudo); arquivo com BOM abre como esperado. JS
      inicial 125,5 KB gzip (era 125). Capturas em `passo-1.11/`.
      *Pendente:* conferir no emulador: Android ≤ 9 (pede permissão; negar cai na pasta do app), Android 10
      (legacy storage) e 11+ (Documents sem permissão), menu de compartilhar com 2 arquivos e o CSV aberto no Excel;
      restaurar backup fica fora (sem passo no roadmap); indicador de backup no cabeçalho (RF19) na Fase 2.
- [x] 1.12 Ajustes: tema, manter tela ligada, vibração (D-34). Contas bancárias já vinham do 1.6; chave Pix, nome e
      cidade ficam para a Fase 4, junto do QR Pix opcional (decisão do dono).
      *Feito:* seção **Tela e toque** em Ajustes, visível também no modo Banca: tema com 3 botões (Padrão, Sol,
      Noite; o botão de 1 toque no topo de Vender continua) e dois interruptores (`src/ui/Switch.tsx`, linha inteira
      é o alvo, estado escrito "Ligado"/"Desligado"). Preferências em `settings.keep_screen_on` e
      `settings.vibration` (`on`/`off`; ausente ou valor estranho = **ligado**), lidas na abertura; casos de uso e
      lógica em `src/application/device/preferences.ts` (testes primeiro), portas `Haptics` e `ScreenAwake`.
      **Tela ligada** só em Vender (com a folha Cobrar): plugin próprio `KeepAwakePlugin.java` registrado no
      `MainActivity`, que liga ou limpa a `FLAG_KEEP_SCREEN_ON` na thread de interface e a reaplica no `onResume`;
      no JS, `createScreenAwakeSync` só chama o plugin quando o desejado muda, limpa ao sair de Vender (e ao abrir o
      app fora dela), reaplica no `visibilitychange` e tenta de novo se a chamada falhar. **Vibração**: impacto
      leve do `@capacitor/haptics` 8.0.2 a cada +1 (card, folha de variação, carrinho, "Vender mesmo assim") e ao
      concluir a venda; erro do aparelho é ignorado; no navegador do dev o próprio plugin cai no
      `navigator.vibrate` (20 ms). Sem migration. Conferido no Chromium em 360×800 nos 3 temas: Vender continua
      **4 toques** e vibra 2 vezes (+1 e Concluir); desligada não vibra; trocar tema em Ajustes = 1 toque. JS inicial
      126,6 KB gzip (era 125,5). Capturas em `passo-1.12/`.
      *Pendente (sessão no Windows):* compilar o APK com o plugin próprio e o Haptics (o Java não foi compilado na
      nuvem, sem Android SDK); no celular, conferir que a tela não apaga em Vender, apaga normalmente em Feira,
      Estoque e Mais, continua ligada depois de ir ao segundo plano e voltar com Vender aberta, e que a vibração
      sente-se leve e some ao desligar.
- [x] 1.13 E2E Playwright: abrir feira → 3 vendas → estorno → fechar (D-35).
      *Feito:* `@playwright/test` 1.65.2, só Chromium (motor do WebView). O roteiro roda no **build de produção**
      feito no modo `e2e` (`npm run build:e2e` → `dist-e2e/`, servido pelo `vite preview`), que só acrescenta o
      catálogo de `data/seed-exemplo.json` (`src/app/e2eSeed.ts`, nunca o `data/privado/`); o build normal e o APK
      não têm o seed (conferido no `dist/`). `e2e/feira.spec.ts`, em 360×800, toque, pt-BR, fuso de São Paulo e
      relógio fixo pelo `page.clock` (sábado 12/12/2026 13:00): abre em Vender no Ateliê → abre a "Feira E2E" com
      banca R$ 30 e fundo de troco R$ 50, "Levar tudo" (49 peças) → venda 1 em dinheiro exato em **4 toques**
      contados → venda 2 com variação + 2º item, nota de R$ 100 e troco R$ 50 → venda 3 em Pix ("a conferir") →
      painel (hoje e feira toda R$ 85, caixa R$ 115) e "Conferir" com 1 toque → estorno da venda 2 pelo histórico
      ("Cliente desistiu"; saldo volta na grade) → fechar com "Tudo confere": faturamento R$ 35, banca, caixa
      esperado R$ 65, Pix R$ 20, estoque por SKU ("vendeu 1 · estornou 1"), 47 peças voltam → backup automático
      baixado (`mimoo-backup-A-2026-12-12-1300.json`, 3 vendas, 1 estorno, feira `closed`) → Vender de volta no
      Ateliê com a sobra. Em todo teste, `e2e/fixtures.ts` falha se alguma requisição sair do próprio app (regra 2)
      ou se o console/página registrar erro (só o `/favicon.ico` que o Chromium pede sozinho fica de fora).
      `npm run e2e` fica **fora** do `check` (não exige navegador instalado); o CI ganhou o job `e2e` (Ubuntu,
      `npx playwright install --with-deps chromium`, relatório e traces como artefato só quando falha). ESLint:
      `e2e/` segue a regra 5 dos testes (sem `new Date()`, `Date.now()`, `Math.random()`), com teste no
      `eslint.config.test.ts`. Roteiro leva ~6 s; passou 3 vezes seguidas (`--repeat-each 3`).
      *Pendente:* outros roteiros quando valer (modo Banca, exportar CSV, estoque e preços já têm testes de ponta a
      ponta no Vitest nos três bancos); rodar `npx playwright install chromium` uma vez no Windows antes do
      primeiro `npm run e2e`.

**Pronto quando:** o "Ensaio de feira" (abaixo) passa em modo avião num Android de entrada (o Poco M8 Pro, P6).

### Fase 2 — Sync com o site (parte no repositório do site)
- [x] 2.1 Migrations Laravel/MariaDB espelhando o modelo + `pos_devices` + `processed_ops`.
      *Feito no `site-mimo` (tarefa M-103 de lá, D-37):* 4 migrations que **só criam tabelas `pos_*` novas** (as 20
      do §6 que vão ao servidor + `pos_processed_ops`; `settings`, `outbox` e `sync_state` ficam só no celular),
      sem alterar nenhuma tabela da loja. Id ULID (`char(26)`) vindo do celular; datas `datetime(3)` em UTC (cast
      `UtcDateTime` aceita o ISO com `Z` do app); dinheiro em `int`, `_micro` em `bigint`; `received_at` (eventos) e
      `server_updated_at` (cadastro) do servidor, fora do `$fillable`, para o checkpoint do pull. FKs e únicos
      (`short_code`, `sale_voids.sale_id`, `payment_confirmations.payment_id`, `op_id`) no banco; CHECKs, índices
      parciais (`code`, `sku`, `letter` só com índice) e "uma feira aberta por vez" ficam fora (validação no 2.2).
      Models em `backend/app/Models/Pos`; tabelas de evento com `AppendOnly`, que recusa update/delete pelo model e
      **em massa pelo builder** (pedido do dono). Testes em `backend/tests/Feature/Pos` (49); suíte inteira verde
      no MariaDB 11.8.9 local (1120 testes), `migrate:fresh`, rollback das 4 e `migrate` de novo; Pint ok.
      Roteiro de deploy do site: backup do banco pelo hPanel antes de rodar as migrations.
- [x] 2.2 Endpoints push/pull + token por aparelho + testes PHPUnit.
      *Feito no `site-mimo` (tarefa M-105 de lá, D-38), com os 6 ajustes do dono:* token próprio por aparelho,
      **sem Sanctum**. `php artisan mimoo:pdv-convite` gera o código do QR (128 bits, uso único, 15 min, só o
      SHA-256 no banco); `POST /api/pos/devices/pair` (5/min por IP) devolve o token uma vez (`random_bytes(32)`
      em base64url, só o hash em `pos_devices.token_hash`, único); `mimoo:pdv-revogar A` bloqueia o aparelho.
      Push idempotente por `op_id`, até 200 operações e 128 KB (413 `payload_too_large`), que recusa só dado
      malformado (as regras do §6, `device_id` de outro aparelho, update/delete de evento); referência que
      ainda não chegou é retentável; update de cadastro leva `base_server_updated_at` e volta `conflict` se
      outra origem gravou depois; saldo negativo, segunda feira aberta e venda em feira fechada entram e viram
      `pos_divergences`. Pull ordenado por (horário, tabela na ordem das dependências, id), checkpoint opaco,
      janela de 2 s, sem eco dos eventos do próprio aparelho. 78 testes novos em `backend/tests/Feature/Pos`;
      suíte inteira verde no MariaDB 11.8.9 local (1198) e um push/pull de ponta a ponta por HTTP nele; Pint ok.
      **Notas para o 2.3:** o cliente monta os lotes pelo **tamanho em bytes** (até 128 KB), não só por
      contagem; o token do aparelho **nunca** vai para o backup JSON, o CSV ou log; o WebView roda em
      `https://localhost` e o CORS do site não libera essa origem (propor `CapacitorHttp`); o pull pode trazer
      o filho antes do pai alterado, então aplicar as páginas sem exigir FK; o `base_server_updated_at` sai do
      `server_updated_at` do último pull (o outbox de hoje não tem: o cliente precisa guardar a versão por
      registro); recusa `retryable: false` aparece no app.
- [x] 2.3 Cliente de sync no app (mutex, push → pull, backoff, indicador).
      *Feito (D-39, plano aprovado com 5 ajustes do dono):* migration v4 (`sync_versions`, `sync_deferred`,
      `outbox.base_server_updated_at/rejected_at/rejected_reason`; o gatilho append-only do outbox foi recriado e
      só libera `rejected_*` além de `sent_at/attempts/last_error`, com teste das outras colunas). O `enqueue` grava
      a base (versão do último pull) na hora da edição de cadastro. `src/application/sync/`: `syncNow` (push em lotes
      de até 200 operações e 120 KB medidos em bytes, 413 divide ao meio, marca enviado só `accepted`/`duplicates`,
      recusa retentável soma tentativa, definitiva para de ser enviada; pull de todas as páginas validadas com Zod e
      aplicadas numa transação com `defer_foreign_keys` + checkpoint; cadastro com operação pendente vai para
      `sync_deferred` e só vale se o push for recusado; evento de outro aparelho entra com `DO NOTHING`;
      `last_sale_seq` nunca volta; checkpoint desconhecido recomeça do zero), `pairDevice` (texto do QR ou código; o
      `api` do texto é **ignorado**, vale o endereço fixo do build), `syncRunner` (um sync por vez, fila de no
      máximo 1 em que `full` vence `push`, backoff 5 s/30 s/2 min/10 min e para) e `syncStatus`.
      `src/infra/sync/`: `capacitorHttpTransport` (`CapacitorHttp` do `@capacitor/core`, sem dependência nova; 15 s,
      sem redirecionamento, caminho validado, erro de rede sem a mensagem original) e `sqlSyncStore` (colunas pela
      `pragma_table_info`, booleano → 0/1, lista → JSON). ESLint: `CapacitorHttp` só em `src/infra/sync/` (testado).
      Gatilhos: botão, conectar, abrir/fechar feira e voltar ao app (com feira aberta **só o push**); push que
      falha não deixa o pull rodar. O token fica em `settings.sync_token` e **sai do backup** (testado). Telas: chip
      ☁ no cabeçalho de Vender depois de conectar (☁ ok / ☁ N amarelo / ☁ ! vermelho com recusa, bloqueio ou backup
      > 24 h durante a feira), `#/sync` (lazy) com a enviar, último sync, último backup, recusas (definitivas e
      retentáveis com mais de 10 tentativas) e "Sincronizar agora"; "Site" em Mais. Testes: servidor falso que segue
      o contrato, nos três bancos (idempotência, 413, conflito com e sem versão adiada, filho antes do pai em várias
      páginas, 401, sem rede, venda durante o push e durante o pull, feira aberta só push). Conferido no Chromium
      em 360×800 nos 3 temas com o site simulado: conectar = **3 toques** + colar (Mais → Sincronizar com o site →
      Conectar), sincronizar a partir de Vender = **2 toques** (chip → Sincronizar agora). JS inicial 130 KB gzip
      (era 127). `package.json` na versão 0.2.0 (vai no `X-App-Version`). Capturas em `passo-2.3/`.
      *Pendente:* primeiro sync de verdade no APK contra o site (precisa do deploy das M-103/M-105 e do convite do
      `php artisan mimoo:pdv-convite`); no `npm run dev` pelo navegador o CORS do site continua barrando (só o APK
      usa o `CapacitorHttp` nativo); ler o QR pela câmera fica para a Fase 4 (plugin novo).
- [x] 2.4 Filament: catálogo/custos/preços, feiras, vendas por canal, divergências.
      *Feito no `site-mimo` (tarefa M-106 de lá, D-40), com as escolhas A, B e C e os 5 ajustes do dono:* grupo
      "Mimoo PDV" no painel (Filament 3.3.59, resources no padrão): Produtos, Variações (peso em g, tempo em h,
      montagem, filamento, embalagem e componentes; "Novo preço" grava linha nova em `pos_price_list`), Filamentos,
      Materiais, Componentes/embalagens (custo em **micro**, até 6 casas, sem passar pelo centavo), Parâmetros de
      custo (sempre linha nova), Aparelhos ("Gerar convite" num modal, uma vez, só admin, fora de log e de
      notificação; "Bloquear"), Feiras só leitura (resultado e levado × vendido × sobra com as contas do
      `fair.ts`), Vendas (PDV), Divergências ("Marcar como resolvida" grava em `pos_divergence_resolutions`, só
      inserção) e a página "Vendas por canal" (Site pelo critério único de pedido pago, só peças e sem frete; cada
      feira; Ateliê; só agregados). Toda escrita do painel passa pelas regras do push e grava
      `server_updated_by = null`, então o pull leva a mudança e o update antigo do celular vira `conflict`.
      Cadastro criado no painel leva o `device_id` do aparelho fixo **"Painel"** (`01JEPA1NE1000000000000000Z`,
      letra **Z**, sem token): a linha dele vai no pull antes do primeiro cadastro, não pareia e não aparece para
      bloquear; a letra Z fica reservada (parear com Z = 409). No app: `docs/api/exemplos/pull-painel.json` (a
      resposta real do pull de um catálogo só do painel, gerada pelo `PosPanelPullFixtureTest` do site) e
      `src/app/syncPanelPull.test.ts`, que aplica esse pull nos 3 bancos com as migrations reais e confere o
      `foreign_key_check`. Achado: no SQLite do app só `stock_locations.holder_device_id` tem FK para `devices`; o
      `device_id` dos cadastros não tem, então a linha do Painel serve de garantia e de nome, não evita erro hoje.
      *Pendente:* deploy das M-103/M-105/M-106 (backup pelo hPanel antes); conferir as telas no painel de produção;
      estorno ou chargeback de pedido já pago só sai das vendas do Site quando o pedido é cancelado no painel (o
      webhook ignora `refunded`/`charged_back` depois do pago, achado registrado na M-106).
- [x] 2.5 Bloquear limpar dados/trocar aparelho com outbox pendente (D-41). Tela **Trocar de celular**
      (`#/trocar-celular`, em Mais › Sincronizar) com a regra do `domain/dataWipe.ts`: conectado ao site, só apaga
      sem nada pendente; sem conexão (nunca conectado ou bloqueado no painel), só com backup feito depois da última
      operação **e** a confirmação "o backup já está fora deste celular"; feira aberta e modo Banca bloqueiam; recusa
      definitiva só avisa. Apagar pede **APAGAR** digitado e chama o plugin próprio `DataGuard`
      (`clearApplicationUserData`). No Android, `manageSpaceActivity` troca o "Limpar armazenamento" por
      **"Gerenciar espaço"**, que abre essa tela; `allowBackup="false"` + `fullBackupContent` +
      `dataExtractionRules` excluindo tudo (Google e Smart Switch não clonam banco, `device_id`, token e sequência).
      Troca de celular: o pull marca inativo o aparelho antigo com a mesma letra (o site manda só `revoked_at`, e o
      índice único da letra quebraria o pull), sobe a sequência até a maior da letra, a venda pula `short_code` que
      já existe e o celular **recém-conectado só vende depois do primeiro pull** (`settings.sync_pulled_at`).
      Desinstalar não dá para bloquear: aviso na tela e no ensaio. *Pendente:* conferir no S24 (One UI) e no Poco
      que o "Gerenciar espaço" aparece e abre a tela certa com o app fechado, respeitando a Banca; Fase 3: outros
      aparelhos bloqueados com letra repetida ainda quebram o pull num terceiro celular (o site devia mandar o
      bloqueio no pull).

- [x] 2.6 (extra, pedido do dono para a feira de 18/12) Foto do produto (D-42). Em **Mais › Preços e custos** a
      miniatura de cada produto é o botão: abre a galeria/câmera do Android (`<input type="file" accept="image/*">`),
      o app recorta o quadrado central, reduz para **WebP 400×400** e baixa a qualidade (0,85 → 0,35) até caber em
      40 KB (teto 60 KB), e grava sozinho; "Tirar foto" volta a vaquinha. Migration v5 `product_photos` (uma por
      produto, data URL), **só neste celular**: fora do sync e do outbox, entra no backup JSON. Regra em
      `domain/photo.ts`, porta `PhotoEncoder` + canvas em `infra/files/canvasPhotoEncoder.ts` (carregado só ao
      escolher foto), caso de uso `catalog/productPhoto.ts`; a grade de Vender lê as fotos numa consulta à parte.
      Toques: Mais → Preços e custos → foto → escolher na galeria = **4**. Vender continua 4 toques. Conferido no
      Chromium em 360×800 nos 3 temas (capturas em `passo-2.6/`). *Pendente:* conferir no S24/Poco a galeria, a
      câmera pelo seletor e a grade com ~50 fotos; Fase 3: foto no site e no sync.

**Pronto quando:** push duplicado não duplica; preço alterado no Filament chega ao app; vendas aparecem no Filament.

### Fase 3 — Vários celulares
- [ ] 3.1 Aparelhos (letra, papel) e alocação por aparelho.
- [ ] 3.2 Transferência entre aparelhos por QR assinado, sem rede.
- [ ] 3.3 Relatório consolidado da feira após o sync.
- [ ] 3.4 (Opcional) sync local via Nearby Connections — só com decisão registrada.

### Fase 4 — Relatórios e extras
Lucro por feira/produto/cor, QR Pix com valor gerado no app (opcional, D-24, módulo `pix` do 0.8), curva ABC, sugestão de produção, impressão ESC/POS Bluetooth, leitura de QR/código de
barras, XLSX, adaptador Mercado Pago (quando online), avaliar Capacitor 9.

---

## Ensaio de feira (critério da Fase 1 e rotina antes de cada feira)

Roteiro passo a passo para o celular: `docs/ensaio-de-feira.md`.

**Parcial de 2026-12-07 (sessão no Windows, APK debug):** `npm run check` e `npm run e2e` verdes no Windows; o
plugin `KeepAwakePlugin.java` compilou pela primeira vez. No emulador Pixel 7 (Android 16, API 36) em modo avião:
tela ligada só em Vender (flag `KEEP_SCREEN_ON` conferida pelo `dumpsys`), também depois de ir ao segundo plano e
voltar, e apagando normalmente em Feira, Estoque e Mais; `Haptics.impact` chamado no +1 e no Concluir e nenhuma
chamada com a vibração desligada; venda concluída, forçar parada e reabrir: a venda está lá; Exportar CSV grava em
`Documents/MimooPDV/` com BOM e abre o compartilhar com os 2 arquivos; Fazer backup grava e mostra "Último backup
hoje às 21:01"; modo Banca esconde Preços, Exportar, Catálogo, contas e Entrada/Ajuste/Perda e continua ligado depois
de forçar a parada. **Android 9 e 10 (API 28/29, imagens google_apis):** o app abre **em branco** porque o WebView de
fábrica dessas imagens é antigo (69 no Android 9): o JS usa campos privados de classe e o Tailwind v4 exige Chrome
111+. Num celular de verdade o Android System WebView é atualizado pela Play Store; o teste do backup no Android 9/10
fica para um aparelho real com WebView atualizado, se aparecer um (o Poco M8 Pro é recente). Ver RNF06 no CONTEXTO.
No **S24 Ultra** (Android 16) por USB, em modo avião: importar `seed-exemplo.json` pelo seletor de arquivos
funcionou; tela ligada em Vender (`mHoldScreenWindow` no `dumpsys`); venda em dinheiro gravada numa transação de
**58 ms** (vibração 77 ms depois do início); forçar parada e reabrir: venda e saldo lá; app na tela em ~0,5 s.
Achado: em Ajustes, ao rolar, o conteúdo passa por baixo da barra de status transparente (relógio por cima do botão)
— **corrigido**: `body::before` fixo com a cor de fundo na altura do `--safe-top` (z-30, abaixo das folhas), vale
para Ajustes, Estoque, Preços e Exportar; conferido no S24. O S21 Ultra não conectou (porta USB com defeito).
Pendente: rodar o roteiro no Poco M8 Pro; APK release com chave assinada (o Zocca gera a chave depois) e log do
SQLite desligado no release.

**Parcial de 2026-12-09 (Poco M8 Pro emulado, APK debug, modo avião):** como o Poco não estava à mão, montei um AVD
com a tela dele (1280×2772, 440 dpi), 8 GB de RAM e Android 15 (API 35, WebView 124). Abertura a frio 1,3–2,8 s
(1,9 s depois de reiniciar), dentro da meta de 2 s depois do primeiro uso. Feira aberta levando os 49 itens; **26
vendas** (dinheiro e Pix, com conta) em 54 s de toques automáticos; transação SQLite de **59 a 75 ms** em todas.
O carrinho não deixa passar do saldo (4 toques no Chaveiro com 2 restantes → 2 no carrinho); o selo fica amarelo
com "restam 2". Desfazer pelo toast vira "estornada", devolve as peças ao carrinho e tira do total. Forçar parada e
reiniciar o emulador: as 26 vendas, o estorno e o "Pix a conferir (5)" continuam lá.
**Achado: o botão Voltar do Android fecha o app** em qualquer tela (Abrir feira, folha Cobrar aberta...): o app não
trata o `backButton` e a navegação não usa o histórico, então o Capacitor sai do app. No meio de uma venda ou de um
formulário isso perde o que foi digitado (o carrinho volta, o formulário não). Correção proposta: ouvir o
`backButton` (plugin oficial `@capacitor/app`, nova dependência a registrar) e fechar folha → voltar de subtela →
ir para Vender, e só sair do app a partir de Vender. **Corrigido no mesmo dia (D-36)** e conferido no emulador:
Voltar com o Cobrar aberto fecha a folha; em Levar mais volta ao painel; em Feira e Vendas volta para Vender; em
Vender minimiza e, ao reabrir, o carrinho está lá.
Ainda falta no aparelho de verdade: vibração real, bateria em 1 h, Excel, Pix com banco e o resto do roteiro.

Técnico (APK release, **modo avião** do início ao fim, Android de entrada):
- [ ] Abrir feira de teste e levar estoque.
- [ ] 100 vendas variadas (1 item, vários, variação, kit, desconto, dinheiro com troco, Pix, cartão, dividido);
      cronometrar 10: < 5 s do primeiro toque ao toast.
- [ ] 3× Desfazer e 2 estornos pelo histórico.
- [ ] Forçar parada do app logo após concluir uma venda → reabrir → venda está lá. Reiniciar o celular → tudo lá.
- [ ] Zerar um SKU → card "esgotado". Alternar temas Sol e Noite.
- [ ] Modo Banca: custos, lucro, preços e lançamentos de estoque somem; continua ligado depois de reabrir o app.
- [ ] Fechar a feira: resumo confere. Exportar CSV (abre certo no Excel) e backup.
- [ ] Anotar consumo de bateria em 1 h de uso.

Pix (com internet, uma vez por chave): a placa com o QR sem valor é lida e paga (R$ 1,00) por **dois apps de bancos
diferentes**; nome e cidade corretos; dinheiro caiu na conta certa.

Antes de sair: catálogo/preços conferidos, estoque levado registrado, backup do dia anterior, power bank, maquininha
carregada com chip, troco, placa com QR Pix sem valor, papel e caneta.
Depois: conferir Pix pendentes, fechar feira, exportar, backup, anotar o que travou → vira tarefa.

---

## Perguntas em aberto (para o dono)

| # | Pergunta | Resposta |
|---|---|---|
| P1 | A embalagem entra no custo de cada peça? (a planilha não soma; o app propõe somar) | |
| P2 | Mapa material → filamento: aprovar o arquivo gerado no passo 0.10 | Aprovado em 2026-12-03: `data/mapa-materiais.json` e `data/mapa-produtos.json` como propostos; produtos e valores ajustáveis depois no app (1.10) |
| P3 | Quais produtos têm variações reais (cor, material, tamanho) e quantas unidades de cada? | |
| P4 | Chave Pix, nome (≤ 25) e cidade (≤ 15) do recebedor; conta bancária de cada forma de pagamento | Parcial: contas "Itaú PF" e "Nubank PJ" (cadastradas no app, 1.6); chave Pix, nome e cidade só na Fase 4, com o QR (D-24, D-34) |
| P5 | Fontes e tokens oficiais do site: copiar o tema do `site-mimo` para alinhar o design? | Sim: tema do site em `docs/referencia-site/`, cores e fontes alinhadas no 0.4 (D-16) |
| P6 | Aparelho de teste: modelo e versão do Android do celular que será usado nas feiras | Parcial: o S24 Ultra (SM-S928B, Android 16) do Zocca serve para os testes funcionais (0.9, "Banco pronto" do 1.2). Em 2026-12-03 o Zocca definiu que os testes de desempenho (0.9b e o ensaio de feira) serão no celular mais fraco que for usado na banca. Em 2026-12-07: é um **Poco M8 Pro**, o aparelho do dono; o app tem de estar o melhor possível nele |
| P8 | Taxas da maquininha (débito, crédito à vista e crédito parcelado, por maquininha/conta) para o lucro líquido no fechamento da feira (1.8). Não implementado no 1.6 | |
| P7 | Cores do chip: aprovar `data/mapa-cores.json` (nome da cor → 1 a 3 cores; Silk Tricolor e os arco-íris marcados "confirmar") antes de o importador gravar o swatch no seed | |

---

## Decisões

Decisões aceitas (detalhe e alternativas no `CONTEXTO.md §4`). Para mudar uma: nova linha com "substitui D-x".

| # | Data | Decisão |
|---|---|---|
| D-1 | 2026-12-02 | APK Android com Capacitor 8.x + React 19 + Vite + TS strict + Tailwind v4 (não PWA pura, RN ou Flutter) |
| D-2 | 2026-12-02 | SQLite nativo atrás da interface `Db`; `better-sqlite3` nos testes; SQL explícito, sem ORM |
| D-3 | 2026-12-02 | Estoque como livro-razão append-only; ULID no aparelho; vendas imutáveis (estorno = novo registro) |
| D-4 | 2026-12-02 | Dinheiro em inteiros (`Cents`, `Micro`), porcentagem em pontos-base, half-up |
| D-5 | 2026-12-02 | Sync próprio (outbox → push/pull) com o Laravel na Hostinger compartilhada, na Fase 2 |
| D-6 | 2026-12-02 | Vários aparelhos: alocação por aparelho + transferência por QR (Fase 3) |
| D-7 | 2026-12-02 | Pagamentos: Pix estático gerado offline + maquininha avulsa; Mercado Pago integrado só na Fase 4 (Pix gerado no app substituído pela D-24) |
| D-8 | 2026-12-02 | Repositório separado do site; tokens de design copiados e alinhados à mão |
| D-9 | 2026-12-02 | Node 24 LTS; Capacitor 8.x (não 9.0 até os plugins suportarem); TypeScript 6.0.x (typescript-eslint ainda não suporta 7); versões exatas |
| D-10 | 2026-12-02 | Versões do 0.1: react/react-dom 19.3.1, vite 8.4.0, @vitejs/plugin-react 6.3.0, typescript 6.0.3, tailwindcss e @tailwindcss/vite 4.3.5, vitest 5.1.2, prettier 3.10.1, @types/node 24.19.4, @types/react 19.3.3, @types/react-dom 19.3.0. Vite 8.4.1 e plugin-react 6.3.1 saíram no mesmo dia e ficaram de fora. Dependências: só as do stack decidido |
| D-11 | 2026-12-02 | Scripts encadeados com `&&`, sem `npm-run-all2`: o npm roda scripts no `cmd.exe` no Windows (mesmo chamado do PowerShell) e no `sh` no Linux, e `&&` funciona nos dois |
| D-12 | 2026-12-02 | `CLAUDE.md`, `CONTEXTO.md`, `COORDENACAO.md` e `PROMPT-INICIAL.md` ficam fora do Prettier (`.prettierignore`): são mantidos à mão e o Prettier realinharia ~240 linhas de tabelas |
| D-13 | 2026-12-02 | Passos até o 0.8 podem rodar em sessão na nuvem (Linux); o 0.9 em diante, em sessão Local no Windows. Todo script precisa funcionar nos dois ambientes |
| D-14 | 2026-12-02 | Lint do 0.2: eslint 10.16.0, @eslint/js 10.0.1, typescript-eslint 8.74.0, eslint-plugin-react-hooks 7.1.1 (`recommended-latest`). Camadas com `no-restricted-imports` nativo (sem `eslint-plugin-boundaries`); sem `eslint-config-prettier` (as configs usadas não têm regras de formatação), `globals` e `react-refresh`. Config em `.js` para não exigir `jiti` |
| D-15 | 2026-12-03 | Fontes locais `@fontsource-variable/fredoka` 5.3.0 e `@fontsource-variable/nunito` 5.3.0 (versão exata, CSS `wght`; o navegador só baixa o subconjunto latino). Logos convertidos para WebP uma vez com Pillow, sem `sharp` no projeto. Sem lib de rotas: `#/design` por hash. Ícones (Lucide) só quando surgir o IconButton |
| D-16 | 2026-12-03 | Cores e fontes do app seguem o tema do site (`docs/referencia-site/`): roxo `#7C3AED`, rosa `#FF85B2`, tinta `#18181B`, ok `#34D399`, alerta `#FBBF24`, fundo Padrão `#FAFAFE`. Mantidos do CONTEXTO: borda 3 px (o site usa 2 px), raios 20/14 px, erro `#FF6B6B` e o tema Noite `#121019`. Os logos ficam com o roxo original (não recolorir). Texto sempre tinta fora do roxo (o app não copia o texto branco sobre rosa do site) |
| D-17 | 2026-12-03 | Cobertura com `@vitest/coverage-v8` 5.1.2 (mesma versão do Vitest; é o provedor oficial e não instrumenta o código). `npm run check` chama `test:coverage`, com limite de 100% em ramos, linhas, funções e comandos de `src/domain/**` (critério da Fase 0). Só relatório em texto, nada gravado no repo. |
| D-18 | 2026-12-03 | Importador da planilha (0.10): `zod` 4.6.7 (já no stack) e **nenhuma lib de Excel**. Leitor de .xlsx próprio (~200 linhas, `node:zlib` + XML) porque mantém o número como o texto gravado no arquivo ("97.12") e o domínio converte para inteiro sem float; `exceljs`/`xlsx` trariam dezenas de dependências (ou CDN, no caso do SheetJS) para ler 4 abas. Scripts rodam com o Node 24 direto (`node arquivo.ts`, remoção de tipos nativa), sem `tsx`; por isso arquivos importados pelos scripts usam extensão `.ts` nos imports (`cost.ts` → `./money.ts`). `money.ts` ganhou `scaledFromSheet` (gramas → mg, horas → micro-horas) |
| D-19 | 2026-12-03 | CI no GitHub Actions (0.11): `actions/checkout` v7.0.1 e `actions/setup-node` v7.2.0 fixadas pelo hash do commit; matriz `ubuntu-latest` + `windows-latest` (repositório público, minutos grátis; garante a D-13 de scripts nos dois sistemas); `npm ci` + `npm run check` + `npm run build`. Sem dependência nova; o CI não usa `data/privado/` (testes do importador geram planilha falsa) |
| D-21 | 2026-12-03 | Banco do 1.1: `@capacitor-community/sqlite` 8.1.1 (dependência; maior 8.x, peer `@capacitor/core >= 8`), `sql.js` 1.17.0 (dependência, só carregado com `import()` no dev web e no E2E; em memória, nada em IndexedDB), `better-sqlite3` 13.2.0, `@types/better-sqlite3` 9.6.0 e `@types/sql.js` 1.16.1 (dev). Tabelas `STRICT` (SQLite ≥ 3.37) dependem do SQLite embutido no plugin pelo **SQLCipher 4.17** (`net.zetetic:sqlcipher-android`), não do SQLite do sistema (3.9 no Android 7); sql.js e better-sqlite3 trazem o 3.54. Adaptador web com sql.js direto, não a versão web do plugin (jeep-sqlite + IndexedDB). Scripts de migration seguem as regras de divisão do plugin no Android (comando termina em `;` + quebra de linha, gatilho `BEGIN ...; END;`, nada de `--` dentro de texto) |
| D-22 | 2026-12-03 | Ids do 1.2: ULID próprio em `src/domain/ulid.ts` (~70 linhas, sem a lib `ulid`), monotônico: no mesmo ms soma 1 na parte aleatória e, se o relógio do celular voltar, mantém o último tempo; estouro da parte aleatória no mesmo ms lança `RangeError`. Tempo vem do `Clock` injetado e os 80 bits do `crypto.getRandomValues`. **A ordem do ULID não é usada em regra de negócio**: para ordenar use `created_at` ou a sequência (`last_sale_seq`/short_code). Repositórios nascem junto do caso de uso que os usa; no 1.2 só `settings` e `devices`. Os repositórios recebem o `Db` (ou o `tx`) em cada método, como o `Outbox` |
| D-23 | 2026-12-03 | Seed do 1.3: o seed só entra num banco **sem produtos** (importar de novo duplicaria o estoque append-only; correções pelo app no 1.9/1.10). Variantes sem preço entram sem `price_list` (o app não inventa preço; o dono define no 1.10); componente sem custo na planilha fica de fora e aparece no resumo; embalagem não é ligada à variante enquanto a P1 estiver aberta; campos nulos de peso/tempo/montagem viram 0 e o `swatch` começa vazio. Todo registro gravado vai para o outbox (`insert`, payload = linha gravada). No dev web o seed é importado a cada abertura (sql.js em memória), preferindo `data/privado/seed.json` ao `data/seed-exemplo.json` fictício; o `npm run dev` expõe a rede local (`host: true`), então o seed privado fica acessível no Wi-Fi enquanto o dev roda. Sem dependência nova |
| D-24 | 2026-12-03 | Substitui parte da D-7 (pedido do dono no 1.4): o app **não recebe nem gera pagamento**, só registra a forma (dinheiro, Pix, cartão débito/crédito, outro), o valor e a conta bancária. QR Pix gerado no app sai da Fase 1 e vira opcional na Fase 4; o módulo `pix` do 0.8 fica sem uso em tela. Mantidos: Pix nasce `pending_confirmation` (só "a conferir" no fechamento, contra comprovante falso), dinheiro e cartão nascem `confirmed`, troco calculado. Débito/crédito em `payments.card_type` (migration v2: `ADD COLUMN` + gatilho que exige o tipo só em `card_machine`); o valor `pix_static` do `method` fica (trocar exigiria refazer a tabela) |
| D-25 | 2026-12-03 | `registerSale` (1.4): uma transação sobe `devices.last_sale_seq` e grava venda, itens, pagamentos, movimentações `sale` e outbox (`insert` com a linha gravada; `update` do aparelho com o novo `last_sale_seq`). Preço vigente e custo (§7.2, custos vigentes, sem embalagem enquanto a P1 estiver aberta) lidos do banco na transação, não do carrinho; variante sem preço não vende. Baixa no local da feira (evento `open`) ou, sem feira, no Ateliê. "Vender mesmo assim": sinal explícito no comando; a movimentação leva o motivo "Vendido sem saldo" (papel do aparelho: ver D-26). Kit: um item por componente com o `bundle_id`, preço cheio no snapshot e o rateio (§7.4) no `discount_cents`, que **não é desconto concedido** (relatórios separam pelo `bundle_id`); desconto manual em item de kit é recusado. Erros de regra voltam como `{ ok: false, error }` sem gravar nada |
| D-26 | 2026-12-03 | Substitui a regra "só o dono vende mesmo assim" (CONTEXTO §7.4, D-25), a pedido do dono: sem saldo, a tela mostra o aviso "Vender mesmo assim?" com Sim/Não e o "Sim" basta, em qualquer aparelho (o caso de uso não confere o papel). Continua valendo: sem o "Sim" a venda é recusada e a movimentação vendida sem saldo leva "Vendido sem saldo" (divergência no fechamento); vale também para kit e venda com desconto. **No 1.10 (modo Banca) o "Sim" vai exigir o PIN do dono** (pedido do dono no 1.5) (no 1.10 o dono decidiu **sem PIN**: D-32) |
| D-27 | 2026-12-03 | Tela Vender (1.5): `@tanstack/react-query` 5.108.4 e `zustand` 5.1.0 (dependências, já previstas no stack do §4) e **React Compiler** ligado no build (`babel-plugin-react-compiler` 1.0.0 pelo `reactCompilerPreset` do `@vitejs/plugin-react` 6.3.0 com `@rolldown/plugin-babel` 0.3.2, `@babel/core` 7.29.17 e `@types/babel__core` 7.20.5, só dev). Query com `networkMode: 'always'` (no padrão a biblioteca pausa consultas sem rede, e o app roda em modo avião), `staleTime: Infinity` e sem novas tentativas: quem grava invalida. Zustand só para o carrinho (memória; nada em `localStorage`), um seletor por card. Sem lib de ícones ainda: botões com texto. JS inicial 83 → 106 KB gzip |
| D-28 | 2026-12-03 | Pagamento (1.6): contas bancárias em `settings.bank_accounts` (JSON) com **id estável** (IdGen) e ativa/inativa; nunca apagar, só desativar. Valem para Pix, Cartão e/ou Outro (dinheiro vai para o caixa). O pagamento grava o **nome da conta na hora** em `payments.bank_account` (coluna "Banco" do CSV), então renomear não muda vendas antigas. A última conta de cada forma fica em `settings.last_bank_accounts` e é pré-marcada (se ainda ativa; senão a única da forma). Leitura tolerante, sem Zod no caminho da venda (JSON quebrado = lista vazia; venda nunca trava por configuração). Id da venda gerado ao abrir a folha Cobrar e passado ao `registerSale` (`saleId`); id repetido é recusado sem gravar. Teclado próprio estilo maquininha. Sem dependência nova |
| D-29 | 2026-12-03 | Estorno (1.7): sem migration (`sale_voids.sale_id` já é `UNIQUE` e os gatilhos append-only são da v1). Movimentações do estorno com `ref_type = 'sale_void'`, `ref_id` = id do estorno e o motivo em `reason`; quantidades lidas das movimentações `sale` da venda, não do carrinho. "Desfazer" = estorno com "Desfeita pelo operador"; o carrinho só volta se o atual estiver vazio (pedido do dono). **Dia local:** a porta `Clock` ganhou `offsetMinutesAt(iso)` (fuso do aparelho, minutos a leste de UTC); gravar continua em UTC e "vendas do dia", a hora mostrada e a data do CSV (1.11) usam `localParts`/`localDayRange` do domínio (venda às 22:30 em São Paulo é do dia local). Pix de venda estornada sai do "a conferir" (`isPixToCheck`). Histórico em `#/vendas` aberto pelo contador do cabeçalho (até a aba Feira no 1.8). Sem dependência nova |
| D-30 | 2026-12-06 | Feira (1.8). **Migration v3:** índice único parcial `events_one_open_idx` (`status = 'open'` e não apagada) garante **uma feira aberta por vez** e `cash_entries.event_id` (fundo de troco da feira). "Uma feira aberta" é **regra local do aparelho**: revisar na Fase 2/3, quando as feiras vierem do servidor, para o índice não quebrar o sync (pedido do dono). Abrir = uma transação: `events` já `open` + local `event` + fundo de troco opcional (`cash_entries` tipo `change_fund`) + alocação do Ateliê (`allocate_out`/`allocate_in`, `ref_type = 'allocation'`, mesmo `ref_id` no lote); "Levar mais" usa a mesma alocação. Fechar = uma transação: contagem opcional (vem preenchida com a sobra esperada; diferença vira `adjust` "Contagem no fechamento"), sobra contada volta ao Ateliê (`return_out`/`return_in`, `ref_type = 'return'`) e `events.status = 'closed'` (cadastro, não evento; outbox `update`). Fechar antes de `ends_on` pede confirmação na tela. Conferir Pix = `payment_confirmations` (1 toque; recusa Pix de venda estornada ou já conferido). Fechamento: faturamento e CMV só de vendas não estornadas (CMV = Σ qty × custo snapshot em micro, half-up só no fim); lucro líquido = bruto − banca − deslocamento − taxas, com **taxas = 0 e aviso na tela enquanto a P8 estiver aberta**; caixa esperado = dinheiro das vendas não estornadas + fundo de troco. Vender: com feira aberta a grade e a baixa usam o local da feira; o local aparece como chip-botão ("Feira: AnimeCon ▸" / "Ateliê ▸") que abre `#/feira`. Barra inferior Vender · Feira · Estoque · Mais fica para decidir no 1.9. Sem dependência nova |
| D-31 | 2026-12-07 | Estoque (1.9). Ajuste é **por contagem**: o operador informa o saldo contado e o caso de uso grava a diferença (`adjust`, motivo obrigatório); contagem igual ao saldo não grava. Perda (`loss`) só até o saldo do local (mais que isso é ajuste). Entrada de produção (`production_in`) entra sempre no Ateliê; ajuste e perda valem no Ateliê ou no local da feira aberta (feira fechada não recebe lançamento). Movimentações da tela com `ref_type = 'stock_entry'` e `ref_id` nulo. Navegação: **barra de abas** Vender · Feira · Estoque · Mais nas telas principais (CONTEXTO §9); em Vender, com item no carrinho, a barra Cobrar substitui as abas (escolha do dono, mantém 6 cards em 360×800). Sem migration nem dependência nova |
| D-33 | 2026-12-07 | Exportar e backup (1.11). Dependências novas: **`@capacitor/filesystem` 8.1.6** (gravar em `Documents/MimooPDV/`, pede a permissão sozinho no Android ≤ 10) e **`@capacitor/share` 8.0.3** (menu de compartilhar do Android); os dois oficiais do Capacitor 8 (as versões 9 exigem Capacitor 9), carregados por `import()` no primeiro exportar. Se Documents falhar, grava na pasta do app (`Directory.Data`, exposta no `file_paths.xml`) e compartilha de lá. Formato do CSV com os ajustes do dono ao aprovar o plano: venda dividida = uma linha por pagamento (`/1`, `/2`…; nunca " + " em Forma e Banco, que quebraria as somas), "PIX" maiúsculo, coluna "Obs.", números sem "R$" nem milhar, neutralização de fórmula só no texto; estornadas fora dos CSVs. Backup = JSON de todas as tabelas + `schemaVersion`, sem `owner_pin_hash`, nome com a letra do aparelho + data e hora locais; `sync_state.last_backup_at` só muda depois de gravar; backup automático ao fechar a feira (sem compartilhar, também no modo Banca). A tela de exportar some no modo Banca. Sem migration. Restaurar backup fica fora |
| D-32 | 2026-12-07 | Preços e custos + modo Banca (1.10). **Sem PIN** (decisão do dono ao aprovar o plano): o modo Banca liga e desliga com 1 toque em Mais; "vender mesmo assim", estorno e fechar antes do fim continuam como antes (substitui RF13 "troca com PIN", a nota da D-26 e o PIN do estorno no §7.3); `settings.owner_pin_hash` fica sem uso. Banca guardada em `settings.banca_mode` (`on`/`off`, sobrevive a reabrir) e aplicada só na tela: esconde Preços e custos, CMV/lucro da feira, Entrada/Ajuste/Perda do Estoque, Importar catálogo e contas bancárias. Preço novo = **linha nova** em `price_list` com `valid_from` = agora (sem fechar a anterior com `valid_to`: a consulta pega a mais recente); preço igual ao vigente não grava; preço > 0. Parâmetros = versão nova em `cost_settings`. Peso, tempo, montagem e filamento da variante e o preço por kg do filamento são **cadastro** (UPDATE + outbox `update` com as colunas trocadas); as vendas antigas guardam preço e custo no snapshot. Tempo em horas com até 4 casas (ida e volta exata em segundos). Sem migration nem dependência nova |
| D-34 | 2026-12-07 | Ajustes (1.12), com os ajustes do dono ao aprovar o plano. **Vibração** pelo **`@capacitor/haptics` 8.0.2** (oficial, a maior 8.x; a 9 exige Capacitor 9), `Haptics.impact` com `ImpactStyle.Light` ao somar item e ao concluir a venda; o plugin traz a permissão `VIBRATE`; no navegador do dev o próprio plugin usa `navigator.vibrate`, que fica só como reserva. **Tela ligada** por **plugin próprio** (`KeepAwakePlugin.java`, sem dependência): `FLAG_KEEP_SCREEN_ON` aplicada na thread de interface, reaplicada no `onResume` e no `visibilitychange` com Vender aberta, limpa ao sair de Vender (CONTEXTO §9); descartados a Screen Wake Lock API do WebView (pode recusar sem avisar nos WebViews antigos) e o `@capacitor-community/keep-awake`. Preferências em `settings.keep_screen_on` e `settings.vibration` (`on`/`off`, ausente = ligado); visíveis no modo Banca (não mostram custo). Chave Pix, nome e cidade ficam para a Fase 4 (decisão do dono). Sem migration |
| D-35 | 2026-12-07 | E2E (1.13): **`@playwright/test` 1.65.2** (dev; a maior estável), só o projeto Chromium em 360×800 com toque, pt-BR e fuso `America/Sao_Paulo`, relógio fixo por `page.clock` (regra 5 vale em `e2e/`). Testa o build de produção no **modo `e2e`** (`vite build --mode e2e --outDir dist-e2e` + `vite preview` na porta 4173): o único acréscimo é `src/app/e2eSeed.ts`, carregado por `import()` atrás de `import.meta.env.MODE === 'e2e'`, que importa só o `data/seed-exemplo.json` (o build normal tira o ramo). Banco em memória (sql.js): cada teste começa do zero. Toda requisição fora da origem do app e todo erro no console reprovam o teste. `npm run e2e` fora do `npm run check`; job `e2e` no CI só no Ubuntu, com `actions/upload-artifact` v7.0.2 fixado por hash para o relatório quando falha. Variável opcional `PW_CHROMIUM_PATH` para usar um Chromium já instalado |
| D-36 | 2026-12-09 | Botão Voltar do Android (achado do ensaio no Poco emulado; ok do Zocca no chat do projeto). **`@capacitor/app` 8.1.2** (oficial, a maior 8.x; a 9 exige Capacitor 9) só para ouvir o `backButton`: sem ouvinte o Android fechava o app em qualquer tela. Ordem: folha aberta fecha (`BottomSheet`), senão a subtela volta como o botão Voltar do cabeçalho (`PageHeader`, Vendas), senão Feira/Estoque/Mais/Vendas vão para Vender, e em Vender o app **minimiza** (`minimizeApp`, como o botão Início: o carrinho na memória continua). Pilha em `src/ui/backStack.ts` (camada folha > tela, a mais recente primeiro); porta `SystemBack`, adaptador `src/infra/device/systemBack.ts`, ligado no `App`. No navegador do dev não faz nada. Sem migration |
| D-37 | 2026-12-09 | Tabelas do PDV no servidor (2.1), aprovado pelo dono com ajustes: ficam no MariaDB do `site-mimo` com prefixo **`pos_`** (o site já tem `products`, `materials` e `colors` da loja; ligar os catálogos fica fora). Id **ULID** de 26 caracteres gerado no celular, exceção à regra de UUID v4 do site; o que o servidor criar ganha ULID em maiúsculas. Sem CHECK, índice parcial nem gatilho no MariaDB (o site não usa SQL específico de banco): as regras do §6 viram validação do push no 2.2; append-only pelo model (`AppendOnly`, inclusive em massa). `device_id` do cadastro sem FK (o painel do 2.4 decide quem assina); nas tabelas de evento, FK para `pos_devices`. `pos_processed_ops` guarda só operação aceita (`op_id` = id do outbox). Sem rota, tela nem dependência; token por aparelho no 2.2 |
| D-42 | 2026-12-16 | Foto do produto (2.6, extra para a feira de 18/12), plano aprovado pelo dono. **Migration v5** `product_photos` (PK = `product_id`, `data_url` WebP base64 com CHECK de prefixo e ≤ 80.023 caracteres, `bytes`): cadastro **local** (UPSERT/DELETE), **fora do sync e do outbox** porque o site ainda não guarda foto (revisar na Fase 3); vai no backup JSON. `products.photo_path` continua sem uso. Recorte quadrado central, 400×400, WebP com qualidades 0,85…0,35 até ≤ 40 KB (RNF05), senão a menor ≤ 60 KB, senão recusa. Codificação por `createImageBitmap` (respeita o EXIF) + `<canvas>.toBlob('image/webp')`, fundo branco; WebView sem WebP = recusa. Sem dependência nova. `X-Schema-Version` do sync passa a 5 (o site só exige o cabeçalho) |
| D-41 | 2026-12-11 | Trocar de celular / apagar dados (2.5), aprovado pelo dono com 4 ajustes. Regra pura em `domain/dataWipe.ts`: conectado ao site e sem bloqueio, operação pendente bloqueia; sem conexão, libera só com backup posterior à última operação pendente **e** confirmação de que o backup está fora do celular (Documents não sobrevive a reset e ainda não há restauração); feira aberta e modo Banca bloqueiam; recusa definitiva só avisa; confirmação digitando **APAGAR**. Apagar pelo **plugin próprio `DataGuard`** (`ActivityManager.clearApplicationUserData()`, sem dependência). **`android:manageSpaceActivity`** (`ManageSpaceActivity`, sem tela) troca o "Limpar armazenamento" por "Gerenciar espaço" e abre `mimoopdv://apagar-dados` na MainActivity, lido pelo `@capacitor/app` (`getLaunchUrl`/`appUrlOpen`). Backup automático desligado: `allowBackup="false"`, `fullBackupContent` e `dataExtractionRules` (nuvem e celular para celular) excluindo todos os domínios; teste lê o manifest. Troca de celular sem mudar o site: no pull, aparelho de outra id com a letra deste entra com `deleted_at` (o site só tem `revoked_at`); `last_sale_seq` sobe até o maior da letra; a venda pula `short_code` existente; com token e sem `settings.sync_pulled_at` (gravado no fim do pull), `registerSale` recusa com `awaiting_first_sync`. Sem migration nem dependência |
| D-40 | 2026-12-11 | Painel do PDV no Filament (2.4, M-106 no `site-mimo`), aprovado pelo dono com 5 ajustes. **A:** cadastro criado no painel leva o `device_id` fixo do aparelho "Painel" (`01JEPA1NE1000000000000000Z`, letra Z reservada, sem token, não pareia nem é bloqueável), criado 1 ms antes do primeiro cadastro; toda edição do painel grava `server_updated_by = null`. **B:** resolver divergência = linha nova em `pos_divergence_resolutions` (só inserção, fica só no servidor). **C:** desativar/arquivar em vez de apagar. Preço de venda e parâmetros de custo nunca são editados no painel: linha nova. Custo em micro digitado com vírgula ou ponto, até 6 casas, sem arredondar (`DecimalInput`). Vendas por canal: Site = `Order::paid()` (fila de impressão em diante), só peças sem frete, só agregados e só leitura nas tabelas da loja. Convite pelo painel (só admin, modal único, fora de log/notificação), sem imagem de QR (sem dependência nova; o app cola o texto) |
| D-39 | 2026-12-11 | Cliente de sync (2.3), aprovado pelo dono com 5 ajustes. Rede pelo **`CapacitorHttp` nativo** do `@capacitor/core` 8.6.3 (sem dependência nova; fora do CORS do WebView), só em `src/infra/sync/` (ESLint), endereço **fixo no build** (`https://api.mimoolab.com.br/api/pos`; o `api` do texto do QR é ignorado). **Migration v4:** `sync_versions` (versão do servidor por cadastro, base do update), `sync_deferred` (versão adiada: o pull não sobrescreve cadastro com operação pendente; aplicada se o push for recusado, descartada se aceito), `outbox.base_server_updated_at` (gravada no `enqueue`) e `rejected_at`/`rejected_reason`; gatilho do outbox recriado travando também a base. Pareamento colando o texto do QR ou o código (câmera na Fase 4); token em `settings.sync_token`, fora do backup. Push em lotes ≤ 200 operações e ≤ 120 KB; pull inteiro numa transação com `defer_foreign_keys`. Um sync por vez, fila de 1; backoff 5 s/30 s/2 min/10 min. Com feira aberta, voltar ao app faz só o push; push que falha não deixa o pull rodar. Retentável com mais de 10 tentativas aparece no app. Chip ☁ em Vender e `#/sync` |
| D-38 | 2026-12-09 | Sync com o site (2.2), aprovado pelo dono com 6 ajustes. **Token próprio por aparelho, sem Sanctum** (o site não usa Sanctum; nenhuma dependência nova): pareamento por QR com código de 128 bits, uso único e 15 min; token `random_bytes(32)` em base64url entregue uma vez, só o SHA-256 no servidor; bloquear = `revoked_at`. **Push recusa só dado malformado** (tipo, obrigatório, conta que não fecha, `device_id` de outro aparelho); fato offline que contraria o servidor (saldo negativo, segunda feira aberta no mesmo aparelho, venda em feira fechada) é aceito e vira divergência para o painel. **Conflito de cadastro:** update/delete leva `base_server_updated_at`; se outra origem (painel ou outro aparelho) gravou depois, `conflict` não-retentável e o pull traz a versão do servidor; o próprio aparelho não conflita consigo (o servidor guarda `server_updated_by`). Preço de venda continua linha nova em `price_list` (vale o `valid_from` mais recente). **Pull** por (horário do servidor, tabela na ordem das dependências, id), janela de 2 s. Rotas `api/pos/*` sem trim nem ""→null. Contrato em `docs/api/pos-sync.yaml` |
| D-20 | 2026-12-03 | Capacitor do 0.9: `@capacitor/core` e `@capacitor/android` 8.6.3 (dependências) e `@capacitor/cli` 8.6.3 (dev), a maior 8.x por semver (a 9.0.0 fica de fora, D-9). Sem plugins extras: barras do sistema e safe areas pelo SystemBars que já vem no core 8 (sem `@capacitor/status-bar`/`safe-area`), splash pelo tema `Theme.SplashScreen` do modelo (sem `@capacitor/splash-screen`). Ícone e splash gerados uma vez com `npx @capacitor/assets@4.0.0`, fora do `package.json`. Build exige **JDK 21** separado (Temurin): o JBR 25 do Android Studio atual não roda o Gradle 8.14.3 |

---

## Diário de sessões

Uma linha por sessão, mais recente no topo: `aaaa-mm-dd — o que foi feito — próximo passo`.

- 2026-12-16 — 2.6 foto do produto (D-42), extra pedido para a feira de 18/12: migration v5, escolher foto em
  Preços e custos e foto no card de Vender — conferir no celular; catálogo real pelo `npm run importar:planilha`
- 2026-12-11 — 2.5 trocar de celular / apagar dados (D-41): regra no domínio, tela com APAGAR, "Gerenciar espaço"
  do Android, backup automático desligado, numeração contínua no celular novo e venda só depois do primeiro pull;
  achado: o pull quebraria com o aparelho antigo de mesma letra (índice único) — fechar a Fase 2 com o sync real
- 2026-12-11 — 2.4 painel do PDV no Filament do `site-mimo` (M-106, D-40): catálogo, preços, aparelhos com convite,
  feiras, vendas por canal e divergências; 44 testes novos, 1242 verdes no MariaDB 11.8.9; pull do painel aplicado
  no SQLite do app — 2.5 bloquear limpar dados com outbox pendente
- 2026-12-11 — 2.3 cliente de sync no app (D-39): migration v4, push/pull com `CapacitorHttp`, versão adiada
  para cadastro pendente, chip ☁ e `#/sync`, servidor falso nos 3 bancos — 2.4 Filament no `site-mimo`
- 2026-12-09 — 2.2 pareamento por QR, token por aparelho e push/pull no `site-mimo` (M-105, D-38): conflito de
  cadastro, divergências em vez de recusa, 78 testes novos, 1198 verdes no MariaDB 11.8.9 — 2.3 cliente de sync
- 2026-12-09 — 2.1 tabelas `pos_*` no MariaDB do `site-mimo` (M-103, D-37): 4 migrations só com tabelas novas,
  ULID do celular, append-only também em massa, 1120 testes verdes no MariaDB 11.8.9 — 2.2 push/pull
- 2026-12-09 — Ensaio no Poco M8 Pro emulado (API 35, 1280×2772): 26 vendas a 59–75 ms, desfazer, reiniciar ok;
  achado: Voltar do Android fechava o app, corrigido com `@capacitor/app` (D-36) — próximo: roteiro no Poco real
- 2026-12-07 — Ensaio de feira, parte no Windows: check e e2e verdes, plugin de tela ligada compilado, APK debug
  conferido no emulador API 36 em modo avião (tela ligada, vibração, forçar parada, exportar, backup, modo Banca);
  Android 9/10 do emulador abrem em branco (WebView 69, precisa 111+); P6 = Poco M8 Pro; roteiro
  `docs/ensaio-de-feira.md` — Zocca roda o roteiro no Poco M8 Pro

- 2026-12-07 — 1.13 E2E Playwright (D-35): roteiro abrir feira → 3 vendas (dinheiro exato em 4 toques, troco,
  Pix) → conferir Pix → estorno → fechar com resumo e backup, no build de produção do modo e2e com o seed de
  exemplo, sem rede e sem erro no console; job `e2e` no CI (plano aprovado sem ajustes) — Ensaio de feira no
  celular para fechar a Fase 1

- 2026-12-07 — 1.12 Ajustes (D-34): seção Tela e toque com tema, manter a tela ligada só em Vender (plugin próprio
  com a flag na thread de interface, reaplicada ao voltar do segundo plano) e vibração leve com o
  `@capacitor/haptics`; chave Pix, nome e cidade adiados para a Fase 4 (plano aprovado com os ajustes do Zocca) —
  1.13 E2E Playwright

- 2026-12-07 — 1.11 Exportar CSV + backup (D-33): CSV no formato da aba Vendas (dividida = uma linha por
  pagamento, PIX, Obs.), CSV por item, backup JSON sem o hash do PIN, Documents/MimooPDV com recuo para a pasta
  do app, compartilhar e backup automático ao fechar a feira (plano aprovado com os ajustes do Zocca) — 1.12 Ajustes

- 2026-12-07 — 1.10 Preços e custos + modo Banca (D-32): preço novo como linha nova, custo da variante,
  filamentos e parâmetros versionados; modo Banca sem PIN (o Zocca aprovou o plano tirando o PIN) — 1.11 Exportar
  CSV + backup JSON

- 2026-12-07 — 1.9 Estoque (D-31): entrada de produção, ajuste por contagem, perda e histórico por SKU; barra de
  abas Vender · Feira · Estoque · Mais que vira o Cobrar com carrinho (escolha do Zocca); plano aprovado sem
  ajustes — 1.10 Preços e custos + PIN + modo Banca

- 2026-12-06 — 1.8 Feira (D-30): abrir com fundo de troco e Levar estoque, painel do dia (hoje e feira toda, Pix
  a conferir com 1 toque), fechar com contagem preenchida e resumo; plano aprovado pelo Zocca com 4 ajustes (chip-
  botão do local; contagem preenchida com "Tudo confere"; confirmação antes do último dia; "uma feira aberta" é
  regra local a revisar na Fase 2/3) — 1.9 Estoque

- 2026-12-03 — 1.7 Desfazer no toast, histórico do dia (fuso do aparelho) e estorno com motivo (D-29); plano
  aprovado pelo Zocca com 5 ajustes (UNIQUE no banco confirmado com teste; carrinho só volta se o atual estiver
  vazio; dia local com teste às 22:30; Pix estornado fora do "a conferir"; caronas em commits separados) — 1.8 Feira

- 2026-12-03 — 1.6 Pagamento: Dinheiro (exato, notas, teclado, troco), Pix a conferir, Cartão débito/crédito com
  parcelas e NSU, Outro, Dividir; contas bancárias em Ajustes (D-28); Concluir à prova de toque duplo. Plano
  aprovado pelo Zocca com 4 ajustes (id da venda na abertura + recusa de id repetido; contas com id e ativa/inativa,
  nome da hora e última por forma em settings; teclado com ⌫ e Limpar; P8 taxas da maquininha) — 1.7 Desfazer

- 2026-12-03 — 1.5 Tela Vender: grade, folha de variação, aviso "Vender mesmo assim?", carrinho com descontos e
  Cobrar → Dinheiro exato → Concluir (4 toques), toast e rolagem mantida; TanStack Query, Zustand e React Compiler
  (D-27). Plano aprovado pelo Zocca com opção A (painel provisório = começo do pagamento) e 4 ajustes (+1 só no
  click e toque longo cancelável com teste; seletor por card + React Compiler; PIN no modo Banca anotado na D-26;
  carrinho limpo, toast e mesma rolagem) — 1.6 Pagamento
- 2026-12-03 — 1.4 `registerSale` numa transação (D-25), domínio `sale`, migration v2 do cartão débito/crédito;
  plano aprovado pelo Zocca com mudança de escopo (o app só registra pagamento, QR Pix para a Fase 4, D-24) e dois
  ajustes (rateio do kit fora do desconto concedido; "vender mesmo assim" por aviso Sim/Não em qualquer aparelho, D-26)
  — 1.5 Vender
- 2026-12-03 — 1.3 Seed: `importSeed` numa transação (D-23), schema do seed como contrato do app, seed
  automático no dev web (privado ou exemplo fictício), tela Ajustes com "Importar catálogo"; plano aprovado pelo
  Zocca sem ajustes — conferir a importação no Android e seguir para o 1.4 `registrarVenda`
- 2026-12-03 — 1.2 ULID próprio (D-22), portas `Clock`/`IdGen`/`Outbox`/`SettingsRepo`/`DeviceRepo`, aparelho A
  criado na primeira abertura e composition root em `src/app/` com o banco ligado; plano aprovado pelo Zocca com 4
  ajustes; P6 atualizada — conferir o APK no S24 Ultra e seguir para o 1.3 Seed

- 2026-12-03 — 1.1 `Db` + adaptadores (better-sqlite3, sql.js, Capacitor) + migration v1 com gatilhos append-only
  (D-21); plano aprovado pelo Zocca com 5 ajustes — 1.2 Portas e composition root
- 2026-12-03 — `/design` só em modo dev (fora do build e do APK); Fase 0 fechada — 1.1 `Db` + migrations
- 2026-12-03 — 0.9 Capacitor 8.6.3 + APK debug (D-20) na sessão Local no Windows: Android Studio, JDK 21 e API 36
  instalados pelo Zocca; ícone, splash, safe areas e cor das barras por tema; `/design` conferida no S24 Ultra nos
  3 temas — esconder a `/design` e fechar a Fase 0
- 2026-12-03 — 0.11 CI no GitHub Actions (D-19): check + build em Linux e Windows, plano aprovado pelo dono — 0.9
  Capacitor no Windows
- 2026-12-03 — 0.10 Importador da planilha (D-18): seed + pendências privados, mapas de materiais e de produtos
  propostos para aprovação. Feito sem aprovação prévia do plano (Zocca dormindo, pediu para seguir) — aprovação dos
  mapas pelo dono; 0.11 CI

- 2026-12-03 — 0.8 Domínio `pix` (BR Code estático + CRC16) com testes primeiro e 100% de cobertura; feito
  em paralelo ao 0.6 e 0.7, sem esperar aprovação (Zocca dormindo) — 0.9 Capacitor
- 2026-12-03 — 0.7 Domínio `stock` com testes primeiro (saldo, venda/estorno, ajuste/perda, transferência, kit e
  rateio), 100% de ramos; feito em paralelo ao 0.6 e 0.8, sem aprovação prévia do plano (Zocca dormindo, pediu para
  seguir) — 0.8 Domínio `pix`
- 2026-12-03 — 0.6 Domínio `cost` com testes primeiro (Flor e Cobrinha), preço sugerido e margem real; 100% de
  cobertura mantida. Seguiu sem aprovação prévia do plano (Zocca dormindo, pediu para continuar) — 0.7 Domínio `stock`
- 2026-12-03 — 0.5 Domínio `money` com testes primeiro (vetores do §7.1) e 100% de ramos exigido no `check`;
  `--passWithNoTests` removido. Feito sem aprovação prévia do plano porque o Zocca pediu para seguir sozinho
  enquanto dormia — 0.6 Domínio `cost`
- 2026-12-03 — 0.4 Design system: tokens alinhados ao site, fontes locais, temas Padrão/Sol/Noite, Button, ColorChip,
  ProductTile, `/design`, logos WebP e teste de contraste nos 3 temas — 0.5 Domínio `money`
- 2026-12-02 — 0.3 READMEs de 3 linhas nas 7 pastas de `src/` com as regras de camada — 0.4 Design system
- 2026-12-02 — 0.2 ESLint flat config com fronteiras de camada, `fetch` e relógio bloqueados, 48 testes das regras;
  lint no `check`; `.npmrc` engine-strict — 0.3 Pastas com README

- 2026-12-02 — 0.1 Scaffold (Vite 8 + React 19 + TS 6.0 strict + Tailwind v4 + Vitest + Prettier); `check` verde no
  Node 24; logos recebidos e guardados para o 0.4 — 0.2 ESLint + Prettier
- 2026-12-02 — repositório criado com `CLAUDE.md`, `CONTEXTO.md`, `COORDENACAO.md` e `PROMPT-INICIAL.md` — 0.1 Scaffold
