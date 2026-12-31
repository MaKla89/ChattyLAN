import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractConst } from './helpers.mjs';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('UI, package.json and the newest changelog entry agree on the version', () => {
  const { version } = JSON.parse(read('package.json'));
  assert.equal(extractConst('APP_VERSION'), version);
  assert.equal(read('CHANGELOG.md').match(/^## v(\S+)/m)[1], version);
});
