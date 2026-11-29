# L49-fromjson

`fromjson` parses a JSON text the way jq 1.8.2's own parser does: a hand-rolled
scanner over the input, a stack of open containers and object keys, and jq's
error messages to the letter, each with its line and column (columns count
UTF-8 bytes) and `(while parsing '<input>')` on the end. `nan` and `NaN` read
as NaN, `inf` and `Infinity` (any case) as Infinity, and jq's lenient numbers
(`01`, `+1`, `.5`, `1.`) are accepted. A leading U+FEFF is stripped; any
other U+F000–U+FFFF opener is a malformed BOM. Nesting past 10,000 stack
entries raises `Exceeds depth limit for parsing`. A non-string input raises
`<type> (<value>) only strings can be parsed`. Numbers come back as plain JS
doubles; keeping a literal's text is wave 4's L84.
