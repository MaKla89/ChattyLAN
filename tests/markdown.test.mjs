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

const block = (src, out) => assert.equal(md(src), out, src);

test('indented sub-lists', () => {
  block('- a\n  - b\n    - c\n  - d\n- e', '<ul><li>a<ul><li>b<ul><li>c</li></ul></li><li>d</li></ul></li><li>e</li></ul>');
  block('1. a\n   - b\n2. c', '<ol><li>a<ul><li>b</li></ul></li><li>c</li></ol>');
  block('- a\n\t1. b\n\t2. c', '<ul><li>a<ol><li>b</li><li>c</li></ol></li></ul>');
  block('  - a\n  - b', '<ul><li>a</li><li>b</li></ul>');
});

test('numbering runs on', () => {
  block('1. a\n\n2. b\n\n3. c', '<ol><li>a</li><li>b</li><li>c</li></ol>');
  block('1. a\n\n   more\n\n2. b', '<ol><li>a<p>more</p></li><li>b</li></ol>');
  // not indented, so it ends the list, but the next number is kept
  block('1. a\n\n- x\n\n2. b', '<ol><li>a</li></ol><ul><li>x</li></ul><ol start="2"><li>b</li></ol>');
  block('1. a\n\ntext\n\n2. b', '<ol><li>a</li></ol><p>text</p><ol start="2"><li>b</li></ol>');
});

test('a date after a bullet is not a list', () => {
  block('- 24. Dezember\n- 25. Dezember', '<ul><li>24. Dezember</li><li>25. Dezember</li></ul>');
});

test('code and tables inside a list item', () => {
  block('1. a\n   ```js\n   if(x){\n     y\n   }\n   ```\n2. b', '<ol><li>a<pre data-lang="js"><code>if(x){\n  y\n}</code></pre></li><li>b</li></ol>');
  block('- a\n\n  | x | y |\n  |---|--:|\n  | 1 | 2 |', '<ul><li>a<table><thead><tr><th>x</th><th style="text-align:right">y</th></tr></thead><tbody><tr><td>1</td><td style="text-align:right">2</td></tr></tbody></table></li></ul>');
});

test('blocks outside lists', () => {
  block('# T\ntext\nmore\n- a\nend\n\n> q\n> r\n\n---\n```\nx\n  y\n```', '<h1>T</h1><p>text<br>more</p><ul><li>a</li></ul><p>end</p><blockquote>q<br>r</blockquote><hr/><pre><code>x\n  y</code></pre>');
  block('intro\nn | v\n--|--\n1. x | 2\n\nend', '<p>intro</p><table><thead><tr><th>n</th><th>v</th></tr></thead><tbody><tr><td>1. x</td><td>2</td></tr></tbody></table><p>end</p>');
});
