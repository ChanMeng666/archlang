# ArchLang equivalence audit

Tested origin/main `0f1ec11a36b021dd5472336de969d12d40e8a0cc` with Node 24.22.3 after `npm ci` and `npm run build`. Only the report and its local reproductions change.

## Deduplication

I compared symptoms and causes with [cards.md](docs/plans/product-roadmap/cards.md) and the root REPORT.md on each origin/wip/codex/hunt branch from 34 through 41. In numerical order the report revisions were `48d00c5b`, `3fd17c3c`, `124bd1a8`, `8c671aed`, `8d6066a0`, `49809218`, `31c462ac`, `c460a268`. Related work is identified per item. Repeated effects of one computation count once.

## Replay

Run `node report/cases.mjs` from the root. The first batch has one failing pair (two drawings, one wrong). These are fixed inputs with no random sampling. Each block below is the body of `plan "P" { … }`. The script prints either complete input with a second argument A or B. CLI cross-check for G1, with the same substitution available for each id:

```sh
for side in A B; do
  for verb in compile describe lint; do
    node report/cases.mjs G1 "$side" | npm run -s cli -- "$verb" - --json
  done
done
```

## Confirmed findings in severity order

### P1 · G1 · Midpoint placement moves a door by 73.63 mm and suppresses the thin-pier warning

Run `node report/cases.mjs G1`. B replaces `on w at center` with `at (1850,1700)`. The first two elements suffice to show the move. The window exposes the lint consequence.

```arch
grid 100
wall id=w exterior thickness 200 { (0,0) (3700,3400) }
door on w at center width 900
window on w at 3400 width 700
```

| Observed | A | B |
|---|---|---|
| First vertex of the SVG door leaf | 1491.54,1370.61 | 1545.76,1420.43 |
| describe totals, doors and windows | 1, 1 | 1, 1 |
| compile diagnostics | [] | W_GRID_SNAPPED |
| lint | [] | W_OPENING_OVERLAP, “leaving a 48 mm pier between them, under the 100 mm of a mullion” |

**Expected B geometry and lint on both.** [Wall attachment](docs/language-reference.md#door) (lines 2352–2358) walks the wall to its centre, then projects the snapped point onto the line. The [grid rule](docs/language-reference.md#plan-level-settings) says “a coordinate halfway between two going away from zero”. Half the vector is (1850,1700), which snaps to (1900,1700). The window snaps to (2500,2300). Project their difference along (3700,3400) and subtract the half-widths. The pier is (600×3700 + 600×3400) / √25250000 − 800 = 47.772 mm. A instead matches the SVG for (1800,1700), leaving 121.404 mm. The missing physical warning and displaced wall cut justify P1. Source-based snap notices are separate.

**Trace.** In `src/attach.ts` → `resolveAttachment`, `src/geometry.ts` → `segmentPointAlong` and `unit` compute (3700 / length) × (length / 2) = 1849.9999999999998. `src/num-format.ts` → `snapToGrid` correctly rounds that smaller input down. `src/lint/rules/openings.ts` → `openingOverlap.check` then measures the wrong pier.

**Duplicate check.** No match in 34–41 or the cards. RM9.520 covers inconsistent consumers after projection. Here the cut and symbol agree on the wrong grid point before projection. Hunt 38 M3/M6 concern off-wall diagnostics and hunt 34 G1 an arc joint. Neither occurs here.
