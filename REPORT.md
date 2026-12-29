# HUNT-31 · Printed numbers and schedule content

Base `origin/main` at `f405442b7`. Only the audit files change. Run from the repository root after `npm ci` and `npm run build`.

```sh
node report/check.mjs
node report/check.mjs D1-1000 --source
node report/check.mjs D1 --cli
```

The first command counts distinct single-page inputs, once per source even when several cells fail. Each finding's command prints the actual SVG text and the expected data for mismatches. Add `--source` to any exact case ID for its complete .arch file, or `--cli` to cross-check the text with `node dist/cli.js compile - -o -`. All inputs are synthetic. The script reads the compiled SVG, including nested text spans. It uses no product measurement or formatting helper to calculate expectations. Seed 31. Exploratory trials, diagnostics-only inputs and repeat CLI checks are outside the totals.

## Triage

Checked [cards.md](docs/plans/product-roadmap/cards.md) first. Excluded HUNT-20 placement and clipping (RM9.713–715), the already tracked short partition at a facade (RM9.693) and window attribution by a corner (RM9.705). The findings below are grouped by cause and sorted by impact. P1 means a misleading building quantity or omitted measurement, P2 a narrower error in content, P3 a precision or presentation defect. Reference line numbers below are in [the language reference](docs/language-reference.md) at the base commit.


**First batch** — 4 drawings, 3 affected, 3 distinct findings.

### D1 · P3 · The same opening changes width on reflection

```arch
plan "Test" {
  dims auto
  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  window on w at 1000 width 900.055
  schedule openings
}
```

Run `node report/check.mjs D1 --cli`. The top chain reads `649.97 | 900.05 | 2649.97`, but W01 reads `900.06`. Reflect about x = 2000 by changing 1000 to 3000. The chain reads `2649.97 | 900.06 | 649.97` and W01 still reads `900.06`.

Lines 2943 and 4525 specify the opening edges and nominal width. At x = 1000 the jambs are 549.9725 and 1450.0275. Subtracting gives 900.055 mm, or 900.06 at two places. The piers to −100 and 4100 round to 649.97 and 2649.97. These three add to 4200.00. The first chain adds to 4199.99. The reflected chain demonstrates the discrepancy independently of any tie policy.

Trace through `src/scene-build.ts` (`synthGbChains`, `emitChain`) and `src/elements/dim.ts` (`dimTextPrim`). Subtracting the generated endpoints loses the tie before printing. `src/opening-schedule.ts` (`openingRows`) uses the width directly. No matching card. RM9.711 concerns acceptance and whole-span recognition.

### D2 · P3 · A decimal tie rounds down even without subtracting endpoints

```arch
plan "Test" {
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  window on w at center width 1024.215
  schedule openings
  dim (0,0)->(1024.215,0)
}
```

Run `node report/check.mjs D2 --cli`. Both the hand dimension and W01 print `1024.21`. The two independent readings share one formatter. Either element can be removed to test just the other path. Lines 2878 and 4525 require the measured and nominal lengths in mm. At the formatter's two places and half-away rule, 1,024,215 µm divided by 10 is 102421.5 hundredths, hence **1024.22**.

`src/num-format.ts` (`makeNumFmt`, `fmt2`, `roundAway`) multiplies the binary value by 100 yielding 102421.49999999999. This occurs on a direct argument to `openingRows` and also in `dimTextPrim`. No matching card. RM9.651 is about area.

### L1 · P3 · Distinct material specifications print identical legend labels

```arch
plan "Test" {
  legend
  wall exterior thickness 200 material brick scale 1.001 { (0,0) (5000,0) }
  wall exterior thickness 200 material brick scale 1.002 { (0,3000) (5000,3000) }
}
```

Run `node report/check.mjs L1 --cli`. SVG defines `hatch-brick-s1_001-a0` and `hatch-brick-s1_002-a0`. Both rows say `brick x1`. The exact factors are 1001/1000 and 1002/1000. Distinguish them, e.g. `brick x1.001` and `brick x1.002`. Lines 4618–4619 require one row per distinct hatch. The explicit naming invariant on `src/sheet-tables.ts`'s `hatchName` is “so two specs of one material never collapse to the same label”. `src/hatches.ts` (`patternId`) keeps both values, while `hatchName` applies `fmt2` to both. No matching card. RM9.714 concerns table layout.
