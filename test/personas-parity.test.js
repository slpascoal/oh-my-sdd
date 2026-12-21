import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PERSONAS } from '../lib/ui/review-config.js';

test('lista de personas é idêntica entre review.js, review-config.js e ReviewConfigForm.vue', () => {
  const reviewSrc = readFileSync(fileURLToPath(new URL('../lib/commands/review.js', import.meta.url)), 'utf8');
  const reviewBlock = reviewSrc.match(/const PERSONAS = \{([\s\S]*?)\n\};/);
  assert.ok(reviewBlock, 'PERSONAS não encontrado em review.js');
  const fromReview = [...reviewBlock[1].matchAll(/^\s*'([a-z-]+)':/gm)].map((m) => m[1]).sort();

  const formSrc = readFileSync(fileURLToPath(new URL('../ui/app/components/ReviewConfigForm.vue', import.meta.url)), 'utf8');
  const formBlock = formSrc.match(/const PERSONAS = \[([\s\S]*?)\]/);
  assert.ok(formBlock, 'PERSONAS não encontrado em ReviewConfigForm.vue');
  const fromForm = [...formBlock[1].matchAll(/'([a-z-]+)'/g)].map((m) => m[1]).sort();

  assert.deepEqual([...PERSONAS].sort(), fromReview);
  assert.deepEqual(fromForm, fromReview);
});
