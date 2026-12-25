# AF26: audit of the irregular grammar rules

Written 2026-12-25 on `main` plus PR #2417. Analysis only: no grammar, spec or `src/` change. Each
change proposed here needs its own card and ruling; one that stops a source from compiling joins the
2.0 bucket (RM-D61).

## Result

| # | Rule (`README.md` §6) | Spec bytes | Times a model tripped | Regular form | Old source stops compiling? | Advice |
|---|---|---|---|---|---|---|
| 1 | `id=` only after the keyword or kind word | 154 | 0 seen | `id=` anywhere on the statement's line | Only a same-line `id = …` assignment | Card, first |
| 2 | Out of order, `rotate (90)` is a call | 94 | 0 seen | On its line, a clause word is always a clause | Only a same-line call to a component named after a clause word | Card, second |
| 3 | `%` ends a position | 64 | 0 seen | `%` before an operand is modulo | No | Card, with 2 |
| 4 | `swing in\|out` follows the wall's drawn direction | 277 | Cannot be seen | Teach `inward\|outward\|into` only | Not if only the spec changes; yes if removed | Trim the spec; removal is 2.0 |
| 5a | Door clauses depend on the kind | 265 | 0 seen | None that is better | – | Keep |
| 5b | `wall …` pairs only with `at (x,y)` | 58, plus 63 in signatures | 0 seen; 1 possible | `on <wall> at (x,y)` | Not to add it; yes to remove `wall …` | Card, optional |
| 6 | Kind word after `width` | 36 | 0 seen | Done by EV.8 (#943) | No | Nothing left |

- **The spec is 29,936 bytes, 29,637 UTF-16 units**, against a cap of 30,000 units. The rules above
  cost 1,011 bytes (3.4%).
- **The data gives no urgency.** Models tripped on two irregular rules that are not in the list, and
  both were made regular in November (§3). What is left is a small tidy-up.
- **The best reason for rule 1 is its error message**, not its bytes: see below.

## 1. How each column was measured

- **Spec bytes:** UTF-8 length of the exact words in `spec.llm.md` that teach the rule, once per
  occurrence. The code a rule needs in `context --for` is not counted.
- **Times tripped:** AF21's classes, over 234 gpt-5.5 replies to the 26 eval briefs (9 runs), plus the
  Claude words in the November record. "0 seen" is 0 / 0 / 0 in each group of three runs; Wilson 95%
  for 0 of 234 is 0–2%, understated because the runs repeat the briefs. The logs hold messages, not
  sources, so **a rule that a model breaks without an error is not counted**. The model-authoring rows
  could not be reached (AF21 §5), so nothing here speaks for them.
- **Old source:** each form was compiled on this branch's build. Use was counted by a line scan of the
  676 tracked `.arch` files outside `eval/live-runs/t3/`, with strings and comments removed. Files
  outside the repository were not seen.

## 2. The rules in README §6

### Rule 1: where `id=` goes

- **Today.** `door between a and b at center width 900 id=d1` fails with `E_ASSIGN_UNDEF: Cannot
  assign to undefined name "id"`, the hint `did you mean "min"?` and `W_REASSIGN_DEPRECATED`. None of
  the three says that `id=` is in the wrong place. The same happens for `room`, `furniture` and
  `column`.
- **Evidence.** No reply raised `E_ASSIGN_UNDEF` in AF21. The prompt before CO-1 was stricter still
  (`id=` before the kind word) and drew none either.
- **Regular form.** `id=` is a clause: once, anywhere on its statement's line. The new spec sentence
  is about 93 bytes, saving about 60.
- **Old source.** `let id = 3` followed by `column at (1000,1000) size 200x200 id=4` on one line
  compiles today as a column and an assignment; it would become a column named 4, or an error. No
  tracked file binds the name `id`. Reading `id=` only on the same line keeps `id = 4` on its own line
  an assignment, as EV.8 did for kind words. Strictly this is a break, so the card must ask which
  bucket it is in, or leave `id=` an assignment wherever `id` is bound.
- **A smaller step** breaks nothing: keep the grammar and have `E_ASSIGN_UNDEF` on `id` say where
  `id=` goes.

### Rule 2: a value in parentheses, out of order

- **Today.** `… clear front 500 rotate (90)` is `E_UNKNOWN_COMPONENT`, with a hint that says exactly
  what to write. The rule is narrower than the spec's sentence: `mirror rotate (90)` and
  `swing into b width (900)` both compile. `rotate 90 label ("x")` fails with no hint.
- **Evidence.** 0 replies raised `E_UNKNOWN_COMPONENT`.
- **Regular form.** On a statement's own line, one of its clause words not yet written is that clause,
  with or without parentheses. The sentence goes, saving 94 bytes.
- **Old source.** With `component rotate(q) { … }` defined, `furniture bed … clear front 500
  rotate(90)` compiles today as a bed and a component; it would become a turned bed. No tracked file
  names a component after a clause word. Because the meaning would change with no error, the card
  should refuse such a component name or go to 2.0.

### Rule 3: `%` in a position

- **Today.** `door on w at 5000 % 3000 width 900` fails with ``This door has no `width <mm>` ``, which
  does not mention `%`. `at (5000 % 3000)` compiles.
- **Evidence.** 0 replies raised that message for a door, window or opening.
- **Regular form.** In a position, `%` followed by a number, `(` or a name that is not a clause or
  kind word is modulo; otherwise it is a percentage. The sentence becomes about 37 bytes, saving
  about 27.
- **Old source.** Nothing stops compiling. A position is always followed by a clause word, since
  `width` is required and comes after it, so each newly accepted form is an error today. `at 50%`
  keeps its meaning (61 uses in 28 files). One corner stays: a variable named after a clause word
  (`5000 % width`) still needs parentheses.
- **Not advised:** a `mod(a, b)` function with `%` kept for percentages. It is the purest form, but it
  breaks every modulo.

### Rule 4: `swing in|out`

- **Today.** `in` is right of the wall's drawn direction. The rule costs 256 bytes in the `door`
  signature and 21 in `wall`'s.
- **Evidence.** None is possible here. A leaf on the wrong side compiles, so no message counts it.
  Seeing it needs plan sources, which these runs did not keep. No reply raised `E_SWING_SIDE`.
- **Regular form.** `inward`, `outward` or `into <room>`, each named by the rooms. Teaching only these
  takes about 116 bytes and saves about 140; `wall … retaining` would then need its own words for its
  21.
- **Old source.** Trimming the spec changes no source. Removing `in|out` would break 240 uses in 108
  of the 676 files, 124 of them in the examples and eval goldens, so it is 2.0 at the earliest.
- **What removal would lose.** `inward` and `outward` are refused where the wall has floor on both
  faces or on neither, and `into` needs a room. For a wall with no room beside it, `in|out` is the
  only form today.

### Rule 5a: door clauses by kind

- **Today.** A clause the kind does not have is `E_DOOR_KIND_CLAUSE`, with a machine fix that deletes
  it. All five wrong pairs tried carry that fix.
- **Evidence.** 0 replies raised it.
- **Regular form.** Accepting every clause for every kind would be regular, but a `hinge` on a garage
  door would then be ignored in silence. The refusal follows the door itself: a sliding door has no
  hinge.
- **Advice.** Keep the rule. The table could leave the spec, because `context --for door` already
  prints it per clause. But some readers get only the spec, so that is a trade to rule on, not a free
  265 bytes.

### Rule 5b: `wall …` with `at (x,y)` only

- **Today.** An opening names its wall in two ways: `on <wall> at <pos>`, or `at (x,y) … wall <wall>`.
  Mixing them fails. `on w at 3000 width 900 wall w` gets a message that says what to delete.
  `on w at (3000,0) width 900` gets `Expected ")" but found ","`, which does not.
- **Evidence.** 0 replies raised the first message. The second appears twice in one reply of 234 whose
  source is gone; that cause is possible, not shown.
- **Regular form.** `on` always names the wall, and `at` also takes a point: `door on w at (3000,0)
  width 900`. `on` already accepts a category (`on exterior at 3000`).
- **Old source.** Adding the form breaks nothing, since it is an error today. The 121 bytes come back
  only when `wall …` is removed, and that would break about 1,469 uses in 326 of the 676 files. So
  adding it alone makes the spec longer, and gives a third way to say one thing.

### Rule 6: the kind word after `width`

Closed by EV.8 (#943): `door on w at 3000 width 900 sliding` compiles. A kind word that starts the
next line is still a new statement, by design. The remaining 36 bytes tell a model that it may do
what it tends to do.

## 3. Irregular rules the list leaves out

AF21's failures point at these rather than at §2's:

| Rule | Spec bytes | Times tripped (gpt-5.5) | State |
|---|---|---|---|
| Clauses had one fixed order | – | 70 notes in 18 of 78 replies (6 / 6 / 6 per run) | Regular since CO-1 for six statements |
| `size` could be left out under `against` only | – | 181 notes in 60 of 156 replies (6 / 9 / 8, then 14 / 10 / 13) | Regular since CO-2 for placements |
| `size` can be left out for listed kinds only | 916 (the two lists and their rule) | 0 in the last group; 5 notes from Opus | Open |
| An offset may be measured only from an edge that meets the shared one | 171 for all position forms | 14 notes; 8 of them in the last group | Open |
| `offset` belongs to `against` and `dim` only | in signatures | 5 notes in 2 of 234 replies; Haiku 5 | Hint since EV.4 |

- **Furniture kinds with no footprint.** `sofa`, `chair`, `desk`, `dining_table` and others still
  refuse a missing `size`. The regular form is a footprint for every catalogued kind; the lists would
  shrink to the kinds an anchor never turns. It breaks nothing, since each case is `E_FURN_SIZE`
  today. The cost is a chosen default size per kind, which is a design decision. **This is the largest
  byte saving in the audit.**
- **`from <room>.<edge>` on a parallel edge.** Here the grammar is not the problem: an offset along an
  edge cannot start from a line that never crosses it. The message says to name an edge that meets one
  of its ends, but not which. Naming the edges that qualify would be a diagnostic change with no
  grammar change.

## 4. Proposed order

1. Footprints for the remaining furniture kinds (additive; §3).
2. `E_ASSIGN_UNDEF` on `id` says where `id=` goes; then rule 1's grammar, if ruled.
3. `E_OPENING_DATUM` names the edges that qualify (§3).
4. Rules 2 and 3 in one parser card.
5. The spec trim for rule 4. Removing `in|out` waits for 2.0.

Items 1 to 4 move the language or its messages, so each carries the byte-identity law over the
examples. None is worth doing for bytes alone: rules 1 to 4 together return about 320.
