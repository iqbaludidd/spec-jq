// L45-inside (claim group G04-contains): the builtin inside(b), contains turned round: `a | inside(b)` is
// `b | contains(a)`, including its error, which names b first. Its row is in DESIGN.md "Leaves".

import { defineBuiltin } from '../core/registry.js';
import { containsValue } from './contains.js';

function inside(input, arg) {
  return containsValue(arg, input);
}

defineBuiltin({ name: 'inside', arity: 1, fn: inside });
