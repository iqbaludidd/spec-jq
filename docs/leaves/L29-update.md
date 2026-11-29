# L29-update

`a |= f` updates every path of `a`: the paths are gathered first, then each is set to the first output of `f` run
on the value the path holds in the value as it stands — `f` runs no further, so `.a |= (1, 2)` sets 1 — and a path
whose update has no output is deleted, all such paths together at the end, so `.[] |= empty` on an array gives `[]`
and `. |= empty` gives `null`. Sets run in path order on the accumulated value: `(.a, .a) |= .+1` on `{"a":1}` gives
`{"a":3}`, and `(.a, .a.b) |= 1` on `{"a":{"b":2}}` raises `Cannot index number with string ("b")` at the second set.
A left side that is no path raises `Invalid path expression with result <value>`, as `(1,2) |= .+1` does. Missing
keys are created on the way down (`null` takes any key, becoming an object or an array), and slices are set and
deleted through `setpath`/`delpaths`. An optional step that cannot index gives no path and no change (`.a? |= 1` on
`5` is `5`).

`map_values(f)` is `.[] |= f`: it updates every value of an array or an object, and on anything else it raises
jq's iteration error — `Cannot iterate over number (5)` on a number, `Cannot iterate over null (null)` on null.
