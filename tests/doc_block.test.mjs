import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFunction } from './helpers.mjs';

const chunkText = extractFunction('chunkText');
const fmtSize = extractFunction('fmtSize');
const parseRange = extractFunction('parseRange');
const rangeLabel = extractFunction('rangeLabel');
const docParts = extractFunction('docParts', { fmtSize, parseRange, rangeLabel });
const docBlock = extractFunction('docBlock', { chunkText, docParts });
const lines = n => Array.from({ length: n }, (_, i) => `line ${i};`).join('\n');
const words = 'some words of a page '.repeat(140); // ~2,900 characters
const pdf = n => Array.from({ length: n }, (_, i) => `--- page ${i + 1} ---\n${words}\n`).join('');

test('docBlock: a long document is sent once, without repeated passages', () => {
  const text = lines(4000); // several chunks, below the budget
  const out = docBlock([{ name: 'a.txt', text }], 90000);
  const sent = out.match(/line \d+;/g);
  assert.equal(sent.length, 4000);
  assert.equal(new Set(sent).size, 4000);
});

test('docBlock: documents beyond the budget are cut and marked', () => {
  const out = docBlock([{ name: 'a.txt', text: 'x'.repeat(100000) }, { name: 'b.txt', text: 'hello' }], 90000);
  assert.match(out, /\[truncated: budget\]/);
  assert.match(out, /"b\.txt" . omitted/);
});

test('docParts: a 134-page PDF is sent in full when it fits, else the cut names the page', () => {
  const d = [{ name: 'a.pdf', text: pdf(134) }];
  const [all] = docParts(d, 500000);
  assert.equal(all.cut, '');
  assert.equal(all.text, d[0].text);
  const [some] = docParts(d, 90000);
  const last = [...some.text.matchAll(/--- page (\d+) ---/g)].at(-1)[1];
  assert.equal(some.cut, `sent up to page ${last} of 134`);
  assert.match(docBlock(d, 90000), /incomplete, sent up to page/);
});

test('docParts: only the chosen pages are sent', () => {
  const [p] = docParts([{ name: 'a.pdf', text: pdf(134), range: '3,100-134' }], 500000);
  const pages = [...p.text.matchAll(/--- page (\d+) ---/g)].map(m => +m[1]);
  assert.deepEqual(pages, [3, ...Array.from({ length: 35 }, (_, i) => 100 + i)]);
  assert.equal(p.cut, '');
  assert.match(p.note, /of 134$/);
});

test('docParts: digits count as whole tokens', () => {
  const [p] = docParts([{ name: 'a.txt', text: '1'.repeat(1000) }], 900);
  assert.equal(p.text.length, 300);
});

test('docBudget: follows the context length and only changes in steps', () => {
  const estTokens = extractFunction('estTokens');
  const budget = (ctx, msgTokens) => extractFunction('docBudget', {
    ATT: { docTokenBudget: 30000, docReserve: 16384 }, estTokens, settings: { systemPrompt: '' },
    modelLimit: () => ctx, nbSummaryTokens: () => 0, messageTokens: () => msgTokens,
  })({});
  assert.equal(budget(null, 5000), 90000); // unknown
  assert.equal(budget(131072, 0), (131072 - 16384) * 3);
  assert.equal(budget(131072, 8000), budget(131072, 0));
  assert.equal(budget(131072, 9000), (131072 - 2 * 16384) * 3);
  for (const ctx of [4096, 8192, 32768, 131072, 1048576])
    for (let used = 0; used < ctx * 0.6; used += 500)
      assert.ok(budget(ctx, used) / 3 + used < ctx, `${ctx} with ${used} used`);
});
