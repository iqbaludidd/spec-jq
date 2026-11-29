# L24-destructure

`EXPR as [$a, $b] | ...` and `EXPR as {key: $v, $w} | ...` bind by position and by
field, after `as` and in `reduce` (and `foreach`). An array element past the end
binds null; an object field that is missing binds null. A key is evaluated with
the destructured value as `.`; a key that yields several values binds once per
value. `{$name}` binds the field of that name; `{$name: p}` binds it and
destructures it with `p`. Indexing the wrong kind raises jq's `Cannot index ...`
error, and indexing null gives null. An empty pattern is a compile error, as is
a constant non-string key.
