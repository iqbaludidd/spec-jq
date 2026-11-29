// L44-contains: contains(b) over strings, arrays, objects and scalars, jq's message for a kind
// mismatch, and the depth guard (nesting past 10,000 levels raises "Containment check too deep").

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';
import { containsValue } from '../src/builtins/contains.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

/** `n` arrays nested around [], so the value has `n + 1` bracket pairs. */
const deep = (n) => {
  let value = [];
  for (let i = 0; i < n; i += 1) value = [value];
  return value;
};

test('strings contain substrings, including NUL', () => {
  assert.deepEqual(run('[( "foo" | contains("foo")), ("foobar" | contains("foo")), ("foo" | contains("foobar"))]', {}), [[true, true, false]]);
  assert.deepEqual(run('[contains(""), contains("\\u0000")]', '\u0000'), [[true, true]]);
  assert.deepEqual(run('[contains(""), contains("a"), contains("ab"), contains("c"), contains("d")]', 'ab\u0000cd'), [[true, true, true, true, true]]);
  assert.deepEqual(run('[contains("cd"), contains("b\\u0000"), contains("ab\\u0000")]', 'ab\u0000cd'), [[true, true, true]]);
  assert.deepEqual(run('[contains("@"), contains("\\u0000@"), contains("\\u0000what")]', 'ab\u0000cd'), [[false, false, false]]);
  assert.deepEqual(run('contains("ß")', 'aßb'), [true]);
});

test('arrays contain element by element, in any order, recursively', () => {
  assert.deepEqual(run('map(.[1] as $needle | .[0] | contains($needle))', [[[], []], [[1, 2, 3], [1, 2]], [[1, 2, 3], [3, 1]], [[1, 2, 3], [4]], [[1, 2, 3], [1, 4]]]), [[true, true, true, false, false]]);
  assert.deepEqual(run('contains([2, 3])', [1, 2, 3]), [true]);
  assert.deepEqual(run('contains([[1]])', [[1, 2]]), [true]);
  assert.deepEqual(run('contains([])', [1]), [true]);
  assert.deepEqual(run('contains([1, 1])', [1]), [true]);
  assert.deepEqual(run('contains(["a"])', [1, 2]), [false]);
});

test('objects contain key by key, recursively', () => {
  assert.deepEqual(run('contains({"a":1})', { a: 1, b: 2 }), [true]);
  assert.deepEqual(run('contains({"a":2})', { a: 1 }), [false]);
  assert.deepEqual(run('contains({"b":1})', { a: 1 }), [false]);
  assert.deepEqual(run('contains({})', { a: 1 }), [true]);
  assert.deepEqual(run('contains({"a":{"b":1}})', { a: { b: 1, c: 2 } }), [true]);
  assert.deepEqual(run('contains({"a":1})', { a: 'x' }), [false]);
});

test('scalars of the same kind contain when equal', () => {
  assert.deepEqual(run('contains(null)', null), [true]);
  assert.deepEqual(run('contains(true)', true), [true]);
  assert.deepEqual(run('contains(1)', 1), [true]);
  assert.deepEqual(run('contains(2)', 1), [false]);
  assert.deepEqual(run('contains(1.5)', 1.5), [true]);
  assert.deepEqual(run('contains(1)', Number.NaN), [false]);
  assert.equal(containsValue(Number.NaN, Number.NaN), false);
});

test('a kind mismatch raises jq’s message at the top level', () => {
  fails('contains(1)', 'foo', 'string ("foo") and number (1) cannot have their containment checked');
  fails('contains("a")', 1, 'number (1) and string ("a") cannot have their containment checked');
  fails('contains("a")', [1, 2], 'array ([1,2]) and string ("a") cannot have their containment checked');
  fails('contains([1])', 'foo', 'string ("foo") and array ([1]) cannot have their containment checked');
  fails('contains("a")', null, 'null (null) and string ("a") cannot have their containment checked');
  fails('contains({})', [1], 'array ([1]) and object ({}) cannot have their containment checked');
  assert.deepEqual(run('try contains(1) catch .', 'foo'), ['string ("foo") and number (1) cannot have their containment checked']);
});

test('nesting past 10,000 levels raises, at the limit it passes', () => {
  assert.throws(() => containsValue(deep(10001), deep(10001)), (e) => e.name === 'JqError' && e.value === 'Containment check too deep');
  assert.equal(containsValue(deep(500), deep(500)), true);
  assert.equal(containsValue(deep(10000), [[]]), true);
});
