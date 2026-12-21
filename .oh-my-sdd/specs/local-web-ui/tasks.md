# Tasks: Interface web local (Nuxt 4 + Nuxt UI) do oh-my-sdd

## Tasks

- [x] 1. Registrar projetos globalmente (registro `~/.oh-my-sdd/projects.json`)
      altera: lib/ui/registry.js, test/ui-registry.test.js
      consome: —
      produz: getRegistryPath(), listProjects(), upsertProject(path), removeProject(id), findProject(id), projectId(path)
      verifica: `node --test test/ui-registry.test.js` (cria temp HOME, upsert idempotente, add/remove, id base64url estável, JSON atômico)
      rastreia: Req-08, Req-09, Req-10
      passos:
        1. escrever teste que falha (RED) — registry vazio, upsert, duplicado, remove, path inexistente
        2. rodar e confirmar falha
        3. implementar módulo (fs/path/os, escrita tmp + rename)
        4. rodar e confirmar verde

- [x] 2. Ler/validar/gravar config de review (schema do `review.js`)
      altera: lib/ui/review-config.js, test/ui-review-config.test.js
      consome: projectId/findProject (T1)
      produz: PERSONAS, readReviewConfig(projectPath) → { config, source, invalid }, validateReviewConfig(cfg) → { ok, errors, config }, writeReviewConfig(projectPath, cfg)
      verifica: `node --test test/ui-review-config.test.js` (ausente = default sem criar arquivo; inválido = default+invalid; validação de enabled/alwaysRun/reviewers/persona/maxParallel 1–8; merge preserva `chair`; tmp+rename; round-trip com `node bin/oh-my-sdd.js review config --json`)
      rastreia: Req-14, Req-15, Req-16, Req-17
      passos:
        1. escrever testes que falham (RED) cobrindo schema, erros e round-trip
        2. rodar e confirmar falha
        3. implementar módulo (fs, path)
        4. rodar e confirmar verde

- [x] 3. Extrair artefatos de projeto e specs (pedido/montado/fase)
      altera: lib/ui/projects.js, test/ui-projects.test.js
      consome: findProject (T1)
      produz: readProject(project) → { project, constitution, specs }, readSpec(projectPath, slug) → { slug, phase, tasks, review, pedido, montado, files }
      verifica: `node --test test/ui-projects.test.js` (fixture temp com `.oh-my-sdd/`; constitution presente/ausente; spec/plan/tasks/review summary; fase por prioridade session > checkboxes > artefatos; slug inválido/`..` rejeitado; projeto indisponível)
      rastreia: Req-08, Req-09, Req-11, Req-12, Req-13
      passos:
        1. escrever testes que falham (RED) com fixtures de projeto
        2. rodar e confirmar falha
        3. implementar módulo (fs/path read-only)
        4. rodar e confirmar verde

- [x] 4. Servidor HTTP local (SPA estática + API JSON)
      altera: lib/ui/server.js, test/ui-server.test.js
      consome: listProjects/upsertProject/removeProject/findProject (T1), readReviewConfig/validateReviewConfig/writeReviewConfig (T2), readProject/readSpec (T3)
      produz: createUiServer({ publicDir }), startUiServer({ port, publicDir }) → { server, port, url } + rotas `/api/health`, `/api/projects`, `/api/projects/<id>`, `/api/projects/<id>/specs/<slug>`, `/api/projects/<id>/review-config` (GET/PUT)
      verifica: `node --test test/ui-server.test.js` (porta efêmera 0; health; CRUD projetos; GET/DELETE por id; 400 path sem `.oh-my-sdd/`; 404 slug; PUT review inválido 400 e válido persiste; traversal `..`/`%2e%2e` bloqueado; publicDir ausente = 503; fallback 200.html)
      rastreia: Req-01, Req-04, Req-08–Req-17, NFR API/segurança
      passos:
        1. escrever testes de API que falham (RED)
        2. rodar e confirmar falha
        3. implementar servidor com node:http, static + router e JSON body limitado
        4. rodar e confirmar verde

- [x] 5. Comando `oh-my-sdd ui`: serve, stop, status, help
      altera: lib/commands/ui.js, bin/oh-my-sdd.js
      consome: startUiServer (T4), state file `~/.oh-my-sdd/ui.json`
      produz: `ui serve [--port N] [--open]`, `ui stop`, `ui status`, `--help` com os subcomandos; estado `{ pid, port, url, startedAt }`
      verifica: `node bin/oh-my-sdd.js ui serve --port 47999` sobe e responde em `curl -s http://127.0.0.1:47999/api/health`; `ui status` reporta no ar; `ui stop` encerra e libera a porta; `node bin/oh-my-sdd.js --help` lista `ui`
      rastreia: Req-01, Req-04, Req-05
      passos:
        1. escrever teste/inspeção que falha (RED): comando inexistente antes de implementar
        2. rodar e confirmar falha
        3. implementar subcomandos + registro no dispatch do bin
        4. rodar e confirmar verde (handle SIGINT limpa ui.json)

- [x] 6. `ui ensure` singleton, registro do cwd e abertura de browser
      altera: lib/commands/ui.js
      consome: serve/status (T5), upsertProject (T1)
      produz: `ensure [--hook]` idempotente; abertura de browser por SO (`xdg-open`/`open`/`cmd /c start`); envs `OH_MY_SDD_UI_ALWAYS_OPEN`, `OH_MY_SDD_UI_NO_OPEN`, `OH_MY_SDD_UI_PORT`; `--hook` sem stdout e nonblocking
      verifica: chamar `node bin/oh-my-sdd.js ui ensure` duas vezes → um único PID em `ui.json` e um processo; cwd com `.oh-my-sdd/` aparece em `projects.json`; cwd sem `.oh-my-sdd/` não aparece; `OH_MY_SDD_UI_NO_OPEN=1` não dispara browser; `ensure --hook` retorna em <1s sem stdout
      rastreia: Req-02, Req-03, Req-07
      passos:
        1. escrever inspeção que falha (RED): ensure ainda inexistente
        2. rodar e confirmar falha
        3. implementar ensure + detach + openBrowser + política A1
        4. rodar e confirmar verde

- [x] 7. `ui install`/`ui uninstall`: hook global SessionStart merge-safe
      altera: lib/commands/ui.js, lib/ui/hook-settings.js, test/ui-hook-settings.test.js
      consome: contrato do comando hook existente em lib/commands/hook.js (padrão merge-safe)
      produz: `installHook(settingsPath)`, `uninstallHook(settingsPath)`, marcador `oh-my-sdd ui ensure --hook`
      verifica: `node --test test/ui-hook-settings.test.js` (registra em SessionStart, preserva hooks de terceiros, idempotente, uninstall remove só o marcador, JSON inválido não destrói) + `node bin/oh-my-sdd.js ui install` seguido de `ui uninstall` em settings temp
      rastreia: Req-06
      passos:
        1. escrever testes que falham (RED)
        2. rodar e confirmar falha
        3. implementar installHook/uninstallHook + wiring no comando ui
        4. rodar e confirmar verde

- [x] 8. Scaffold do app Nuxt 4 + Nuxt UI em `ui/`
      altera: ui/package.json, ui/nuxt.config.ts, ui/app/app.vue, ui/app/layouts/default.vue, ui/app/assets/css/main.css, ui/app/composables/useApi.ts
      consome: contrato de rotas da API (T4)
      produz: app Nuxt 4 (`ssr: false`, módulo `@nuxt/ui`, `colorMode.preference: 'system'`), layout com header + `<UColorModeSwitch />` + navegação, composable `useApi()` tipado, devProxy `/api` → `http://127.0.0.1:4780`
      verifica: `npm --prefix ui install` e `npm --prefix ui run generate` com Node 22+ (`/home/silaspascoal/.nvm/versions/node/v22.17.0/bin`) geram `ui/.output/public/index.html` sem erro
      rastreia: Req-18, Req-19, NFR Stack UI
      passos: reduzido (scaffold + config; build prova o resultado)

- [x] 9. Páginas de projetos e projeto (constitution + specs)
      altera: ui/app/pages/index.vue, ui/app/pages/projects/[id].vue, ui/app/components/ProjectCard.vue, ui/app/components/SpecCard.vue
      consome: useApi (T8), endpoints `/api/projects` e `/api/projects/<id>` (T4)
      produz: lista de projetos (add/remove path manual, estado indisponível), detalhe com constitution renderizada e specs (slug, fase, progresso, veredito)
      verifica: `npm --prefix ui run generate` verde + inspeção via `ui serve` com `curl` da SPA carregando e chamadas de API respondendo para projeto real do repo (playwright/manual screenshot opcional)
      rastreia: Req-08, Req-09, Req-10, Req-11, Req-19
      passos:
        1. montar páginas/components consumindo useApi (RED: rota 404 no app antes)
        2. rodar generate e inspecionar no browser
        3. ajustar estados de loading/erro e tema
        4. confirmar verde

- [x] 10. Página de feature: pedido, montado e arquivos completos
      altera: ui/app/pages/projects/[id]/specs/[slug].vue, ui/app/components/MarkdownView.vue
      consome: endpoint `/api/projects/<id>/specs/<slug>` (T4), MarkdownView com marked + isomorphic-dompurify
      produz: blocos "Pedido" e "Montado", abas/visões para spec.md, plan.md, tasks.md, REVIEW.md, estado vazio por artefato ausente
      verifica: `npm --prefix ui run generate` verde; renderizar spec com `<script>alert(1)</script>` na fixture e confirmar que não executa; navegar no browser via `ui serve`
      rastreia: Req-12, Req-13, Req-19, NFR segurança Markdown
      passos:
        1. criar teste/inspeção de sanitização que falha (RED)
        2. confirmar falha
        3. implementar MarkdownView + página
        4. rodar e confirmar verde

- [x] 11. Tela de configuração de review
      altera: ui/app/pages/projects/[id]/review.vue, ui/app/components/ReviewConfigForm.vue
      consome: endpoints GET/PUT `/api/projects/<id>/review-config` (T4), PERSONAS (T2)
      produz: formulário com switches enabled/alwaysRun/grounding, lista dinâmica de revisores (model + persona select), maxParallel, quorum `veto`, exibição de erros 400 e toast de sucesso
      verifica: `npm --prefix ui run generate` verde; salvar config na UI e conferir `npx oh-my-sdd review config --json` com `reason: "enabled"` e mesmos revisores; forçar config inválida e ver erro na UI preservando arquivo anterior
      rastreia: Req-14, Req-15, Req-16, Req-17, Req-19
      passos:
        1. montar form e estado que falha (RED: rota inexistente)
        2. implementar ligação com API e validação exibida
        3. rodar generate + round-trip via CLI
        4. confirmar verde

- [x] 12. Build, distribuição e erro claro sem build
      altera: package.json, lib/ui/server.js, .gitignore
      consome: build de T8–T11 (`ui/.output/public`), startUiServer (T4)
      produz: script `build:ui`, `files` incluindo `ui/.output/public`, `publicDir` resolvido de `REPO_ROOT/ui/.output/public` com resposta 503/mensagem acionável quando ausente, `.gitignore` para `ui/node_modules` e `ui/.nuxt`
      verifica: `node -e`/`curl` contra servidor sem build → 503 com instrução; após build → 200 SPA; `npm pack --dry-run` lista `ui/.output/public`
      rastreia: Req-01, NFR entrega do build / compatibilidade CLI
      passos:
        1. inspeção que falha: `test -f ui/.output/public/index.html` antes do build
        2. implementar script e resolução de publicDir
        3. rodar build e `npm pack --dry-run`
        4. confirmar verde

- [x] 13. Documentação EN/PT, nav MkDocs e README
      altera: docs/ui.md, docs/ui.pt.md, docs/cli.md, docs/cli.pt.md, mkdocs.yml, README.md
      consome: comandos (T5–T7), rotas e UI (T8–T11)
      produz: página de UI bilingue, entradas `ui` no CLI reference, nav do MkDocs, seção no README
      verifica: inspeção direta (`grep -c` das entradas no `mkdocs.yml` + re-leitura das páginas EN/PT); `mkdocs build --strict` se disponível
      rastreia: critério de aceite "Docs EN/PT + mkdocs.yml nav"
      passos: reduzido (documentação; verificação é leitura/build de docs)

- [x] 14. Auditoria de diff
      altera: —
      consome: todos os `altera:` de T1–T13
      produz: relatório de arquivos fora do previsto
      verifica: `git status --short` + `git diff --stat` comparados com a união dos `altera:`; reportar qualquer arquivo extra sem reverter
      rastreia: regra de higiene de mudança (constitution)
      passos: reduzido (auditoria)
