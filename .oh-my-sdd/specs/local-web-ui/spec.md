# Spec: Interface web local (Nuxt 4 + Nuxt UI) do oh-my-sdd

## 1. Intenção e Visão Geral

Hoje o oh-my-sdd é operado só via terminal (skills + `npx oh-my-sdd ...`). Esta feature adiciona uma **interface web local servida em localhost** pelo próprio oh-my-sdd, aberta automaticamente no browser do usuário quando uma sessão de agente de codificação começa.

A interface tem dois trabalhos, e só esses: **(1) configurar o council de review** do projeto selecionado (mesmo contrato de `.oh-my-sdd/config/review.json` que a skill `oh-my-sdd-review-config` e o `review.js` já usam) e **(2) visualizar os projetos SDD** — constitution, specs criadas por tarefa, com um resumo curto do que foi pedido e do que foi montado, fase, progresso de tarefas e resultado do review.

O desenvolvimento continua acontecendo no terminal com as skills; a interface não edita specs, constitution nem código — é console de leitura + configuração de review.

Prioridade central: **zero cerimônia para o usuário ver o estado do SDD e ajustar o review, sem sair do browser.** A UI é construída com Nuxt 4 + Nuxt UI (pedido explícito do usuário), design moderno, light/dark com default `system`.

## 2. Premissas e Ambiguidades

Premissas assumidas (não fixadas pelo pedido):

- **P1 — App web em subpasta.** O código Nuxt vive em `ui/` (ou `web/`) com `package.json` próprio, para não misturar as dependências de runtime do pacote CLI (constitution: runtime deps só `chalk`, `inquirer`, `ora`). O pacote npm continua Node ≥18.18.
- **P2 — Servidor de runtime leve.** Nuxt 4 exige Node 22+ (verificado na doc oficial). Para não quebrar o `engines` do pacote, a UI é gerada como SPA estática (`nuxt generate`, `ssr: false`) e servida por um servidor `node:http` embutido em `lib/` (compatível com Node 18) que expõe também a API JSON local. Node 22 é necessário apenas para build/desenvolvimento da pasta `ui/`.
- **P3 — Sem rede externa.** Tudo é localhost; nenhuma chamada de rede externa, nenhum token, nenhum telemetria. Bind em `127.0.0.1` apenas.
- **P4 — Registro global de projetos.** Como o CLI é instalado globalmente mas os projetos vivem em pastas arbitrárias, um registro em `~/.oh-my-sdd/projects.json` lista os projetos conhecidos. É alimentado pelo hook de sessão (registra o `cwd` quando existe `.oh-my-sdd/`) e por adição manual na UI.
- **P5 — Resumo determinístico.** "O que foi pedido" e "o que foi montado" são extraídos deterministicamente dos artefatos existentes (seções do `spec.md`, progresso do `tasks.md`, `plan.md`, `runtime/review/<slug>/summary.json`) — sem LLM, sem custo, instantâneo, e visível como texto literal do próprio artefato.
- **P6 — Personas fixas do council.** A lista de personas no seletor é a mesma de `lib/commands/review.js` (`code-reviewer`, `security-auditor`, `performance-engineer`, `backend-architect`, `test-engineer`, `debugger`). IDs de modelo são texto livre (os IDs do `/model` do usuário — nunca inventados).

Ambiguidades apresentadas para decisão (opção recomendada primeiro):

- **A1 — Quando abrir o browser.** O pedido diz "sempre que o claude abrir, abrir e disponibilizar". (a) *Recomendado:* o hook garante o servidor singleton sempre ligado; abre o browser quando o servidor sobe agora ou quando a página não está aberta, e oferece `OH_MY_SDD_UI_ALWAYS_OPEN=1` para abrir em toda sessão. (b) Abrir uma aba nova em **toda** sessão de agente. (c) Só garantir o servidor; abrir o browser só manualmente.
- **A2 — Descoberta de projetos.** (a) *Recomendado:* registro `~/.oh-my-sdd/projects.json` (hook registra projetos com `.oh-my-sdd/`, UI permite adicionar/remover por path). (b) Varredura automática de um diretório raiz configurável (ex: `~/projetos`) procurando `.oh-my-sdd/`.
- **A3 — Escopo de agentes que disparam o auto-open.** (a) *Recomendado:* Claude Code via hook global `SessionStart` em `~/.claude/settings.json`, instalado por `oh-my-sdd ui install` (escrita global só em comando explícito do usuário). (b) Também instalar hooks nativos de outros agentes suportados pelo `export` (Cursor/Codex/Gemini).
- **A4 — Porta.** *Recomendado:* padrão fixo `4780`, sobrescrevível por `--port` ou `OH_MY_SDD_UI_PORT`; se ocupada por outra instância oh-my-sdd, reusa via health check; se ocupada por outra coisa, falha com mensagem clara.

## 3. Requisitos Funcionais (EARS/GEARS)

### Comandos CLI e ciclo de vida do servidor

- **[Req-01]** **When** o usuário executa `npx oh-my-sdd ui serve [--port N] [--open]`, o sistema **shall** servir a SPA da UI e a API JSON em `http://127.0.0.1:<porta>` (default 4780), em primeiro plano até `Ctrl+C`.
- **[Req-02]** **When** o usuário executa `npx oh-my-sdd ui ensure`, o sistema **shall** garantir instância singleton: se o servidor já responde no `/api/health`, não inicia outro; caso contrário, inicia em background (desacoplado), grava PID/porta em `~/.oh-my-sdd/ui.json` e aguarda o health check ficar pronto antes de retornar.
- **[Req-03]** **When** `ui ensure` inicia o servidor (e `--open`/política A1 mandar), o sistema **shall** abrir a URL no browser padrão do SO (comando por plataforma: `xdg-open` Linux, `open` macOS, `start` Windows), falhando em silêncio se não houver browser.
- **[Req-04]** **If** o processo falhar em subir ou a porta estiver ocupada por terceiro, o sistema **shall** sair com código diferente de 0 e mensagem acionável, sem derrubar nem travar a sessão do agente que chamou o hook.
- **[Req-05]** **When** o usuário executa `npx oh-my-sdd ui stop` / `ui status`, o sistema **shall** encerrar a instância registrada / reportar se está no ar, porta e número de projetos registrados.
- **[Req-06]** **When** o usuário executa `npx oh-my-sdd ui install` / `ui uninstall`, o sistema **shall** registrar/remover (merge-safe, preservando hooks de terceiros) uma entrada `SessionStart` em `~/.claude/settings.json` que executa `npx -y oh-my-sdd ui ensure` de forma fail-silent e não bloqueante.
- **[Req-07]** **When** o SessionStart hook dispara com `cwd` atual, o sistema **shall** registrar (upsert por path resolvido) o projeto em `~/.oh-my-sdd/projects.json` **se** `cwd` contiver `.oh-my-sdd/`; senão, apenas garante o servidor sem registrar.

### Registro e visualização de projetos

- **[Req-08]** **When** a UI carrega, o sistema **shall** listar os projetos do registro com nome, path, indicador de constitution presente, contagem de specs e timestamp visto-por-último.
- **[Req-09]** **When** um projeto registrado não existe mais no disco, o sistema **shall** marcá-lo como "indisponível" na lista e permitir removê-lo do registro, sem erro fatal.
- **[Req-10]** **When** o usuário adiciona um path manualmente na UI, o sistema **shall** validar que existe `.oh-my-sdd/` nesse path e o gravar no registro; **If** o path for inválido, o sistema **shall** rejeitar com mensagem clara sem gravar.
- **[Req-11]** **When** o usuário abre um projeto, o sistema **shall** exibir a constitution (renderizada em markdown) e a lista de features SDD do projeto (slug, fase, tarefas concluídas/total, veredito de review quando houver).
- **[Req-12]** **When** o usuário abre uma feature (slug), o sistema **shall** exibir:
  - **Pedido:** trecho literal da seção "Intenção e Visão Geral" do `spec.md`;
  - **Montado:** resumo objetivo montado dos artefatos presentes — decisões/títulos do `plan.md`, progresso das tarefas do `tasks.md` e veredito + findings do review (`summary.json`);
  - acesso às visões completas de `spec.md`, `plan.md`, `tasks.md` e `REVIEW.md` (renderizadas).
- **[Req-13]** **While** uma feature está sem `spec.md`/`plan.md`/`tasks.md`/review, o sistema **shall** exibir o estado vazio correspondente, nunca erro.

### Configuração de review

- **[Req-14]** **When** o usuário abre a tela de review de um projeto selecionado, o sistema **shall** carregar `.oh-my-sdd/config/review.json` e exibir `enabled`, `alwaysRun`, lista de revisores (`model` + `persona`), `maxParallel`, `quorum` e `grounding`; **If** ausente ou inválido, o sistema **shall** exibir o estado padrão desabilitado (`enabled: false`, sem revisores) sem criar arquivo.
- **[Req-15]** **When** o usuário salva a configuração de review, o sistema **shall** validar (enabled/alwaysRun booleanos; ≥1 revisor com `model` não vazio quando `enabled=true`; `persona` em lista fixa; `maxParallel` inteiro 1–8) e gravar `.oh-my-sdd/config/review.json` com o schema exato consumido por `lib/commands/review.js`, de forma atômica (write temporário + rename ou escrita direta segura).
- **[Req-16]** **When** o usuário adiciona/remove revisores, o sistema **shall** permitir múltiplos pares `model` + `persona` distintos na mesma config, com botão de remover por linha.
- **[Req-17]** **If** a gravação falhar (permissão, path inválido), o sistema **shall** reportar erro na UI preservando o conteúdo anterior do arquivo.

### UI / UX

- **[Req-18]** **When** a UI abre pela primeira vez sem preferência salva, o sistema **shall** seguir o tema do sistema operacional (`light`/`dark` via `prefers-color-scheme`), com toggle manual persistido no browser.
- **[Req-19]** **While** o usuário navega entre projetos/features/config, o sistema **shall** buscar os dados da API local com estados de loading e erro claros, com componentes Nuxt UI (layout com sidebar, cards, badges, formulários, switch, select, toast).

## 4. Critérios de Aceite

- [ ] `npx oh-my-sdd ui serve` sobe em `127.0.0.1:4780` e serve a UI Nuxt 4 + Nuxt UI; `/api/health` responde.
- [ ] `npx oh-my-sdd ui ensure` é idempotente: segunda chamada não cria segundo processo; browser abre conforme política A1.
- [ ] `npx oh-my-sdd ui install` registra hook `SessionStart` global preservando hooks de terceiros; `uninstall` remove só o do oh-my-sdd.
- [ ] Abrir o Claude Code num projeto com `.oh-my-sdd/` registra o projeto no registro e deixa a UI disponível em localhost.
- [ ] Lista de projetos reflete registry; projeto sumido aparece indisponível e removível; add manual valida `.oh-my-sdd/`.
- [ ] Página do projeto mostra constitution renderizada e specs com fase/progresso/veredito.
- [ ] Página da feature mostra resumo "pedido" (spec) e "montado" (plan/tasks/review) + visões completas.
- [ ] Tela de review lê `review.json` ausente como desabilitado (sem criar) e salva config que `npx oh-my-sdd review config --json` lê como `enabled` com os mesmos revisores.
- [ ] Validações de review rejeitam config inválida com mensagem clara e não corrompem o arquivo.
- [ ] Tema inicia seguindo o sistema e o toggle light/dark persiste (componente ColorModeSwitch do UI nuxt).
- [ ] Docs EN/PT + `mkdocs.yml` nav descrevem a UI, comandos `ui` e o auto-open; README atualizado.

## 5. Non-Functional Requirements and Contracts

- **Stack da UI:** Nuxt 4 + `@nuxt/ui` + `tailwindcss`, em pasta própria `ui/` (Node 22+ para dev/build). Runtime do servidor embutido no pacote CLI em Node ≥18.18 ESM, sem novas dependências de runtime do pacote (usa `node:http`, `node:fs`, `node:path`, `node:child_process`).
- **Entrega do build:** SPA gerada (`nuxt generate`) incluída no pacote npm (`files`) e servida pelo servidor embutido; dev usa `nuxt dev` na pasta `ui/`.
- **API local (contrato):** somente em `127.0.0.1`; rotas JSON mínimas — `GET /api/health`, `GET /api/projects`, `POST /api/projects`, `DELETE /api/projects`, `GET /api/projects/:id`, `GET /api/projects/:id/specs/:slug`, `GET/PUT /api/projects/:id/review-config`. **Nunca** aceitar path arbitrário fora dos projetos registrados (path traversal proibido — resolver e validar contra a lista do registro).
- **Escrita no disco:** restrita a `~/.oh-my-sdd/projects.json`, `~/.oh-my-sdd/ui.json`, `~/.claude/settings.json` (apenas em `ui install/uninstall` explícito, merge-safe) e `.oh-my-sdd/config/review.json` de projeto registrado. Nenhuma escrita em `specs/`, `runtime/` ou código.
- **Segurança:** sem rede externa; sem segredos; conteúdo Markdown renderizado com sanitização (sem HTML cru executável/script). JSON de entrada validado no servidor.
- **Compatibilidade CLI:** `engines` continua `>=18.18.0`; o servidor embutido não pode depender de recursos de Node >18. Se `ui/` não tiver build disponível, o comando informa para buildar/desenvolver com Node 22.
- **Docs:** MkDocs EN + PT (`*.pt.md`) e nav atualizada junto com o código.
