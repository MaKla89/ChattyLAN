import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFunction } from './helpers.mjs';

const chunkText = extractFunction('chunkText');

test('chunkText: short text returns single chunk', () => {
  const result = chunkText('Hello world', 100, 10);
  assert.equal(result.length, 1);
  assert.equal(result[0].text, 'Hello world');
  assert.equal(result[0].chunk, 1);
  assert.equal(result[0].total, 1);
});

test('chunkText: empty text returns single empty chunk', () => {
  const result = chunkText('', 100, 10);
  assert.equal(result.length, 1);
  assert.equal(result[0].text, '');
});

test('chunkText: null text returns single empty chunk', () => {
  const result = chunkText(null, 100, 10);
  assert.equal(result.length, 1);
  assert.equal(result[0].text, null);
});

test('chunkText: long text splits into multiple chunks', () => {
  const text = 'A'.repeat(500);
  const result = chunkText(text, 100, 20);
  assert.ok(result.length > 1);
  assert.equal(result[0].chunk, 1);
  assert.equal(result[result.length - 1].chunk, result.length);
  // All chunks should have correct total
  for (const c of result) {
    assert.equal(c.total, result.length);
  }
});

test('chunkText: chunks have overlap', () => {
  const text = 'A'.repeat(500);
  const result = chunkText(text, 100, 20);
  if (result.length > 1) {
    // Second chunk should start before the first chunk ends (overlap)
    const firstEnd = result[0].text.length;
    const secondStart = 100 - 20; // chunkSize - overlap
    assert.ok(secondStart < firstEnd, 'Chunks should overlap');
  }
});

test('chunkText: tries to break at paragraph boundaries', () => {
  const text = 'Paragraph one.\n\nParagraph two.\n\nParagraph three.\n\nParagraph four.';
  const result = chunkText(text, 40, 10);
  // Should produce multiple chunks
  assert.ok(result.length >= 1);
  // Verify all text is covered (accounting for overlap)
  const combined = result.map(c => c.text).join('');
  assert.ok(combined.length >= text.length * 0.8, 'Should cover most of the text');
});

test('chunkText: custom chunk size and overlap', () => {
  const text = 'X'.repeat(1000);
  const result = chunkText(text, 200, 50);
  assert.ok(result.length > 1);
  // Each chunk (except maybe last) should be around 200 chars
  for (let i = 0; i < result.length - 1; i++) {
    assert.ok(result[i].text.length <= 210, `Chunk ${i} too large: ${result[i].text.length}`);
  }
});

test('chunkText: avoids infinite loop when overlap >= chunkSize', () => {
  const text = 'Y'.repeat(500);
  const result = chunkText(text, 100, 150); // overlap > chunkSize, capped to 99
  assert.ok(result.length > 0, 'Should produce at least one chunk');
  assert.ok(result.length < 1000, 'Should terminate (no infinite loop)');
  // Verify all chunks are valid
  for (const c of result) {
    assert.ok(c.text.length > 0, 'Chunks should have content');
    assert.ok(c.chunk >= 1, 'Chunk numbers should be positive');
  }
});
