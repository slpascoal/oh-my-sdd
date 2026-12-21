import { copyFileSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { withLock as withFileLock } from './lock.js';

function withConfigLock(projectPath, fn) {
  return withFileLock(`${configPath(projectPath)}.lock`, fn);
}

function isDirectory(p) {
  try {
    return lstatSync(p).isDirectory();
  } catch {
    return false;
  }
}

export const PERSONAS = [
  'code-reviewer',
  'security-auditor',
  'performance-engineer',
  'backend-architect',
  'test-engineer',
  'debugger',
];

const DEFAULT_PERSONA = 'code-reviewer';
const DEFAULT_OPTIONS = { maxParallel: 4, quorum: 'veto', grounding: true };

export function configPath(projectPath) {
  return join(projectPath, '.oh-my-sdd', 'config', 'review.json');
}

function defaultConfig() {
  return { enabled: false, alwaysRun: false, reviewers: [], options: { ...DEFAULT_OPTIONS } };
}

function normalizeOptions(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  return {
    maxParallel: o.maxParallel ?? DEFAULT_OPTIONS.maxParallel,
    quorum: o.quorum ?? DEFAULT_OPTIONS.quorum,
    grounding: o.grounding ?? DEFAULT_OPTIONS.grounding,
  };
}

function normalizeConfig(raw) {
  const reviewers = Array.isArray(raw.reviewers)
    ? raw.reviewers
        .filter((r) => r && typeof r.model === 'string' && r.model.trim())
        .map((r) => ({
          model: r.model.trim(),
          persona: PERSONAS.includes(r.persona) ? r.persona : DEFAULT_PERSONA,
        }))
    : [];
  return {
    enabled: raw.enabled === true,
    alwaysRun: raw.alwaysRun === true,
    reviewers,
    options: normalizeOptions(raw.options),
  };
}

function readConfigText(p) {
  try {
    const st = lstatSync(p);
    if (!st.isFile()) return null;
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

export function readReviewConfig(projectPath) {
  const p = configPath(projectPath);
  const text = readConfigText(p);
  if (text === null) {
    return { config: defaultConfig(), source: 'default', invalid: false };
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return { config: defaultConfig(), source: 'default', invalid: true };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { config: defaultConfig(), source: 'default', invalid: true };
  }
  const check = validateReviewConfig(raw);
  if (!check.ok) {
    return { config: defaultConfig(), source: 'default', invalid: true };
  }
  return { config: normalizeConfig(raw), source: 'file', invalid: false };
}

export function validateReviewConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
    return { ok: false, errors: ['config deve ser um objeto'], config: defaultConfig() };
  }
  if (typeof cfg.enabled !== 'boolean') errors.push('enabled deve ser booleano');
  if (typeof cfg.alwaysRun !== 'boolean') errors.push('alwaysRun deve ser booleano');

  const reviewers = [];
  if (!Array.isArray(cfg.reviewers)) {
    errors.push('reviewers deve ser uma lista');
  } else {
    cfg.reviewers.forEach((r, i) => {
      if (!r || typeof r !== 'object') {
        errors.push(`reviewers[${i}] inválido`);
        return;
      }
      const model = typeof r.model === 'string' ? r.model.trim() : '';
      if (!model) {
        if (cfg.enabled === true) errors.push(`reviewers[${i}].model deve ser texto não vazio`);
        return;
      }
      if (!PERSONAS.includes(r.persona)) {
        errors.push(`reviewers[${i}].persona inválida: ${String(r.persona)}`);
      }
      reviewers.push({ model, persona: r.persona });
    });
    if (cfg.enabled === true && reviewers.length === 0) {
      errors.push('enabled=true exige ao menos um revisor');
    }
    const seen = new Set();
    for (const r of reviewers) {
      const key = `${r.model}\u0000${r.persona}`;
      if (seen.has(key)) errors.push(`revisor duplicado: ${r.model} / ${r.persona}`);
      seen.add(key);
    }
  }

  if (cfg.options !== undefined && (!cfg.options || typeof cfg.options !== 'object' || Array.isArray(cfg.options))) {
    errors.push('options deve ser um objeto');
  }
  const options = normalizeOptions(cfg.options);
  if (!Number.isInteger(options.maxParallel) || options.maxParallel < 1 || options.maxParallel > 8) {
    errors.push('options.maxParallel deve ser inteiro entre 1 e 8');
  }
  if (options.quorum !== 'veto') {
    errors.push('options.quorum deve ser "veto"');
  }
  if (typeof options.grounding !== 'boolean') {
    errors.push('options.grounding deve ser booleano');
  }

  if (errors.length) return { ok: false, errors, config: defaultConfig() };
  return {
    ok: true,
    errors: [],
    config: {
      enabled: cfg.enabled,
      alwaysRun: cfg.alwaysRun,
      reviewers,
      options: {
        maxParallel: options.maxParallel,
        quorum: options.quorum,
        grounding: options.grounding,
      },
    },
  };
}

function readExistingRaw(projectPath) {
  const p = configPath(projectPath);
  const text = readConfigText(p);
  if (text === null) return {};
  try {
    const raw = JSON.parse(text);
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function backupIfUnparseable(projectPath) {
  const p = configPath(projectPath);
  const text = readConfigText(p);
  if (text === null) return;
  let valid = false;
  try {
    valid = validateReviewConfig(JSON.parse(text)).ok;
  } catch {
    valid = false;
  }
  if (!valid) {
    try { copyFileSync(p, `${p}.bak`); } catch { /* best effort */ }
  }
}

export function writeReviewConfig(projectPath, cfg) {
  const check = validateReviewConfig(cfg);
  if (!check.ok) return { ok: false, errors: check.errors };
  if (!isDirectory(join(projectPath, '.oh-my-sdd'))) {
    return { ok: false, writeError: true, errors: ['projeto não contém .oh-my-sdd/'] };
  }

  const p = configPath(projectPath);
  const tmp = `${p}.${process.pid}.tmp`;
  try {
    mkdirSync(dirname(p), { recursive: true });
    const merged = withConfigLock(projectPath, () => {
      backupIfUnparseable(projectPath);
      const existing = readExistingRaw(projectPath);
      const existingOptions = existing.options && typeof existing.options === 'object' ? existing.options : {};
      const result = {
        ...existing,
        ...check.config,
        options: { ...existingOptions, ...check.config.options },
      };
      writeFileSync(tmp, `${JSON.stringify(result, null, 2)}\n`);
      renameSync(tmp, p);
      return result;
    });
    return { ok: true, config: check.config, merged };
  } catch (err) {
    try { rmSync(tmp, { force: true }); } catch { /* no temp to clean */ }
    return { ok: false, writeError: true, errors: [`falha ao gravar review.json: ${err?.code || err?.message || 'erro'}`] };
  }
}
