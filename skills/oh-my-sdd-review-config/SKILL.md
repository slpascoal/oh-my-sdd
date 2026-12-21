---
name: oh-my-sdd-review-config
description: Configura o council de code review multi-modelo do oh-my-sdd — liga/desliga o review automático no fim do fluxo e escolhe quais modelos (os /model via LiteLLM) entram no painel e com qual persona. Edita .oh-my-sdd/config/review.json.
allowed-tools: Read, Write, Edit
---

# When to use this skill

Use quando o usuário quiser habilitar/desabilitar o code review multi-modelo sempre-ativo, ou ajustar quais modelos revisam:

```
/oh-my-sdd-review-config
```

# How to use this skill

Não recebe argumento. Edita `.oh-my-sdd/config/review.json` no projeto atual.

> [!IMPORTANT]
> - IDs de modelo são os mesmos que o usuário usa no `/model` (ex: `claude-sonnet-5-5`, `gpt-5.4`). Não invente IDs — peça ao usuário os IDs reais da lista de `/model`.
> - Se `review.json` não existir, crie-o. Máscara inicial: `enabled: false` até o usuário optar por ativar.

# Tool usage flow

## Phase 1 — Ler estado atual

1. `Read` em `.oh-my-sdd/config/review.json` (se não existir, reporte "ainda não configurado").
2. Apresente ao usuário, em 3-4 linhas: `enabled`, `alwaysRun`, `maxParallel`, e a lista de revisores (`modelo → persona`).

## Phase 2 — Coletar intenção do usuário

Pergunte (uma vez só, sem dar voltas):

1. **Revisar sempre?** Alterna `alwaysRun` (`true` = council roda automático no fim de toda implementação MEDIUM/LARGE; `false` = é oferecido, não automático).
2. **Quais modelos revisam?** Peça a lista de IDs do `/model` que ele quer como revisores e, para cada, uma persona dentre: `code-reviewer`, `security-auditor`, `performance-engineer`, `backend-architect`, `test-engineer`, `debugger`.
3. **Ativar agora?** Se confirmar, `enabled: true`.

## Phase 3 — Gravar `review.json`

Grave via `Write`:

```json
{
  "enabled": true,
  "alwaysRun": true,
  "reviewers": [
    { "model": "<id>", "persona": "code-reviewer" },
    { "model": "<id>", "persona": "security-auditor" }
  ],
  "options": { "maxParallel": 4, "quorum": "veto", "grounding": true }
}
```

Regras:
- `quorum` aceita `veto` (default) — qualquer seat válido com `CHANGES_REQUESTED` bloqueia.
- `grounding: true` valida `path:line` citado contra o fonte (anti-alucinação); `false` desliga essa checagem.
- `maxParallel` (1–8) limita seats concorrentes.

Reporte o novo estado em uma linha e encerre. Se o usuário optou por desligar, grave `{ "enabled": false, "alwaysRun": false, "reviewers": [] }`.
