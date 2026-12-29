import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const {
  readSession,
  countReviewRounds,
  readRulingsCount,
  parseSeverity,
  durationMs,
  readMetrics,
} = await import('../lib/ui/metrics.js');

function makeProject(slug = 'feat-a') {
  const root = mkdtempSync(join(tmpdir(), 'oms-metrics-'));
  const sdd = join(root, '.oh-my-sdd');
  mkdirSync(join(sdd, 'specs', slug), { recursive: true });
  mkdirSync(join(sdd, 'runtime', 'sessions', 'archived'), { recursive: true });
  mkdirSync(join(sdd, 'runtime', 'review', slug), { recursive: true });
  return { root, sdd, slug };
}

function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value));
}

test('readSession prefere sessions/ e cai para sessions/archived/', () => {
  const { sdd, slug } = makeProject();
  assert.equal(readSession(sdd.slice(0, -'.oh-my-sdd'.length - 1), slug), null);

  const archived = { slug, status: 'done', startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T01:00:00Z' };
  writeJson(join(sdd, 'runtime', 'sessions', 'archived', `${slug}.json`), archived);
  assert.equal(readSession(sdd.replace(/\.oh-my-sdd$/, ''), slug).status, 'done');

  const active = { slug, status: 'in-progress', startedAt: '2026-01-02T00:00:00Z', updatedAt: '2026-01-02T00:30:00Z' };
  writeJson(join(sdd, 'runtime', 'sessions', `${slug}.json`), active);
  assert.equal(readSession(sdd.replace(/\.oh-my-sdd$/, ''), slug).status, 'in-progress');
});

test('readSession tolera JSON inválido e ausente', () => {
  const { root, sdd, slug } = makeProject();
  writeFileSync(join(sdd, 'runtime', 'sessions', `${slug}.json`), '{not json');
  assert.equal(readSession(root, slug), null);
  assert.equal(readSession(root, 'nao-existe'), null);
});

test('countReviewRounds conta raiz + subdiretórios com summary.json', () => {
  const { root, sdd, slug } = makeProject();
  assert.equal(countReviewRounds(root, slug), 0);
  writeJson(join(sdd, 'runtime', 'review', slug, 'summary.json'), { verdict: 'APPROVE' });
  assert.equal(countReviewRounds(root, slug), 1);
  mkdirSync(join(sdd, 'runtime', 'review', slug, 'round-2'), { recursive: true });
  writeJson(join(sdd, 'runtime', 'review', slug, 'round-2', 'summary.json'), { verdict: 'APPROVE' });
  mkdirSync(join(sdd, 'runtime', 'review', slug, 'empty-dir'), { recursive: true });
  assert.equal(countReviewRounds(root, slug), 2);
});

test('readRulingsCount conta só linhas que começam com Ruling:', () => {
  const { root, sdd, slug } = makeProject();
  assert.equal(readRulingsCount(root, slug), 0);
  writeFileSync(
    join(sdd, 'runtime', 'sessions', `${slug}.rulings.md`),
    'Ruling: A — motivo — custo\nnota qualquer\n  Ruling: B — motivo — custo\n'
  );
  assert.equal(readRulingsCount(root, slug), 1);
  writeFileSync(join(sdd, 'runtime', 'sessions', `${slug}.rulings.md`), 'Ruling: A\nRuling: B\n');
  assert.equal(readRulingsCount(root, slug), 2);
});

test('parseSeverity classifica prefixos e findings sem prefixo como unclassified', () => {
  assert.deepEqual(
    parseSeverity([
      '- [Important] boom',
      '- [critical] forte',
      '- [minor] pequeno',
      '- [Minor] outro',
      'sem prefixo',
      '- [unknown] algo',
    ]),
    { critical: 1, important: 1, minor: 2, unclassified: 2 }
  );
  assert.deepEqual(parseSeverity([]), { critical: 0, important: 0, minor: 0, unclassified: 0 });
});

test('durationMs retorna null para datas ausentes, inválidas ou invertidas', () => {
  assert.equal(durationMs('2026-01-01T00:00:00Z', '2026-01-01T01:00:00Z'), 3600000);
  assert.equal(durationMs(null, '2026-01-01T01:00:00Z'), null);
  assert.equal(durationMs('invalida', '2026-01-01T01:00:00Z'), null);
  assert.equal(durationMs('2026-01-01T02:00:00Z', '2026-01-01T01:00:00Z'), null);
});

test('readMetrics com fixture completa', () => {
  const { root, sdd, slug } = makeProject();
  const session = {
    slug,
    phase: 'implement',
    status: 'done',
    startedAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T01:00:00Z',
    completedAt: '2026-01-01T01:30:00Z',
  };
  writeJson(join(sdd, 'runtime', 'sessions', `${slug}.json`), session);
  writeFileSync(join(sdd, 'runtime', 'sessions', `${slug}.rulings.md`), 'Ruling: x\nRuling: y\n');
  writeJson(join(sdd, 'runtime', 'review', slug, 'summary.json'), {
    verdict: 'CHANGES_REQUESTED',
    startedAt: '2026-01-01T02:00:00Z',
  });
  mkdirSync(join(sdd, 'runtime', 'review', slug, 'extra'), { recursive: true });
  writeJson(join(sdd, 'runtime', 'review', slug, 'extra', 'summary.json'), { verdict: 'APPROVE' });

  const review = {
    verdict: 'CHANGES_REQUESTED',
    startedAt: '2026-01-01T02:00:00Z',
    finishedAt: '2026-01-01T02:10:00Z',
    seats: [
      {
        model: 'model-a',
        persona: 'code-reviewer',
        status: 'invalid-ungrounded',
        verdict: 'CHANGES_REQUESTED',
        findings: ['- [Important] a', '- [minor] b'],
        ungrounded: 2,
      },
      {
        model: 'model-b',
        persona: 'test-engineer',
        status: 'valid',
        verdict: 'APPROVE',
        findings: ['- [minor] c'],
        ungrounded: 0,
      },
    ],
  };

  const m = readMetrics(root, slug, {
    hasSpec: true,
    hasPlan: true,
    hasTasks: true,
    hasReviewMd: true,
    tasks: { done: 3, total: 4 },
    review,
  });

  assert.equal(m.session.present, true);
  assert.equal(m.session.status, 'done');
  assert.equal(m.session.durationMs, 5400000);
  assert.equal(m.review.present, true);
  assert.equal(m.review.rounds, 2);
  assert.equal(m.review.durationMs, 600000);
  assert.equal(m.review.findingsTotal, 3);
  assert.deepEqual(m.review.severity, { critical: 0, important: 1, minor: 2, unclassified: 0 });
  assert.equal(m.review.invalidSeats, 1);
  assert.equal(m.review.ungroundedTotal, 2);
  assert.deepEqual(m.review.seats, [
    { model: 'model-a', persona: 'code-reviewer', status: 'invalid-ungrounded', verdict: 'CHANGES_REQUESTED', findings: 2, grounded: false },
    { model: 'model-b', persona: 'test-engineer', status: 'valid', verdict: 'APPROVE', findings: 1, grounded: true },
  ]);
  assert.deepEqual(m.tasks, { done: 3, total: 4, percent: 75 });
  assert.deepEqual(m.rulings, { count: 2 });
  assert.deepEqual(m.artifacts, { spec: true, plan: true, tasks: true, reviewMd: true });
  assert.deepEqual(m.timeline, [
    { label: 'Implementação', start: '2026-01-01T00:00:00Z', end: '2026-01-01T01:30:00Z' },
    { label: 'Review', start: '2026-01-01T02:00:00Z', end: '2026-01-01T02:10:00Z' },
  ]);
});

test('readMetrics com apenas spec (sem sessão/review/tasks)', () => {
  const { root, slug } = makeProject();
  const m = readMetrics(root, slug, {
    hasSpec: true,
    hasPlan: false,
    hasTasks: false,
    hasReviewMd: false,
    tasks: { done: 0, total: 0 },
    review: null,
  });
  assert.equal(m.session.present, false);
  assert.equal(m.session.durationMs, null);
  assert.equal(m.session.status, null);
  assert.equal(m.review.present, false);
  assert.equal(m.review.rounds, 0);
  assert.equal(m.review.verdict, null);
  assert.equal(m.review.durationMs, null);
  assert.equal(m.review.findingsTotal, 0);
  assert.deepEqual(m.review.severity, { critical: 0, important: 0, minor: 0, unclassified: 0 });
  assert.equal(m.review.invalidSeats, 0);
  assert.equal(m.review.ungroundedTotal, 0);
  assert.deepEqual(m.review.seats, []);
  assert.deepEqual(m.tasks, { done: 0, total: 0, percent: 0 });
  assert.deepEqual(m.rulings, { count: 0 });
  assert.deepEqual(m.artifacts, { spec: true, plan: false, tasks: false, reviewMd: false });
  assert.deepEqual(m.timeline, []);
});

test('readMetrics reutiliza session recebida em vez de reler o disco', () => {
  const { root, sdd, slug } = makeProject();
  writeJson(join(sdd, 'runtime', 'sessions', `${slug}.json`), {
    slug,
    status: 'done',
    startedAt: '2026-01-01T00:00:00Z',
    completedAt: '2026-01-01T00:10:00Z',
  });
  const m = readMetrics(root, slug, {
    hasSpec: true,
    hasPlan: false,
    hasTasks: false,
    hasReviewMd: false,
    tasks: { done: 0, total: 0 },
    review: null,
    session: {
      slug,
      status: 'done',
      startedAt: '2026-01-01T00:00:00Z',
      completedAt: '2026-01-01T02:00:00Z',
    },
  });
  assert.equal(m.session.durationMs, 7200000);
});

test('readMetrics usa updatedAt quando completedAt ausente e ignora datas inválidas na timeline', () => {
  const { root, sdd, slug } = makeProject();
  writeJson(join(sdd, 'runtime', 'sessions', `${slug}.json`), {
    slug,
    status: 'in-progress',
    startedAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:20:00Z',
  });
  const m = readMetrics(root, slug, {
    hasSpec: true,
    hasPlan: false,
    hasTasks: false,
    hasReviewMd: false,
    tasks: { done: 0, total: 0 },
    review: {
      verdict: 'APPROVE',
      startedAt: 'invalida',
      finishedAt: '2026-01-01T03:00:00Z',
      seats: [{ model: 'm', persona: 'code-reviewer', status: 'valid', verdict: 'APPROVE', findings: [] }],
    },
  });
  assert.equal(m.session.durationMs, 1200000);
  assert.equal(m.review.durationMs, null);
  assert.equal(m.review.seats[0].grounded, true);
  assert.deepEqual(m.timeline, [
    { label: 'Implementação', start: '2026-01-01T00:00:00Z', end: '2026-01-01T00:20:00Z' },
  ]);
});
