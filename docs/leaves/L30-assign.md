# L30-assign

`a = b` sets every path of `a` to each output of `b`, one whole new value per
output, on the original input: `(.a, .b) = 1` is `{"a":1,"b":1}`,
`.a = (1, 2)` is `{"a":1}` then `{"a":2}`, and `.[] = (1, 2)` on `[]` is `[]`
twice. The right side runs first and outermost, so `1 = error("x")` raises
`"x"` (not the path error) and a right side with no output yields nothing
(`1 = empty` is silent, the paths never computed). The paths are L26's
`path(a)` and the setting is L28's `setpath`, so an invalid path expression
and a bad set raise jq's errors to the letter (out-of-bounds negative index,
array index too large, cannot update string slices). A path that does not
exist yet is created through nulls (`.foo[2].bar = 1` on `{"foo":[11]}`).

`=` is not associative (`.a = 1 = 2` does not compile) and binds tighter than
`,` and `|`. Update-assignment `|=` is L29's leaf, not this one.
