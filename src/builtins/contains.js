// L44-contains (claim group G04-contains): the builtin contains(b). Its row is in DESIGN.md "Leaves".
// jq-1.8.2's contains (src/jv.c jv_contains, src/builtin.c): a string contains b as a substring; an array
// contains b when every element of b is contained in some element of it, recursively; an object contains b
// when it has every key of b and each of its values contains b's; other values of the same kind contain b
// when they are equal (NaN contains nothing, not even itself). Values of different kinds raise
// "<type> (<value>) and <type> (<value>) cannot have their containment checked" at the top level; nested
// inside an array or object, a kind mismatch just does not contain. Nesting past 10,000 levels raises
// "Containment check too deep".

import { JqError } from '../core/errors.js';
import { typeError2 } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { typeOf } from '../core/value.js';

const MAX_DEPTH = 10000;

/** The deepest nesting of `value` (0 for a scalar), measured with an explicit stack, not recursion. */
function depthOf(value) {
  let deepest = 0;
  const pending = [[value, 0]];
  while (pending.length > 0) {
    const [current, level] = pending.pop();
    if (level > deepest) deepest = level;
    if (Array.isArray(current)) {
      for (let i = current.length - 1; i >= 0; i -= 1) pending.push([current[i], level + 1]);
    } else if (typeof current === 'object' && current !== null) {
      for (const key of Object.keys(current)) pending.push([current[key], level + 1]);
    }
  }
  return deepest;
}

/** Whether `a` contains `b`, recursing at `depth` (one frame per level, so the depth guard fires first). */
export function containsValue(a, b, depth = 0) {
  if (depth > MAX_DEPTH) throw new JqError('Containment check too deep');
  if (depth === 0 && depthOf(a) > MAX_DEPTH && depthOf(b) > MAX_DEPTH) {
    throw new JqError('Containment check too deep');
  }
  const kind = typeOf(a);
  if (kind !== typeOf(b)) {
    if (depth === 0) throw typeError2(a, b, 'cannot have their containment checked');
    return false;
  }
  if (kind === 'string') return a.includes(b);
  if (kind === 'array') {
    for (const y of b) {
      let found = false;
      for (const x of a) {
        if (containsValue(x, y, depth + 1)) {
          found = true;
          break;
        }
      }
      if (!found) return false;
    }
    return true;
  }
  if (kind === 'object') {
    for (const key of Object.keys(b)) {
      if (!Object.hasOwn(a, key) || !containsValue(a[key], b[key], depth + 1)) return false;
    }
    return true;
  }
  return a === b;
}

function contains(input, arg) {
  return containsValue(input, arg);
}

defineBuiltin({ name: 'contains', arity: 1, fn: contains });
