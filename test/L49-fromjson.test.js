// L49-fromjson: jq's JSON text parser, nan/NaN accepted, and jq's own error messages to the letter.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const caught = (filter, input, value) => assert.deepEqual(run(filter, input), [value]);

test('parses every JSON shape', () => {
  assert.deepEqual(run('fromjson', '{"a":[1,2.5,"x",true,null]}'), [{ a: [1, 2.5, 'x', true, null] }]);
  assert.deepEqual(run('fromjson', '  [1 , 2 ]  '), [[1, 2]]);
  assert.deepEqual(run('fromjson', '{}'), [{}]);
  assert.deepEqual(run('fromjson', '{"a":1,"a":2}'), [{ a: 2 }]);
  assert.deepEqual(run('fromjson', '{"":null}'), [{ '': null }]);
  assert.deepEqual(run('fromjson', '"\\u0041\\uD83D\\uDE00"'), ['A\u{1F600}']);
  assert.deepEqual(run('fromjson', '"\\udc00"'), ['\uFFFD']);
  assert.deepEqual(run('fromjson', '"a\\/b"'), ['a/b']);
});

test('reads jq numbers, including its lenient ones', () => {
  assert.deepEqual(run('fromjson', '01'), [1]);
  assert.deepEqual(run('fromjson', '+1'), [1]);
  assert.deepEqual(run('fromjson', '.5'), [0.5]);
  assert.deepEqual(run('fromjson', '1.'), [1]);
  assert.deepEqual(run('fromjson', '-.5'), [-0.5]);
  assert.strictEqual(run('fromjson', '-0')[0], -0);
  assert.ok(Object.is(run('fromjson', '-0')[0], -0));
  assert.strictEqual(run('fromjson', 'Infinity')[0], Infinity);
  assert.strictEqual(run('fromjson', '-inf')[0], -Infinity);
  assert.strictEqual(run('fromjson', 'iNfInItY')[0], Infinity);
  assert.ok(Number.isNaN(run('fromjson', 'nan')[0]));
  assert.ok(Number.isNaN(run('fromjson', 'NaN')[0]));
  assert.ok(Number.isNaN(run('fromjson', '-nan')[0]));
  assert.strictEqual(run('fromjson', '1e999')[0], Infinity);
});

test('strips a BOM and rejects a malformed one', () => {
  assert.deepEqual(run('fromjson', '\uFEFF{"a":1}'), [{ a: 1 }]);
  assert.deepEqual(run('fromjson', '\uFEFF1'), [1]);
  caught('try fromjson catch .', '\uFEFF', "Expected JSON value (while parsing '\uFEFF')");
  caught('try fromjson catch .', '\uF001{}', "Malformed BOM (while parsing '\uF001{}')");
  caught('try fromjson catch .', '\uFFFD{}', "Malformed BOM (while parsing '\uFFFD{}')");
});

test('errors on a non-string input', () => {
  fails('fromjson', 1, 'number (1) only strings can be parsed');
  fails('fromjson', null, 'null (null) only strings can be parsed');
  fails('fromjson', [1], 'array ([1]) only strings can be parsed');
  assert.deepEqual(run('try fromjson catch .', 1), ['number (1) only strings can be parsed']);
});

test('reports jq 1.8.2 parse errors to the letter', () => {
  caught('try fromjson catch .', "{'a': 123}", 'Invalid string literal; expected ", but got \' at line 1, column 5 (while parsing \'{\'a\': 123}\')');
  caught('try fromjson catch .', '{"a": }', 'Unmatched \'}\' at line 1, column 7 (while parsing \'{"a": }\')');
  caught('try fromjson catch .', '{"a" 1}', 'Expected separator between values at line 1, column 7 (while parsing \'{"a" 1}\')');
  caught('try fromjson catch .', '[1, 2', 'Unfinished JSON term at EOF at line 1, column 5 (while parsing \'[1, 2\')');
  caught('try fromjson catch .', '[1 2]', 'Expected separator between values at line 1, column 5 (while parsing \'[1 2]\')');
  caught('try fromjson catch .', '{"a":1} extra', 'Invalid numeric literal at EOF at line 1, column 13 (while parsing \'{"a":1} extra\')');
  caught('try fromjson catch .', 'tru', 'Invalid literal at EOF at line 1, column 3 (while parsing \'tru\')');
  caught('try fromjson catch .', '1e', 'Invalid numeric literal at EOF at line 1, column 2 (while parsing \'1e\')');
  caught('try fromjson catch .', '"abc', 'Unfinished string at EOF at line 1, column 4 (while parsing \'"abc\')');
  caught('try fromjson catch .', '"a\\q"', 'Invalid escape at line 1, column 5 (while parsing \'"a\\q"\')');
  caught('try fromjson catch .', '"a\\u12"', 'Invalid \\uXXXX escape at line 1, column 7 (while parsing \'"a\\u12"\')');
  caught('try fromjson catch .', '', "Expected JSON value (while parsing '')");
  caught('try fromjson catch .', '   ', "Expected JSON value (while parsing '   ')");
  caught('try fromjson catch .', '123abc', 'Invalid numeric literal at EOF at line 1, column 6 (while parsing \'123abc\')');
  caught('try fromjson catch .', '{"a":1,}', 'Expected another key-value pair at line 1, column 8 (while parsing \'{"a":1,}\')');
  caught('try fromjson catch .', '[1,]', 'Expected another array element at line 1, column 4 (while parsing \'[1,]\')');
  caught('try fromjson catch .', '"\\ud800"', 'Invalid \\uXXXX\\uXXXX surrogate pair escape at line 1, column 8 (while parsing \'"\\ud800"\')');
  caught('try fromjson catch .', '{1: 1}', "Object keys must be strings at line 1, column 3 (while parsing '{1: 1}')");
  caught('try fromjson catch .', '{ : 1}', "Expected string key before ':' at line 1, column 3 (while parsing '{ : 1}')");
  caught('try fromjson catch .', '{"a":1, "b"}', 'Objects must consist of key:value pairs at line 1, column 12 (while parsing \'{"a":1, "b"}\')');
  caught('try fromjson catch .', '1 2', "Unexpected extra JSON values (while parsing '1 2')");
  caught('try fromjson catch .', '[1 2', 'Expected separator between values at EOF at line 1, column 4 (while parsing \'[1 2\')');
  caught('try fromjson catch .', '[}', "Unmatched '}' at line 1, column 2 (while parsing '[}')");
  caught('try fromjson catch .', 'nan(1)', "Invalid numeric literal at EOF at line 1, column 6 (while parsing 'nan(1)')");
});

test('holds jq depth limits', () => {
  assert.equal(run('fromjson', '['.repeat(10000) + ']'.repeat(10000)).length, 1);
  assert.equal(run('fromjson', '{"a":'.repeat(5000) + '1' + '}'.repeat(5000)).length, 1);
  assert.throws(
    () => run('fromjson', '['.repeat(10001) + ']'.repeat(10001)),
    (e) => e.name === 'JqError' && e.value.startsWith('Exceeds depth limit for parsing at line 1, column 10001'),
  );
  assert.throws(
    () => run('fromjson', '{"a":'.repeat(5001) + '1' + '}'.repeat(5001)),
    (e) => e.name === 'JqError' && e.value.startsWith('Exceeds depth limit for parsing at line 1, column 25001'),
  );
});
