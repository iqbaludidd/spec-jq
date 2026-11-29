// L29-update: update-assignment `a |= f` (the first output of f, an empty update deleting the path) and the builtin
// map_values(f) (DESIGN.md "Leaves", "Path mode"), after jq-1.8.2's update assignment (src/compile.c gen_update:
// the paths of `a` are gathered first, then each is set to the first output of `f` there, and the paths where `f`
// has no output are deleted together at the end) and `def map_values(f): .[] |= f;` (src/builtin.jq). Messages to
// the letter.
//
// The probes that pin the shape (all on real jq 1.8.2, /tmp/jq182):
// - sets run in path order on the value as it stands, so `(.a, .a) |= .+1` on {"a":1} gives {"a":3}, and
//   `(.a, .a.b) |= 1` on {"a":{"b":2}} raises `Cannot index number with string ("b")` at the second set;
// - the update reads the value the path holds as it stands, so `(.a, .a.b) |= if . == 2 then empty else 1 end`
//   raises `Cannot index number with string ("b")` while reading the second path;
// - a path whose update is empty is only remembered, and all of them are deleted together at the end, so
//   `(.a, .a.b) |= empty` gives {} and `(.a.b, .a) |= if . == 2 then empty else 1 end` raises
//   `Cannot delete fields from number` from the final delpaths;
// - `f` runs no further than its first output: `.a |= (1, error("x"))` gives {"a":1};
// - a left side that is no path raises `Invalid path expression with result <value>`: `(1,2) |= .+1`;
// - `map_values` is `.[] |= f`, so on a scalar it raises `Cannot iterate over number (5)` and on null
//   `Cannot iterate over null (null)`, and `map_values(empty)` deletes every member.

import { evaluate, evaluatePaths } from '../core/eval.js';
import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { defineBuiltin, defineNode, defineSyntax } from '../core/registry.js';
import { deletePaths, setPath } from './setpath.js';
import { getPath } from './paths.js';
import { entriesOf } from './iterate.js';

// No output at all: a value no jq filter can yield, so it can mark "the update was empty".
const EMPTY = Symbol('empty');

// The first output of filter `update` on `value` in `env`, or EMPTY when it has none. The generator is never
// resumed past the first output, so an error after it never raises.
function firstOutput(update, value, env) {
  const step = evaluate(update, value, env)[Symbol.iterator]().next();
  return step.done ? EMPTY : step.value;
}

/**
 * jq's `|=` over `paths` of `current`: each path in order is set to the first output of `update` run on the value
 * the path holds in the value as it stands; a path whose update is empty is deleted, all such paths together at
 * the end. Errors of the update, of reading a path, or of a set propagate before anything is yielded, so a failed
 * update leaves no partial result.
 */
export function applyUpdates(current, paths, update, env) {
  const deletes = [];
  let out = current;
  for (const path of paths) {
    const first = firstOutput(update, getPath(out, path), env);
    if (first === EMPTY) deletes.push(path);
    else out = setPath(out, path, first);
  }
  return deletes.length === 0 ? out : deletePaths(out, deletes);
}

// `a |= f`: the paths of `a` gathered first (a path that is no path raises jq's invalid-path message), then the
// updates applied to them. Exactly one output: the updated input.
function* evaluateUpdate(node, input, env) {
  const paths = [];
  for (const pv of evaluatePaths(node.left, { path: [], value: input }, env)) {
    if (pv.path === null) throw new JqError(`Invalid path expression with result ${dumpTrunc(pv.value)}`);
    paths.push(pv.path);
  }
  yield applyUpdates(input, paths, node.right, env);
}

// `map_values(f)`: `.[] |= f`, so the members' paths are the entries' single keys.
function* mapValues(input, [f]) {
  yield applyUpdates(input, entriesOf(input).map(([key]) => [key]), f.node, f.env);
}

function parseUpdate(p, left, token) {
  return { kind: 'Update', left, right: p.parseRight(token) };
}

defineSyntax('infix', '|=', parseUpdate);
defineNode('Update', evaluateUpdate);
defineBuiltin({ name: 'map_values', arity: 1, gen: mapValues });
