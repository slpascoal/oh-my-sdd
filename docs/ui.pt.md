# Interface web local

Além do fluxo via terminal, o oh-my-sdd traz uma **interface web local** servida em localhost pela própria CLI. Ela tem dois trabalhos focados:

- **Configurar o council de review** do projeto selecionado — o mesmo contrato de `.oh-my-sdd/config/review.json` usado pela skill `oh-my-sdd-review-config` e pelo `oh-my-sdd review run`.
- **Visualizar os projetos SDD** — a `constitution.md` de cada projeto e as specs de cada tarefa, com um resumo curto do que foi pedido (seção de intenção do spec) e do que foi montado (tarefas concluídas, decisões do plano, veredito do review), além dos artefatos completos renderizados e de um painel de métricas por spec (tempo de implementação, retrabalho do review, progresso de tarefas, modelos do council, artefatos e timeline).

O desenvolvimento continua acontecendo no terminal com as skills — a interface nunca edita specs, constitution nem código.

## Comandos

```bash
npx oh-my-sdd ui serve [--port N] [--open]   # servidor em primeiro plano em 127.0.0.1 (porta padrão 4780)
npx oh-my-sdd ui ensure [--hook]             # garante servidor singleton + registra projeto atual
npx oh-my-sdd ui stop                        # encerra a instância em execução
npx oh-my-sdd ui status                      # está no ar? porta? quantos projetos?
npx oh-my-sdd ui install                     # hook SessionStart global que abre a UI
npx oh-my-sdd ui uninstall                   # remove apenas a entrada do oh-my-sdd
```

Variáveis de ambiente: `OH_MY_SDD_UI_PORT` (porta padrão), `OH_MY_SDD_UI_ALWAYS_OPEN=1` (abre o browser em toda sessão, não só quando o servidor sobe), `OH_MY_SDD_UI_NO_OPEN=1` (nunca abre o browser).

## Auto-open ao iniciar uma sessão de agente

`npx oh-my-sdd ui install` copia um launcher autocontido (código do servidor + SPA gerada) para `~/.claude/skills/oh-my-sdd-ui-hook/` e adiciona uma entrada `SessionStart` no seu `~/.claude/settings.json` **global**:

```json
{
  "type": "command",
  "command": "node \"/home/<user>/.claude/skills/oh-my-sdd-ui-hook/lib/ui/run.mjs\" ui ensure --hook >/dev/null 2>&1 || true"
}
```

O hook roda o launcher local via `node` — sem `npx`, sem consulta ao registry npm e sem shadowing por `node_modules` local. Re-execute `npx oh-my-sdd ui install` após atualizar o pacote para que o launcher copiado e a SPA fiquem na nova versão.

O merge é seguro — hooks de terceiros são preservados, e `ui uninstall` remove só a entrada do oh-my-sdd. `--hook` é não bloqueante e fail-silent: registra o diretório atual no registro de projetos (quando contém `.oh-my-sdd/`), sobe o servidor singleton em background se necessário e sai imediatamente sem output.

## Navegação, visualização de specs e edição de review

- **Sidebar lateral** — `Home`, dropdown `Projetos` com os nomes dos projetos registrados (clicar no nome abre `/projects/<id>`) e o switch de tema (`UColorModeSwitch`) ancorado no rodapé. Em viewports pequenas a sidebar vira um drawer aberto pelo botão de menu no topo e fecha ao navegar.
- **Specs do projeto** — specs são cards/linhas clicáveis. A lista alterna entre **grade** e **lista compacta** (preferência salva no browser em `localStorage`, chave `oh-my-sdd:spec-view`), filtra por fase e veredito de review e ordena por nome ou progresso de tarefas. Quando nenhum filtro corresponde, um estado vazio oferece **Limpar filtros**.
- **Abas do detalhe da spec** — `Visão geral` (*o que foi pedido* / *o que foi montado*), `Métricas` (painel de métricas) e `Artefatos` (`spec.md`, `plan.md`, `tasks.md`, `REVIEW.md`). A aba ativa é refletida em `?tab=overview|metrics|artifacts` e pode ser linkada diretamente; valores desconhecidos caem em `Visão geral`.
- **Config de review** — cada linha de revisor tem um botão de lixeira (`aria-label="Remover revisor"`) que remove a linha do formulário; a remoção só persiste após **Salvar configuração**. Salvar com `enabled=true` e zero revisores é rejeitado com erros de validação e preserva o `review.json` anterior; `enabled=false` com zero revisores é permitido.

## Métricas por spec

A API de detalhe da spec (`GET /api/projects/<id>/specs/<slug>`) inclui um objeto `metrics` aditivo calculado deterministicamente no servidor a partir dos artefatos e do runtime existentes — sem LLM, sem rede e sem biblioteca de gráficos:

- **Tempo de implementação** — sessão `startedAt` → `completedAt` (ou `updatedAt` enquanto em andamento), lendo `runtime/sessions/<slug>.json` com fallback para `runtime/sessions/archived/<slug>.json`.
- **Duração e retrabalho do review** — `runtime/review/<slug>/summary.json`: veredito, duração, total de findings e distribuição por severidade (`critical` / `important` / `minor` / não classificado), seats inválidos/ungrounded, citações ungrounded, rounds de review e, por seat, modelo/persona/status/veredito/findings.
- **Progresso de tarefas** — feito/total de `tasks.md` (percentual); **rulings** — contagem de linhas `Ruling:` em `runtime/sessions/<slug>.rulings.md`.
- **Artefatos e timeline** — presença de `spec.md`, `plan.md`, `tasks.md`, `REVIEW.md` e os intervalos de implementação/review.

A aba `Métricas` renderiza KPI tiles e gráficos SVG/CSS nativos (donut de tarefas, barras horizontais de severidade e findings por seat, timeline proporcional) que se adaptam a light/dark. Sessão/review/tasks/rulings ausentes exibem estados vazios em vez de erros.

## Registro de projetos

Projetos vivem em pastas arbitrárias, então a UI lê um registro em `~/.oh-my-sdd/projects.json`. Ele é alimentado pelo hook de sessão (qualquer diretório com `.oh-my-sdd/` aberto no Claude Code) e também pode ser editado pela UI (adicionar um path — validado por `.oh-my-sdd/` — ou remover uma entrada). Projetos cujo path sumiu aparecem como indisponíveis e podem ser removidos.

## Arquitetura e segurança

- A UI é construída com **Nuxt 4 + Nuxt UI** (`ui/`), gerada como SPA estática (`nuxt generate` → `ui/.output/public`).
- Em runtime, a CLI serve o build estático mais uma API JSON pequena usando o módulo `http` nativo do Node — o pacote continua compatível com Node ≥ 18.18; Node 22.22+ só é necessário para desenvolver/buildar o app em `ui/` (`npm run build:ui`).
- Bind restrito a `127.0.0.1`; nenhuma chamada de rede externa, nenhum token, nenhuma telemetria.
- Escrita limitada a `~/.oh-my-sdd/projects.json`, `~/.oh-my-sdd/ui.json`, ao `.oh-my-sdd/config/review.json` do projeto selecionado (mais irmãos transitórios `.lock`/`.tmp` e um `.bak` do arquivo anterior inválido) e ao `~/.claude/settings.json` (somente via `ui install` / `ui uninstall` explícitos, com irmãos transitórios `.lock`/`.tmp`).
- Markdown é renderizado no cliente com `marked` e sanitizado com DOMPurify; HTML/scripts dentro dos artefatos nunca executam (o teste automatizado de sanitização roda em Node 22+ via `node --test test/ui-markdown.test.js`).
- O tema segue o sistema operacional por padrão (`colorMode.preference: 'system'`) e o toggle no rodapé da sidebar (`UColorModeSwitch`) persiste a escolha no browser.

## Desenvolvimento

```bash
npm run build:ui                                  # roda `nuxt generate` em ui/ (exige Node 22+)
npx oh-my-sdd ui serve                            # serve a SPA gerada + API
npm --prefix ui run dev                           # servidor dev do Nuxt (proxy de /api para 127.0.0.1:4780)
npm --prefix ui test                              # testes Vitest de componente/página (ReviewConfigForm, ProjectCard, AppSidebar, painel de métricas, abas da spec, visualização da lista)
```
