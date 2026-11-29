// L24-destructure: array and object patterns after `as`, in reduce, and jq's index errors on mismatch.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const compileFails = (filter, input) => assert.throws(() => run(filter, input), (e) => e.name === 'JqCompileError');

test('array patterns bind by position, missing elements are null', () => {
  assert.deepEqual(run('.[] as [$a, $b] | [$b, $a]', [[1], [1, 2, 3]]), [[null, 1], [2, 1]]);
  assert.deepEqual(run('. as [$i] | . as $i | $i', [0]), [[0]]);
  assert.deepEqual(run('. as $i | . as [$i] | $i', [0]), [0]);
  assert.deepEqual(run('. as [$a, [$b, $c]] | [$a, $b, $c]', [3, [1, 2]]), [[3, 1, 2]]);
});

test('object patterns bind fields, missing fields are null', () => {
  assert.deepEqual(run('. as {as: $kw, "str": $str, ("e"+"x"+"p"): $exp} | [$kw, $str, $exp]', { as: 1, str: 2, exp: 3 }), [[1, 2, 3]]);
  assert.equal(JSON.stringify(run('. as {$a, $b: [$c, $d]} | [$a, $b, $c, $d]', { a: 1, b: [2, { d: 3 }] })), JSON.stringify([[1, [2, { d: 3 }], 2, { d: 3 }]]));
  assert.deepEqual(run('. as {a: $x, b: $y} | [$x, $y]', { a: 1 }), [[1, null]]);
  assert.deepEqual(run('. as {(.a): $x} | $x', { a: 'b', b: 7 }), [7]);
  assert.deepEqual(run('. as {("a", "b"): $x} | $x', { a: 1, b: 2 }), [1, 2]);
  assert.equal(JSON.stringify(run('. as {$a: {b: $c}} | [$a, $c]', { a: { b: 2 } })), JSON.stringify([[{ b: 2 }, 2]]));
});

test('destructuring works in reduce', () => {
  assert.deepEqual(run('reduce [[1, 2, 10], [3, 4, 10]][] as [$i, $j] (0; . + $i * $j)', null), [14]);
});

test('indexing null gives null', () => {
  assert.deepEqual(run('. as [$a] | $a', null), [null]);
  assert.deepEqual(run('. as {a: $x} | $x', null), [null]);
  assert.deepEqual(run('. as [$a] | $a', []), [null]);
});

test('mismatched patterns raise Cannot index errors', () => {
  fails('. as [$a] | $a', 1, 'Cannot index number with number (0)');
  fails('. as [$a] | $a', 'x', 'Cannot index string with number (0)');
  fails('. as [$a] | $a', { a: 1 }, 'Cannot index object with number (0)');
  fails('. as {a: $x} | $x', 1, 'Cannot index number with string ("a")');
  fails('. as {a: $x} | $x', [1], 'Cannot index array with string ("a")');
  fails('. as [[$a]] | $a', [1], 'Cannot index number with number (0)');
  fails('. as {a: [$x]} | $x', { a: 1 }, 'Cannot index number with number (0)');
  fails('. as {(.a): $x} | $x', { a: 1 }, 'Cannot index object with number (1)');
});

test('empty patterns and constant non-string keys are compile errors', () => {
  compileFails('. as [] | null', null);
  compileFails('. as {} | null', null);
  compileFails('. as {(true): $foo} | $foo', null);
  compileFails('. as {(0): $x} | $x', [10, 20]);
});
