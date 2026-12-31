import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVER_PATH = join(__dirname, '..', 'server.js');

/**
 * Extract a function from server.js (CommonJS) by name.
 */
function extractServerFunction(name) {
  const src = readFileSync(SERVER_PATH, 'utf8');
  const funcPattern = new RegExp(`function\\s+${name}\\s*\\([^)]*\\)\\s*\\{`, 'm');
  const match = src.match(funcPattern);
  if (!match) throw new Error(`Function ${name} not found in server.js`);

  const start = match.index;
  let braceCount = 0;
  let i = start + match[0].length - 1;

  for (; i < src.length; i++) {
    if (src[i] === '{') braceCount++;
    if (src[i] === '}') {
      braceCount--;
      if (braceCount === 0) break;
    }
  }

  const funcDef = src.slice(start, i + 1);
  return new Function(`return ${funcDef}`)();
}

const validUsername = extractServerFunction('validUsername');

test('validUsername: valid usernames', () => {
  assert.equal(validUsername('alice'), true);
  assert.equal(validUsername('bob_123'), true);
  assert.equal(validUsername('user.name'), true);
  assert.equal(validUsername('user-name'), true);
  assert.equal(validUsername('ab'), true); // min 2 chars
});

test('validUsername: invalid usernames', () => {
  assert.equal(validUsername('a'), false); // too short
  assert.equal(validUsername(''), false);
  assert.equal(validUsername('a'.repeat(33)), false); // too long
  assert.equal(validUsername('user name'), false); // space
  assert.equal(validUsername('user@name'), false); // special char
  assert.equal(validUsername('-user'), false); // starts with -
  assert.equal(validUsername('.user'), false); // starts with .
  assert.equal(validUsername('_user'), false); // starts with _
  assert.equal(validUsername(null), false);
  assert.equal(validUsername(123), false);
});

test('validUsername: max length boundary', () => {
  assert.equal(validUsername('a'.repeat(32)), true); // exactly 32
  assert.equal(validUsername('a'.repeat(33)), false); // 33 is too long
});
