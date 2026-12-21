import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import os from 'node:os';
import { withLock as withFileLock } from './lock.js';

export function getRegistryPath() {
  return join(os.homedir(), '.oh-my-sdd', 'projects.json');
}

export function projectId(path) {
  return Buffer.from(resolve(path), 'utf8').toString('base64url');
}

function emptyRegistry() {
  return { version: 1, projects: [] };
}

function withLock(fn) {
  const p = getRegistryPath();
  mkdirSync(dirname(p), { recursive: true });
  return withFileLock(`${p}.lock`, fn);
}

function rawIsValidJson(p) {
  try {
    const parsed = JSON.parse(readFileSync(p, 'utf8'));
    return Boolean(parsed && typeof parsed === 'object' && Array.isArray(parsed.projects));
  } catch {
    return false;
  }
}

function readRegistry() {
  const p = getRegistryPath();
  if (!existsSync(p)) return emptyRegistry();
  try {
    const raw = JSON.parse(readFileSync(p, 'utf8'));
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.projects)) return emptyRegistry();
    return { version: raw.version ?? 1, projects: raw.projects.filter((x) => x && typeof x.id === 'string' && typeof x.path === 'string') };
  } catch {
    return emptyRegistry();
  }
}

function writeRegistry(reg) {
  const p = getRegistryPath();
  mkdirSync(dirname(p), { recursive: true });
  if (existsSync(p) && !rawIsValidJson(p)) {
    try { copyFileSync(p, `${p}.bak`); } catch { /* best effort backup */ }
  }
  const tmp = `${p}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(reg, null, 2)}\n`);
  renameSync(tmp, p);
}

export function listProjects() {
  return readRegistry().projects;
}

export function findProject(id) {
  return listProjects().find((p) => p.id === id) || null;
}

export function upsertProject(path) {
  const resolved = resolve(path);
  const id = projectId(resolved);
  return withLock(() => {
    const now = new Date().toISOString();
    const reg = readRegistry();
    const existing = reg.projects.find((p) => p.id === id);
    if (existing) {
      existing.lastSeenAt = now;
      writeRegistry(reg);
      return existing;
    }
    const project = { id, name: basename(resolved), path: resolved, addedAt: now, lastSeenAt: now };
    reg.projects.push(project);
    writeRegistry(reg);
    return project;
  });
}

export function removeProject(id) {
  return withLock(() => {
    const reg = readRegistry();
    const kept = reg.projects.filter((p) => p.id !== id);
    if (kept.length === reg.projects.length) return false;
    reg.projects = kept;
    writeRegistry(reg);
    return true;
  });
}
