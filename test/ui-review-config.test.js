import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

function projectDir() {
  const dir = mkdtempSync(join(tmpdir(), 'oms-proj-'));
  mkdirSync(join(dir, '.oh-my-sdd', 'config'), { recursive: true });
  return dir;
}

const VALID = {
  enabled: true,
  alwaysRun: true,
  reviewers: [
    { model: 'm1', persona: 'code-reviewer' },
    { model: 'm2', persona: 'security-auditor' },
  ],
  options: { maxParallel: 4, quorum: 'veto', grounding: true },
};

test('ausente retorna default desabilitado sem criar arquivo', async () => {
  const dir = projectDir();
  const { readReviewConfig } = await import('../lib/ui/review-config.js');
  const res = readReviewConfig(dir);
  assert.equal(res.source, 'default');
  assert.equal(res.invalid, false);
  assert.equal(res.config.enabled, false);
  assert.deepEqual(res.config.reviewers, []);
  assert.equal(existsSync(join(dir, '.oh-my-sdd', 'config', 'review.json')), false);
});

test('JSON inválido retorna default com invalid=true', async () => {
  const dir = projectDir();
  writeFileSync(join(dir, '.oh-my-sdd', 'config', 'review.json'), '{broken');
  const { readReviewConfig } = await import('../lib/ui/review-config.js');
  const res = readReviewConfig(dir);
  assert.equal(res.source, 'default');
  assert.equal(res.invalid, true);
  assert.equal(res.config.enabled, false);
});

test('arquivo válido é lido com source=file', async () => {
  const dir = projectDir();
  writeFileSync(join(dir, '.oh-my-sdd', 'config', 'review.json'), JSON.stringify(VALID));
  const { readReviewConfig } = await import('../lib/ui/review-config.js');
  const res = readReviewConfig(dir);
  assert.equal(res.source, 'file');
  assert.equal(res.invalid, false);
  assert.equal(res.config.enabled, true);
  assert.equal(res.config.reviewers.length, 2);
  assert.equal(res.config.options.maxParallel, 4);
});

test('schema de erro: enabled:true sem revisores', async () => {
  const { validateReviewConfig, PERSONAS } = await import('../lib/ui/review-config.js');
  assert.equal(PERSONAS.includes('code-reviewer'), true);
  const res = validateReviewConfig({ enabled: true, alwaysRun: true, reviewers: [] });
  assert.equal(res.ok, false);
  assert.ok(res.errors.length > 0);
});

test('schema de erro: tipos e limites inválidos', async () => {
  const { validateReviewConfig } = await import('../lib/ui/review-config.js');
  assert.equal(validateReviewConfig({ enabled: 'yes', alwaysRun: true, reviewers: [] }).ok, false);
  assert.equal(validateReviewConfig({ enabled: false, alwaysRun: 'no', reviewers: [] }).ok, false);
  assert.equal(validateReviewConfig({ ...VALID, reviewers: [{ model: 'm', persona: 'hacker' }] }).ok, false);
  assert.equal(validateReviewConfig({ ...VALID, reviewers: [{ model: '', persona: 'code-reviewer' }] }).ok, false);
  assert.equal(validateReviewConfig({ ...VALID, options: { ...VALID.options, maxParallel: 0 } }).ok, false);
  assert.equal(validateReviewConfig({ ...VALID, options: { ...VALID.options, maxParallel: 9 } }).ok, false);
  assert.equal(validateReviewConfig({ ...VALID, options: { ...VALID.options, maxParallel: 2.5 } }).ok, false);
  assert.equal(validateReviewConfig({ ...VALID, options: { ...VALID.options, quorum: 'majority' } }).ok, false);
  assert.equal(validateReviewConfig({ ...VALID, options: { ...VALID.options, grounding: 'yes' } }).ok, false);
});

test('writeReviewConfig grava atômico preservando campos desconhecidos', async () => {
  const dir = projectDir();
  const file = join(dir, '.oh-my-sdd', 'config', 'review.json');
  writeFileSync(file, JSON.stringify({ ...VALID, chair: 'claude-glm-5.4', options: { ...VALID.options, extra: 1 } }));
  const { writeReviewConfig } = await import('../lib/ui/review-config.js');
  const res = writeReviewConfig(dir, { ...VALID, enabled: false });
  assert.equal(res.ok, true);
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(raw.enabled, false);
  assert.equal(raw.chair, 'claude-glm-5.4');
  assert.equal(raw.options.extra, 1);
  assert.equal(raw.options.maxParallel, 4);
});

test('writeReviewConfig rejeita inválido sem corromper arquivo', async () => {
  const dir = projectDir();
  const file = join(dir, '.oh-my-sdd', 'config', 'review.json');
  writeFileSync(file, JSON.stringify(VALID));
  const { writeReviewConfig } = await import('../lib/ui/review-config.js');
  const res = writeReviewConfig(dir, { enabled: true, alwaysRun: true, reviewers: [] });
  assert.equal(res.ok, false);
  assert.ok(res.errors.length > 0);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), VALID);
});

test('round-trip: escrita da UI lida pelo CLI review config --json', async () => {
  const dir = projectDir();
  const { writeReviewConfig } = await import('../lib/ui/review-config.js');
  const res = writeReviewConfig(dir, VALID);
  assert.equal(res.ok, true);
  const bin = resolve('bin/oh-my-sdd.js');
  const out = spawnSync(process.execPath, [bin, 'review', 'config', '--json'], { cwd: dir, encoding: 'utf8' });
  const parsed = JSON.parse(out.stdout);
  assert.equal(parsed.reason, 'enabled');
  assert.deepEqual(parsed.cfg, VALID);
});

test('arquivo com JSON válido mas schema inválido vira default invalid=true', async () => {
  const dir = projectDir();
  writeFileSync(join(dir, '.oh-my-sdd', 'config', 'review.json'), JSON.stringify({ enabled: true, alwaysRun: true, reviewers: [] }));
  const { readReviewConfig } = await import('../lib/ui/review-config.js');
  const res = readReviewConfig(dir);
  assert.equal(res.source, 'default');
  assert.equal(res.invalid, true);
  assert.equal(res.config.enabled, false);
  assert.deepEqual(res.config.reviewers, []);
});

test('readReviewConfig normaliza model com espaços', async () => {
  const dir = projectDir();
  writeFileSync(join(dir, '.oh-my-sdd', 'config', 'review.json'), JSON.stringify({ ...VALID, reviewers: [{ model: ' m1 ', persona: 'code-reviewer' }] }));
  const { readReviewConfig } = await import('../lib/ui/review-config.js');
  const res = readReviewConfig(dir);
  assert.equal(res.config.reviewers[0].model, 'm1');
});

test('model vazio é permitido quando enabled=false (linha em branco no form)', async () => {
  const { validateReviewConfig } = await import('../lib/ui/review-config.js');
  const res = validateReviewConfig({ enabled: false, alwaysRun: false, reviewers: [{ model: '', persona: 'code-reviewer' }] });
  assert.equal(res.ok, true);
  assert.deepEqual(res.config.reviewers, []);
});

test('falha de escrita preserva arquivo e remove tmp', async (t) => {
  if (process.getuid?.() === 0) { t.skip('teste de permissão não roda como root'); return; }
  const { chmodSync, readdirSync } = await import('node:fs');
  const dir = projectDir();
  const cfgDir = join(dir, '.oh-my-sdd', 'config');
  const file = join(cfgDir, 'review.json');
  writeFileSync(file, JSON.stringify(VALID));
  chmodSync(cfgDir, 0o555);
  try {
    const { writeReviewConfig } = await import('../lib/ui/review-config.js');
    const res = writeReviewConfig(dir, { ...VALID, enabled: false });
    assert.equal(res.ok, false);
    assert.equal(res.writeError, true);
    assert.ok(res.errors.length > 0);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), VALID);
    assert.equal(readdirSync(cfgDir).filter((f) => f.endsWith('.tmp')).length, 0);
  } finally {
    chmodSync(cfgDir, 0o755);
  }
});

test('writeReviewConfig recusa projeto sem .oh-my-sdd sem recriar pasta', async () => {
  const { rmSync, existsSync } = await import('node:fs');
  const dir = projectDir();
  rmSync(join(dir, '.oh-my-sdd'), { recursive: true, force: true });
  const { writeReviewConfig } = await import('../lib/ui/review-config.js');
  const res = writeReviewConfig(dir, VALID);
  assert.equal(res.ok, false);
  assert.equal(res.writeError, true);
  assert.equal(existsSync(join(dir, '.oh-my-sdd')), false);
});

test('gravações concorrentes em review.json não corrompem nem deixam tmp/lock', async () => {
  const { spawn } = await import('node:child_process');
  const { resolve } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { readdirSync } = await import('node:fs');
  const dir = projectDir();
  const cfgAbs = resolve(fileURLToPath(new URL('../lib/ui/review-config.js', import.meta.url)));
  const code = `import { writeReviewConfig } from '${cfgAbs}'; const dir = process.argv[1]; const mp = Number(process.argv[2]); for (let i = 0; i < 6; i++) writeReviewConfig(dir, { enabled: true, alwaysRun: true, reviewers: [{ model: 'm' + mp, persona: 'code-reviewer' }], options: { maxParallel: mp, quorum: 'veto', grounding: true } });`;
  const run = (mp) => new Promise((res) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', code, dir, String(mp)], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (status) => res({ status, err }));
  });
  const [a, b] = await Promise.all([run(2), run(6)]);
  assert.equal(a.status, 0, a.err);
  assert.equal(b.status, 0, b.err);
  const parsed = JSON.parse(readFileSync(join(dir, '.oh-my-sdd', 'config', 'review.json'), 'utf8'));
  assert.equal(parsed.enabled, true);
  assert.ok([2, 6].includes(parsed.options.maxParallel));
  const leftovers = readdirSync(join(dir, '.oh-my-sdd', 'config')).filter((f) => f.endsWith('.tmp') || f.endsWith('.lock'));
  assert.deepEqual(leftovers, []);
});

test('revisores duplicados (model + persona) são rejeitados', async () => {
  const { validateReviewConfig } = await import('../lib/ui/review-config.js');
  const cfg = { ...VALID, reviewers: [{ model: 'm1', persona: 'code-reviewer' }, { model: 'm1', persona: 'code-reviewer' }] };
  const res = validateReviewConfig(cfg);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('duplicado')));
  const diffPersona = validateReviewConfig({ ...VALID, reviewers: [{ model: 'm1', persona: 'code-reviewer' }, { model: 'm1', persona: 'test-engineer' }] });
  assert.equal(diffPersona.ok, true);
});

test('options não-objeto é rejeitado (400), inclusive string/array', async () => {
  const { validateReviewConfig } = await import('../lib/ui/review-config.js');
  for (const bad of ['garbage', [], 42, null]) {
    const res = validateReviewConfig({ ...VALID, options: bad });
    assert.equal(res.ok, false, `options=${JSON.stringify(bad)} deveria falhar`);
    assert.ok(res.errors.some((e) => e.includes('options')));
  }
});

test('gravar sobre review.json corrompido cria backup .bak antes de substituir', async () => {
  const dir = projectDir();
  const file = join(dir, '.oh-my-sdd', 'config', 'review.json');
  writeFileSync(file, '{corrupt');
  const { writeReviewConfig } = await import('../lib/ui/review-config.js');
  const res = writeReviewConfig(dir, VALID);
  assert.equal(res.ok, true);
  assert.equal(readFileSync(`${file}.bak`, 'utf8'), '{corrupt');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).enabled, true);
});

test('gravar sobre review.json com schema inválido também preserva .bak', async () => {
  const dir = projectDir();
  const file = join(dir, '.oh-my-sdd', 'config', 'review.json');
  const original = JSON.stringify({ enabled: true, alwaysRun: true, reviewers: [] });
  writeFileSync(file, original);
  const { writeReviewConfig } = await import('../lib/ui/review-config.js');
  const res = writeReviewConfig(dir, VALID);
  assert.equal(res.ok, true);
  assert.equal(readFileSync(`${file}.bak`, 'utf8'), original);
});
