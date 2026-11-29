// L30-assign: plain assignment `a = b` — one whole new value for each output of b, every path of a set
// to it, the right side evaluated on the original input. Probed on real jq 1.8.2.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const noCompile = (filter) => assert.throws(() => [...jq(filter, null)], (e) => e.name === 'JqCompileError');

test('sets a field, creating it when missing', () => {
  assert.deepEqual(run('.message = "goodbye"', { message: 'hello' }), [{ message: 'goodbye' }]);
  assert.deepEqual(run('.foo = .bar', { bar: 42 }), [{ foo: 42, bar: 42 }]);
  assert.deepEqual(run('.a = 1', null), [{ a: 1 }]);
  assert.deepEqual(run('.a = 1 | .a', null), [1]);
  assert.deepEqual(run('.["a b"] = 1', {}), [{ 'a b': 1 }]);
  assert.deepEqual(run('.a[0].b = 1', { a: [{}] }), [{ a: [{ b: 1 }] }]);
});

test('sets the whole input with `.`', () => {
  assert.deepEqual(run('. = 5', { a: 1 }), [5]);
  assert.deepEqual(run('. = (1, 2)', { a: 1 }), [1, 2]);
  assert.deepEqual(run('. as $x | $x = 1', 5), [1]);
});

test('creates the path through nulls', () => {
  assert.deepEqual(run('.[2][3] = 1', [4]), [[4, null, [null, null, null, 1]]]);
  assert.deepEqual(run('.foo[2].bar = 1', { foo: [11], bar: 42 }), [{ foo: [11, null, { bar: 1 }], bar: 42 }]);
});

test('negative indices count from the end', () => {
  assert.deepEqual(run('.[-1] = 5', [0, 1, 2]), [[0, 1, 5]]);
  assert.deepEqual(run('.[-2] = 5', [0, 1, 2]), [[0, 5, 2]]);
});

test('a slice is replaced by each right-side array in turn', () => {
  assert.deepEqual(run('.[2:4] = ([], ["a","b"], ["a","b","c"])', [0, 1, 2, 3, 4, 5, 6, 7]), [
    [0, 1, 4, 5, 6, 7],
    [0, 1, 'a', 'b', 4, 5, 6, 7],
    [0, 1, 'a', 'b', 'c', 4, 5, 6, 7],
  ]);
});

test('one output per right-side output, every path set to it', () => {
  assert.deepEqual(run('.a = (1, 2)', null), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(run('(.a, .b) = 1', null), [{ a: 1, b: 1 }]);
  assert.deepEqual(run('(.a, .b) = (1, 2)', null), [{ a: 1, b: 1 }, { a: 2, b: 2 }]);
  assert.deepEqual(run('.[1,2] = 10', [0, 1, 2]), [[0, 10, 10]]);
  assert.deepEqual(run('def x: .[1,2]; x=10', [0, 1, 2]), [[0, 10, 10]]);
  assert.deepEqual(run('.[] = 1', [1, 2]), [[1, 1]]);
  assert.deepEqual(run('.[] = 1', []), [[]]);
  assert.deepEqual(run('.[] = (1, 2)', []), [[], []]);
  assert.deepEqual(run('.a = empty', null), []);
  assert.deepEqual(run('(.a,.b) = empty', null), []);
});

test('the right side runs on the original input', () => {
  assert.deepEqual(run('.a = .b', { a: 1, b: 2 }), [{ a: 2, b: 2 }]);
  assert.deepEqual(run('.a = (.a + 1)', { a: 1 }), [{ a: 2 }]);
  assert.deepEqual(run('.a.b = .a', { a: { x: 1 } }), [{ a: { x: 1, b: { x: 1 } } }]);
  assert.deepEqual(run('(.a, .b) = (.a + 1)', { a: 5, b: 0 }), [{ a: 6, b: 6 }]);
  assert.deepEqual(run('(.a, .b) = (.a, .b)', { a: 1, b: 2 }), [{ a: 1, b: 1 }, { a: 2, b: 2 }]);
  assert.deepEqual(run('.a = (.b = 2)', { a: 0, b: 1 }), [{ a: { a: 0, b: 2 }, b: 1 }]);
  assert.deepEqual(run('(.a as $x | .b) = "b"', { a: null, b: null }), [{ a: null, b: 'b' }]);
  assert.deepEqual(run('.[] | .error = "no, it\'s OK"', [{ error: true }]), [{ error: "no, it's OK" }]);
});

test('the right side runs before the paths are computed', () => {
  fails('1 = error("x")', null, 'x');
  fails('.[] = error("x")', [], 'x');
  assert.deepEqual(run('1 = empty', null), []);
  const it = jq('.a = (1, error("x"))', null);
  assert.deepEqual(JSON.parse(JSON.stringify(it.next())), { value: { a: 1 }, done: false });
  assert.throws(() => it.next(), (e) => e.name === 'JqError' && e.value === 'x');
});

test('invalid paths and set errors are jq’s, to the letter', () => {
  fails('1 = 2', null, 'Invalid path expression with result 1');
  fails('(.a | 1) = 2', { a: 0 }, 'Invalid path expression with result 1');
  assert.deepEqual(run('try (.foo[-1] = 0) catch .', null), ['Out of bounds negative array index']);
  assert.deepEqual(run('try (.foo[-2] = 0) catch .', null), ['Out of bounds negative array index']);
  assert.deepEqual(run('try (.[999999999] = 0) catch .', null), ['Array index too large']);
  assert.deepEqual(run('try ("foobar" | .[1.5:3.5] = "xyz") catch .', null), ['Cannot update string slices']);
  assert.deepEqual(
    run('try ((map(select(.a == 1))[].b) = 10) catch .', [{ a: 0 }, { a: 1 }]),
    ['Invalid path expression near attempt to iterate through [{"a":1}]'],
  );
  assert.deepEqual(run('(.[{}] = 0)?', null), []);
});

test('parses like jq: `=` binds tighter than `,` and `|`, and is not associative', () => {
  assert.deepEqual(run('.a = 1, 2', null), [{ a: 1 }, 2]);
  assert.deepEqual(run('.a = 1, .b = 2', null), [{ a: 1 }, { b: 2 }]);
  assert.deepEqual(run('.a = 1 | .b = 2', null), [{ a: 1, b: 2 }]);
  noCompile('.a = 1 = 2');
});
