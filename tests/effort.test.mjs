import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractConst, extractFunction } from './helpers.mjs';

const EFFORT_LABELS = extractConst('EFFORT_LABELS');
const effortDocs = extractFunction('effortDocs', { EFFORT_DOCS: extractConst('EFFORT_DOCS') });
const effortName = extractConst('effortName');
const effortList = extractFunction('effortList', { EFFORT_LABELS, effortName });
const llama = extractFunction('effortFromLlama', { effortList, effortName });
const lmStudio = extractFunction('effortFromLmStudio', { effortList, effortName, lmStudioModel: extractFunction('lmStudioModel') });
const ollama = extractFunction('effortFromOllama', { effortList, effortName });
const fromList = extractFunction('effortFromList', { effortList, effortName });
const serverFromList = extractFunction('serverFromList');
const params = extractFunction('effortParams');
const effortHint = extractFunction('effortHint', { EFFORT_LABELS, aboutEffort: extractConst('aboutEffort') });

test('documented levels are found by the names servers use', () => {
  const cases = {
    'off,low,medium,xhigh': ['Qwen/Qwen3.8-27B', 'qwen3.8:27b', 'unsloth/Qwen3.8-27B-GGUF:Q4_K_M'],
    'off,low,high,xhigh': ['qwen/qwen4-35b-a3b', 'qwen4:35b', 'ggml-org/Qwen4-35B-A3B-GGUF:Q6_K'],
    'off,on': ['google/gemma-4-26b-a4b', 'gemma4:12b', 'gemma-4-E4B-it-Q4_K_M.gguf'],
    'low,high,max': ['mistralai/mistral-5-nano-preview', 'mistralai/NemoChonk-Nano-95B-A7B-Preview', 'mistral-5-0-nano'],
    'low,medium,high,xhigh': ['meta/muse-glimmer-1.5', 'meta-models/Muse-Glimmer-1.5-30B', 'glimmer_1_5'],
  };
  for (const [levels, ids] of Object.entries(cases)) for (const id of ids) assert.equal(String(effortDocs(id)), levels, id);
  for (const id of ['qwen3-8b', 'qwen3.6-27b', 'qwen-4b', 'gemma-3-4b-it', 'mistral-small-4', 'muse-glimmer-30b', 'llama', ''])
    assert.equal(effortDocs(id), null, id);
});

test('llama.cpp: documented levels minus refused ones, else what the template tells apart', () => {
  const caps = (has, no = []) => ({ chat_template: 'reasoning_effort enable_thinking', chat_template_caps: { reasoning_effort_levels: has, reasoning_effort_rejected: no } });
  // xhigh equals the template's fallback, so llama.cpp leaves it out
  assert.deepEqual(llama(caps(['low', 'medium']), effortDocs('qwen3.8')).levels, ['off', 'low', 'medium', 'xhigh']);
  assert.deepEqual(llama(caps(['low', 'high'], ['minimal', 'max']), effortDocs('mistral-5-nano')).levels, ['low', 'high']);
  assert.deepEqual(llama(caps(['high', 'max']), null).levels, ['off', 'high', 'max']);
  assert.deepEqual(llama({ chat_template: 'if enable_thinking', chat_template_caps: {} }, null).levels, ['off', 'on']);
  assert.deepEqual(llama({ chat_template: 'plain' }, null).levels, []);
  assert.equal(llama({ chat_template: 'reasoning_effort' }, null), null); // a version that doesn't list levels
});

test('LM Studio and Ollama report levels per model', () => {
  const lm = { models: [{ key: 'a/b', variants: ['a/b@q4'], loaded_instances: [{ id: 'mine' }], capabilities: { reasoning: { allowed_options: ['off', 'on'], default: 'on' } } }, { key: 'c', capabilities: {} }] };
  assert.deepEqual(lmStudio(lm, 'mine'), { levels: ['off', 'on'], def: 'on' });
  assert.deepEqual(lmStudio(lm, 'a/b@q4').levels, ['off', 'on']);
  assert.equal(lmStudio(lm, 'c'), null);
  assert.deepEqual(ollama({ thinking: { values: [false, 'max', 'low', 'off', true] } }).levels, ['off', 'low', 'max']);
  assert.deepEqual(ollama({ thinking: { values: [true, false] } }).levels, ['off', 'on']);
  assert.deepEqual(ollama({ capabilities: ['completion'] }).levels, []);
  assert.equal(ollama({ capabilities: ['thinking'] }), null);
});

test('Basalt, Strata and Unsloth Studio say it in the list of models', () => {
  const basalt = { reasoning: { supported_efforts: ['xhigh', 'medium', 'low', 'none'], default_effort: 'xhigh' } };
  assert.deepEqual(fromList(basalt), { levels: ['off', 'low', 'medium', 'xhigh'], def: 'xhigh' });
  assert.deepEqual(fromList({ reasoning_efforts: ['none', 'high'] }), { levels: ['off', 'high'] });
  const un = more => fromList({ capabilities: { reasoning: true, ...more } }).levels;
  assert.deepEqual(un({ reasoning_style: 'enable_thinking' }), ['off', 'on']);
  assert.deepEqual(un({ reasoning_style: 'enable_thinking_effort', reasoning_effort_levels: ['high', 'max'] }), ['off', 'high', 'max']);
  assert.deepEqual(un({ reasoning_style: 'reasoning_effort', reasoning_effort_levels: ['low', 'high'] }), ['low', 'high']);
  assert.deepEqual(un({ reasoning_style: 'enable_thinking', reasoning_always_on: true }), ['on']); // no choice, so hidden
  assert.deepEqual(fromList({ capabilities: { reasoning: false } }).levels, []);
  for (const m of [{}, { reasoning: true }, { capabilities: ['completion'] }, { reasoning_efforts: null }]) assert.equal(fromList(m), null);

  assert.equal(serverFromList([basalt]), 'basalt');
  assert.equal(serverFromList([{ owned_by: 'strata' }]), 'strata');
  assert.equal(serverFromList([{ owned_by: 'llamacpp' }]), 'llama');
  assert.equal(serverFromList([{ owned_by: 'organization_owner' }]), 'lmstudio');
  assert.equal(serverFromList([{ loaded: false }]), 'unsloth');
  assert.equal(serverFromList([{ owned_by: 'vllm' }]), '');
});

test('request fields: Default adds nothing, on and off fit the server', () => {
  for (const kind of ['llama', 'lmstudio', 'ollama', 'unsloth', 'basalt', 'strata', null]) {
    assert.deepEqual(params('', kind), {});
    assert.deepEqual(params('low', kind), { reasoning_effort: 'low' });
    assert.equal(params('off', kind).reasoning_effort, 'none');
  }
  assert.deepEqual(params('on', 'llama'), { chat_template_kwargs: { enable_thinking: true } });
  assert.deepEqual(params('on', 'unsloth'), { enable_thinking: true });
  assert.deepEqual(params('on', 'lmstudio', 'on'), {});
  assert.deepEqual(params('on', 'lmstudio', 'off'), { reasoning_effort: 'high' });
  assert.deepEqual(params('off', null, undefined, true), { reasoning_effort: 'none', chat_template_kwargs: { enable_thinking: false } });
  assert.deepEqual(params('off', null, undefined, false), { reasoning_effort: 'none' });
});

test('a refused level is explained, other errors are left alone', () => {
  assert.match(effortHint('HTTP 400 — reasoning_effort "max" is not supported', 'max'), /refused the reasoning level “Max”/);
  assert.equal(effortHint('HTTP 400 — reasoning_effort', ''), 'HTTP 400 — reasoning_effort');
  assert.equal(effortHint('HTTP 500 — out of memory', 'max'), 'HTTP 500 — out of memory');
});
