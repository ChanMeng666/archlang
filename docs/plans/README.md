# Programmes

Multi-session plans. Each folder holds a `README.md` (decisions, order of work), evidence, and where it is running a `handoff.md`
(the resume point). A plan small enough for one page is a single file here.

**One queue (RM-D15):** scheduling and the resume point for all development are only in `product-roadmap/` (`v3.md` § 3, `handoff.md`). Other plans keep decisions, evidence and cards. Closed programme research lives in the private sibling repository `archlang-lab`.

| Entry | What | Status |
|---|---|---|
| `product-roadmap/` | The roadmap, its cards, rulings and the one queue | open: resume at `handoff.md` |
| `plan-soundness/` | Professional rules and taste for AI-written plans | shelved: a card pool taken by first-contact evidence |
| `checker-reach/` | Check plans from any tool: import, revision guard, public check suite, share links | open: cards taken in the `product-roadmap/` stages |
| `preview-and-remodel/` | The 3D preview, the G cards, the remodel waves | shelved: waves 4 and 6 wait for the N10 read |
| `drawing-set/` | The scheme-stage drawing set: sections, elevations, analysis diagrams, a sheet pack | shelved: behind gate D3 |
| `math-foundations/` | Clear width, height intervals, section groundwork | open: not started, cards taken in the `product-roadmap/` stages |
| `label-crowding/` | Dense sheets that stay legible | open: cards taken in the `product-roadmap/` stages |
| `ai-first-language/` | What ArchLang can borrow from other languages and the LLM-codegen literature | open as a research record: cards are `product-roadmap/` track 10 |
| `borrow-archify-section/` | What to learn from archify and archlang-section (BW cards) | open: BW21 remains, scheduled in `product-roadmap/` |
| `modularity-and-flywheel.md` | Package splits, arc-wall defects, jurisdiction data, a content-free diagnostics flywheel | open: MX1, MX2 not started, MX3 waits on its condition |
| `hosted-export.md` | A hosted DXF download URL, wording of public tool descriptions, a time-boxed PDF test | open: not started, cards RM9.38 to RM9.40 |
| `public-surfaces/` | Playground, docs home and README rework | closed: `3d.md` is still read by a test |
| `archlang-3d/` | A pointer to the archived 3D programme | archived: plan and ADR drafts are in the lab |
| `showcase-redesign/` | Redraw every public example and 3D preview from one showcase set (`examples/showcase/`); product problems found while drawing it (cards SR7.x) | open: SR4, SR5 and SR6 are done; residue cards in § 4a, order in § 4b, resume at `handoff.md` |

The backlog (`docs/backlog.md`) points here for programme work; `docs/adr/` holds the decisions that outlive a programme.

## Archived

Moved verbatim to the private sibling repository `archlang-lab` (clone it next to this one); nothing here reads them. Rulings and card ids of programmes that moved whole are in [`archived-rulings.md`](archived-rulings.md).

| What | Now at | Why it left |
|---|---|---|
| Closed backlog entries | `archlang-lab/backlog-archive.md` | `docs/backlog.md` keeps open work only; `scripts/backlog-archive.mjs` moves them; a cited id keeps a one-line tombstone |
| 3D programme plan and ADR 0030/0031 drafts | `archlang-lab/plans/archlang-3d/` | superseded by the delivered package, `preview-and-remodel/` and the accepted ADRs |
| `visual-assets/`, `playground-minimal/`, `playground-mobile-perf/` | `archlang-lab/plans/` (same names) | closed |
| `engineering-health/cards.md`, `public-surfaces/{cards,handoff}.md`, `archlang-3d/amendment-v0.7.md` | the same names under `archlang-lab/plans/` | cards and resume points of closed programmes |
| `engineering-health/{README,closing-audit,handoff}.md`, `arc2-room-arcs.md`, `ci-throughput-research.md` | the same names under `archlang-lab/plans/` (`arc2-room-arcs.md` and `ci-throughput-research.md` directly under `plans/`) | closed or decided programmes; the EH-D rulings cited from code are in `archived-rulings.md` |
| `product-roadmap/habs-benchmark/` | `archlang-lab/plans/product-roadmap/habs-benchmark/` (the h15 plan is now `test/title-block/h15-215-west-gwinnett.arch`) | benchmark record, moved verbatim |
| `product-roadmap/`: `evidence.md`, handoff history, `done` cards, schedule v2, README §0–§1, six dated findings docs | `archlang-lab/plans/product-roadmap/` (`evidence/` holds the findings) | history; a card a tracked file cites keeps a one-line tombstone in `cards.md` |
| `showcase-redesign/`: README §5, done § 4a rows, handoff history | `archlang-lab/plans/showcase-redesign/` | dated logs; code-cited ids keep a line in the README |
| `drawing-set/research/` (five dated reports) | `archlang-lab/plans/drawing-set/research/` | research record of the shelved programme; the plan, cards and handoff stay here |
| `label-crowding/handoff.md` | `archlang-lab/plans/label-crowding/handoff.md` | a dated log of done cards |
| `ci-throughput.md` | `archlang-lab/plans/ci-throughput.md` | closed (A–D and G live, E and F declined); its three laws are in `docs/agents/commands.md` § Merging a PR |

The GEO/SEO wave 3 cadence (`geo-seo/`) moved to the private archcanvas-growth repository, `marketing/geo-seo/`; it is a marketing cadence, not a development queue.
