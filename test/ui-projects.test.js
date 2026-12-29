import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function makeProject({ slug = 'feat-a', spec, plan, tasks, session, review, constitution } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'oms-proj-'));
  const sdd = join(dir, '.oh-my-sdd');
  mkdirSync(join(sdd, 'specs', slug), { recursive: true });
  if (constitution !== undefined) writeFileSync(join(sdd, 'constitution.md'), constitution);
  if (spec !== undefined) writeFileSync(join(sdd, 'specs', slug, 'spec.md'), spec);
  if (plan !== undefined) writeFileSync(join(sdd, 'specs', slug, 'plan.md'), plan);
  if (tasks !== undefined) writeFileSync(join(sdd, 'specs', slug, 'tasks.md'), tasks);
  if (session) {
    mkdirSync(join(sdd, 'runtime', 'sessions'), { recursive: true });
    writeFileSync(join(sdd, 'runtime', 'sessions', `${slug}.json`), JSON.stringify(session));
  }
  if (review) {
    mkdirSync(join(sdd, 'runtime', 'review', slug), { recursive: true });
    writeFileSync(join(sdd, 'runtime', 'review', slug, 'summary.json'), JSON.stringify(review));
    writeFileSync(join(sdd, 'runtime', 'review', slug, 'REVIEW.md'), '# Review\n');
  }
  return { id: 'abc', name: 'proj', path: dir, addedAt: 'x', lastSeenAt: 'x' };
}

const SPEC = '# Spec: Feature A\n\n## 1. Intenção e Visão Geral\n\nFazer a coisa X pedida pelo usuário.\n\n## 2. Requisitos\n\n- R1\n';
const PLAN = '# Plan\n\n## Decisões arquiteturais\n\n- módulo A\n\n## Esquema de dados\n\n- schema\n';
const TASKS = '# Tasks\n\n- [x] 1. Primeira tarefa\n- [ ] 2. Segunda tarefa\n';

test('readProject lê constitution, specs, pedido, progresso e veredito', async () => {
  const project = makeProject({
    spec: SPEC,
    plan: PLAN,
    tasks: TASKS,
    constitution: '# Constitution\n\nregra',
    review: { verdict: 'APPROVE', seats: [{ model: 'm1', persona: 'code-reviewer', status: 'valid', verdict: 'APPROVE', findings: [] }] },
  });
  const { readProject } = await import('../lib/ui/projects.js');
  const res = readProject(project);
  assert.equal(res.project.available, true);
  assert.equal(res.project.hasConstitution, true);
  assert.equal(res.project.specCount, 1);
  assert.equal(res.constitution.present, true);
  assert.match(res.constitution.markdown, /regra/);
  assert.equal(res.specs.length, 1);
  const s = res.specs[0];
  assert.equal(s.slug, 'feat-a');
  assert.equal(s.phase, 'tasks');
  assert.equal(s.tasksDone, 1);
  assert.equal(s.tasksTotal, 2);
  assert.equal(s.verdict, 'APPROVE');
  assert.match(s.pedido, /Fazer a coisa X/);
});

test('projeto indisponível e constitution ausente não quebram', async () => {
  const project = makeProject({ spec: SPEC });
  const { readProject } = await import('../lib/ui/projects.js');
  const res = readProject(project);
  assert.equal(res.constitution.present, false);
  assert.equal(res.constitution.markdown, null);
  const missing = readProject({ ...project, path: join(project.path, 'nao-existe') });
  assert.equal(missing.project.available, false);
  assert.deepEqual(missing.specs, []);
});

test('fase por prioridade: session ativa > checkboxes > artefatos', async () => {
  const { readProject } = await import('../lib/ui/projects.js');
  const onlySpec = readProject(makeProject({ spec: SPEC }));
  assert.equal(onlySpec.specs[0].phase, 'specify');
  const planNoTasks = readProject(makeProject({ spec: SPEC, plan: PLAN }));
  assert.equal(planNoTasks.specs[0].phase, 'plan');
  const done = readProject(makeProject({ spec: SPEC, plan: PLAN, tasks: '- [x] 1. ok\n' }));
  assert.equal(done.specs[0].phase, 'done');
  const active = readProject(makeProject({ spec: SPEC, plan: PLAN, tasks: '- [x] 1. ok\n', session: { status: 'in-progress' } }));
  assert.equal(active.specs[0].phase, 'implement');
});

test('readSpec devolve pedido, montado, arquivos e review', async () => {
  const project = makeProject({
    spec: SPEC,
    plan: PLAN,
    tasks: TASKS,
    review: { verdict: 'CHANGES_REQUESTED', seats: [{ model: 'm1', persona: 'code-reviewer', status: 'valid', verdict: 'CHANGES_REQUESTED', findings: ['- [Critical] a.js:1 x'] }] },
  });
  const { readSpec } = await import('../lib/ui/projects.js');
  const res = readSpec(project.path, 'feat-a');
  assert.equal(res.slug, 'feat-a');
  assert.match(res.pedido, /^Fazer a coisa X/);
  assert.deepEqual(res.montado.completedTasks, ['Primeira tarefa']);
  assert.equal(res.montado.tasksDone, 1);
  assert.equal(res.montado.tasksTotal, 2);
  assert.ok(res.montado.planHeadings.includes('Decisões arquiteturais'));
  assert.equal(res.montado.reviewVerdict, 'CHANGES_REQUESTED');
  assert.equal(res.review.verdict, 'CHANGES_REQUESTED');
  assert.equal(res.files.spec, SPEC);
  assert.equal(res.files.plan, PLAN);
  assert.equal(res.files.tasks, TASKS);
  assert.match(res.files.reviewMd, /# Review/);
});

test('readSpec inclui metrics com sessão arquivada e duração/findings do review', async () => {
  const project = makeProject({
    spec: SPEC,
    plan: PLAN,
    tasks: '- [x] 1. ok\n- [x] 2. ok\n',
    review: {
      verdict: 'CHANGES_REQUESTED',
      startedAt: '2026-01-01T02:00:00Z',
      finishedAt: '2026-01-01T02:10:00Z',
      seats: [
        { model: 'm1', persona: 'code-reviewer', status: 'invalid-ungrounded', verdict: 'CHANGES_REQUESTED', findings: ['- [Important] a', '- [minor] b'], ungrounded: [{ path: 'x.js', line: 1 }] },
        { model: 'm2', persona: 'test-engineer', status: 'valid', verdict: 'APPROVE', findings: [] },
      ],
    },
  });
  const slugDir = join(project.path, '.oh-my-sdd', 'runtime', 'sessions');
  mkdirSync(join(slugDir, 'archived'), { recursive: true });
  writeFileSync(
    join(slugDir, 'archived', 'feat-a.json'),
    JSON.stringify({ slug: 'feat-a', status: 'done', startedAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:30:00Z', completedAt: '2026-01-01T01:00:00Z' })
  );
  const { readSpec } = await import('../lib/ui/projects.js');
  const res = readSpec(project.path, 'feat-a');
  assert.equal(res.phase, 'done');
  assert.equal(res.review.seats[0].ungrounded, 1);
  assert.equal(res.review.seats[1].ungrounded, 0);
  assert.equal(res.metrics.session.present, true);
  assert.equal(res.metrics.session.durationMs, 3600000);
  assert.equal(res.metrics.review.present, true);
  assert.equal(res.metrics.review.rounds, 1);
  assert.equal(res.metrics.review.durationMs, 600000);
  assert.equal(res.metrics.review.findingsTotal, 2);
  assert.equal(res.metrics.review.invalidSeats, 1);
  assert.equal(res.metrics.review.ungroundedTotal, 1);
  assert.deepEqual(res.metrics.tasks, { done: 2, total: 2, percent: 100 });
  assert.deepEqual(res.metrics.artifacts, { spec: true, plan: true, tasks: true, reviewMd: true });
});

test('readSpec sem sessão/review devolve metrics com presence falsos', async () => {
  const project = makeProject({ spec: SPEC });
  const { readSpec } = await import('../lib/ui/projects.js');
  const res = readSpec(project.path, 'feat-a');
  assert.equal(res.metrics.session.present, false);
  assert.equal(res.metrics.review.present, false);
  assert.deepEqual(res.metrics.review.seats, []);
  assert.deepEqual(res.metrics.tasks, { done: 0, total: 0, percent: 0 });
  assert.deepEqual(res.metrics.timeline, []);
});

test('readSpec rejeita slug inválido, traversal e inexistente', async () => {
  const project = makeProject({ spec: SPEC });
  const { readSpec } = await import('../lib/ui/projects.js');
  assert.equal(readSpec(project.path, '../etc'), null);
  assert.equal(readSpec(project.path, '..'), null);
  assert.equal(readSpec(project.path, 'a/b'), null);
  assert.equal(readSpec(project.path, ''), null);
  assert.equal(readSpec(project.path, 'nao-existe'), null);
});

test('readSpec sem artefatos opcionais devolve nulos e montado vazio', async () => {
  const project = makeProject({ spec: SPEC });
  const { readSpec } = await import('../lib/ui/projects.js');
  const res = readSpec(project.path, 'feat-a');
  assert.equal(res.files.plan, null);
  assert.equal(res.files.tasks, null);
  assert.equal(res.review, null);
  assert.equal(res.montado.reviewVerdict, null);
  assert.deepEqual(res.montado.completedTasks, []);
});

test('montado inclui findings do review e pedido aceita heading EN', async () => {
  const project = makeProject({
    spec: '# Spec\n\n## 1. Intention and Overview\n\nEnglish intent.\n',
    review: { verdict: 'CHANGES_REQUESTED', seats: [{ model: 'm1', persona: 'code-reviewer', status: 'valid', verdict: 'CHANGES_REQUESTED', findings: ['- [Important] a.js:1 — bug'] }] },
  });
  const { readSpec } = await import('../lib/ui/projects.js');
  const res = readSpec(project.path, 'feat-a');
  assert.equal(res.pedido, 'English intent.');
  assert.deepEqual(res.montado.reviewFindings, ['- [Important] a.js:1 — bug']);
});

test('slug com symlink para fora do projeto é rejeitado', async () => {
  const { symlinkSync } = await import('node:fs');
  const project = makeProject({ spec: SPEC });
  const outside = mkdtempSync(join(tmpdir(), 'oms-out-'));
  writeFileSync(join(outside, 'spec.md'), '# Spec\n\n## 1. Intenção e Visão Geral\n\nExterno.\n');
  symlinkSync(outside, join(project.path, '.oh-my-sdd', 'specs', 'link-slug'));
  const { readSpec } = await import('../lib/ui/projects.js');
  assert.equal(readSpec(project.path, 'link-slug'), null);
});

test('spec.md com symlink para fora é ignorado', async () => {
  const { symlinkSync, unlinkSync } = await import('node:fs');
  const project = makeProject({ plan: PLAN });
  const slugDir = join(project.path, '.oh-my-sdd', 'specs', 'feat-a');
  const outside = makeProject({ spec: SPEC });
  const extSpec = join(outside.path, '.oh-my-sdd', 'specs', 'feat-a', 'spec.md');
  symlinkSync(extSpec, join(slugDir, 'spec.md'));
  try {
    const { readSpec } = await import('../lib/ui/projects.js');
    const res = readSpec(project.path, 'feat-a');
    assert.equal(res.files.spec, null);
    assert.equal(res.pedido, null);
  } finally {
    unlinkSync(join(slugDir, 'spec.md'));
  }
});
