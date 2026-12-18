---
description: Collect local gate and PR evidence for a named tree.
disable-model-invocation: true
---

Follow `AGENTS.md` § How to work and `docs/agents/orchestration.md` § Executor contract.
For verification alone, never edit, fix or publish. Run applicable checks serially on
the named tree. Keep independent results even after a failure. Allow up to 600000 ms
per command. Keep long logs in the assigned scratch directory.

| Evidence | Report |
| --- | --- |
| Local gate | Command, exit, elapsed time, pass/fail/skip counts, raw tail and every FAIL/Error with test name |
| Tree | `git status --short`, `git log --oneline -3` |
| After authorized push | `gh pr checks <n>` on the exact head, each required check and steps actually run |

Mark missing, pending or skipped evidence explicitly. For a red guard consult
`docs/testing.md` § 3 and `.claude/rules/generated-artifacts.md`. An authorized author
fixes drift with the matching `npm run gen:*` and inspects the generated diff, including
`docs/cli-reference.md` after a CLI change.
