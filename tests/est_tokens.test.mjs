import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFunction } from './helpers.mjs';

const estTokens = extractFunction('estTokens');

test('estTokens: empty string returns 0', () => {
  assert.equal(estTokens(''), 0);
});

test('estTokens: null returns 0', () => {
  assert.equal(estTokens(null), 0);
});

test('estTokens: undefined returns 0', () => {
  assert.equal(estTokens(undefined), 0);
});

test('estTokens: 3 chars = 1 token', () => {
  assert.equal(estTokens('abc'), 1);
});

test('estTokens: 6 chars = 2 tokens', () => {
  assert.equal(estTokens('abcdef'), 2);
});

test('estTokens: rounds up', () => {
  assert.equal(estTokens('abcd'), 2); // 4/3 = 1.33 -> 2
  assert.equal(estTokens('abcde'), 2); // 5/3 = 1.67 -> 2
});

test('estTokens: large text', () => {
  const text = 'a'.repeat(3000);
  assert.equal(estTokens(text), 1000);
});
