# Deriving `status` from an as-built plan (RM9.309)

This note is in English for the reporter of [issue #1909](https://github.com/ChanMeng666/archlang/issues/1909). Card RM9.309 (`../cards.md`), ruling RM-D334 ([rulings.md](../rulings.md#rm-d334)). A design note only: it changes no source byte. Baseline `main` `fa610fb52`; roof results are from the branch of card RM9.308, not merged when this was written.

**Decided: B** (the owner, 2026-12-22: “由宿主推导”). The host (the script or agent that holds both files) derives the status from the comparison ArchLang already gives, and keeps its tolerance and its evidence. The source carries only statuses someone declared. Two gaps in the comparison should be closed first, because every option stands on them.

## What the reported case needs

The old ridge beam lay 24 mm under the new roof slope. Three facts limit what the core could have done:

- **The core has no beams.** Rafters and purlins belong to `archlang-roof` (RM-D245). No status derived in the core would have named that beam.
- **The finding is about a member, not a roof.** The old beam lay near the *new* slope. A roof comparison can say that the pitch and heights changed, or that one roof went and another came. Neither says that a beam can stay.
- **`status` exists on three things:** walls (and `walls from rooms`), roofs and roof windows. On a door it is `E_PARSE` today. "Every element gets a status" would first need new syntax.

So `archlang-roof` was the right place for that finding. What the core owes it is a dependable comparison of the elements the core does know.

## What the comparison gives today, measured

An 8000 × 5000 mm shell and one 100 mm partition `p`. "Host" is a 15-line prototype over `diffPlans`: `added` is new, `removed` is demolish, `moved` within 60 mm is "existing, adjusted", and an element with no row is existing.

| Change | `diffPlans` | Host | Right? |
|---|---|---|---|
| `p` moves 24 mm | `moved`, dx 24 | existing, adjusted | yes |
| `p` moves 8 mm | no row (tolerance 10 mm) | existing | yes |
| `p` moves 3 m, same id | `moved`, dx 3000 | demolish and new | yes, by the host's tolerance |
| `p` marked `status demolish` | `removed` | demolish | yes |
| `p` marked `status new`, not moved | no row | existing, against a declared `new` | yes, a contradiction found |
| half of `p` comes out | `resized`, 5000 → 2500 | existing, resized | **partly**: 2500 mm of demolition has no row of its own |
| a wall from `walls from rooms`, room `b` renamed `c` | `removed` `a\|b`, `added` `a\|c` | demolish and new | **no**: nothing moved |
| a partition without an id, one inserted ahead | `partition_2` `moved` 2 m, `partition_3` `added` | one rebuilt, one new | **no**: only the inserted one is new |
| a partition added on level 2 of two | no row | existing | **no**: it is new |
| a roof whose edge moves 1.34 m, on any storey (RM9.308) | `resized`, top edge +1340 | existing, resized | yes |

### The smallest example where the host fails

```arch static
room id=a at (0,0) size 4000x5000
room id=b at (4000,0) size 4000x5000
walls from rooms exterior 300 partition 100
```

Rename `b` to `c` and the wall between the rooms reads as removed and added. The host cannot repair this from public output: `describe().derived_walls` gives the names only, Plan JSON gives `"walls": []` with the two thicknesses, and the quantities give a total length.

This is the case the card asks for before a core option may be proposed. It does call for a core change, but **to the pairing, not to `status`**. A core that derived status from the same rows would draw the same wall as demolished and rebuilt, and with more authority. The upper-storey case is the same: coverage, which RM2.3 owns.

## Options

| | What changes | Spec | Cost and risk |
|---|---|---|---|
| **A. No derivation** | Nothing. Downstream tools read `diffPlans` or `impact --json` | 0 | None in the core. Each tool repeats the mapping above, and will differ on "moved" |
| **B. Host derives** (chosen) | A worked example beside `tools/remodel/`: the mapping, the evidence record, the check for contradictions | 0 | Small, one PR. No public shape to freeze. The drawing needs a generated source (below) |
| **C. A status in the comparison report** | `impact` adds a suggested status to each row | 0 | Small code, but a tolerance and the word "existing" become frozen API. Unchanged elements have no row, so the list would be incomplete or much longer |
| **D. `compile --against`** | A second source as a compile option. Derived statuses are drawn and reach `describe()` and Plan JSON with `declared` or `derived` | 0 | Large: several PRs and the questions below. Every reader of `status` gets a second source of truth |
| **E. `against "…"` in the source** | D, as a statement | more than the 16 characters left | D's cost, new grammar, and a plan whose drawing changes when another file does |

The spec is at 29,983 characters and its test requires fewer than 30,000, so E also needs text removed elsewhere.

## The card's questions

**Where does the result live?** In the host's record (B). `compile()`, `describe()` and Plan JSON keep saying what the source says. If D is ever taken, both outputs must say `declared` or `derived` for each element. A reader that saw only `status: "new"` could not tell a decision from a guess.

**How would a second source reach a pure `compile()`?** As an option holding its text, `against: string`, with its own `World` for imports, as `impact` already takes `beforeWorld`. The CLI reads the file. It stays pure. It costs a second parse and resolve under the step budget and a longer memo key. B needs none of this: `diffPlans(before, after)` already takes two strings.

**How is an element that is only in the as-built plan drawn?** The host writes a throwaway source for the drawing: the planned source plus the removed elements, each with `status demolish`. The maintained source is not touched. Measured consequences, which D would share:

- **Ids.** A copy that keeps an id still used in the new plan is `E_DUP_ID`. The host renames it, for example `p` to `p_asbuilt`, and records the old id. In D the core would have to invent that name, and `keep`, locks and the schedule would meet ids nobody wrote.
- **Dimensions.** `dims auto` puts a demolished wall's 100 mm thickness into the chain, exactly as for a standing wall. That is today's rule for a declared demolition, so the chain belongs to the new plan.
- **Page.** A demolished wall 3 m outside the shell widens the page. `describe().bbox` does not change.
- **Position.** A demolished `walls from rooms` wall needs its points, which no public output gives (the gap above). A removed roof has the same limit: Plan JSON omits roofs and says so. For a roof with literal points the host copies the statement.

**"Existing, adjusted" or only a displacement?** The comparison reports the displacement. The label is the host's, with its tolerance. The numbers in this one case show why no core value is right: 10 mm is the edge tolerance of the comparison, the beam was 24 mm off, and `archlang-roof` allows 50 mm in height and 60 and 40 mm in plan. A surveyor's tolerance and a carpenter's differ. The host states it once per element kind and stores it with the result.

**A declared status that contradicts the comparison.** The host lists it, and never rewrites it. The table shows the case works: `status new` on a wall with no row. To avoid repeating a warning about a deliberate choice, the host stores the answer with the evidence it was given for: both ids, the declared status, the displacement, the tolerance and a hash of both statements. It asks again only when one of those changes. The core has nowhere to keep such an answer. A lint warning in D would repeat on every run, or need a new suppression syntax.

**Several storeys.** Roofs and roof windows are compared on every storey (RM9.308). Everything else is compared on the lowest storey until RM2.3. Until then the host must report walls above it as *not compared*, never as existing. `describe().levels[].wall_status` still gives declared statuses there.

**Pairing order.** Written ids first: the reporter confirms that none was reused. Roofs, and later derived walls, pair by geometry only. An automatic number is never evidence.

## The host's record

```json
{
  "before": "sha256:…", "after": "sha256:…",
  "tolerance_mm": { "wall": 60 },
  "elements": [
    { "kind": "wall", "id": "p", "status": "existing", "adjusted": { "dx": 24, "dy": 0 },
      "evidence": "written id, moved 24 mm", "declared": null }
  ],
  "contradictions": [],
  "not_compared": ["walls above the lowest storey"]
}
```

`roofsOmitted`, a failed parse on either side and every storey not compared go into `not_compared`. An empty list of changes must never stand for "all existing" on its own.

## What follows

1. **Pair derived walls by geometry** when their room names changed, as RM9.308 does for roofs. This also corrects `diffPlans` and `impact` for everyone. The same card can look at partitions without an id. It changes rows that exist today, so it needs its own ruling.
2. **RM2.3** brings the other elements on upper storeys. No new card.
3. **B as an example** under `tools/remodel/`, whose `reconcile.py` already keeps both exports and a hash of each source. After 1, or before it with the renamed-room case listed as a known limit.

**When to look at D again:** when two independent hosts keep the same record and both need the derived status inside the official drawing; or when an example fails for the host after step 1 although the comparison is right. Neither exists today.

## Step 1 becomes a card

Taken as recommended on 2026-12-23 ([comment on #2100](https://github.com/ChanMeng666/archlang/pull/2100#issuecomment-7973659198)): pair derived walls by geometry when their room names changed, for `diffPlans` and `impact`. The card starts with the list of rows that would change today. That list goes to the owner before any code, and the owner can change this.

### The rows that change, measured

Every room of the 26 import-free examples with `walls from rooms` was renamed, one at a time: 213 comparisons that resolve. A rename moves no wall, so every wall row is false.

| Row | Before | After |
|---|---|---|
| `diffPlans` derived wall `removed` | 617 | 0 |
| `diffPlans` derived wall `added` | 617 | 0 |
| `diffPlans` opening `rehosted` / `removed` / `added` | 583 / 75 / 75 | the same: the placement as written, or the name of an `open between`, did change |
| `impact` wall rows and derived openings | 1384 | 150, all of them openings |

**Decided, 2026-12-23**, by the executing session under the owner's delegation of that date (“所有需要我决定的事项，都请你帮我做出最佳决策，然后实施。”), for this list only; the owner can change it. These rows go. A derived wall that no name pairs, pairs by the same centreline, to 0.001 mm, in the same category, when it is the only one on each side. No pair made by name changes. A wall both renamed and moved stays `removed` and `added`: nothing proves which wall it was. Partitions without an id are left as they are.
