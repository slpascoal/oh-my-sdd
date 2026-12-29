# Spec: Melhorias da interface web local — navegação lateral, visualização de specs, remoção de revisor e métricas por spec

## 1. Intenção e Visão Geral

A interface web local (feature `local-web-ui`) hoje lista projetos, mostra constitutions e specs e permite configurar o council de review. Esta feature melhora a experiência de uso do console web em quatro frentes, sem sair do localhost e sem adicionar escrita fora de `.oh-my-sdd/config/review.json`:

1. **Navegação lateral fixa** — substituir o header superior por uma sidebar com Home, Projetos (dropdown com os projetos registrados) e o switch de tema no rodapé da sidebar.
2. **Specs mais navegáveis e com opções de visualização** — specs clicáveis (card e linha) abrem o detalhe da feature; a lista ganha alternância de visualização (grade/lista), filtro por fase/veredito e ordenação; o detalhe da spec ganha abas de visualização (Visão geral, Métricas, Artefatos) com deep-link.
3. **Remoção de revisor na config de review** — botão de lixeira por linha de revisor para apagar um revisor da config (a remoção persiste ao salvar; a validação continua impedindo salvar `enabled=true` sem revisores).
4. **Métricas por spec com gráficos** — painel visual e gráfico no detalhe da spec com tempo de implementação, retrabalho (findings/veredito do review), progresso de tarefas, modelos e personas usados no council, duração do review, rulings e presença de artefatos — tudo derivado deterministicamente dos artefatos e do runtime já existentes.

Prioridade central: **clicar em qualquer spec leva ao detalhe; o estado de cada spec (tempo, esforço, retrabalho, modelos) é legível de relance em gráficos claros, em light e dark mode, sem rede externa e sem LLM.** A UI continua sendo console de leitura + configuração de review: não edita specs, constitution nem código.

## 2. Premissas e Ambiguidades

Premissas assumidas (não fixadas pelo pedido):

- **P1 — Métricas determinísticas, sem novas dependências.** Todas as métricas são calculadas no servidor (`lib/ui/`) a partir de `spec.md`, `plan.md`, `tasks.md`, `runtime/sessions/<slug>.json` (ou `sessions/archived/<slug>.json`), `runtime/sessions/<slug>.rulings.md`, `runtime/review/<slug>/summary.json` e `runtime/review/<slug>/REVIEW.md`. Sem chamadas de rede, sem LLM, sem adicionar biblioteca de gráficos; os gráficos são SVG/CSS nativos com tokens de cor do Nuxt UI (funcionam em light/dark e são acessíveis).
- **P2 — Dado ausente nunca é erro.** Arquivo de sessão/rulings/review ausente ou JSON inválido resulta em métrica individual `null`/zero e estado vazio visual ("sem dados"), nunca exceção na API nem tela quebrada.
- **P3 — Preferências de visualização no browser.** Modo de visualização (grade/lista), filtro, ordenação e aba ativa vivem no browser (`localStorage`) e/ou query string; não são gravados no projeto. O tema continua com default `system` e persistência do Nuxt UI.
- **P4 — Sidebar responsiva.** Em telas grandes a sidebar fica fixa à esquerda; em telas pequenas colapsa para um drawer/slideover aberto por botão de menu no topo.
- **P5 — «Modelos usados» = seats do council de review.** O modelo de implementação não é persistido nos artefatos/runtime; portanto "modelos usados" mostra os modelos e personas do council que revisou a spec (com status, veredito e nº de findings por seat).
- **P6 — Botão de lixeira já existe no código-fonte atual.** `ui/app/components/ReviewConfigForm.vue` já renderiza um botão `i-lucide-trash-2` por revisor; esta feature garante o comportamento completo (remover a linha, persistir somente ao salvar, erro claro ao salvar sem revisores com `enabled=true`) e que o build servido reflita isso. Se o usuário viu um build antigo, o build atualizado resolve.
- **P7 — Retrabalho baseado em evidência existente.** Não há histórico de reexecuções de tarefas; o "retrabalho" observável hoje é o resultado do review (findings por severidade, veredito, seats inválidos/ungrounded) e o nº de rounds registrados em `runtime/review/<slug>/`.

Ambiguidades apresentadas para decisão (opção recomendada primeiro) — **decididas pelo usuário em 2026-12-29**:

- **A1 — Definição de «retrabalho».** (a) *Recomendado, escolhido:* indicadores determinísticos do review — total de findings, findings por severidade (`critical`/`important`/`minor`/não classificado), quantidade de seats com findings, seats inválidos (`invalid-ungrounded`/`provider-error`), citações não fundamentadas (`ungrounded.total`), veredito final e nº de rounds de review (diretórios/arquivos em `runtime/review/<slug>/`). (b) Contar quantas vezes `tasks.md` foi reescrito (mtimes/commits) — depende de metadados externos, menos confiável. (c) Número de `Ruling:` no `rulings.md` como proxy de desvios do plano (já será exibido como métrica separada em qualquer opção). → **Decisão: (a).**
- **A2 — «Mais opções de visualização» das specs.** (a) *Recomendado, escolhido:* no projeto — alternância grade/lista + filtro por fase/veredito + ordenação; no detalhe da spec — abas `Visão geral`, `Métricas`, `Artefatos` com deep-link (`?tab=`). (b) Apenas alternância grade/lista. (c) Também modal de preview rápido ao clicar sem sair da lista. → **Decisão: (a).**
- **A3 — Conteúdo do dropdown «Projetos» na sidebar.** (a) *Recomendado:* lista os projetos registrados com nome e indicador de indisponível; clicar navega para `/projects/<id>`; item de rodapé "Ver todos os projetos" aponta para `/`; estado vazio avisa que há zero projetos. (b) Submenu apenas com nomes, sem status. → **Decisão: (b) — dropdown só com nomes dos projetos, sem indicador de status.**
- **A4 — Mobile da sidebar.** (a) *Recomendado, escolhido:* drawer (slideover) com botão hambúrguer em uma barra compacta no topo, fechando ao navegar. (b) Rail fixo estreito com ícones. (c) Sidebar oculta abaixo de `lg` sem fallback. → **Decisão: (a).**

## 3. Requisitos Funcionais (EARS/GEARS)

### Navegação lateral

- **[Req-01]** **While** o usuário navega em qualquer página da UI em viewport grande (`lg`+), o sistema **shall** exibir uma sidebar lateral fixa à esquerda com: marca `oh-my-sdd` no topo, item `Home` (rota `/`), item `Projetos` com dropdown e o switch de tema (`UColorModeSwitch`) ancorado no rodapé da sidebar.
- **[Req-02]** **When** o usuário clica em `Home`, o sistema **shall** navegar para `/`; **When** o usuário clica em um projeto no dropdown `Projetos`, o sistema **shall** navegar para `/projects/<id>` daquele projeto.
- **[Req-03]** **When** a sidebar carrega o dropdown `Projetos`, o sistema **shall** obter a lista via `GET /api/projects` e exibir apenas os nomes dos projetos (sem indicador de status); clicar no nome navega para `/projects/<id>`; **If** não houver projetos, o sistema **shall** exibir estado vazio com link para adicionar em `/`.
- **[Req-04]** **While** a rota atual pertence a um item da sidebar, o sistema **shall** marcar o item ativo visualmente; **While** a viewport é menor que `lg`, o sistema **shall** colapsar a sidebar em drawer acessível por botão de menu, mantendo Home, Projetos e switch de tema, e fechando o drawer após a navegação.
- **[Req-05]** **When** o usuário alterna o switch de tema, o sistema **shall** aplicar light/dark e persistir a preferência conforme o mecanismo do Nuxt UI, iniciando em `system` quando não houver preferência.

### Visualização de specs

- **[Req-06]** **When** o usuário clica em um card de spec ou em uma linha da lista de specs na página do projeto (mouse ou teclado), o sistema **shall** navegar para o detalhe da spec em `/projects/<id>/specs/<slug>`.
- **[Req-07]** **While** o usuário está na lista de specs do projeto, o sistema **shall** oferecer alternância de visualização entre **grade** (cards) e **lista** (linhas compactas), filtro por fase e por veredito de review, e ordenação (nome, progresso de tarefas), refletindo imediatamente a seleção sem recarregar a página; a escolha de visualização é lembrada no browser.
- **[Req-08]** **When** o usuário abre o detalhe da spec, o sistema **shall** exibir abas `Visão geral`, `Métricas` e `Artefatos`, com `Visão geral` como padrão; a aba ativa é refletida na query string (`?tab=`) e restaurável via URL direta.
- **[Req-09]** **If** os filtros de fase/veredito não corresponderem a nenhuma spec, o sistema **shall** exibir um estado vazio com ação para limpar filtros, nunca erro.

### Configuração de review — remover revisor

- **[Req-10]** **When** o usuário está na tela de configuração de review, o sistema **shall** exibir, em cada linha de revisor, um botão com ícone de lixeira (`i-lucide-trash-2`) e rótulo acessível, que remove aquela linha do formulário.
- **[Req-11]** **When** o usuário remove um revisor e salva a configuração, o sistema **shall** gravar `.oh-my-sdd/config/review.json` sem o revisor removido (preservando os demais e campos desconhecidos, como já faz o contrato atual); **While** não houver salvamento, a remoção permanece apenas no formulário.
- **[Req-12]** **If** o usuário remover todos os revisores e tentar salvar com `enabled=true`, o sistema **shall** rejeitar a gravação com erros de validação visíveis e manter o arquivo anterior intacto; **If** `enabled=false`, o sistema **shall** permitir salvar com zero revisores.

### Métricas por spec e gráficos

- **[Req-13]** **When** o usuário abre a aba `Métricas` de uma spec, o sistema **shall** exibir um painel com indicadores (KPI tiles) e gráficos gerados a partir das métricas da spec: tempo total de implementação, duração do review, progresso de tarefas (`done/total` e percentual), retrabalho (findings totais e por severidade, seats com findings, seats inválidos/ungrounded, veredito e nº de rounds), e modelos/personas usados no council.
- **[Req-14]** **While** existe sessão em `runtime/sessions/<slug>.json` ou `sessions/archived/<slug>.json`, o sistema **shall** calcular o tempo de implementação como `(completedAt ou updatedAt) − startedAt`, exibindo duração humanizada (ex: `1 h 40 min`) e fase/status; **If** a sessão não existir ou for inválida, o sistema **shall** exibir "sem dados de sessão" sem quebrar o painel.
- **[Req-15]** **While** o review existir (`runtime/review/<slug>/summary.json`), o sistema **shall** derivar: veredito agregado, duração (`finishedAt − startedAt`), seats (modelo, persona, status, veredito, nº de findings, fundamentação), contagem total de findings e distribuição por severidade extraída dos prefixos `[critical|important|minor]` (ou "não classificado"), total de citações `ungrounded` e nº de rounds de review registrados para o slug.
- **[Req-16]** **While** existir `runtime/sessions/<slug>.rulings.md`, o sistema **shall** exibir a contagem de linhas `Ruling:` como métrica de decisões internas; **If** o arquivo não existir, o sistema **shall** exibir zero/sem dados.
- **[Req-17]** **While** existir `tasks.md`, o sistema **shall** exibir gráfico de progresso (concluídas x pendentes) e percentual; **If** `tasks.md` não existir, o sistema **shall** exibir estado vazio correspondente.
- **[Req-18]** **While** o usuário visualiza o painel de métricas, os gráficos **shall** ser renderizados localmente (SVG/CSS), responsivos, com legenda/rótulos de acessibilidade, legíveis em light e dark mode, e sem dependência de CDN ou rede externa; o painel **shall** incluir também presença/carimbo dos artefatos (`spec.md`, `plan.md`, `tasks.md`, `REVIEW.md`) e a linha do tempo das fases disponíveis.
- **[Req-19]** **When** a API local recebe `GET /api/projects/<id>/specs/<slug>`, o sistema **shall** incluir no JSON o objeto `metrics` com todos os campos derivados (ou `null` quando indisponível), mantendo os campos atuais intactos; **If** o projeto ou a spec não existirem, o sistema **shall** manter as respostas 404 atuais.

## 4. Critérios de Aceite

- [ ] Sidebar aparece à esquerda em desktop com Home, Projetos (dropdown com projetos reais da API) e switch de tema no rodapé; item ativo destacado; em viewport pequena vira drawer funcional.
- [ ] Trocar o tema pelo switch da sidebar alterna light/dark e persiste após reload; default segue o sistema.
- [ ] Clicar em card ou linha de spec abre `/projects/<id>/specs/<slug>`; alternância grade/lista, filtro por fase/veredito e ordenação funcionam sem reload; filtro sem resultados mostra estado vazio com limpar filtros.
- [ ] Detalhe da spec exibe abas `Visão geral`, `Métricas` e `Artefatos`; `?tab=metrics` abre diretamente a aba de métricas.
- [ ] Cada revisor na config de review tem botão de lixeira que remove a linha; salvar persiste a remoção no `review.json`; salvar `enabled=true` sem revisores retorna erros e preserva o arquivo.
- [ ] Aba `Métricas` exibe KPIs e gráficos de: tempo de implementação, progresso de tarefas, retrabalho (findings por severidade, veredito, seats inválidos, ungrounded, rounds) e modelos/personas do council (status, veredito, findings por seat).
- [ ] Spec sem sessão/review/tasks mostra estados vazios parciais sem erro de página.
- [ ] `GET /api/projects/<id>/specs/<slug>` retorna `metrics` com valores derivados corretos para fixture; testes Node e Vitest verdes; `npx oh-my-sdd ui` build servido reflete a UI nova.
- [ ] Docs EN/PT e `mkdocs.yml` descrevem a sidebar, as abas, a remoção de revisor e o painel de métricas.

## 5. Requisitos Não-Funcionais e Contratos

- **Sem novas dependências de runtime no pacote raiz** (`chalk`, `inquirer`, `ora` continuam os únicos). Na pasta `ui/`, gráficos são SVG/CSS nativos — não adicionar biblioteca de charts nem carregar recursos de CDN.
- **Sem rede externa**: apenas `127.0.0.1`; métricas lidas do disco do projeto em modo somente leitura; a única escrita continua em `.oh-my-sdd/config/review.json` via o contrato existente.
- **Contrato de `metrics`** (aditivo em `GET /api/projects/<id>/specs/<slug>`):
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
- **Acessibilidade**: botões com `aria-label`, abas com semântica de tablist, gráficos com texto alternativo/resumo acessível, navegação por teclado nos cards/linhas.
- **Verificação**: testes Node em `test/ui-projects.test.js`/novos testes de métricas cobrindo fixture completa, parcial (só spec) e ausente; testes Vitest em `ui/tests/` para sidebar, alternância de visualização/abas, remoção de revisor e renderização do painel de métricas; `npm --prefix ui run generate` deve gerar o build servido.
- **Documentação**: atualizar páginas EN/PT da UI em `docs/` e `mkdocs.yml` se necessário, além do README se descrever a interface.
