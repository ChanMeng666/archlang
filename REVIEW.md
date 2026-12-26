# REVIEW.md

For whoever reviews a diff here (a person, `/code-review`, a reviewer agent). The rules themselves
are in `AGENTS.md`; this file says what breaking them looks like in a diff. Review the change's
intent and its evidence, not every line. Cite file and line for each finding.

## What failure looks like here

- **Compiler output stops being a function of the source** (hard rule: AGENTS.md § Hard rules). Look
  for time, randomness, I/O or a Node API in `src/` outside `src/cli.ts`+`src/cli/`, an environment read
  that skips the `World` seam, a number formatted outside `src/num-format.ts`, a mutated parse-stage
  `PlanNode`, a runtime dependency added to the core, or `packages/archlang-3d` imported by it.
- **An element added outside the pattern** (hard rule: AGENTS.md § Hard rules): a switch instead of one
  registered module; a new language form with no byte-identity test; a height that draws outside the RM-D188 opt-in
  contours, their labels or the selected schedule cells (the WoFlV table), a `door garage … lift` panel (RM-D397, owner: that one rectangle, no figure), or a roof line other than the `ridge x|y` ridge the
  `headroom` overlay adds (#1734). The contours are that overlay
  (`src/overlays/headroom.ts`), appended after a storey's every node. RM-D241: with it on the drawn content
  is identical and only container bookkeeping may move (DXF handles, `$HANDSEED`, table counts; PDF font
  subset, glyph ids, `/W`, ToUnicode, offsets), kept small: its DXF handles follow every other, its PDF
  operators come last. No `describe()`/`lint()` result moves (`test/headroom-drawing.test.ts`). The WoFlV
  table (`overlays: ["woflv"]`; RM-D250, delegated by the owner) follows RM-D241 too, and RM-D251 (owner)
  lets only it, the page size, the background rect and the page-anchored area-basis footer change
  (`test/woflv-table.test.ts`).
- **A golden, digest or baseline moved without a byte-level reason.** Any change under
  `test/__goldens__/`, `test/__snapshots__/`, a digest table or a lockstep pin must be explained in the
  PR. A re-bless that makes a suite green is the bug.
- **A drawing change moved `describe()` or `lint()` over the corpus** (outside drafting-layer lint
  rules), or a glyph gained handedness.
- **Unbounded work** (hard rule: AGENTS.md § Hard rules): evaluator work not charged to the step meter
  before it allocates; a coordinate or length that can leave `MODEL_RANGE_MM`; an element whose `drawCost`, `bounds()` or
  `measures()` does not cover what it draws; a new scan over untrusted text (in the hosted Worker, a hook
  or a script) with no bound proved: a loop by a work-count test, a regex timed on a pathological input
  of about 200 kB.
- **A user-source error thrown** instead of returned as a catalogued `Diagnostic`.
- **A generated file edited by hand**, or a generator template that retypes a fact.
- **CI or a check got weaker.** A skipped or deleted assertion, a narrowed test glob, a relaxed
  workflow, a lowered budget or cap, a widened `.gitleaksignore`. Blocker unless the owner approved it,
  except the re-take rules in `docs/agents/iron-laws.md` § Owner policies (down; up for
  `embedPathBudget`, `compilerPathBudget`, `firstUsePathBudget`; the coordinator's, never an executor's alone).
- **A secret, a dark-mode site style, or a changed byte** in `brand/archlang-logo-master.svg`.
- **A public claim the code does not back** (README, docs, `spec.llm.md`, a package README):
  "first", "only", traction numbers, or 3D wording beyond "3D preview" (`.claude/rules/archlang-3d.md`).

## Not findings

Style the formatter owns, naming taste, code that predates the diff (note it once as pre-existing at
most), and hypothetical hardening the change does not need.

## Rounds

Two review rounds at most; the second reads only the new diff. Every finding is fixed or answered with
a reason. The tier comes from `node scripts/risk-tier.mjs` (`docs/agents/commands.md` § Merging a PR).
A boundedness hole (a crafted plan that compiles for minutes) blocks the merge even when found in the
last round, and a third round is allowed for it: merges deploy the hosted MCP, which compiles user input.
