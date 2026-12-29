# Roof geometry audit

Tested on `f405442b7e857c0c6115d27964a78286b5cf5f1a` (Node 24.22.3). All inputs are synthetic. The only tracked changes are the report and its reproduction files.

## Reproduce

From the repository root, run `npm ci` and `npm run build`. For each linked minimal input, set `f` to its path and run the following commands. The CLI excerpts below show the relevant fields only. The last command prints the actual drawing to stdout.

```sh
f=report/valley.arch
node dist/cli.js compile "$f" --overlay headroom --json
node dist/cli.js describe "$f" --facts headroom,quantities --json
node dist/cli.js lint "$f" --json
node dist/cli.js compile "$f" --overlay headroom -o -
node report/inspect.mjs "$f"
```

I also ran the three JSON commands on the valley example through `npm run -s cli --`. `inspect.mjs` shows the resolved roof data, joins and drawing primitives in model coordinates. Lengths and coordinates are in mm, areas in m².

**Area coverage.** Even with `--facts headroom,quantities`, `describe` has no pitched roof area. The quantity keys on the example are `walls, rooms, floor_area_net_m2, doors, windows`. The horizontal headroom bands are specified in [analysis.md](docs/analysis.md#headroom--floor-by-clear-height-under-a-sloped-ceiling). I treat the missing roof quantity as a scope limit, not a calculation failure.

Initial checkpoint: one minimized case, one confirmed discrepancy.

## Medium · V1 — A skylight can straddle a computed valley

[Minimal input](report/valley.arch) · `f=report/valley.arch` · run the commands above.

**Observed.** Compile returns `"ok": true, "format": "svg", "written": false, "bytes": 2532, "diagnostics": []`. Describe returns
`"roof_windows":[{"id":"roof_window_1","roof":"roof_1","at":{"x":3000,"y":5000},"width":800,"length":1000}]`. Lint returns no findings. The SVG draws the full window with `points="2600,4646.45 3400,4646.45 3400,5353.55 2600,5353.55"`. The same plan's `roofValleys(ir)` reports a valley from (1700,6300) to (4000,4000).

**Expected.** [Language reference, Roof window](docs/language-reference.md#roof-window--a-window-in-the-roof-plane) says “across a ridge, a hip or a valley, or past the roof's outline, the window is refused with `E_ROOF_WINDOW_FACE`”. At 45° the main south plane is `1000 + 6100 − y` and the wing's west plane is `1000 + x − 1900`. Equality gives `x + y = 8000`, through the centre. At y = 5000 the main plane is 2100, the wing rises from 1700 at x = 2600 to 2500 at x = 3400. A rigid pane cannot lie on that fold. Its projected depth is 707.107. The entire footprint lies north of the wing's original edge y = 5700, so the host selection is unambiguous.

**Trace and deduplication.** [resolveRoofWindow, facesOf, insideFace](src/elements/roof-window.ts) check the declared face and dormer cutouts. [meetRoofs and roofValleys](src/analyze/roof-valleys.ts) compute the join separately. The latter file explicitly says roof windows read the declared planes. This confirms a contract mismatch. The impact is an accepted and drawn impossible window on a joined roof. [Cards](docs/plans/product-roadmap/cards.md) RM9.146 and RM9.314 cover windows and valleys separately, RM9.276 addresses parsing and window details, RM9.282 and RM9.440 address 3D. No matching valley validation card found.
