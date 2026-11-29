# L25-destructure-alt

`?//` joins the patterns of a binder into alternatives, tried in order: an
error matching one, or in its body, retries the next; every variable of every
alternative is bound (null where its alternative does not bind it); the last
alternative's error propagates. An alternative that matches with no bindings
yields nothing and does not retry. Only `JqError` and `Break` are retried — an
internal error, or a generator closed early, passes through, as `try` does —
and the binder guards only its own body.
