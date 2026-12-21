# Spec: Code review multi-modelo (council) no fim do SDD

## 1. Intenção e Visão Geral

Hoje o `oh-my-sdd-implement` oferece, na Phase 3, um review de código opcional, single-model, como "oferta, não checkpoint". Esta feature substitui isso por um **council multi-modelo**: ao fim da implementação, N modelos (os `/model` disponíveis via LiteLLM) revisam o diff da feature em paralelo, cada um com uma lente (persona) distinta, os achados passam por três fases (advice → critique → revisão) com verificação de grounding anti-alucinação, e um veredito agregado (APPROVE / CHANGES_REQUESTED) vira gate opcional no fluxo.

Prioridade central: **acervo de revisão independente do modelo de implementação**. O mesmo código é contestado por modelos distintos, reduzindo o viés do modelo que escreveu. Uma nova skill `oh-my-sdd-review-config` permite ao usuário ligar/desligar o "revisar sempre" e escolher quais modelos entram no painel.

## 2. Requisitos Funcionais (EARS/GEARS)

- **[Req-01]** **When** o usuário invoca `oh-my-sdd:review-config`, o sistema **shall** apresentar o estado atual (habilitado/desabilitado, "revisar sempre", lista de modelos revisores com persona) e permitir alternar `enabled`, alternar `alwaysRun`, e editar a lista de revisores (modelo → persona), gravando tudo em `.oh-my-sdd/config/review.json`.
- **[Req-02]** **When** `review.json` não existe ou é inválido, o sistema **shall** tratá-lo como desabilitado e comunicar isso (sem erro fatal) — nunca criar o arquivo implicitamente.
- **[Req-03]** **When** o `oh-my-sdd-implement` conclui as tarefas de uma feature MEDIUM/LARGE, o sistema **shall** verificar `review.json`; se `enabled` e `alwaysRun` forem verdadeiros, rodar o council multi-modelo automaticamente no diff da feature antes de emitir o relatório final.
- **[Req-04]** **When** `enabled` é verdadeiro mas `alwaysRun` é falso, o sistema **shall** oferecer o review multi-modelo no lugar da oferta atual de review single-model (oferta, não checkpoint).
- **[Req-05]** **When** o council roda, o sistema **shall** executar as fases em ordem — advice (cada revisor avalia o diff com sua persona), critique (cada revisor critica os achados dos pares), revisão (cada revisor consolida seus achados finais) — instanciando cada revisor como um subprocesso `claude -p --model <id>` em paralelo, respeitando `maxParallel`.
- **[Req-06]** **When** consolidando os achados, o sistema **shall** submeter cada `path:line` e quote de código citado a verificação de grounding contra o fonte real (working tree + diff); revisor com citação verificada como forjada (impossível de resolver) recebe status `invalid-ungrounded` e não conta para o veredito.
- **[Req-07]** **When** a fase de revisão termina, o sistema **shall** agregar os vereditos dos revisores válidos em um veredito final (APPROVE / CHANGES_REQUESTED) e gravar `summary.json` + `REVIEW.md` em `.oh-my-sdd/runtime/review/<slug>/`.
- **[Req-08]** **When** o veredito final é CHANGES_REQUESTED com achados Critical/Important fundamentados, o sistema **shall** emitir exit code diferente de zero (para gate) e o `oh-my-sdd-implement` corrigir esses achados em um único passe, cada correção verificada por teste antes de re-rodar.
- **[Req-09]** **When** um seat falha (modelo inexistente, timeout, erro de autenticação), o sistema **shall** registrá-lo como `provider-error` com diagnóstico redigido e continuar com os seats restantes — nunca abortar o council por um único seat caído.
- **[Req-10]** **When** o `oh-my-sdd-implement` seleciona o gate, o sistema **shall** manter o gate de evidência (sensors) existente: o council é aditivo, não substitui os sensors.

## 3. Critérios de Aceite

- [ ] `oh-my-sdd-review-config` liga/desliga `enabled` e `alwaysRun` e edita a lista de modelos+persona, gravando `review.json` válido.
- [ ] `npx oh-my-sdd review run <slug>` dispara N subprocessos `claude -p --model <id>` em paralelo, respeitando `maxParallel`, e grava `summary.json` + `REVIEW.md` em `.oh-my-sdd/runtime/review/<slug>/`.
- [ ] Grounding marca como `invalid-ungrounded` um seat que cita `path:line` inexistente e o exclui do veredito.
- [ ] Veredito agregado (APPROVE / CHANGES_REQUESTED) reflete apenas seats válidos; exit code reflete o gate.
- [ ] Seat com modelo inválido vira `provider-error` e o council não aborta.
- [ ] `review.json` ausente/inválido é tratado como desabilitado, sem erro fatal.
- [ ] `oh-my-sdd-implement` roda o council automaticamente quando `alwaysRun=true`, e oferece quando `alwaysRun=false`.
- [ ] Docs EN/PT + `mkdocs.yml` nav descrevem o council e a config.

## 4. Non-Functional Requirements and Contracts

- **Stack:** Node ≥18.18, ESM. Engine em `lib/commands/review.js`, sem nova dependência de runtime — instanciação de modelo via `child_process.spawn("claude", ["-p", <prompt>, "--model", <id>])` reutilizando a config/auth de modelo já ativa (LiteLLM via `/model`).
- **Segurança:** nunca hardcoda token; nunca chama rede diretamente (o subprocesso `claude` usa a config existente do usuário). Escrita restrita a `.oh-my-sdd/runtime/review/<slug>/` e `.oh-my-sdd/config/review.json`.
- **Skills:** `oh-my-sdd-review` e `oh-my-sdd-review-config` em markdown puro, com frontmatter (`name`, `description`, `allowed-tools`) e fases numeradas.
- **Grounded:** verificação de grounding em Node built-in (`fs`/`path`), sem interpretador externo obrigatório.
- **Docs:** MkDocs Material, EN em `docs/` e PT em `*.pt.md`, entrada no `nav` do `mkdocs.yml` sempre criada junto com página nova.
- **Coerência:** o council é aditivo ao gate de sensors existente; nunca remove checkpoint humano que já existia.
