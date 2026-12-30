# RM9.791 and RM9.792 measurement

Base `origin/main` at `c2530c28c`. Measurement only. All scripts run from the repository root after `npm ci` and `npm run build`.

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
| tools |59|57|63|0|0|
| **Total** |720|709|788|5|0|

RM9.791 found two genuine use mismatches in the same component definition and three false alarms. I judged the modeled space even in a deliberately defective test. A fixture-only test can still contain a real contradiction. A credible combined use counts as a false alarm. A purely syntactic test for absent `uses` would additionally flag six rooms already read as baths.

Eleven sources returned no IR with the stock registry. These are unassessed. They comprise one refused roof window, four keep fixtures, four resolve-order fixtures, the unclosed editor example and the custom-marker example. The import reader serves tracked files relative to the entry.

### Supplemental Markdown check

`node report/scan.mjs docs verify` also reads all 829 triple-backtick `arch` fences in tracked Markdown, including static examples. 159 resolve as standalone plans (175 storeys). 670 snippets or rejected plans have no standalone IR. Two inferred wet uses are already covered. Both RM9.791 hits are false alarms in the same mirrored geometry reproducer, where the boxes have no intended room programme. RM9.792 has no hits. Keep fences separate because snippets can duplicate checked-in plans.

## Embed experiment

`node report/size.mjs` runs the playground's Vite production build in memory, baseline → both checks → repeat baseline. The two baselines matched. A build plugin exposes the real public-API probe from the lazy lint entry only. It asserts both messages survive minification outside the embed path. The repository's `chunkWalk` follows static JS imports from `embed.html` and sums per-file gzip sizes.

| Gzip bytes | Base | Prototype | Change |
|---|---:|---:|---:|
| Embed startup JS |316,615|316,552|−63|
| Of which compiler |306,338|306,338|0|
| Lazy lint chunk alone |210,765|382,875|+172,110|

**No measured embed growth.** Only the embed entry changed size (2,792 → 2,729). Treat this as bundler variation, not a saving. The prototype leaves 1,448 B under 318,000 B. The lazy chunk cost is real in this build. It includes re-bundling effects from reaching the public analysis and joinery APIs through the package entry. This is one chunk, not a net editor download measurement. Reuse lint's existing context in production and measure again with catalog entries and registrations. No product code, budget or output file was edited.

## Eighty authored plans

`node report/scan.mjs plans verify` checks 80 distinct bodies, all resolved, 90 storeys. [Source and briefs](report/plans.mjs) expand deterministic wall, room and fixture statements. IDs S01–10 cover open primary suites, D01–09 dorms, P01–09 public toilets, C01–09 clinics, G01–09 changing rooms, K01–09 commercial kitchens, E01–09 early studies, F01–07 details and M01–09 multiple levels. These are deliberately difficult cases with controls, so the rates do not predict production prevalence.

| Check | Hits | Genuine | False alarms | Most frequent false alarms |
|---|---:|---:|---:|---|
| RM9.791 |27|15|12|Open suites 5, mixed utility 4, special equipment 3|
| RM9.792 |26|11|15|Early studies 9, details 3, surveys 3|

I read each hit against the brief and placed equipment. A dedicated wet cell misclassified or left without any effective use is a defect. A deliberately open or clinical use can be legitimate even if another author might also add a wet tag. Missing space records matter at handoff. Preliminary studies, supplier details and surveys need no room programme. [All individual decisions](report/review.tsv) are keyed by source, rule, level and room. A dash denotes the implicit storey or a storey-wide finding. Intent is judging evidence only. Neither check reads the brief.

The concave notch, circular floor, separate wall runs, door cuts, open shell, empty shell, outside furniture, loose symbols, same IDs on different floors and two empty storeys exercise the geometry and counting policy. F06 deliberately leaves one half blank. A single declared room defeats RM9.792 by design.

## Local dataset

There are no tracked `.arch` files under `dataset/`. Run `npm run -s dataset:gen` (default seed 20260712), then `node report/scan.mjs data verify`. All 400 authoring sources, 1,200 broken sources and 1,200 fixed sources resolved. **Both checks had zero hits in all three groups**, including zero label-only wet exclusions. Broken rows can have lint faults and still resolve. These 2,800 source observations include paired plans and are separate from tracked files. The generated rows stay ignored. This covers the local procedural generator, with no claim of identity to remote releases or coverage of paid model replies.
