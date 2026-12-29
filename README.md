# oh-my-sdd

![sdd-header](image.png)

A set of global Claude Code skills that rigorously enforce **Spec-Driven Development (SDD)**: before implementing any task, Claude analyzes the project, generates `constitution.md` → `spec.md` → `plan.md` → `tasks.md`, with mandatory human validation before implementation is allowed to start.

📖 **Documentation:** [English](https://slpascoal.github.io/oh-my-sdd/) · [Português](https://slpascoal.github.io/oh-my-sdd/pt/)

## Installation

```bash
npx oh-my-sdd install
```

This installs the 8 skills globally in `~/.claude/skills/`, available in any project opened in Claude Code — installation does not depend on the directory the command is run from.

## Architecture

An orchestrator skill (`oh-my-sdd`) activates, in sequence, 5 specialized skills — one per SDD phase:

| Skill | Responsibility |
|---|---|
| `oh-my-sdd` | Orchestrates the flow, identifies the input (free text or Jira) and activates the others in order |
| `oh-my-sdd-constitution` | Founds the constitution on what the project already documents and practices: scans `CLAUDE.md`, `AGENTS.md`, `.cursor/rules/`, `CONTRIBUTING.md`, lint configs and CI workflows first (every rule traced to its source, conflicts asked — never silently resolved), then falls back to code analysis, asking the user only what remains |
| `oh-my-sdd-specify` | Generates `spec.md` in EARS/GEARS — **human checkpoint #1** |
| `oh-my-sdd-plan` | Translates the validated spec into technical decisions (`plan.md`) |
| `oh-my-sdd-tasks` | Breaks the plan into atomic tasks (`tasks.md`) — **human checkpoint #2** |
| `oh-my-sdd-implement` | Implements task by task, only after both checkpoints are confirmed |

Each installed skill is self-contained: it gets its own copy of [`knowledge/`](./knowledge), the SDD knowledge base (maturity levels, EARS/GEARS syntax, artifact hierarchy, practical examples) that underpins how each phase generates its document.

## Usage

Once installed, the flow is automatically discovered by Claude Code whenever a task should be specified before being implemented. It can also be invoked directly:

```
/oh-my-sdd "add a logout endpoint that invalidates the refresh token"
/oh-my-sdd PROJ-123
/oh-my-sdd https://company.atlassian.net/browse/PROJ-123
```

## Other commands

```bash
npx oh-my-sdd status      # shows which of the 8 skills are installed and whether any file was manually modified
npx oh-my-sdd uninstall   # removes the 8 skills from ~/.claude/skills/
```

## Adaptive scale

Not every task deserves the full pipeline. Before running any sub-skill, the orchestrator classifies the task and routes it:

- **QUICK** — inline mini-spec + single confirmation, straight to implementation (typos, isolated bug fixes)
- **SMALL** — condensed spec + tasks with embedded decisions, both human checkpoints kept
- **MEDIUM / LARGE** — full pipeline, unchanged

Classification + reason print in one line and are recorded in `.oh-my-sdd/runtime/scale.json` (gitignored). The model may only reclassify **upward**; only you can force the scale down. See [Quick Start](https://slpascoal.github.io/oh-my-sdd/getting-started/quick-start/) for the full criteria table.

## Change hygiene

SDD disciplines what comes before and after implementation; change hygiene disciplines the edit itself. Four behavioral guardrails are embedded in the artifacts you already review:

| Guardrail | Where it acts | What it enforces |
|---|---|---|
| **Surface assumptions** | `specify` → `implement` | Assumptions and competing interpretations are written down; ambiguity stops the run instead of being silently resolved |
| **Minimum that solves** | `plan` → `implement` | No unrequested features, single-use abstractions, or speculative configuration; every abstraction justifies today's problem and current consumers |
| **Surgical diff** | `tasks` → `implement` | Every changed line traces to a task; adjacent untouched code is never reformatted or refactored; only self-created orphans are removed |
| **Verifiable per task** | `tasks` → `implement` | Each task declares its verification up front and cannot be checked off until that verification runs |

Full rules live in [`knowledge/7-change-hygiene.md`](./knowledge/7-change-hygiene.md). QUICK tasks apply only the minimal subset (assumptions, minimum, surgical diff); MEDIUM/LARGE apply all four. No new skill, phase, or human checkpoint is added.

## Execution discipline

Change hygiene disciplines the edit; execution discipline disciplines the proof. Four rules are embedded in the pipeline where they act:

| Rule | Where it acts | What it enforces |
|---|---|---|
| **Evidence before claims** | `implement` → report | Run the command, read output and exit code, then state the result. No claim without a fresh run |
| **Test first** | `tasks` → `implement` | Behavior changes start with a test that failed; minimum code to pass; whole suite before finishing |
| **Root cause first** | `implement` on failure | Reproduce and isolate before fixing; after three failed fixes, stop and question the architecture |
| **Record, don't improvise** | `implement` | Plan-internal decisions become `Ruling: decision — reason — cost if wrong`; scope, security and irreversible actions stop and ask |

Full rules live in `knowledge/8-verification-discipline.md`, `9-test-first-execution.md`, `10-systematic-debugging.md` and `11-execution-records.md`. Scale still governs rigor: QUICK gets evidence and root cause, SMALL adds TDD, MEDIUM/LARGE get the full set plus an optional fresh-context review.

## Multi-tool export

oh-my-sdd is Claude Code-first, but the SDD flow itself is tool-agnostic. Export the distilled rules so other AI tools follow the same pipeline in the same repo:

```bash
npx oh-my-sdd export cursor|codex|gemini|windsurf|zed
```

| Tool | Surface | Strategy |
|---|---|---|
| Cursor | `.cursor/rules/oh-my-sdd.mdc` | own file |
| Codex | `AGENTS.md` | marked section |
| Gemini CLI | `GEMINI.md` | marked section |
| Windsurf | `.windsurf/rules/oh-my-sdd.md` | own file |
| Zed | `.zed/rules/oh-my-sdd.md` | own file |

Marked-section tools get idempotent merge between `<!-- oh-my-sdd:start|end -->` markers — third-party content is never touched; re-runs update only our section. Unsupported tool: list + exit 1.

## Feature report

Portfolio view of every SDD feature in the current project — slug, current phase, task progress and pending acceptance criteria:

```bash
npx oh-my-sdd report          # human table
npx oh-my-sdd report --json   # stable machine schema ([{slug, phase, tasks_done, tasks_total, pending_criteria}])
```

Phase derivation: active session > task checkboxes > artifact presence (`specify` → `plan` → `tasks` → `implement` → `done`). Read-only; the oh-my-sdd repo itself is the first user (dogfooding).

## Session hooks (optional)

Never lose the thread of an SDD run between sessions. Install lifecycle hooks in the current project:

```bash
npx oh-my-sdd hook install          # or: npx oh-my-sdd install --with-hooks
npx oh-my-sdd hook uninstall        # removes only oh-my-sdd entries
```

When a session starts with an implementation in progress, you get a one-line resume hint (`feature X, N/M tasks — resume with /oh-my-sdd-implement <slug>`); when a response ends with an active workflow, a short next-step reminder. Fully informative: hooks are fail-silent (exit 0, never block), read only `.oh-my-sdd/runtime/`, and merge into `.claude/settings.json` without touching third-party hooks.

## Local web UI (Nuxt 4 + Nuxt UI)

A local browser interface served on `127.0.0.1` by the CLI itself — configure the review council and browse projects, constitutions and feature specs (with a short "what was asked" / "what was built" summary, spec detail tabs, grid/list views and a per-spec metrics dashboard for implementation time, review rework, task progress, council models and timeline) without leaving the browser:

```bash
npx oh-my-sdd ui serve          # foreground server (default http://127.0.0.1:4780)
npx oh-my-sdd ui install        # global SessionStart hook: brings the UI up when an agent session starts
npx oh-my-sdd ui status|stop    # inspect or stop the running instance
```

The UI edits the same `.oh-my-sdd/config/review.json` contract used by the CLI (each reviewer row has a trash button to remove it) and never touches specs or code. Navigation uses a left sidebar (Home, project dropdown, theme switch at the footer); specs open in tabs (`Visão geral` / `Métricas` / `Artefatos`). It follows the system theme by default (`UColorModeSwitch` toggles light/dark), binds to localhost only, and runs on Node ≥ 18.18 (Node 22.22+ is only needed to build `ui/`). See the [Local Web UI docs](https://slpascoal.github.io/oh-my-sdd/ui/).

## Project layout

Everything oh-my-sdd writes lives under `.oh-my-sdd/` in the target project:

| Path | Versioned | Content |
|---|---|---|
| `specs/<slug>/` | yes | `spec.md`, `plan.md`, `tasks.md` — the SDD artifacts |
| `config/` | yes | `sensors.json`, future behavior flags |
| `runtime/` (gitignored) | no | execution state: `sessions/`, sensor evidence, `scale.json` |

Execution state is never committed. The orchestrator ensures `.oh-my-sdd/runtime/` is in `.gitignore` on first use; during implementation, a `sessions/<slug>.json` tracks fine-grained progress (current task, timestamps) so an interrupted run resumes where it stopped — `tasks.md` checkboxes remain the formal source of truth, and the session is archived when the feature closes.

## Sensors & evidence

Implementation only counts as done when real commands prove it. Sensors are per-stack auto-detected checks (tests, typecheck, lint — Node, Python, Go, Rust, Java) stored in `.oh-my-sdd/config/sensors.json`:

```bash
npx oh-my-sdd sensor init --yes        # detect the stack, write the config (asks first; --yes to skip)
npx oh-my-sdd sensor run <slug>        # run sensors, write evidence, block on required failure
npx oh-my-sdd sensor status <slug>     # evidence table with fingerprint validity
```

Before its final report, `oh-my-sdd-implement` runs the sensors and blocks on any required failure. Acceptance criteria are reported as met only with evidence (passing sensor or manual check note); otherwise they stay explicitly **pending verification**. Evidence lives in `.oh-my-sdd/runtime/` (gitignored) and expires when tracked code changes. See the [CLI reference](https://slpascoal.github.io/oh-my-sdd/cli/) for details.

## Knowledge base

The [`knowledge/`](./knowledge) folder documents the SDD fundamentals used by every skill: maturity levels (spec-first, spec-anchored, spec-as-source), best practices for writing specs and constitutions, EARS/GEARS syntax, and complete practical examples.

## License

MIT
