// L45-inside: inside(b) is contains turned round — `a | inside(b)` is `b | contains(a)`, including
// its error, which names b first.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('inside is contains with the sides swapped', () => {
  assert.deepEqual(run('inside("foo")', 'foobar'), [false]);
  assert.deepEqual(run('inside("foobar")', 'foo'), [true]);
  assert.deepEqual(run('inside("o")', 'foo'), [false]);
  assert.deepEqual(run('inside([1, 2])', [1]), [true]);
  assert.deepEqual(run('inside([1])', [1, 2]), [false]);
  assert.deepEqual(run('inside({"a":1})', { a: 1, b: 2 }), [false]);
  assert.deepEqual(run('inside({"a":1,"b":2})', { a: 1 }), [true]);
  assert.deepEqual(run('inside(1)', 1), [true]);
  assert.deepEqual(run('inside("")', 'foo'), [false]);
});

test('inside’s kind-mismatch error names the argument first', () => {
  fails('inside(1)', 'foo', 'number (1) and string ("foo") cannot have their containment checked');
  assert.deepEqual(run('try inside(1) catch .', 'foo'), ['number (1) and string ("foo") cannot have their containment checked']);
});
