// L49-fromjson: the builtin fromjson, jq's JSON text parser (DESIGN.md "Leaves", jq-1.8.2 src/jv_parse.c).
// Ported from jq's scanner (https://github.com/jqlang/jq): jq is copyright (C) 2012 Stephen Dolan, MIT
// licence — see NOTICE.md for its copyright and permission notice, which applies to this port.
// The scanner reads one character at a time, a stack of open containers and object keys, a token buffer
// for literals, and jq's own error messages to the letter, each with its line and column (columns count UTF-8
// bytes, as jq's do) and "(while parsing '<input>')" on the end. Numbers are plain JS doubles (wave 4's L84
// is where fromjson keeps a literal); nan/NaN read as NaN, inf/Infinity as Infinity.

import { JqError } from '../core/errors.js';
import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { newObject } from '../core/value.js';
import { MAX_DEPTH, NO_VALUE, SIMPLE_ESCAPES, ParseFailure, utf8Length, unhex4, parseNumberToken, classify } from './fromjson/text.js';

class Parser {
  constructor(text) {
    this.text = text;
    this.i = 0;
    this.line = 1;
    this.column = 0;
    this.stack = [];
    this.hasNext = false;
    this.nextValue = undefined;
    this.token = '';
    this.content = '';
    this.state = 'normal';
  }

  fail(message) {
    throw new JqError(`${message} at line ${this.line}, column ${this.column} (while parsing '${this.text}')`);
  }

  failEof(message) {
    throw new JqError(`${message} at EOF at line ${this.line}, column ${this.column} (while parsing '${this.text}')`);
  }

  failPlain(message) {
    throw new JqError(`${message} (while parsing '${this.text}')`);
  }

  checkDone() {
    return this.stack.length === 0 && this.hasNext;
  }

  advance(cp) {
    this.column += utf8Length(cp);
    if (cp === 0x0a) {
      this.line += 1;
      this.column = 0;
    }
  }

  setValue(value) {
    if (this.hasNext) throw new ParseFailure('Expected separator between values');
    this.nextValue = value;
    this.hasNext = true;
  }

  checkLiteral() {
    if (this.token.length === 0) return;
    const first = this.token[0];
    let pattern = null;
    let literal;
    if (first === 't') { pattern = 'true'; literal = true; }
    else if (first === 'f') { pattern = 'false'; literal = false; }
    else if (first === "'") throw new ParseFailure('Invalid string literal; expected ", but got \'');
    else if (first === 'n' && this.token.length > 1 && this.token[1] === 'u') { pattern = 'null'; literal = null; }
    if (pattern !== null) {
      if (this.token !== pattern) throw new ParseFailure('Invalid literal');
      this.setValue(literal);
    } else {
      const number = parseNumberToken(this.token);
      if (number === undefined) throw new ParseFailure('Invalid numeric literal');
      this.setValue(number);
    }
    this.token = '';
  }

  decodeEscape(raw, at) {
    const esc = raw[at + 1];
    if (esc === undefined) this.fail('Expected escape character at end of string');
    if (esc in SIMPLE_ESCAPES) return [SIMPLE_ESCAPES[esc], at + 2];
    if (esc !== 'u') this.fail('Invalid escape');
    if (at + 6 > raw.length) this.fail('Invalid \\uXXXX escape');
    const cp = unhex4(raw.slice(at + 2, at + 6));
    if (cp < 0) this.fail('Invalid characters in \\uXXXX escape');
    if (cp >= 0xd800 && cp <= 0xdbff) {
      if (at + 12 > raw.length || raw[at + 6] !== '\\' || raw[at + 7] !== 'u') {
        this.fail('Invalid \\uXXXX\\uXXXX surrogate pair escape');
      }
      const low = unhex4(raw.slice(at + 8, at + 12));
      if (low < 0xdc00 || low > 0xdfff) this.fail('Invalid \\uXXXX\\uXXXX surrogate pair escape');
      return [String.fromCodePoint(0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00)), at + 12];
    }
    if (cp >= 0xdc00 && cp <= 0xdfff) return ['\uFFFD', at + 6];
    return [String.fromCodePoint(cp), at + 6];
  }

  decodeString(raw) {
    let out = '';
    let i = 0;
    while (i < raw.length) {
      if (raw[i] === '\\') {
        const [text, next] = this.decodeEscape(raw, i);
        out += text;
        i = next;
      } else {
        if (raw.charCodeAt(i) < 0x20) {
          this.fail('Invalid string: control characters from U+0000 through U+001F must be escaped');
        }
        out += raw[i];
        i += 1;
      }
    }
    return out;
  }

  scanString(ch) {
    if (ch === '"' && this.state === 'string') {
      const decoded = this.decodeString(this.content);
      this.state = 'normal';
      this.setValue(decoded);
      if (!this.checkDone()) return null;
      const value = this.nextValue;
      this.hasNext = false;
      return { done: true, value };
    }
    this.content += ch;
    this.state = ch === '\\' && this.state === 'string' ? 'escape' : 'string';
    return null;
  }

  // As jq's scan does: a value that completes here is banked first (so a following structure character sees
  // no pending value, exactly as jq's does), the character is still processed, and the scan reports done when
  // a value completed either before or after that character; an error from the character wins over the value.
  scanNormal(ch) {
    const kind = classify(ch);
    let done = null;
    if (kind !== 'literal') {
      this.checkLiteral();
      if (this.checkDone()) {
        done = this.nextValue;
        this.hasNext = false;
      }
    }
    if (kind === 'literal') this.token += ch;
    else if (kind === 'quote') {
      this.state = 'string';
      this.content = '';
    } else if (kind === 'structure') this.parseToken(ch);
    if (this.checkDone()) {
      done = this.nextValue;
      this.hasNext = false;
    }
    return done === null ? null : { done: true, value: done };
  }

  parseToken(ch) {
    if (ch === '[' || ch === '{') this.openContainer(ch);
    else if (ch === ':') this.colon();
    else if (ch === ',') this.comma();
    else if (ch === ']') this.closeArray();
    else this.closeObject();
  }

  openContainer(ch) {
    if (this.stack.length >= MAX_DEPTH) this.fail('Exceeds depth limit for parsing');
    if (this.hasNext) this.fail('Expected separator between values');
    this.stack.push(ch === '[' ? { kind: 'array', value: [] } : { kind: 'object', value: newObject() });
  }

  colon() {
    if (!this.hasNext) this.fail("Expected string key before ':'");
    const top = this.stack[this.stack.length - 1];
    if (this.stack.length === 0 || top.kind !== 'object') this.fail("':' not as part of an object");
    if (typeof this.nextValue !== 'string') this.fail('Object keys must be strings');
    this.stack.push({ kind: 'key', value: this.nextValue });
    this.hasNext = false;
  }

  comma() {
    if (!this.hasNext) this.fail("Expected value before ','");
    if (this.stack.length === 0) this.fail("',' not as part of an object or array");
    const top = this.stack[this.stack.length - 1];
    if (top.kind === 'array') {
      top.value.push(this.nextValue);
      this.hasNext = false;
    } else if (top.kind === 'key') {
      const obj = this.stack[this.stack.length - 2];
      obj.value[top.value] = this.nextValue;
      this.stack.pop();
      this.hasNext = false;
    } else {
      this.fail('Objects must consist of key:value pairs');
    }
  }

  closeArray() {
    const top = this.stack[this.stack.length - 1];
    if (this.stack.length === 0 || top.kind !== 'array') this.fail("Unmatched ']'");
    if (this.hasNext) {
      top.value.push(this.nextValue);
      this.hasNext = false;
    } else if (top.value.length !== 0) {
      this.fail('Expected another array element');
    }
    this.nextValue = this.stack.pop().value;
    this.hasNext = true;
  }

  closeObject() {
    if (this.stack.length === 0) this.fail("Unmatched '}'");
    if (this.hasNext) {
      const top = this.stack[this.stack.length - 1];
      if (top.kind !== 'key') this.fail('Objects must consist of key:value pairs');
      const obj = this.stack[this.stack.length - 2];
      obj.value[top.value] = this.nextValue;
      this.stack.pop();
      this.hasNext = false;
    } else {
      const top = this.stack[this.stack.length - 1];
      if (top.kind !== 'object') this.fail("Unmatched '}'");
      if (Object.keys(top.value).length !== 0) this.fail('Expected another key-value pair');
    }
    this.nextValue = this.stack.pop().value;
    this.hasNext = true;
  }

  stripBom() {
    if (this.text.length === 0) return;
    const first = this.text.codePointAt(0);
    if (first === 0xfeff) {
      this.i = 1;
      return;
    }
    if (first >= 0xf000 && first <= 0xffff) this.failPlain('Malformed BOM');
  }

  parseOne() {
    while (this.i < this.text.length) {
      const cp = this.text.codePointAt(this.i);
      const ch = String.fromCodePoint(cp);
      this.i += ch.length;
      this.advance(cp);
      let done;
      try {
        done = this.state === 'normal' ? this.scanNormal(ch) : this.scanString(ch);
      } catch (error) {
        if (error instanceof ParseFailure) this.fail(error.message);
        throw error;
      }
      if (done !== null) return done.value;
    }
    if (this.state !== 'normal') this.failEof('Unfinished string');
    try {
      this.checkLiteral();
    } catch (error) {
      if (error instanceof ParseFailure) this.failEof(error.message);
      throw error;
    }
    if (this.stack.length !== 0) this.failEof('Unfinished JSON term');
    if (this.hasNext) {
      const value = this.nextValue;
      this.hasNext = false;
      return value;
    }
    return NO_VALUE;
  }

  parse() {
    this.stripBom();
    const first = this.parseOne();
    if (first === NO_VALUE) this.failPlain('Expected JSON value');
    const second = this.parseOne();
    if (second !== NO_VALUE) this.failPlain('Unexpected extra JSON values');
    return first;
  }
}

/** jq's fromjson: the input must be a string, then jq's JSON text parser reads it. */
function fromjson(input) {
  if (typeof input !== 'string') throw typeError(input, 'only strings can be parsed');
  return new Parser(input).parse();
}

defineBuiltin({ name: 'fromjson', arity: 0, fn: fromjson });
