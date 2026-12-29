import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readMetrics, readSession } from './metrics.js';

const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const INTENT_HEADING = '(?:Intenção e Visão Geral|Intention and Overview)';

function readIfExists(p) {
  try {
    const st = lstatSync(p);
    if (!st.isFile()) return null;
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

function isDir(p) {
  try {
    return lstatSync(p).isDirectory();
  } catch {
    return false;
  }
}

function extractSection(markdown, headingPattern) {
  if (!markdown) return null;
  const lines = markdown.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^##\\s+.*${headingPattern}`, 'i').test(l));
  if (start === -1) return null;
  const out = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) break;
    out.push(lines[i]);
  }
  const text = out.join('\n').trim();
  return text || null;
}

function parseTasks(text) {
  if (text === null) return { done: 0, total: 0, completed: [], pending: 0 };
  const completed = (text.match(/^\s*- \[x\].+$/gim) || []).map((l) => l.replace(/^\s*- \[x\]\s+(?:[\d.]+\s+)?/i, '').trim());
  const pending = (text.match(/^\s*- \[ \].+$/gm) || []).length;
  return { done: completed.length, total: completed.length + pending, completed, pending };
}

function planHeadings(text) {
  if (!text) return [];
  return (text.match(/^#{2,3}\s+(.+)$/gm) || []).map((l) => l.replace(/^#{2,3}\s+/, '').trim());
}

function readReview(projectPath, slug) {
  const dir = join(projectPath, '.oh-my-sdd', 'runtime', 'review', slug);
  const summaryText = readIfExists(join(dir, 'summary.json'));
  if (summaryText === null) return { review: null, reviewMd: null };
  let review = null;
  try {
    const raw = JSON.parse(summaryText);
    review = {
      verdict: raw.verdict ?? null,
      startedAt: raw.startedAt ?? null,
      finishedAt: raw.finishedAt ?? null,
      seats: Array.isArray(raw.seats)
        ? raw.seats.map((s) => ({
            model: s.model,
            persona: s.persona,
            status: s.status,
            verdict: s.verdict,
            findings: Array.isArray(s.findings) ? s.findings : [],
            ungrounded: Array.isArray(s.ungrounded) ? s.ungrounded.length : 0,
          }))
        : [],
    };
  } catch {
    review = null;
  }
  return { review, reviewMd: readIfExists(join(dir, 'REVIEW.md')) };
}

function derivePhase({ hasSpec, hasPlan, hasTasks, pendingTasks, session }) {
  let phase = hasSpec ? (hasPlan ? (hasTasks ? 'tasks' : 'plan') : 'specify') : 'specify';
  if (hasTasks) phase = pendingTasks ? 'tasks' : 'done';
  if (session && session.status !== 'done') phase = 'implement';
  return phase;
}

function summarizeSpec(projectPath, slug) {
  const dir = join(projectPath, '.oh-my-sdd', 'specs', slug);
  const specText = readIfExists(join(dir, 'spec.md'));
  const hasSpec = specText !== null;
  const hasPlan = readIfExists(join(dir, 'plan.md')) !== null;
  const tasksText = readIfExists(join(dir, 'tasks.md'));
  const hasTasks = tasksText !== null;
  const tasks = parseTasks(tasksText);
  const session = readSession(projectPath, slug);
  const { review } = readReview(projectPath, slug);
  const phase = derivePhase({ hasSpec, hasPlan, hasTasks, pendingTasks: tasks.pending, session });
  return {
    slug,
    phase,
    tasksDone: tasks.done,
    tasksTotal: tasks.total,
    verdict: review ? review.verdict : null,
    pedido: extractSection(specText, INTENT_HEADING),
  };
}

function listSlugs(specsDir) {
  try {
    if (!isDir(specsDir)) return [];
    return readdirSync(specsDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && SLUG_RE.test(e.name) && !e.name.includes('..'))
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

export function readProjectSummary(project) {
  const sddDir = join(project.path, '.oh-my-sdd');
  const available = isDir(sddDir);
  if (!available) {
    return {
      id: project.id,
      name: project.name,
      path: project.path,
      available: false,
      hasConstitution: false,
      specCount: 0,
      lastSeenAt: project.lastSeenAt,
    };
  }
  let hasConstitution = false;
  try {
    const st = lstatSync(join(sddDir, 'constitution.md'));
    hasConstitution = st.isFile();
  } catch {
    hasConstitution = false;
  }
  return {
    id: project.id,
    name: project.name,
    path: project.path,
    available: true,
    hasConstitution,
    specCount: listSlugs(join(sddDir, 'specs')).length,
    lastSeenAt: project.lastSeenAt,
  };
}

export function readProject(project) {
  const sddDir = join(project.path, '.oh-my-sdd');
  const available = isDir(sddDir);
  if (!available) {
    return {
      project: readProjectSummary(project),
      constitution: { present: false, markdown: null },
      specs: [],
    };
  }
  const constitutionMd = readIfExists(join(sddDir, 'constitution.md'));
  const slugs = listSlugs(join(sddDir, 'specs'));
  return {
    project: readProjectSummary(project),
    constitution: { present: constitutionMd !== null, markdown: constitutionMd },
    specs: slugs.map((slug) => summarizeSpec(project.path, slug)),
  };
}

export function readSpec(projectPath, slug) {
  if (typeof slug !== 'string' || !SLUG_RE.test(slug) || slug.includes('..')) return null;
  const sddDir = join(projectPath, '.oh-my-sdd');
  const specsDir = join(sddDir, 'specs');
  const dir = join(specsDir, slug);
  if (!isDir(dir)) return null;

  const spec = readIfExists(join(dir, 'spec.md'));
  const plan = readIfExists(join(dir, 'plan.md'));
  const tasksText = readIfExists(join(dir, 'tasks.md'));
  const tasks = parseTasks(tasksText);
  const session = readSession(projectPath, slug);
  const { review, reviewMd } = readReview(projectPath, slug);
  const phase = derivePhase({
    hasSpec: spec !== null,
    hasPlan: plan !== null,
    hasTasks: tasksText !== null,
    pendingTasks: tasks.pending,
    session,
  });

  const metrics = readMetrics(projectPath, slug, {
    hasSpec: spec !== null,
    hasPlan: plan !== null,
    hasTasks: tasksText !== null,
    hasReviewMd: reviewMd !== null,
    tasks: { done: tasks.done, total: tasks.total },
    review,
    session,
  });

  return {
    slug,
    phase,
    metrics,
    tasks: { done: tasks.done, total: tasks.total, completed: tasks.completed },
    review,
    pedido: extractSection(spec, INTENT_HEADING),
    montado: {
      tasksDone: tasks.done,
      tasksTotal: tasks.total,
      completedTasks: tasks.completed,
      planHeadings: planHeadings(plan),
      reviewVerdict: review ? review.verdict : null,
      reviewFindings: review ? review.seats.flatMap((s) => s.findings) : [],
    },
    files: {
      spec,
      plan,
      tasks: tasksText,
      reviewMd,
    },
  };
}
