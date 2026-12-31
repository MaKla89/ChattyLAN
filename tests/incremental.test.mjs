import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFunction } from './helpers.mjs';

const priorityChanged = extractFunction('priorityChanged');
const chatChanged = extractFunction('chatChanged');
const incrementalChats = extractFunction('incrementalChats', { priorityChanged, chatChanged });

const det = { label: 'Standard' };
const chat = (id, n, priority) => ({ id, priority, messages: Array(n).fill({}) });
const nb = extra => ({ summary: 's', summaryDetail: 'Standard', covered: { a: 2, b: 2, c: 2 }, coveredPriority: [], ...extra });
const ids = (n, chats, d = det) => incrementalChats(n, chats, d)?.map(c => c.id) ?? null;

test('reads only changed and new chats', () => {
  assert.deepEqual(ids(nb(), [chat('a', 2), chat('b', 4), chat('c', 2)]), ['b']);
  assert.deepEqual(ids(nb(), [chat('a', 2), chat('b', 2), chat('c', 2), chat('d', 1)]), ['d']);
});

test('always includes unchanged priority chats', () => {
  assert.deepEqual(ids(nb({ coveredPriority: ['a'] }), [chat('a', 2, true), chat('b', 4), chat('c', 2)]), ['a', 'b']);
});

test('rebuilds from all chats when an update would be wrong', () => {
  const changed = [chat('a', 2), chat('b', 4), chat('c', 2)];
  assert.equal(ids(nb({ summary: '' }), changed), null); // no summary yet
  assert.equal(ids(nb(), changed, { label: 'Detailed' }), null); // other detail level
  assert.equal(ids(nb(), [chat('a', 2), chat('b', 4)]), null); // c was deleted or moved away
  assert.equal(ids(nb(), [chat('a', 2, true), chat('b', 4), chat('c', 2)]), null); // priority changed
  assert.equal(ids(nb(), [chat('a', 2), chat('b', 2), chat('c', 2), chat('d', 1, true)]), null); // new priority chat
  assert.equal(ids(nb(), [chat('a', 2), chat('b', 2), chat('c', 2)]), null); // nothing changed: explicit rebuild
  assert.equal(ids(nb({ covered: {} }), changed), null); // restored version of unknown coverage
});

test('a regenerated answer counts as a change although the number of messages is the same', () => {
  const c = { messages: [{ ts: 5 }, { ts: 20 }] };
  assert.equal(chatChanged(c, 2, 30), false);
  assert.equal(chatChanged(c, 2, 10), true);
  assert.equal(chatChanged(c, 1, 30), true);
  assert.equal(chatChanged({ messages: [{}, {}] }, 2, 10), false); // from before timestamps existed
});
