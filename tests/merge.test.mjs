import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFunction } from './helpers.mjs';

let n = 0;
const summarySnapshot = extractFunction('summarySnapshot');
const mergeChat = extractFunction('mergeChat', { newId: () => 'copy' + ++n });
const mergeNotebook = extractFunction('mergeNotebook', { summarySnapshot });
const streamJob = null;
const mergeLists = extractFunction('mergeLists', { streamJob });

const m = (role, ts, content = role + ts) => ({ role, ts, content, reasoning: '' });
const chat = (id, messages, extra = {}) => ({ id, title: id, messages, ...extra });
const copy = x => structuredClone(x);
const merge = (base, local, remote) => mergeLists(new Map(base.map(x => [x.id, JSON.stringify(x)])), local, remote,
  (r, b) => JSON.stringify(r) !== b, mergeChat, x => JSON.stringify(x));
const texts = c => c.messages.map(x => x.content);
const A = chat('a', [m('user', 1), m('assistant', 2)]), B = chat('b', [m('user', 3)]);

test('chats added on both sides are kept, chats deleted on either side stay deleted', () => {
  const C = chat('c', [m('user', 5)]), D = chat('d', [m('user', 6)]);
  assert.deepEqual(merge([A], [copy(A), C], [copy(A), D]).items.map(c => c.id).sort(), ['a', 'c', 'd']);
  assert.deepEqual(merge([A, B], [copy(A)], [copy(A), copy(B)]).items.map(c => c.id), ['a']);
  assert.deepEqual(merge([A, B], [copy(A), copy(B)], [copy(A)]).items.map(c => c.id), ['a']);
});

test('a deletion loses against a change on the other side', () => {
  const more = chat('b', [...B.messages, m('assistant', 4)]);
  assert.deepEqual(merge([A, B], [copy(A)], [copy(A), copy(more)]).items.map(c => c.id).sort(), ['a', 'b']);
  assert.deepEqual(merge([A, B], [copy(A), copy(more)], [copy(A)]).items.map(c => c.id).sort(), ['a', 'b']);
});

test('messages and names from both sides end up in one chat, in the same local object', () => {
  const local = chat('a', [...copy(A.messages), m('user', 10), m('assistant', 11)]);
  const remote = chat('a', [...copy(A.messages), m('user', 8), m('assistant', 9)], { title: 'renamed there' });
  const { items } = merge([A], [local], [remote]);
  assert.equal(items.length, 1);
  assert.equal(items[0], local);
  assert.deepEqual(texts(local), ['user1', 'assistant2', 'user8', 'assistant9', 'user10', 'assistant11']);
  assert.equal(local.title, 'renamed there');
});

test('a save whose reply got lost does not duplicate anything', () => {
  const local = chat('a', [...copy(A.messages), m('user', 10)]);
  const { items } = merge([A], [local], [copy(local)]);
  assert.deepEqual(texts(items[0]), ['user1', 'assistant2', 'user10']);
});

test('versions that cannot be combined are both kept', () => {
  const local = chat('a', [m('user', 1), m('assistant', 7, 'regenerated')]);
  const remote = chat('a', [...copy(A.messages), m('user', 8)]);
  const { items } = merge([A], [local], [remote]);
  assert.equal(items.length, 2);
  assert.match(local.id, /^copy/);
  assert.deepEqual(texts(local), ['user1', 'regenerated']);
  assert.deepEqual(texts(items.find(c => c.id === 'a')), ['user1', 'assistant2', 'user8']);
});

test('messages from before timestamps existed merge by position', () => {
  const old = chat('a', [m('user', 0, 'x'), m('assistant', 0, 'y')]);
  const local = chat('a', [...copy(old.messages), m('user', 5)]), remote = chat('a', [...copy(old.messages), m('user', 6)]);
  assert.deepEqual(texts(merge([old], [local], [remote]).items[0]), ['x', 'y', 'user6', 'user5']);
});

test('notebooks: the newer summary wins, the other one goes to the history', () => {
  const nb = (summary, summaryAt, extra) => ({ id: 'n', title: 'N', summary, summaryAt, covered: {}, summaryHistory: [], ...extra });
  const base = nb('old', 1), local = nb('mine', 5), remote = nb('theirs', 4, { title: 'renamed' });
  mergeNotebook(local, remote, base);
  assert.equal(local.summary, 'mine');
  assert.equal(local.title, 'renamed');
  assert.deepEqual(local.summaryHistory.map(v => v.summary), ['theirs']);
});
