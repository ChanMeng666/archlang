# Value first: say who it is for and what it does for them

Status: accepted by the owner on 2026-12-31 ([RM-D477](../product-roadmap/rulings.md#rm-d477)). Audience: a cold
session that carries out one of its cards. It extends [README.md](README.md) (the PS-D rulings) and changes
the earlier decisions listed in § 3. Everything else there stands.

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

Four questions, in this order, on the home page and in the README; other surfaces take the parts they have room for. A visitor who reads the first screen can answer all four.

| Question | Copy |
|---|---|
| What is it? | **Floor plans your AI can write, and you can check.** ArchLang turns a short text file into a floor plan with exact sizes, and points out problems such as a room with no way in. Change one number and it redraws. |
| Why does it exist? | A floor plan makes promises: these walls meet, every room has a way in, the areas are what the drawing says. ArchLang was written so a computer can check them. |
| What is it for me? | The five jobs below. |
| How do I start? | See it move (playground) · Ask your AI for one (ChatGPT, or the agent prompt) · Put it in your product (library, MCP). |

In `doors.json` the bold sentence is a new field, `headline` (the h1). The three sentences after it are
`canonicalLine`. No surface prints the headline twice. "A declarative language for floor plans." stays on the home
page as a small line that names the category for crawlers (`docs/seo.md`), no longer inside the h1.

"Floor plans as code" stays the category label, in `<title>`, metadata and the README heading.
"Designs that compile." stays the brand line. RM9.872 adds it to the home page footer, which does not carry it today.
The social image keeps its own tagline.

### The five jobs

One picture, one sentence, one place to start and one limit each. A job is shown only if a real example exists.
Since RM9.880 the home page shows a job's title, picture and sentence with one link; its examples, where to
start and its limit are on `/use-cases`. The first and the website job keep their limit, in few words, in the
home page's sentence.

| Job | What they get | Evidence to show | Start here | Limit |
|---|---|---|---|---|
| Your app or AI agent needs floor plans | Drawings, and each room's area and connections as data. Mistakes come back as messages your code or an AI agent (an AI that runs tools on its own) can act on. No drawing engine to write. | agent gallery with its briefs; `describe --json` | `/agents`, `/javascript` | your product decides the rooms and where they go; ArchLang draws and checks them |
| Your business works with measured buildings | One text file per property that exports to PDF, SVG, PNG and DXF (for CAD programs) | `hausverwaltung` (attaches a flat's exported files; say that its picture uses made-up data) | `/javascript`, `/text-to-dxf-floor-plan` | not permit drawings, and no BIM or IFC (the building models architects exchange) |
| You are measuring or renovating a real house | Walls from tape measurements; existing, demolished and new work on one plan | `renovation.arch`; a link to gerontec's two houses, no copied picture until the author agrees | `/from-an-image`, `/reference#wall` | check against the building; clearances are advisory |
| Your website, docs or repository shows plans | The drawing is rebuilt from the text, so the two agree | `archlang-markdown`, `actions/compile`, `<arch-plan>` | `/embed` | on a built site, the drawing changes at the next build |
| You want to add something it lacks | Your own element or drawing sheet, without a fork (your own copy of ArchLang to maintain) | archlang-mep, archlang-roof, archlang-section, tree-sitter grammar | `/extend` | independent packages, not reviewed |

Say when not to use it, in one line under the jobs: a one-off sketch is quicker by hand; for permit
drawings, BIM or photographs of a finished room use another tool.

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
| PS-D7: README order and opening sentence | the order in RM9.873; it opens with the headline and the canonical line. "Reaches Try it within one screen" (README.md § 7) becomes "reaches a link to the playground". |
| PS-D2: ChatGPT and the agent prompt side by side in the home hero | "See it move" is the main button in the hero. ChatGPT and the agent prompt keep equal weight just below it. Door order on every other surface stands. |
| PS-D6: five nav slots | six, with "What it's for" before Gallery. The row shows from 1152 px, where it fits on one line; below that the menu button holds all six. |
| ADR 0010 § 5: the hero types source into a live compile | the hero still runs the real `compile()` on a visible source; the visitor changes it with controls instead of watching it typed. SSR, layout-shift and reduced-motion rules stand. |
| RM-D306 and PS-F2: pages change only for blockages PS-F1 found | exempt for this round, as RM-D312 did for the last one; PS-F1 stays parked |
| RM-D315: only `community.json` projects are named | also authors of merged pull requests, by GitHub handle, linked to the pull request |

In the proposal the owner accepted: the h1, RM-D313, the README order, the nav slot and naming pull-request
authors. The new hero was its mock-up. The canonical line, the README's opening sentence and the PS-F2 exemption
follow from them and are the coordinator's reading.

RM-D317 stands: each community picture keeps its short caption (author, licence, independent, not reviewed).

RM-D314 stands: the audience is still people who build things. Founders are in it as adopters.

## 4. Cards

Each is one pull request; neighbours may share one.

| Card | Work | Done when |
|---|---|---|
| [RM9.870](../product-roadmap/cards.md#rm9-870) Message | `site-shared/doors.json`: headline, canonical line, why line. New `site-shared/jobs.json`: the five jobs. The h1 text in `CompileSeam.vue`, the README's opening sentence, and the package descriptions that a test ties to the canonical line (they reach npm with the next version). Amend ADR 0010, re-pin the tests. Generators read both files. | no surface retypes the copy; `test/site-doors.test.ts` covers it |
| [RM9.871](../product-roadmap/cards.md#rm9-871) Job pictures | One before → after picture per job from the real compiler, in `docs-site/page-pictures.mjs`; community pictures come from `community.json` | each is understood with its caption hidden, at 390 px too |
| [RM9.872](../product-roadmap/cards.md#rm9-872) Home page | Hero: new copy, one plan with a size control and a remove-the-door control. Add the brand line to the footer. Then jobs, how it works, the three proofs, 3D, community, gallery, limits, start. Drop the "Reads its own plans" and "Built for agents" bands; their content moves into job 1. | hero is static and correct without JS; `/javascript` and home paint budgets hold |
| [RM9.873](../product-roadmap/cards.md#rm9-873) README | One sentence → card → five jobs → what you get → try it → why (three lines) → built by others → limits → for your agent. Reference bullets move to `/features` and `/reference`. The offline extension blocks move to a file under `examples/`, which npm ships; the core README and the `archlang-3d` and `web-component` READMEs link to it. | the README's visible text is at most half of today's; `package-first-check` and `tools-extend-without-fork` tests run the moved blocks |
| [RM9.874](../product-roadmap/cards.md#rm9-874) `/use-cases` | One section per job: picture, what you get, a real example, where to start, limit. In the nav as "What it's for", before Gallery. | in the sitemap, `PAGE_META` and `llms.txt` |
| [RM9.875](../product-roadmap/cards.md#rm9-875) Playground | The product line moves next to the plan's name. The playground opens on `knob-flat.arch`, which already has knobs, in place of `laneway-house` (no example is edited: PS-D10). `playground-examples-rows.test.ts` pins three rooms for the opening plan; this one has four, so that pin moves. The first tip then names one action on the plan being shown. No new code in the startup chunk. | a first visitor can change the shown plan without opening Source; `startup-chunks.baseline.json` holds |
| [RM9.876](../product-roadmap/cards.md#rm9-876) Community | Group projects by job, each led by what it produces. The caption under each picture stays (RM-D317); the note on every card is said once per group. Real houses get their own picture, with the author's yes. A generated list of merged outside pull requests: who, what it lets you do, link. | the independence and not-a-compliance-check wording (RM-D288) is still visible beside every group |
| [RM9.877](../product-roadmap/cards.md#rm9-877) Listings | GitHub description, npm package descriptions, VS Code, ChatGPT and Claude directory texts, YouTube descriptions: all from RM9.870. The npm texts that a test pins are already done there. | the listings record in growth is updated; nothing that feeds `plugins/archlang/` changes while CASE-341598A0 is open |
| [RM9.878](../product-roadmap/cards.md#rm9-878) Card animation | `.github/readme/card.svg`: the first five seconds carry one story, text → drawing → change a number → problem found. Shorter loop. It stays byte-identical to the profile card (RM-D187), so the profile repo changes in the same step. The last frame keeps its tagline and licence (RM-D319). | the still first frame alone says what the product is |

**Order.** RM9.870, then RM9.871. Then RM9.872 and RM9.873 side by side, then RM9.874 to RM9.876, then RM9.877 and RM9.878. RM9.870 to RM9.873 carry most of the
value and should be live before any promotion in January.

## 5. How to tell whether it worked

- **Cold read, per surface.** A fresh-context reader sees only the first screen for ten seconds and answers: what
  is it, who is it for, what would you use it for, what do you do next. Run on today's page first, so there is a
  baseline. This finds bad copy. It does not prove that people understand ([first-use.md](first-use.md)).
- **Counters (RM9.223).** First full UTC week after a batch goes live against the week before: the two
  counters of RM9.223 (the L4 load ratio and the L5 share-edit proxy). A batch that makes both worse is reverted (RM-D312's rule).
- **What people write.** Issues and discussions that begin with their own use. That is the real signal.

## 6. Not in this plan

Translated sites (each doubles the upkeep of every page), testimonials (none exist), a pricing or company page,
new language features, and any new claim about models, cost or professional acceptance.
