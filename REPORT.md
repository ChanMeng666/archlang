# ArchLang documentation audit

Base `origin/main` at `10a7d3bc9`. Run from the root after `npm ci` and `npm run build`. Node v24.22.3 on Linux. No random sampling. The fixed seed for generated cases is 38. Only this report and its replay scripts are in scope for changes.

## Link check

`node report/links.mjs` checks 208 tracked Markdown files in docs plus the two root documents (208 total). It resolves 4,985 local links and image references including 4,016 Markdown fragments. Root-relative site images resolve under `docs-site/public`. The scanner includes explicit HTML IDs and uses the repository's GitHub heading algorithm. External URLs are listed separately with `--list`.

## Confirmed findings

### Low · L1 · Three dependency links point inside the wrong file

This is one generator defect. No plan participates. A neutral control for any plan-independent check in this report is `plan "P" { room at (0,0) size 3000x3000 }` in `p.arch`.

Run `node report/links.mjs`. Actual output, excluding totals

```text
anchor docs/plans/product-roadmap/cards-index.md:327 #rm9-383
anchor docs/plans/product-roadmap/cards-index.md:442 #rm9-461
anchor docs/plans/product-roadmap/cards-index.md:454 #rm9-314
```

Following the dependency in RM9.315, RM9.463 or RM9.475 cannot reach the named card. The index has rows for these targets but no matching IDs. Expect `cards.md#rm9-383`, `cards.md#rm9-461` and `cards.md#rm9-314`. The actual anchors are in `docs/plans/product-roadmap/cards.md` at lines 4507, 5139 and 4020. The Card column already uses the correct path. `scripts/gen-roadmap-index.ts` → `parseCards`, `renderCardsIndex` copies the Depends field into a different document without rebasing its fragments. No matching index-link repair card found in `cards.md`.
