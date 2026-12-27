# AF21: foreign syntax in model-written plans, classified by source language

Measured 2026-12-25, offline: no model was called, no paid run was made, and nothing under
`eval/live-runs/t3/` was read. This report says nothing about that experiment.

## Result

1. **No compile error in the readable data points to a borrowed language.** In 234 replies by one
   model (gpt-5.5, 9 runs of the 26 eval briefs), 106 did not compile. None of their messages is one
   that CSS, JavaScript, Python, JSON or SVG syntax raises (§3).
2. **The syntax errors are ArchLang's own words where the grammar did not take them.** `label`,
   `size` and `clear` came out of clause order (70 notes), and `offset` on a statement without that
   clause (5 notes).
3. **The largest class was a rule with an exception.** 181 notes are furniture with no `size`. The
   prompt of that day allowed it under `against` only, and only for listed kinds.
4. **Both large classes are gone from the last group**, measured after CO-1 (#790) and CO-2 (#809).
   What remains is mostly where an opening stands, then which edge its offset is measured from.
5. **This is not CangjieBench's picture** (about 59% of failures borrowed, as cited in `README.md`
   P4). The spec was in the prompt here, one model was read, and the two studies classify differently.

The model-authoring set is **not classified**. Its rows could not be reached (§5).

## 1. Inputs

| Input named by the card | Reached? | What was used |
|---|---|---|
| `eval-results-live` artifacts | The zip files, no: the session's network policy refuses their storage host. The same scorecard, yes: each run prints it in its job log | 9 logs of `eval-live.yml`, 2026-11-15, 26 briefs each |
| Runs of 2026-07-11 and 2026-07-12 | Logs expired. One scorecard is in the repository (`eval/g1/baseline-run-29150982395.md`) | Reported apart in §2; older prompt and compiler |
| Extracted plan sources (RM-D53) | None exist: every run predates EV.2 (#897), which began to keep them | Diagnostics only |
| Published model-authoring rows on Hugging Face | No: the network policy refuses `huggingface.co` | Verdict counts from `dataset/CARD.md` only (§5) |
| Claude 5.x runs on the 26 briefs | Run locally, no artifact | Aggregate counts already in `eval/live-runs/` (§4) |

The nine runs are 43690645744, 43690648250, 43690650571 (before CO-1, `3ca9556b`); 43709030127,
43709032281, 43709034599 (after CO-1, `ca02caed`); 43727485853, 43727489713, 43727493307 (after CO-1
and CO-2, `2a210589`). All use `gpt-5.5-2026-04-23` with seed `20260711`.

**Check on the reading.** The totals counted here equal the published ones in
`eval/live-runs/2026-11-authorability-remeasure.md` for all nine runs: valid counts, `Unknown
statement` notes (28, 24, 18 / 0, 0, 4 / 0, 0, 1) and `needs a size` notes (10, 34, 26 / 44, 32, 35 /
0, 0, 0).

## 2. The 26 eval briefs, gpt-5.5

Each cell is runs 1 / 2 / 3, then the sum. "Notes" counts compile errors. "Replies" counts replies
with at least one, so a reply can be in several rows. The interval is Wilson 95% on replies out of
78; the three runs repeat the same briefs, so it understates the real spread.

| Class | Before CO-1 | After CO-1 | After CO-1 and CO-2 |
|---|---|---|---|
| **Replies that did not compile** | 14 / 15 / 15 = 44 | 14 / 14 / 18 = 46 | 4 / 4 / 8 = 16 |
| **A. Own clause word, out of order** (`label`, `size`, `clear`): notes | 28 / 24 / 18 = 70 | 0 | 0 |
| replies | 6 / 6 / 6 = 18 (15–34%) | 0 (0–5%) | 0 (0–5%) |
| **B. Own clause word, wrong statement** (`offset`): notes | 0 | 0 / 0 / 4 = 4 | 0 / 0 / 1 = 1 |
| replies | 0 (0–5%) | 1 (0–7%) | 1 (0–7%) |
| **C. Unexpected token** (`Expected ")" but found ","`): notes | 0 / 0 / 2 = 2 | 0 | 0 |
| replies | 1 (0–7%) | 0 (0–5%) | 0 (0–5%) |
| **D. Furniture with no `size`**: notes | 10 / 34 / 26 = 70 | 44 / 32 / 35 = 111 | 0 |
| replies | 6 / 9 / 8 = 23 (20–41%) | 14 / 10 / 13 = 37 (36–59%) | 0 (0–5%) |
| **E. Position misread** (which edge or end): notes | 0 / 6 / 2 = 8 | 1 / 1 / 1 = 3 | 2 / 3 / 4 = 9 |
| replies | 0 / 2 / 2 = 4 (2–13%) | 1 / 1 / 1 = 3 (1–11%) | 1 / 2 / 2 = 5 (2–15%) |
| **F. Geometry refused** (jamb, overlap, no wall): notes | 2 / 5 / 15 = 22 | 27 / 6 / 22 = 55 | 4 / 4 / 7 = 15 |
| replies | 2 / 4 / 2 = 8 (5–19%) | 4 / 5 / 5 = 14 (11–28%) | 4 / 3 / 5 = 12 (9–25%) |

- **Notes cluster.** One reply with overlapping rooms can raise a dozen "no wall to stand in" notes,
  so compare replies, not notes.
- **Class E** is 14 notes of "`<room>.<edge>` runs parallel to the shared edge", 5 of "cannot tell
  which edge" or "which wall", and 1 of `at 2600` with no datum. In the last group its 5 replies come
  from 3 briefs, and 3 of the 5 are `l-shaped-flat`.
- **Class C** is one reply to `scripting-units`. Its source was not kept, so its cause is unknown. A
  known way to raise the message is `door on w at (x,y)`, an ArchLang form the grammar refuses
  (AF26, rule 5b).
- **Causes.** The groups differ in prompt and compiler together. The drops are observed across
  commits, not isolated effects.

**July 2026** (one run, older prompt and compiler, not pooled): 1 of 26 replies did not compile. It
is class A, with 10 `Unknown statement "label"` notes.

## 3. By source language

A log holds the compiler's message, not the source. So the test is indirect: each foreign form was
compiled on this branch's build, and its message was looked for in the nine logs.

| Source | Form tried | Message it raises today | Replies with it, of 234 |
|---|---|---|---|
| CSS | `width: 900;`, `2000px` | `Unexpected character ";"`, `Expected "x" … found "px"` | 0 |
| HTML, JSX, SVG | `width=900`, `width="900"`, `<rect …/>` | `Expected a value but found "="`, `… ">"` | 0 |
| JavaScript, TypeScript | `const W`, `// note`, `/* note */`, `for (let …)`, `` `text` ``, `a ? b : c` | `Unknown statement "const"`, `Expected a value …`, `Unexpected character …` | 0 |
| Python | `range(0, 3)`, `door(on=…)`, `and`, `**`, `'text'`, `if …:` | `Unknown function "range"`, `Expected …`, `Unexpected character "'"` | 0 |
| JSON | `{"type": …}`, `at [0,5000]` | `Expected …` | 0 |
| Rust | `0..=2` | `Expected a value but found "="` | 0 |
| Mermaid, Graphviz | `a -> b` | `Unknown statement "a"` | 0 |
| English | `position (…)`, `2000 by 2000`, `area 12m2` | `Expected …`, or `no size` on a **room** | 0 |
| Not known | (source not kept) | `Expected ")" but found ","` | 1 |
| **ArchLang itself** | clause words out of place (classes A, B) | `Unknown statement "label"`, `"size"`, `"clear"`, `"offset"` | 20 |

Wilson 95% for 0 of 234 is 0–2%, understated as above.

`offset` is also a CAD and CSS word. It is counted as ArchLang's own because the prompt taught it for
`furniture … against` and `dim`; a log cannot show where the model learned it. Class D has no source
language either: leaving out a size is what component libraries allow, but the spec's own exception
explains it as well.

**What this test cannot see:**

- A foreign form that compiles. Lists in `for i in [1,2,3]` do; so may others.
- Words outside the `arch` block, such as prose or a second language's fence.
- Any other model. The Claude sources were not kept.

## 4. Claude 5.x on the 26 briefs

From `eval/live-runs/2026-11-authorability-remeasure.md`, three runs per model. "Order notes" there
join classes A, B and C.

| Model | Before CO-1 | After CO-1 | After CO-1 and CO-2 |
|---|---|---|---|
| haiku-5-5: order / size notes | 50 / 1 | 0 / 0 | 7 / 0 |
| sonnet-5-5 | 66 / 5 | 2 / 9 | 0 / 0 |
| opus-5-5 | 2 / 3 | 2 / 0 | 0 / 5 |
| fable-5-2 | 11 / 0 | 0 / 0 | 0 / 0 |

- Before CO-1 every order note was `label` or `size`. After it, the words were `offset`, `at` and
  `double`; in the last group, 5 `offset` and 2 `hinged`.
- `offset`, `at`, `double` and `hinged` are all ArchLang words. The record names no foreign word.
- Per-run splits of these notes were not published, so no variance can be given for this table.
- The run of 2026-10-27 lists 16 replies of 104 with "invented syntax" but not the words. By the
  November record, that heading would also hold a `label` out of order.

## 5. The model-authoring briefs

A separate set, one procedural family (`spine`), one run per model; never pooled with §2. Counts are
from `dataset/CARD.md`, with version 1.62.0 (`2a210589`, after CO-1 and CO-2).

| Model | Rows | Did not compile | Wilson 95% |
|---|---|---|---|
| haiku-5-5 | 390 | 43 (11.0%) | 8–15% |
| sonnet-5-5 | 390 | 3 (0.8%) | 0–3% |
| opus-5-5 | 390 | 1 (0.3%) | 0–2% |
| fable-5-2 | 200 (the first 200 briefs) | 0 | 0–2% |

**Access check, 2026-12-27.** The proxy refused CONNECT to `huggingface.co` (HTTP 403) for both
[model-authoring.jsonl](https://huggingface.co/datasets/ChanMeng666/archlang-repair-trajectories/resolve/main/model-authoring.jsonl)
and [model-authoring-fable.jsonl](https://huggingface.co/datasets/ChanMeng666/archlang-repair-trajectories/resolve/main/model-authoring-fable.jsonl).
Neither file was received. The check stopped before step 1 below. The repository holds the
generator and verdict totals, without the published replies or their diagnostic spans.

**Classification remains open.** Of 47 invalid replies, 43 are Haiku's. None of the 47 has been
classified here, and the scan of all 1,370 sources is pending. The intervals above describe
compilation failures only. The share of replies with foreign syntax and its variance are unknown.
There is only one run per model, so even with the rows there is no run-to-run variance estimate.
[AF22](af22-tokens-to-sound.md) covers the separate question of usage per reply.

To complete the classification offline, use the original files in this order.

1. Verify both SHA-256 values against `dataset/CARD.md`. Check for 1,170 and 200 distinct row
   IDs respectively, then reproduce the per-model counts above from `l0.valid`.
2. For the 47 invalid replies, classify the **errors** in `l0.diagnostics` into A–F (§2).
   The field also contains warnings. Count notes and distinct replies separately, keeping any
   unclassified errors visible.
3. For A–C, inspect the token at `span` in the original `source`, including its leading canary
   line when counting offsets. Read the surrounding statement before assigning a language.
   Keep ambiguous tokens and missing spans explicit.
4. Scan all 1,370 original sources for the forms in §3, including sources that compiled.
   Check each match in context to exclude comments, quoted labels and legal ArchLang uses.
   Report distinct replies per language and model with Wilson intervals as in §2.

## 6. For the cards that wait on this

- **RM-D63 (b)** asks whether the spec's form could answer 20% or more of failures. The last gpt-5.5
  group gives two answers, by what counts as a failure:
  - Replies that did not compile: classes B and E are 6 of 16 (38%, Wilson 18–62%; per run 1 of 4,
    2 of 4, 3 of 8).
  - Replies that were not sound: 6 of 77 (8%, Wilson 3–16%).

  The ruling does not say which it means, and the sample is small. This report does not call the
  condition met.
- **EV.8's widening** ("if foreign syntax is a large share", `v3.md`): this data does not support it.
- **AF26** uses these classes to say which irregular rules models trip on.
