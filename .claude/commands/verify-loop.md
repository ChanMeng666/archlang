---
description: Verify a change — check:quick locally, then the PR's CI as the full gate
disable-model-invocation: true
---

# Verify loop

1. `npm run check:quick` (what it runs: the header of `scripts/check-quick.mjs`; `--list` prints the
   plan). After a `docs/*.md` or `docs-site/` edit, also `npm run docs:build`.
2. A drift failure: run the matching `npm run gen:*` (or `npm run gen:all`) from its source, never a
   hand edit (`.claude/rules/generated-artifacts.md`). A CLI change always rewrites
   `docs/cli-reference.md`: read that diff.
3. Push, then read the PR's checks (`gh pr checks <n>`); fix a red from CI's log. CI runs the rest:
   `check`'s parts, `check:drift`, `typecheck:all`, the e2e for `playground/` and `docs-site/`, the
   MCP dist resources, the VS Code bundle tests. A red guard: its row in `docs/testing.md` § 3
   says whether to fix the source, regenerate or consciously update the pin.

## Report

| Gate | Result |
|------|--------|
| check:quick (Biome, typecheck, drift, nearest tests) | pass/fail |
| docs:build | pass/fail or `n/a — <reason>` |
| PR CI (each required check) | pass/fail/pending |

Never report a gate you skipped as `pass`.
