import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

test('review run envia prompt grande via stdin sem E2BIG (argv não carrega o prompt)', () => {
  const root = mkdtempSync(join(tmpdir(), 'oms-review-'));
  const binDir = join(root, 'bin');
  mkdirSync(binDir, { recursive: true });
  const stdinLog = join(root, 'stdin.txt');
  const argsLog = join(root, 'args.json');

  const stub = join(binDir, 'claude');
  writeFileSync(
    stub,
    `#!/bin/sh\ncat > "${stdinLog}"\nnode -e 'require("fs").writeFileSync(process.argv[1], JSON.stringify(process.argv.slice(2)))' "${argsLog}" "$@"\necho "No findings."\necho "VERDICT: APPROVE"\n`
  );
  chmodSync(stub, 0o755);

  const project = join(root, 'project');
  mkdirSync(join(project, '.oh-my-sdd', 'specs', 'big'), { recursive: true });
  mkdirSync(join(project, '.oh-my-sdd', 'config'), { recursive: true });
  writeFileSync(join(project, '.oh-my-sdd', 'specs', 'big', 'spec.md'), `# Spec\n\n${'x'.repeat(200000)}\n`);
  writeFileSync(join(project, '.oh-my-sdd', 'specs', 'big', 'tasks.md'), '- [x] 1. done\n');
  writeFileSync(
    join(project, '.oh-my-sdd', 'config', 'review.json'),
    JSON.stringify({
      enabled: true,
      alwaysRun: true,
      reviewers: [{ model: 'stub-model', persona: 'code-reviewer' }],
      options: { maxParallel: 1, quorum: 'veto', grounding: true },
    })
  );

  const bin = resolve('bin/oh-my-sdd.js');
  const out = spawnSync(process.execPath, [bin, 'review', 'run', 'big', '--json'], {
    cwd: project,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${binDir}:${process.env.PATH}` },
    timeout: 60000,
  });

  assert.equal(out.status, 0, `esperava exit 0, stderr/stdout: ${out.stderr}\n${out.stdout}`);
  const summary = JSON.parse(out.stdout);
  assert.equal(summary.verdict, 'APPROVE');
  assert.equal(summary.seats[0].status, 'valid');
  assert.equal(existsSync(stdinLog), true);
  assert.ok(readFileSync(stdinLog, 'utf8').length > 200000, 'prompt deve chegar via stdin');
  const args = JSON.parse(readFileSync(argsLog, 'utf8'));
  assert.ok(args.every((a) => a.length < 1000), 'nenhum argumento deve carregar o prompt');
});
