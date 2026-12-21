import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function settingsFile(obj) {
  const dir = mkdtempSync(join(tmpdir(), 'oms-set-'));
  const p = join(dir, 'settings.json');
  if (obj !== undefined) writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2));
  return p;
}

const THIRD = { hooks: [{ hooks: [{ type: 'command', command: 'echo third-party' }] }], model: 'x' };

test('installHook cria entrada SessionStart com marcador', async () => {
  const { installHook, HOOK_MARKER } = await import('../lib/ui/hook-settings.js');
  const p = settingsFile();
  const res = installHook(p);
  assert.equal(res.changed, true);
  const s = JSON.parse(readFileSync(p, 'utf8'));
  const cmds = s.hooks.SessionStart.flatMap((g) => g.hooks.map((h) => h.command));
  assert.ok(cmds.some((c) => c.includes(HOOK_MARKER)));
});

test('installHook preserva hooks de terceiros e é idempotente', async () => {
  const { installHook } = await import('../lib/ui/hook-settings.js');
  const p = settingsFile({ ...THIRD, hooks: { ...THIRD.hooks, SessionStart: THIRD.hooks } });
  assert.equal(installHook(p).changed, true);
  assert.equal(installHook(p).changed, false);
  const s = JSON.parse(readFileSync(p, 'utf8'));
  assert.equal(s.model, 'x');
  assert.equal(s.hooks.SessionStart.length, 2);
  assert.equal(s.hooks.SessionStart[0].hooks[0].command, 'echo third-party');
  assert.match(s.hooks.SessionStart[1].hooks[0].command, /ui ensure --hook/);
});

test('uninstallHook remove só o marcador oh-my-sdd', async () => {
  const { installHook, uninstallHook, HOOK_MARKER } = await import('../lib/ui/hook-settings.js');
  const p = settingsFile({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo third-party' }] }] } });
  installHook(p);
  assert.equal(uninstallHook(p).changed, true);
  assert.equal(uninstallHook(p).changed, false);
  const s = JSON.parse(readFileSync(p, 'utf8'));
  assert.equal(s.hooks.SessionStart.length, 1);
  assert.equal(s.hooks.SessionStart[0].hooks[0].command, 'echo third-party');
  assert.equal(JSON.stringify(s).includes(HOOK_MARKER), false);
});

test('uninstallHook remove a chave SessionStart quando só nossa entrada existia', async () => {
  const { installHook, uninstallHook } = await import('../lib/ui/hook-settings.js');
  const p = settingsFile({ model: 'y' });
  installHook(p);
  uninstallHook(p);
  const s = JSON.parse(readFileSync(p, 'utf8'));
  assert.equal(s.hooks?.SessionStart, undefined);
  assert.equal(s.model, 'y');
});

test('JSON inválido não é destruído por install/uninstall', async () => {
  const { installHook, uninstallHook } = await import('../lib/ui/hook-settings.js');
  const p = settingsFile('{not json');
  const a = installHook(p);
  assert.equal(a.changed, false);
  assert.equal(readFileSync(p, 'utf8'), '{not json');
  const b = uninstallHook(p);
  assert.equal(b.changed, false);
  assert.equal(readFileSync(p, 'utf8'), '{not json');
});

test('settings inexistente: uninstall não cria arquivo', async () => {
  const { uninstallHook } = await import('../lib/ui/hook-settings.js');
  const p = settingsFile();
  const res = uninstallHook(p);
  assert.equal(res.changed, false);
  assert.equal(existsSync(p), false);
});

test('estruturas malformadas (não-array/null/hooks array) são preservadas sem crash', async () => {
  const { installHook, uninstallHook } = await import('../lib/ui/hook-settings.js');

  const objPath = settingsFile({ hooks: { SessionStart: { custom: true } } });
  const r1 = installHook(objPath);
  assert.equal(r1.changed, false);
  assert.equal(r1.error, 'invalid-settings');
  assert.deepEqual(JSON.parse(readFileSync(objPath, 'utf8')).hooks.SessionStart, { custom: true });

  const arrPath = settingsFile({ hooks: [] });
  const r2 = installHook(arrPath);
  assert.equal(r2.changed, false);
  assert.equal(r2.error, 'invalid-settings');

  const nullPath = settingsFile({ hooks: { SessionStart: [null, { hooks: [{ type: 'command', command: 'echo ok' }] }] } });
  const r3 = installHook(nullPath);
  assert.equal(r3.changed, true);
  const s = JSON.parse(readFileSync(nullPath, 'utf8'));
  assert.equal(s.hooks.SessionStart.length, 3);
  const r4 = uninstallHook(nullPath);
  assert.equal(r4.changed, true);
  const s2 = JSON.parse(readFileSync(nullPath, 'utf8'));
  assert.equal(s2.hooks.SessionStart.length, 2);
  assert.equal(s2.hooks.SessionStart[0], null);
});

test('uninstall preserva hook de terceiro no mesmo grupo SessionStart', async () => {
  const { installHook, uninstallHook } = await import('../lib/ui/hook-settings.js');
  const p = settingsFile({ hooks: { SessionStart: [], PreToolUse: [{ hooks: [{ type: 'command', command: 'echo pre' }] }] } });
  installHook(p);
  const s0 = JSON.parse(readFileSync(p, 'utf8'));
  s0.hooks.SessionStart[0].hooks.push({ type: 'command', command: 'echo co-located' });
  writeFileSync(p, JSON.stringify(s0, null, 2));
  assert.equal(uninstallHook(p).changed, true);
  const s1 = JSON.parse(readFileSync(p, 'utf8'));
  const cmds = s1.hooks.SessionStart.flatMap((g) => g.hooks.map((h) => h.command));
  assert.deepEqual(cmds, ['echo co-located']);
  assert.equal(JSON.stringify(s1).includes('ui ensure --hook'), false);
  assert.equal(s1.hooks.PreToolUse[0].hooks[0].command, 'echo pre');
});

test('uninstall em settings inválido reporta erro e preserva arquivo', async () => {
  const { uninstallHook } = await import('../lib/ui/hook-settings.js');
  const p = settingsFile('{not json');
  const res = uninstallHook(p);
  assert.equal(res.changed, false);
  assert.equal(res.error, 'invalid-settings');
  assert.equal(readFileSync(p, 'utf8'), '{not json');
});

test('writeSettings não cria .bak fora do whitelist', async () => {
  const { installHook } = await import('../lib/ui/hook-settings.js');
  const p = settingsFile({ model: 'z' });
  installHook(p);
  assert.equal(existsSync(`${p}.bak`), false);
});
