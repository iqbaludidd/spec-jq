// L30-assign: plain assignment `a = b`, one whole new value for each output of b (DESIGN.md "Leaves"),
// after jq-1.8.2's assignment (src/compile.c gen_assign): for each output of b, every path of a is set to
// it, on the original input. The right side runs first and outermost, so `1 = error("x")` raises "x" (not
// the path error), `.[] = error("x")` on [] raises, and `.[] = (1, 2)` on [] yields [] twice; a right side
// with no output yields nothing and the paths are never computed (`1 = empty` is silent). The paths come
// from L26's pathsOf, so an invalid path expression raises jq's error (`.[]` through a scalar, a result
// that is no path), and the setting itself is L28's setPath, so its errors are jq's to the letter
// (out-of-bounds negative index, array index too large, cannot update string slices).

import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { pathsOf } from './paths.js';
import { setPath } from './setpath.js';

function parseAssign(p, left, token) {
  return { kind: 'Assign', left, right: p.parseRight(token) };
}

/** `a = b`: for each output of b, the input with every path of a set to it. */
function* evaluateAssign(node, input, env) {
  for (const value of evaluate(node.right, input, env)) {
    let out = input;
    for (const path of pathsOf(node.left, input, env)) out = setPath(out, path, value);
    yield out;
  }
}

defineSyntax('infix', '=', parseAssign);
defineNode('Assign', evaluateAssign);
