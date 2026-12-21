# Multi-Model Code Review (Council)

At the end of a MEDIUM/LARGE implementation, `oh-my-sdd-implement` can submit the feature's diff to a **multi-model council**: several models (the `/model` set you use via LiteLLM) review the same change in parallel, each through a distinct lens (persona), then run through three phases — advice, critique, revision — with **grounding** against the real source to reject fabricated `path:line` citations.

The council is **additive** to the existing sensor gate — it never replaces executable evidence.

## Configuration

Driven by `.oh-my-sdd/config/review.json`. Configure it interactively with the `oh-my-sdd-review-config` skill (enable/disable "always review", pick which models review and their personas), or write it directly:

```json
{
  "enabled": true,
  "alwaysRun": true,
  "reviewers": [
    { "model": "claude-sonnet-5-5", "persona": "code-reviewer" },
    { "model": "gpt-5.4", "persona": "security-auditor" }
  ],
  "options": { "maxParallel": 4, "quorum": "veto", "grounding": true }
}
```

If the file is absent, invalid, disabled, or has no reviewers, the council does not run (no fatal error).

| Field | Meaning |
|---|---|
| `enabled` | Master switch for the council |
| `alwaysRun` | `true` = run automatically at the end of every MEDIUM/LARGE implementation; `false` = offered, not forced |
| `reviewers[].model` | A model ID from your `/model` list |
| `reviewers[].persona` | One of: `code-reviewer`, `security-auditor`, `performance-engineer`, `backend-architect`, `test-engineer`, `debugger` |
| `options.maxParallel` | Concurrent reviewer seats (1–8) |
| `options.quorum` | `veto` (default): any valid seat with `CHANGES_REQUESTED` blocks |
| `options.grounding` | Verify cited `path:line` against real source (anti-fabrication) |

## How it runs

```bash
npx oh-my-sdd review run <slug>
npx oh-my-sdd review run <slug> --dry-run   # plan seats without spawning models
npx oh-my-sdd review config                  # show current config
```

Each reviewer seat spawns `claude -p --model <id>` reusing your already-active model/auth config. The three phases run per seat:

1. **Advice** — each reviewer reports findings against the diff.
2. **Critique** — each reviewer challenges the peers' findings.
3. **Revision** — each reviewer consolidates validated findings.

Then each seat's citations are **grounded**: a `path:line` that does not resolve to an existing file/line marks the seat `invalid-ungrounded` and it no longer counts toward the verdict.

The final verdict (`APPROVE`, `CHANGES_REQUESTED`, or `NO_QUORUM`) and evidence land in `.oh-my-sdd/runtime/review/<slug>/summary.json` and `REVIEW.md`. A broken seat (unknown model, timeout) is recorded as `provider-error` and never aborts the whole council.
