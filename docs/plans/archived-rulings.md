# Rulings and cards of archived programmes

These programmes moved whole to the private sibling repository `archlang-lab` (clone it next to this one). Code and docs here still cite their ruling and card ids, so each ruling is listed below with its sentence copied word for word from the moved README, and each card range with where it lives now.

## Rulings

- **PG-D1** · 每个功能只有一个入口。 (`archlang-lab/plans/playground-minimal/README.md`)
- **PG-D2** · 方案选择：一个画廊按钮，替代下拉和缩略图条。 (`archlang-lab/plans/playground-minimal/README.md`)
- **PG-D3** · 视图切换：浏览模式只有 Plan | 3D。 (`archlang-lab/plans/playground-minimal/README.md`)
- **PG-D4** · 3D 是舞台，不是一张卡片。 (`archlang-lab/plans/playground-minimal/README.md`)
- **PG-D5** · 导出、分享各一个菜单。 (`archlang-lab/plans/playground-minimal/README.md`)
- **PG-D6** · 一行事实，一行介绍。 (`archlang-lab/plans/playground-minimal/README.md`)
- **PG-D7** · 不变的东西。 (`archlang-lab/plans/playground-minimal/README.md`)
- **MP-D1** · The phone page is one screen. (`archlang-lab/plans/playground-mobile-perf/README.md`)
- **MP-D2** · Touch is a first-class input. (`archlang-lab/plans/playground-mobile-perf/README.md`)
- **MP-D3** · 3D draws only when someone can see it. (`archlang-lab/plans/playground-mobile-perf/README.md`)
- **MP-D4** · A visit pays only for what it uses. (`archlang-lab/plans/playground-mobile-perf/README.md`)
- **MP-D5** · Thumbnails are thumbnails. (`archlang-lab/plans/playground-mobile-perf/README.md`)
- **MP-D6** · Typing never freezes the page. (`archlang-lab/plans/playground-mobile-perf/README.md`)
- **MP-D7** · Laws unchanged. (`archlang-lab/plans/playground-mobile-perf/README.md`)
- **V-D1** · 2D colour comes as a NEW opt-in theme, `rendered`: symbols filled with soft material tints. (`archlang-lab/plans/visual-assets/README.md`)
- **V-D2** · A family's material is a property of the family (a fixed table, like `FIXTURE_FAMILIES`), never read from `label` and never a new language keyword. (`archlang-lab/plans/visual-assets/README.md`)
- **V-D3** · 3D stays T0 (pure TypeScript generators, CC0-free of any asset licence, fitted exactly to the footprint, quarter turns only), per ADR 0030 decision 9 and Q9. (`archlang-lab/plans/visual-assets/README.md`)
- **V-D4** · Every 3D default this adds (heights, mount heights, material slots, floor finish) is a labelled default in the `assumptions[]` ledger (ADR 0030 decision 5: no invisible architect). (`archlang-lab/plans/visual-assets/README.md`)
- **V-D5** · Pins move only with the card's reason in the commit and the test comment (laneway Mesh3D and GLB SHA-256, key-frame baseline per `e2e/fixtures/README.md`), as card A2b did. (`archlang-lab/plans/visual-assets/README.md`)
- **V-D6** · A new 2D family ships its 3D generator in the same card, so the two never fall out of step again. (`archlang-lab/plans/visual-assets/README.md`)
- **V-D7** · No core drawing change beyond `rendered` and the new families: over the corpus `describe()`, `lint()` and diagnostics stay byte-identical; a new family is appended at the END of `FIXTURE_FAMILIES` (the legend order). (`archlang-lab/plans/visual-assets/README.md`)
- **EH-D1** · How many executors at once?: Two, each running `check:quick` once with 2 vitest workers. The 2026-11-03 freeze was one executor plus the main session running heavy commands; audits with no heavy commands ran seven at once without incident. (`archlang-lab/plans/engineering-health/README.md`)
- **EH-D3** · `.claude/settings.local.json` turns the repo recipes off: Treat as deliberate (the list turns off every skill). Docs refer to recipes as files to read (`.claude/commands/x.md`), never as `/x`. (`archlang-lab/plans/engineering-health/README.md`)
- **EH-D4** · Where closed backlog entries go: `archlang-lab/backlog-archive.md`, as the backlog header already states. (`archlang-lab/plans/engineering-health/README.md`)
- **EH-D7** · CLI `import` containment (S-F2): Resolve with `realpath`; allow files under the process's working directory (not only the entry file's directory, so a shared library beside the plan still imports); `--import-root <dir>` widens it; `.arch` only; the parse error of an imported file reports line:col, never the token. (`archlang-lab/plans/engineering-health/README.md`)
- **EH-D8** · Diagnostic cap (S-F1): 500 diagnostics per compile, then one limit. Sub-cap output is byte-identical (pinned). Amended at the #597 review: severity follows the list, `E_DIAGNOSTIC_LIMIT` when any diagnostic of the full uncapped list is an error or the parser's dropped-error flag is set, else `W_DIAGNOSTIC_LIMIT` (the plan still renders, lints and describes). Budget and cap codes (`LIMIT_CODES`, `src/diagnostics.ts`) are never dropped; the 500 counts the others. (`archlang-lab/plans/engineering-health/README.md`)

The other engineering-health rulings (EH-D2, D5, D6, D9) are in the same lab README. The public-surfaces rulings (PS-D*) are still public, in `public-surfaces/README.md`.

- **ARC2** (arc edges in `room polygon`): `archlang-lab/plans/arc2-room-arcs.md`.
- **TR1–TR15** (ci-throughput research): `archlang-lab/plans/ci-throughput-research.md`; the open cards are in `product-roadmap/cards.md` track 9.

## Cards

- **PG1–PG5** (playground-minimal): the card table in `archlang-lab/plans/playground-minimal/README.md`.
- **MP1–MP10** (playground-mobile-perf; MP4 is split into MP4a and MP4b, and MP7 is deferred): the card table in `archlang-lab/plans/playground-mobile-perf/README.md`.
- **V1–V9** (visual-assets): `archlang-lab/plans/visual-assets/cards.md`.
- **EH0.1–EH0.10, EH1.1–EH1.24, EH2.1–EH2.14, EH3.1–EH3.10** (engineering-health): `archlang-lab/plans/engineering-health/cards.md`. Its README, `closing-audit.md` and `handoff.md` are in `archlang-lab/plans/engineering-health/` too.
- **S1, S2, C1, D1–D4, O1–O8, P1–P6, R1, V1** (public-surfaces; this V1 is not visual-assets V1): `archlang-lab/plans/public-surfaces/cards.md`. The X cards are still here, in `public-surfaces/3d.md`.
