// L25-destructure-alt: `?//` alternatives — the next pattern on a match or body error, every variable
// bound (null where its alternative does not bind it), the last alternative's error propagating.
// Every case below was probed on real jq 1.8.2 first.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('a match error retries the next alternative, unbound variables read null', () => {
  assert.deepEqual(run('. as [$a] ?// {a: $b} | [$a, $b]', { a: 7 }), [[null, 7]]);
  assert.deepEqual(run('. as {$a} ?// [$b] | [$a, $b]', [5]), [[null, 5]]);
  assert.deepEqual(run('. as [$a] ?// {$a} ?// {b: $c} | [$a, $c]', { b: 9 }), [[null, null]]);
  assert.deepEqual(run('. as [$a] ?// {$a} ?// {b: $c} | [$a, $c]', { a: 4 }), [[4, null]]);
  assert.deepEqual(run('. as [$a] ?// {$a} ?// {b: $c} | [$a, $c]', [3]), [[3, null]]);
  assert.deepEqual(run('. as {a: [$x]} ?// {a: $y} | [$x, $y]', { a: 5 }), [[null, 5]]);
  assert.deepEqual(run('. as {a: [$x]} ?// {a: $y} | [$x, $y]', { a: [8] }), [[8, null]]);
  assert.deepEqual(run('. as [$a, $b] ?// {a: $c} | [$a, $b, $c]', { a: 9 }), [[null, null, 9]]);
  assert.deepEqual(run('. as [$a, [$b]] ?// {x: $c} | [$a, $b, $c]', { x: 3 }), [[null, null, 3]]);
});

test('a match that succeeds binds its variables and never retries', () => {
  assert.deepEqual(run('. as {a: $x} ?// {b: $y} | [$x, $y]', { a: 1 }), [[1, null]]);
  assert.deepEqual(run('. as {a: $x} ?// {b: $y} | [$x, $y]', { b: 2 }), [[null, null]]);
  assert.deepEqual(run('. as {a: $x} ?// {b: $y} | [$x, $y]', { a: 1, b: 2 }), [[1, null]]);
  assert.deepEqual(run('. as [$a, $b] ?// {a: $c} | [$a, $b, $c]', [1, 2]), [[1, 2, null]]);
  assert.deepEqual(run('. as $x ?// $y | [$x, $y]', 5), [[5, null]]);
  assert.deepEqual(run('. as {a: $x} ?// {a: $y} | [$x, $y]', { a: 1 }), [[1, null]]);
  assert.deepEqual(run('. as {$a} ?// [$a] | $a', { a: 1 }), [1]);
  assert.deepEqual(run('. as {$a} ?// [$a] | $a', [2]), [2]);
  assert.deepEqual(run('. as [$a] ?// [$b] | $a', []), [null]);
  assert.deepEqual(run('. as [$a] ?// [$b] | $a', null), [null]);
  assert.deepEqual(run('. as {a: $x} ?// {b: $y} | [$x, $y]', null), [[null, null]]);
});

test('an error in the body retries the next alternative; outputs already yielded stand', () => {
  assert.deepEqual(run('. as {a: $x} ?// {b: $y} | if $y then $y else error("e") end', { a: 1, b: 2 }), [2]);
  assert.deepEqual(run('. as {("a","b"): $x} ?// {c: $y} | if $x == 2 then error("e") else $x end', { a: 1, b: 2 }), [1, null]);
  assert.deepEqual(run('. as {("a","b"): $x} ?// {c: $y} | $x', { a: 1, b: 2, c: 3 }), [1, 2]);
  assert.deepEqual(run('. as {a: $x} ?// {b: $y} | $x + $y', { a: 1 }), [1]);
  assert.deepEqual(run('. as {a: $x} ?// {b: $y} | $x + $y', { b: 2 }), [null]);
});

test('the last alternative error propagates, and try still catches it', () => {
  fails('. as [$a] ?// {a: $b} | [$a, $b]', 1, 'Cannot index number with string ("a")');
  fails('. as [$a] ?// [$b] | [$a, $b]', { x: 1 }, 'Cannot index object with number (0)');
  fails('. as [$a] ?// [$b] | $a', 'str', 'Cannot index string with number (0)');
  fails('. as {a: $x} ?// {b: $y} | if $x == null then error("nope") else $x end', { b: 5 }, 'nope');
  assert.deepEqual(run('try (. as [$a] ?// {a: $b} | $a) catch .', 1), ['Cannot index number with string ("a")']);
});

test('an alternative that matches with no bindings yields nothing and does not retry', () => {
  assert.deepEqual(run('. as {(empty): $x} ?// {b: $y} | [$x, $y]', { b: 3 }), []);
  assert.deepEqual(run('. as {(empty): $x} | 1', {}), []);
});

test('alternatives work inside def and with nested patterns', () => {
  assert.deepEqual(run('def f: . as [$a] ?// {a: $b} | $b; f', { a: 4 }), [4]);
  assert.deepEqual(run('. as {a: {$b}} ?// {c: $d} | [$b, $d]', { a: { b: 6 } }), [[6, null]]);
  assert.deepEqual(run('. as {a: {$b}} ?// {c: $d} | [$b, $d]', { c: 7 }), [[null, null]]);
  assert.deepEqual(run('. as [$a, [$b]] ?// {x: $c} | [$a, $b, $c]', [1, [2]]), [[1, 2, null]]);
});
