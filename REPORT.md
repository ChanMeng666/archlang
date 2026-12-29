# Parser, expressions and names

Audited `origin/main` at `f405442b7` with Node 24.22.3 and npm 11.19.1. This branch contains only original, synthetic plans embedded in the replay and this report.

## Deduplication

I checked [the cards](docs/plans/product-roadmap/cards.md) first, then the referenced change history where the card was only a pointer. I grouped symptoms by the code responsible. A failed hint and its retry count as separate inputs, with each source attributed to just one finding. The editor's rename restrictions (RM9.560, RM9.712), previously documented array index truncation (RM9.564) and the UTF-16 documentation correction (RM9.186) are outside the new findings.

## Replay

From the repository root run `npm ci`, `npm run build`, then `node report/run.mjs`. Optional prefixes such as `node report/run.mjs F1.` print the matching inputs, including controls. No file writes by the replay. Counts cover distinct complete .arch sources in this fixed corpus, including negative controls and repair attempts. Exploratory reductions, repeated CLI checks and individual diagnostics do not inflate the count. An expected rejection with the right location is a pass. An unexpected exception stops the run.

Output excerpts below use `compile().diagnostics` with warning codes only and `describe().rooms` on success. Offsets are half-open UTF-16 indices per [the public contract](docs/language-reference.md#L6506). A null span in the replay represents an omitted field. P1 indicates a silent wrong plan, P2 an incorrect acceptance, rejection or unusable diagnostic.

## Confirmed findings

The first checkpoint has **24 plans, 12 with problems, 4 findings**.

### F1 · P1 · A declaration named like a boolean literal silently changes the selected branch

```arch
plan "P" { let true = false if true { room at (0,0) size 1mx1m } }
```

Run `node report/run.mjs F1.`. Actual output includes `"errors":[],"warnings":[]` and `"id":"room_1","box":{"x":0,"y":0,"w":1000,"h":1000}`. Calling `let f(false) = false` with 10 similarly labels the room `false`. The spelling helper even suggests `did you mean "true"?` for `tre` after `let true = 1000`. Taking that suggestion changes `E_UNKNOWN_REF` to a locationless `E_TYPE`.

The [reference](docs/language-reference.md#L330) defines `true` and `false` as booleans, and [bindings](docs/language-reference.md#L531) give a name a value. Reject an unreadable binding at its declaration and omit it from suggestions. If shadowing is intended, the test condition must be false and the room absent. Using `flag`, `n` and `w` respectively gives no room, label `10` and width 1000 with no errors.

In `src/parser.ts`, `#declName`, `#parseLet` and `#parseParams` accept the names. In `src/expr.ts`, `parseAtom` takes the literal before lookup while `nearest` still sees the binding. No matching card. RM9.560 concerns editor renames and RM9.664 concerns function names suggested as values.

### F2 · P2 · Assignment can overwrite a built-in without a declaration

```arch
plan "P" { max = 1 room at (0,0) size 1mx1m label "{max}" }
```

Run `node report/run.mjs F2.`. Actual output has `"errors":[]`, `W_REASSIGN_DEPRECATED` and label `"1"`. Expected a located `E_ASSIGN_UNDEF` as for `other = 1`. [Reassignment](docs/language-reference.md#L549) says “Assigning a name that was never `let`-bound is an error.” [Built-ins](docs/language-reference.md#L1035) are frozen and shadowable by `let`. The suggested new binding `let max = 1` succeeds without the warning.

`src/ir.ts` (`resolveBody`) creates the parent built-in scope. `src/ir/expand.ts` (`Scope.owner`, `expandScopeFrame` assignment arm) walks into it and writes to it. No matching card. RM9.635 covers aliases, imports and expression diagnostics.

### F3 · P2 · A type error on a literal has no source position

```arch
plan "P" { if 1 {} }
```

Run `node report/run.mjs F3.`. Actual output is `E_TYPE Expected a boolean but got number` with no span, plus the unrelated whole-plan warning `W_EMPTY_PLAN`. A coordinate or size of `true` gives `E_TYPE Expected a number but got boolean`, also without a span. Expected `[14,15)` covering `1` above, or the explicit wrong token in each variant. [The condition must be boolean](docs/language-reference.md#L898). The repository's [diagnostic rule](AGENTS.md#L22) requires a source span. Substituting a boolean condition or numeric length clears each error.

`src/expr.ts` (`parseAtom`, `exprSpan`) creates numeric and boolean atoms without spans. `src/ir/expand.ts` (`expandScopeFrame`) and `src/ir.ts` (`evalNum`) pass the missing value on. No matching card. RM9.186 concerns offset units, RM9.660 covered context and spelling.

### F4 · P2 · String syntax errors underline the next outer token

```arch
plan "P" { let a="}" let b=2 }
```

Run `node report/run.mjs F4.`. Actual `E_PARSE Unexpected "}" in string (use \} for a literal brace)` covers `[21,24)` (`let`). The unescaped brace is at `[18,19)`. A bad character in `"中{1 @}"` underlines the plan's closing brace. An incomplete `"中{1+}"` before a room reports `Expected a value but found end of input` on `room`.

[The E_PARSE entry](docs/error-codes.md#L2340) says the offending text is “at this span”. Underline the brace, bad character or missing operand inside the string. Escaping the actual brace as [documented](docs/language-reference.md#L527) works. The arithmetic control `"中{1/0}"` correctly points at `1/0`.

`src/expr.ts` (`parseTemplate`, `tokensOver`) delegates syntax failures without a shifted token. `src/parser.ts` (`#fail`) falls back to the outer lookahead. No matching card. RM9.635 fixed an unfinished string span past EOF, a different path.
