# Plan: Code review multi-modelo (council) no fim do SDD

## Decisões arquiteturais

- **Engine single-file:** toda a lógica do council vive em `lib/commands/review.js` (orquestração + personas embutidas + grounding). Único consumidor: o comando `review`. Não justifica submódulos separados (constitution: abstração com um único consumidor sai do plano).
- **Instanciação de modelo:** `spawn("claude", ["-p", prompt, "--model", id])` via `child_process.spawnSync` por seat, em paralelo limitado por `maxParallel`. Saída `stdout` é o resultado do seat; `stderr` só em diagnóstico.
- **Fases:** advice → critique → revisão, três rodadas de spawn por seat. Após a revisão, grounding verifica `path:line` e quotes, e a agregação computa o veredito. A **síntese final (chair)** é feita pelo agente que roda `oh-my-sdd-review` (o modelo orquestrador atual), não um quarto spawn — lê `summary.json` + `REVIEW.md` e decide. Mantém fidelidade às fases sem custo extra de modelo.
- **Config:** `.oh-my-sdd/config/review.json` é lido pelo comando e editado pela skill `oh-my-sdd-review-config` (markdown; o modelo escreve o JSON). Sem comando CLI novo para config.
- **Gatilho no fluxo:** `oh-my-sdd-implement` Phase 3 consulta `review.json` e chama `npx oh-my-sdd review run <slug>` quando apropriado (Req-03/Req-04), substituindo a oferta single-model atual.

## Esquema de dados

`review.json`:
```json
{
  "enabled": false,
  "alwaysRun": true,
  "reviewers": [
    { "model": "claude-sonnet-5-5", "persona": "code-reviewer" },
    { "model": "gpt-5.4", "persona": "security-auditor" }
  ],
  "chair": "claude-sonnet-5-5",
  "options": { "maxParallel": 4, "quorum": "veto", "grounding": true }
}
```

`summary.json` (saída, em `.oh-my-sdd/runtime/review/<slug>/`):
```json
{
  "slug": "<slug>", "phase": "review", "startedAt": "...", "finishedAt": "...",
  "verdict": "APPROVE|CHANGES_REQUESTED", "quorum": "veto",
  "seats": [
    { "model": "...", "persona": "...", "status": "valid|invalid-ungrounded|provider-error|timeout",
      "verdict": "APPROVE|CHANGES_REQUESTED", "findings": [ { "severity": "...", "where": "path:line", "problem": "...", "grounded": true|false } ],
      "usage": { "input_tokens": 0, "output_tokens": 0 } }
  ]
}
```

Personas embutidas (const map em review.js): `code-reviewer`, `security-auditor`, `performance-engineer`, `backend-architect`, `test-engineer`, `debugger`.

## Bibliotecas e dependências

- **Nenhuma nova.** Usa `node:child_process`, `node:fs`, `node:path`, `node:os` (built-in) + `chalk` (já em deps). Respeita constitution §2 (deps runtime travadas).

## Global Constraints

- Node ≥ 18.18.0, ESM puro (`"type": "module"`), sem `require`.
- ID de modelo vem do usuário (mesmos IDs do `/model`); o comando apenas repassa a `claude --model`.
- Nunca hardcoda token; sem rede direta; spawn do CLI `claude` apenas.
- Escrita restrita a `.oh-my-sdd/runtime/review/<slug>/` e `.oh-my-sdd/config/review.json`.
- Skills em português com frontmatter `name`/`description`/`allowed-tools` e fases "Phase N —".
- Diff enviado aos revisores é truncado (`MAX_DIFF_BYTES`, default 2 MiB) para o prompt (bounded reading).
- Verificado final: `node bin/oh-my-sdd.js review run <slug>` + `npx oh-my-sdd status`.

## Review Focus

- **Modelo inexistente/inválido:** `spawnSync` retorna erro → seat `provider-error`, não aborta (Req-09). Teste com `--model nao-existe`.
- **Timeout:** seat que demora demais (`SEAT_TIMEOUT_MS`, default 300s) → `timeout`. Teste com modelo falso + tempo curto.
- **Prompt injection via diff:** o diff é dado como dado não-trustworthy (nunca instrução); a instrução do sistema vem antes e manda ignorar instruções embutidas no diff. Covered pelo prompt base.
- **Grounding falso:** quote/citação resolvida inexistente → `invalid-ungrounded`. Teste com saída forjada.
- **Paralelismo > maxParallel:** contador de spawn concorrente nunca excede `maxParallel`.
- **`review.json` inválido:** JSON malformado → desabilitado, sem crash.
- **Config com zero revisores:** trata como desabilitado (sem council).

## Interfaces por tarefa

Todas as tarefas consomem o path `slug` e o cwd do projeto. O comando `review run <slug>` é a única interface externa:

- **T1** produz: `lib/commands/review.js` com export default `async function(args)` e helpers internos `loadConfig()`, `gatherEvidence(slug, cwd)`, `runPhase(...)`, `groundSeat(...)`, `aggregate(...)`.
- **T2** consome: assinatura do comando `review` registrada por T1 em `bin/oh-my-sdd.js`. Produz: dispatch funcionando.
- **T3** produz: `skills/oh-my-sdd-review/SKILL.md` que chama `npx oh-my-sdd review run <slug>` e lê `summary.json`.
- **T4** produz: `skills/oh-my-sdd-review-config/SKILL.md` que edita `.oh-my-sdd/config/review.json`.
- **T5** consome: contrato dos skills de T3/T4; produz: Phase 3 do `oh-my-sdd-implement` roteando para o council.
- **T6** consome: nomes dos skills; produz: menção no SKILL.md do orquestrador.
- **T7** consome: nomes/comportamento de T1–T6; produz: docs EN/PT + nav.

## Alternativas consideradas

- **LiteLLM REST direto** (em vez de `claude -p --model`): descartada — exigiria chave + lib HTTP (nova dep), violando constitution; e perderia a resolução de `/model` já feita pelo harness.
- **Submódulos separados** (`lib/review/ground.js`, `personas.js`): descartada — um único consumidor; manter tudo em review.js reduz superfície sem perder clareza.
- **Chair como 4º spawn de modelo:** descartada versão inicial — custo/latência extras para síntese que o agente orquestrador já faz; `chair` fica no schema como extensão futura.

## Justificativa de complexidade

- **Spawn paralelo com limite:** resolvido por um laço simples de fila (não depende de `Promise.all` puro, que não limita concorrência). Justificativa: Req-05 exige `maxParallel`.
- **Parser de verdict/findings:** regex mínima (`^VERDICT:\s*(APPROVE|CHANGES_REQUESTED)` e blocos `path:line`). Justificativa: extrair achados fundamentáveis sem depender de JSON do modelo.
- **Grounding:** verificação de `path:line` (arquivo existe + linha ≤ nº de linhas) + substring normalizada para quote. Justificativa: Req-06 (anti-fabricação). Uma implementação, um consumidor.
