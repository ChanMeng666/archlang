# Reading a plan as a record of what was built

Card RM9.30. A design note only: it changes no source byte and proposes no change to an iron
law. The evidence is the HABS probe (`archlang-lab/plans/product-roadmap/evidence/2026-11-habs-probe.md`
§3 item 7, §4, §5 item 2, §8 row 6, §9.2 rows 5 and 7). An agent wrote the Breuer Exhibition
House (built 1949) from a public-domain survey drawing. `E_OPENING_NIB` refused 8 real doors
set tight to a corner, 7 doors were moved to pass, and strict validation left 13 warnings on a
house people have lived in for seventy years. The probe's reading: refusing what is unsound is
right for a design, and wrong for a record of a building that exists.

All behaviour below was read from `main` at `b0c765e` (`archlang explain <CODE> --json`,
`archlang lint --rules --json`, `src/lint/rules/stairs.ts`).

## 1. Which refusals and warnings become reports

A record reading changes one thing: whether a finding **fails** the plan. It keeps every
rule, every number and every message. The split is by what the check measures.

- **Design minimums** compare a drawn dimension with a threshold from the ruleset (a number
  `lint --rules` lists with its source). A built house may fall short of a modern minimum and
  still be what is there. In a record these are reported as observations.
- **Model integrity** checks whether the source describes one coherent building: rooms that
  overlap, an opening on no wall, a room nobody can reach, a broken `keep`. A record that fails
  these is a wrong record, so they stay as they are.

| Code | What it measures today | Record reading |
|---|---|---|
| `E_OPENING_NIB` | A relational opening (`door between`, `on <room>.<edge>`) whose jamb is nearer than `max(100 mm, host thickness / 2)` to a meeting wall's face. Refused, never moved; `compile()` reads no lint profile. | **Stays a refusal** (§4). The record path is the hand-placed form, which already only warns. |
| `W_OPENING_AT_JUNCTION` | The same nib for an opening placed `on <wall> at …` or `at (x,y) … wall <id\|category>`; `minJunctionNibMm` 100, `junctionNibThicknessRatio` 0.5. | Observation. |
| `W_DOOR_CLEARANCE` | Door width below `minDoorWidthMm` (700 by default). The probe's 24 in (610 mm) bathroom and closet doors. | Observation. |
| `W_PATH_TOO_NARROW` | The widest route into a room pinches below `minPathClearWidthMm`. Reported beside `W_DOOR_CLEARANCE` for the same narrow doors (§8 row 4: by design, they measure different things). | Observation when every pinch on the route is a drawn door or opening; integrity when furniture causes it, because furniture in a record is the author's choice. |
| `W_OPENING_OVERLAP` (pier thinner than `minMullionMm`, 100 mm) | The probe's 51 mm pier in a continuous bedroom glazing. | Observation for a pier; integrity for overlapping spans, which cannot both exist. |
| `W_STAIR_TOO_STEEP` | Run too short for the storey `height` at `stairMaxRiseMm` and `stairMinGoingMm`. Already judged **only when a height is written**; otherwise the coverage block says the stair checks were skipped. | Observation. |
| `W_ROOM_TOO_SMALL`, `W_ROOM_TOO_NARROW` | Area and short side against the profile's minimums. | Observation. |
| `W_DOOR_NEAR_CORNER`, `W_HOB_UNDER_WINDOW`, `W_BATH_VIA_BEDROOM`, `W_WC_SIDE_CLEARANCE` | Layout advice with sourced thresholds. | Observation. |
| `W_ROOM_OVERLAP`, `W_ROOM_UNREACHABLE`, `W_NO_ENTRANCE`, `W_KEEP_VIOLATED`, every other `E_*` | Model integrity. | Unchanged. |

The final list is a column in the rule table, so it is reviewed in one place. Every code not
named stays as it is until someone files it.

## 2. How a plan declares the reading

Three shapes were considered.

| Shape | For | Against |
|---|---|---|
| A lint profile (`--profile as-built`) | No language change. | A profile is a set of jurisdiction numbers; "as-built" is orthogonal (a record of a UK house still wants the UK numbers in its report). It lives on the command line, so a dataset plan read by someone else reads as a design. |
| `--profile-file` (MX2, `docs/plans/modularity-and-flywheel.md`) | External data. | Same as above, and MX2 is about numbers with sources, not about verdicts. |
| **A source statement**, for example `record as-built` at plan level | Travels with the file, so a corpus plan (RM9.29) is always read the same way. `describe()` can say so. Orthogonal to `--profile`. | A new language form: spec bytes (`spec.llm.md` sits near its 30,000-unit cap, so it waits on RM9.17), a byte-identity law, and an ADR. |

**Recommended: the source statement.** It is the only shape that makes the reading a fact about
the document. Proposed form and behaviour:

```text
record as-built [surveyed "<free text>"]
```

- Plan level, at most once (an `E_DUP_*` like the other plan settings).
- `lint()` keeps every diagnostic and its code. Each finding in the §1 observation column gains
  `"reading": "as-built"`, and `--strict` and `validate --strict` stop failing on those codes
  only. Integrity findings fail exactly as today.
- `describe()` gains `record: { reading: "as-built", surveyed: "…" }`, present only when the
  statement is written.
- `compile()` draws nothing new by default. The title block may carry one row ("AS-BUILT
  RECORD", the `surveyed` text) only when the plan writes `title`. That is a drawing change
  confined to plans that write the new form.

## 3. How the output marks what was assumed

What exists today already covers the largest case. A storey height that the drawing does not
give is not written, and then `W_STAIR_TOO_STEEP` is skipped and the coverage block says so;
`describe().heights` appears only once a height clause is written. The probe's stair warnings
came from a height the agent assumed and wrote. The rule for a record follows from this:

1. **Leave out what the drawing does not give.** An omitted height skips the checks that need
   it, and the coverage block names them. This needs no new feature.
2. **When a value must be written to draw at all** (a door width scaled off the sheet, a wall
   thickness read from poché), say so in `notes "…"`, which is drawing-only and already exists.
3. A per-value provenance marker (`width 610 assumed`) is **not proposed**. It would add a word to
   every dimension clause and a field to every `describe()` element. Revisit it only if RM9.29's
   converter output shows that notes are not enough.

## 4. The boundary with ADR 0004, ADR 0005 and ADR 0028 §5

- **No derived position slides, in either reading.** The record reading changes only whether a
  finding fails, never where anything is placed. This is the card's constraint and the probe's
  §5 item 2.
- **`E_OPENING_NIB` stays a refusal.** The author of a relational opening asked the compiler to
  derive a position; the derived position is either legal or refused (ADR 0028 §5). A record
  author can already write the door exactly where it is with the hand-placed form, which only
  warns with `W_OPENING_AT_JUNCTION` (probe §8 row 6: `door at (3000,590) … wall p`). Under
  `walls from rooms` the derived walls have no id, but `wall <category>` (for example
  `wall partition`) pairs with `at (x,y)` (`spec.llm.md`, door line). Checked on `main`: two
  rooms under `walls from rooms exterior 200 partition 100` with `door between a and b at 590
  from start width 900` is refused with `E_OPENING_NIB`; the same door as `door at (3000,590)
  width 900 wall partition swing in` compiles and lint reports `W_OPENING_AT_JUNCTION`. A
  converter (RM9.29) writes coordinates anyway.
- **So "`compile()` reads no lint profile" does not move.** The record statement is source, not
  a profile, and with `E_OPENING_NIB` unchanged `compile()` reads nothing new.
- **Option for the owner, not recommended now:** under `record as-built`, demote a relational
  `E_OPENING_NIB` to `W_OPENING_AT_JUNCTION` at the position the author wrote. Nothing slides,
  so ADR 0004 and 0005 hold, but ADR 0028 §5 would need an amendment, and `compile()` would
  branch on a source setting for an opening. Take it only if the hand-placed path proves a
  burden in real corpus work.

## 5. Byte impact

- **Existing examples: zero.** No corpus file writes `record`, so the byte-identity law
  (SHA-256 of SVG, `describe()` and `lint()` over the examples) holds unchanged.
- A plan that writes the statement changes its own `lint()` (a `reading` field on observation
  findings), its `describe()` (a `record` key) and, with `title`, its SVG (one title-block row).
- `spec.llm.md`: one line, about 150 UTF-16 units; it waits for headroom from RM9.17.
- Bundle: a field on existing diagnostics and one parse rule; `npm run size:embed` numbers go in
  the implementing PR.

## 6. Decisions for the owner

Decided by owner-delegated ruling RM-D198 (`../rulings.md` §6.83): adopt the form (waiting on spec
headroom from an RM-D124 deletion card, since RM9.17 is done, and on RM9.29), keep the §1 split, keep `E_OPENING_NIB` a refusal.

1. Whether to add `record as-built` as a language form (recommended), which needs an ADR.
2. Whether the observation column in §1 is the right split.
3. Whether to keep `E_OPENING_NIB` a refusal in a record (recommended) or take the §4 option.

## Cross-references

- RM9.65 (`clear-dimensions.md` in this folder, when it lands): writing rooms by tape-measured
  clear sizes, the other half of recording an existing home.
- RM9.29: the open-dataset converter that would write record plans.
- `examples/remodel.arch`: `status existing|demolish|new` on walls marks a renovation's phases.
  It answers "what changes", not "how to read the rules", and is unaffected.
