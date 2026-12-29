# Intent and plan audit

Base `f405442b7e857c0c6115d27964a78286b5cf5f1a` from origin/main. Node 24.22.3 on Linux. All drawings and briefs here are synthetic. No live evaluator, services or external plans. CLI excerpts below retain relevant fields, with JSON whitespace condensed. From the repository root, run `npm ci`, `npm run build`, then the scripts below. Append `--full` to see the complete JSON from the CLI replays.

## Counts and scope

**248 of 512 generated plans affected. Three distinct findings.**

| Reproduction | Seed | Plans | Affected | Findings |
|---|---:|---:|---:|---|
| `node --import tsx report/proof.mjs` | 23 | 512 | 248 | A 124, B 57, C 67 |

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

## Unconfirmed

No other candidate included at this checkpoint.
