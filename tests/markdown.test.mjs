import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The whole markdown section, from esc() to the end of md(). extractFunction counts braces, and
// the ones inside md()'s regular expressions would mislead it.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('/* ---------- minimal markdown');
const end = html.indexOf('\n}\n', html.indexOf('function md(src){', start)) + 3;
const md = new Function(html.slice(start, end) + 'return md')();
const is = (src, html) => assert.equal(md(src), '<p>' + html + '</p>', src);

test('bold that ends in italics, in a list', () => {
  assert.equal(
    md('- **Mervyn Peake – *Gormenghast***: grotesk\n- **Robert Rankin – Brimstone-Saga**: absurd'),
    '<ul><li><strong>Mervyn Peake – <em>Gormenghast</em></strong>: grotesk</li>' +
    '<li><strong>Robert Rankin – Brimstone-Saga</strong>: absurd</li></ul>');
});

test('other nestings of bold and italics', () => {
  is('***a***', '<strong><em>a</em></strong>');
  is('***a* b**', '<strong><em>a</em> b</strong>');
  is('**a *b* c** d', '<strong>a <em>b</em> c</strong> d');
  is('**a *b* and *c***', '<strong>a <em>b</em> and <em>c</em></strong>');
  is('*a **b** c*', '<em>a <strong>b</strong> c</em>');
  is('*a **b***', '<em>a <strong>b</strong></em>');
  is('***a** b*', '<em><strong>a</strong> b</em>');
  is('**a _b_**', '<strong>a <em>b</em></strong>');
  is('_**a**_', '<em><strong>a</strong></em>');
});

test('italics after quotes, dashes and brackets', () => {
  is('"*a*" „*b*“ –*c* (*d*)', '&quot;<em>a</em>&quot; „<em>b</em>“ –<em>c</em> (<em>d</em>)');
  is('[*a*](https://x.y/_b_/c_d_)', '<a href="https://x.y/_b_/c_d_" target="_blank" rel="noopener"><em>a</em></a>');
});

test('asterisks and underscores that are not formatting stay', () => {
  is('**5 * 3 = 15**', '<strong>5 * 3 = 15</strong>');
  for (const s of ['2 * 3 * 4', '*.js, *.css', '/*.js und /*.css', 'f(*args, **kw)', 'snake_case_name', '__init__', '_a_b', '**offen', '**a *b'])
    is(s, s);
});

test('overlapping markers never produce overlapping tags', () => {
  is('_a **b_ c**', '_a <strong>b_ c</strong>');
});

test('a long unclosed bold stays fast', () => {
  const t = Date.now();
  md('**' + 'a *b* '.repeat(5000));
  assert.ok(Date.now() - t < 1000);
});
