# COORDENAÇÃO — Mimoo PDV

Painel de controle do desenvolvimento. O Claude **lê este arquivo no início de toda sessão** e **atualiza** as seções
"Estado atual", checklists, "Perguntas em aberto", "Decisões" e "Diário" no fim de cada bloco de trabalho.
A especificação está em `CONTEXTO.md`.

---

## Estado atual

- **Fase:** 0 — Fundamentos
- **Último passo concluído:** — (projeto ainda vazio)
- **Próximo passo:** 0.1 Scaffold
- **Bloqueios / aguardando o dono:** respostas P1–P6 (abaixo) antes do passo 0.10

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
- [ ] 0.1 Scaffold: Vite + React 19 + TypeScript 6.0.x strict (`noUncheckedIndexedAccess`) + Tailwind v4
      (`@tailwindcss/vite`), alias `@/`, `base: './'`, `server.host: true`. Scripts **cross-platform** (Windows):
      `dev`, `build`, `typecheck`, `lint`, `format`, `format:check`, `test`, `check`. Versões exatas;
      `package-lock.json` versionado. `.gitignore` (node_modules, dist, builds Android, `.env*` exceto
      `.env.example`, keystores, **`data/privado/`**, `CLAUDE.local.md`), `.gitattributes` (LF), `.editorconfig`,
      `.nvmrc` (24), `.env.example`.
- [ ] 0.2 ESLint flat config (`typescript-eslint` strict type-checked, react-hooks) com **fronteiras de camada** +
      Prettier.
- [ ] 0.3 Pastas `src/{domain,application,infra,features,ui,app,styles}` com um README de 3 linhas em cada.
- [ ] 0.4 Design system: tokens, fontes locais, temas Padrão/Sol/Noite, `Button`, `ColorChip`, `ProductTile`, tela
      `/design` (dev) com tudo nos 3 temas. Logos de `assets/brand/` convertidos para WebP leve.
- [ ] 0.5 Domínio `money` (§7.1).
- [ ] 0.6 Domínio `cost` (§7.2 — vetores Flor e Cobrinha).
- [ ] 0.7 Domínio `stock` (saldo, transferência, kit e rateio — §7.3–7.4).
- [ ] 0.8 Domínio `pix` (BR Code + CRC16 — §7.6).
- [ ] 0.9 Capacitor 8.x: appId `br.com.mimoolab.pdv`, nome "Mimoo PDV", Android, ícone e splash da marca, safe areas.
      APK debug abre a tela `/design` no celular.
- [ ] 0.10 Importador da planilha (`scripts/`, Node + Zod) lendo `data/privado/*.xlsx` → seed do schema novo +
      `data/mapa-materiais.json` proposto + lista de pendências para o dono.
- [ ] 0.11 CI no GitHub Actions: `npm ci` + `npm run check` em push/PR.

**Pronto quando:** CI verde; 100% dos ramos de `src/domain/` testados; Flor e Cobrinha batem com a planilha; APK
debug abre no celular; mapa de materiais **aprovado pelo dono**.

### Fase 1 — MVP offline, 1 celular
- [ ] 1.1 Interface `Db` + adaptador `better-sqlite3` (testes) + `@capacitor-community/sqlite` (Android) + adaptador
      web só para dev; migrations v1 com teste v1→vN.
- [ ] 1.2 Portas e composition root (`Clock`, `IdGen` ULID, repositórios, `Outbox` que só grava).
- [ ] 1.3 Seed: importar o catálogo aprovado (script + botão em Ajustes).
- [ ] 1.4 Caso de uso `registrarVenda` (transação única, snapshot, short_code, movimentações, outbox) + integração.
- [ ] 1.5 Tela **Vender**: grade, filtros, sheet de variação, carrinho, barra "Cobrar".
- [ ] 1.6 Pagamento: dinheiro com troco, Pix com QR em tela cheia, cartão, dividir.
- [ ] 1.7 Desfazer (5 s) + histórico + estorno com motivo.
- [ ] 1.8 **Feira**: abrir, levar estoque, painel do dia, fechar (resumo, divergências, sobra volta ao Ateliê).
- [ ] 1.9 **Estoque**: entrada de produção, ajuste, perda, histórico por SKU.
- [ ] 1.10 **Preços e custos** (dono) + PIN + **modo Banca**.
- [ ] 1.11 Exportar CSV + backup JSON + compartilhar.
- [ ] 1.12 Ajustes: chave Pix, nome/cidade, contas bancárias, tema, manter tela ligada, vibração.
- [ ] 1.13 E2E Playwright: abrir feira → 3 vendas → estorno → fechar.

**Pronto quando:** o "Ensaio de feira" (abaixo) passa em modo avião num Android de entrada.

### Fase 2 — Sync com o site (parte no repositório do site)
- [ ] 2.1 Migrations Laravel/MariaDB espelhando o modelo + `pos_devices` + `processed_ops`.
- [ ] 2.2 Endpoints push/pull + Sanctum por aparelho + testes Pest/PHPUnit.
- [ ] 2.3 Cliente de sync no app (mutex, push → pull, backoff, indicador).
- [ ] 2.4 Filament: catálogo/custos/preços, feiras, vendas por canal, divergências.
- [ ] 2.5 Bloquear limpar dados/trocar aparelho com outbox pendente.

**Pronto quando:** push duplicado não duplica; preço alterado no Filament chega ao app; vendas aparecem no Filament.

### Fase 3 — Vários celulares
- [ ] 3.1 Aparelhos (letra, papel) e alocação por aparelho.
- [ ] 3.2 Transferência entre aparelhos por QR assinado, sem rede.
- [ ] 3.3 Relatório consolidado da feira após o sync.
- [ ] 3.4 (Opcional) sync local via Nearby Connections — só com decisão registrada.

### Fase 4 — Relatórios e extras
Lucro por feira/produto/cor, curva ABC, sugestão de produção, impressão ESC/POS Bluetooth, leitura de QR/código de
barras, XLSX, adaptador Mercado Pago (quando online), avaliar Capacitor 9.

---

## Ensaio de feira (critério da Fase 1 e rotina antes de cada feira)

Técnico (APK release, **modo avião** do início ao fim, Android de entrada):
- [ ] Abrir feira de teste e levar estoque.
- [ ] 100 vendas variadas (1 item, vários, variação, kit, desconto, dinheiro com troco, Pix, cartão, dividido);
      cronometrar 10: < 5 s do primeiro toque ao toast.
- [ ] 3× Desfazer e 2 estornos pelo histórico.
- [ ] Forçar parada do app logo após concluir uma venda → reabrir → venda está lá. Reiniciar o celular → tudo lá.
- [ ] Zerar um SKU → card "esgotado". Alternar temas Sol e Noite.
- [ ] Modo Banca: custos/lucro somem, estorno pede PIN.
- [ ] Fechar a feira: resumo confere. Exportar CSV (abre certo no Excel) e backup.
- [ ] Anotar consumo de bateria em 1 h de uso.

Pix (com internet, uma vez por chave): QR de R$ 1,00 lido e pago por **dois apps de bancos diferentes**; nome, cidade
e valor corretos; dinheiro caiu na conta certa.

Antes de sair: catálogo/preços conferidos, estoque levado registrado, backup do dia anterior, power bank, maquininha
carregada com chip, troco, placa com QR Pix sem valor, papel e caneta.
Depois: conferir Pix pendentes, fechar feira, exportar, backup, anotar o que travou → vira tarefa.

---

## Perguntas em aberto (para o dono)

| # | Pergunta | Resposta |
|---|---|---|
| P1 | A embalagem entra no custo de cada peça? (a planilha não soma; o app propõe somar) | |
| P2 | Mapa material → filamento: aprovar o arquivo gerado no passo 0.10 | |
| P3 | Quais produtos têm variações reais (cor, material, tamanho) e quantas unidades de cada? | |
| P4 | Chave Pix, nome (≤ 25) e cidade (≤ 15) do recebedor; conta bancária de cada forma de pagamento | |
| P5 | Fontes e tokens oficiais do site: copiar o tema do `site-mimo` para alinhar o design? | |
| P6 | Aparelho de teste: modelo e versão do Android do celular que será usado nas feiras | |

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
| D-7 | 2026-12-02 | Pagamentos: Pix estático gerado offline + maquininha avulsa; Mercado Pago integrado só na Fase 4 |
| D-8 | 2026-12-02 | Repositório separado do site; tokens de design copiados e alinhados à mão |
| D-9 | 2026-12-02 | Node 24 LTS; Capacitor 8.x (não 9.0 até os plugins suportarem); TypeScript 6.0.x (typescript-eslint ainda não suporta 7); versões exatas |

---

## Diário de sessões

Uma linha por sessão, mais recente no topo: `aaaa-mm-dd — o que foi feito — próximo passo`.

- 2026-12-02 — repositório criado com `CLAUDE.md`, `CONTEXTO.md`, `COORDENACAO.md` e `PROMPT-INICIAL.md` — 0.1 Scaffold
