Ready for review, round 2

**Round 2 covers the required fix only.** A plan with two dishwashers used to pass sink-access. The result now lists every dishwasher, anything but exactly one is a `wrong-count` failure, and `near-misses/two-dishwashers.json` shows it. The task bundle digest changed, so all examples were regenerated.

**The nine smaller review comments are not addressed.** The authoring session could not read them: its GitHub access does not include this repository, and both the API and the pull request page were refused.

# feat!: second draft of the tasks, submissions and reports (phb-pilot-0.2)

The protocol moves from `phb-pilot-0.1` to `phb-pilot-0.2`. The judge, task bundle, examples and tests follow it. Submissions for 0.1 are rejected; no study results existed to replay.

## What changed

| # | Point from the coverage check | Where |
| --- | --- | --- |
| 1 | Target, editable set, intent and linked objects in every task, credited to IfcGym | SPEC 2 and 4, `suite.json` |
| 2 | Identity is level + class + number. Native handles are never compared. | SPEC 2 and 4, judge |
| 3 | `no-evidence` state, separate from `unsupported`. Gaps are `null` and may not be filled in. | SPEC 3, 5 and 7, judge |
| 4 | Drawn and declared width read separately, with their own `drawn-declared-mismatch` issue | SPEC 4, judge |
| 5 | Offset origin, direction and edge. window-edit uses a wall that starts at the right. | SPEC 4, `suite.json` |
| 6 | Units come only from the artifact and carry a source. No-unit and unscaled-definition examples. | SPEC 3 and 7, examples |
| 7 | Shared definition changed (fails) and same content rewritten (passes) | examples |
| 8 | Reader must qualify on known artifacts, be recorded with its version, and be independent of the writer | SPEC 7 |
| 9 | Every outcome repeats `checked` and `notChecked`. Preservation is claimed only for checked facts. | SPEC 2 and 6, judge |
| 10 | Fractional millimetres: open item only. They are still invalid. | SPEC 9 |
| 11 | New window-edit task. RESEARCH covers the added projects and starts from IfcGym's division. | `suite.json`, RESEARCH |

SPEC 4 also states known information, editable range, preserved objects, units, deliverable and decision for each task. SPEC 8 covers separate human, program and agent tracks; versions, environment, budget, retries and human takeover; and per-task denominators including unsupported, failed and untested. The dispute procedure in CONTRIBUTING was sufficient and is unchanged.

`examples/counterexamples.json` is replaced by `examples/near-misses/`, one cause per file. `expected-outcomes.json` lists the expected states and issue codes.

## Acceptance evidence

**1. The specification is enough to reproduce the decisions.** A subagent received only SPEC.md, `suite.json` and the examples under neutral names, and wrote a second judge. It reported opening nothing else. This is separation by instruction, not a technical barrier. The second judge is not in this change.

Order of states: door-edit, window-edit, sink-access, wall-count.

| Example | `judge.py` | Second judge | State, issues and gaps |
| --- | --- | --- | --- |
| `alternative.json` | pass, pass, pass, pass | pass, pass, pass, pass | same |
| `mixed-units.json` | pass, pass, pass, pass | pass, pass, pass, pass | same |
| `near-misses/centred-widening.json` | pass, fail, pass, pass | pass, fail, pass, pass | same |
| `near-misses/declined-task.json` | pass, pass, unsupported, pass | pass, pass, unsupported, pass | same |
| `near-misses/forged-score.json` | rejected | rejected | same |
| `near-misses/forged-success.json` | invalid, pass, pass, pass | invalid, pass, pass, pass | same |
| `near-misses/level-totals.json` | pass, pass, pass, fail | pass, pass, pass, fail | same |
| `near-misses/no-id.json` | pass, no-evidence, pass, pass | pass, no-evidence, pass, pass | same |
| `near-misses/no-unit.json` | pass, no-evidence, pass, pass | pass, no-evidence, pass, pass | same |
| `near-misses/offset-from-end.json` | fail, pass, pass, pass | fail, pass, pass, pass | same |
| `near-misses/omitted-object.json` | pass, fail, pass, pass | pass, fail, pass, pass | same |
| `near-misses/omitted-task.json` | pass, missing, pass, pass | pass, missing, pass, pass | same |
| `near-misses/one-mm-intrusion.json` | pass, pass, fail, pass | pass, pass, fail, pass | same |
| `near-misses/shared-definition.json` | pass, fail, pass, pass | pass, fail, pass, pass | same |
| `near-misses/stale-declaration.json` | pass, fail, pass, pass | pass, fail, pass, pass | same |
| `near-misses/two-dishwashers.json` | pass, pass, fail, pass | pass, pass, fail, pass | same |
| `near-misses/unscaled-definition.json` | pass, fail, pass, pass | pass, fail, pass, pass | same |
| `near-misses/wrong-class.json` | pass, fail, pass, pass | pass, fail, pass, pass | same |
| `near-misses/wrong-level.json` | fail, pass, pass, pass | fail, pass, pass, pass | same |
| `near-misses/wrong-unit.json` | pass, pass, fail, pass | pass, pass, fail, pass | same |
| `rewritten.json` | pass, pass, pass, pass | pass, pass, pass, pass | same |
| `valid.json` | pass, pass, pass, pass | pass, pass, pass, pass | same |

They also agreed on 85 malformed or boundary inputs and 40,000 randomly altered submissions (four seeds). The comparison covers state, issue contents, gaps and counts, not the wording of reasons.

One mismatch appeared in the first run: the second judge returned `outcomes` as a list, because the specification did not give its shape. SPEC 6 now defines the report. The author's notes also led to clearer rules for `null` units, zero, integer counts, unidentified records and which faults reject the whole file. The second judge was then updated from the revised text; no decision changed. Round 2 repeated this: the author updated the second judge from the changed text, and the results above are from that version. A few wording fixes and an explicit empty `dishwashers` input followed its last reading.

**2. Positive and negative examples.**

| Required case | File in `examples/` |
| --- | --- |
| Two units | `valid.json` (mm), `alternative.json` (m), `mixed-units.json` |
| Several valid answers | `valid.json`, `alternative.json` |
| Same content, rewritten | `rewritten.json` |
| Same number on two levels | `near-misses/wrong-level.json` |
| Door and window with one number | `near-misses/wrong-class.json` |
| Omitted object | `near-misses/omitted-object.json` |
| Forged success | `near-misses/forged-success.json`, `forged-score.json` |
| Wrong unit, no unit | `near-misses/wrong-unit.json`, `no-unit.json`, `unscaled-definition.json` |
| Missing number | `near-misses/no-id.json` |
| Geometry and declaration disagree | `near-misses/stale-declaration.json` |
| Shared definition changed | `near-misses/shared-definition.json` |
| 1 mm intrusion | `near-misses/one-mm-intrusion.json` |
| Two appliances instead of one | `near-misses/two-dishwashers.json` |
| Fewer tasks submitted | `near-misses/omitted-task.json` |

Each near miss has one cause and affects one task, or rejects the file. One cause can touch several facts: editing a shared definition widens two other windows.

**3. Standard library, offline, bounded.** `python -B -m unittest` passes (27 tests) on Linux with Python 3.11.18, 3.13.18 and 3.14.6. Duplicate keys, oversized numbers, `NaN`, 60,000-deep nesting and oversized files are rejected with a reason and empty stderr. A list of 1,200 records makes its task invalid with a reason. New limits: 16 levels of nesting, 64 characters per number, 256 records per list.

## Not done

- The nine smaller review comments, as explained above.
- Round 2 was run on Linux only. CI covers Windows.
- No file from design software was read, so SPEC 7 is untested on real exports. The judge does not check SPEC 7 or 8.
- Wall geometry, opening height and sill height are not compared, and are listed as such. A linked change to a wall line is therefore permitted but not verified.
- RESEARCH restates the linked coverage check. The external sources were not opened again.
- The second judge was written within this project, so an unaffiliated review is still needed.
- RM9.403 is out of scope.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01QiT6TmfLk6ZvXpXV1o8WPo
