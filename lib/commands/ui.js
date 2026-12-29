import { spawn } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import chalk from 'chalk';
import { defaultPublicDir, startUiServer } from '../ui/server.js';
import { listProjects, upsertProject } from '../ui/registry.js';
import { getGlobalSettingsPath, installHook, uninstallHook } from '../ui/hook-settings.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const BIN_PATH = join(REPO_ROOT, 'bin', 'oh-my-sdd.js');
const DEFAULT_PORT = 4780;

function getStatePath() {
  return join(os.homedir(), '.oh-my-sdd', 'ui.json');
}

function readState() {
  const p = getStatePath();
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function writeState(state) {
  const p = getStatePath();
  mkdirSync(dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(tmp, p);
}

function removeStateIfOurs() {
  const state = readState();
  if (state && state.pid === process.pid) {
    try {
      rmSync(getStatePath(), { force: true });
    } catch {
      /* best effort */
    }
  }
}

function defaultPort() {
  const envPort = Number(process.env.OH_MY_SDD_UI_PORT);
  return Number.isInteger(envPort) && envPort > 0 && envPort < 65536 ? envPort : DEFAULT_PORT;
}

function resolvePort(args) {
  let found = false;
  let rawValue;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port') {
      found = true;
      rawValue = args[i + 1];
    } else if (args[i].startsWith('--port=')) {
      found = true;
      rawValue = args[i].slice('--port='.length);
    }
  }
  if (!found) return { port: defaultPort(), explicit: false };
  const n = Number(rawValue);
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    return { error: `porta inválida: ${rawValue === undefined || rawValue === '' ? '(vazio)' : rawValue}` };
  }
  return { port: n, explicit: true };
}

function healthCheck(port, timeoutMs = 500) {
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
    req.on('timeout', () => {
      req.destroy();
      resolvePromise(null);
    });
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
  const cmd =
    process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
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
  const sddDir = join(cwd, '.oh-my-sdd');
  try {
    if (!lstatSync(sddDir).isDirectory()) return null;
    return upsertProject(cwd);
  } catch {
    return null;
  }
}

async function serve(args) {
  const { port, error: portError } = resolvePort(args);
  if (portError) {
    console.error(chalk.red(`\n  ${portError}\n`));
    process.exitCode = 1;
    return;
  }
  const open = args.includes('--open');
  const probe = await healthCheck(port, 300);
  if (probe) {
    const prev = readState();
    const startedAt = prev && prev.pid === probe.pid && prev.port === port && prev.startedAt ? prev.startedAt : new Date().toISOString();
    writeState({ pid: probe.pid, port, url: `http://127.0.0.1:${port}`, startedAt });
    console.log(chalk.cyan(`\n  oh-my-sdd ui já está no ar em http://127.0.0.1:${port}\n`));
    if (open) openBrowser(`http://127.0.0.1:${port}`);
    return;
  }

  const registered = readState();
  if (registered?.port && registered.port !== port && (await healthCheck(registered.port, 300))) {
    console.error(chalk.red(`\n  Já existe uma instância do oh-my-sdd ui em ${registered.url || `http://127.0.0.1:${registered.port}`} — pare antes com "oh-my-sdd ui stop".\n`));
    process.exitCode = 1;
    return;
  }

  let srv;
  try {
    srv = await startUiServer({ port, publicDir: defaultPublicDir() });
  } catch (err) {
    const hint = err?.code === 'EADDRINUSE' ? `porta ${port} ocupada por outro processo — use --port <outra>` : err?.message || String(err);
    console.error(chalk.red(`\n  Não foi possível iniciar a UI em http://127.0.0.1:${port}: ${hint}\n`));
    process.exitCode = 1;
    return;
  }

  writeState({ pid: process.pid, port: srv.port, url: srv.url, startedAt: new Date().toISOString() });
  console.log(chalk.bold(`\n  oh-my-sdd ui: ${chalk.cyan(srv.url)}\n`));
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
  const { port, explicit, error: portError } = resolvePort(args);
  if (portError) {
    if (!hook) {
      console.error(chalk.red(`\n  ${portError}\n`));
      process.exitCode = 1;
    }
    return;
  }
  const noOpen = process.env.OH_MY_SDD_UI_NO_OPEN === '1';
  const alwaysOpen = process.env.OH_MY_SDD_UI_ALWAYS_OPEN === '1';
  const project = registerCurrentProject();
  const url = `http://127.0.0.1:${port}`;

  const registered = readState();
  if (registered?.port) {
    const registeredAlive = await healthCheck(registered.port, 300);
    if (registeredAlive) {
      if (explicit && registered.port !== port) {
        if (!hook) {
          console.error(chalk.red(`\n  Já existe uma instância do oh-my-sdd ui em http://127.0.0.1:${registered.port} — use a porta dela ou pare antes com "oh-my-sdd ui stop".\n`));
          process.exitCode = 1;
        }
        return;
      }
      if (alwaysOpen && !noOpen) openBrowser(registered.url || `http://127.0.0.1:${registered.port}`);
      return;
    }
  }

  const alive = await healthCheck(port, 300);
  if (alive) {
    if (alwaysOpen && !noOpen) openBrowser(url);
    return;
  }

  if (!hook && !(await portAvailable(port))) {
    console.error(chalk.red(`\n  Não foi possível iniciar a UI em ${url}: porta ${port} ocupada por outro processo — use --port <outra>.\n`));
    process.exitCode = 1;
    return;
  }

  const shouldOpen = !noOpen;
  const child = spawn(process.execPath, [BIN_PATH, 'ui', 'serve', '--port', String(port), ...(shouldOpen ? ['--open'] : [])], {
    detached: true,
    stdio: 'ignore',
    env: process.env,
  });
  child.on('error', () => {});
  child.unref();

  if (hook) return;

  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const probe = await healthCheck(port, 300);
    if (probe) {
      console.log(chalk.bold(`\n  oh-my-sdd ui: ${chalk.cyan(url)}\n`));
      if (project) console.log(chalk.dim(`  projeto registrado: ${project.name}`));
      return;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  console.error(chalk.red(`\n  oh-my-sdd ui não respondeu em ${url} — verifique se a porta está livre.\n`));
  process.exitCode = 1;
}

async function stop() {
  const state = readState();
  const alive = state ? await healthCheck(state.port, 1500) : null;
  if (!state || !alive) {
    if (state) rmSync(getStatePath(), { force: true });
    console.log(chalk.yellow('\n  oh-my-sdd ui: parado\n'));
    return;
  }
  if (alive.pid !== state.pid) {
    console.error(chalk.red(`\n  Estado de ui.json desatualizado: servidor no ar tem pid ${alive.pid}, estado aponta ${state.pid} — nada foi encerrado.\n`));
    process.exitCode = 1;
    return;
  }
  try {
    process.kill(state.pid, 'SIGTERM');
  } catch {
    /* process already gone */
  }
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    if (!(await healthCheck(state.port, 200))) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  if (await healthCheck(state.port, 200)) {
    console.error(chalk.red(`\n  oh-my-sdd ui não respondeu ao SIGTERM em 3s (${state.url}); estado preservado.\n`));
    process.exitCode = 1;
    return;
  }
  rmSync(getStatePath(), { force: true });
  console.log(chalk.green(`\n  oh-my-sdd ui encerrado (${state.url})\n`));
}

async function status() {
  const state = readState();
  const projects = listProjects().length;
  if (!state) {
    console.log(chalk.yellow(`\n  oh-my-sdd ui: parado (${projects} projeto(s) registrado(s))\n`));
    return;
  }
  const alive = await healthCheck(state.port, 300);
  if (!alive) {
    console.log(chalk.yellow(`\n  oh-my-sdd ui: parado (estado residual em ${state.url}) · ${projects} projeto(s) registrado(s)\n`));
    return;
  }
  console.log(chalk.green(`\n  oh-my-sdd ui: no ar em ${state.url} (pid ${state.pid}) · ${projects} projeto(s) registrado(s)\n`));
}

function usage() {
  console.log(chalk.bold('\n  oh-my-sdd ui\n'));
  console.log('  Uso: npx oh-my-sdd ui <serve | ensure | stop | status | install | uninstall>');
  console.log(chalk.dim('  serve [--port N] [--open]   serve a interface web local em 127.0.0.1 (default 4780)'));
  console.log(chalk.dim('  ensure [--hook]             garante o servidor singleton e registra o projeto atual'));
  console.log(chalk.dim('  stop                        encerra a instância em execução'));
  console.log(chalk.dim('  status                      mostra se a UI está no ar e quantos projetos existem'));
  console.log(chalk.dim('  install | uninstall         registra/remove o hook SessionStart global que abre a UI'));
  console.log('');
}

function getHookInstallDir() {
  return join(os.homedir(), '.claude', 'skills', 'oh-my-sdd-ui-hook');
}

function installHookLauncher() {
  const dir = getHookInstallDir();
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'lib', 'ui'), { recursive: true });
  const sources = ['run.mjs', 'server.js', 'registry.js', 'projects.js', 'metrics.js', 'review-config.js', 'lock.js', 'hook-settings.js'];
  for (const file of sources) {
    cpSync(join(REPO_ROOT, 'lib', 'ui', file), join(dir, 'lib', 'ui', file));
  }
  const publicSrc = join(REPO_ROOT, 'ui', '.output', 'public');
  if (existsSync(publicSrc)) {
    mkdirSync(join(dir, 'ui', '.output'), { recursive: true });
    cpSync(publicSrc, join(dir, 'ui', '.output', 'public'), { recursive: true });
  }
  const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: 'oh-my-sdd-ui-hook', version: pkg.version, type: 'module' }, null, 2)}\n`);
  return dir;
}

async function install() {
  const settingsPath = getGlobalSettingsPath();
  const res = installHook(settingsPath);
  if (res.error) {
    console.error(chalk.red(`\n  ${settingsPath} contém JSON inválido — nada foi alterado.\n`));
    process.exitCode = 1;
    return;
  }
  const launcherDir = installHookLauncher();
  if (res.changed) console.log(chalk.green(`\n  Hook SessionStart registrado em ${settingsPath}\n`));
  else console.log(chalk.yellow(`\n  Hook SessionStart já registrado em ${settingsPath}\n`));
  console.log(chalk.dim(`  Launcher local: ${launcherDir}\n`));
}

async function uninstall() {
  const settingsPath = getGlobalSettingsPath();
  const res = uninstallHook(settingsPath);
  if (!res.error) rmSync(getHookInstallDir(), { recursive: true, force: true });
  if (res.error) {
    console.error(chalk.red(`\n  ${settingsPath} contém estrutura inválida — nada foi alterado.\n`));
    process.exitCode = 1;
    return;
  }
  if (res.changed) console.log(chalk.green(`\n  Hook SessionStart do oh-my-sdd removido de ${settingsPath}\n`));
  else console.log(chalk.yellow(`\n  Nenhum hook SessionStart do oh-my-sdd em ${settingsPath}\n`));
}

export default async function ui(args = []) {
  const [sub, ...rest] = args;
  if (sub === 'serve') return serve(rest);
  if (sub === 'ensure') return ensure(rest);
  if (sub === 'stop') return stop();
  if (sub === 'status') return status();
  if (sub === 'install') return install();
  if (sub === 'uninstall') return uninstall();
  return usage();
}
