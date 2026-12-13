# Id prefixes

Every id prefix used to name an item in the backlog, the plans and the test index, with its shape, meaning
and home file. `test/id-registry.test.ts` scans those sources and fails when a prefix appears that is not
registered here, when a row is never seen, or when a home path is gone. A new programme or series adds its
rows here in the same PR.

## Shapes

An id is the first token of a line (after a heading mark, a table pipe, a bullet, bold marks or a backtick).
The prefix is one capital and up to five more letters. The separator that follows it gives the form:

| Form | Shape | Example | Section below |
|---|---|---|---|
| card | `PFX<n>[.<n>…][a-z]`; also `EMB.<n>` | `RM4.2`, `SR7.66`, `AL6b` | Card ids |
| backlog item | `PFX.<n>[a-z]` | `U.2a`, `SR.27` | Backlog ids |
| ruling | `PFX-D<n>[a-z]`; also a bare `D<n>` | `RM-D143`, `SR-D10` | Ruling ids |
| finding | `PFX-F<n>` | `PS-F1` | Finding ids |

A registry row is the pair (form, prefix), so the same letters can mean different things in different forms.
Scanned: `docs/backlog.md`, every `.md` under `docs/plans` except `research/` folders (dated notes, not
registries) and generated indexes (a file marked `<!-- GENERATED` that is an output of `scripts/generators.ts`; it only
mirrors a card or ruling list, and the test fails if a marked file is not a generator output), and the test lines of
`test/INDEX.md`. Not ids, and skipped by the scanner: `SHA-256`, `UTF-8`,
`Row-7`, `A11y` and `M4(2)` (a building-regulations category). Ids mentioned inside a sentence are not
scanned; only a line's first token is.

## SR has three meanings

| Id | Form | Means | Home |
|---|---|---|---|
| `SR.27` | backlog item | A review-residue item (`SR.1` to `SR.51`, the sections headed "Review residue of …"); `SR.27` is the `W_AREA_AS_LENGTH` residue | `docs/backlog.md` |
| `SR7.66` | card | A card of the showcase-redesign programme (`SR5c.1` and `SR7.74l` are sub-cards) | `docs/plans/showcase-redesign/README.md` |
| `SR-D10` | ruling | An owner ruling of the showcase-redesign programme | `docs/plans/showcase-redesign/README.md` |

Other prefixes follow the same split: `PS` is a plan-soundness card (`PS2.11a`), a public-surfaces ruling
(`PS-D1`) and a public-surfaces first-use finding (`PS-F1`); `RM` is a product-roadmap card and `RM-D` its ruling.

## Card ids

| Prefix | Meaning | Home |
|---|---|---|
| `A` | Preview-and-remodel card (A0 …) | `docs/plans/preview-and-remodel/cards.md` |
| `AF` | AI-first-language card | `docs/plans/ai-first-language/README.md` |
| `AL` | Label-crowding card | `docs/plans/label-crowding/cards.md` |
| `ARC` | Arc-wall card of the modularity programme | `docs/plans/modularity-and-flywheel.md` |
| `B` | Preview-and-remodel card (B1 …) | `docs/plans/preview-and-remodel/cards.md` |
| `BW` | Borrow-archify-section card | `docs/plans/borrow-archify-section/README.md` |
| `C` | Preview-and-remodel card (C1 …) | `docs/plans/preview-and-remodel/cards.md` |
| `CR` | Checker-reach card | `docs/plans/checker-reach/README.md` |
| `CRF` | Checker-reach follow-up card | `docs/plans/checker-reach/README.md` |
| `CV` | Coverage class of product-roadmap card RM9.0 | `docs/plans/product-roadmap/design/rm9.0-coverage-classes.md` |
| `DS` | Drawing-set card | `docs/plans/drawing-set/cards.md` |
| `E` | Preview-and-remodel card (E2) | `docs/plans/preview-and-remodel/cards.md` |
| `EMB` | Product-roadmap embedded-share card, in the dotted shape `EMB.<n>` | `docs/plans/product-roadmap/cards.md` |
| `EH` | Engineering-health card (archived programme) | `docs/plans/archived-rulings.md` |
| `F` | A finding or alternative local to one document (math-foundations, AF9 design) | `docs/plans/math-foundations/README.md`, `docs/plans/ai-first-language/af9-design.md` |
| `FW` | Flywheel card of the modularity programme | `docs/plans/modularity-and-flywheel.md` |
| `G` | Preview-and-remodel card (G1 …) | `docs/plans/preview-and-remodel/cards.md` |
| `H` | Preview-and-remodel card (H0 …) | `docs/plans/preview-and-remodel/cards.md` |
| `J` | Preview-and-remodel batch card (J1 …) | `docs/plans/preview-and-remodel/cards.md` |
| `K` | Law label of the keep byte-identity law (K1, K2, K3), cited by test headers | `test/INDEX.md` |
| `L` | A level or label local to one document (eval level L1 in the AF9 design) | `docs/plans/ai-first-language/af9-design.md` |
| `M` | A red-team verdict item cited by a test header | `test/INDEX.md` |
| `MF` | Math-foundations card | `docs/plans/math-foundations/cards.md` |
| `MP` | Playground-mobile-perf card (archived programme) | `docs/plans/archived-rulings.md` |
| `MX` | Modularity card (payload and module seams) | `docs/plans/modularity-and-flywheel.md` |
| `N` | A v3 evidence-gate row | `docs/plans/product-roadmap/README.md` |
| `P` | A principle or phase row local to one programme README | `docs/plans/ai-first-language/README.md`, `docs/plans/showcase-redesign/README.md` |
| `PG` | Playground-minimal card (archived programme) | `docs/plans/archived-rulings.md` |
| `PS` | Plan-soundness card | `docs/plans/plan-soundness/cards.md` |
| `Q` | An open question of a programme, answered in place | `docs/plans/product-roadmap/rulings.md`, `docs/plans/borrow-archify-section/README.md` |
| `R` | A rule or grade local to one document (keep grades, roof preview) | `docs/plans/plan-soundness/README.md` |
| `RK` | A first-contact audit finding | `docs/plans/plan-soundness/handoff.md` |
| `RM` | Product-roadmap card | `docs/plans/product-roadmap/cards.md` |
| `S` | A card local to one programme (label-crowding, preview-and-remodel, archived public-surfaces) | `docs/plans/label-crowding/cards.md`, `docs/plans/archived-rulings.md` |
| `SR` | Showcase-redesign card (see the SR table) | `docs/plans/showcase-redesign/README.md` |
| `T` | A legacy task label (accessibility T4.x, fmt law T5.x) cited by test headers | `docs/backlog.md`, `test/INDEX.md` |
| `TP` | Product-roadmap tooling-process card | `docs/plans/product-roadmap/cards.md` |
| `TR` | Product-roadmap CI-throughput card | `docs/plans/product-roadmap/cards.md` |
| `V` | Visual-assets card (archived programme) | `docs/plans/archived-rulings.md` |
| `W` | A legacy wave label (W3b, W7) cited in the backlog and test headers | `docs/backlog.md` |
| `X` | Public-surfaces 3D card | `docs/plans/public-surfaces/3d.md` |

## Backlog ids

Each prefix is a series of items under one topic in `docs/backlog.md`; the topic is the section it sits in.

| Prefix | Meaning | Home |
|---|---|---|
| `A` | Accessibility of the compiled drawing | `docs/backlog.md` |
| `AG` | Residue of a `check:quick` review | `docs/backlog.md` |
| `AX` | Docs-site sidebar accessibility | `docs/backlog.md` |
| `BND` | Bundler findings from a consumer | `docs/backlog.md` |
| `C` | Circulation findings | `docs/backlog.md` |
| `CO` | Limits of a defaulted footprint | `docs/backlog.md` |
| `CP` | Teaching a plan through saved edits | `docs/backlog.md` |
| `D` | Symbol-drawing findings (fence ticks, hatch, `bounds()`) | `docs/backlog.md` |
| `DE` | Docs-site example page cost | `docs/backlog.md` |
| `E` | Equivariance findings | `docs/backlog.md` |
| `EB` | Embed-path size findings | `docs/backlog.md` |
| `EH` | Dormant findings of the engineering-health audit | `docs/backlog.md` |
| `EV` | Dataset and eval findings | `docs/backlog.md` |
| `FB` | Floor boards in real millimetres | `docs/backlog.md` |
| `FS` | Wall-face probe findings | `docs/backlog.md` |
| `G` | Plan JSON round-trip findings | `docs/backlog.md` |
| `H` | Downstream findings (lint messages, `finish` options) | `docs/backlog.md` |
| `HX` | Hosted export and agent access | `docs/backlog.md` |
| `L` | What still overflows, by design | `docs/backlog.md` |
| `LS` | Language-server rename findings | `docs/backlog.md` |
| `M` | Multi-storey and shaft findings | `docs/backlog.md` |
| `N` | Plan-level settings and tag-placement findings | `docs/backlog.md` |
| `NR` | Net-area and `finish` findings | `docs/backlog.md` |
| `O` | Registry-listing follow-ups | `docs/backlog.md` |
| `P` | Arc-host swing findings | `docs/backlog.md` |
| `PG` | Playground findings | `docs/backlog.md` |
| `RR` | Re-printing fix findings | `docs/backlog.md` |
| `S` | `strip` and `zone` findings | `docs/backlog.md` |
| `SK` | Claude-skill packaging | `docs/backlog.md` |
| `SR` | Review-residue items under the "Review residue of …" sections (`SR.1` is the `NR.16` classifier leftovers); not the showcase programme | `docs/backlog.md` |
| `ST` | Stair findings | `docs/backlog.md` |
| `U` | Units, unit-guard and input-validation findings | `docs/backlog.md` |
| `UF` | Multi-level and imperial-input findings | `docs/backlog.md` |
| `V` | Axonometric view removal | `docs/backlog.md` |
| `VA` | 3D balcony and railing findings | `docs/backlog.md` |
| `WS` | Example-page freshness | `docs/backlog.md` |

## Ruling ids

Owner decisions of a programme, recorded with their reverse-if in that programme's README or rulings file.

| Prefix | Meaning | Home |
|---|---|---|
| `AL` | Label-crowding ruling | `docs/plans/label-crowding/README.md` |
| `D` | A programme-local ruling in the bare shape `D<n>` (drawing-set, plan-soundness, preview-and-remodel) | `docs/plans/drawing-set/README.md`, `docs/plans/plan-soundness/README.md`, `docs/plans/preview-and-remodel/README.md` |
| `CR` | Checker-reach ruling | `docs/plans/checker-reach/README.md` |
| `EH` | Engineering-health ruling (archived) | `docs/plans/archived-rulings.md` |
| `MF` | Math-foundations ruling | `docs/plans/math-foundations/README.md` |
| `MP` | Playground-mobile-perf ruling (archived) | `docs/plans/archived-rulings.md` |
| `PG` | Playground-minimal ruling (archived) | `docs/plans/archived-rulings.md` |
| `PS` | Public-surfaces ruling | `docs/plans/public-surfaces/README.md` |
| `RM` | Product-roadmap ruling | `docs/plans/product-roadmap/rulings.md` |
| `SR` | Showcase-redesign ruling (see the SR table) | `docs/plans/showcase-redesign/README.md` |
| `V` | Visual-assets ruling (archived) | `docs/plans/archived-rulings.md` |

## Finding ids

| Prefix | Meaning | Home |
|---|---|---|
| `CV` | A coverage finding cited by a test header (`CV-F1`) | `test/INDEX.md` |
| `PS` | A public-surfaces first-use finding (`PS-F1`), a heading in the roadmap's card list | `docs/plans/product-roadmap/cards.md` |
