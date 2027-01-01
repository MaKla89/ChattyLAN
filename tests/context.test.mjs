import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractConst, extractFunction } from './helpers.mjs';

const modelCtx = extractFunction('modelCtx');
const lmStudioModel = extractFunction('lmStudioModel');
const ctxFromLmStudio = extractFunction('ctxFromLmStudio', { lmStudioModel });
const ctxFromOllama = extractFunction('ctxFromOllama');
const estTokens = extractFunction('estTokens');
const takeBlocks = extractFunction('takeBlocks', { estTokens });

test('context length from the list of models, by the names servers use', () => {
  assert.equal(modelCtx({ meta: { n_ctx: 32768, n_ctx_train: 262144 } }), 32768); // llama.cpp
  assert.equal(modelCtx({ max_model_len: 40960 }), 40960); // vLLM
  assert.equal(modelCtx({ context_length: 8192 }), 8192);
  assert.equal(modelCtx({ meta: { context_length: 4096 } }), 4096);
  for (const m of [{}, { meta: null }, { meta: { n_ctx_train: 262144 } }, { max_model_len: '9' }, { context_length: 0 }])
    assert.equal(modelCtx(m), null);
});

test('LM Studio: the loaded length counts, not the maximum', () => {
  const inst = (id, n) => ({ id, config: { context_length: n } });
  const j = { models: [{ key: 'a', max_context_length: 262144, loaded_instances: [inst('a', 8192), inst('a:2', 4096)] }, { key: 'b', max_context_length: 131072, loaded_instances: [] }] };
  assert.equal(ctxFromLmStudio(j, 'A'), 8192);
  assert.equal(ctxFromLmStudio(j, 'a:2'), 4096);
  assert.equal(ctxFromLmStudio(j, 'b'), null);
  assert.equal(ctxFromLmStudio(j, 'c'), null);
});

test('Ollama: only the running model, with or without its tag', () => {
  const j = { models: [{ model: 'qwen3.8:27b', context_length: 32768 }, { model: 'gemma4:latest', context_length: 4096 }] };
  assert.equal(ctxFromOllama(j, 'qwen3.8:27b'), 32768);
  assert.equal(ctxFromOllama(j, 'gemma4'), 4096);
  assert.equal(ctxFromOllama(j, 'qwen3.8'), null);
});

test('the context size setting only accepts usable numbers', () => {
  const clean = extractConst('cleanContext');
  assert.equal(clean('32768'), 32768);
  for (const v of ['', undefined, null, 'x', '12', -5, 1e12]) assert.equal(clean(v), 0);
});

test('system prompt, notebook summary and documents are one system message', () => {
  const build = extractFunction('buildMessages', {
    settings: { systemPrompt: ' Be brief. ' }, notebooks: [{ id: 'n', title: 'N', summary: 'SUMMARY' }],
    PROMPTS: { notebookInjection: (t, w, d, s) => s }, fmtDate: () => '', docBudget: () => 1000,
    docBlock: () => 'DOCS', dayMarks: t => t.map(() => ''), msgTimes: c => c.messages.map(() => 0),
  });
  const messages = [{ role: 'user', content: 'hi' }];
  assert.deepEqual(build({ notebookId: 'n', docs: [{}], messages }),
    [{ role: 'system', content: 'Be brief.\n\nSUMMARY\n\nDOCS' }, { role: 'user', content: 'hi' }]);
});

test('takeBlocks: every chat is read once, in rounds that fit', () => {
  const blocks = Array.from({ length: 25 }, (_, i) => `#${i} ` + 'x'.repeat(900));
  const seen = [];
  for (let at = 0; at < blocks.length;) {
    const { text, end } = takeBlocks(blocks, at, 1000);
    assert.ok(estTokens(text) <= 1000 && end > at);
    seen.push(...text.match(/#\d+/g));
    at = end;
  }
  assert.deepEqual(seen, blocks.map((_, i) => '#' + i));
  const { text, end } = takeBlocks(['y'.repeat(9000), 'z'], 0, 1000);
  assert.equal(end, 1);
  assert.match(text, /\[truncated\]$/);
});

test('a notebook summary is only accepted when it is complete', async () => {
  const run = (...lines) => extractFunction('nbCompletion', {
    settings: {}, normalizeBase: () => '', authHeaders: () => ({}), fetchWithRetry: async () => new Response(lines.join('\n')),
  }).call(null, [], () => {});
  const part = (content, finish_reason = null) => 'data: ' + JSON.stringify({ choices: [{ delta: { content }, finish_reason }] });
  assert.equal(await run(part('a'), part('b'), 'data: [DONE]'), 'ab');
  assert.equal(await run(part('a', 'stop')), 'a');
  await assert.rejects(run(part('a'), 'data: {"error":{"message":"out of memory"}}', 'data: [DONE]'), /out of memory/);
  await assert.rejects(run(part('a', 'length'), 'data: [DONE]'), /cut off/);
  await assert.rejects(run(part('a')), /connection ended/);
  await assert.rejects(run('data: [DONE]'), /empty answer/);
});
