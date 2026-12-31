# Value first: say who it is for and what it does for them

Status: accepted by the owner on 2026-12-31 ([RM-D477](../product-roadmap/rulings.md#rm-d477)). Audience: a cold
session that carries out one of its cards. It extends [README.md](README.md) (the PS-D rulings) and changes
five earlier decisions, listed in § 3. Everything else there stands.

## 1. The problem

The rounds of 2026-11-06 and 2026-12-18 made the pages easier to read. They did not make them relevant.
Every section still answers "what can ArchLang do". None answers "what is it for me".

Read on 2026-12-31 (rendered text at 1280 px, and `gh pr list` for the merged pull requests):

| Finding | Evidence |
|---|---|
| No page says who it is for | A search of the visible text of the home page, README, `/features`, `/start` and the playground for founder, startup, "your app / product / business", "use case", "who it is for" and "good for" finds nothing. ("built for agents" on the home page is the nearest line.) |
| No page says why it was made | Same five pages, the guide and `docs/overview.md`. The reason exists only in the owner's posts. |
| The first screen needs a compiler background | h1 "Designs that compile.", sub-line "A declarative language for floor plans."; the README's first sentence has DSL, linting, geometric validation, diffable and reproducible. |
| The README asks before it shows | Try it (an agent prompt) comes before What you get. Why text has grown back to reference detail (`face left`, `expect W_…`). About 15 KB of its 64 KB is packages and offline extension code. |
| Community work is a list of packages | On the home page "not reviewed by ArchLang's maintainers" appears six times. Two real houses in Bavaria drawn with ArchLang appear only on `/extend`. 32 merged pull requests by 8 outside authors are shown nowhere. |
| The playground does not say what to try | The one line that explains the product is small grey text at the bottom right. The tip offers knobs that belong to another plan. |

Usage counters are kept in private records. They cannot be joined into a funnel, so no claim here rests on them.

## 2. The message

Four questions, in this order, on every surface. A visitor who reads the first screen can answer all four.

| Question | Copy |
|---|---|
| What is it? | **Floor plans your AI can write, and you can check.** ArchLang turns a short text file into a floor plan with exact sizes, and points out problems such as a room with no way in. Change one number and it redraws. |
| Why does it exist? | A floor plan makes promises: these walls meet, every room has a way in, the areas add up. ArchLang was written so a computer can check them. |
| What is it for me? | The five jobs below. |
| How do I start? | See it move (playground) · Ask your AI for one (ChatGPT, or the agent prompt) · Put it in your product (library, MCP). |

"Floor plans as code" stays the category label, in `<title>`, metadata and the README heading.
"Designs that compile." stays the brand line, in the footer and on the social image.

### The five jobs

One picture, one sentence, one first step and one limit each. A job is shown only if a real example exists.

| Job | What they get | Evidence to show | First step | Limit |
|---|---|---|---|---|
| Your app or AI agent needs floor plans | Drawings, room areas and connections as data, and error messages an agent can act on. No drawing engine to write. | agent gallery with its briefs; `describe --json` | `/agents`, `/javascript` | your product still owns the design choices |
| Your business works with measured buildings | One text file per property that exports to PDF, DXF, SVG and PNG | `hausverwaltung` (attaches the exports), `@webwriter/floor-plan` (an editor) | `/javascript`, `/text-to-dxf-floor-plan` | not permit drawings, no BIM or IFC |
| You are measuring or renovating a real house | Walls from tape measurements; existing, demolished and new work on one plan | gerontec's two houses; `renovation.arch` | `/from-an-image`, `/reference#wall` | check against the building; clearances are advisory |
| Your website, docs or repository shows plans | The drawing is rebuilt from the text, so the two agree | `archlang-markdown`, `actions/compile`, `<arch-plan>` | `/embed` | |
| You want to add something it lacks | Your own element or drawing sheet, without a fork | archlang-mep, archlang-roof, archlang-section, tree-sitter grammar | `/extend` | independent packages, not reviewed |

Say when not to use it, in one line under the jobs: a one-off sketch is quicker by hand; for permit
drawings, BIM or photo-real images use another tool.

### Copy guardrails

- Every Part B rule in growth `strategy/positioning.md` and the `KILLED` list hold: no "first" or "only",
  no saved-time or saved-cost figure, no comparison with image generators, no "blocks" or "before you see it".
- Never "designs", "arranges" or "lays out" for ArchLang. Do not echo ArchCanvas's "Describe your home".
- No star, fork or download count as proof. They show interest, not use.
- Name a business user only when its own project is in `community.json`.

## 3. Rulings this changes

| Now | Becomes |
|---|---|
| ADR 0010 and `docs-home-copy.test.ts`: h1 "Designs that compile." | h1 from § 2. Amend the ADR and re-pin the test to the new text. `<title>` does not move. |
| PS-D1 and `doors.json` `canonicalLine` | the "What is it?" copy, one source, read by every surface |
| RM-D313: no second plain-language line | withdrawn: the plain line becomes the main one |
| PS-D7: README order | the order in RM9.873 |
| RM-D315: only `community.json` projects are named | also authors of merged pull requests, by GitHub handle, linked to the pull request |

RM-D314 stands: the audience is still people who build things. Founders are in it as adopters.

## 4. Cards

Each is one pull request; neighbours may share one.

| Card | Work | Done when |
|---|---|---|
| [RM9.870](../product-roadmap/cards.md#rm9-870) Message | `site-shared/doors.json`: canonical line, why line. New `site-shared/jobs.json`: the five jobs. Amend ADR 0010, record the rulings, re-pin the tests. Generators read both files. | no surface retypes the copy; `test/site-doors.test.ts` covers it |
| [RM9.871](../product-roadmap/cards.md#rm9-871) Job pictures | One before → after picture per job from the real compiler, in `docs-site/page-pictures.mjs`; community pictures come from `community.json` | each is understood with its caption hidden, at 390 px too |
| [RM9.872](../product-roadmap/cards.md#rm9-872) Home page | Hero: new copy, one plan with a size control and a remove-the-door control. Then jobs, how it works, the three proofs, 3D, community, gallery, limits, start. Drop the "Reads its own plans" and "Built for agents" bands; their content moves into job 1. | hero is static and correct without JS; `/javascript` and home paint budgets hold |
| [RM9.873](../product-roadmap/cards.md#rm9-873) README | One sentence → card → five jobs → what you get → try it → why (three lines) → built by others → limits → for your agent. Reference bullets move to `/features` and `/reference`. The offline extension blocks move to a file under `examples/`, which npm ships, and the README links to it. | the README's visible text is at most half of today's; `package-first-check` and `tools-extend-without-fork` tests run the moved blocks |
| [RM9.874](../product-roadmap/cards.md#rm9-874) `/use-cases` | One section per job: picture, what you get, a real example, first step, limit. In the nav as "What it's for", before Gallery. | in the sitemap, `PAGE_META` and `llms.txt` |
| [RM9.875](../product-roadmap/cards.md#rm9-875) Playground | The product line moves next to the plan's name. The first tip names one action on the plan being shown. Nothing new in the startup chunk beyond text. | a first visitor can change the shown plan without opening Source; `startup-chunks.baseline.json` holds |
| [RM9.876](../product-roadmap/cards.md#rm9-876) Community | Group projects by job, each led by what it produces. One disclaimer per group in place of one per project plus a closing note. Real houses get their own picture, with the author's yes. A generated list of merged outside pull requests: who, what it lets you do, link. | the independence and not-a-compliance-check wording (RM-D288) is still visible beside every group |
| [RM9.877](../product-roadmap/cards.md#rm9-877) Listings | GitHub description, npm package descriptions, VS Code, ChatGPT and Claude directory texts, YouTube descriptions: all from RM9.870 | the listings record in growth is updated; nothing that feeds `plugins/archlang/` changes while CASE-341598A0 is open |
| [RM9.878](../product-roadmap/cards.md#rm9-878) Card animation | `.github/readme/card.svg`: the first five seconds carry one story, text → drawing → change a number → problem found. Shorter loop. It stays byte-identical to the profile card (RM-D187). | the still first frame alone says what the product is |

**Order.** RM9.870, then RM9.871. Then RM9.872 and RM9.873 side by side, then RM9.874 to RM9.876, then RM9.877 and RM9.878. RM9.870 to RM9.873 carry most of the
value and should be live before any promotion in January.

## 5. How to tell whether it worked

- **Cold read, per surface.** A fresh-context reader sees only the first screen for ten seconds and answers: what
  is it, who is it for, what would you use it for, what do you do next. Run on today's page first, so there is a
  baseline. This finds bad copy. It does not prove that people understand ([first-use.md](first-use.md)).
- **Counters (RM9.223).** First full UTC week after each release against the week before: `edit_ok`, first edits,
  share creates, visits from docs to the playground. Under RM-D312's rule, a batch that makes both RM9.223 counters
  worse is reverted.
- **What people write.** Issues and discussions that begin with their own use. That is the real signal.

## 6. Not in this plan

Translated sites (each doubles the upkeep of every page), testimonials (none exist), a pricing or company page,
new language features, and any new claim about models, cost or professional acceptance.
