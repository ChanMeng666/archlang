# Vertical circulation audit

Tested `10a7d3bc9083014d91edd401111dfebcfe036de6` on Node 24.22.3, npm 11.19.1.
Only this report and [the reproductions](report/) change. Run from the repository root.

```sh
npm ci
npm run build
node report/run.mjs
```

**5 distinct plans, 2 affected, 2 findings.** The counts cover the reproducible set, including
controls and attempted edits. A rejected edit counts as a trial. Its bad advice counts against
the original plan once. Replays, CLI cross-checks and exploratory drafts add no cases.
The runner uses seed 40 and checks the observed baseline. On a changed build a failure can
mean a fix. Each linked file below is the complete minimal input. Commands following each
link replay the case and controls. Output excerpts omit unrelated fields.

## Deduplication

Checked [the roadmap](docs/plans/product-roadmap/cards.md) before ranking. One finding per
cause. P1 means a wrong physical or reachability result, P2 a misleading check or unusable
specific repair, P3 an inaccurate instruction with a simple workaround.

## P2 · A three-stop escalator sends the author to the wrong floor

[entry.arch](report/entry.arch) · `node report/run.mjs entry` · `node dist/cli.js lint report/entry.arch --json`

**Observed.** `vertical.reachable_levels = [-1,2]`. On level 7, `W_NO_ENTRANCE` says
“write the stop on level -1 as `dir up`”. That stop already says `up`. Following the
direction advice leaves the same input and warning.

**Expected.** Name level 2. From [analysis.md, lines 1028–1035](docs/analysis.md#L1028-L1035),
“`dir down` at both is a down one” and “the escalator is read both ways” for up below,
down above. The only blocked leg is 2 → 7. Changing just the middle direction to `up`
gives `[-1,2,7]` and removes the warning.

**Trace and overlap.** [entrance.ts](src/lint/rules/entrance.ts), `storeyGap` → `stopElsewhere`,
takes the first reachable stop when no stop has `steps_off`, then tests the direction
of the adjacent pair. [vertical-links.ts](src/vertical-links.ts), `roomAwareReach` and
`escalatorTravels`, traverse adjacent pairs. **Partial overlap** with completed
[RM9.567](docs/plans/product-roadmap/cards.md#rm9-567) on wrong-floor advice for stairs.
This case has one room per floor and a one-way leg. RM1.3e item 3 concerns naming a main entrance.

## P3 · The unmatched elevator hint asks for invalid syntax

[car.arch](report/car.arch) · `node report/run.mjs car` · `node dist/cli.js lint report/car.arch --json`

**Observed.** `W_STAIR_UNMATCHED` says “Draw the matching run with the same id `e` on
the storey above or below (each storey declares its own `dir`).” Copying the car to L2
with `dir down` gives `E_PARSE` / `Unknown statement "dir"`.

**Expected.** Advise copying the id and footprint alone. [spec.llm.md:82](spec.llm.md#L82)
gives `elevator [id=…] at (x,y) size <W>x<H>`. Copying it without a direction connects
`[-1,2]` and clears the warning.

**Trace and overlap.** [vertical.ts](src/lint/rules/vertical.ts), `stairUnmatched.check`,
and [the catalogue](src/error-catalog/vertical.ts), `W_STAIR_UNMATCHED`, give shared advice
for all three kinds. No duplicate found. RM9.533 covers stair directions.
