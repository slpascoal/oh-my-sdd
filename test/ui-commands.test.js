import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer, request } from 'node:http';

const BIN = resolve('bin/oh-my-sdd.js');

function freePort() {
  return new Promise((resolvePromise) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolvePromise(port));
    });
  });
}

function runCli(args, { env = {}, cwd } = {}) {
  return spawnSync(process.execPath, [BIN, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, OH_MY_SDD_UI_NO_OPEN: '1', ...env },
  });
}

async function waitFor(predicate, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { if (predicate()) return true; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

function healthOnce(port, timeoutMs = 500) {
  return new Promise((resolvePromise) => {
    const req = request({ host: '127.0.0.1', port, path: '/api/health', method: 'GET', agent: false, timeout: timeoutMs, headers: { connection: 'close' } }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try { resolvePromise(res.statusCode === 200 ? JSON.parse(data) : null); } catch { resolvePromise(null); }
      });
    });
    req.on('timeout', () => { req.destroy(); resolvePromise(null); });
    req.on('error', () => resolvePromise(null));
    req.end();
  });
}

async function waitHealth(port, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const body = await healthOnce(port, Math.min(500, Math.max(50, deadline - Date.now())));
    if (body?.ok) return body;
    if (timeoutMs <= 500 && Date.now() >= deadline) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

test('serve + status + stop com HOME isolado', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  const port = await freePort();
  const child = spawn(process.execPath, [BIN, 'ui', 'serve', '--port', String(port)], {
    env: { ...process.env, HOME: home, OH_MY_SDD_UI_NO_OPEN: '1' },
    stdio: 'ignore',
  });
  try {
    const health = await waitHealth(port);
    assert.ok(health, 'servidor deveria subir');
    assert.equal(health.app, 'oh-my-sdd-ui');
    assert.equal(health.port, port);
    const status = runCli(['ui', 'status'], { env: { HOME: home } });
    assert.equal(status.status, 0);
    assert.match(status.stdout, /no ar/);
    assert.ok(status.stdout.includes(String(port)));
    assert.match(status.stdout, /0 projeto/);
    const stop = runCli(['ui', 'stop'], { env: { HOME: home } });
    assert.equal(stop.status, 0);
    assert.match(stop.stdout, /encerrado/);
    assert.equal(await waitHealth(port, 500), null);
  } finally {
    child.kill('SIGKILL');
  }
});

test('serve falha com exit != 0 quando porta ocupada por terceiro e em --port inválido', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  const foreign = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
  await new Promise((r) => foreign.listen(0, '127.0.0.1', r));
  const port = foreign.address().port;
  try {
    const out = runCli(['ui', 'serve', '--port', String(port)], { env: { HOME: home } });
    assert.notEqual(out.status, 0);
    assert.match(out.stderr, /ocupada/);
  } finally {
    foreign.close();
  }
  const badPort = runCli(['ui', 'serve', '--port', 'abc'], { env: { HOME: home } });
  assert.notEqual(badPort.status, 0);
  assert.match(badPort.stderr, /porta inválida/i);
  const trailing = runCli(['ui', 'serve', '--port'], { env: { HOME: home } });
  assert.notEqual(trailing.status, 0);
  assert.match(trailing.stderr, /porta inválida/i);
});

test('ensure singleton, registra cwd com .oh-my-sdd e --hook é silencioso/rápido', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  const project = mkdtempSync(join(tmpdir(), 'oms-proj-'));
  mkdirSync(join(project, '.oh-my-sdd'), { recursive: true });
  const port = await freePort();
  const env = { HOME: home, OH_MY_SDD_UI_NO_OPEN: '1' };
  try {
    const started = Date.now();
    const hookOut = runCli(['ui', 'ensure', '--hook', '--port', String(port)], { env, cwd: project });
    const elapsed = Date.now() - started;
    assert.equal(hookOut.status, 0);
    assert.equal(hookOut.stdout, '');
    assert.equal(hookOut.stderr, '');
    assert.ok(elapsed < 3000, `--hook demorou ${elapsed}ms`);
    const health = await waitHealth(port);
    assert.ok(health);

    const second = runCli(['ui', 'ensure', '--port', String(port)], { env, cwd: project });
    assert.equal(second.status, 0);
    const state = JSON.parse(readFileSync(join(home, '.oh-my-sdd', 'ui.json'), 'utf8'));
    assert.equal(state.pid, health.pid);
    const bindAgain = await new Promise((res) => {
      const srv = createServer();
      srv.once('error', (err) => res(err.code));
      srv.listen(port, '127.0.0.1', () => { srv.close(); res('bound'); });
    });
    assert.equal(bindAgain, 'EADDRINUSE');
    const reg = JSON.parse(readFileSync(join(home, '.oh-my-sdd', 'projects.json'), 'utf8'));
    assert.equal(reg.projects.length, 1);
    assert.equal(reg.projects[0].path, project);
    const status = runCli(['ui', 'status'], { env });
    assert.match(status.stdout, /1 projeto/);

    const noSdd = mkdtempSync(join(tmpdir(), 'oms-nosdd-'));
    const hookNoSdd = runCli(['ui', 'ensure', '--hook', '--port', String(port)], { env, cwd: noSdd });
    assert.equal(hookNoSdd.status, 0);
    const regAfter = JSON.parse(readFileSync(join(home, '.oh-my-sdd', 'projects.json'), 'utf8'));
    assert.equal(regAfter.projects.length, 1);
    assert.equal(regAfter.projects[0].path, project);
  } finally {
    runCli(['ui', 'stop'], { env });
  }
});

test('ui install / uninstall preservam hooks de terceiros ponta a ponta', () => {
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  const env = { HOME: home };
  mkdirSync(join(home, '.claude'), { recursive: true });
  const settingsPath = join(home, '.claude', 'settings.json');
  writeFileSync(settingsPath, JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo third' }] }] } }, null, 2));

  const inst = runCli(['ui', 'install'], { env });
  assert.equal(inst.status, 0);
  const settings = JSON.parse(readFileSync(settingsPath, 'utf8'));
  const commands = settings.hooks.SessionStart.flatMap((g) => g.hooks.map((h) => h.command));
  assert.ok(commands.includes('echo third'));
  const ours = commands.find((c) => c.includes('ui ensure --hook'));
  assert.ok(ours, 'hook do oh-my-sdd ausente');
  assert.match(ours, /oh-my-sdd-ui-hook\/lib\/ui\/run\.mjs/);
  assert.match(ours, /\|\| true$/, 'hook deve ser fail-silent');
  assert.equal(existsSync(join(home, '.claude', 'skills', 'oh-my-sdd-ui-hook', 'lib', 'ui', 'run.mjs')), true);

  const un = runCli(['ui', 'uninstall'], { env });
  assert.equal(un.status, 0);
  const after = JSON.parse(readFileSync(settingsPath, 'utf8'));
  const commandsAfter = after.hooks.SessionStart.flatMap((g) => g.hooks.map((h) => h.command));
  assert.deepEqual(commandsAfter, ['echo third']);
  assert.equal(existsSync(join(home, '.claude', 'skills', 'oh-my-sdd-ui-hook')), false);
});

test('SIGTERM encerra serve e limpa ui.json', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  const port = await freePort();
  const child = spawn(process.execPath, [BIN, 'ui', 'serve', '--port', String(port)], {
    env: { ...process.env, HOME: home, OH_MY_SDD_UI_NO_OPEN: '1' },
    stdio: 'ignore',
  });
  try {
    const health = await waitHealth(port);
    assert.ok(health);
    const statePath = join(home, '.oh-my-sdd', 'ui.json');
    const state = JSON.parse(readFileSync(statePath, 'utf8'));
    assert.equal(state.pid, health.pid);
    assert.equal(state.port, port);
    const exited = new Promise((res) => child.on('close', res));
    child.kill('SIGTERM');
    await exited;
    assert.equal(existsSync(statePath), false);
  } finally {
    try { child.kill('SIGKILL'); } catch { /* gone */ }
  }
});

test('serve --open chama xdg-open com a URL e ALWAYS_OPEN abre em ensure', async (t) => {
  if (process.platform !== 'linux') { t.skip('stub xdg-open é específico de Linux'); return; }
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  const binDir = mkdtempSync(join(tmpdir(), 'oms-bin-'));
  const log = join(binDir, 'opened.txt');
  const { chmodSync } = await import('node:fs');
  const stub = join(binDir, 'xdg-open');
  writeFileSync(stub, `#!/bin/sh\necho "$1" >> "${log}"\n`);
  chmodSync(stub, 0o755);
  const port = await freePort();
  const env = { ...process.env, HOME: home, PATH: `${binDir}:${process.env.PATH}`, OH_MY_SDD_UI_NO_OPEN: '0' };
  const child = spawn(process.execPath, [BIN, 'ui', 'serve', '--port', String(port), '--open'], { env, stdio: 'ignore' });
  try {
    const health = await waitHealth(port);
    assert.ok(health);
    assert.ok(await waitFor(() => existsSync(log) && readFileSync(log, 'utf8').includes(`127.0.0.1:${port}`), 3000), 'xdg-open não foi chamado com a URL');
    assert.match(readFileSync(log, 'utf8'), new RegExp(`127\\.0\\.0\\.1:${port}`));
    writeFileSync(log, '');
    const ensured = runCli(['ui', 'ensure', '--port', String(port)], { env: { HOME: home, PATH: `${binDir}:${process.env.PATH}`, OH_MY_SDD_UI_NO_OPEN: '0', OH_MY_SDD_UI_ALWAYS_OPEN: '1' } });
    assert.equal(ensured.status, 0);
    assert.ok(await waitFor(() => existsSync(log) && readFileSync(log, 'utf8').includes(`127.0.0.1:${port}`), 3000), 'ALWAYS_OPEN não abriu o browser');
    writeFileSync(log, '');
    const noOpen = runCli(['ui', 'ensure', '--port', String(port)], { env: { HOME: home, PATH: `${binDir}:${process.env.PATH}`, OH_MY_SDD_UI_NO_OPEN: '1', OH_MY_SDD_UI_ALWAYS_OPEN: '1' } });
    assert.equal(noOpen.status, 0);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(readFileSync(log, 'utf8'), '', 'NO_OPEN deveria suprimir o browser');
  } finally {
    runCli(['ui', 'stop'], { env: { HOME: home, OH_MY_SDD_UI_NO_OPEN: '1' } });
    try { child.kill('SIGKILL'); } catch { /* gone */ }
  }
});

test('serve --open sem browser instalado não quebra o servidor', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  const emptyBin = mkdtempSync(join(tmpdir(), 'oms-emptybin-'));
  const env = { ...process.env, HOME: home, PATH: emptyBin, OH_MY_SDD_UI_NO_OPEN: '0' };
  const port = await freePort();
  const child = spawn(process.execPath, [BIN, 'ui', 'serve', '--port', String(port), '--open'], { env, stdio: 'ignore' });
  try {
    const health = await waitHealth(port);
    assert.ok(health, 'servidor deve continuar de pé mesmo sem browser');
  } finally {
    runCli(['ui', 'stop'], { env: { HOME: home, OH_MY_SDD_UI_NO_OPEN: '1' } });
    try { child.kill('SIGKILL'); } catch { /* gone */ }
  }
});

test('ensure concorrente deixa uma instância só', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  const project = mkdtempSync(join(tmpdir(), 'oms-proj-'));
  mkdirSync(join(project, '.oh-my-sdd'), { recursive: true });
  const port = await freePort();
  const env = { HOME: home, OH_MY_SDD_UI_NO_OPEN: '1' };
  const runAsync = (args, opts) => new Promise((res) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd: opts.cwd, env: { ...process.env, ...opts.env }, stdio: 'ignore' });
    child.on('close', (status) => res({ status }));
  });
  try {
    await Promise.all([
      runAsync(['ui', 'ensure', '--hook', '--port', String(port)], { env, cwd: project }),
      runAsync(['ui', 'ensure', '--hook', '--port', String(port)], { env, cwd: project }),
    ]);
    const health = await waitHealth(port);
    assert.ok(health);
    await new Promise((r) => setTimeout(r, 300));
    const state = JSON.parse(readFileSync(join(home, '.oh-my-sdd', 'ui.json'), 'utf8'));
    const after = await waitHealth(port);
    assert.equal(after.pid, state.pid);
    const bindAgain = await new Promise((res) => {
      const srv = createServer();
      srv.once('error', (err) => res(err.code));
      srv.listen(port, '127.0.0.1', () => { srv.close(); res('bound'); });
    });
    assert.equal(bindAgain, 'EADDRINUSE');
  } finally {
    runCli(['ui', 'stop'], { env });
  }
});

test('segundo serve em outra porta com instância viva falha sem orfanar', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  const portA = await freePort();
  const portB = await freePort();
  const env = { ...process.env, HOME: home, OH_MY_SDD_UI_NO_OPEN: '1' };
  const child = spawn(process.execPath, [BIN, 'ui', 'serve', '--port', String(portA)], { env, stdio: 'ignore' });
  try {
    assert.ok(await waitHealth(portA));
    const second = runCli(['ui', 'serve', '--port', String(portB)], { env: { HOME: home, OH_MY_SDD_UI_NO_OPEN: '1' } });
    assert.notEqual(second.status, 0);
    assert.match(second.stderr, /Já existe uma instância/);
    assert.equal(await waitHealth(portB, 500), null);
    const state = JSON.parse(readFileSync(join(home, '.oh-my-sdd', 'ui.json'), 'utf8'));
    assert.equal(state.port, portA);
  } finally {
    runCli(['ui', 'stop'], { env: { HOME: home, OH_MY_SDD_UI_NO_OPEN: '1' } });
    try { child.kill('SIGKILL'); } catch { /* gone */ }
  }
});

test('ensure cold-start sem hook sobe servidor e imprime URL', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  const port = await freePort();
  const env = { HOME: home, OH_MY_SDD_UI_NO_OPEN: '1' };
  try {
    const ensured = runCli(['ui', 'ensure', '--port', String(port)], { env });
    assert.equal(ensured.status, 0);
    assert.match(ensured.stdout, new RegExp(`127\\.0\\.0\\.1:${port}`));
    const health = await waitHealth(port);
    assert.ok(health);
    const state = JSON.parse(readFileSync(join(home, '.oh-my-sdd', 'ui.json'), 'utf8'));
    assert.equal(state.pid, health.pid);
  } finally {
    runCli(['ui', 'stop'], { env });
  }
});

test('ensure com --port explícito diferente da instância registrada falha com mensagem', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  const portA = await freePort();
  const portB = await freePort();
  const env = { HOME: home, OH_MY_SDD_UI_NO_OPEN: '1' };
  try {
    assert.equal(runCli(['ui', 'ensure', '--port', String(portA)], { env }).status, 0);
    const other = runCli(['ui', 'ensure', '--port', String(portB)], { env });
    assert.notEqual(other.status, 0);
    assert.match(other.stderr, /Já existe uma instância/);
  } finally {
    runCli(['ui', 'stop'], { env });
  }
});

test('launcher local instalado pelo ui install sob por HOME sem npx', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  const project = mkdtempSync(join(tmpdir(), 'oms-proj-'));
  mkdirSync(join(project, '.oh-my-sdd'), { recursive: true });
  const port = await freePort();
  const env = { HOME: home, OH_MY_SDD_UI_NO_OPEN: '1', OH_MY_SDD_UI_PORT: String(port) };
  try {
    const inst = runCli(['ui', 'install'], { env });
    assert.equal(inst.status, 0);
    const runner = join(home, '.claude', 'skills', 'oh-my-sdd-ui-hook', 'lib', 'ui', 'run.mjs');
    assert.equal(existsSync(runner), true);
    const hookRun = spawnSync(process.execPath, [runner, 'ui', 'ensure', '--hook'], { cwd: project, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 30000 });
    assert.equal(hookRun.status, 0);
    assert.equal(hookRun.stdout, '');
    const health = await waitHealth(port);
    assert.ok(health, 'launcher deveria subir o servidor');
    const reg = JSON.parse(readFileSync(join(home, '.oh-my-sdd', 'projects.json'), 'utf8'));
    assert.equal(reg.projects[0].path, project);
  } finally {
    runCli(['ui', 'stop'], { env });
  }
});

test('ui install com settings inválido falha sem copiar launcher', () => {
  const home = mkdtempSync(join(tmpdir(), 'oms-cmd-'));
  mkdirSync(join(home, '.claude'), { recursive: true });
  writeFileSync(join(home, '.claude', 'settings.json'), '{broken');
  const inst = runCli(['ui', 'install'], { env: { HOME: home } });
  assert.notEqual(inst.status, 0);
  assert.match(inst.stderr, /JSON inválido/);
  assert.equal(existsSync(join(home, '.claude', 'skills', 'oh-my-sdd-ui-hook')), false);
  assert.equal(readFileSync(join(home, '.claude', 'settings.json'), 'utf8'), '{broken');
});
