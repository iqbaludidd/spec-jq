// L49-fromjson: the small stateless pieces of jq's JSON text parser (DESIGN.md "Leaves", jq-1.8.2
// src/jv_parse.c — ported from jq, copyright (C) 2012 Stephen Dolan, MIT licence, see NOTICE.md):
// the number grammar jq's strtod reads, the character classes, and the hex reader.

/** Nesting past this raises "Exceeds depth limit for parsing" (jq's MAX_PARSING_DEPTH). */
export const MAX_DEPTH = 10000;
/** No value was read: the input ended, or only whitespace followed. */
export const NO_VALUE = Symbol('no-value');
/** A JSON number token, as jq's strtod reads one (leading zeros, +1, .5, 1. all accepted). */
export const NUMBER = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
/** A non-finite number token, case-insensitive like jq's strtod. */
export const SPECIAL_NUMBER = /^[+-]?(?:inf(?:inity)?|nan)$/i;
export const SIMPLE_ESCAPES = { '\\': '\\', '"': '"', '/': '/', b: '\b', f: '\f', t: '\t', n: '\n', r: '\r' };

/** A bare parser message, wrapped with its position by the caller. */
export class ParseFailure extends Error {
  constructor(message) {
    super(message);
    this.name = 'ParseFailure';
  }
}

/** The UTF-8 byte length of the code point, as jq's column counts it. */
export function utf8Length(cp) {
  return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
}

/** The value of four hex digits, or -1 when one is not a hex digit. */
export function unhex4(hex) {
  let result = 0;
  for (const ch of hex) {
    let digit;
    if (ch >= '0' && ch <= '9') digit = ch.charCodeAt(0) - 48;
    else if (ch >= 'a' && ch <= 'f') digit = ch.charCodeAt(0) - 87;
    else if (ch >= 'A' && ch <= 'F') digit = ch.charCodeAt(0) - 55;
    else return -1;
    result = (result << 4) | digit;
  }
  return result;
}

/** The double a number token reads as, or undefined when jq's strtod would reject it. */
export function parseNumberToken(token) {
  if (SPECIAL_NUMBER.test(token)) {
    if (token.toLowerCase().endsWith('nan')) return NaN;
    return token[0] === '-' ? -Infinity : Infinity;
  }
  return NUMBER.test(token) ? Number(token) : undefined;
}

/** Whether `ch` opens a string, a structure, whitespace, or a literal token. */
export function classify(ch) {
  if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') return 'whitespace';
  if (ch === '"') return 'quote';
  if (ch === '[' || ch === ',' || ch === ']' || ch === '{' || ch === ':' || ch === '}') return 'structure';
  return 'literal';
}
