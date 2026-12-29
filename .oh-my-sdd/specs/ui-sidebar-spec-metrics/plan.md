# Plan: Melhorias da interface web local — navegação lateral, visualização de specs, remoção de revisor e métricas por spec

## Decisões arquiteturais

- **Métricas no servidor, num módulo somente-leitura `lib/ui/metrics.js`.** Toda a derivação (severidade de findings, durações, rounds, rulings, artefatos, timeline) vive em `lib/ui/metrics.js` usando apenas `node:fs`/`node:path`. `lib/ui/projects.js` importa `readMetrics` e `readSession` desse módulo (não o contrário — sem ciclo). O endpoint existente `GET /api/projects/<id>/specs/<slug>` já devolve o objeto de `readSpec`, então o campo `metrics` entra aditivamente sem rota nova.
- **Leitura única de sessão com fallback de arquivo.** `readSession(projectPath, slug)` passa a ler `runtime/sessions/<slug>.json` e, se ausente, `runtime/sessions/archived/<slug>.json` — corrige a perda de dados de features concluídas e é reutilizada por `derivePhase` e por `metrics`.
- **Rounds de review por diretórios com `summary.json`.** `countReviewRounds` inspeciona `runtime/review/<slug>/`: o `summary.json` da raiz conta 1 e cada subdiretório imediato que contenha `summary.json` conta +1. Hoje o layout tem só o arquivo raiz (1 round); a regra já suporta múltiplos rounds futuros sem mudar contrato.
- **Gráficos em SVG/CSS nativos no cliente, sem biblioteca.** Componentes de apresentação puros (`MetricsDonut.vue`, `MetricsBars.vue`, `MetricsTimeline.vue`, `MetricsKpi` inline em `SpecMetricsPanel.vue`), todos recebendo props tipadas e usando tokens de cor do Nuxt UI (`text-primary`, `bg-error`, etc.) para Light/Dark automáticos. Nada de CDN, canvas ou dependência nova — compatível com a CSP `default-src 'self'` e com a constitution.
- **Sidebar como componente próprio (`ui/app/components/AppSidebar.vue`) + layout.** `layouts/default.vue` busca a lista de projetos (`useAsyncData` em `GET /api/projects`) e renderiza `<AppSidebar :projects="projects" />`. A sidebar é um `<aside>` fixo em `lg+` e reusa o mesmo componente dentro de `<USlideover>` em telas menores, aberto por botão de menu numa barra compacta. `Projetos` usa `<UDropdownMenu>` com itens contendo apenas nomes (decisão A3). O `Switch de tema` é o `<UColorModeSwitch>` ancorado no rodapé via `mt-auto`.
- **Opções de visualização das specs na página do projeto como estado local.** `pages/projects/[id].vue` ganha: `viewMode: 'grid' | 'list'` (persistido em `localStorage` sob a chave `oh-my-sdd:spec-view`, com `try/catch`), `phaseFilter: string | 'all'`, `verdictFilter: string | 'all'`, `sortBy: 'name' | 'progress'`. A lista filtrada/ordenada é `computed`; em modo lista renderiza linhas compactas clicáveis (`NuxtLink`/card com `to`), em grade reusa `SpecCard.vue`. Estado vazio de filtro oferece botão "Limpar filtros".
- **Abas no detalhe da spec com deep-link.** `pages/projects/[id]/specs/[slug].vue` usa uma tablist própria (`role="tablist"`, botões `role="tab"`) com chaves `overview | metrics | artifacts` e rótulos `Visão geral | Métricas | Artefatos`. A aba ativa sincroniza com `route.query.tab` (`router.replace` ao trocar); valor inválido/ausente cai em `overview`. `Visão geral` reúne "O que foi pedido"/"O que foi montado"; `Métricas` renderiza `<SpecMetricsPanel :metrics="data.metrics" />`; `Artefatos` mantém os botões de arquivo (`spec.md`, `plan.md`, `tasks.md`, `REVIEW.md`) e `<MarkdownView>`.
- **Remoção de revisor: comportamento já presente na fonte, coberto por teste + validação ponta a ponta.** `ReviewConfigForm.vue` já tem `removeReviewer(i)` e o botão `i-lucide-trash-2` com `aria-label="Remover revisor"`. A tarefa adiciona cobertura explícita (remover todos e salvar emite `reviewers: []`; remover 1 mantém os demais) e valida o caminho servidor `enabled=true` com lista vazia → 400 sem alterar o arquivo, e `enabled=false` → 200. Nenhuma mudança de schema. Rebuild da SPA garante que o build servido contenha o botão.
- **Tipos do front em `ui/app/composables/useApi.ts`.** Adiciona `SpecMetrics` e interfaces aninhadas; `SpecDetail` ganha `metrics: SpecMetrics`; `SpecDetail.review.seats[*]` ganha `ungrounded?: number`.

## Esquema de dados / API

### `lib/ui/metrics.js` (novo)

```js
export function readSession(projectPath, slug)            // session obj | null (sessions/ depois archived/)
export function countReviewRounds(projectPath, slug)      // number
export function readRulingsCount(projectPath, slug)       // number (linhas que começam com `Ruling:`)
export function parseSeverity(findings)                   // { critical, important, minor, unclassified }
export function durationMs(startIso, endIso)              // number | null (datas inválidas/faltantes → null)
export function readMetrics(projectPath, slug, { hasSpec, hasPlan, hasTasks, hasReviewMd, tasks, review }) // SpecMetrics
```

Regras de cálculo:

- `session`: `present = obj != null`; `status/phase/startedAt/updatedAt/completedAt` (string ou `null`); `durationMs = durationMs(startedAt, completedAt ?? updatedAt)`.
- `review`: sempre objeto; `present = review != null`; `rounds = countReviewRounds`; `verdict`; `durationMs = durationMs(startedAt, finishedAt)`; `seats = review.seats.map(s => ({ model, persona, status, verdict, findings: s.findings.length, grounded: (s.ungrounded ?? 0) === 0 }))`; `findingsTotal = Σ seat.findings`; `severity = parseSeverity(todos os findings)` (regex `/^\s*[-*]\s*\[(critical|important|minor)\]/i`; sem prefixo reconhecido → `unclassified`); `invalidSeats = seats.filter(s => s.status !== 'valid').length`; `ungroundedTotal = Σ (s.ungrounded ?? 0)`. Quando `review == null`: campos `null`/zeros, `seats: []`.
- `tasks`: `{ done, total, percent }` com `percent = total ? Math.round((done / total) * 100) : 0`.
- `rulings`: `{ count }` (0 sem arquivo).
- `artifacts`: `{ spec: hasSpec, plan: hasPlan, tasks: hasTasks, reviewMd: hasReviewMd }`.
- `timeline`: itens `{ label, start, end }` apenas quando `start` e `end` são datas válidas: `Implementação` (session `startedAt` → `completedAt ?? updatedAt`) e `Review` (review `startedAt` → `finishedAt`).

### Mudança aditiva em `lib/ui/projects.js`

- `readReview` passa a preservar a contagem `ungrounded: Array.isArray(s.ungrounded) ? s.ungrounded.length : 0` em cada seat.
- `readSpec` adiciona `metrics: readMetrics(projectPath, slug, { hasSpec: spec !== null, hasPlan: plan !== null, hasTasks: tasksText !== null, hasReviewMd: reviewMd !== null, tasks, review })`. Demais campos inalterados.
- `readSession` local é substituído pelo import de `./metrics.js`.

### API

- `GET /api/projects/<id>/specs/<slug>` → resposta atual + `metrics` exatamente no formato do contrato do `spec.md` §5. Sem rotas novas, sem mudança em `server.js` (o handler devolve `readSpec` direto).

### Componentes / tipos do front

- `ui/app/composables/useApi.ts`: `SpecMetrics`, `MetricsSession`, `MetricsReview`, `MetricsSeat`, `MetricsTimelineItem`; `SpecDetail.metrics: SpecMetrics`.
- `AppSidebar.vue`: props `{ projects: { id: string; name: string }[] }`; emite `navigate` (para fechar drawer no mobile). Itens: Home (`/`), Projetos (dropdown com nomes → `/projects/<id>`), `UColorModeSwitch` no rodapé.
- `SpecMetricsPanel.vue`: props `{ metrics: SpecMetrics }`; compõe KPIs + `MetricsDonut` (tarefas), `MetricsBars` (severidade e findings por seat), `MetricsTimeline` (fases), tabela/lista de seats (modelo, persona, status, veredito, findings) e chips de artefatos.
- `MetricsDonut.vue`: props `{ percent: number; label?: string }` — anel SVG com `role="img"` e `aria-label`.
- `MetricsBars.vue`: props `{ items: { label: string; value: number; color?: string }[]; unit?: string }` — barras horizontais HTML/CSS com rótulo e valor visíveis.
- `MetricsTimeline.vue`: props `{ items: { label: string; start: string; end: string }[] }` — barras proporcionais ao intervalo total; estado vazio quando `items.length === 0`.

## Bibliotecas e dependências

- **Nenhuma dependência nova** — raiz (`chalk`, `inquirer`, `ora` intactos) e `ui/package.json` intacto. Gráficos em SVG/CSS; ícones já existentes via `@iconify-json/lucide`; componentes já existentes do `@nuxt/ui` (`UDropdownMenu`, `USlideover`, `UColorModeSwitch`, `UButton`, `UCard`, `UBadge`, `UInput`, `USelect`, `UAlert`). Caso algum componente Nuxt UI não se comporte como esperado no build, a alternativa é HTML semântico + Tailwind, sem adicionar pacote.

## Global Constraints

- Sem novas dependências de runtime no pacote raiz (`chalk`, `inquirer`, `ora` continuam os únicos). Na pasta `ui/`, gráficos são SVG/CSS nativos — não adicionar biblioteca de charts nem carregar recursos de CDN.
- Sem rede externa: apenas `127.0.0.1`; métricas lidas do disco do projeto em modo somente leitura; a única escrita continua em `.oh-my-sdd/config/review.json` via o contrato existente.
- Contrato de `metrics` (aditivo em `GET /api/projects/<id>/specs/<slug>`):
  ```json
  {
    "metrics": {
      "session": { "present": true, "status": "done", "phase": "implement", "startedAt": "ISO", "updatedAt": "ISO", "completedAt": "ISO", "durationMs": 21000000 },
      "review": { "present": true, "rounds": 1, "verdict": "CHANGES_REQUESTED", "durationMs": 594234, "findingsTotal": 37, "severity": { "critical": 0, "important": 5, "minor": 32, "unclassified": 0 }, "invalidSeats": 2, "ungroundedTotal": 3, "seats": [{ "model": "...", "persona": "code-reviewer", "status": "valid", "verdict": "APPROVE", "findings": 9, "grounded": false }] },
      "tasks": { "done": 14, "total": 14, "percent": 100 },
      "rulings": { "count": 0 },
      "artifacts": { "spec": true, "plan": true, "tasks": true, "reviewMd": true },
      "timeline": [{ "label": "Implementação", "start": "ISO", "end": "ISO" }, { "label": "Review", "start": "ISO", "end": "ISO" }]
    }
  }
  ```
  Campos ausentes são `null`/`false`/zero conforme o tipo; cálculo tolerante a datas inválidas (duração `null`).
- Acessibilidade: botões com `aria-label`, abas com semântica de tablist, gráficos com texto alternativo/resumo acessível, navegação por teclado nos cards/linhas.
- Verificação: testes Node em `test/ui-projects.test.js`/novos testes de métricas cobrindo fixture completa, parcial (só spec) e ausente; testes Vitest em `ui/tests/` para sidebar, alternância de visualização/abas, remoção de revisor e renderização do painel de métricas; `npm --prefix ui run generate` deve gerar o build servido.
- Documentação: atualizar páginas EN/PT da UI em `docs/` e `mkdocs.yml` se necessário, além do README se descrever a interface.
- Runtime raiz Node ≥ 18.18 (ESM); build da UI com Node ≥ 22 (`npm --prefix ui run generate`).

## Review Focus

- Datas inválidas, ausentes ou invertidas (`end < start`) em session/review → `durationMs: null`, sem NaN/negativo.
- Sessão só em `sessions/archived/`, só em `sessions/`, corrompida (JSON inválido) ou ausente.
- Review ausente, `summary.json` corrompido, seat sem `ungrounded`, findings sem prefixo `[severity]`, múltiplos rounds.
- `tasks.md` ausente ou com `total = 0` (percentual 0, sem divisão por zero).
- `rulings.md` ausente, vazio ou com linhas que não são `Ruling:`.
- `localStorage` indisponível/lançando exceção → modo grade padrão, sem quebra.
- `?tab=` inválido/ausente → `Visão geral`; troca de aba reflete na URL sem recarregar.
- Filtro sem resultados → estado vazio com "Limpar filtros"; combinação fase + veredito + ordenação.
- Dropdown de projetos vazio, com 1 projeto, com muitos; sidebar mobile fechando ao navegar; teclado (Enter/Espaço) em card/linha.
- Config de review: remover todos os revisores com `enabled=true` → 400 sem tocar no arquivo; `enabled=false` → grava `reviewers: []`; campos desconhecidos preservados.
- Legibilidade dos gráficos em light e dark; `aria-label`/resumo textual presentes.

## Interfaces por tarefa

- **T1 — Módulo de métricas (`lib/ui/metrics.js`) + `test/ui-metrics.test.js`.**
  - consome: formato de `session` (`slug, phase, taskIndex, taskCount, startedAt, updatedAt, status, completedAt`), `summary.json` (`startedAt, finishedAt, verdict, seats[{model, persona, status, verdict, findings[], ungrounded[]}]`), `rulings.md`.
  - produz: `readSession`, `countReviewRounds`, `readRulingsCount`, `parseSeverity`, `durationMs`, `readMetrics` (assinaturas acima); `SpecMetrics` conforme contrato.
  - verifica: `node --test test/ui-metrics.test.js`.
- **T2 — Integrar `metrics` em `readSpec` + `readReview.ungrounded` + fallback archived (`lib/ui/projects.js`).**
  - consome: T1 (`readMetrics`, `readSession`).
  - produz: `readSpec` com `metrics`; seats com `ungrounded: number`; `readSession` com fallback para `sessions/archived/<slug>.json`; `GET /api/projects/<id>/specs/<slug>` devolvendo `metrics`.
  - verifica: `node --test test/ui-projects.test.js test/ui-server.test.js`.
- **T3 — Tipos e componentes de gráfico (`ui/app/composables/useApi.ts`, `ui/app/components/MetricsDonut.vue`, `MetricsBars.vue`, `MetricsTimeline.vue`, `SpecMetricsPanel.vue`) + `ui/tests/spec-metrics-panel.test.ts`.**
  - consome: contrato `SpecMetrics`/`SpecDetail`.
  - produz: `SpecMetricsPanel({ metrics })`; `MetricsDonut({ percent, label? })`; `MetricsBars({ items, unit? })`; `MetricsTimeline({ items })`.
  - verifica: `npm --prefix ui test`.
- **T4 — Abas no detalhe da spec + integração do painel (`ui/app/pages/projects/[id]/specs/[slug].vue`) + `ui/tests/spec-detail-tabs.test.ts`.**
  - consome: T2 (`SpecDetail.metrics`), T3 (`SpecMetricsPanel`).
  - produz: abas `overview | metrics | artifacts` sincronizadas com `?tab=`; `Visão geral`, `Métricas`, `Artefatos`.
  - verifica: `npm --prefix ui test`.
- **T5 — Sidebar lateral e layout responsivo (`ui/app/components/AppSidebar.vue`, `ui/app/layouts/default.vue`) + `ui/tests/app-sidebar.test.ts`.**
  - consome: `ProjectSummary` (`id`, `name`), `GET /api/projects`.
  - produz: `AppSidebar({ projects })`; layout com aside fixo `lg+`, barra compacta + `USlideover` no mobile, `UColorModeSwitch` no rodapé.
  - verifica: `npm --prefix ui test`.
- **T6 — Opções de visualização da lista de specs (`ui/app/pages/projects/[id].vue`, ajuste mínimo em `SpecCard.vue` se necessário) + `ui/tests/spec-list-view.test.ts`.**
  - consome: `SpecSummary[]` (`slug, phase, tasksDone, tasksTotal, verdict, pedido`).
  - produz: grade/lista persistida (`localStorage` chave `oh-my-sdd:spec-view`), filtros de fase/veredito, ordenação `name|progress`, estado vazio com limpar filtros.
  - verifica: `npm --prefix ui test`.
- **T7 — Remoção de revisor: cobertura e validação ponta a ponta (`ui/tests/review-config-form.test.ts`, `test/ui-review-config.test.js`, `test/ui-server.test.js`; ajuste em `ReviewConfigForm.vue` só se necessário).**
  - consome: contrato de `ReviewConfig` e `PUT /api/projects/<id>/review-config`.
  - produz: testes de remover 1 / remover todos e salvar; servidor rejeita `enabled=true` + `reviewers: []` (400, arquivo intacto) e aceita `enabled=false` + `[]`.
  - verifica: `node --test test/ui-review-config.test.js test/ui-server.test.js` e `npm --prefix ui test`.
- **T8 — Documentação EN/PT + build da UI (`docs/ui.md`, `docs/ui.pt.md`, `README.md`, `ui/.output/public`).**
  - consome: comportamento de T3–T7.
  - produz: docs descrevendo sidebar, abas, filtros, lixeira e métricas; `npm --prefix ui run generate` verde.
  - verifica: `npm --prefix ui run generate` e revisão das seções em EN/PT.

## Alternativas consideradas

- **Biblioteca de charts (Chart.js/ECharts/uPlot)** — descartada: adiciona dependência/bundle na UI, risco de `unsafe-eval`/CDN contra a CSP restritiva e complexidade maior que os gráficos necessários (anel, barras, timeline). SVG/CSS nativos resolvem hoje com zero dependências.
- **Endpoint separado `GET .../specs/<slug>/metrics`** — descartada: a página já carrega o detalhe da spec; um objeto aditivo evita segundo request e compartilha a leitura de arquivos já feita em `readSpec`.
- **Calcular métricas no cliente a partir dos arquivos markdown** — descartada: duplicaria parsing, perderia o acesso ao `summary.json` parseado e ficaria mais difícil de testar em `node --test`; servidor já concentra a leitura.
- **`UDashboardSidebar`/`UDashboardPanel` do Nuxt UI** — descartada como primeira opção por acoplar o layout ao API de dashboard (versão-dependente e mais difícil de stubar nos testes Vitest); um `<aside>` com Tailwind + `USlideover` entrega o mesmo comportamento com menos superfície.
- **Modal de preview rápido ao clicar (A2-c)** — descartado pelo usuário; navegação direta ao detalhe é mais simples e acessível.

## Justificativa de complexidade

- `lib/ui/metrics.js` é módulo novo com um consumidor hoje (`projects.js`), justificado por: (1) separação testável em `node --test` sem HTTP; (2) manutenção das regras de cálculo (severidade, rounds, durações) isoladas de leitura de spec; (3) evita engordar `projects.js`, que já acumula parsing de artefatos.
- `MetricsDonut`/`MetricsBars`/`MetricsTimeline` são componentes pequenos com um consumidor cada (`SpecMetricsPanel`), mas separados para testar cada forma de gráfico e rendereizar sem acoplar cálculos; são ~30 linhas cada, sem estado.
- `AppSidebar.vue` tem um consumidor (`default.vue`), separado para poder ser testado com props e reutilizado no aside desktop e no conteúdo do slideover mobile.
- Sem novas camadas/abstrações de estado global: preferências de visualização ficam no componente da página + `localStorage`; aba ativa na query string.
