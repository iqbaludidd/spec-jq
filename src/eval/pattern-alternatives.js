// L25-destructure-alt: destructuring alternatives `?//` (DESIGN.md "Patterns" and "Leaves"), after jq-1.8.2's
// alternatives (src/compile.c gen_destructure_alt). A binder holds a list of patterns: one, or several joined
// by `?//`, read here through the registry's `pattern` table. The binder tries its alternatives in order: an
// error matching one, or in its body, retries the next; every variable of every alternative is bound (null
// where its alternative does not bind it); the last alternative's error propagates. An alternative that
// matches with no bindings yields nothing and does not retry (probed on real jq 1.8.2: `. as {(empty): $x}
// ?// {b: $y} | [$x, $y]` on {"b": 3} yields nothing). Only JqError and Break are retried: anything else —
// an internal error, or a generator closed early — passes through, as `try` does. The binder guards only
// its own body: an error raised downstream of a parenthesized binder is not retried here.

import { JqError, Break } from '../core/errors.js';
import { destructure } from '../core/patterns.js';
import { definePattern, defineSyntax } from '../core/registry.js';
import { parsePattern } from './variables.js';

/** The variable names a pattern binds, in the form Env keys them (no `$`). */
function patternNames(pattern) {
  const names = [];
  const pending = [pattern];
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === null || current === undefined) continue;
    if (current.kind === 'VarPattern') names.push(current.name);
    for (const element of current.elements ?? []) pending.push(element);
    for (const entry of current.entries ?? []) {
      if (typeof entry.bind === 'string') names.push(entry.bind);
      pending.push(entry.pattern);
    }
  }
  return names;
}

/** `?//` after the first pattern: the whole alternatives list, first included. */
function parseAlternatives(p, first) {
  const patterns = [first];
  while (p.at('?//')) {
    p.next();
    patterns.push(parsePattern(p));
  }
  return patterns;
}

/** The `?//` binder: `bind(patterns, value, env, body)` (core/patterns.js). */
function* bindAlternatives(patterns, value, env, body) {
  const names = [...new Set(patterns.flatMap((pattern) => patternNames(pattern)))];
  for (let i = 0; i < patterns.length; i++) {
    const last = i === patterns.length - 1;
    try {
      const boundNames = new Set(patternNames(patterns[i]));
      for (const bound of destructure(patterns[i], value, env)) {
        let filled = bound;
        for (const name of names) {
          if (!boundNames.has(name)) filled = filled.withVar(name, null);
        }
        yield* body(filled);
      }
      return;
    } catch (err) {
      if (!(err instanceof JqError) && !(err instanceof Break)) throw err;
      if (last) throw err;
    }
  }
}

defineSyntax('pattern', '?//', parseAlternatives);
definePattern('Alternatives', bindAlternatives);
