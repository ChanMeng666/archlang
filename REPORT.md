# Should ArchLang warn about wet fixtures and missing rooms?

**Keep both broad checks off by default.** The first catches wrong room tags but also flags legitimate shared spaces. The second is useful at handoff, when the author expects room checks to run. Neither check changed product behavior.

| Scope | Check | Hits | Genuine | False | Three most common false alarms |
|---|---|---:|---:|---:|---|
| Tracked plans, local dataset and 80 authored plans | RM9.791 |32|17|15|Shared utility or changing space 6, open suite 5, specialist equipment 3|
| Same sources | RM9.792 |26|11|15|Early study 9, detail 3, survey 3|
| Also counting Markdown fences | RM9.791 |34|17|17|Same top three, plus two hits in a repair example|
| Also counting Markdown fences | RM9.792 |26|11|15|Unchanged|

[All 60 judgments and reasons](report/review.tsv) include two supplemental Markdown hits. The false alarms are counted among emitted warnings. There was no independent census of defects among silent inputs. Of the 17 genuine RM9.791 hits, 15 come from authored scenarios and two from one repeated test pod. Every RM9.792 hit comes from an authored scenario.

* **RM9.791 — default off.** Offer a manual contents check. A plan can have a plausible primary use and a shower, tub or toilet. Even the residential cases include deliberate open suites. Retyping can trigger unrelated dwelling advice. I would not switch this on in `residential-basic` or a geographic or accessibility profile.
* **RM9.792 — only in an opt-in handoff profile.** This profile is a proposal. Until one exists, leave the check off. An explicit request to check a completed plan is better evidence of intent than its furniture count. Keep one advisory per affected storey, with no automatic room creation.

**Edit result.** All 60 warnings cleared on edited copies. Existing lint can report new issues once the rooms are classified. **Embed result.** Startup JS measured 316,615 → 316,551 gzip bytes. The compiler chunk did not change. The lazy lint chunk grew in this prototype.

## Reproduce

Base `origin/main` at `c2530c28c`, Node 24.22.3 on Linux. Run from the repository root. Only the local procedural dataset step writes dataset files, under ignored `dataset/out/`. No paid calls or remote data are needed.

```sh
npm ci
npm run build
node report/scan.mjs repo verify
node report/scan.mjs docs verify
npm run -s dataset:gen
node report/scan.mjs data verify
node report/scan.mjs plans verify
node report/summary.mjs
node report/replay.mjs
node report/size.mjs
```

## What counts as a hit

[Both probes](report/checks.mjs) use the built public entry `dist/index.js`. The scanner asserts the package name resolves to that exact module. `resolvePlan` expands imports and placements. Each explicit level is visited once, with no second pass over its lowest level. A rejected source is counted in attempts only. Examples and generated pairs are not independent observations.

* **791** checks the footprint centre of `wc`, `toilet`, `shower`, `bath`, `tub` and `bathtub`. A basin, urinal, bidet, laundry tub or hot tub alone is insufficient. The centre must be strictly inside the actual room shape. The probe uses the resolved polygon for nonrectangular rooms and the exact circle for round rooms. One room produces at most one finding. Explicit uses win. With none, `describe` supplies the effective uses inferred from the label or ID. Either `bath` or `wc` anywhere in that list suffices. This measures a gap in classification. Requiring literal tags would add six already classified rooms in tracked files, three in authored plans and two in fences.
* **792** first requires zero rooms on that storey. It calls `joinWallSet` on copies of the resolved walls with openings bridged, then `loopsToPolygons` on the joined outline. A furniture centre must lie in a hole, at positive even nesting depth. Outside points, wall solids and boundary points do not qualify. Several enclosures still yield one hint. Empty shells and loose furniture alone stay silent.

The centre test follows the existing contents rule's convention. It can count a fixture straddling a partition or two overlapping rooms. The public rings approximate curved edges and can disagree near an arc. A gap between wall ends can break the enclosure even when a declared doorway of the same width would be bridged. A sealed enclosure counts even without a door. These are measurement choices, with no inference about code compliance.

## Tracked .arch files

`node report/scan.mjs repo verify` checks every hit against [the review ledger](report/review.tsv). Replace `verify` with `all` for per-input JSON lines including resolution errors and inferred wet uses. Files are counted by path, including twins. A room with multiple qualifying fixtures counts once. A storey without rooms counts at most once.

| Source | Attempted | Resolved | Storeys | RM9.791 | RM9.792 |
|---|---:|---:|---:|---:|---:|
| examples |68|68|78|0|0|
| docs + docs-site |28|28|29|0|0|
| eval |40|40|40|0|0|
| packages |60|59|70|0|0|
| playground + scripts |4|4|5|0|0|
| test |461|453|503|5|0|
| tools |59|58|64|0|0|
| **Total** |720|710|789|5|0|

RM9.791 found two genuine use mismatches in the same component definition and three false alarms. I judged the modeled space even in a deliberately defective test. A fixture-only test can still contain a real contradiction. A credible combined use counts as a false alarm. A purely syntactic test for absent `uses` would additionally flag six rooms already read as baths.

Eleven sources initially returned no IR with the stock registry. Loading the example's own `surveyMarker` plugin recovered one plan (no hits). Ten remain unassessed, comprising one refused roof window, four keep fixtures, four resolve-order fixtures and the unclosed editor example. The import reader serves tracked files relative to the entry.

### Supplemental Markdown check

`node report/scan.mjs docs verify` also reads all 829 triple-backtick `arch` fences in tracked Markdown, including static examples. 159 resolve as standalone plans (175 storeys). 670 snippets or rejected plans have no standalone IR. Two inferred wet uses are already covered. Both RM9.791 hits are false alarms in the same mirrored repair example, where the boxes have no intended room programme. RM9.792 has no hits. Keep fences separate because snippets can duplicate checked-in plans.

## Local dataset

There are no tracked `.arch` files under `dataset/`. Run `npm run -s dataset:gen` (default seed 20260712), then `node report/scan.mjs data verify`. All 400 authoring sources, 1,200 broken sources and 1,200 fixed sources resolved. **Both checks had zero hits in all three groups**, including zero label-only wet exclusions. Broken rows can have lint faults and still resolve. These 2,800 source observations include paired plans and are separate from tracked files. The generated rows stay ignored. This covers the local procedural generator, with no claim of identity to remote releases or coverage of paid model replies.

## Eighty authored plans

`node report/scan.mjs plans verify` checks 80 distinct bodies, all resolved, 90 storeys. [Source and briefs](report/plans.mjs) expand deterministic wall, room and fixture statements. IDs S01–10 cover open primary suites, D01–09 dorms, P01–09 public toilets, C01–09 clinics, G01–09 changing rooms, K01–09 commercial kitchens, E01–09 early studies, F01–07 details and M01–09 multiple levels. These are deliberately difficult cases with controls, so the rates do not predict production prevalence.

| Check | Hits | Genuine | False alarms | Most frequent false alarms |
|---|---:|---:|---:|---|
| RM9.791 |27|15|12|Open suites 5, mixed utility 4, special equipment 3|
| RM9.792 |26|11|15|Early studies 9, details 3, surveys 3|

I read each hit against the brief and placed equipment. A dedicated wet cell misclassified or left without any effective use is a defect. A deliberately open or clinical use can be legitimate even if another author might also add a wet tag. Missing space records matter at handoff. Preliminary studies, supplier details and surveys need no room programme. [All individual decisions](report/review.tsv) are keyed by source, rule, level and room. A dash denotes the implicit storey or a storey-wide finding. Intent is judging evidence only. Neither check reads the brief.

The concave notch, circular floor, separate wall runs, door cuts, open shell, empty shell, outside furniture, loose symbols, same IDs on different floors and two empty storeys exercise the geometry and counting policy. F06 deliberately leaves one half blank. A single declared room defeats RM9.792 by design.

## How much would narrower conditions buy?

`node report/summary.mjs` totals the ledger and filters the **same 80 authored plans**. These exploratory cuts were chosen after review. Their misses below are relative to true hits of the broad rules. None estimates population recall.

| Condition | Genuine retained | False retained | Genuine lost |
|---|---:|---:|---:|
| 791, no effective use at all |3|0|12|
| 791, require a pan (`wc` or `toilet`) |11|1|4|
| 792, at least two enclosed pieces |11|12|0|
| 792, at least one door on that storey |11|1|0|
| 792, require zero rooms in the entire building, still counting by storey |9|13|2|

A pan requirement loses D01, D09 east, G03 and M02. Door presence separates many drafts in this constructed sample, where handoff plans usually have doors. E03 is itself a door study. A door elsewhere on the level says little about a specific enclosure. Requiring a door could also hide a finished layout that lost its openings. M01 and M08 are the two true omissions a building-wide gate misses.

## Exact English messages and replay

RM9.791 in S04 (`node report/replay.mjs S04 messages`)

> Room "r2" has sanitary fixtures (shower, wc) but no bath or wc use. For a dedicated wet room, set `uses bath`. For a shared room, use `uses storage bath` to keep its other functions. If a fixture is misplaced, move it to the correct room.

The message lists distinct fixture categories in order, prefers `bath` for a tub or shower and otherwise suggests `wc`. The shared-room sentence keeps the effective uses and is omitted when there are none. A multi-use declaration satisfies the check. The level and room ID travel with the finding.

RM9.792 in P08 (`node report/replay.mjs P08 messages`)

> Walls enclose furniture here, but this storey has no rooms. Room checks cannot run. Add a `room` for each intended space along the wall centrelines, with its `uses`. Skip this step for a sketch or detail.

`node report/replay.mjs` compiles and checks in-memory copies. Print a plan with `node report/replay.mjs S04`, append `after` to see the edit. The measured changes retype dedicated cells, retain other uses for shared rooms and insert the intended room schedule for blank floors. All modified sources compiled. **34/34 RM9.791 and 26/26 RM9.792 findings cleared**, including the supplemental fences. False alarms were edited as counterfactuals only. Choosing to keep a sketch unchanged leaves the hint present.

* 49 of the 80 authored plans had hits. After edits, 33 of those 49 still had stock lint findings and 30 showed at least one previously absent lint code. S01 gained `W_BATH_VIA_BEDROOM` and K04 gained `W_WET_ROOM_DOOR`. The counts compare code sets per source. CLI spot checks of the edited S04 and P08 used `describe - --json` and `lint - --json` respectively. P08 had no lint warnings after both rooms were restored.
* Moving a deliberately misplaced toilet back across the partition in a variant of S08 also cleared RM9.791. In the overlapping test pods, one definition edit cleared both true hits. The hall false alarm persisted until adding an inappropriate `wc` use to the hall. Prefer explicit ownership for overlaps, or abstain when ownership is ambiguous. Avoid automatic edits.
* In P08, declaring just the first bank silences RM9.792. Stock `W_FLOOR_UNASSIGNED` then flags the other side. Disappearance alone cannot prove completeness.

### PS2.30

`npm run -s lookup -- RM9.791` and `npm run -s lookup -- RM9.792` resolve the cards. The lookup tool rejects PS2.30, so I used [the plan-soundness card](docs/plans/plan-soundness/cards.md#L130) and [its exact café](test/plans/plan-soundness/audits/first-contact-plans/2026-10-24-rerun/4-cafe.arch). On this base the untyped café has five stock warnings, more than the historic one. Adding `uses kitchen` to `service` adds exactly `W_ROOM_MISSING_DEFINING`. The bar counter fails the kitchen worktop requirement. Both prototypes stay silent in both versions. K02 and K05 also show why the kitchen question is separate.

The shared lesson is to inspect contents before skipping unclassified rooms. On G03's dedicated shower bay, `uses bath` clears the warning. Deleting the use or changing it to `uses living` brings it back. Removing the use when the label already classifies a bathroom leaves the room covered by the stock use reader. These checks neither infer a kitchen nor change which rules run.

## Smallest implementation sites

* **791** fits [roomMissingDefining.check](src/lint/rules/room-contents.ts#L295). Read [heldIn(ctx, r)](src/lint/rules/room-contents.ts#L216) once and check the sanitary categories against [roomUses(r)](src/analyze/room-uses.ts#L20) **before** the empty-use skip at line 306. Keep the existing defining-item check and its coverage skip intact. For an independent toggle, register a sibling rule in the same file and share the held-piece result. Blame the room and identify the fixture. Avoid calling `describe` again.
* **792** fits the zero-room return at the start of [floorUnassigned.check](src/lint/rules/enclosure.ts#L1176). Exit cheaply when no furniture or walls exist. Reuse [facesOf(ctx)](src/lint/rules/enclosure.ts#L873) and [faceAt](src/analyze/wall-faces.ts#L152) on furniture centres, stopping on the first nonnegative face. Charge the existing point-test budget and preserve refusal coverage. If a separate rule is needed for the fixtures stage, put it beside this openings-stage rule. Point at the first qualifying piece and say which storey.
* Keep any registration with [the lint rules](src/lint/rules/index.ts#L159) and any new opt-in settings with [the profiles](src/lint/ruleset.ts#L600). Catalog and stage metadata would need their own checks. The prototype did not add production diagnostics, alter defaults or edit test expectations.

## Embed experiment

`node report/size.mjs` runs the playground's Vite production build in memory, baseline → both checks → repeat baseline. The two baselines matched. A build plugin exposes the real public-API probe from the lazy lint entry only. It asserts both messages survive minification outside the embed path. The repository's `chunkWalk` follows static JS imports from `embed.html` and sums per-file gzip sizes.

| Gzip bytes | Base | Prototype | Change |
|---|---:|---:|---:|
| Embed startup JS |316,615|316,551|−64|
| Of which compiler |306,338|306,338|0|
| Lazy lint chunk alone |210,765|382,909|+172,144|

**No measured embed growth.** Only the embed entry changed size (2,792 → 2,728). This small variation does not establish a repeatable saving. The prototype leaves 1,449 B under 318,000 B. The lazy chunk cost is real in this build. It includes re-bundling effects from reaching the public analysis and joinery APIs through the package entry. Net editor transfer can differ from this single chunk's size. Reuse lint's existing context in production and measure again with catalog entries and registrations. No product code, budget or output file was edited.
