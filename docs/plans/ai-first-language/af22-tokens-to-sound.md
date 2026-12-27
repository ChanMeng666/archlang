# Tokens to a lint-clean plan per brief (AF22)

**No per-brief token count or variance could be recovered from either source.** The 26-brief
scorecards identify which answers passed lint, but the logs give only whole-run usage. The
model-authoring files have a field for usage per reply. This session could read the dataset
card only.

Checked 2026-12-27 using existing records only. No model calls, no data from the T3 experiment
and no comparison of feedback conditions. The two sets of briefs stay separate.

## What counts

Use one original reply (L0) per model, run and brief. A plan reaches the target when it compiles,
draws and has zero lint diagnostics. A mismatch with the brief's intent is a separate judgment.
Ignore deterministic edits. Each run starts afresh. Do not add repeats together as retries.

- **Reached, usage recorded.** Report the provider's input and output tokens for that request,
  counting cached input once, as in `LiveLedger.totalTokens()` in `eval/run.ts`.
- **Reached, usage missing.** The token count is unknown.
- **Did not reach.** The one attempt ended without a lint-clean plan. Its spend cannot tell us
  how many tokens success would take. Include the attempt in the brief count and leave the
  token count to success blank.

For each brief at a fixed model and revision, report the number of known token counts and their
sample variance in tokens² (sum of squared deviations divided by `n − 1`, undefined for fewer
than two). This measures variation among observed successes only.

## The 26 eval briefs

The [workflow history](https://github.com/ChanMeng666/archlang/actions/workflows/eval-live.yml)
listed 12 runs. Nine job logs and nine `eval-results-live` artifacts were still available,
all from 2026-11-15 (`gpt-5.5-2026-04-23`, seed `20260711`). Each log printed the same scorecard
the job uploaded. Each contained all 26 distinct IDs from its revision of `eval/corpus.json`.

Read `Valid = yes` **and** `Lint = 0`. The scorer also writes zero lint warnings when compilation
fails and it skips lint. Checking zero alone would count all 106 invalid replies as successes.
The valid and sound counts matched every row of the P2 table in
`eval/live-runs/2026-11-authorability-remeasure.md`.

| Revision | Actions run | Brief IDs reaching L0 sound | Tokens for those briefs | Log total for all 26 calls |
|---|---|---|---|---:|
| `3ca9556b` | [43690645744](https://github.com/ChanMeng666/archlang/actions/runs/43690645744) | None | — | 287,854 |
| `3ca9556b` | [43690648250](https://github.com/ChanMeng666/archlang/actions/runs/43690648250) | None | — | 289,119 |
| `3ca9556b` | [43690650571](https://github.com/ChanMeng666/archlang/actions/runs/43690650571) | None | — | 293,607 |
| `ca02caed` | [43709030127](https://github.com/ChanMeng666/archlang/actions/runs/43709030127) | None | — | 284,223 |
| `ca02caed` | [43709032281](https://github.com/ChanMeng666/archlang/actions/runs/43709032281) | `core-and-shell` | Unknown | 294,992 |
| `ca02caed` | [43709034599](https://github.com/ChanMeng666/archlang/actions/runs/43709034599) | `scripting-units`, `strip-corridor` | Unknown for each | 292,575 |
| `2a210589` | [43727485853](https://github.com/ChanMeng666/archlang/actions/runs/43727485853) | None | — | 291,207 |
| `2a210589` | [43727489713](https://github.com/ChanMeng666/archlang/actions/runs/43727489713) | `strip-corridor` | Unknown | 290,805 |
| `2a210589` | [43727493307](https://github.com/ChanMeng666/archlang/actions/runs/43727493307) | None | — | 298,891 |

**Per brief.** Four of 234 replies reached the target. All four lack per-call usage. The other 230 ended
without reaching it. No brief has a measured token count or an estimable variance.
Even the two successes for `strip-corridor` belong to different revisions.

**What the totals measure.** Each `budget:` line covers all 26 calls, including failures.
The sample variances of those *whole-run totals* across the three repeats at each commit,
rounded to the nearest token², are 9,139,896 (`3ca9556b`), 31,928,192 (`ca02caed`) and
20,764,809 (`2a210589`). They describe total usage only. Moving tokens from one call to
another leaves a run's total unchanged. Even with just one success, its usage is unknown.

**Where the detail was lost.** At all three commits, `LiveLedger.record()` added each request's
usage to running totals. [The writer at `2a210589`](https://github.com/ChanMeng666/archlang/blob/2a210589/eval/run.ts#L925-L937)
printed the scorecard and a single budget line separately.
[The upload step](https://github.com/ChanMeng666/archlang/blob/2a210589/.github/workflows/eval-live.yml)
kept only `eval/results.live.md`. A record of provider usage keyed by run and brief would be
needed to recover the counts. Re-tokenizing a plan would miss parts of the request and response.

**Older and local records.** Jobs for 29150982395, 29190226656 and 29190294073 (July) returned
HTTP 410 for logs and listed no remaining artifacts. `eval/g1/baseline-run-29150982395.md`
preserves four L0 successes (`core-and-shell`, `bungalow`, `sized-wet-room`, `sized-office-mix`)
without usage. The **`note`** in `eval/live-baseline.json` cites the superseded 2026-07-12
run 29190294073 (23 valid, 14 meeting intent, 3 sound), with no per-request usage. The file's
current scores are from 2026-11-15, run 43727489713, already counted in the table above.
The local Claude summaries in `eval/live-runs/2026-10-27-claude-5.md` and
`eval/live-runs/2026-11-authorability-remeasure.md` also lack per-request counts.

## The model-authoring briefs

The proxy refused both public [dataset](https://huggingface.co/datasets/ChanMeng666/archlang-repair-trajectories)
file requests at CONNECT (HTTP 403), before any JSONL bytes or SHA-256 verification.
[AF21 §5](af21-foreign-syntax.md#5-the-model-authoring-briefs) records the same limit for syntax
classification. The following counts come solely from `dataset/CARD.md` for the `spine` family
at `2a210589`. They are cross-checks for a future read of the rows.

| Model | Briefs | L0 sound | Did not reach | Per-brief tokens |
|---|---:|---:|---:|---|
| `claude-haiku-5-5` | 390 | 252 | 138 | Unavailable |
| `claude-sonnet-5-5` | 390 | 351 | 39 | Unavailable |
| `claude-opus-5-5` | 390 | 247 | 143 | Unavailable |
| `claude-fable-5-2` | First 200 | 194 | 6 | Unavailable |

With the published files, the measurement can proceed offline.

1. Verify `model-authoring.jsonl` and `model-authoring-fable.jsonl` against the two hashes in
   `dataset/CARD.md`. Check the unique `(model, brief_id)` pairs and the counts above, including
   Fable's prefix of the manifest.
2. Use `l0.sound` directly. `l0.warnings` also includes compiler warnings
   (`dataset/model-authoring/rows.ts`, `stage`). For a success, add `usage.input_tokens`,
   `usage.cache_creation_input_tokens`, `usage.cache_read_input_tokens` and `usage.output_tokens`
   once each. Count null or incomplete usage separately. The schema permits null usage, so the
   number of usable rows is still unknown.
3. Keep each model's per-brief results separate. One reply per pair leaves within-brief variance
   undefined even with full usage. Report the sample variance **across** observed successful
   briefs per model separately. That variance is currently unavailable as well.
