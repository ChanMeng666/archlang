# Intent and plan audit

Base `f405442b7e857c0c6115d27964a78286b5cf5f1a` from origin/main. Node 24.22.3 on Linux. All drawings and briefs here are synthetic. No live evaluator, services or external plans. CLI excerpts below retain relevant fields, with JSON whitespace condensed. From the repository root, run `npm ci`, `npm run build`, then the scripts below. Append `--full` to see the complete JSON from the CLI replays.

## Counts and scope

**359 of 1,120 generated plans affected. Five distinct findings.**

| Reproduction | Seed | Plans | Affected | Findings |
|---|---:|---:|---:|---|
| `node --import tsx report/proof.mjs` | 23 | 512 | 248 | A 124, B 57, C 67 |
| `node report/geometry.mjs` | 2302 | 608 | 111 | D 54, E 57 |

A plan is a distinct generated input drawing in a seeded campaign. The counts exclude reductions, controls made by editing an already counted drawing, reruns and exploratory probes. Affected means at least one confirmed discrepancy on the original or its prescribed follow-up. A legitimate brief miss alone is never an issue. The generators deliberately concentrate on boundaries and ambiguous inputs. These proportions do not estimate field prevalence.

Findings are grouped by cause across commands and sorted by impact. P1 means a false proof or wrong gate, P2 a wrong corrective action or diagnostic, P3 a reporting discrepancy. Card comparisons use [cards.md](docs/plans/product-roadmap/cards.md) at the base revision, including completed cards. Related work is distinguished from an existing report of the same defect.

## Confirmed

### A · P1 · One compound label defeats a capacity proof

[Mixed room](report/mixed.arch)

```arch
plan "P" { room at (0,0) size 2000x2000 label "Bedroom Kitchen" }
```

Run `node --import tsx report/proof.mjs` (section A). The script calls the offline library directly. R0 and R1 ask for at least 4 m² for bedroom and kitchen respectively. T caps the total at 4 m². All three requirement objects are printed.

```text
proveInfeasible: rule: 'capacity', conflicts: [ 'R0', 'R1', 'T' ]
reason: 'the stated per-room minima demand 8 m² of floor, above the stated ceiling of 4 m²'
checkFidelity: ok: true, compiled: true, drifted: []
```

The correct proof list is empty. Both words occur literally in the one label. Each independent filter returns the same 2000 × 2000 mm room, so both readings and the total are 4 m². This reproduces even without using a room type or authored use to bridge concepts. It concerns the direct proof API used by fidelity. The separate one-room-one-concept assignment in CLI intent would require two rooms.

`src/intent-feasibility.ts` (`conceptsMayOverlap`, `proveInfeasible`) compares vocabulary entries pairwise and adds supposedly disjoint demands. `eval/fidelity.ts` (`scopeRooms`, `checkRequirement`, `checkFidelity`) filters each scope independently through `src/intent-concepts.ts` (`roomMatchesConcept`). The proof's own contract says “Returns `[]` for a satisfiable set.” **No duplicate found.** RM9.3 introduced proofs. RM9.671, RM9.684 and RM9.689 concern CLI intent and assignment.

### D · P1 · Translating a rectangle by 0.1 mm reverses both area gates

[Plan](report/shift.arch), [minimum](report/min.json) and [maximum](report/max.json)

```arch
plan "P" { room id=a at (0.1,0) size 2000.1x3005 }
```

```sh
node dist/cli.js validate report/shift.arch --intent report/min.json --json
node dist/cli.js validate report/shift.arch --intent report/max.json --json
node dist/cli.js score report/shift.arch --brief report/min.json --json
node dist/cli.js score report/shift.arch --brief report/max.json --json
node report/geometry.mjs
```

Each brief applies the same bound to room a and to the total. The script also reruns each after changing only the x origin to 0.

| Bound | At x = 0.1 mm | At x = 0 mm and expected at both positions |
|---|---|---|
| min 6.010301 | exit 2, 1/3, score 0.3333, `E_INTENT_ROOM_AREA` and `E_INTENT_TOTAL_AREA` | exit 0, 3/3, score 1 |
| max 6.0103 | exit 0, 3/3, score 1, `violations: []` | exit 2, 1/3, score 0.3333 |

The exit column refers to validate. Score exits 0. The minimum diagnostic says `total 6.0103 m² outside [6.010301, ∞] (floor)`. Exact arithmetic gives 2000.1 × 3005 = 6,010,300.5 mm². [The intent contract](docs/intent.md#the-shape) says “An exact half mm² rounds up.” The correct value is 6,010,301 mm². The 54 affected draws each failed both ways, counted once. All 512 independent size checks passed.

`src/describe/rooms.ts` builds `floor_polygon` from `roomCorners`. The right edge becomes 2000.1999999999998. `src/intent.ts` (`ringAreaMm2`, `exactRoomMm2`, `exactRoomArea`, `exactTotalFloorArea`) preserves that error in the decimal calculation before rounding. **No exact duplicate found.** RM9.671 and RM9.651 are related completed area cards. Neither lists this translation-dependent half-mm² case. RM9.605 is about net aggregation.

### B · P2 · A decimal equality crosses the strict proof threshold

[Plan](report/edge.arch) and [brief](report/edge.json)

```arch
plan "P" { room at (0,0) size 1010x1000 label "Bedroom" }
```

```sh
node dist/cli.js validate report/edge.arch --intent report/edge.json --feedback --json
node dist/cli.js score report/edge.arch --brief report/edge.json --json
```

Both list `E_INTENT_INFEASIBLE` before `E_INTENT_TOTAL_AREA`. Validate exits 2 with `"satisfied":2,"total":3`. Score exits 0 with `"score":0.6667`. The proof says `1 "bedroom" × at least 1.01 m² = 1.01 m² of rooms, above the total floor area of at most 1 m²`.

Keep the total-area failure, fraction and exits. Omit the proof and its relaxation prompt. [An impossible brief](docs/intent.md#an-impossible-brief) requires “more than 0.005 m² per room it counts plus 0.005 m²”. Exactly 1.01 − 1 = 0.010 m² equals the one-room allowance. In JavaScript that subtraction is 0.010000000000000009. This is a proof-policy breach, not evidence that these exact bands have a solution.

`src/intent-feasibility.ts` (`slackM2`, `exceeds`, `proveInfeasible`) and `src/intent.ts` (`validateIntent`, `infeasibleViolation`). **No duplicate found.** RM9.3 is the original feature. RM9.651 and RM9.671 cover area display and measurement, separate from this proof threshold.

### C · P2 · A surplus bedroom prompts the author to add another

[Plan](report/extra.arch) and [brief](report/extra.json) with `count.max = 1`

```arch
plan "P" {
  room at (0,0) size 2000x2000 label "Bedroom"
  room at (3000,0) size 2000x2000 label "Bedroom"
}
```

```sh
node dist/cli.js validate report/extra.arch --intent report/extra.json --feedback --json
node --import tsx report/proof.mjs
```

Exit 2. `E_INTENT_ROOM_MISSING` says `no room matching concept "bedroom" (needed 1–1, found 2)`. The feedback starts `Add a room for "bedroom"`. The script inserts `room at (6000,0) size 2000x2000 label "Bedroom"` before the closing brace and rechecks via stdin. Exit 2 again, now `needed 1–1, found 3`, still asking for an addition.

The failure is correct. The message should identify the excess and advise reducing the matching count by one. The [assignment rule](docs/intent.md#concept-matching) gives every matching bedroom to this only entry. The excess grows from 1 to 2 when following the prompt.

`src/intent.ts` (`checkRoomExists`, `blame`, `feedbackForViolation`) uses the shortage text for both sides of a band. **No duplicate found.** RM9.684 and RM9.689 cover room assignment. This case has one possible assignment.

### E · P2 · Repair describes a local cycle as impossible placement

[Plan](report/cycle.arch)

```arch
plan "P" {
  wall partition thickness 200 { (0,0) (0,3000) }
  furniture box at (600,800) size 1000x800
  furniture id=b box at (0,800) size 600x800
}
```

```sh
node dist/cli.js repair report/cycle.arch --json
sed 's/(0,800)/(2000,800)/' report/cycle.arch | node dist/cli.js validate - --strict --json
sed 's/(0,800)/(2000,800)/' report/cycle.arch | node dist/cli.js repair - --json
```

All exit 0. First repair returns `changed: false` with this unresolved reason for b.

```text
can't be placed without conflict — it cycles between 2 positions ((0,800) ↔ (100,800)); parked on the lowest of them, adjust manually
```

The witness gives `summary: "no warnings"` and `unresolved: []`. The wall ends at x = 100 on this side and the first piece spans [600,1600]. The same b fits at [2000,2600]. Only its x changes. The correction should report exhaustion of those two local moves. No automatic search or relocation is required.

`src/repair.ts` (`computeWallPush`, `computeOverlapPush`, `repairStorey` at `cycleNote`) treats a repeated move as evidence about all positions. **No duplicate found.** RM9.54 and RM9.637 address output validity and harmful edits. This is the explanation given when no edit ships.

## Unconfirmed

No other candidate included at this checkpoint.
