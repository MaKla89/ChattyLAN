import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFunction } from './helpers.mjs';

const chunkText = extractFunction('chunkText');
const docBlock = extractFunction('docBlock', { chunkText });
const lines = n => Array.from({ length: n }, (_, i) => `line ${i};`).join('\n');

test('docBlock: a long document is sent once, without repeated passages', () => {
  const text = lines(4000); // several chunks, below the budget
  const out = docBlock([{ name: 'a.txt', text }]);
  const sent = out.match(/line \d+;/g);
  assert.equal(sent.length, 4000);
  assert.equal(new Set(sent).size, 4000);
});

test('docBlock: documents beyond the budget are cut and marked', () => {
  const out = docBlock([{ name: 'a.txt', text: 'x'.repeat(100000) }, { name: 'b.txt', text: 'hello' }]);
  assert.match(out, /\[truncated: budget\]/);
  assert.match(out, /"b\.txt" . omitted/);
});
