# Local Web UI

Besides the terminal flow, oh-my-sdd ships a **local browser interface** served on localhost by the CLI itself. It has two focused jobs:

- **Configure the review council** for a project — the same `.oh-my-sdd/config/review.json` contract used by the `oh-my-sdd-review-config` skill and `oh-my-sdd review run`.
- **Browse your SDD projects** — each project's `constitution.md` and its feature specs, with a short summary of what was asked (the spec's intent section) and what was built (completed tasks, plan decisions, review verdict), the full rendered artifacts, and a per-spec metrics dashboard (implementation time, rework from review, task progress, council models, artifacts and timeline).

Development still happens in the terminal with the skills — the UI never edits specs, constitution or code.

## Commands

```bash
npx oh-my-sdd ui serve [--port N] [--open]   # foreground server on 127.0.0.1 (default port 4780)
npx oh-my-sdd ui ensure [--hook]             # singleton server + register current project
npx oh-my-sdd ui stop                        # stop the running instance
npx oh-my-sdd ui status                      # running? port? how many projects?
npx oh-my-sdd ui install                     # global SessionStart hook that opens the UI
npx oh-my-sdd ui uninstall                   # remove only the oh-my-sdd hook entry
```

Environment variables: `OH_MY_SDD_UI_PORT` (default port), `OH_MY_SDD_UI_ALWAYS_OPEN=1` (open the browser on every session, not only when the server starts), `OH_MY_SDD_UI_NO_OPEN=1` (never open the browser).

## Auto-open when an agent session starts

`npx oh-my-sdd ui install` copies a self-contained launcher (server code + built SPA) to `~/.claude/skills/oh-my-sdd-ui-hook/` and adds a `SessionStart` entry to your **global** `~/.claude/settings.json`:

```json
{
  "type": "command",
  "command": "node \"/home/<user>/.claude/skills/oh-my-sdd-ui-hook/lib/ui/run.mjs\" ui ensure --hook >/dev/null 2>&1 || true"
}
```

The hook runs the local launcher via `node` — no `npx`, no npm registry lookup and no local `node_modules` shadowing. Re-run `npx oh-my-sdd ui install` after upgrading the package so the copied launcher and SPA match the new version.

It merges safely — third-party hooks are preserved, and `ui uninstall` removes only the oh-my-sdd entry. `--hook` is non-blocking and fail-silent: it registers the current directory in the project registry (when it contains `.oh-my-sdd/`), starts the singleton server in the background if needed, and exits immediately without output.

## Navigation, spec views and review editor

- **Left sidebar** — `Home`, a `Projetos` dropdown listing the registered project names (clicking a name opens `/projects/<id>`), and the theme switch (`UColorModeSwitch`) anchored at the bottom. On small viewports the sidebar collapses into a drawer opened from the top menu button and closes on navigation.
- **Project specs** — specs are clickable cards/rows. The list can be toggled between **grid** and **compact list** (preference saved in browser `localStorage` under `oh-my-sdd:spec-view`), filtered by phase and review verdict, and sorted by name or task progress. When filters match nothing, an empty state offers **Limpar filtros**.
- **Spec detail tabs** — `Visão geral` (*what was asked* / *what was built*), `Métricas` (metrics panel) and `Artefatos` (`spec.md`, `plan.md`, `tasks.md`, `REVIEW.md`). The active tab is reflected in `?tab=overview|metrics|artifacts` and can be linked directly; unknown values fall back to `Visão geral`.
- **Review config** — each reviewer row has a trash button (`aria-label="Remover revisor"`) that removes that row from the form; removal persists only after **Salvar configuração**. Saving with `enabled=true` and zero reviewers is rejected with validation errors and leaves the previous `review.json` intact; `enabled=false` with zero reviewers is allowed.

## Metrics per spec

The spec detail API (`GET /api/projects/<id>/specs/<slug>`) includes an additive `metrics` object computed deterministically on the server from existing artifacts and runtime files — no LLM, no network, no chart library:

- **Implementation time** — session `startedAt` → `completedAt` (or `updatedAt` while in progress), reading `runtime/sessions/<slug>.json` and falling back to `runtime/sessions/archived/<slug>.json`.
- **Review duration and rework** — `runtime/review/<slug>/summary.json`: verdict, duration, total findings and distribution by severity (`critical` / `important` / `minor` / unclassified), invalid/ungrounded seats, ungrounded citations, review rounds, and per-seat model/persona/status/verdict/findings.
- **Task progress** — done/total from `tasks.md` (percent); **rulings** — count of `Ruling:` lines in `runtime/sessions/<slug>.rulings.md`.
- **Artifacts and timeline** — presence of `spec.md`, `plan.md`, `tasks.md`, `REVIEW.md` and the implementation/review intervals.

The `Métricas` tab renders KPI tiles plus SVG/CSS charts (task donut, horizontal bars for severity and per-seat findings, proportional timeline) that adapt to light/dark mode. Missing session/review/tasks/rulings data shows empty states instead of errors.

## Project registry

Projects live in arbitrary folders, so the UI reads a registry at `~/.oh-my-sdd/projects.json`. It is filled by the session hook (any directory with `.oh-my-sdd/` opened under Claude Code) and can also be edited from the UI (add a path — validated for `.oh-my-sdd/` — or remove an entry). Projects whose path disappeared are shown as unavailable and can be removed.

## Architecture and safety

- The UI is built with **Nuxt 4 + Nuxt UI** (`ui/`), prerendered as a static SPA (`nuxt generate` → `ui/.output/public`).
- At runtime, the CLI serves the static build plus a small JSON API using Node's built-in `http` module — the package stays compatible with Node ≥ 18.18; Node 22.22+ is only required to develop/build the `ui/` app (`npm run build:ui`).
- Binding is strictly `127.0.0.1`; no external network calls, no tokens, no telemetry.
- Writes are limited to `~/.oh-my-sdd/projects.json`, `~/.oh-my-sdd/ui.json`, the selected project's `.oh-my-sdd/config/review.json` (plus transient `.lock`/`.tmp` siblings and a `.bak` of an invalid previous file), and `~/.claude/settings.json` (only via explicit `ui install` / `ui uninstall`, with transient `.lock`/`.tmp` siblings).
- Markdown is rendered client-side with `marked` and sanitized with DOMPurify; HTML/scripts inside artifacts never execute (the sanitization test runs on Node 22+ via `node --test test/ui-markdown.test.js`).
- Theme follows the operating system by default (`colorMode.preference: 'system'`) and the sidebar footer toggle (`UColorModeSwitch`) persists the user's choice in the browser.

## Development

```bash
npm run build:ui                                  # runs `nuxt generate` in ui/ (requires Node 22+)
npx oh-my-sdd ui serve                            # serves the built SPA + API
npm --prefix ui run dev                           # Nuxt dev server (proxies /api to 127.0.0.1:4780)
npm --prefix ui test                              # Vitest component/page tests (ReviewConfigForm, ProjectCard, AppSidebar, metrics panel, spec tabs, spec list views)
```
