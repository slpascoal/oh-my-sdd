# Tasks: Code review multi-modelo (council) no fim do SDD

## Tasks

- [x] 1. Engine do council em `lib/commands/review.js`
      altera: lib/commands/review.js
      consome: —
      produz: export default async function(args) com subcomando `run <slug>`; helpers loadConfig(), gatherEvidence(), runPhase(), groundSeat(), aggregate()
      verifica: `node bin/oh-my-sdd.js review run <slug>` roda e, com review.json ausente, encerra sem crash (tratado como desabilitado)
      passos:
        1. criar const PERSONAS com 6 personas
        2. implementar loadConfig (lê/valida review.json; ausente/inválido → disabled)
        3. implementar gatherEvidence (git diff + spec/tasks, truncado a MAX_DIFF_BYTES)
        4. implementar runPhase (spawnSync claude -p --model, fila com maxParallel)
        5. implementar groundSeat + aggregate (verdict APPROVE/CHANGES_REQUESTED)
        6. gravar summary.json + REVIEW.md
- [x] 2. Registrar subcomando `review` no dispatch
      altera: bin/oh-my-sdd.js
      consome: export default de review.js
      produz: comando `npx oh-my-sdd review` no help
      verifica: `node bin/oh-my-sdd.js --help` lista `review`; `node bin/oh-my-sdd.js review` sem args mostra uso
      passos: reduzido (adição de entry no map de comandos + linha de help)
- [x] 3. Skill `oh-my-sdd-review`
      altera: skills/oh-my-sdd-review/SKILL.md
      consome: contrato do comando review (T1/T2)
      produz: skill que orienta a rodar `npx oh-my-sdd review run <slug>` e interpretar summary.json
      verifica: SKILL.md re-lido na íntegra tem frontmatter (name/description/allowed-tools) e fases numeradas
      passos: reduzido (documentação/skill sem comportamento executável)
- [x] 4. Skill `oh-my-sdd-review-config`
      altera: skills/oh-my-sdd-review-config/SKILL.md
      consome: schema review.json (plan)
      produz: skill que orienta editar `.oh-my-sdd/config/review.json` (enabled/alwaysRun/reviewers)
      verifica: SKILL.md re-lido tem frontmatter e fases numeradas; descreve enabled/alwaysRun/model+persona
      passos: reduzido (documentação/skill sem comportamento executável)
- [x] 5. Roteamento no `oh-my-sdd-implement` (Phase 3)
      altera: skills/oh-my-sdd-implement/SKILL.md
      consome: nomes dos skills T3/T4 + contrato review.json
      produz: Phase 3 verifica review.json; alwaysRun=true roda council auto, false oferece no lugar do single-model
      verifica: SKILL.md re-lido mostra consulta a review.json e chamada a `npx oh-my-sdd review run`
      passos: reduzido (edição de markdown de skill)
- [x] 6. Menção das novas skills no orquestrador
      altera: skills/oh-my-sdd/SKILL.md
      consome: nomes oh-my-sdd-review / oh-my-sdd-review-config
      produz: orquestrador lista as duas sub-skills na ordem correta
      verifica: SKILL.md re-lido cita as duas skills no fluxo
      passos: reduzido (edição de markdown de orquestrador)
- [x] 7. Docs EN/PT + nav
      altera: docs/review.md, docs/review.pt.md, mkdocs.yml
      consome: nomes/comportamento de T1–T6
      produz: páginas EN/PT do council/config + entrada no nav
      verifica: `mkdocs.yml` tem as novas páginas no nav; páginas EN e PT presentes
      passos: reduzido (documentação)
- [x] 8. Auditoria de diff
      altera: —
      verifica: `git diff --stat` restrito à união dos `altera:`; reporta qualquer arquivo fora do previsto
      passos: reduzido (inspeção diff)
