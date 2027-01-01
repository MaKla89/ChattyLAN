// Test helpers for extracting and testing functions from index.html
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const INDEX_PATH = join(__dirname, '..', 'index.html');

/**
 * Extract a function definition from index.html by name.
 * Works for simple function declarations like `function name(...){...}`.
 * `deps` supplies other functions it calls.
 */
export function extractFunction(name, deps = {}) {
  const html = readFileSync(INDEX_PATH, 'utf8');
  const scriptMatch = html.match(/<script>([\s\S]*)<\/script>/);
  if (!scriptMatch) throw new Error('No script tag found in index.html');
  const script = scriptMatch[1];

  // Match function declaration with balanced braces
  const funcPattern = new RegExp(
    `(?:async\\s+)?function\\s+${name}\\s*\\([^)]*\\)\\s*\\{`,
    'm'
  );
  const match = script.match(funcPattern);
  if (!match) throw new Error(`Function ${name} not found`);

  const start = match.index;
  let braceCount = 0;
  let i = start + match[0].length - 1; // start at the opening brace

  for (; i < script.length; i++) {
    if (script[i] === '{') braceCount++;
    if (script[i] === '}') {
      braceCount--;
      if (braceCount === 0) break;
    }
  }

  const funcDef = script.slice(start, i + 1);
  // Evaluate in a sandbox with necessary dependencies
  const sandbox = {
    ATT: {
      chunkSize: 12000,
      chunkOverlap: 0,
      docTokenBudget: 30000,
      attTokenBudget: 15000,
      imgTok: 1100,
    },
    ...deps,
  };
  const func = new Function(...Object.keys(sandbox), `return ${funcDef}`)(...Object.values(sandbox));
  return func;
}

/**
 * Extract a const arrow function or simple const from index.html
 */
export function extractConst(name) {
  const html = readFileSync(INDEX_PATH, 'utf8');
  const scriptMatch = html.match(/<script>([\s\S]*)<\/script>/);
  if (!scriptMatch) throw new Error('No script tag found in index.html');
  const script = scriptMatch[1];

  const pattern = new RegExp(`const\\s+${name}\\s*=\\s*`, 'm');
  const match = script.match(pattern);
  if (!match) throw new Error(`Const ${name} not found`);

  const start = match.index + match[0].length;
  // Find the end by looking for the next `;` at the same nesting level
  let depth = 0;
  let i = start;
  for (; i < script.length; i++) {
    const ch = script[i];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    if (ch === ')' || ch === ']' || ch === '}') depth--;
    if (ch === ';' && depth === 0) break;
  }

  const constDef = script.slice(start, i);
  const sandbox = {};
  const func = new Function(...Object.keys(sandbox), `return ${constDef}`)(...Object.values(sandbox));
  return func;
}
