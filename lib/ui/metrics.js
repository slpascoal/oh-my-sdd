import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

function readIfExists(p) {
  try {
    const st = lstatSync(p);
    if (!st.isFile()) return null;
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

function readJson(p) {
  const text = readIfExists(p);
  if (text === null) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function readSession(projectPath, slug) {
  const base = join(projectPath, '.oh-my-sdd', 'runtime', 'sessions');
  return readJson(join(base, `${slug}.json`)) ?? readJson(join(base, 'archived', `${slug}.json`));
}

export function countReviewRounds(projectPath, slug) {
  const dir = join(projectPath, '.oh-my-sdd', 'runtime', 'review', slug);
  let rounds = 0;
  try {
    if (lstatSync(join(dir, 'summary.json')).isFile()) rounds += 1;
  } catch {
    rounds += 0;
  }
  let entries = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    entries = [];
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    let hasSummary = false;
    try {
      hasSummary = lstatSync(join(dir, entry.name, 'summary.json')).isFile();
    } catch {
      hasSummary = false;
    }
    if (hasSummary) rounds += 1;
  }
  return rounds;
}

export function readRulingsCount(projectPath, slug) {
  const text = readIfExists(join(projectPath, '.oh-my-sdd', 'runtime', 'sessions', `${slug}.rulings.md`));
  if (text === null) return 0;
  return text.split('\n').filter((line) => /^Ruling:/.test(line)).length;
}

export function parseSeverity(findings) {
  const counts = { critical: 0, important: 0, minor: 0, unclassified: 0 };
  if (!Array.isArray(findings)) return counts;
  for (const finding of findings) {
    if (typeof finding !== 'string' || !finding.trim()) continue;
    const match = finding.match(/^\s*[-*]\s*\[(critical|important|minor)\]/i);
    if (match) counts[match[1].toLowerCase()] += 1;
    else counts.unclassified += 1;
  }
  return counts;
}

export function durationMs(start, end) {
  if (typeof start !== 'string' || typeof end !== 'string') return null;
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return null;
  return endMs - startMs;
}

export function readMetrics(projectPath, slug, options = {}) {
  const { hasSpec, hasPlan, hasTasks, hasReviewMd, tasks, review } = options;
  const session = 'session' in options ? options.session : readSession(projectPath, slug);
  const sessionStartedAt = typeof session?.startedAt === 'string' ? session.startedAt : null;
  const sessionUpdatedAt = typeof session?.updatedAt === 'string' ? session.updatedAt : null;
  const sessionCompletedAt = typeof session?.completedAt === 'string' ? session.completedAt : null;
  const sessionEnd = sessionCompletedAt ?? sessionUpdatedAt;
  const sessionDuration = durationMs(sessionStartedAt, sessionEnd);

  const rounds = countReviewRounds(projectPath, slug);
  const seats = Array.isArray(review?.seats)
    ? review.seats.map((s) => ({
        model: s?.model ?? '',
        persona: s?.persona ?? '',
        status: s?.status ?? 'unknown',
        verdict: s?.verdict ?? 'UNKNOWN',
        findings: Array.isArray(s?.findings) ? s.findings.length : 0,
        grounded: !(Number(s?.ungrounded) > 0),
      }))
    : [];
  const allFindings = Array.isArray(review?.seats)
    ? review.seats.flatMap((s) => (Array.isArray(s?.findings) ? s.findings : []))
    : [];
  const reviewDuration = durationMs(review?.startedAt, review?.finishedAt);

  const tasksDone = Number(tasks?.done) || 0;
  const tasksTotal = Number(tasks?.total) || 0;

  const timeline = [];
  if (sessionDuration !== null) {
    timeline.push({ label: 'Implementação', start: sessionStartedAt, end: sessionEnd });
  }
  if (review && reviewDuration !== null) {
    timeline.push({ label: 'Review', start: review.startedAt, end: review.finishedAt });
  }

  return {
    session: {
      present: session !== null,
      status: typeof session?.status === 'string' ? session.status : null,
      phase: typeof session?.phase === 'string' ? session.phase : null,
      startedAt: sessionStartedAt,
      updatedAt: sessionUpdatedAt,
      completedAt: sessionCompletedAt,
      durationMs: sessionDuration,
    },
    review: {
      present: Boolean(review),
      rounds,
      verdict: review?.verdict ?? null,
      durationMs: reviewDuration,
      findingsTotal: allFindings.length,
      severity: parseSeverity(allFindings),
      invalidSeats: seats.filter((s) => s.status !== 'valid').length,
      ungroundedTotal: Array.isArray(review?.seats)
        ? review.seats.reduce((sum, s) => sum + (Number(s?.ungrounded) || 0), 0)
        : 0,
      seats,
    },
    tasks: {
      done: tasksDone,
      total: tasksTotal,
      percent: tasksTotal ? Math.round((tasksDone / tasksTotal) * 100) : 0,
    },
    rulings: { count: readRulingsCount(projectPath, slug) },
    artifacts: {
      spec: Boolean(hasSpec),
      plan: Boolean(hasPlan),
      tasks: Boolean(hasTasks),
      reviewMd: Boolean(hasReviewMd),
    },
    timeline,
  };
}
