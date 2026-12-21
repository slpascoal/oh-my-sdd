import { closeSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs';

const sleepCell = new Int32Array(new SharedArrayBuffer(4));
const DEFAULT_TIMEOUT_MS = 1500;
const DEFAULT_STALE_MS = 500;

function sleepSync(ms) {
  Atomics.wait(sleepCell, 0, 0, ms);
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

function lockOwnerPid(lockPath) {
  try {
    const pid = Number(readFileSync(lockPath, 'utf8').trim());
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

function staleOwnerPid(lockPath, staleMs) {
  try {
    const age = Date.now() - statSync(lockPath).mtimeMs;
    if (age < staleMs) return null;
    const pid = lockOwnerPid(lockPath);
    if (pid === null) return -1;
    return pidAlive(pid) ? null : pid;
  } catch {
    return null;
  }
}

function stealStaleLock(lockPath, deadPid) {
  const victim = `${lockPath}.stale-${process.pid}-${Date.now()}`;
  try {
    renameSync(lockPath, victim);
  } catch {
    return;
  }
  const movedPid = lockOwnerPid(victim);
  if (movedPid !== deadPid && movedPid !== -1 && movedPid !== null) {
    try { renameSync(victim, lockPath); } catch { /* best effort restore */ }
    return;
  }
  try { unlinkSync(victim); } catch { /* already gone */ }
}

export function withLock(lockPath, fn, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const staleMs = opts.staleMs ?? DEFAULT_STALE_MS;
  const deadline = Date.now() + timeoutMs;
  let fd = null;
  while (fd === null) {
    try {
      fd = openSync(lockPath, 'wx');
      writeSync(fd, String(process.pid));
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      const deadPid = staleOwnerPid(lockPath, staleMs);
      if (deadPid !== null) {
        stealStaleLock(lockPath, deadPid);
        continue;
      }
      if (Date.now() > deadline) throw new Error(`lock-timeout:${lockPath}`);
      sleepSync(10);
    }
  }
  try {
    return fn();
  } finally {
    try { closeSync(fd); } catch { /* already closed */ }
    if (lockOwnerPid(lockPath) === process.pid) {
      try { unlinkSync(lockPath); } catch { /* already gone */ }
    }
  }
}
