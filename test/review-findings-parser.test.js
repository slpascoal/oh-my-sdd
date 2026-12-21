import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFindings } from '../lib/commands/review.js';

test('extractFindings captura bullets com severidade entre colchetes', () => {
  const text = [
    'Resumo geral do seat.',
    '- [Critical] lib/ui/server.js:12 — path traversal',
    '- [Important] lib/commands/ui.js:40 — falta timeout',
    '- [important] lib/x.js:1 — minúsculo',
    '* [Minor] docs/ui.md:3 — typo',
    '1. **[Critical]** outro problema',
    '[Important] linha sem bullet',
    'Minor cleanup applied.',
    '- Critical: lib/y.js:2 — sem colchete com bullet',
    'Important: note that this prose is not a finding',
    'Texto comum que não é finding.',
  ].join('\n');
  const findings = extractFindings(text);
  assert.deepEqual(findings, [
    '- [Critical] lib/ui/server.js:12 — path traversal',
    '- [Important] lib/commands/ui.js:40 — falta timeout',
    '- [important] lib/x.js:1 — minúsculo',
    '* [Minor] docs/ui.md:3 — typo',
    '1. **[Critical]** outro problema',
    '[Important] linha sem bullet',
    '- Critical: lib/y.js:2 — sem colchete com bullet',
  ]);
});
