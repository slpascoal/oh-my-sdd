import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const modUrl = new URL('../ui/app/utils/markdown.js', import.meta.url).href;
const isOldNode = Number(process.versions.node.split('.')[0]) < 22;

test('renderMarkdown sanitiza script/onerror e bloqueia imagens externas', async (t) => {
  const probe = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(modUrl)})`], { encoding: 'utf8', timeout: 20000 });
  if (probe.status !== 0) {
    const err = probe.stderr || '';
    if (err.includes('ERR_MODULE_NOT_FOUND')) {
      t.skip('ui/node_modules ausente (rode "npm --prefix ui install")');
      return;
    }
    if (isOldNode && err.includes('ERR_REQUIRE_ESM')) {
      t.skip('isomorphic-dompurify/jsdom exige Node 22+ (rodar com Node 22)');
      return;
    }
    assert.fail(`import de markdown falhou em runtime suportado: ${err.split('\n')[0]}`);
  }
  const { renderMarkdown } = await import('../ui/app/utils/markdown.js');
  const html = renderMarkdown('Texto <script>window.__xss=1</script> <img src=x onerror="window.__xss=2"> **fim**');
  assert.equal(html.includes('<script'), false);
  assert.equal(html.includes('onerror'), false);
  assert.equal(html.includes('<strong>fim</strong>'), true);
  const ext = renderMarkdown('![x](https://evil.example/t.png) <img src="/local.png">');
  assert.equal(ext.includes('evil.example'), false);
  assert.equal(ext.includes('/local.png'), true);
});
