---
name: oh-my-sdd-review
description: Roda o council de code review multi-modelo sobre o diff de uma feature SDD já implementada, instanciando em paralelo os modelos configurados em .oh-my-sdd/config/review.json, verifica grounding anti-alucinação e devolve um veredito agregado (APPROVE / CHANGES_REQUESTED) para gate no fim do implement. Geralmente invocada pelo oh-my-sdd-implement (Phase 3) ou diretamente.
allowed-tools: Read, Write, Edit, Bash, Glob, Grep
---

# When to use this skill

Use no fim da implementação de uma feature MEDIUM/LARGE para submeter o diff a revisão por vários modelos em paralelo:

```
/oh-my-sdd-review <slug-da-feature>
```

O comportamento é dirigido por `.oh-my-sdd/config/review.json` (ver `oh-my-sdd-review-config`). Se o arquivo não existir, estiver inválido, desabilitado ou sem revisores, o council não roda e a skill reporta isso sem erro.

# How to use this skill

O argumento é o **slug da feature** — deve corresponder a `.oh-my-sdd/specs/<slug>/` já implementada.

> [!IMPORTANT]
> - Esta skill apenas **orquestra o engine** (`npx oh-my-sdd review run`) e interpreta o resultado — nunca implementa a lógica de council em markdown.
> - O council é **aditivo** ao gate de sensors existente: não substitui a evidência executável.
> - Cada modelo revisor roda como `claude -p --model <id>` reutilizando a config de `/model` já ativa; nunca hardcode token, nunca ative rede própria.

# Tool usage flow

## Phase 1 — Ler contexto

Execute em paralelo:

1. `Read` em `.oh-my-sdd/config/review.json` (se não existir, o council fica desabilitado — reporte e encerre).
2. `Read` em `.oh-my-sdd/specs/<slug>/spec.md` e `.oh-my-sdd/specs/<slug>/tasks.md` (dão contexto de aceite aos revisores).
3. Confirme que o diff da feature existe (`Bash`: `git diff --stat HEAD`).

## Phase 2 — Rodar o council

1. Execute `npx oh-my-sdd review run <slug>` (Bash). O comando faz `git diff HEAD`, instancia os revisores em paralelo (fases advice → critique → revisão), roda grounding e grava `.oh-my-sdd/runtime/review/<slug>/summary.json` + `REVIEW.md`.
2. Leia o exit code e `Read` em `.oh-my-sdd/runtime/review/<slug>/summary.json`.

## Phase 3 — Gate e reparo

- Se `verdict` é `APPROVE` ou `SKIPPED`: reporte o resultado ao chamador e encerre.
- Se `verdict` é `NO_QUORUM`: nenhum seat válido (todos `provider-error`/`timeout`/`invalid-ungrounded`). Reporte os diagnósticos de `seats[].error` e encerre sem emitir gate — o usuário decide se corrige a config.
- Se `verdict` é `CHANGES_REQUESTED`: filtre os `seats[].findings` de severidade **Critical/Important** com `status: valid` (grounding ok). Corrija cada um em **um único passe**, cada correção verificada por teste que falhou primeiro; `Minor` vai para o relatório. Ao final, re-`Read` de `spec.md` para confirmar critérios de aceite ainda atendidos.

Reporte ao chamador: veredito, quantos seats válidos x falhos, e os findings Critical/Important fundamentados (com `path:line`).
