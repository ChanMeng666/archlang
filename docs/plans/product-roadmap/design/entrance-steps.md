# Entrance steps outside, on one storey (RM9.410)

This note is in English for the reporter of [discussion #1587](https://github.com/ChanMeng666/archlang/discussions/1587). Card RM9.410 (`../cards.md`), ruling RM-D385: a few steps outside the building are in scope, a design note first. A design note only: it changes no source byte. Baseline `main` `138fa273e`; "prototype" is a throwaway patch of that commit, in no branch.

**Recommended:** a `steps` clause on the `outdoor` surface the steps start from. The test case is the reporter's entrance: a landing 1500 × 1200 at ±0, two risers of about 170, one tread 300 deep, the ground at about −340.

## Today, measured

| Written | Result |
|---|---|
| Two `paving` surfaces, `site { ground -340 }` | lints clean. The plan shows two flat patches; `describe()` lists two areas; in 3D both lie at −50 to 0, one level |
| `stair … at (-1640,990) size 300x1500 dir down` instead of the tread, one storey | `W_STAIR_NO_LANDING`; 3D leaves the stair out (`stair-down-no-storey-below`) |
| the same on the lower of two storeys | also `W_STAIR_UNMATCHED` |
| the door onto the landing | already an entrance: `access.entrances: ["front"]`, the hall reachable |

Two facts decide a good deal below:

- **A `stair` runs along the long axis of its footprint.** Entrance steps are usually wider than they are deep (here 1500 × 300), so that rule would turn them by a quarter.
- **The 3D viewer's ground plane lies at the lowest storey's floor.** Steps that go down would be under it.

## Three spellings of the same entrance

```arch static
# A. an element of its own
outdoor id=eingang paving at (-1340,990) size 1200x1500 label "Podest"
steps id=stufe at (-1640,990) size 300x1500 down left risers 2 drop 340

# B. a stair that ends on the ground
outdoor id=eingang paving at (-1340,990) size 1200x1500 label "Podest"
stair id=stufe at (-1640,990) size 300x1500 dir down to ground 340 run x

# C. a clause on the surface (recommended)
outdoor id=eingang paving at (-1340,990) size 1200x1500 label "Podest" steps down left risers 2 going 300 drop 340
```

| | A. `steps` | B. `stair … to ground` | **C. clause on `outdoor`** |
|---|---|---|---|
| Position of the steps | typed; can miss the landing by a millimetre | typed, the same | **follows from the landing's edge** |
| Long-axis rule | none | must be broken with a second new clause | none |
| Pairing by id, `void`, landing and headroom checks of a stair | none | each needs an exception for this form | none |
| Belongs to which landing | by touching | by touching | written |
| A turned or mirrored file | a new frame rule | exists | the edge turns as a `rail` edge does |
| Steps without a surface at their head | yes | yes | no: write a small `paving` |
| Steps narrower than the surface | yes | yes | no: the same small `paving` |
| New spec text (A and B: draft wording) | about +187 | about +157 | **+145** |
| New element, keyword, Plan JSON row, editor grammar | yes | no | no |

C says what the thing is: a landing with steps on one side. Its weakness is the terrace 8 m wide with steps only 2 m wide. There a strip of `paving` 2 m wide at the terrace's edge carries the steps. A clause for part of an edge can be added later without changing anything written.

## The form

```text
outdoor … at (x,y) size <W>x<H> … [steps down|up top|bottom|left|right risers <n> going <mm> [drop <mm>]]
```

1. **`down` or `up`, then the side of the page** the steps leave the surface on. `up` is for ground higher than the floor, a garden above a sunken terrace for example.
2. **`risers <n>`**, 2 to 64. `n` risers have `n − 1` treads between them; the last riser meets the ground. One riser has no tread and no footprint, so it is refused: it is a kerb, and the plan shows nothing for it.
3. **`going <mm>`** is the depth of one tread. The footprint is the full width of that edge, `(n − 1) × going` deep, outward.
4. **`drop <mm>`** is the whole height, always positive, as data. Not written: the plan is the same, and the height is taken from `site { ground }` where the steps go `down` and that ground lies below the storey's floor. Otherwise there is no height, and nothing is assumed.
5. **One side only**, on the `at … size` form only, and on any surface except `balcony` and `water`. A second side (a stoop with steps round the corner) needs a rule for the corner and is left for later.
6. **`E_OUTDOOR_STEPS`**, at the clause, for each breach of rules 2, 3 and 5, and for a `drop` that is not positive.
7. `steps` is read as a clause only on the surface's own line and never before `=` or `(`. Inside the clause, on that line, `risers`, `going` and `drop` are its words: before `=` or `(` they are an `E_PARSE` that shows the right form.

## By hand, on the example

| | |
|---|---|
| Footprint | 1 × 300 = 300 deep: x −1640 to −1340, y 990 to 2490, exactly the reporter's second `paving` |
| Riser | 340 / 2 = 170 |
| Levels | landing 0, tread −170, ground −340 |
| Prototype | the same footprint, the same two lines |

## The plan

- The footprint in the paving tint **without** its pattern, so that the riser lines can be read. One line at each riser: the edge of the surface, one between each two treads, the outer edge.
- An arrow in the direction of `steps down <side>`, from one tread inside the surface to the last riser, and the word `DN` or `UP` at its tail, the words a stair uses (`sheet text` changes them).
- **No height is printed** (RM-D207, RM-D188). The depth in the plan comes from `going`, which is a length in the plan and no height.
- `bounds()` covers the footprint, so the page grows with it.

**Found by the prototype:** `DN` was printed over the label "Podest". The word must be an obstacle for the surface's label, which already moves out of the way of the door's swing. This is an acceptance test of PR 1.

## `describe()`

The surface's row in `outdoor[]` gains one object. Its own `area_m2` and `bbox` stay the landing's.

```json
"steps": {
  "dir": "down", "side": "left", "risers": 2, "treads": 1, "going": 300,
  "bbox": { "x": -1640, "y": 990, "w": 300, "h": 1500 },
  "drop": 340, "drop_from": "authored", "riser": 170, "foot_level": -340,
  "foot_above_ground": { "min": 0, "max": 0 }
}
```

- `drop_from` is `authored` or `ground`. With neither: `drop_omitted: "no-height"`, and no `riser`, `foot_level` or check.
- **The foot against the ground.** `foot_above_ground` is the foot's level less the ground's, along the outer edge, least and greatest. It reads `ground`, or `terrain` where the edge lies on the surveyed faces; partly outside them it is left out with a reason, as the walls' ground facts do.

| Case | `foot_above_ground` |
|---|---|
| the example with `ground -340` | 0 to 0 |
| the reporter's survey, −310 to −350 along the foot | −30 to 10: buried 30 at one end, 10 above at the other |
| the same with `drop 500` | −190 to −150: the steps end below the ground |
| `ground` unwritten, no terrain | absent |

- **Facts only, no warning.** Real ground is uneven, as this survey shows, and no source gives a limit.
- **Riser too high:** the existing `W_STAIR_RISER_TOO_HIGH` reads these steps too when their height is known, with its existing limit (220 by default). Two risers for 500 are 250 each, and it warns.

## Doors, entrance, reachability

**Nothing changes.** A door onto a walkable `outdoor` surface is a way in from the ground today, and the example's `front` is the entrance with the clause and without it (measured both ways). Steps do not take that away. A door onto a `balcony` stays no entrance, which is why `balcony` cannot carry steps: a raised platform with steps is a `deck`.

`W_OUTDOOR_OVERLAPS_ROOM` also reads the steps' footprint. ArchLang says nothing about step-free access; `risers` is there for a reader who needs it.

## 3D

- **Solid treads**, each from the foot's level up to its own top: here one block from −340 to −170.
- **The landing becomes solid down to the foot**, 0 to −340, so it no longer floats. Surfaces without the clause keep their 50 mm.
- `up`: the treads stand on the surface's level and rise from it.
- **The viewer's ground plane** goes down to the lowest foot of the lowest storey when steps lead down there; otherwise it would hide them. The house then shows its 340 mm above the ground, without a plinth wall. The export has no ground plane, so only the viewer changes.
- No height known: the footprint is built flat like the surface, and the ledger says why.

**Railing.** `rail` belongs to `balcony` today. PR 3 lets a surface with `steps` take `rail` as well, written only, never derived; naming the side of the steps is refused. A railing down the steps themselves is not in this note.

## Counter-examples

| Written | Result |
|---|---|
| `steps down left risers 1 going 300` | `E_OUTDOOR_STEPS`: one riser has no tread |
| `risers 2.5`, `going 0`, `drop -340` | `E_OUTDOOR_STEPS`; for the last, "`down` already says the direction" |
| on `balcony`, `water` or a `polygon` | `E_OUTDOOR_STEPS`, naming what can carry them |
| `steps down left risers 2` | `E_PARSE`: expected `going` |
| `steps left …` | `E_PARSE`: expected `down` or `up` |
| `steps … steps …` | `E_DUP_CLAUSE` |
| landing in the garden, no wall near it | legal, the same drawing |
| steps along a wall on one flank | legal; the wall is drawn over the edge, as over a surface today |
| a surface written later over the footprint | covers the steps, as it covers any surface written before it |

## Spec bytes

Cap `< 30,000`, today 29,983 (`renderLlmSpec().length`): 16 free. Every figure is the rendered spec with the edit applied.

| New text on the `outdoor` line | |
|---|---:|
| ` [steps down\|up <side> risers <n> going <mm> [drop <mm>]]` | +57 |
| "`steps` run outward from that edge (E_OUTDOOR_STEPS); `drop`: their whole height, data. " | +88 |

| Cut | What goes | |
|---|---|---:|
| **C1** `zone`: "Membership is DECLARED, never inferred from position. " | the block form shows it | −54 |
| **C2** `outdoor`: ", area by exact shoelace on the ring form" | how the figure is computed | −41 |
| **C3** `outdoor`: ", so a site plan wants `paper`" | **advice**, not a duplicate; § Structure says what `paper` does | −30 |
| **C4** `outdoor`: " (water included)" | "obstructs NOTHING" stands before it | −17 |

After: 29,983 + 145 − 142 = **29,986**. No raise. **With the notes for RM9.207 (+12), RM9.340 (−2) and RM9.421 (0) all landed, the spec ends at 29,996.** C1 and C3 are weaker than the cuts in those notes, since each loses a sentence that is not written elsewhere word for word. PR 3's railing needs about 20 more, which this note does not have.

## Playground bytes

`npm run size:embed` on the prototype of C, which has grammar, resolver, drawing, frame and printer, and none of the facts:

| Path | `main` | Budget | Prototype |
|---|---:|---:|---:|
| embed | 335,423 | 336,000 | +836, 259 over |
| compiler | 350,970 | 351,000 | **+846**, 816 over |
| first use | 458,756 | 459,000 | +845, 601 over |

Allow 950 B for PR 1. It is the largest of this round, and the 30 B left on the compiler path stop it. The question is the one in the note for RM9.207. The foot and riser facts belong with the lazily loaded fact readers.

## Byte identity

`test/outdoor-steps-byte-identity.test.ts`: `allStoreysDigestWithDiagnostics` over every plan that writes no `steps` clause, baseline from `main`'s `src/` with the test's own digest body, with rows for a component and bindings called `steps`, `risers`, `going` and `drop` on the line after a surface. In 3D, the SHA-256 of Mesh3D over the same plans, and the viewer's ground height for a plan without steps.

Already run on the prototype for the core: 1,885 distinct sources, two rows moved, both test sources with a malformed `outdoor`. In each, the first difference is the word `steps` in the `expected` list of its parse error. PR 1 re-states them with that reason.

## Pull requests

1. **Clause and plan** (1.5 days): grammar, `E_OUTDOOR_STEPS`, drawing, bounds and draw cost, frame, printer and `fmt`, Plan JSON, language reference, spec with C1 to C4, `describe()` without the ground check, the law. *Accept:* the example by hand; `up`; four sides, turned and mirrored; five risers; free-standing; the word and the label apart; every counter-example with its span.
2. **Height facts** (1 day): `drop` from `ground`, the foot against `ground` and `terrain`, the riser rule. *Accept:* the four rows of the foot table; no height; 250 mm risers warn, 170 do not.
3. **3D** (1 to 1.5 days, `packages/archlang-3d`), then `rail` on a surface with steps once the spec has room. *Accept:* the levels by hand; the ground plane under the foot; no height; a plan without steps unchanged.

## Questions for the owner

1. **C, a clause on `outdoor`?** Recommended: yes. The position follows from the landing, no rule of `stair` has to be broken, and it is the shortest.
2. **`steps down|up <side> risers <n> going <mm> [drop <mm>]`, one side in the first version?** Recommended: yes.
3. **`drop` left out: take it from `site { ground }`, otherwise report none?** Recommended: yes. Nothing is assumed.
4. **The foot against the ground: a fact, no warning; the 220 mm riser rule does apply?** Recommended: yes to both.
5. **Cuts C1 to C4.** Recommended: approve. C3 loses a piece of advice; if it should stay, this card waits for 27 units elsewhere.
6. **`rail` on a surface with steps** (PR 3), when the spec has about 20 units? Recommended: yes, later.
7. **The compiler path** needs about 950 B. Recommended: the one re-take asked for in the RM9.207 note.
