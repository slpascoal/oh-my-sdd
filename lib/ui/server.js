import { createServer } from 'node:http';
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { findProject, listProjects, removeProject, upsertProject } from './registry.js';
import { writeReviewConfig, readReviewConfig } from './review-config.js';
import { readProject, readProjectSummary, readSpec } from './projects.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const MAX_BODY_BYTES = 1024 * 1024;
const LOCAL_ORIGIN_RE = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
const LOCAL_HOST_RE = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function packageVersion() {
  try {
    return JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload) });
  res.end(payload);
}

function sendText(res, status, text) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'content-length': Buffer.byteLength(text) });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolvePromise, reject) => {
    let size = 0;
    let settled = false;
    const chunks = [];
    req.setTimeout(15000, () => {
      if (settled) return;
      settled = true;
      reject(new Error('body-timeout'));
      req.destroy();
    });
    req.on('data', (c) => {
      if (settled) return;
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        settled = true;
        chunks.length = 0;
        reject(new Error('body-too-large'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (!chunks.length) return resolvePromise(null);
      try {
        resolvePromise(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('invalid-json'));
      }
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

async function parseJsonBody(req, res) {
  try {
    return { ok: true, body: await readBody(req) };
  } catch (err) {
    if (err.message === 'body-too-large') {
      const payload = JSON.stringify({ error: 'body-too-large' });
      res.writeHead(413, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload), connection: 'close' });
      res.end(payload, () => req.destroy());
    } else if (err.message === 'body-timeout') {
      sendJson(res, 408, { error: 'body-timeout' });
    } else {
      sendJson(res, 400, { error: 'invalid-json' });
    }
    return { ok: false };
  }
}

function decodeSegment(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

function sendFile(res, filePath, status = 200, method = 'GET') {
  let data;
  try {
    data = readFileSync(filePath);
  } catch {
    return sendText(res, 404, 'not-found');
  }
  const mime = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
  res.writeHead(status, { 'content-type': mime, 'content-length': data.length });
  res.end(method === 'HEAD' ? undefined : data);
}

function withinRoot(root, target) {
  let realRoot;
  let realTarget;
  try {
    realRoot = realpathSync(root);
    realTarget = realpathSync(target);
  } catch {
    return false;
  }
  return realTarget === realRoot || realTarget.startsWith(realRoot + sep);
}

function serveStatic(req, res, publicDir, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'method-not-allowed' });
  if (!publicDir || !existsSync(publicDir)) {
    return sendText(res, 503, 'UI build not found. Build it with Node 22+: npm run build:ui\n');
  }
  const decoded = decodeSegment(pathname);
  if (decoded === null) return sendText(res, 400, 'bad-request');
  const root = resolve(publicDir);
  const target = resolve(root, `.${decoded.startsWith('/') ? decoded : `/${decoded}`}`);
  if (target !== root && !target.startsWith(root + sep)) return sendText(res, 404, 'not-found');
  if (existsSync(target)) {
    if (!withinRoot(root, target)) return sendText(res, 404, 'not-found');
    const stat = statSync(target);
    if (stat.isFile()) return sendFile(res, target, 200, req.method);
    if (stat.isDirectory()) {
      const dirIndex = join(target, 'index.html');
      if (existsSync(dirIndex) && withinRoot(root, dirIndex)) return sendFile(res, dirIndex, 200, req.method);
    }
  }

  const accept = String(req.headers.accept || '');
  const looksLikeAsset = decoded.startsWith('/_nuxt/') || decoded.startsWith('/assets/') || decoded === '/favicon.ico';
  const wantsHtml = accept === '' || accept === '*/*' || accept.includes('text/html');
  if (looksLikeAsset || !wantsHtml) {
    return sendText(res, 404, 'not-found');
  }
  const fallback = join(root, '200.html');
  if (existsSync(fallback)) return sendFile(res, fallback, 200, req.method);
  const index = join(root, 'index.html');
  if (existsSync(index)) return sendFile(res, index, 200, req.method);
  return sendText(res, 503, 'UI build incomplete. Run: npm run build:ui\n');
}

function validateApiRequest(req) {
  const host = String(req.headers.host || '');
  if (!LOCAL_HOST_RE.test(host)) return { status: 403, error: 'forbidden-host' };
  const origin = req.headers.origin;
  if (origin) {
    if (!LOCAL_ORIGIN_RE.test(String(origin))) return { status: 403, error: 'forbidden-origin' };
    const originHost = String(origin).replace(/^https?:\/\//i, '').toLowerCase();
    if (originHost !== host.toLowerCase()) return { status: 403, error: 'forbidden-origin' };
  }
  const fetchSite = req.headers['sec-fetch-site'];
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') return { status: 403, error: 'forbidden-cross-site' };
  const method = req.method;
  if ((method === 'POST' || method === 'PUT') && !String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    return { status: 415, error: 'unsupported-media-type' };
  }
  return null;
}

function expandHome(raw) {
  if (raw === '~') return os.homedir();
  if (raw.startsWith('~/')) return join(os.homedir(), raw.slice(2));
  return raw;
}

async function handleApi(req, res, parts) {
  const method = req.method;

  if (parts.length === 2 && parts[1] === 'health') {
    if (method !== 'GET') return sendJson(res, 405, { error: 'method-not-allowed' });
    return sendJson(res, 200, { ok: true, app: 'oh-my-sdd-ui', version: packageVersion(), pid: process.pid, port: req.socket.localPort });
  }

  if (parts.length === 2 && parts[1] === 'projects') {
    if (method === 'GET') {
      const projects = listProjects().map((p) => {
        try {
          return readProjectSummary(p);
        } catch {
          return { id: p.id, name: p.name, path: p.path, available: false, hasConstitution: false, specCount: 0, lastSeenAt: p.lastSeenAt };
        }
      });
      return sendJson(res, 200, { projects });
    }
    if (method === 'POST') {
      const parsed = await parseJsonBody(req, res);
      if (!parsed.ok) return;
      const body = parsed.body;
      if (!body || typeof body.path !== 'string' || !body.path.trim()) {
        return sendJson(res, 400, { error: 'path obrigatório' });
      }
      const rawPath = expandHome(body.path.trim());
      if (!isAbsolute(rawPath)) {
        return sendJson(res, 400, { error: 'path deve ser absoluto' });
      }
      const resolved = resolve(rawPath);
      const sddDir = join(resolved, '.oh-my-sdd');
      let validSdd = false;
      try {
        validSdd = lstatSync(sddDir).isDirectory();
      } catch {
        validSdd = false;
      }
      if (!validSdd) {
        return sendJson(res, 400, { error: 'path não contém .oh-my-sdd/' });
      }
      const project = upsertProject(resolved);
      return sendJson(res, 201, { project: readProjectSummary(project) });
    }
    return sendJson(res, 405, { error: 'method-not-allowed' });
  }

  if (parts.length === 3 && parts[1] === 'projects') {
    const id = decodeSegment(parts[2]);
    if (id === null) return sendJson(res, 400, { error: 'bad-request' });
    if (method === 'DELETE') {
      if (!removeProject(id)) return sendJson(res, 404, { error: 'projeto não encontrado' });
      return sendJson(res, 200, { ok: true });
    }
    if (method === 'GET') {
      const project = findProject(id);
      if (!project) return sendJson(res, 404, { error: 'projeto não encontrado' });
      try {
        return sendJson(res, 200, readProject(project));
      } catch {
        return sendJson(res, 200, {
          project: { id: project.id, name: project.name, path: project.path, available: false, hasConstitution: false, specCount: 0, lastSeenAt: project.lastSeenAt },
          constitution: { present: false, markdown: null },
          specs: [],
        });
      }
    }
    return sendJson(res, 405, { error: 'method-not-allowed' });
  }

  if (parts.length === 5 && parts[1] === 'projects' && parts[3] === 'specs') {
    if (method !== 'GET') return sendJson(res, 405, { error: 'method-not-allowed' });
    const id = decodeSegment(parts[2]);
    const slug = decodeSegment(parts[4]);
    if (id === null || slug === null) return sendJson(res, 400, { error: 'bad-request' });
    const project = findProject(id);
    if (!project) return sendJson(res, 404, { error: 'projeto não encontrado' });
    const spec = readSpec(project.path, slug);
    if (!spec) return sendJson(res, 404, { error: 'feature não encontrada' });
    return sendJson(res, 200, spec);
  }

  if (parts.length === 4 && parts[1] === 'projects' && parts[3] === 'review-config') {
    const id = decodeSegment(parts[2]);
    if (id === null) return sendJson(res, 400, { error: 'bad-request' });
    const project = findProject(id);
    if (!project) return sendJson(res, 404, { error: 'projeto não encontrado' });
    let sddPresent = false;
    try {
      sddPresent = lstatSync(join(project.path, '.oh-my-sdd')).isDirectory();
    } catch {
      sddPresent = false;
    }
    if (method === 'GET') {
      if (!sddPresent) return sendJson(res, 404, { error: 'projeto indisponível' });
      return sendJson(res, 200, readReviewConfig(project.path));
    }
    if (method === 'PUT') {
      if (!sddPresent) return sendJson(res, 404, { error: 'projeto indisponível' });
      const parsed = await parseJsonBody(req, res);
      if (!parsed.ok) return;
      const result = writeReviewConfig(project.path, parsed.body?.config);
      if (!result.ok) {
        return sendJson(res, result.writeError ? 500 : 400, { errors: result.errors });
      }
      return sendJson(res, 200, { config: result.config });
    }
    return sendJson(res, 405, { error: 'method-not-allowed' });
  }

  return sendJson(res, 404, { error: 'not-found' });
}

export function createUiServer({ publicDir } = {}) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const pathname = url.pathname;
      if (pathname === '/api' || pathname.startsWith('/api/')) {
        const invalid = validateApiRequest(req);
        if (invalid) return sendJson(res, invalid.status, { error: invalid.error });
        const parts = pathname.split('/').filter(Boolean);
        await handleApi(req, res, parts);
        return;
      }
      serveStatic(req, res, publicDir, pathname);
    } catch (err) {
      console.error('[oh-my-sdd ui]', err);
      if (res.headersSent) return res.destroy();
      sendJson(res, 500, { error: 'internal-error' });
    }
  });
}

export function startUiServer({ port = 4780, publicDir, host = '127.0.0.1' } = {}) {
  return new Promise((resolvePromise, reject) => {
    const server = createUiServer({ publicDir });
    server.once('error', reject);
    server.listen(port, host, () => {
      const actualPort = server.address().port;
      server.removeListener('error', reject);
      resolvePromise({ server, port: actualPort, url: `http://${host}:${actualPort}` });
    });
  });
}

export function defaultPublicDir() {
  return join(REPO_ROOT, 'ui', '.output', 'public');
}
