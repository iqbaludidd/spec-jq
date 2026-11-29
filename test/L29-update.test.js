// L29-update: `a |= f` (the first output of f only, an empty update deleting the path, sets in path order on the
// value as it stands) and map_values(f), with jq's messages for the error cases.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('sets a field, creating missing keys on the way', () => {
  assert.deepEqual(run('.foo |= .+1', { foo: 42 }), [{ foo: 43 }]);
  assert.deepEqual(run('.a |= .+1', null), [{ a: 1 }]);
  assert.deepEqual(run('.a.b |= 1', {}), [{ a: { b: 1 } }]);
  assert.deepEqual(run('.a[0] |= 1', {}), [{ a: [1] }]);
  assert.deepEqual(run('.[-1] |= 9', [1, 2, 3]), [[1, 2, 9]]);
  assert.deepEqual(run('.[1:3] |= [9]', [0, 1, 2, 3, 4]), [[0, 9, 3, 4]]);
  assert.deepEqual(run('. |= .+1', 1), [2]);
  assert.deepEqual(run('.a |= .', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('.a |= (.[0])', { a: [5, 6] }), [{ a: 5 }]);
  assert.deepEqual(run('.[0].a |= {"old":., "new":(.+1)}', [{ a: 1, b: 2 }]), [[{ a: { old: 1, new: 2 }, b: 2 }]]);
});

test('updates every path of an iteration, in order', () => {
  assert.deepEqual(run('.[] |= .+1', [1, 2, 3]), [[2, 3, 4]]);
  assert.deepEqual(run('.[] |= .+1', { a: 1, b: 2 }), [{ a: 2, b: 3 }]);
  assert.deepEqual(run('.[] |= 1', []), [[]]);
  assert.deepEqual(run('.[] |= select(. % 2 == 0)', [0, 1, 2, 3, 4, 5]), [[0, 2, 4]]);
  assert.deepEqual(run('(.[] | select(. >= 2)) |= empty', [1, 5, 3, 0, 7]), [[1, 0]]);
  assert.deepEqual(run('def inc(x): x |= .+1; inc(.[].a)', [{ a: 1, b: 2 }, { a: 2, b: 4 }, { a: 7, b: 8 }]),
    [[{ a: 2, b: 2 }, { a: 3, b: 4 }, { a: 8, b: 8 }]]);
  assert.deepEqual(run('.foo[1,4,2,3] |= empty', { foo: [0, 1, 2, 3, 4, 5] }), [{ foo: [0, 5] }]);
});

test('takes only the first output of the update, running it no further', () => {
  assert.deepEqual(run('.a |= (1,2)', { a: 0 }), [{ a: 1 }]);
  assert.deepEqual(run('.a |= (1, error("x"))', { a: 0 }), [{ a: 1 }]);
  assert.deepEqual(run('.a |= (., .)', { a: 1 }), [{ a: 1 }]);
});

test('an empty update deletes, every such path together at the end', () => {
  assert.deepEqual(run('.a |= empty', { a: 1, b: 2 }), [{ b: 2 }]);
  assert.deepEqual(run('. |= empty', { a: 1 }), [null]);
  assert.deepEqual(run('.[] |= empty', [1, 2, 3]), [[]]);
  assert.deepEqual(run('.[1:3] |= empty', [0, 1, 2, 3, 4]), [[0, 3, 4]]);
  assert.deepEqual(run('(.a, .a.b) |= empty', { a: { b: 1 } }), [{}]);
  assert.deepEqual(run('(.a.b, .a) |= empty', { a: { b: 1 } }), [{}]);
  assert.deepEqual(run('(.a, .a) |= empty', { a: 1, b: 2 }), [{ b: 2 }]);
});

test('sets run in path order on the value as it stands', () => {
  assert.deepEqual(run('(.a, .a) |= .+1', { a: 1 }), [{ a: 3 }]);
  assert.deepEqual(run('(.a.b, .a) |= 1', { a: { b: 2 } }), [{ a: 1 }]);
  fails('(.a, .a.b) |= 1', { a: { b: 2 } }, 'Cannot index number with string ("b")');
  fails('(.a, .a.b) |= if . == 2 then empty else 1 end', { a: { b: 2 } }, 'Cannot index number with string ("b")');
  fails('(.a.b, .a) |= if . == 2 then empty else 1 end', { a: { b: 2 } }, 'Cannot delete fields from number');
});

test('a left side that is no path raises jq’s invalid-path message', () => {
  fails('(1,2) |= .+1', null, 'Invalid path expression with result 1');
  assert.deepEqual(run('try ((map(select(.a == 1))[].a) |= .+1) catch .', [{ a: 0 }, { a: 1 }]),
    ['Invalid path expression near attempt to iterate through [{"a":1}]']);
});

test('errors of the update and of indexing propagate', () => {
  fails('.a |= 1', 5, 'Cannot index number with string ("a")');
  fails('.a |= .+1', 'str', 'Cannot index string with string ("a")');
  fails('.a |= .b', { a: 1 }, 'Cannot index number with string ("b")');
  fails('.a.b |= 1', { a: 5 }, 'Cannot index number with string ("b")');
  fails('.a |= error', { a: 1 }, 1);
  fails('.a |= if . == 1 then error("x") else . end', { a: 1, b: 2 }, 'x');
  fails('(.a, .b) |= if . == 2 then error("x") else . end', { a: 1, b: 2 }, 'x');
});

test('an optional step that cannot index gives no path and no change', () => {
  assert.deepEqual(run('.a? |= 1', 5), [5]);
  assert.deepEqual(run('.[]? |= 1', 5), [5]);
  assert.deepEqual(run('.a? |= 1', { a: 1 }), [{ a: 1 }]);
});

test('precedence and variables', () => {
  assert.deepEqual(run('.a |= 1 | .b', { a: 1, b: 2 }), [2]);
  assert.deepEqual(run('.a | .b |= 1', { a: { b: 2 } }), [{ b: 1 }]);
  assert.deepEqual(run('.a |= 1, .b |= 2', { a: 0, b: 0 }), [{ a: 1, b: 0 }, { a: 0, b: 2 }]);
  assert.deepEqual(run('. as $x | .a |= $x.b', { a: 1, b: 5 }), [{ a: 5, b: 5 }]);
  assert.deepEqual(run('.a |= .a', { a: { a: 9 } }), [{ a: 9 }]);
  assert.deepEqual(run('def f: .a |= .+1; f', { a: 1 }), [{ a: 2 }]);
  assert.deepEqual(run('(.a, .b) |= .', { a: 1, b: 2 }), [{ a: 1, b: 2 }]);
});

test('update through getpath with try/catch', () => {
  assert.deepEqual(
    run('.[] | try (getpath(["a",0,"b"]) |= 5) catch .',
      [null, { b: 0 }, { a: 0 }, { a: null }, { a: [0, 1] }, { a: { b: 1 } }, { a: [{}] }, { a: [{ c: 3 }] }]),
    [
      { a: [{ b: 5 }] },
      { b: 0, a: [{ b: 5 }] },
      'Cannot index number with number (0)',
      { a: [{ b: 5 }] },
      'Cannot index number with string ("b")',
      'Cannot index object with number (0)',
      { a: [{ b: 5 }] },
      { a: [{ c: 3, b: 5 }] },
    ]);
  assert.deepEqual(run('. |= try . catch .', 1), [1]);
  assert.deepEqual(run('. |= try 2', 1), [2]);
  assert.deepEqual(run('. |= try 2 catch 3', 1), [2]);
});

test('map_values is .[] |= f', () => {
  assert.deepEqual(run('map_values(.+1)', [0, 1, 2]), [[1, 2, 3]]);
  assert.deepEqual(run('map_values(.+1)', { a: 1, b: 2 }), [{ a: 2, b: 3 }]);
  assert.deepEqual(run('map_values(.)', { a: { b: 1 } }), [{ a: { b: 1 } }]);
  assert.deepEqual(run('map_values(empty)', [1, 2]), [[]]);
  assert.deepEqual(run('map_values(empty)', { a: 1 }), [{}]);
  assert.deepEqual(run('map_values((1,2))', [0]), [[1]]);
  fails('map_values(.+1)', 5, 'Cannot iterate over number (5)');
  fails('map_values(.)', null, 'Cannot iterate over null (null)');
});
