import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import os from 'node:os';
import { withLock } from './lock.js';

export const HOOK_MARKER = 'ui ensure --hook';

export function hookRunnerPath(settingsPath) {
  return join(dirname(settingsPath), 'skills', 'oh-my-sdd-ui-hook', 'lib', 'ui', 'run.mjs');
}

export function hookCommand(settingsPath) {
  return `node "${hookRunnerPath(settingsPath)}" ${HOOK_MARKER} >/dev/null 2>&1 || true`;
}

export function getGlobalSettingsPath() {
  return join(os.homedir(), '.claude', 'settings.json');
}

function readSettings(path) {
  if (!existsSync(path)) return { exists: false, invalid: false, settings: {} };
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { exists: true, invalid: true, settings: null };
    }
    if (parsed.hooks !== undefined && (typeof parsed.hooks !== 'object' || parsed.hooks === null || Array.isArray(parsed.hooks))) {
      return { exists: true, invalid: true, settings: null };
    }
    return { exists: true, invalid: false, settings: parsed };
  } catch {
    return { exists: true, invalid: true, settings: null };
  }
}

function writeSettings(path, settings) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(settings, null, 2)}\n`);
  renameSync(tmp, path);
}

const OUR_HOOK_RE = /^(?:npx -y oh-my-sdd|node "[^"]*oh-my-sdd-ui-hook\/lib\/ui\/run\.mjs")\s+ui\s+ensure\s+--hook(?:\s|$)/;

function isOursHook(h) {
  return typeof h?.command === 'string' && OUR_HOOK_RE.test(h.command);
}

function hasOurs(groups) {
  if (!Array.isArray(groups)) return false;
  return groups.some((g) => Array.isArray(g?.hooks) && g.hooks.some((h) => isOursHook(h)));
}

export function installHook(settingsPath) {
  mkdirSync(dirname(settingsPath), { recursive: true });
  return withLock(`${settingsPath}.lock`, () => installHookUnlocked(settingsPath));
}

function installHookUnlocked(settingsPath) {
  const { invalid, settings } = readSettings(settingsPath);
  if (invalid) return { changed: false, error: 'invalid-settings' };
  settings.hooks = settings.hooks && typeof settings.hooks === 'object' && !Array.isArray(settings.hooks) ? settings.hooks : {};
  if (settings.hooks.SessionStart !== undefined && !Array.isArray(settings.hooks.SessionStart)) {
    return { changed: false, error: 'invalid-settings' };
  }
  const groups = Array.isArray(settings.hooks.SessionStart) ? settings.hooks.SessionStart : [];
  if (hasOurs(groups)) return { changed: false };
  settings.hooks.SessionStart = [...groups, { hooks: [{ type: 'command', command: hookCommand(settingsPath) }] }];
  writeSettings(settingsPath, settings);
  return { changed: true };
}

export function uninstallHook(settingsPath) {
  if (!existsSync(settingsPath)) return { changed: false };
  return withLock(`${settingsPath}.lock`, () => uninstallHookUnlocked(settingsPath));
}

function uninstallHookUnlocked(settingsPath) {
  const { exists, invalid, settings } = readSettings(settingsPath);
  if (!exists) return { changed: false };
  if (invalid) return { changed: false, error: 'invalid-settings' };
  const groups = settings.hooks?.SessionStart;
  if (!Array.isArray(groups)) return { changed: false };
  let changed = false;
  const kept = [];
  for (const g of groups) {
    if (!Array.isArray(g?.hooks)) {
      kept.push(g);
      continue;
    }
    const remaining = g.hooks.filter((h) => !isOursHook(h));
    if (remaining.length === g.hooks.length) {
      kept.push(g);
      continue;
    }
    changed = true;
    if (remaining.length) kept.push({ ...g, hooks: remaining });
  }
  if (!changed) return { changed: false };
  if (kept.length) settings.hooks.SessionStart = kept;
  else delete settings.hooks.SessionStart;
  writeSettings(settingsPath, settings);
  return { changed: true };
}
