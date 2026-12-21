# Plan: Interface web local (Nuxt 4 + Nuxt UI) do oh-my-sdd

## Decisões arquiteturais

- **UI em subpasta `ui/` (Nuxt 4 + `@nuxt/ui` + Tailwind, `ssr: false`).** App Nuxt isolado com `package.json` próprio (Node 22+ apenas para dev/build). `nuxt generate` emite SPA estática em `ui/.output/public` (com `200.html` como fallback de SPA). O pacote CLI não ganha dependência de runtime Nuxt; `files` do `package.json` raiz passa a incluir `ui/.output/public` para distribuição.
- **Servidor de runtime embutido (`lib/ui/server.js`) em Node ≥18.18.** Usa apenas `node:http`, `node:fs`, `node:path`. Serve os arquivos estáticos de `ui/.output/public` e a API JSON em `/api/*`, bound em `127.0.0.1`. Se o build não existir, responde 503 com instrução de build (`npm --prefix ui run generate`).
- **Estado de processo em `~/.oh-my-sdd/ui.json`.** `{ pid, port, url, startedAt }`. Singleton: `ui ensure`/`ui serve` primeiro consultam `GET /api/health` com timeout curto (~300ms); se já saudável, reutilizam a instância. `stop` lê o PID e envia `SIGTERM`.
- **Registro global de projetos em `~/.oh-my-sdd/projects.json`.** `{ version: 1, projects: [{ id, name, path, addedAt, lastSeenAt }] }`, `id = base64url(path.resolve(path))`. Upsert idempotente por `path`. Populado por `ui ensure` (e hook) quando `cwd` tem `.oh-my-sdd/`, e pela UI (add/remove manual). Paths saem do registro só por remoção explícita.
- **CLI `lib/commands/ui.js`:** despacho de `serve | ensure | stop | status | install | uninstall`, registrado em `bin/oh-my-sdd.js`.
  - `serve [--port N] [--open]`: processo em primeiro plano.
  - `ensure [--hook]`: garante singleton; registra o `cwd` se tem `.oh-my-sdd/`; abre browser conforme política A1 (abre se iniciou a instância agora, ou sempre se `OH_MY_SDD_UI_ALWAYS_OPEN=1`; suprime com `OH_MY_SDD_UI_NO_OPEN=1`); `--hook` é drop-in nonblocking (sem stdout, spawna `serve` destacado e sai 0 imediatamente; falhas silenciosas).
  - `stop`, `status`: controlam/consultam `ui.json` + `/api/health`.
  - `install`/`uninstall`: editam `~/.claude/settings.json` (merge-safe, preservando hooks de terceiros) com uma entrada `SessionStart` marcada por `oh-my-sdd ui ensure --hook`.
- **Abertura de browser:** `child_process.spawn` destacado, por plataforma — `xdg-open <url>` (linux), `open <url>` (darwin), `cmd /c start "" <url>` (win32). Falha silenciosa.
- **Extração de artefatos em `lib/ui/projects.js` (Node, servidor).** Derivação de fase com a mesma prioridade de `lib/commands/report.js` (session ativa > checkboxes > artefatos). Lê `spec.md`, `plan.md`, `tasks.md`, `runtime/review/<slug>/summary.json`, `runtime/review/<slug>/REVIEW.md` e `constitution.md`. "Pedido" = seção `## ... Intenção e Visão Geral` literal do `spec.md`; "Montado" = tarefas concluídas (títulos das linhas `- [x]`), contagem `done/total`, títulos do `plan.md`, veredito + seats do review. Nunca escreve em specs.
- **Config de review em `lib/ui/review-config.js`.** Mesmo schema de `lib/commands/review.js`: `{ enabled, alwaysRun, reviewers: [{model, persona}], options: { maxParallel, quorum, grounding } }`. Leitura ausente/inválida = estado desabilitado em memória (não cria arquivo). Escrita mescla sobre o JSON existente (preserva campos desconhecidos, ex. `chair`), grava via arquivo temporário + `rename` no mesmo diretório, só depois de validar.
- **Front-end Nuxt 4 (`ui/app/`):** rotas `/` (projetos), `/projects/[id]` (constitution + specs), `/projects/[id]/specs/[slug]` (feature), `/projects/[id]/review` (form). Header global com `<UColorModeSwitch />`; `colorMode: { preference: 'system' }` no `nuxt.config.ts` (default `system`, toggle do componente persiste). Markdown renderizado no cliente com `marked` + `isomorphic-dompurify` (dependências apenas de `ui/`), sem HTML cru executável.

## Esquema de dados / API

`~/.oh-my-sdd/projects.json`:
```json
{ "version": 1, "projects": [ { "id": "L2hvbWUv...", "name": "oh-my-sdd", "path": "/home/u/projetos/oh-my-sdd", "addedAt": "ISO", "lastSeenAt": "ISO" } ] }
```

`~/.oh-my-sdd/ui.json`:
```json
{ "pid": 12345, "port": 4780, "url": "http://127.0.0.1:4780", "startedAt": "ISO" }
```

API (todas JSON; `<id>` = id do registro, nunca path cru):
- `GET /api/health` → `{ ok: true, version, pid, port }`
- `GET /api/projects` → `{ projects: ProjectSummary[] }`
- `POST /api/projects` `{ path }` → `{ project }` (400 se sem `.oh-my-sdd/`)
- `DELETE /api/projects/<id>` → `{ ok: true }`
- `GET /api/projects/<id>` → `{ project, constitution: { present, markdown }, specs: SpecSummary[] }`
- `GET /api/projects/<id>/specs/<slug>` → `{ slug, phase, tasks, review, pedido, montado, files: { spec, plan, tasks, reviewMd } }`
- `GET /api/projects/<id>/review-config` → `{ config, source: 'file' | 'default', invalid?: boolean }`
- `PUT /api/projects/<id>/review-config` `{ config }` → `{ config }` (400 com `errors[]` se inválido)

`ProjectSummary`: `{ id, name, path, available, hasConstitution, specCount, lastSeenAt }` (`available: false` quando path sumiu do disco).
`SpecSummary`: `{ slug, phase, tasksDone, tasksTotal, verdict, pedido }`.
`config`: `{ enabled: boolean, alwaysRun: boolean, reviewers: [{ model: string, persona: Persona }], options: { maxParallel: 1..8, quorum: 'veto', grounding: boolean } }`.
`persona` ∈ `['code-reviewer','security-auditor','performance-engineer','backend-architect','test-engineer','debugger']`.

## Bibliotecas e dependências

- **Pacote raiz:** nenhuma nova dependência de runtime (constitution §2). Testes com `node:test` + `node:assert` (built-in, Node ≥18).
- **`ui/` (isolada, informada no spec):** `nuxt` 4.x, `@nuxt/ui` (Nuxt UI v4), `tailwindcss`, `marked`, `isomorphic-dompurify`. Justificativa: pedido explícito do usuário para Nuxt 4 + Nuxt UI; sanitização de Markdown é requisito de segurança do spec.

## Global Constraints

- **CLI:** Node ≥18.18.0 (`engines` inalterado), ESM puro, sem `require`; servidor embutido não usa API de Node >18.
- **UI:** Nuxt 4 + `@nuxt/ui` + `tailwindcss`, `ssr: false`, `nuxt generate` → `ui/.output/public`; `colorMode.preference = 'system'`; `<UColorModeSwitch />` no header.
- **Rede:** somente `127.0.0.1`; nenhuma chamada externa; nenhum segredo/token.
- **Escrita em disco:** `~/.oh-my-sdd/projects.json`, `~/.oh-my-sdd/ui.json`, planos de projeto `.oh-my-sdd/config/review.json`, e `~/.claude/settings.json` só em `ui install/uninstall` (merge-safe). Nunca escrever em `specs/`, `runtime/`, código ou fora dos projetos registrados.
- **Path safety:** validar path resolvido contra o registro; rejeitar traversal em rotas estáticas e de slug; slug restrito a diretório existente em `.oh-my-sdd/specs/`.
- **Review schema:** idêntico ao consumo de `lib/commands/review.js` (`enabled === true` + `reviewers[].model` não vazio para rodar).
- **Docs:** EN (`docs/*.md`) + PT (`*.pt.md`) + entrada no `nav` do `mkdocs.yml`; README atualizado.
- **Verificação:** `node --test` para módulos Node; `node bin/oh-my-sdd.js ui ...` para CLI; `npx oh-my-sdd review config --json` para provar compatibilidade da config; build `ui/` com Node 22+.

## Review Focus

- **Path traversal:** `/api/projects/../../etc` e `specs/../../` → 400/404; testes unitários em `projects.js` e `server.js` com `..`, `%2e%2e`, path absoluto, symlink fora do registro.
- **Slug inexistente / projeto sumido:** 404 com mensagem, UI mostra estado vazio/indisponível.
- **review.json ausente vs inválido vs válido:** ausente = default, não cria arquivo; inválido = default com aviso; válido = formulário preenchido. Round-trip: salvar pela API e ler com `npx oh-my-sdd review config --json` → `reason: 'enabled'`.
- **review.json fora do schema:** `enabled:true` sem revisores → rejeitado 400; `maxParallel` fora 1–8 → 400; persona inválida → 400; campos desconhecidos preservados na gravação.
- **Corrida de escrita:** duas gravações concorrentes em `review.json` — escrita atômica (tmp + rename) não corrompe.
- **Singleton/potência:** `ui ensure` concorrente (duas sessões simultâneas) não deixa dois servidores nem dois PIDs válidos; porta ocupada por terceiro retorna erro acionável e hook não quebra.
- **Hook global:** settings.json com hooks de terceiros preservados; `uninstall` remove só o marcador oh-my-sdd; JSON inválido não destrói o arquivo.
- **Markdown/XSS:** spec contendo `<script>`/`<img onerror>` não executa na UI (sanitização no cliente).
- **Node antigo:** CLI em Node 18 consegue servir o build estático (testado com `/home/.../v18.18.2/bin/node`).
- **Browser ausente:** `xdg-open` inexistente → falha silenciosa, servidor continua de pé.

## Interfaces por tarefa

- **T1 — `lib/ui/registry.js`** (produz): `getRegistryPath()`, `listProjects()`, `upsertProject(path)`, `removeProject(id)`, `findProject(id)`, `projectId(path)`; grava `~/.oh-my-sdd/projects.json` atomicamente. Consome: nada. Testes `test/ui-registry.test.js`.
- **T2 — `lib/ui/review-config.js`** (produz): `PERSONAS` (lista fixa, mesma de `review.js`), `readReviewConfig(projectPath)` → `{ config, source, invalid }`, `validateReviewConfig(cfg)` → `{ ok, errors, config }`, `writeReviewConfig(projectPath, cfg)` (valida, mescla, atômico). Consome: T1 apenas para path do projeto. Testes `test/ui-review-config.test.js`.
- **T3 — `lib/ui/projects.js`** (produz): `readProject(project)` → `{ project: ProjectSummary, constitution, specs }`; `readSpec(projectPath, slug)` → detalhe da feature (pedido, montado, files, phase, tasks, review). Consome: T1 (`findProject`). Testes `test/ui-projects.test.js` (fixture temporária com `.oh-my-sdd/`).
- **T4 — `lib/ui/server.js`** (produz): `createUiServer({ publicDir })` → servidor `node:http` com rotas do contrato acima, static serving com `200.html` fallback, `startUiServer({ port, publicDir })` → `{ server, port, url }`. Consome: T1, T2, T3. Testes `test/ui-server.test.js` (sobe em porta efêmera 0 e exercita rotas/erros/traversal).
- **T5 — `lib/commands/ui.js` + `bin/oh-my-sdd.js`** (produz): subcomandos `serve|ensure|stop|status|install|uninstall`; estado `~/.oh-my-sdd/ui.json`; abertura de browser por SO; hook global merge-safe (`~/.claude/settings.json`) com marcador `oh-my-sdd ui ensure --hook`; `--help` atualizado. Consome: T4 (`startUiServer`), T1 (`upsertProject`).
- **T6 — Scaffold `ui/`** (produz): `ui/package.json` (`dev`, `generate`), `ui/nuxt.config.ts` (`ssr: false`, módulo `@nuxt/ui`, css, `colorMode.preference: 'system'`, devProxy de `/api` → `http://127.0.0.1:4780` para dev), `ui/app/app.vue` (`<UApp><NuxtLayout><NuxtPage/></NuxtLayout></UApp>`), `ui/app/layouts/default.vue` com header contendo `<UColorModeSwitch />` e nav, `ui/app/assets/css/main.css`, `ui/app/composables/useApi.ts` (fetch tipado aos endpoints). Consome: contrato de T4.
- **T7 — Páginas Nuxt** (produz): `index.vue` (lista de projetos + form add path), `projects/[id].vue` (constitution + specs), `projects/[id]/specs/[slug].vue` (pedido/montado + arquivos markdown), `projects/[id]/review.vue` (form review config com validade/erros/toast). Consome: T6, contrato T4.
- **T8 — Build e distribuição** (produz): `ui/.output/public` gerado; `package.json` raiz `files` inclui `ui/.output/public`; script `build:ui` (usa Node 22+, ex. `npm --prefix ui run generate`); `lib/ui/server.js` resolve `publicDir` a partir de `REPO_ROOT/ui/.output/public` e responde erro claro se ausente. Consome: T6, T7.
- **T9 — Docs EN/PT + README** (produz): página `docs/ui.md` + `docs/ui.pt.md`, nav no `mkdocs.yml`, seção no `docs/cli.md`/`cli.pt.md` e README. Consome: comandos T5, rotas T7.

## Alternativas consideradas

- **Nuxt com SSR + Nitro (`node-server`) em runtime:** descartada — exigiria Node 22+ no runtime do CLI, quebrando `engines >=18.18.0` da constitution, e empacotaria o servidor Nitro inteiro no pacote. SPA estática + `node:http` embutido dá o mesmo UX com runtime Node 18.
- **Servidor em processo separado do hook via `npx nuxt dev`:** descartada — sobe uma instância de desenvolvimento pesada e lenta, exige `node_modules` da UI e Node 22 a cada sessão.
- **Varredura de `~/projetos` para achar projetos:** descartada (A2b) — lenta/imprevisível e cruza à direita de qualquer raiz; registro explícito é determinístico.
- **Resumo gerado por LLM:** descartada (A1/P5) — custo/latência e não-determinismo; extração literal dos artefatos cumpre o pedido.
- **Duplicar parser de review.json do CLI em `ui.js`:** descartada — um módulo `review-config.js` serve servidor e testes; `review.js` continua sendo o consumidor canônico, validado por round-trip.

## Justificativa de complexidade

- **Quatro módulos em `lib/ui/`:** cada um tem consumidor real distinto (registry ← command + server; projects ← server; review-config ← server + testes; server ← command) e mantém `ui.js` fino. Nada além disso: sem camadas/DI/injeção.
- **Servidor HTTP próprio (sem express):** `node:http` + roteamento por regex/segmentos cobre 8 rotas; evita nova dependência de runtime proibida pela constitution. Complexidade concentrada em `lib/ui/server.js`, testada por API real em porta efêmera.
- **Dependências no `ui/` (`marked` + `isomorphic-dompurify`):** resolve renderização e sanitização de Markdown sem parser/sanitizador próprios; ficam no bundle estático e não tocam o pacote raiz.
- **`node:test`:** runner built-in do Node 18 — verificação executável sem test framework novo (constitution §5).
