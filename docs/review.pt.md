# Code Review Multi-modelo (Council)

No fim de uma implementação MEDIUM/LARGE, o `oh-my-sdd-implement` pode submeter o diff da feature a um **conselho multi-modelo**: vários modelos (os `/model` que você usa via LiteLLM) revisam a mesma mudança em paralelo, cada um por uma lente (persona) distinta, e passam por três fases — advice, critique, revisão — com **grounding** contra o fonte real para rejeitar citações `path:line` fabricadas.

O conselho é **aditivo** ao gate de sensors existente — nunca substitui a evidência executável.

## Configuração

Dirigido por `.oh-my-sdd/config/review.json`. Configure interativamente com a skill `oh-my-sdd-review-config` (liga/desliga o "revisar sempre", escolhe os modelos revisores e suas personas), ou escreva direto:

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

Se o arquivo estiver ausente, inválido, desabilitado ou sem revisores, o conselho não roda (sem erro fatal).

| Campo | Significado |
|---|---|
| `enabled` | Chave-mestra do conselho |
| `alwaysRun` | `true` = roda automático no fim de toda implementação MEDIUM/LARGE; `false` = oferecido, não forçado |
| `reviewers[].model` | Um ID de modelo da sua lista de `/model` |
| `reviewers[].persona` | Uma dentre: `code-reviewer`, `security-auditor`, `performance-engineer`, `backend-architect`, `test-engineer`, `debugger` |
| `options.maxParallel` | Seats revisores concorrentes (1–8) |
| `options.quorum` | `veto` (default): qualquer seat válido com `CHANGES_REQUESTED` bloqueia |
| `options.grounding` | Verifica `path:line` citado contra o fonte real (anti-fabricação) |

## Como roda

```bash
npx oh-my-sdd review run <slug>
npx oh-my-sdd review run <slug> --dry-run   # planeja os seats sem spawnar modelos
npx oh-my-sdd review config                  # mostra a config atual
```

Cada seat revisor spawna `claude -p --model <id>` reutilizando sua config/auth de modelo já ativa. As três fases rodam por seat:

1. **Advice** — cada revisor aponta findings contra o diff.
2. **Critique** — cada revisor contesta os findings dos pares.
3. **Revisão** — cada revisor consolida os findings validados.

Depois, as citações de cada seat são **grounded**: um `path:line` que não resolve para arquivo/linha existente marca o seat `invalid-ungrounded`, e ele deixa de contar pro veredito.

O veredito final (`APPROVE`, `CHANGES_REQUESTED` ou `NO_QUORUM`) e a evidência ficam em `.oh-my-sdd/runtime/review/<slug>/summary.json` e `REVIEW.md`. Um seat quebrado (modelo inexistente, timeout) é registrado como `provider-error` e nunca aborta o conselho inteiro.
