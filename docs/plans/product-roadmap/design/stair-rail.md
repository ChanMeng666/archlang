# A stair without a balustrade, or with one on one side (RM9.421)

This note is in English for the reporter of [issue #2066](https://github.com/ChanMeng666/archlang/issues/2066). Card RM9.421 (`../cards.md`). It compares the reporter's two ways: a `rail` clause on the stair, and the `void` above speaking for the stair that comes up through it. A design note only: it changes no source byte. Baseline `main` `138fa273e`; both ways were built as throwaway prototypes of that commit, in no branch.

This is about what the drawing shows. ArchLang states nothing about whether a stair without a balustrade is safe or allowed.

## Today, measured

The issue's stair (700 × 1700, in the open floor) in 3D:

| Written | Balustrade in the model |
|---|---|
| nothing | both long sides: 18 solids (2 handrails, 12 balusters, 4 newels) |
| `rail none` on the `void` above | the same; the whole Mesh3D is byte-identical |
| `rail none` on the `stair` | `E_PARSE` "Unknown statement "rail"" |

- The 3D package puts a balustrade on every long side of a flight, and every edge of a landing, with no wall, flight or landing past it (`stairDetail`, `packages/archlang-3d/src/mesh/stair.ts`). Its ledger names each side by the page: `side(flight 1, left)`.
- **The 2D plan draws no balustrade on a stair**, so there is nothing to remove there. `void … rail` does draw one, round the hole.
- `void … rail none` is reported by `describe()` as `rail: []`. A `void` without the clause has no `rail` key. So the two can be told apart today, although they draw the same.

## The two ways

| | **A. `stair … rail …`** (recommended) | **B. `void … rail none` also covers the stair** |
|---|---|---|
| The issue's stair, none | yes, 0 solids | yes, the same model byte for byte |
| One side only | yes, 9 solids | no |
| A stair whose hole is a whole hall | the stair alone is named | **wrong**: see below |
| A stair up to a storey with no `void`, or on the top storey | yes | no |
| **Changes plans already written** | **no** | **yes**, in 3D |
| Spec | +66 | +62 with the sentence it needs |
| Compiler path (30 B free) | +214 | 0 |

### Does B change plans people have?

Yes. Where a plan writes `void … rail none` and a stair stands inside that hole, its 3D model and its GLB lose the stair's balustrades. SVG, `describe()` and `lint()` do not move.

- In this repository: **no plan changes**. No `.arch` file writes it, and the prototype gives the same Mesh3D for all 1,885 distinct sources (1,230 build a model).
- Outside it, nobody can count. `rail none` has meant "no railing round the hole" and drawn nothing since it exists, so whoever wrote it did not speak of the stair.
- **The hall case.** A stair in a double-height hall, with a 3000 × 3000 `void … rail none` above it: B took off the stair's balustrades, although the clause speaks of the edge of the upper floor. A limit such as "only when the hole fits the stair" needs a tolerance, and a small edit of the hole would then switch the balustrade.

B is refused for these two reasons: one clause would say two things, and it changes what a written plan means.

## The form (A)

```text
stair [id=…] at (x,y) size <W>x<H> dir up|down [width <mm>] [rail <side>…|all|none]
stair [id=…] dir up|down width <mm> [rail <side>…|all|none] { flight … landing … }
```

```arch static
stair id=steps at (2500,1500) size 700x1700 dir up width 700 rail none
stair id=steps at (2500,1500) size 700x1700 dir up width 700 rail left
```

### `left` and `right`: the page, not the climb

The issue asks for left and right seen while walking up. **Recommended instead: the sides of the page, `top|bottom|left|right`, exactly as on `void` and `balcony`.**

- `rail left` already means the page's left edge in this language, on two elements, and one of them is the hole above this very stair. The same words with another meaning one line further on would be the mistake nobody sees.
- On a plan the side can be read straight off the drawing. With the climb, a reader must first find the foot; the arrow turns round between the two storeys, because one says `UP` and the other `DN`.
- A turning stair works too: `rail left` keeps the balustrade on every edge that faces left. On a U-shaped stair with a gap between its flights that is the outer edge of one flight and the inner edge of the other (prototype: 24 of 56 solids).

What this cannot say is "only the inner side of a U-shaped stair". If someone needs that, `inner|outer` are free words for a later addition.

**Rules:**

1. Only the named sides may carry a balustrade. A wall past a side still takes none, as today: the clause removes, it never adds one against a wall.
2. `all` is what the 3D package does today; `none` is no balustrade. Not written: as today, and no key anywhere.
3. On a straight stair only its two long sides can be named. The entry and the exit are **`E_STAIR_RAIL`**, naming the two that can. On a turning stair every side is legal.
4. The clause is read on the stair's own line and never before `=` or `(`.
5. **It belongs on the storey the flight climbs from**, the `dir up` statement. The same stair on the storey above (`dir down`) stands for the top of a flight drawn below. Written there while a `dir up` partner exists, the 3D package does not read it and says so in its ledger. Where only the upper storey draws the stair, the flight is built from that statement and its clause counts.
6. `place … rotate|mirror` turns the sides, as it does for `void`.
7. `describe()` gains `rail` on that stair, in canonical order and `[]` for `none`, only when written.
8. The railing round the hole stays the `void`'s. The two clauses do not read each other.

**The plan stays as it is.** Drawing a balustrade line on a stair only when the clause names a side would make "not written" and `all` look different while meaning the same.

## Counter-examples

| Written | Result |
|---|---|
| the issue's stair with `rail top` | `E_STAIR_RAIL`: its flight runs between left and right |
| `rail` and nothing | `E_PARSE` naming the six words |
| `rail 0 2` (edge numbers, as on a `void` ring) | `E_PARSE` |
| `rail left` where a wall stands on the left | no balustrade at all: the wall side takes none, the right was not named |
| `rail left right` on that stair | the same as `rail all` |
| `rail = 5` or a component `rail(…)` on the next line | the statement it is today |

## Other options dropped

- **`left|right` seen climbing:** above.
- **New words for the climb** (`rail near|far`): no clash, but a third way of naming sides, and more spec.
- **An option of `archlang3d`:** applies to every stair of the house, as the reporter says, and is not in the plan.
- **No balustrade by default:** changes every model with a stair.

## Spec bytes

Cap `< 30,000`, today 29,983 (`renderLlmSpec().length`): 16 free. Every figure is the rendered spec with the edit applied.

| New text on the `stair` line | |
|---|---:|
| ` [rail …]` in both forms (the `void` line below spells it out) | +18 |
| " `rail`: 3D only, its long sides (E_STAIR_RAIL)." | +48 |

| Cut | Why it can go | |
|---|---|---:|
| **S1** Start here: "let `walls from rooms` derive every wall" → "derive every wall" | the plan right below it writes the statement | −23 |
| **S2** `place`: ": a real reflection, so door swings mirror" → ": door swings mirror" | the second half is the fact | −22 |
| **S3** rule 4: "you get a `W_…` / `W_…` warning" → the two codes | `W_` is a warning | −21 |

After: 29,983 + 66 − 66 = **29,983**. No raise. The other notes of this round do not use these cuts.

## Playground bytes

`npm run size:embed` on prototype A, which has both forms, the check, the printer and the frame, but no fix and no `describe()` key:

| Path | `main` | Budget | Prototype |
|---|---:|---:|---:|
| embed | 335,423 | 336,000 | +206 |
| compiler | 350,970 | 351,000 | **+214**, 184 over |
| first use | 458,756 | 459,000 | +214 |

Allow 280 B. It is the smallest of this round's syntax cards and still does not fit into 30 B. The question is the one in the note for RM9.207.

## Byte identity

`test/stair-rail-byte-identity.test.ts`: `allStoreysDigestWithDiagnostics` over every plan whose stairs write no `rail`, baseline from `main`'s `src/` with the test's own digest body, with rows for a binding and a component called `rail` on the line after a stair. In 3D, the SHA-256 of Mesh3D over the same plans.

Already run on prototype A, over 1,885 distinct sources:

- **Core** (SVG, diagnostics, `describe()`, `lint()`): three rows moved, each a test source with a malformed stair. In each, the first difference is the word `rail` in the `expected` list of its parse error. PR 1 re-states them with that reason.
- **3D:** no Mesh3D moved. `rail all` gives the same bytes as nothing written.

## Pull requests

1. **Core** (0.5 to 1 day): grammar in both forms, `E_STAIR_RAIL`, frame, printer and `fmt`, Plan JSON, `describe()`, language reference, spec with S1 to S3, the law. *Accept:* every counter-example with its span; a turned and a mirrored `place`; round trips.
2. **3D** (0.5 day): `Stair.rail` in Scene3D (additive), `stairDetail`, the ledger rows for a side the plan leaves out and for a clause on the upper storey. *Accept:* the issue's stair with `none` (0 solids), `left` (9) and nothing (18, byte-identical); a stair running left to right; the U-shaped stair; a wall on the named side; the upper-storey clause.

RM9.418 and RM9.420 change `mesh/build.ts`; PR 2 touches it only for the ledger rows, and can go before or after them.

## Questions for the owner

1. **A, the clause on the stair, and not B?** Recommended: A. B changes the 3D model of plans already written and cannot give one side.
2. **Sides of the page (`top|bottom|left|right`), as on `void`, instead of the climb?** Recommended: the page. The reporter asked for the climb, so the reply says why.
3. **A clause that only the 3D model shows?** Recommended: yes. It is a fact of the plan and `describe()` reports it; the 2D stair draws no balustrade today.
4. **Cuts S1 to S3.** Recommended: approve.
5. **If the compiler budget is not re-taken:** wait. Recommended over landing B as a stopgap, which could not be taken back.
