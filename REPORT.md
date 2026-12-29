# Vertical circulation audit

Tested `10a7d3bc9083014d91edd401111dfebcfe036de6` on Node 24.22.3, npm 11.19.1.
Only this report and [the reproductions](report/) change. Run from the repository root.

```sh
npm ci
npm run build
node report/run.mjs
```

**8 distinct plans, 4 affected, 3 findings.** The counts cover the reproducible set, including
controls and attempted edits. A rejected edit counts as a trial. Its bad advice counts against
the original plan once. Replays, CLI cross-checks and exploratory drafts add no cases.
The runner uses seed 40 and checks the observed baseline. On a changed build a failure can
mean a fix. Each linked file below is the complete minimal input. Commands following each
link replay the case and controls. Output excerpts omit unrelated fields.

## Deduplication

Checked [the roadmap](docs/plans/product-roadmap/cards.md) before ranking. One finding per
cause. P1 means a wrong physical or reachability result, P2 a misleading check or unusable
specific repair, P3 an inaccurate instruction with a simple workaround.

## P1 · A reachable transfer room is labelled unreachable

[return.arch](report/return.arch) · `node report/run.mjs return` ·
`node dist/cli.js describe report/return.arch --facts egress --json` ·
`node dist/cli.js lint report/return.arch --json`

**Observed.** `reachable_levels: [-1,2,7]`. L2 reports
`{"id":"q","depthFromEntrance":null,"reachable":false,"bottleneckClearWidth":null}`
and `W_ROOM_UNREACHABLE` (“can't be reached from the entrance”). Yet the same plan
gives `egress.rooms` for L2/q `no_route: "lift-only"`. Adding a third car serving only
L2/q and L4/other gives `reachable_levels: [-1,2,4,7]`, L4/other reachable and L2/q
still unreachable. L2/q is the sole way to L4.

**Expected.** L2/q is reachable. Trace the adjoining stops from the sole entrance
L−1/r → A → L2/r → A → L7/r → B → L2/q. The two cars share an open room on L7.
There is no other visit to q. Removing A's middle stop even makes q reachable at
depth 1. [analysis.md:871–893](docs/analysis.md#L871-L893) says “The rooms it lands in
become **arrival rooms**” and [line 2246](docs/analysis.md#L2246) defines `lift-only`
as “when a lift would lead out”. Both cars work in either direction.
The exception for coming back to a room already crossed (lines 904–909) cannot explain
this first visit to a different room.

**Trace and overlap.** In [vertical-links.ts](src/vertical-links.ts), `roomAwareReach`
can propagate via q. But `arrivalRuns` calls `cutAt` on *the entire storey*, splitting A
at L2. This hides the approach from L7 to B. `roomsArrivedIn` drops q as a return trip
and [verticals.ts](src/describe/verticals.ts) `arrivalSeedRoomsOf` excludes it.
No duplicate found. RM9.567 concerns the room at a stair edge, RM9.754 the playground,
and RM9.755 balcony or obstructed routes. All car centres here are inside rooms.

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
