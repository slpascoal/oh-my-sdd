import { spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { defaultPublicDir, startUiServer } from './server.js';
import { upsertProject } from './registry.js';

const SCRIPT = fileURLToPath(import.meta.url);
const DEFAULT_PORT = 4780;

function statePath() {
  return join(os.homedir(), '.oh-my-sdd', 'ui.json');
}

function readState() {
  try {
    return JSON.parse(readFileSync(statePath(), 'utf8'));
  } catch {
    return null;
  }
}

function writeState(state) {
  const p = statePath();
  mkdirSync(dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(tmp, p);
}

function removeStateIfOurs() {
  const state = readState();
  if (state && state.pid === process.pid) rmSync(statePath(), { force: true });
}

function parsePort(args) {
  let found = false;
  let raw;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port') { found = true; raw = args[i + 1]; }
    else if (args[i].startsWith('--port=')) { found = true; raw = args[i].slice(7); }
  }
  if (!found) {
    const envPort = Number(process.env.OH_MY_SDD_UI_PORT);
    return Number.isInteger(envPort) && envPort > 0 && envPort < 65536 ? envPort : DEFAULT_PORT;
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return null;
  return n;
}

function healthCheck(port, timeoutMs = 300) {
  return new Promise((resolvePromise) => {
    const req = request({ host: '127.0.0.1', port, path: '/api/health', method: 'GET', timeout: timeoutMs }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolvePromise(res.statusCode === 200 && parsed.ok === true && parsed.app === 'oh-my-sdd-ui' ? parsed : null);
        } catch {
          resolvePromise(null);
        }
      });
    });
    req.on('timeout', () => { req.destroy(); resolvePromise(null); });
    req.on('error', () => resolvePromise(null));
    req.end();
  });
}

function portAvailable(port) {
  return new Promise((resolvePromise) => {
    const srv = createNetServer();
    srv.once('error', (err) => resolvePromise(err.code !== 'EADDRINUSE'));
    srv.listen(port, '127.0.0.1', () => srv.close(() => resolvePromise(true)));
  });
}

function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try {
    const child = spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  } catch {
    /* no browser available */
  }
}

function registerCurrentProject() {
  const cwd = process.cwd();
  try {
    if (!lstatSync(join(cwd, '.oh-my-sdd')).isDirectory()) return;
    upsertProject(cwd);
  } catch {
    /* not an SDD project */
  }
}

async function serve(args) {
  const port = parsePort(args);
  if (port === null) process.exit(1);
  const open = args.includes('--open');
  const probe = await healthCheck(port, 300);
  if (probe) {
    if (open) openBrowser(`http://127.0.0.1:${port}`);
    return;
  }
  const registered = readState();
  if (registered?.port && registered.port !== port && (await healthCheck(registered.port, 300))) return;
  let srv;
  try {
    srv = await startUiServer({ port, publicDir: defaultPublicDir() });
  } catch {
    process.exit(1);
  }
  writeState({ pid: process.pid, port: srv.port, url: srv.url, startedAt: new Date().toISOString() });
  if (open) openBrowser(srv.url);
  const shutdown = () => {
    try {
      srv.server.closeAllConnections?.();
      srv.server.close();
    } catch {
      /* already closed */
    }
    removeStateIfOurs();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

async function ensure(args) {
  const hook = args.includes('--hook');
  const port = parsePort(args);
  if (port === null) {
    if (!hook) process.exitCode = 1;
    return;
  }
  const explicit = args.some((a) => a === '--port' || a.startsWith('--port='));
  const noOpen = process.env.OH_MY_SDD_UI_NO_OPEN === '1';
  const alwaysOpen = process.env.OH_MY_SDD_UI_ALWAYS_OPEN === '1';
  registerCurrentProject();

  const registered = readState();
  if (registered?.port) {
    const alive = await healthCheck(registered.port, 300);
    if (alive) {
      if (explicit && registered.port !== port) {
        if (!hook) process.exitCode = 1;
        return;
      }
      if (alwaysOpen && !noOpen) openBrowser(registered.url || `http://127.0.0.1:${registered.port}`);
      return;
    }
  }
  if (await healthCheck(port, 300)) {
    if (alwaysOpen && !noOpen) openBrowser(`http://127.0.0.1:${port}`);
    return;
  }
  if (!hook && !(await portAvailable(port))) process.exitCode = 1;
  if (!hook && process.exitCode === 1) return;

  const shouldOpen = !noOpen;
  const child = spawn(process.execPath, [SCRIPT, 'serve', '--port', String(port), ...(shouldOpen ? ['--open'] : [])], {
    detached: true,
    stdio: 'ignore',
    env: process.env,
  });
  child.on('error', () => {});
  child.unref();
  if (hook) return;

  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (await healthCheck(port, 300)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  process.exitCode = 1;
}

let argv = process.argv.slice(2);
if (argv[0] === 'ui') argv = argv.slice(1);
const [sub, ...rest] = argv;
if (sub === 'serve') await serve(rest);
else if (sub === 'ensure') await ensure(rest);
else process.exit(1);
