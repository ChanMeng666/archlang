Status: Ready for review

# test: close the offline loop from task to independent verdict (RM9.403)

Adds the regression tests that were missing and records an offline rerun and a repeated second-judge comparison. `judge.py`, `suite.json`, `SPEC.md`, the examples and the expected outcomes are unchanged.

## Offline rerun

All 22 examples matched `expected-outcomes.json` and all 33 tests passed on Python 3.11.18, 3.12.3 and 3.13.18. The runs had no network, an empty starting environment and no installed packages (`env -i`, `unshare -rn`, `python -I -B`). The commands, base commit and per-example table are in `PILOT.md`. Python 3.14 was not available here, so CI has to cover it. Windows was not run either.

## Acceptance, item by item

| Requirement | Tests that already covered it | Added |
| --- | --- | --- |
| Wrong level | `test_cli_in_isolation` (`wrong-level`, `level-totals`), `test_level_and_class_are_part_of_identity`, `test_fixed_objects_size_and_room` | None |
| Edit not made | `test_mismatch_reported_apart_from_wrong_value`, for the window only | `test_edit_not_made`, for both tasks |
| Unintended edit | `test_both_width_facts_and_every_other_fact_protected`, `test_removed_extra_and_duplicate_objects`, `test_cli_in_isolation` (`shared-definition`, `centred-widening`) | None |
| 1 mm intrusion | `test_contact_and_one_mm_intrusion`, for one side of the approach zone only | `test_one_mm_on_every_side`: all four sides of the room, the free sides of the sink and approach zone, and the free corner of the column |
| Wrong unit | `test_cli_in_isolation` (`wrong-unit`, `unscaled-definition`), `test_same_coordinates_in_cm`, `test_unit_needs_a_known_name_and_a_source` | None |
| Omitted task | `test_cli_in_isolation` (`omitted-task`), `test_report_states_what_was_not_checked` | None |
| Missing parts cannot shrink the denominator | `test_states_partition_the_full_suite`, `test_cli_in_isolation` (`omitted-task`, `declined-task`, `no-unit`) | None |
| Order does not change a decision | `test_rewriting_changes_no_outcome`, for one passing submission only | `Order.test_every_accepted_example`, `Order.test_several_gaps_and_issues_in_one_task`: every order of the tasks and of each list, including failing, incomplete and invalid submissions |

## How each new test was shown to fail

Each change below was made alone in a copy of `judge.py`, and the suite was run. "Before" is the result with the 29 old tests.

| Change to the judge | Before | New test that fails |
| --- | --- | --- |
| Accept a width that is still 100 mm short of the target | all pass | `test_edit_not_made` |
| Ignore a 1 mm overlap in y | all pass | `test_one_mm_on_every_side` |
| Ignore a 1 mm overlap with a fixed object | all pass | `test_one_mm_on_every_side` |
| Ignore 1 mm outside the room | all pass | `test_one_mm_on_every_side` |
| Match an absent object against only the first, or only the last, unidentified record | all pass | `test_several_gaps_and_issues_in_one_task` |
| Report only the first drawn/declared mismatch | all pass | `test_several_gaps_and_issues_in_one_task` |
| Report unknown identity parts only before the first identified record | all pass | both `Order` tests |

In total 38 single changes were tried, covering every row of the acceptance table. Eight of them passed the old tests: the rows above, counting first and last separately. None passes the new suite.

## Second judge

A subagent wrote a new second judge. It was given only `SPEC.md`, `suite.json` and the examples under neutral names, and told not to open anything else. It reported opening nothing else, and its recorded commands stayed in its folder. This is separation by instruction, not a technical barrier.

There was no disagreement over the 22 examples, 1,364 malformed or boundary inputs, 40,000 random alterations, 20,000 alterations aimed at the two new rules, and 10,000 byte-damaged files. As a check on the comparison itself, removing the `wrong-count` rule or repeating strings in `unitSources` produced differences. `PILOT.md` now states this in place of the sentence saying the comparison had not been repeated.

This is a second script inside the same project. It is not an independent third-party review, and the results say nothing about any product.

## Decisions for the owner

NEED-DECISION (does not block): should `SPEC.md` spell out four points that the second author had to choose? Both judges already chose the same reading, so I left the text alone.
- A `missing` outcome has only `state`, `checked` and `notChecked`.
- `-0` is accepted as a count of 0.
- A lone surrogate escape such as `"\ud800"` is a bad string, not invalid JSON, so inside a task it makes only that task `invalid`.
- Wrong command use and an unreadable file also print the `rejected` object.

NEED-DECISION (does not block): should a broken `suite.json` have its own exit code? The judge then stops with a traceback and exit 1, the same code as "at least one task did not pass". The protocol leaves this output undefined. Changing it would alter the judge, so nothing was changed.
