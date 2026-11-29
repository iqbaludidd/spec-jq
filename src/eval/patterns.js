// L24-destructure: array and object patterns after `as`, in reduce and in foreach. Its row is in DESIGN.md
// "Leaves"; the pattern shapes are in DESIGN.md "Patterns". An array pattern binds each element by position
// (a missing one is null); an object pattern evaluates each key with the destructured value as `.` and binds
// the field (a missing one is null). Both index the value the way jq's jv_get does (src/eval/access.js
// indexValue): null indexed is null, anything else of the wrong kind raises `Cannot index ...`. A `$name`
// shorthand binds the field of that name; `{$name: p}` binds it and destructures it with `p`. An empty
// pattern is a compile error, as in jq, and a constant non-string key is one too.

import { evaluate } from '../core/eval.js';
import { describe } from '../core/messages.js';
import { destructure } from '../core/patterns.js';
import { definePattern, defineSyntax, syntaxOf } from '../core/registry.js';
import { indexValue } from './access.js';
import { constantValue } from './collections/constant.js';
import { parsePattern } from './variables.js';

function literal(value) {
  return { kind: 'Literal', value };
}

/** The key node of an object-pattern entry: an identifier or keyword as a string, or a string template. */
function keyNode(p, token) {
  const text = token.type === 'ident' || token.type === 'keyword' ? token.value : null;
  if (text !== null) return literal(text);
  if (token.type !== 'string' && !(token.type === 'format' && p.at('string'))) {
    p.fail('expected an object key');
  }
  return syntaxOf('prefix', token.type)(p, token);
}

/** The query inside a parenthesized object-pattern key, up to its closing paren. */
function parenthesizedKey(p) {
  const key = p.parseQuery();
  p.expect(')');
  return key;
}

/** One `{...}` entry: `{key, bind, pattern}` (DESIGN.md "Patterns"). */
function parseObjectEntry(p) {
  if (p.at('(')) {
    p.next();
    const key = parenthesizedKey(p);
    p.expect(':');
    const folded = constantValue(key);
    if (folded !== undefined && typeof folded !== 'string') {
      p.fail(`Cannot use ${describe(folded)} as object key`);
    }
    return { key, bind: null, pattern: parsePattern(p) };
  }
  const token = p.next();
  if (token.type === 'binding') {
    if (p.accept(':')) return { key: literal(token.value), bind: token.value, pattern: parsePattern(p) };
    return { key: literal(token.value), bind: token.value, pattern: null };
  }
  const key = keyNode(p, token);
  p.expect(':');
  return { key, bind: null, pattern: parsePattern(p) };
}

function parseArrayPattern(p) {
  if (p.at(']')) p.fail('empty array pattern');
  const elements = [parsePattern(p)];
  while (p.accept(',')) elements.push(parsePattern(p));
  p.expect(']');
  return { kind: 'ArrayPattern', elements };
}

function parseObjectPattern(p) {
  if (p.at('}')) p.fail('empty object pattern');
  const entries = [parseObjectEntry(p)];
  while (p.accept(',')) entries.push(parseObjectEntry(p));
  p.expect('}');
  return { kind: 'ObjectPattern', entries };
}

function matchArray(pattern, value, env) {
  let envs = [env];
  pattern.elements.forEach((element, i) => {
    const item = indexValue(value, i);
    envs = envs.flatMap((bound) => destructure(element, item, bound));
  });
  return envs;
}

/** The Envs one object-pattern entry gives: one per output of its key, in jq's order. */
function bindEntry(entry, value, env) {
  let envs = [];
  for (const key of evaluate(entry.key, value, env)) {
    const field = indexValue(value, key);
    const next = entry.bind === null ? env : env.withVar(entry.bind, field);
    const bound = entry.pattern === null ? [next] : destructure(entry.pattern, field, next);
    envs = envs.concat(bound);
  }
  return envs;
}

function matchObject(pattern, value, env) {
  let envs = [env];
  for (const entry of pattern.entries) {
    envs = envs.flatMap((bound) => bindEntry(entry, value, bound));
  }
  return envs;
}

defineSyntax('pattern', '[', parseArrayPattern);
defineSyntax('pattern', '{', parseObjectPattern);
definePattern('ArrayPattern', matchArray);
definePattern('ObjectPattern', matchObject);
