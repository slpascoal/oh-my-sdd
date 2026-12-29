import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const home = mkdtempSync(join(tmpdir(), 'oms-home-'));
process.env.HOME = home;
  process.env.USERPROFILE = home;

const projectDir = mkdtempSync(join(tmpdir(), 'oms-proj-'));
mkdirSync(join(projectDir, '.oh-my-sdd', 'config'), { recursive: true });
mkdirSync(join(projectDir, '.oh-my-sdd', 'specs', 'feat-a'), { recursive: true });
writeFileSync(join(projectDir, '.oh-my-sdd', 'constitution.md'), '# Constitution\n');
writeFileSync(join(projectDir, '.oh-my-sdd', 'specs', 'feat-a', 'spec.md'), '# Spec\n\n## 1. Intenção e Visão Geral\n\nPedido X.\n');

const publicDir = mkdtempSync(join(tmpdir(), 'oms-pub-'));
mkdirSync(join(publicDir, 'assets'), { recursive: true });
writeFileSync(join(publicDir, 'index.html'), '<!doctype html><div id="__nuxt"></div>INDEX');
writeFileSync(join(publicDir, '200.html'), 'SPA-FALLBACK');
writeFileSync(join(publicDir, 'assets', 'app.js'), 'console.log("ui")');

const { startUiServer } = await import('../lib/ui/server.js');
const srv = await startUiServer({ port: 0, publicDir });
const base = srv.url;

const json = async (res) => ({ status: res.status, body: await res.json().catch(() => null) });

test('health responde ok com versão e pid', async () => {
  const { status, body } = await json(await fetch(`${base}/api/health`));
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.port, srv.port);
  assert.equal(body.pid, process.pid);
  assert.equal(typeof body.version, 'string');
});

test('POST/GET/DELETE projetos e validação de path', async () => {
  const bad = await json(await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: '/tmp/nao-tem-sdd-xyz' }) }));
  assert.equal(bad.status, 400);

  const created = await json(await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: projectDir }) }));
  assert.equal(created.status, 201);
  const id = created.body.project.id;

  const list = await json(await fetch(`${base}/api/projects`));
  assert.equal(list.status, 200);
  assert.equal(list.body.projects.length, 1);
  assert.equal(list.body.projects[0].id, id);
  assert.equal(list.body.projects[0].specCount, 1);

  const detail = await json(await fetch(`${base}/api/projects/${id}`));
  assert.equal(detail.status, 200);
  assert.equal(detail.body.constitution.present, true);
  assert.equal(detail.body.specs.length, 1);

  const spec = await json(await fetch(`${base}/api/projects/${id}/specs/feat-a`));
  assert.equal(spec.status, 200);
  assert.match(spec.body.pedido, /Pedido X/);

  const missing = await json(await fetch(`${base}/api/projects/${id}/specs/nao-existe`));
  assert.equal(missing.status, 404);

  const del = await json(await fetch(`${base}/api/projects/${id}`, { method: 'DELETE' }));
  assert.equal(del.status, 200);
  const afterDel = await json(await fetch(`${base}/api/projects/${id}`));
  assert.equal(afterDel.status, 404);
});

test('review-config: ausente default, PUT inválido 400, PUT válido persiste', async () => {
  const created = await json(await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: projectDir }) }));
  const id = created.body.project.id;

  const initial = await json(await fetch(`${base}/api/projects/${id}/review-config`));
  assert.equal(initial.status, 200);
  assert.equal(initial.body.source, 'default');
  assert.equal(initial.body.config.enabled, false);

  const invalid = await json(await fetch(`${base}/api/projects/${id}/review-config`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ config: { enabled: true, alwaysRun: true, reviewers: [] } }),
  }));
  assert.equal(invalid.status, 400);
  assert.ok(Array.isArray(invalid.body.errors));

  const validCfg = { enabled: true, alwaysRun: true, reviewers: [{ model: 'm1', persona: 'code-reviewer' }], options: { maxParallel: 2, quorum: 'veto', grounding: true } };
  const put = await json(await fetch(`${base}/api/projects/${id}/review-config`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ config: validCfg }),
  }));
  assert.equal(put.status, 200);
  assert.equal(put.body.config.enabled, true);

  const read = await json(await fetch(`${base}/api/projects/${id}/review-config`));
  assert.equal(read.body.source, 'file');
  assert.equal(read.body.config.reviewers[0].model, 'm1');

  const disabledEmpty = { enabled: false, alwaysRun: false, reviewers: [], options: { maxParallel: 2, quorum: 'veto', grounding: true } };
  const putEmpty = await json(await fetch(`${base}/api/projects/${id}/review-config`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ config: disabledEmpty }),
  }));
  assert.equal(putEmpty.status, 200);
  const afterEmpty = await json(await fetch(`${base}/api/projects/${id}/review-config`));
  assert.equal(afterEmpty.body.source, 'file');
  assert.equal(afterEmpty.body.config.enabled, false);
  assert.deepEqual(afterEmpty.body.config.reviewers, []);
});

test('GET spec expõe metrics aditivo preservando campos atuais', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'oms-metrics-proj-'));
  mkdirSync(join(dir, '.oh-my-sdd', 'specs', 'feat-m'), { recursive: true });
  mkdirSync(join(dir, '.oh-my-sdd', 'runtime', 'sessions', 'archived'), { recursive: true });
  mkdirSync(join(dir, '.oh-my-sdd', 'runtime', 'review', 'feat-m'), { recursive: true });
  writeFileSync(join(dir, '.oh-my-sdd', 'specs', 'feat-m', 'spec.md'), '# Spec\n\n## 1. Intenção e Visão Geral\n\nPedido M.\n');
  writeFileSync(join(dir, '.oh-my-sdd', 'specs', 'feat-m', 'tasks.md'), '- [x] 1. a\n- [ ] 2. b\n');
  writeFileSync(join(dir, '.oh-my-sdd', 'runtime', 'sessions', 'archived', 'feat-m.json'), JSON.stringify({ slug: 'feat-m', status: 'done', startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:10:00Z' }));
  writeFileSync(join(dir, '.oh-my-sdd', 'runtime', 'review', 'feat-m', 'summary.json'), JSON.stringify({ verdict: 'APPROVE', startedAt: '2026-01-01T01:00:00Z', finishedAt: '2026-01-01T01:05:00Z', seats: [{ model: 'm1', persona: 'code-reviewer', status: 'valid', verdict: 'APPROVE', findings: [] }] }));
  writeFileSync(join(dir, '.oh-my-sdd', 'runtime', 'review', 'feat-m', 'REVIEW.md'), '# Review\n');
  const created = await json(await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: dir }) }));
  const id = created.body.project.id;
  const spec = await json(await fetch(`${base}/api/projects/${id}/specs/feat-m`));
  assert.equal(spec.status, 200);
  assert.match(spec.body.pedido, /Pedido M/);
  assert.equal(spec.body.metrics.session.present, true);
  assert.equal(spec.body.metrics.session.durationMs, 600000);
  assert.equal(spec.body.metrics.review.durationMs, 300000);
  assert.deepEqual(spec.body.metrics.tasks, { done: 1, total: 2, percent: 50 });
  assert.equal(spec.body.metrics.review.rounds, 1);
  const missing = await json(await fetch(`${base}/api/projects/${id}/specs/nao-existe`));
  assert.equal(missing.status, 404);
  await fetch(`${base}/api/projects/${id}`, { method: 'DELETE' });
});

test('traversal e método inválido são bloqueados', async () => {
  const t1 = await fetch(`${base}/api/projects/%2e%2e%2f%2e%2e%2fetc/passwd`);
  assert.equal(t1.status, 404);
  const created = await json(await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: projectDir }) }));
  const id = created.body.project.id;
  const t2 = await fetch(`${base}/api/projects/${id}/specs/..%2e%2e`);
  assert.equal(t2.status, 404);
  const t3 = await fetch(`${base}/assets/..%2f..%2fpackage.json`);
  assert.equal(t3.status, 404);
  const m = await fetch(`${base}/api/health`, { method: 'PATCH' });
  assert.equal(m.status, 405);
});

test('spa estática, fallback 200.html e 503 sem build', async () => {
  const root = await fetch(`${base}/`);
  assert.equal(root.status, 200);
  assert.match(await root.text(), /INDEX/);
  const deep = await fetch(`${base}/projects/abc/review`);
  assert.equal(deep.status, 200);
  assert.equal(await deep.text(), 'SPA-FALLBACK');
  const dotted = await fetch(`${base}/projects/abc/specs/v1.2`);
  assert.equal(dotted.status, 200);
  assert.equal(await dotted.text(), 'SPA-FALLBACK');
  const dockerExt = await fetch(`${base}/projects/abc/specs/config.json`);
  assert.equal(dockerExt.status, 200);
  assert.equal(await dockerExt.text(), 'SPA-FALLBACK');
  const asset = await fetch(`${base}/assets/app.js`);
  assert.equal(asset.status, 200);
  assert.match(await asset.text(), /console\.log/);

  const emptySrv = await startUiServer({ port: 0, publicDir: join(publicDir, 'nao-existe') });
  const r = await fetch(`${emptySrv.url}/`);
  assert.equal(r.status, 503);
  const body = await r.text();
  assert.match(body, /build/i);
  await new Promise((res) => { emptySrv.server.closeAllConnections?.(); emptySrv.server.close(res); });
});


test('health expõe marcador do app e rejeita Host/Origin/Content-Type estranhos', async () => {
  const { request } = await import('node:http');
  const h = await json(await fetch(`${base}/api/health`));
  assert.equal(h.body.app, 'oh-my-sdd-ui');

  const raw = (opts, body) => new Promise((resolvePromise) => {
    const req = request({ host: '127.0.0.1', port: srv.port, path: opts.path || '/api/health', method: opts.method || 'GET', headers: opts.headers || {} }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolvePromise({ status: res.statusCode, body: data }));
    });
    req.on('error', () => resolvePromise({ status: 0 }));
    if (body) req.write(body);
    req.end();
  });

  const evilHost = await raw({ headers: { host: 'evil.example' } });
  assert.equal(evilHost.status, 403);
  const evilOrigin = await raw({ headers: { origin: 'http://evil.example' } });
  assert.equal(evilOrigin.status, 403);
  const otherPort = await raw({ headers: { origin: 'http://127.0.0.1:9999' } });
  assert.equal(otherPort.status, 403);
  const sameOrigin = await raw({ headers: { origin: `http://127.0.0.1:${srv.port}` } });
  assert.equal(sameOrigin.status, 200);
  const textPlain = await raw({ path: '/api/projects', method: 'POST', headers: { 'content-type': 'text/plain' } }, JSON.stringify({ path: projectDir }));
  assert.equal(textPlain.status, 415);
  const crossSite = await raw({ headers: { 'sec-fetch-site': 'cross-site' } });
  assert.equal(crossSite.status, 403);
});

test('POST /api/projects valida JSON, path absoluto, ~ e size limit', async () => {
  const bad = await json(await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{broken' }));
  assert.equal(bad.status, 400);
  const rel = await json(await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: 'relative/dir' }) }));
  assert.equal(rel.status, 400);
  const big = await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: 'x'.repeat(2 * 1024 * 1024) }) });
  assert.equal(big.status, 413);
  assert.equal((await big.json()).error, 'body-too-large');

  const homeProj = join(home, 'proj-til');
  mkdirSync(join(homeProj, '.oh-my-sdd', 'specs'), { recursive: true });
  mkdirSync(join(homeProj, '.oh-my-sdd'), { recursive: true });
  const tilde = await json(await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: '~/proj-til' }) }));
  assert.equal(tilde.status, 201);
  await fetch(`${base}/api/projects/${tilde.body.project.id}`, { method: 'DELETE' });
});

test('GET /api/projects isola falha de projeto ilegível', async (t) => {
  if (process.getuid?.() === 0) { t.skip('teste de permissão não roda como root'); return; }
  const { chmodSync } = await import('node:fs');
  const broken = mkdtempSync(join(tmpdir(), 'oms-broken-'));
  const specsDir = join(broken, '.oh-my-sdd', 'specs');
  mkdirSync(specsDir, { recursive: true });
  const created = await json(await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: broken }) }));
  assert.equal(created.status, 201);
  chmodSync(specsDir, 0o000);
  try {
    const list = await json(await fetch(`${base}/api/projects`));
    assert.equal(list.status, 200);
    const entry = list.body.projects.find((p) => p.id === created.body.project.id);
    assert.ok(entry);
    assert.equal(entry.available, true);
    assert.equal(entry.specCount, 0);
  } finally {
    chmodSync(specsDir, 0o755);
  }
  await fetch(`${base}/api/projects/${created.body.project.id}`, { method: 'DELETE' });
});

test('estático não segue symlink para fora do publicDir', async () => {
  const outside = mkdtempSync(join(tmpdir(), 'oms-secret-'));
  writeFileSync(join(outside, 'secret.txt'), 'TOP-SECRET-CONTENT');
  const { symlinkSync } = await import('node:fs');
  try {
    symlinkSync(join(outside, 'secret.txt'), join(publicDir, 'leak.txt'));
  } catch { /* symlink unsupported */ }
  const { lstatSync } = await import('node:fs');
  assert.equal(lstatSync(join(publicDir, 'leak.txt')).isSymbolicLink(), true);
  const res = await fetch(`${base}/leak.txt`);
  assert.equal(res.status, 404);
  const body = await res.text();
  assert.equal(body.includes('TOP-SECRET-CONTENT'), false);
});



test('asset ausente retorna 404 e DELETE id inexistente retorna 404', async () => {
  const asset = await fetch(`${base}/assets/missing.js`);
  assert.equal(asset.status, 404);
  const del = await fetch(`${base}/api/projects/nao-existe`, { method: 'DELETE' });
  assert.equal(del.status, 404);
  const putNoConfig = await fetch(`${base}/api/projects/nao-existe/review-config`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(putNoConfig.status, 404);
});



test('PUT review-config em projeto cujo .oh-my-sdd sumiu retorna 404 sem recriar pasta', async () => {
  const { rmSync, existsSync } = await import('node:fs');
  const gone = mkdtempSync(join(tmpdir(), 'oms-gone-'));
  mkdirSync(join(gone, '.oh-my-sdd'), { recursive: true });
  const created = await json(await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: gone }) }));
  const id = created.body.project.id;
  rmSync(join(gone, '.oh-my-sdd'), { recursive: true, force: true });
  const put = await fetch(`${base}/api/projects/${id}/review-config`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ config: { enabled: false, alwaysRun: false, reviewers: [] } }),
  });
  assert.equal(put.status, 404);
  assert.equal(existsSync(join(gone, '.oh-my-sdd')), false);
  await fetch(`${base}/api/projects/${id}`, { method: 'DELETE' });
});

test('cleanup', async () => {
  await new Promise((r) => { srv.server.closeAllConnections?.(); srv.server.close(r); });
});
