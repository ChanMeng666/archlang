# Parser, expressions and names

Audited `origin/main` at `f405442b7` with Node 24.22.3 and npm 11.19.1. All .arch inputs are original synthetic plans built by the replay.

## Deduplication

I checked [the cards](docs/plans/product-roadmap/cards.md) first, then the referenced change history where the card was only a pointer. I grouped symptoms by the code responsible. A failed hint and its retry count as separate inputs, with each source attributed to just one finding. The editor's rename restrictions (RM9.560, RM9.712), previously documented array index truncation (RM9.564) and the UTF-16 documentation correction (RM9.186) are outside the new findings.

## Replay

From the repository root run `npm ci`, `npm run build`, then `node report/run.mjs`. Optional prefixes such as `node report/run.mjs F1.` print the matching inputs, including controls. No file writes by the replay. Counts cover distinct complete .arch sources in this fixed corpus, including negative controls and repair attempts. Exploratory reductions, repeated CLI checks and individual diagnostics do not inflate the count. An expected rejection with the right location is a pass. An unexpected exception stops the run.

Output excerpts below use `compile().diagnostics` with warning codes only and `describe().rooms` on success. Offsets are half-open UTF-16 indices per [the public contract](docs/language-reference.md#L6506). A null span in the replay represents an omitted field. P1 indicates a silent wrong plan, P2 an incorrect acceptance, rejection or unusable diagnostic.

[The independent oracle](report/decimal.mjs) parses decimal digits into BigInt coefficients and powers of ten. It keeps fractions exact through division, subtracts the truncated quotient times the divisor for a signed remainder and rounds by comparing twice the leftover with the denominator. It never passes through a JS floating-point number. The fixed-seed generator (33) covers 80 mixed feet/inches, 80 metric conversions 80 signed expressions and 48 further quotient checks. Other controls include fractions with 81 or more decimal places around 63.5 mm, tiny equal quotients through 10⁻³⁰⁰, overflow, model limits, negative and rounded-zero divisors, short-circuiting, index bounds, empty and descending ranges, and the 100,000-item and 10,000-iteration caps. Each zero divisor has a nonzero counterpart.

For CLI spot checks pipe the source and a newline to `npm run -s cli -- compile - --json` (F4.parse) or `npm run -s cli -- describe - --json` (F5.loop). They returned `"span":[25,29]` and a single room respectively.

The id matrix uses 67 simple names (including `wall`, `Wall` and `WALL`) and six compound keywords, each in four positions. The simple names all passed. Five case-only pairs stayed distinct and a genuine duplicate produced `E_DUP_ID`. The text matrix checks Chinese, Arabic, Hebrew, mixed directions, composed and decomposed accents, zero-width characters, emoji and names up to 8,192 UTF-16 units. Expanded and escaped braces, retained label contents and evaluator error offsets passed. Eight non-ASCII id probes produced located parse errors. This checks source text and semantic output, with no assumption about font shaping.

For F9 the script extracts each proposed word from the diagnostic and recompiles the changed source. A bad hint counts against the plan that offered it. A retry correctly rejecting a malformed call passes its own diagnostic check. AF116 and AF117 propose measurement tools. They do not already track these individual failures.

## Confirmed findings

**784 distinct plans. 43 showed a confirmed problem.** The 12 causes below comprise two P1s and ten P2s. Of the remaining 741 inputs, 730 passed their checks and 11 are observations only. No compiler exception occurred. Every returned error was checked for an `E_*` code and a nonempty, in-bounds span. The targeted position tests additionally inspected which token that span covered. Five inputs lacked an error span, including F1's suggested replacement. A wrong location is counted even if the error itself is justified.

| Severity | Plans per finding | Total plans |
| --- | --- | ---: |
| P1 | F1 4, F5 3 | 7 |
| P2 | F2 1, F6 4, F7 1, F8 12, F9 4, F10 1, F11 3, F12 2, F3 4, F4 4 | 36 |

Severity is assigned to the cause. For example, F1 includes the bad suggestion as well as the silent branch error. IDs preserve the order in which findings were recorded.

### F1 · P1 · A declaration named like a boolean literal silently changes the selected branch

```arch
plan "P" { let true = false if true { room at (0,0) size 1mx1m } }
```

Run `node report/run.mjs F1.`. Actual output includes `"errors":[],"warnings":[]` and `"id":"room_1","box":{"x":0,"y":0,"w":1000,"h":1000}`. Calling `let f(false) = false` with 10 similarly labels the room `false`. The spelling helper even suggests `did you mean "true"?` for `tre` after `let true = 1000`. Taking that suggestion changes `E_UNKNOWN_REF` to a locationless `E_TYPE`.

The [reference](docs/language-reference.md#L330) defines `true` and `false` as booleans, and [bindings](docs/language-reference.md#L531) give a name a value. Reject an unreadable binding at its declaration and omit it from suggestions. If shadowing is intended, the test condition must be false and the room absent. Using `flag`, `n` and `w` respectively gives no room, label `10` and width 1000 with no errors.

In `src/parser.ts`, `#declName`, `#parseLet` and `#parseParams` accept the names. In `src/expr.ts`, `parseAtom` takes the literal before lookup while `nearest` still sees the binding. No matching card. RM9.560 concerns editor renames and RM9.664 concerns function names suggested as values.

### F5 · P1 · A two-item integer range silently drops a room

```arch
plan "P" { for i in 9007199254740994..9007199254740996 { room at ((i-9007199254740994)*1000,0) size 1mx1m } }
```

Run `node report/run.mjs F5.`. Actual result has `"errors":[],"warnings":[]` and only `room_1` at x = 0. The shorter label probe `{len(9007199254740994..9007199254740996)}` reads `1`, also for the negative counterpart in the script.

[Ranges are half-open](docs/language-reference.md#L503) and [for binds each item in order](docs/language-reference.md#L897). Both endpoints are exactly representable. Their difference is 2, so expect rooms at 0 and 1000 mm, as with the rebased `0..2` control. If the intermediate integer cannot be represented, reject the range at its span. The [model limit](docs/language-reference.md#L486) applies to the resulting coordinates here.

`src/expr.ts` (`evalExpr`, range arm) adds one in binary64. The halfway value rounds up to the exclusive endpoint. `src/ir/expand.ts` (`expandScopeFrame`) sees one item. No matching card. RM9.711 concerns geometric comparisons.

### F2 · P2 · Assignment can overwrite a built-in without a declaration

```arch
plan "P" { max = 1 room at (0,0) size 1mx1m label "{max}" }
```

Run `node report/run.mjs F2.`. Actual output has `"errors":[]`, `W_REASSIGN_DEPRECATED` and label `"1"`. Expected a located `E_ASSIGN_UNDEF` as for `other = 1`. [Reassignment](docs/language-reference.md#L549) says “Assigning a name that was never `let`-bound is an error.” [Built-ins](docs/language-reference.md#L1035) are frozen and shadowable by `let`. The suggested new binding `let max = 1` succeeds without the warning.

`src/ir.ts` (`resolveBody`) creates the parent built-in scope. `src/ir/expand.ts` (`Scope.owner`, `expandScopeFrame` assignment arm) walks into it and writes to it. No matching card. RM9.635 covers aliases, imports and expression diagnostics.

### F6 · P2 · Interpolation changes an exact integer into a fraction

```arch
plan "P" { room at (0,0) size 1mx1m label "{150000000000002}" }
```

Run `node report/run.mjs F6.`. Actual label `"150000000000001.97"`, no diagnostic. Both signs and `str()` agree. Expected `"150000000000002"`. This integer is below 2⁵³ and rounding to three places leaves it intact. Subtracting 150000000000000 before printing yields `2`. [Label text is exempt from the model limit](docs/language-reference.md#L488) and [str renders the value](docs/language-reference.md#L1045).

`src/expr.ts` (`printScalar`) uses `src/num-format.ts` (`fmt3`, `makeNumFmt`). Multiplying by 1000 loses low bits before the division. No matching card. RM9.633 concerns scale and non-finite values. This example stays finite.

### F7 · P2 · A glued inch fraction loses its specific error in the second size slot

```arch
plan "P" { room at (0,0) size 1mx1/2in }
```

Run `node report/run.mjs F7.`. Actual `E_PARSE Expected a statement but found "/"` at `[34,35)`. Expected `E_IMPERIAL_FORM` on `1/2in` per [“glued fractions ... are refused with E_IMPERIAL_FORM”](docs/language-reference.md#L437). Both `1/2inx1m` and `1m x 1/2in` give that code plus `E_ROOM_SIZE` on recovery. Writing `1mx0.5in` succeeds with height 13 mm (12.7 rounded).

`src/lexer.ts` (`lexImpl`, `scanNum`) tests for a preceding number at the slash, but by then `1mx1` is a dimension token. `src/parser.ts` (`#parseDimensions`) consumes it whole. No matching card. RM9.8a/b concern the imperial unit and display design.

### F8 · P2 · Compound keywords work as room ids until a dotted reference is needed

```arch
plan "P" { room id=top-left at (0,0) size 3mx3m column at (top-left.cx,0) size 100x100 }
```

Run `node report/run.mjs F8.`. Actual `E_PARSE Unexpected character "."` at `[67,68)`, then `E_PARSE Expected comma but found "cx"`. The same id works in `right-of top-left` and `in top-left centered` (run `node report/run.mjs id.relative.top-left` and `node report/run.mjs id.inside.top-left`). Both `left-of` and `right-of` and the four corner words fail at a datum and a window edge. Underscore controls pass.

[Rectangular rooms expose centres](docs/language-reference.md#L1837), so an accepted room id should give a readable centre at 3000 / 2 = 1500. If these names are invalid, reject the declaration itself. In `src/lexer.ts`, `lexImpl` emits compound keywords and continues before the dotted-tail scan. `src/parser.ts` (`#declName`) already accepted the word. No matching card. RM9.712 concerns renaming and change reports.

### F9 · P2 · Call-site spelling hints disregard known arity and argument types

```arch
plan "P" { let n=sqr(4,9) }
```

Run `node report/run.mjs F9.`. Actual `E_UNKNOWN_FN` on `sqr(4,9)` with `did you mean "sqrt"?`. Following it yields `E_ARITY "sqrt" expects 1 argument(s) but got 2`. In a second case `nearx(1)` suggests two-argument `near` over one-argument `nears`. `mx()` suggests `max`, which requires at least one argument. With `let x=1 let y=len(xx)`, accepting `x` yields `E_TYPE "len" expects an array or string but got number`.

[Arity is mandatory](docs/language-reference.md#L578) and [the helper table](docs/language-reference.md#L1039) gives these signatures. Offer a callable compatible with the supplied arguments or withhold the unusable suggestion. `sqrt(4)`, `nears(1)`, `max(1)` and a string argument to `len` compile. In `src/expr.ts`, `evalCall` evaluates arguments with no signature context and asks `nameHints` / `nearest` only for a callable. `src/builtins.ts` (`arity`, `len` handler) checks later. No exact duplicate. RM9.635 and RM9.660 covered non-callable targets and operand types, RM9.664 mentions function names proposed as values.

### F10 · P2 · A local binding gets an element-only access hint

```arch
plan "P" { component C() { let a.x=1 } place C() as p at (0,0) }
```

Run `node report/run.mjs F10.`. Actual `E_DOTTED_DECL` on `a.x` says `declare it as "x" and address it from outside as "<instance>.x"`. Doing both (rename to `x`, append `let n=p.x`) gives `E_UNKNOWN_REF Unknown name "p.x"`. Reading `x` inside C works.

Keep the located error. Advise using the plain name in local scope. [Component scope](docs/language-reference.md#L598) and [namespaced ids](docs/language-reference.md#L642) distinguish local bindings from addressable elements. `src/parser.ts` (`#parseLet`, `#declName`) uses the element hint for both. No matching card. RM9.635's import and alias fixes are separate.

### F11 · P2 · Array equality treats a failed operand as real zero

```arch
plan "P" { if [1/0] == [0] { let x=1%0 } }
```

Run `node report/run.mjs F11.`. Actual `E_DIV_ZERO Division by zero` on `1/0`, then `E_DIV_ZERO Modulo by zero` on `1%0`. With the arrays removed, only the division is reported. With `1/1` the false branch produces no error.

Expected only the first error. [The AF3 contract](CHANGELOG.md#L1777) says “an `if` condition or a `strip` extent that reads it expands nothing” and includes `E_DIV_ZERO`. In `src/expr.ts`, `evalExpr` keeps the failed item, `evalBin` checks only its outer value, and `valueEq` compares the inner error marker's numeric payload to 0. This is a remaining case of **completed AF3**, with no distinct array case in the cards. RM9.4 prioritizes root diagnostics.

### F12 · P2 · An invalid statement condition runs the else branch

```arch
plan "P" { if "a" {} else {let n=1/0} }
```

Run `node report/run.mjs F12.`. Actual `E_TYPE Expected a boolean but got string` on `"a"`, then `E_DIV_ZERO Division by zero` on `1/0`. A named number gives the same cascade. The equivalent expression form reports only `E_TYPE`. Replacing the condition with `true` clears both.

Expected only the type error. [The condition must be boolean](docs/language-reference.md#L898) and [AF3](CHANGELOG.md#L1777) includes `E_TYPE`. In `src/ir/expand.ts`, `expandScopeFrame` skips a previously failed condition, then trusts the fallback false from `asBool` in `src/expr.ts`. The expression path in `evalExpr` checks the type again. This is another remaining case of **completed AF3**, independent of F11's comparison path. No separate card found.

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

## Unconfirmed semantics and documented differences

These observations have no assigned severity. Run `node report/run.mjs U` for the 11 complete inputs and comparisons. The quote case below uses a separate selector because its wrong location is already counted in F4. No card was found for the specific semantics below.

### U1 · Decimal arithmetic versus the first binary reading

```arch
plan "P" { room at (0,0) size 1mx1m label "{1 % 0.1}" }
```

`node report/run.mjs U1.` gives `0.1` for the label. Exact arithmetic gives 1 − 10 × 0.1 = 0. Likewise `floor(0.3 / 0.1)` yields 2 versus 3, and printing 0.5005 yields 0.5 versus 0.501 on a decimal half-away rule. [The reference](docs/language-reference.md#L1325) explicitly distinguishes the first double reading from a conditional decimal retry. These discrepancies alone do not establish a violation. See `src/expr.ts` (`evalBin`), `src/decimal-reading.ts` (`decimalOp`) and `src/num-format.ts` (`makeNumFmt`). RM9.616 and RM9.711 target geometry.

### U2 · Fractional endpoints

```arch
plan "P" { room at (0,0) size 1mx1m label "{0.5..2.5}" }
```

`node report/run.mjs U2.` gives `[0.5, 1.5]`. [The short spec](spec.llm.md#L110) calls this a “half-open integer range”. It does not prescribe a diagnostic or conversion for fractional bounds. `src/expr.ts` (`evalExpr`) starts at the exact supplied lower bound. RM9.564's documented truncation concerns indices only.

### U3 · String length

```arch
plan "P" { let s="é" room at (0,0) size 1mx1m label "{len(s)}" }
```

`node report/run.mjs U3.` gives 2 for U+0065 U+0301 and 5 for a woman mechanic joined with U+200D. Each is one grapheme cluster. `src/builtins.ts` (the `len` handler) uses UTF-16 length. [The helper table](docs/language-reference.md#L1044) says “length of an array or string” without defining its unit. RM9.186 settles source offsets only.

### U4 · Underflow

`node report/run.mjs U4.` prints the literal source of both plans. The smaller case is `plan "P" { let n=N room at (0,0) size 1mx1m label "{n == 0}" }`, with N written as `0.`, 324 zeros and a 1. Actual label `true`. Dividing that literal by itself returns a located `E_DIV_ZERO`. The exact nonzero decimal divided by itself is 1. `src/lexer.ts` (`scanNum` inside `lexImpl`) converts to zero, which is finite. [E_NON_FINITE](docs/error-codes.md#L2042) specifies overflow and leaves underflow open. RM9.633 covers scale and non-finite numbers.

### Inner quotes in interpolation

```arch
plan "P" { room at (0,0) size 1mx1m label "{len(\"a\")}" }
```

`node report/run.mjs F4.quote` reports an unexpected backslash on the plan's closing brace. `node report/run.mjs quote.control` binds `"a"` to `s` first and gets label `1` from `{len(s)}`. [Escaped quotes](docs/language-reference.md#L37) and [expression interpolation](docs/language-reference.md#L520) are documented independently. The escaping convention for a string literal inside a hole is unclear. `src/expr.ts` (`parseTemplate`) lexes the raw inner slice. Only the misplaced error is confirmed.
