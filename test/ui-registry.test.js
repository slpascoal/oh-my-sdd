import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function freshHome() {
  const dir = mkdtempSync(join(tmpdir(), 'oms-home-'));
  process.env.HOME = dir;
  process.env.USERPROFILE = dir;
  return dir;
}

test('lista vazia quando registro não existe', async () => {
  freshHome();
  const { listProjects } = await import('../lib/ui/registry.js');
  assert.deepEqual(listProjects(), []);
});

test('upsert idempotente por path e id base64url estável', async () => {
  const home = freshHome();
  const { listProjects, upsertProject, projectId, findProject } = await import('../lib/ui/registry.js');
  const p = join(home, 'proj-a');
  const a = upsertProject(p);
  assert.equal(a.id, projectId(p));
  assert.equal(a.name, 'proj-a');
  const b = upsertProject(p);
  assert.equal(a.id, b.id);
  assert.equal(listProjects().length, 1);
  assert.equal(findProject(a.id).path, p);
  const raw = JSON.parse(readFileSync(join(home, '.oh-my-sdd', 'projects.json'), 'utf8'));
  assert.equal(raw.version, 1);
  assert.equal(raw.projects.length, 1);
});

test('removeProject remove só o id pedido', async () => {
  freshHome();
  const { listProjects, upsertProject, removeProject } = await import('../lib/ui/registry.js');
  const home = process.env.HOME;
  const a = upsertProject(join(home, 'a'));
  const b = upsertProject(join(home, 'b'));
  assert.equal(removeProject(a.id), true);
  assert.deepEqual(listProjects().map((x) => x.id), [b.id]);
  assert.equal(removeProject('nao-existe'), false);
});

test('findProject retorna null para id desconhecido', async () => {
  freshHome();
  const { findProject } = await import('../lib/ui/registry.js');
  assert.equal(findProject('nope'), null);
});

test('registro corrompido não quebra e é reconstruído no próximo upsert', async () => {
  const home = freshHome();
  const { listProjects, upsertProject } = await import('../lib/ui/registry.js');
  const dir = join(home, '.oh-my-sdd');
  const { mkdirSync } = await import('node:fs');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'projects.json'), '{broken');
  assert.deepEqual(listProjects(), []);
  upsertProject(join(home, 'x'));
  assert.equal(listProjects().length, 1);
  assert.equal(existsSync(join(dir, 'projects.json')), true);
});

test('registro corrompido é copiado para .bak antes de reconstruir', async () => {
  const home = freshHome();
  const { upsertProject } = await import('../lib/ui/registry.js');
  const dir = join(home, '.oh-my-sdd');
  const { mkdirSync } = await import('node:fs');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'projects.json'), '{broken');
  upsertProject(join(home, 'y'));
  assert.equal(readFileSync(join(dir, 'projects.json.bak'), 'utf8'), '{broken');
});

test('upserts concorrentes de processos distintos não perdem entradas', async () => {
  const home = freshHome();
  const { spawn } = await import('node:child_process');
  const { resolve } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const regAbs = resolve(fileURLToPath(new URL('../lib/ui/registry.js', import.meta.url)));
  const code = `import { upsertProject } from '${regAbs}'; const base = process.argv[1]; const tag = process.argv[2]; for (let i = 0; i < 15; i++) upsertProject(base + '/' + tag + '-' + i);`;
  const env = { ...process.env, HOME: home };
  const run = (tag) => new Promise((res) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', code, home, tag], { env, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (status) => res({ status, err }));
  });
  const [a, b] = await Promise.all([run('a'), run('b')]);
  assert.equal(a.status, 0, a.err);
  assert.equal(b.status, 0, b.err);
  const raw = JSON.parse(readFileSync(join(home, '.oh-my-sdd', 'projects.json'), 'utf8'));
  assert.equal(raw.projects.length, 30);
});

test('lock órfão de processo morto é recuperado', async () => {
  const home = freshHome();
  const dir = join(home, '.oh-my-sdd');
  const { mkdirSync, writeFileSync } = await import('node:fs');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'projects.json.lock'), '999999');
  const { upsertProject } = await import('../lib/ui/registry.js');
  const p = upsertProject(join(home, 'z'));
  assert.ok(p.id);
  assert.equal(existsSync(join(dir, 'projects.json.lock')), false);
});
