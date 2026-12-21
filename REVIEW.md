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
  contours, their labels or the selected schedule cells (the WoFlV table), or a roof line other than the `ridge x|y` ridge the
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
  `measures()` does not cover what it draws.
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

## RM9.353 — independent UX (8) + Motion (7) check

Self-check of the Playground 3D Inspect / Present / Walk surfaces (medium tier). Honest pass/fail;
a fresh red-team still reviews the diff against the sections above before merge.

### UX — 8 principles

1. **Clarity** — Pass. Section axes read as Across / Height / Along with spatial cues; Reset controls
   name their target (`Reset view`, `Clear inspection`, `Reset appearance`, `Reset settings`).
2. **Deference** — Pass. Inspect no longer steals canvas width; both Inspect and Present float over
   the stage so the building stays the subject.
3. **Consistency** — Pass. Present and Inspect share card chrome, close icon, appear/disappear, and
   press language; Walk stays the single first-person entry on the 3D toolbar in view and edit.
4. **Feedback** — Pass. Open/close and tab swaps use opacity + translate; press uses `--dur-press`
   colour (and scale on boxed buttons).
5. **Direct manipulation** — Pass. Orbit, drag, wheel, pinch and section-handle drags stay 1:1 with
   no easing; Walk sticks unchanged.
6. **User control** — Pass. Escape and outside-press close panels; mid-close reopen reverses from
   the current frame; Walk `?` discloses shortcuts instead of forcing a dense legend.
7. **Forgiveness** — Pass. Clear / Reset appearance / Reset settings / Reset view are distinct and
   reversible; pin and coach fades use exit tokens rather than hard snaps.
8. **Accessibility** — Pass. Light-only; `prefers-reduced-motion` zeroes durations; close and reset
   controls keep explicit `aria-label`s; Walk help is a labelled disclosure.

### Motion — 7 standards (tokens.css / panels.css language)

1. **Enter** `--ease-out` at `--dur-*` — Pass (panels `@starting-style`, tab reveal).
2. **Exit** `--ease-in` at matching `--dur-*-out` — Pass (`is-closing` + `panel-motion.ts`).
3. **A→B** `--ease-in-out` — Pass (`stage3d` cross-fade uses the in-out curve; flights use `--dur-slow`).
4. **Press** boxed `--press-scale`; chips/tabs tint only — Pass (Present, Inspect, Walk map/hint).
5. **Opacity / transform only** — Pass (no width/height/top/left; no `transition: all`).
6. **Reduced motion zeroes every duration** — Pass (CSS tokens + JS `panelCloseMs` / `durationMs`).
7. **Gestures never animate** — Pass (camera drag/orbit/wheel/pinch and stick input unchanged).

**Residual risk:** narrow Inspect/Present overlays still hide the foot row (same as Present before);
verify on a phone that Walk and Inspect are not opened together in a way that traps focus. Startup /
`compilerPath` untouched (lazy 3D modules + CSS only).

## RM9.354 author self-check (medium · UX + motion)

Independent pass against this PR's surfaces (2D Playground Share/More, error/undo, static examples,
docs ArchLive). Not a substitute for a fresh-context review.

### UX (8)

1. **Clarity** — Share splits Links vs Export & download; More puts Edit first; GLB CLI and Related
   sites wait in disclosures. ArchLive error line names the diagnostic and that the previous plan is
   shown.
2. **Deference** — Technical CLI note and external links no longer compete with Format / Finish /
   Saved or Copy short link.
3. **Depth** — Stage notice and diagnostics drawer keep existing layering; SOURCE/.ARCH is a header
   strip, not a floating chip over code.
4. **Consistency** — Static gallery hover matches Docs `/examples` (border-color + `--dur-press` /
   `--ease-out`); ArchLive stale dimming stays aligned with playground `data-stale`.
5. **Feedback** — Undo clears lint markers immediately (`forceLinting`); drawer and stage notice
   fade; Source mount and hash-nav blank stages show quiet loading cues.
6. **User control** — Undo still one editor history step; mobile Checks undo moves to Code before
   focus; gallery Ctrl+Z no longer reloads the gallery via “Undo my last change” (RM9.240 (1)).
7. **Forgiveness** — Restore-point offer is keyed to the document, not a mid-drag compile (RM9.240
   (2)); Open-in-the-editor lands in `&edit`.
8. **Aesthetic integrity** — Light-only, token colours only, no new dark rules; brand tokens
   untouched (lockstep block unchanged).

### Motion (7)

1. **Enter** — Drawer / status / ArchLive error / editor mount use `--ease-out` at `--dur-base` or
   `--dur-fast`.
2. **Exit** — Matching `--ease-in` at `--dur-*-out`.
3. **A→B** — Stage wait pulse uses `--ease-in-out` (opacity only).
4. **Press** — Existing press tokens unchanged; gallery hover is border tint, not lift.
5. **Reduced motion** — Durations already zero under `prefers-reduced-motion`; new animations are
   gated with `no-preference` where they loop or enter.
6. **No layout thrash** — No `transition: all`; no animated `width`/`height`/`top`/`left`; drawer
   uses opacity + `allow-discrete` display.
7. **Transform/opacity only** — Editor fade, stage pulse, status translate, ArchLive error opacity.

## Priority 3 UX (RM9.238 / RM9.227 / RM9.236 / RM9.237) — independent UX (8) + Motion (7)

Self-check of the Playground shell (first-visit knobs tip, Walk entry unification, lint Profile
suggest, 320 px readout) and docs home / README residue. Surfaces intentionally avoid PR #2023's
3D panel files and PR #2025's Share/More / ArchLive / gen-static. Honest pass/fail; a fresh red-team
still reviews the diff against the sections above before merge.

### UX — 8 principles

1. **Clarity** — Pass. First visit shows a static tip naming Knobs and "Drag a number"; knobs carry
   an explicit drag title/`aria-description`; Checks captions name the soft `residential-basic`
   suggestion and why.
2. **Deference** — Pass. Tip sits in a corner of the viewport, dismissable, and stays off shared /
   saved / edit / other-plan visits; Walk in edit mode no longer duplicates the 3D tab's Walk.
3. **Consistency** — Pass. View mode keeps `#walkFromPlan` beside Plan|3D; edit mode uses only the
   3D Walk. External listing arrows use `&nbsp;↗` like the rest of the docs site.
4. **Feedback** — Pass. Tip Try opens Resizable Flat (knobs appear); drag redraws the plan; lint
   caption updates when the suggested profile is selected or overridden.
5. **Direct manipulation** — Pass. Knob drag stays 1:1 with the number input / range (no eased
   value tween); tip itself is not animated into place.
6. **User control** — Pass. Tip dismiss / Try both mark the tip spent in storage; a saved lint
   profile is never overwritten; suggestion is soft and override is one select change.
7. **Forgiveness** — Pass. Dismissed tip does not return on the same browser; leaving edit restores
   view-mode Walk without trapping focus on a hidden control.
8. **Accessibility** — Pass. Light-only; tip is `role="status"` with labelled dismiss; 320 px
   readout stays ≥14 px page text / ≥16 px number inputs; keyboard and screen-reader reachable.

### Motion — 7 standards (tokens.css / panels.css language)

1. **Enter** — Pass (no new enter animation on the tip; dress is static HTML/CSS).
2. **Exit** — Pass (tip hides via `[hidden]` / class, no exit tween required).
3. **A→B** — Pass (no cross-fade added on this surface).
4. **Press** — Pass (Try / dismiss use existing focus ring and hover tint only; no scale thrash).
5. **Opacity / transform only** — Pass (no layout-property animation; no `transition: all`).
6. **Reduced motion zeroes every duration** — Pass (no new timed motion; existing tokens untouched).
7. **Gestures never animate** — Pass (knob drag / Walk placement unchanged as gestures).

**Residual risk:** `compilerPath` headroom is tight (~100 B after lazy tip module + tip dress in
`index.html`); the next change on that walk must re-measure before landing. Listing URLs in
`site-shared/listings.json` were verified as openable at authoring time — re-check before a future
regeneration. Screen-count reduction on the docs home still needs a human measure on preview.
