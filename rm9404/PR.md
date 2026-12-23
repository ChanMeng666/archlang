Parked: deferred until after 2027-03-11

# test: check the judge by a second route

Applies to `ChanMeng666/plan-handoff-bench`, branch `claude/rm9404`, base `main` at `94c685d`. This is an unfinished draft. Do not merge it as it is.

## In the patch

- SPEC.md: four sentences for behaviour the judge already had (keys of a `missing` outcome, `-0` in counts, unpaired surrogates, command errors), each with a test in `test_judge.py`. No decision changed.
- `check_judge.py`: right results worked out by hand from the briefs, paired right and wrong plans, and a verdict on the whole plan that shares no code with the judge.
- `test_check_judge.py`: takes one decision out of the judge at a time and expects a check to object.

## Observed on Python 3.13.18, Linux

- `test_judge.py`: 37 tests pass.
- `check_judge.py`: all nine checks pass. No false accept or false reject was found in 240 single plans and 9,197 pairs of changes. This covers made-up plans only. It is work within the project, not an independent review, and says nothing about any product.
- `test_check_judge.py`: **1 of 8 tests fails.** The damage "an unread name excuses any lost object" is not noticed by the `single` check, so a case is missing.

## Not done

- A case for the failure above.
- The record file `JUDGE-CHECK.md`, which `check_judge.py` already mentions but which does not exist.
- The distinction between judge, reader and tool errors in SPEC.md or CONTRIBUTING.md.
- The CI step, updates to README.md, AGENTS.md and PILOT.md, a blind review of the pairs, and runs on Windows or other Python versions.

## Open questions

The judge follows SPEC.md in each case below, and none becomes a pass. No rule was changed.

- NEED-DECISION: one record with an unread name whose known facts fit no wanted object is `no-evidence`, although the result is provably wrong. SPEC.md section 5 explains this only for several such records. Reproduce with `python -I -B check_judge.py show window-edit/unnumbered-wrong-label`.
- NEED-DECISION: lengths without a unit whose proportions cannot be right are `no-evidence`. Reproduce with `show sink-access/no-unit-not-square`.
- NEED-DECISION: a repeated complete identity is `invalid`, which reads as a bad submission, although a tool can really produce it. Reproduce with `show door-edit/copied-door`.
