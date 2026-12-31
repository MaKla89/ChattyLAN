import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFunction } from './helpers.mjs';

const priorityChanged = extractFunction('priorityChanged');

test('priorityChanged: compares with the flags the summary was written with', () => {
  const nb = { coveredPriority: ['a'] };
  assert.equal(priorityChanged(nb, { id: 'a', priority: true }), false);
  assert.equal(priorityChanged(nb, { id: 'a' }), true);
  assert.equal(priorityChanged(nb, { id: 'b', priority: true }), true);
  assert.equal(priorityChanged({}, { id: 'b' }), false); // notebooks from before the field existed
});
