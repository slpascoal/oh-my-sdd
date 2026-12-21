# Interface web local

Além do fluxo via terminal, o oh-my-sdd traz uma **interface web local** servida em localhost pela própria CLI. Ela tem dois trabalhos focados:

- **Configurar o council de review** do projeto selecionado — o mesmo contrato de `.oh-my-sdd/config/review.json` usado pela skill `oh-my-sdd-review-config` e pelo `oh-my-sdd review run`.
- **Visualizar os projetos SDD** — a `constitution.md` de cada projeto e as specs de cada tarefa, com um resumo curto do que foi pedido (seção de intenção do spec) e do que foi montado (tarefas concluídas, decisões do plano, veredito do review), além dos artefatos completos renderizados.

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

## Registro de projetos

Projetos vivem em pastas arbitrárias, então a UI lê um registro em `~/.oh-my-sdd/projects.json`. Ele é alimentado pelo hook de sessão (qualquer diretório com `.oh-my-sdd/` aberto no Claude Code) e também pode ser editado pela UI (adicionar um path — validado por `.oh-my-sdd/` — ou remover uma entrada). Projetos cujo path sumiu aparecem como indisponíveis e podem ser removidos.

## Arquitetura e segurança

- A UI é construída com **Nuxt 4 + Nuxt UI** (`ui/`), gerada como SPA estática (`nuxt generate` → `ui/.output/public`).
- Em runtime, a CLI serve o build estático mais uma API JSON pequena usando o módulo `http` nativo do Node — o pacote continua compatível com Node ≥ 18.18; Node 22.22+ só é necessário para desenvolver/buildar o app em `ui/` (`npm run build:ui`).
- Bind restrito a `127.0.0.1`; nenhuma chamada de rede externa, nenhum token, nenhuma telemetria.
- Escrita limitada a `~/.oh-my-sdd/projects.json`, `~/.oh-my-sdd/ui.json`, ao `.oh-my-sdd/config/review.json` do projeto selecionado (mais irmãos transitórios `.lock`/`.tmp` e um `.bak` do arquivo anterior inválido) e ao `~/.claude/settings.json` (somente via `ui install` / `ui uninstall` explícitos, com irmãos transitórios `.lock`/`.tmp`).
- Markdown é renderizado no cliente com `marked` e sanitizado com DOMPurify; HTML/scripts dentro dos artefatos nunca executam (o teste automatizado de sanitização roda em Node 22+ via `node --test test/ui-markdown.test.js`).
- O tema segue o sistema operacional por padrão (`colorMode.preference: 'system'`) e o toggle no header (`UColorModeSwitch`) persiste a escolha no browser.

## Desenvolvimento

```bash
npm run build:ui                                  # roda `nuxt generate` em ui/ (exige Node 22+)
npx oh-my-sdd ui serve                            # serve a SPA gerada + API
npm --prefix ui run dev                           # servidor dev do Nuxt (proxy de /api para 127.0.0.1:4780)
npm --prefix ui test                              # testes de componente Vitest (ReviewConfigForm, ProjectCard)
```
