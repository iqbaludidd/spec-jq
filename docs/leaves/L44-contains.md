# L44-contains

`contains(b)`: a string contains b as a substring; an array contains b when every
element of b is contained in some element of it, recursively; an object contains b
when it has every key of b and each of its values contains b's; other values of the
same kind contain b when they are equal (NaN contains nothing, not even itself).
Values of different kinds raise
`<type> (<value>) and <type> (<value>) cannot have their containment checked` at the
top level; nested inside an array or object, a kind mismatch just does not contain.
Nesting past 10,000 levels raises `Containment check too deep`.
