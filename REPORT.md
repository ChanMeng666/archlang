# Outdoor audit · hunt 26

Base `origin/main` at `f405442b7e857c0c6115d27964a78286b5cf5f1a`. Node 24.22.3, npm 11.19.1. Only this report and its reproducer are changed.

**17 distinct plans run, 4 affected, 2 confirmed defects.** Counts cover the reproducible corpus, including controls. Each unique source counts once across compile, describe, lint and CLI replays. Affected means a confirmed mismatch. These are targeted cases, so the fraction does not estimate prevalence.

## Deduplication

Checked [product cards](docs/plans/product-roadmap/cards.md) at the base above before ranking. RM1.3e (lines 370–380) already delivered the barrier rule. Its remaining outdoor walk graph is separate from today's false entrance results. RM9.104 covers missing subtotal fields and deferred curved outdoor edges. RM9.138 covers grid tolerance on balcony rails. RM9.705, RM9.714 and RM9.715 already cover corner-window facing, table overflow and clipping at the sheet edge. RM9.722 concerns angled bays. None of these scope items is counted as a new defect.

## Reproduction

Run from the root. All geometry is synthetic, in mm. The script compares the built public APIs with independent expectations, prints mismatches and reports counts. An assertion failure means a broken setup or unexpected control. The single-case commands below print actual and expected data. To obtain any complete standalone `.arch`, use `node report/run.mjs --arch NAME`.

```sh
npm ci
npm run build
node report/run.mjs
node report/run.mjs --arch gate-2400 | npm run -s cli -- describe - --json
node report/run.mjs --arch water-deck | npm run -s cli -- lint - --json
node report/run.mjs --arch water-deck | npm run -s cli -- compile - --json
```

P1 indicates a wrong access or measurement decision. P2 indicates a misleading drawing or diagnostic. P3 indicates a minor discrepancy. For F1–F2 the output tuple is `[access.edges[0].exterior, closedGround or null, access.entrances, has W_NO_ENTRANCE]`.

## P1 · F1 · A gate opens a fence anywhere in its swing

`node report/run.mjs gate-2400`

```arch
plan "P" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  room id=r at (0,-3000) size 4000x3000
  door id=d on w at 2000 width 900
  outdoor id=a lawn at (0,0) size 4000x3000
  outdoor paving at (0,3000) size 4000x1000
  fence { (0,0) (0,3000) (4000,3000) (4000,0) }
  furniture garden_gate at (1400,2400) size 1200x1200
}
```

Actual `[true,null,["d"],false]`. Expected `[false,"a",[],true]`. The closed leaf at y = 2400 misses the fence at y = 3000 by 600 mm. [Language reference, lines 3962–3963](docs/language-reference.md#it-is-not-a-room-and-it-obstructs-nothing) says “it opens the fence that runs along its back edge, within 1 mm of it. Farther off it opens nothing”. At 2998 it also opens. At 3002 it closes. Even 1799 opens, with a 1201 mm separation. Tests at 2999, 3000 and 3001 correctly open.

In `src/analyze/ground-walk.ts`, `outsideGate` (347–369) clips against the entire footprint enlarged across the leaf. `closedRegions` applies it to both barriers and gap closures. The correct back edge is available in `leafOf`. **Cards** · Related to completed RM1.3e (b), no duplicate for swing depth.

## P1 · F2 · Fully covered water makes a narrow fence gap passable

`node report/run.mjs water-deck`

```arch
plan "P" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  room id=r at (0,-3000) size 4000x3000
  door id=d on w at 2000 width 900
  outdoor id=a lawn at (0,0) size 4000x3000
  outdoor paving at (0,3000) size 4000x1000
  fence { (0,0) (0,3000) (1800,3000) }
  fence { (2300,3000) (4000,3000) (4000,0) }
  outdoor water at (1800,2600) size 500x800
  outdoor deck at (1800,2600) size 500x800
}
```

Actual `[true,null,["d"],false]`. Expected `[false,"a",[],true]`. Gap = 2300 − 1800 = 500 mm. The last deck covers all 0.40 m² of water. Removing only the hidden water restores the expected result. Swapping deck and water also closes the gap. Without either patch, 599 closes and 600 opens.

[Language reference, lines 3959–3961](docs/language-reference.md#it-is-not-a-room-and-it-obstructs-nothing) says “A narrower gap there is closed.” [Access facts, line 321](docs/analysis.md) specify “the topmost surface at the door decides”. Here the door always sees lawn. The changed gap sees the same deck in both dry cases. The ground algorithm itself specifies “the edge of visible `water`” in `src/analyze/ground-walk.ts` line 6.

`closedRegions` in that file (449–484) adds **every** water edge to `stops` before checking visibility. Both loose ends then appear to stand on a barrier and lose their 500 mm bridge. The later `topmost` pass removes the water barrier but cannot restore the bridge. **Cards** · No duplicate. RM1.3e (c) covers the general rule. RM9.419 deals with 3D display.
