# Tasks: Melhorias da interface web local — navegação lateral, visualização de specs, remoção de revisor e métricas por spec

## Tasks

- [x] 1. Criar módulo de métricas por spec (`lib/ui/metrics.js`) com testes
      altera: lib/ui/metrics.js, test/ui-metrics.test.js
      consome: —
      produz: readSession(projectPath, slug) → session|null (fallback sessions/ → sessions/archived/), countReviewRounds(projectPath, slug) → number, readRulingsCount(projectPath, slug) → number, parseSeverity(findings: string[]) → { critical, important, minor, unclassified }, durationMs(start: string|null, end: string|null) → number|null, readMetrics(projectPath, slug, { hasSpec, hasPlan, hasTasks, hasReviewMd, tasks, review }) → SpecMetrics
      verifica: `node --test test/ui-metrics.test.js` (fixture completa com session/review/rulings/tasks; fixture só spec → campos null/zero; JSON inválido/ausente; datas inválidas ou invertidas → durationMs null; findings sem prefixo → unclassified; seats sem ungrounded; multiple review rounds; percent com total 0)
      rastreia: Req-13, Req-14, Req-15, Req-16, Req-17, Req-18
      passos:
        1. escrever teste que falha (RED) cobrindo os casos do verifica
        2. rodar e confirmar a falha esperada
        3. implementar lib/ui/metrics.js somente-leitura (node:fs, node:path; sem deps novas)
        4. rodar e confirmar verde

- [x] 2. Integrar `metrics` no detalhe da spec e fallback de sessão arquivada
      altera: lib/ui/projects.js, test/ui-projects.test.js, test/ui-server.test.js
      consome: readMetrics, readSession de lib/ui/metrics.js (T1)
      produz: readSpec(...).metrics conforme contrato do spec §5; review.seats[*].ungrounded: number; GET /api/projects/<id>/specs/<slug> com objeto metrics aditivo; fase passa a considerar session arquivada via readSession
      verifica: `node --test test/ui-projects.test.js test/ui-server.test.js` (spec com sessão só em sessions/archived/ → durationMs preenchido; readSpec inclui metrics; endpoint retorna metrics sem alterar campos atuais; 404 preservado)
      rastreia: Req-19, Req-14, Req-15
      passos:
        1. escrever testes que falham (RED): readSpec.metrics, archived session fallback, server response.metrics
        2. rodar e confirmar a falha esperada
        3. implementar: importar readMetrics/readSession em projects.js, remover readSession local, preservar ungrounded em readReview, adicionar campo metrics em readSpec
        4. rodar e confirmar verde

- [x] 3. Tipar métricas no front e criar componentes de gráfico + painel
      altera: ui/app/composables/useApi.ts, ui/app/components/MetricsDonut.vue, ui/app/components/MetricsBars.vue, ui/app/components/MetricsTimeline.vue, ui/app/components/SpecMetricsPanel.vue, ui/tests/spec-metrics-panel.test.ts, ui/tests/setup.ts
      consome: contrato SpecMetrics (spec §5 / T1–T2)
      produz: interfaces SpecMetrics/MetricsSession/MetricsReview/MetricsSeat/MetricsTimelineItem; SpecDetail.metrics: SpecMetrics; SpecMetricsPanel props { metrics: SpecMetrics }; MetricsDonut props { percent: number; label?: string }; MetricsBars props { items: { label: string; value: number; color?: string }[]; unit?: string }; MetricsTimeline props { items: { label: string; start: string; end: string }[] }
      verifica: `npm --prefix ui test` (teste do SpecMetricsPanel com fixture completa: KPIs duração, progresso, findings/severidade, seats/modelos, artefatos, timeline; fixture sem review/sessão → estados vazios sem erro; gráficos com aria-label/role img e rótulos visíveis; barras renderizam valor 0 corretamente)
      rastreia: Req-13, Req-14, Req-15, Req-16, Req-17, Req-18
      passos:
        1. escrever teste que falha (RED) em ui/tests/spec-metrics-panel.test.ts
        2. rodar e confirmar a falha esperada
        3. implementar tipos e componentes SVG/CSS nativos (sem lib de charts/CDN; tokens do Nuxt UI para light/dark)
        4. rodar e confirmar verde

- [x] 4. Adicionar abas de visualização no detalhe da spec com deep-link
      altera: ui/app/pages/projects/[id]/specs/[slug].vue, ui/tests/spec-detail-tabs.test.ts
      consome: SpecDetail.metrics (T3), SpecMetricsPanel (T3)
      produz: abas `overview` ("Visão geral"), `metrics` ("Métricas"), `artifacts` ("Artefatos") com role=tablist/tab; aba ativa sincronizada com route.query.tab (router.replace); aba inválida/ausente → overview; Visão geral = pedido + montado; Métricas = SpecMetricsPanel; Artefatos = tabs de arquivos + MarkdownView
      verifica: `npm --prefix ui test` (teste de tabs: default Visão geral; clicar Métricas exibe painel e atualiza query; ?tab=artifacts abre artefatos; ?tab=invalido cai em Visão geral; trocar arquivo em Artefatos funciona)
      rastreia: Req-08, Req-13
      passos:
        1. escrever teste que falha (RED) em ui/tests/spec-detail-tabs.test.ts
        2. rodar e confirmar a falha esperada
        3. implementar tablist e integração do SpecMetricsPanel no detalhe
        4. rodar e confirmar verde

- [x] 5. Implementar sidebar lateral (Home, Projetos dropdown, switch de tema) e drawer mobile
      altera: ui/app/components/AppSidebar.vue, ui/app/layouts/default.vue, ui/tests/app-sidebar.test.ts
      consome: ProjectSummary de useApi.ts, GET /api/projects via useAsyncData no layout
      produz: AppSidebar props { projects: { id: string; name: string }[] }, emite navigate; layout com aside fixo em lg+, barra compacta com botão de menu + USlideover no mobile (fecha ao navegar), UColorModeSwitch ancorado no rodapé; dropdown Projetos exibe apenas nomes e navega para /projects/<id>; Home → /
      verifica: `npm --prefix ui test` (teste de AppSidebar: renderiza Home, Projetos, itens do dropdown só com nomes, clique no projeto emite/navega; estado vazio com link para /; switch de tema presente no rodapé; item ativo destacado conforme rota)
      rastreia: Req-01, Req-02, Req-03, Req-04, Req-05
      passos:
        1. escrever teste que falha (RED) em ui/tests/app-sidebar.test.ts
        2. rodar e confirmar a falha esperada
        3. implementar AppSidebar e refatorar default.vue para o novo layout responsivo
        4. rodar e confirmar verde

- [x] 6. Adicionar opções de visualização (grade/lista, filtro, ordenação) na lista de specs
      altera: ui/app/pages/projects/[id].vue, ui/app/components/SpecCard.vue, ui/tests/spec-list-view.test.ts
      consome: SpecSummary[] (slug, phase, tasksDone, tasksTotal, verdict, pedido)
      produz: alternância grid/list persistida em localStorage (`oh-my-sdd:spec-view`, try/catch); filtros phase/verdict (`all` default); ordenação `name|progress`; linhas compactas clicáveis navegando para `/projects/<id>/specs/<slug>`; estado vazio com botão "Limpar filtros"; cards/linhas acionáveis por teclado
      verifica: `npm --prefix ui test` (teste da página/comportamento: clicar card/linha navega; toggle lista altera renderização e persiste preferência; filtro fase/veredito filtra; ordenação por nome/progresso ordena; combinação sem resultado mostra estado vazio e limpar restaura; localStorage lançando exceção não quebra)
      rastreia: Req-06, Req-07, Req-09
      passos:
        1. escrever teste que falha (RED) em ui/tests/spec-list-view.test.ts
        2. rodar e confirmar a falha esperada
        3. implementar controles de visualização e filtragem na página do projeto
        4. rodar e confirmar verde

- [x] 7. Cobrir remoção de revisor (lixeira) ponta a ponta e validar servidor
      altera: ui/tests/review-config-form.test.ts, test/ui-review-config.test.js, test/ui-server.test.js, ui/app/components/ReviewConfigForm.vue
      consome: contrato ReviewConfig e PUT /api/projects/<id>/review-config
      produz: testes de remover 1 revisor (mantém demais e emite reviewers sem o removido) e remover todos (emite reviewers: []); PUT enabled=true com reviewers [] → 400 e review.json intacto; PUT enabled=false com reviewers [] → 200 e persiste; campos desconhecidos preservados; botão lixeira com aria-label e desabilitado/oculto só se necessário
      verifica: `node --test test/ui-review-config.test.js test/ui-server.test.js && npm --prefix ui test`
      rastreia: Req-10, Req-11, Req-12
      passos:
        1. escrever testes que falham (RED) para os cenários ausentes (remover todos + salvar; enabled=false com zero revisores)
        2. rodar e confirmar a falha esperada
        3. ajustar ReviewConfigForm.vue somente se algum cenário revelar defeito; implementar/ajustar validação se necessário
        4. rodar e confirmar verde

- [x] 8. Atualizar documentação EN/PT e gerar build da UI
      altera: docs/ui.md, docs/ui.pt.md, README.md, mkdocs.yml
      consome: comportamento entregue em T3–T7
      produz: docs EN/PT descrevendo sidebar (Home, dropdown de projetos só nomes, switch de tema), abas do detalhe (Visão geral/Métricas/Artefatos), opções de visualização da lista, remoção de revisor e painel de métricas/campos; README alinhado; nav do mkdocs atualizado se páginas mudarem
      verifica: `npm --prefix ui run generate` (exit 0, build em ui/.output/public) + inspeção das seções EN/PT e do nav
      passos: reduzido (documentação + geração de build, sem mudança de comportamento)
      rastreia: Critérios de Aceite (docs EN/PT), Req-18 (build servido)

- [x] 9. Auditoria de diff final
      altera: —
      consome: git diff --stat de todas as tarefas
      produz: relatório comparando arquivos alterados com a união dos `altera:` de T1–T8; qualquer arquivo fora do previsto é reportado ao usuário, nunca revertido silenciosamente
      verifica: `git status --short && git diff --stat` confrontado com a lista de arquivos das tarefas
      passos: reduzido (auditoria sem mudança de código)
      rastreia: constitution (higiene de mudança)
