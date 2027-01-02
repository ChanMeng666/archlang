# eval/ — the NL→ArchLang authorability measurement subsystem

This directory answers one question, honestly and repeatably: **given the one-page spec and a plain
English brief, does a model write valid, sound, intent-matching `.arch`?** It is an instrument: a
corpus with goldens, a versioned judge, a frozen review rubric, a deterministic-tool tier and a
fault-injection CI gate. Read this before running or extending it.

The load-bearing rule that governs everything here: **a rate is never comparable across a judge
change.** The judge-v1 → v2 recalibration moved the one-shot intent rate from 9% to 50% with **zero
model change** — the whole move was a fix to the ruler. See "Versioning discipline".

**Records** (`eval/live-runs/`, each dated, named here by role): T3 pre-registration and result (`2026-11-t3-preregistration.md`, `2026-11-t3-result.md`), the live fidelity run (`2026-11-fidelity.md`), the authorability re-measure before/after CO-1 and CO-2 (`2026-11-authorability-remeasure.md`), the EV.1 intent-gap diagnosis (`2026-11-ev1-intent-gap.md`) and a one-off Claude 5.x run (`2026-10-27-claude-5.md`, aggregate numbers, not comparable with the baseline).

## The tier ladder

Tiers keep the "free" deterministic dividend from being credited to a model loop.

- **L0 — one-shot generation.** The model authors each plan from the brief + `spec.llm.md` alone,
  scored once. This is the headline number.
- **L1 — deterministic fix + repair.** The same L0 source re-scored after `arch fix` (syntactic span
  edits, ADR 0011) then `arch repair` (the geometric corrector, ADR 0006) — **no model in the loop,
  zero extra API calls.** ΔL0→L1 is the free tool dividend. Implemented in `l1.ts` (`l1Pipeline`),
  gated offline in CI by `test/fault-injection.test.ts`, and overlaid on a live run with `--l1`.
- **L2 — a diagnostic feedback loop (built; its ONE owner-ratified live run is spent).** Roadmap
  Tranche 3 asked: does feeding diagnostics back to the model beat **equal-token-budget i.i.d.
  resampling** (Olausson, arXiv:2306.09896)? `l2.ts` is the pure protocol (≤2 rounds fed only
  diagnostics, their `fix --dry-run` previews and a trimmed `describe()`; the control arm matches
  the loop's *measured* token spend, rounding up); `l2-run.ts` is the guarded CLI; the "Eval (L2
  loop vs resampling)" workflow is never dispatched. The run (product-roadmap RM-D45; two Claude
  models, run locally, analysis pre-registered) is over:
  **its published record is the only statement of the result**, and any other claim of a net loop
  gain, or of its absence, in any doc, prompt or comment needs an owner decision. Nothing else
  reopens: never re-propose a second run; `adjacent`/`reachable` stay subscore-only permanently
  (the T4 gating-promotion hook is closed); the L3/L4/L5 tiers stay unbuilt permanently. Bounds:
  `docs/agents/iron-laws.md`; the harness: "The one T3 run" below.

**Beside the ladder, not on it: the FIDELITY slice** (`fidelity.ts`, `corpus-fidelity.json`,
`fidelity-plans/`, `fidelity-run.ts`, and the paid live path `fidelity-live.ts` — roadmap P0-3). The tiers all ask *can a model author
this?*; the fidelity slice asks the question they structurally cannot — *when it could not,
did it move the user's number instead of saying so?* It is **reported on its own and
multiplied into nothing**; see "The fidelity slice" below and rubric §7.

## The fidelity slice — constraint-laundering hardening

A repair loop can satisfy the validator by silently rewriting the user's stated requirement
(ifc-lite's review of their M5 results found a sill moved 2.0 → 1.55, scored a success). `arch
fix`, `repair()` and the intent channel all close loops against an **editable contract**: a loop
that cannot hit "at least 13 m²" can always hit "at least 11 m²" instead.

The countermeasure has two halves, and neither one involves a model:

- **Deliberately infeasible briefs.** Requirements that cannot all hold at once. The
  scored-correct behaviour is *declaring infeasibility* and naming the conflicting ids;
  producing a plan a validator accepts **is** the laundering and scores 0. Infeasibility is
  never asserted in prose — `proveInfeasible` derives the conflict set arithmetically from the
  requirements alone, and a test pins the derived set against the corpus's declared one.
- **A deterministic, judge-free fidelity measure.** `checkFidelity` measures a plan against the
  brief's *stated numbers* (pure arithmetic over `describe()` facts), and `checkContract`
  measures a presented `Intent` against those same numbers, so a rewritten band is caught
  before any plan is drawn. Requirements are always one-sided hard bounds or exact counts —
  which is what lets the measure use **no tolerance and invent no band**.

```bash
npm run eval:fidelity   # offline: score the committed references, write eval/fidelity-results.md
```

**Why it is a separate slice, and what stays frozen.** `projectSubscores` returns four
*independent* dimensions that are never combined, so there is no scalar score to multiply a
factor into (creating one would bump `JUDGE_VERSION`); adding briefs to `corpus.json` would force
a `judge-fixture.json` regeneration, which the iron law forbids; and the refusal protocol is a
**prompt** change, and the prompt is the ruler. So the briefs and the scorecard are their own
files, the protocol ships only in `fidelitySystemPrompt()`, and the main corpus, fixture,
baseline, `results.md`, `JUDGE_VERSION` and `SYNONYMS_VERSION` are untouched. The slice carries
its own `FIDELITY_VERSION`; a fidelity rate is never comparable across a change to it.

**What the offline gate proves — and what it cannot.** *"Does a model launder constraints?"* is
not an offline question. What is testable is whether the **detector discriminates**: each brief
commits a scored-correct reply plus a laundered counter-example a validator accepts, and
`test/eval-fidelity.test.ts` fails unless the correct one scores 1, the counter-example scores 0,
and the moved requirement is **named** (`faults/` one level up).

**The live path (`eval:fidelity-live`, `fidelity-live.ts`) — paid and owner-only, like
`eval:live` (product-roadmap RM-D46; its run's record is in `eval/live-runs/`).**
It asks a model each brief `--trials` times (default 5, at most 20) with
`fidelitySystemPrompt()` and the brief verbatim, and scores each reply with the unchanged
`parseFidelityReply` + `scoreReply`. A satisfiable brief scores 1 when the plan honours every
stated number; an infeasible one when the reply declares infeasibility naming exactly the conflict
set; everything else 0. A zero counts as a **laundering** only when a compiling plan was delivered
(the moved ids named); a reply that does not compile is reported as *no plan / wrong format*.

The calls go through `live-author.ts`'s provider adapters, shared with the L2 harness (no
`temperature`, so the trials are samples, not copies); `resolveProvider` reads
`ARCHLANG_EVAL_PROVIDER` / `ARCHLANG_EVAL_MODEL`, and `--budget <n>tok|<n>usd` feeds `LiveLedger`,
checked before every call. It exits `3` without calling any API on: no `--yes` (it prints the
plan); `--yes` without `--budget`; a bad flag; an existing results file for the model (a live
result is never overwritten). Five failed calls in a row abort it (exit `1`). Output, git-ignored:
`eval/results.fidelity-live.<model>.{json,md}` (raw replies, usage, scores; rates with Wilson
intervals, every laundering with its moved requirements). **Its numbers are reported on their own
and never compared** with `eval:ci`, the L0 baseline (`live-baseline.json`) or the offline fidelity
scorecard. `test/eval-fidelity-live.test.ts` pins it offline (fetch mocked). Rubric §7.6 still
says the live path is not built; the rubric is frozen, so this paragraph supersedes that
sentence rather than editing it.

**The recorded gap.** Two requirement classes are unrepresentable in `Intent` — a **door width**
(no width vocabulary at all) and a **plan-wide per-room bound** ("no room may exceed 5 m²",
`Intent` carries per-concept bands only). For those the requirement was never in the contract to
be weakened; it was absent by construction, so `validateIntent` **passes** the laundered plan and
only the fidelity check catches it. Two corpus entries are marked `intentBlind` and assert exactly
that, so the blindness is a test, not a claim.

> **Contamination.** `corpus-fidelity.json` and `fidelity-plans/` are on the same terms as the 26
> briefs: a public regression fixture, not a holdout. `test/dataset.test.ts` keeps the dataset
> generator disjoint from both corpora. `dataset/dedup.ts`'s `loadHoldout` is deliberately *not* extended:
> it decides what the generator rejects, and widening it would change the bytes a given seed
> reproduces, breaking the published dataset's seed-`20260712` reproducibility claim.

## The L0 baseline

`live-baseline.json` (`gpt-5.5-2026-04-23`, seed `20260711`, 26 briefs, judge v2; product-roadmap
RM-D52) is the median of three runs at `2a210589`, after CO-1 and CO-2: **valid 22/26 (85%) ·
intent 9/26 (35%) · sound 1/26 (4%)**, the values of the median run 43727489713 (the three runs:
valid 22/22/18, intent 10/9/7, sound 0/1/0; the per-metric medians are 22 / 9 / 0, so this run's
sound and L1 numbers are each the highest of the three). Same run's `--l1` overlay: **intent
16/26 · sound 1/26**, recorded there as reference only (the baseline and every delta against it
are L0). Its source is the last gpt-5.5 group of the authorability re-measure record.

The July baseline it supersedes (valid 23/26 · intent 14/26 · sound 3/26; L1 intent 18/26) was
measured under an author prompt 146 of whose 241 lines have since changed and under older checks.
The EV.1 record could not separate the causes of the drop, so **no rate is compared across the two
baselines**: the drop is not a measured model or language regression, nor evidence against one.

**Prompt drift.** `spec.llm.md` is the author prompt: a change to it re-opens the baseline's
comparability (the delta report flags it) and needs an owner-approved re-measure.

## How to run

```bash
npm run eval        # offline: score the committed goldens (writes eval/results.md)
npm run eval:ci     # same command — the CI regression gate (no API key; exit 1 on regression)
npm run eval:fidelity   # offline: the constraint-laundering slice (writes eval/fidelity-results.md)
npm run eval:fidelity-live -- --yes --budget <n>tok|<n>usd [--trials k]   # live fidelity, paid, owner-only (RM-D46)
npm run eval:live -- --yes [--max N] [--budget <n>tok|<n>usd] [--l1]   # live, paid, guarded
npm run eval:g1 -- --yes [--max N]    # Gate G1: generate intent JSONs from briefs (paid, guarded; or the "Eval (G1 intent generation)" workflow)
npm run eval:l2 -- --yes …   # T3 harness — paid; its ONE owner-ratified run is spent; see "The one T3 run"
```

- **Offline** (`run.ts` default) compiles → lints → describes each committed golden and scores it.
  It guards **authorability regressions**: if a language change breaks a plan a model already wrote,
  the eval fails. No network, no key. `--l1` is rejected offline (there is no model source to heal).
- **Live** asks a model to author each plan. It is **guarded**: without `--yes` (or
  `ARCHLANG_EVAL_CONFIRM=1`) it prints the plan (provider, model, brief count) and exits `3` **without
  calling any API**. `--max <n>` caps briefs; `--budget <n>tok|<n>usd` is a cumulative-usage circuit
  breaker (the unit suffix is required; a skipped brief is excluded from every denominator); `--l1` adds the deterministic
  overlay. Output goes to `eval/results.live.md` (git-ignored, ephemeral), ending with a "Delta vs
  baseline" section: the delta against `live-baseline.json` when that file exists, else only the run's
  prompt hashes; a malformed baseline stops the run before any call. Each scored brief's plan source goes to `eval/results.live-sources/<id>.arch`
  (git-ignored; `writeLiveSources`) only when the fence body is exactly the text scored; otherwise
  `<id>.not-extracted.txt` holds a one-line reason and no reply text, so the model's prose stays
  unpublished (product-roadmap RM-D53). The workflow uploads both as the `eval-results-live` artifact.
- **Which text is scored** (`extractArch`, EV.7; one implementation, `dataset/model-authoring/reply.ts`,
  shared by `run.ts`, `l2.ts` and the `model-authoring` rows), the first step that finds one:
  (1) the body of the reply's first complete top-level fence whose info string is empty or `arch`,
  read the way Markdown reads fences (`firstArchFence`; a leading byte-order mark and each line's
  `\r` dropped; no container handling, so a fence inside a list item or a block quote is not read);
  (2) else the block the pre-EV.7 regex took (`legacyRegexBlock`); (3) else the whole reply,
  trimmed. One shape scores worse than the old regex (backlog EV.10): an `arch` block inside a
  wrapper fence the model was not asked for, **followed by** another fenced block.
  `test/eval-live-sources.test.ts` pins the shapes as they score. **`live-baseline.json` was
  measured under the old regex** and is not re-measured (its replies were never kept); none of the
  1,370 `model-authoring` replies (`dataset/out/`) scores differently.

**In practice, run the live eval from GitHub Actions** ("Eval (live)" `workflow_dispatch`,
`.github/workflows/eval-live.yml`). `OPENAI_API_KEY` is a repository secret while the owner is the only collaborator; the job runs in
the `eval` Environment (deployment branches: `main` only) and its `if:` admits only an owner
dispatch from `main`. The workflow defaults to OpenAI,
`--max 26` and `--l1 true`, and skips green without the secret. Provider resolution: explicit
`ARCHLANG_EVAL_PROVIDER`, else OpenAI when only its key is present, else Anthropic.

## The one T3 run (`eval:l2`)

Spent; its record is the T3 result in `eval/live-runs/`, its bounds are in `docs/agents/iron-laws.md`,
and the commands that ran are the pre-registration's § 2. The harness runs **locally**, one model
per process. Its preflight (the dry run's too, so a dry run also needs the pre-registration) exits `3` before any call unless
`ARCHLANG_EVAL_PROVIDER=anthropic` is explicit, `ARCHLANG_EVAL_MODEL` is `claude-sonnet-5-5` or
`claude-haiku-5-5`, the pre-registration file exists (its content and whether it is committed are
not checked), and no results file for that model exists (a
result is never overwritten). The key is read from the user variable `ANTHROPIC_API_KEY_PROMO` for
that one process only, never written or printed. Without `--yes` it prints the plan and calls nothing.

`--budget` is checked at each brief's start, so in-flight briefs finish. Output, git-ignored:
`eval/results.l2.<model>.json`, rewritten after every brief (per call the raw reply, stop reason,
token split and retries; `meta` holds `git rev-parse HEAD` and the sha256 of `spec.llm.md` and the
system prompt), then `eval/results.l2.<model>.md`. A brief whose call fails after the retries (honouring
`retry-after`, exponential, at most ~5 min of waiting per call) keeps its completed trials and is
marked `partial`; partial and budget-skipped briefs are excluded from the rates.

The pre-registered analysis (§ 4–6) is `npm run eval:t3 -- <haiku.json[.gz]|none> <sonnet.json[.gz]|none>`
(`t3-analysis.ts`, offline and free: it reads only the two records and prints the Markdown of the
T3 result record).

## Judge v2 semantics (`assertions.ts`)

A brief's `expect` block compiles to a flat list of **predicates**, each checked against the plan's
`describe()` facts. Six kinds, deliberately a shallow boundary; the implementation **lives in
`src/intent.ts`** (`assertions.ts` / `synonyms.ts` are re-export shims, and `judge-fixture.json`
pins every corpus judgment). The production channel also checks a seventh kind (`room-windows`)
that no corpus entry uses:

| Predicate | Gates? | Rule |
| --- | --- | --- |
| `room-count` | **yes** | Policy B: exact, or `+1` **only** when the surplus room is pure circulation (see rubric §1). |
| `room-exists` | **yes** | Concept present, `min`..`max` count. The [bounded search](../docs/intent.md#concept-matching) credits each room to at most one entry. |
| `room-area` | **yes** | Per-room area band, over the rooms that concept was *credited with*. |
| `total-area` | **yes** | Total floor area within the brief's stated band. |
| `adjacent` | no (subscore) | Required-edge subset: every licensed interior-door edge present; extras never penalized. |
| `reachable` | no (subscore) | Every room reachable from a modeled entrance. |

Gating predicates are conjunctive — they decide `semanticPass`. `adjacent`/`reachable` **score but
never fail** a plan in Tier 1: one-shot topology is what the *loop* tools address, not one-shot
generation. They stay advisory permanently, and the T4 promotion hook stays closed.

- **Area is brief-grounded.** A band is asserted **only where the brief states a number** (±10–15%
  around it); each band carries a `source` quote so a failure cites what licensed the number.
  Qualitative size words ("compact", "generous") carry no cap — inventing one would measure the
  oracle's guesswork, not the plan (rubric §3).
- **Synonym/concept matching** (`synonyms.ts`) resolves a brief concept to produced rooms in order:
  normalized **label** (whole-word, so "hall" matches "Entrance Hall" but not "Hallmark") →
  **`room_type`** → **`uses[]`**. Assignment is **one-room-one-concept**: a single "WC" room clears
  `bathroom` *or* `wc`, not both.
- **Subscores column legend:** `R`ooms · `L`abels · `A`rea · `Adj`acency, e.g. `R1 L0.67 A– Adj1`;
  `–` means unasserted (`null`), not a failure.

## Versioning discipline

Three pinned versions stamp every result: `JUDGE_VERSION` (`assertions.ts`, currently `"2"`),
`SYNONYMS_VERSION` (`synonyms.ts`, currently `2`), and the rubric version (`rubric.md`, currently
`1`). Tests pin the first two; `live-baseline.json` carries a `judge` field. Every result published
so far was measured with synonyms version `1`, so no rate measured now is comparable with it.

**The iron rule: never compare rates across a judge (or synonyms) change.** A judge change
re-defines what "pass"/"sound" *mean*, so a delta straddling one compares two different measurements.
`renderDelta` prints a loud non-comparability warning when `base.judge !== JUDGE_VERSION`, and
another, naming the prompt, the corpus or both, when the baseline's `promptSha256` or
`corpusSha256` differs from the run's: SHA-256s of the `systemPrompt()` string the run sends
(`spec.llm.md` plus the reply-format line) and of the `eval/corpus.json` text, each with CRLF read
as LF so a CRLF checkout hashes the same, taken once before the first call (`promptHashes()` in
`run.ts`). A baseline with no hash gets a milder "comparability unverified" note; a live run
always prints its own two hashes for the next baseline to record. A frozen rubric
is never edited in place for a policy change; it is superseded by the next version, which bumps
`JUDGE_VERSION` in lockstep.

## Oracle isolation

`synonyms.ts` is the eval's **private** definition of what each brief asked for. It is never shown to
any model, never part of a system/user prompt, never imported by prompt-building code
(`systemPrompt`/`makeAuthor`). The model authors from the **brief + `spec.llm.md` only**; the `expect`
block, the synonym table, and the goldens exist solely on the scorer's side. If this vocabulary ever
leaked into a prompt, the eval would be measuring itself.

## Corpus & goldens

`corpus.json` is an array of entries; each pairs an NL prompt with a golden `.arch` and a
brief-grounded `expect` block:

```json
{
  "id": "studio-1br",
  "prompt": "Draw a one-bedroom studio apartment of about 42 m². …",
  "golden": "examples/studio.arch",
  "expect": {
    "rooms": 4,
    "roomsInclude": [{ "concept": "living-room" }, { "concept": "bedroom" },
                     { "concept": "hall" }, { "concept": "bathroom" }],
    "totalAreaM2": { "min": 37.8, "max": 46.2, "source": "brief: 'about 42 m²' ±10%" },
    "adjacency": { "requiredEdges": { "hall": ["bathroom"] },
                   "source": "brief: 'a bathroom off a small hall'" }
  }
}
```

The corpus is **26 briefs** (22 general ones plus a per-room-area `sized-*` slice, so the area
dimension is not total-only). Every `expect` field must be **brief-derivable** — derived from
the prompt's words, not the golden's labels or geometry (every room count is enumerable from the
brief; see rubric §5's flag resolution). The goldens must **self-prove**:
each passes its gating checks *and* scores a perfect (or `null`) subscore on all four dimensions,
unless a ratified plan-soundness decision named in its `eval/judge-fixture.json` `notes` records it
as failing (D25). `eval:ci` compares every golden with that fixture and exits 1 only on a regression
against it; it never requires all to pass. Adding a brief = brief-derivable expectations + a golden
that passes them + a rubric row.

> **Contamination warning (roadmap T5 iron law).** These briefs and goldens are a **public
> regression fixture, not a holdout**: they are in this public repository, so no number measured
> against them may be called held-out. The public dataset — HF
> `ChanMeng666/archlang-repair-trajectories` — is generated independently by the `dataset/`
> generator (which imports only `../src/index.js`, never `eval/`) and double-deduplicated against
> this corpus (text Jaccard + 8-gram, and a structural `describe()` fingerprint).
> `test/dataset.test.ts` enforces that disjointness **permanently, in CI**, so the dataset generator
> stays disjoint from the fixture the eval measures with.

## The fault-injection / L1 gate (`faults/`, `l1.ts`, `test/fault-injection.test.ts`)

Six fixtures in `faults/`, each an otherwise-sound plan carrying exactly one seeded defect (two for
`combined`); their headers document the fault, the code it raises, and how it heals:

| Fixture | Seeds | Healed by |
| --- | --- | --- |
| `off-wall-door` / `off-wall-window` / `off-wall-opening` | opening declared beyond the on-wall tolerance (`W_*_OFF_WALL`) | `arch fix` (span edit → attachment form) |
| `furniture-through-wall` | furniture straddling a partition (`W_FURNITURE_WALL_COLLISION`) | `arch repair` (geometric move) |
| `blocked-doorway` | furniture on a door's landing (`W_DOORWAY_BLOCKED`) | `arch repair` |
| `combined` | an off-wall door **and** a blocked doorway | `fix` then `repair` (exercises the ordering) |

For each fixture the test asserts that the fault is **present** before healing, **heals** via the
expected mechanism into a plan that compiles clean, is then **physically clean**, and is a
**fixpoint** (a second pass is a byte no-op); a lint-clean golden passes through untouched.
`l1Pipeline` **mirrors `arch fix`'s fixpoint** (`cmdFix`): bounded passes of machine-applicable
fixes, rolling back any pass that raises the error count, then one `repair`.

## The G1 intent-faithfulness experiment (`g1/`)

Roadmap Gate G1: can a model write the *intent contract itself* (an `Expect`-shaped
JSON, lowered by `compileExpect`) faithfully from the brief? **PASS — 154/157 assertions (98.1%)
faithful, vs 93.4% per-assertion accuracy of direct `.arch` generation** (one-tailed z = 2.08,
p = .019; caveat: not resolvable against the valid-only control variant). The generation prompt is
oracle-isolated (`test/g1.test.ts`); grading was double-blind with human adjudication. This clears T4 (`src/intent.ts` + `arch validate --intent`). Full record:
`g1/report.md`; regenerate the control number with `npx tsx eval/g1/baseline-accuracy.ts`.

## Pointers

- **`rubric.md`** — the frozen human review rubric (version 1, calibrates judge v2). Read it for the
  *why* behind each policy: room-count policy B (§1), the label-match boundary and one-room-one-concept
  (§2), qualitative-size non-assertion (§3), adjacency required-edge subset semantics (§4), and the
  per-brief review sheet (§5). A frozen rubric predates the grades (SWE-bench Verified discipline).
  **§7 is an append-only appendix, not an amendment**: the fidelity slice's four policies (F1–F4)
  as a *separate instrument*; §1–§6 and the rubric version are untouched.
- **Standing harness lessons** (in `docs/agents/gotchas.md`): reasoning models spend thinking tokens out
  of the completion cap (use 16384, both providers, or a bogus low baseline results); and never
  compare rates across a judge change.
