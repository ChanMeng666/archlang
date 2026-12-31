# 41. Expected warnings stay in the report

- **Status:** Accepted (owner ruling, 2026-12-27)
- **Date:** 2026-12
- **Relates to:** [ADR 0015](0015-cli-as-agent-interface.md) (CLI diagnostics),
  [ADR 0022](0022-exact-decisions-and-bounded-input.md) (bounded work) and
  [ADR 0032](0032-taste-separate-score.md) (the validity cap).
- **Scope:** Source expectations for individual lint warnings.

## Context

A brief calls for three bedrooms facing north in the northern hemisphere. Each has just one
window, facing north. Lint correctly reports `W_ROOM_NOT_EQUATOR_FACING` three times. Turning a
window south to clear the warning would break the brief. The author needs to record the choice
for each room and still hear about a fourth room with the same problem.

A profile changes the ruleset. A comment can explain a choice to a reader. Neither tells
`validate --strict` which individual finding the author anticipated. Filtering the report by
code only changes what the reader sees.

## Fixed requirements

The rulings of 2026-11-18 and 2026-12-02 set these constraints.

- The only form is `expect <CODE> reason "…"`. A missing reason is an error. There is no
  reason-free `allow`, global switch or second spelling.
- Reject attempts to expect an error or a `correctness` warning. Read the category declared
  for that code. Keep categories in `explain`, capabilities and documentation, outside the
  serialized `lint()` result.
- Run the checks and keep every finding. Mark matches in `lint --json`. An unfulfilled
  expectation produces a separate warning.
- `--strict` and `next` skip matches. The score cap and evaluation count them exactly as before.
  The new form requires a byte-identity law and room in the generated spec.

*Amended 2026-12-30 (decided by delegation, at the owner's request):* the first point is about warnings. It does not
cover `allow <kind>` on a furniture `clear` zone, which needs no reason. A clear zone is the
author's own requirement: without `clear` nothing is checked, and `allow` states that requirement more
exactly. It follows a written `clear` only and covers furniture. It refuses `any`, `door`, `wall` and `column`
and leaves `W_FURN_CLEARANCE` and every other check running. For each zone, `describe()` lists up to
50 qualifying ids in source order in `allowed`, fewer if the list reaches its work limit.
It counts any remaining qualifying ids in `allowed_omitted`.
The rules for `expect` are unchanged.

*Amended 2026-12-31 (decided by delegation):* the ruling against a global switch is about the plan. `lint(source, { skip })` is a choice of
the program calling the library, as `profile` and `ruleset` are: which checks it wants run. It is never
written in a plan and marks nothing as meant. The CLI and the MCP server do not take it, so it cannot pass
`--strict`. `coverage` names the codes left out, and an `expect` for one of them is not judged.

*Amended 2027-01-01 (decided by the owner):* one element may carry up to four prefixes, each with its own code
and its own reason. The rule was one. The front door of an old house can have two warnings that are both
meant, and one prefix left the second to fail every strict run. See "How many prefixes?". Nothing else
in this decision changes.

## Binding

### Where to write it

**Where?** Use a prefix on one element statement. The parser can attach it
before reading the element, without changing how each element ends. Here is one bedroom
from the plan above. Its window is declared elsewhere.

```text
expect W_ROOM_NOT_EQUATOR_FACING reason "The brief calls for a north garden view"
room id=bed at (5000,0) size 3000x6000 label "Bedroom"
```

Bind to the next element in the same body, across whitespace and comments. Keep the prefix's
own span separate from the element's span. Read `expect` contextually so `expect()` and
`expect = …` retain their meanings. Require `reason` followed by a quoted literal
with at least one non-whitespace character after decoding. Reject `reason ""`, a dangling
prefix or an ineligible target at the offending token, even in an unused component.

**How many prefixes?** Up to four on one element, each with its own code and its own reason. The limit bounds
the work and stops a pile of prefixes from hiding real problems. Reject the same code twice at the second
code, and a fifth prefix at the prefix itself. Every code must suit the element. Judge each prefix on its
own: it marks its own warning or reports its own miss, whatever the order. Until 2027-01-01 a second
prefix was rejected.

**Which warnings qualify?** Use an exact lookup in `LINT_CODE_CATEGORIES`.
Admit `suspicious`, `style` and `pedantic` warnings. Reject `E_ROOM_SIZE` and
`W_DIM_TEXT_MISMATCH` (a `correctness` warning even though its layer is `drafting`).
Reject unknown codes, wildcards and compile warnings such as `W_ROOM_OVERLAP`. Accepting
uncategorized warnings would bypass the category check. Check severity again when matching.
Also reject a code with no eligible element to attach it to. For example, `W_NO_ENTRANCE`
is `suspicious` but concerns the plan or storey as a whole. No room owns it. Reject that
prefix as a source error even when the warning fires. An invalid declaration cannot
generate a miss.

### Which occurrence counts

**Once per statement or per expansion?** Follow the unit in which the rule reports.
For rules that report on individual elements, check each expanded element independently.
A shared source span alone would let one instance answer for all its siblings. Reject
prefixes on `component`, `place`, `for`, `level` and group statements such as `walls from rooms`.
A prefix on the group could also cover elements added later. A `room` in a `strip`
and the `open` and `between` clauses of `walls from rooms` are group children and
cannot carry a prefix.

| Where the prefix is written | Result |
| --- | --- |
| Before one room | Only a finding raised on that room can match. Another room with the same label or an empty label has its own result. |
| Inside a `component`, before its room | Each call checks its own room. An unused definition creates no checks. |
| Inside that component, placed twice as `west` and `east` | If only `west.bed` warns, mark that warning and report one miss for `east.bed`. If both warn, mark both. To annotate just one, give it a separate statement. |
| Inside `for i in 0..3`, before a room | If only iterations 0 and 2 warn, mark two warnings and report one miss for iteration 1. An empty range creates no checks. |

For these rules match by code and the **primary element** recorded when the rule raises the
finding. Carry file, statement, storey and expansion identity through resolution, including nested
placements and loop iterations. Keep that identity across rotation and reflection. A related
element, shared span, label or quoted hint is insufficient. Leave a finding with no unique
owner unmarked.

**Dimensions in a loop.** The two lint codes that coalesce reports by source statement
are `W_DIM_INSIDE` and `W_DIM_OVERLAP` (`ONCE_PER_PLACEMENT_CODES` and `reportKey` in
`src/lint/rules/dims.ts`). For these codes, check once per code, file, statement span,
storey and named instance path. Iterations and bare calls sharing that key form one group.
An empty group creates no check. Three dimensions from one loop give one match if the
rule reports once, or one miss if it stays silent. Placing that loop twice gives two
independent groups. For overlap, only the later statement that receives the warning can
match. Collisions between copies of the same statement cannot raise this code.

Use the same set of codes as `reconcileSharedFixes` in `src/lint.ts`. The other shared
statement checks for door, stair and furniture edits govern fixes, leaving the individual
findings in the report. Even `W_DIM_TEXT_MISMATCH` reports per element and is ineligible
on category grounds.

**One or all?** Within each reporting unit mark the first matching warning in rule
emission order. Marking every match would let a second defect pass strict validation.
Index declarations by unit and code, then visit each finding and each outstanding
declaration once per ruleset. Charge each prefix of an expanded record to the step budget before
allocation. Share the source reason and keep match state off the cached parse tree.

## What consumers see

**Inline reason or source reference?** Use an optional `expectation` object on the
original warning in `lint()` and its JSON projection. Its `span` points to the prefix in the
warning's source file. Copying a long reason into every match could multiply it thousands of
times in a loop. The existing `expected` array lists parser alternatives. Leave it untouched,
along with the warning's span, severity, code, message, fixes and position. Show the mark in
human output too. Omit `expectation` on every other diagnostic.
By default the warning carries only the source reference. With
`includeExpectationReason`, `expectation.reason` holds a bounded excerpt of the
decoded reason, including line breaks and control characters. Review JSON keeps
that excerpt. Human-facing views use `displayExpectationReason` to remove
directional controls and fold whitespace to a single space before showing it.

**How should a miss count?** Report `W_EXPECT_UNFULFILLED` at the prefix. Name the
requested code and use the element's label or a description without an internal id.
For a reported pair, the hint identifies the owner by id. Append misses
in expansion order. If
the bedroom gains a south-facing window, the author can clear the miss by removing the
obsolete prefix. Classify the miss as `correctness` so it cannot itself be expected.
Use the `drafting` layer and stage for this annotation. A `validity` warning would cap
the taste score for a stale note alone.

**What if `finish` removes the warning?** The never-worse check in `src/furnish.ts`
excludes every drafting code through `NOT_GATED_DRAFTING`. Under this layer it
can accept a change that removes the last matching finding and leaves the prefix behind.
The input could pass `--strict` and the result fail on `W_EXPECT_UNFULFILLED`. Revalidate
the result and let the author decide whether to remove the prefix. A `validity` miss
would enter both the never-worse check and the score cap.

### When only a profile warns

In `examples/two-bed.arch`, the UK residential profile reports `W_ROOM_TOO_SMALL` on
the second bedroom against `minDoubleBedroomAreaM2` (11.5 m² net). The default sets that
threshold to `null`. The same code can also come from a generic or per-use area limit
(`src/lint/rules/per-room.ts`). The code alone cannot identify a profile, and the source
form names none. The owner chose option 2 on 2026-12-27.

**Accept a match in any built-in ruleset.** A prefix predicts that this
   code will fire on this unit somewhere among the default and named rulesets. Mark the
   warning in each run that emits it. In a silent run, a match elsewhere produces neither
   a warning nor a miss. Thus the bedroom expectation alone leaves default strict checks
   and stage progress clear, and neither run offers it as `next`. If no ruleset reports
   it, emit one miss for that unit, even when several profiles were consulted. The trade-off
   is that a different profile can keep a stale reason alive after the intended one stops
   warning.

Consult other rulesets only for unresolved expectations. Reuse complete
results and run each remaining ruleset at most once per plan, with expectation processing
disabled in those probes. Select only rules declaring an outstanding code. Reuse
a completed built-in result if the rule does not read profile settings. Prepay
dispatch and share one step allowance across probes and storeys. If the allowance
prevents a conclusion, record a coverage skip and omit the unverified miss.
Show the skipped expectations in CLI and MCP validation as well as in lint.
A skip leaves the strict verdict and warning count unchanged.
Match before stage and display filters. A coverage skip is still visible and cannot
satisfy an expectation. An error that
prevents lint from running produces no misses. Probe findings never enter the caller's
diagnostics, scoring or evaluation. Use the reported run for the strict verdict and rank
the remaining default and selected profile findings as today.

### Effects on callers

| Consumer | Effect of a match |
| --- | --- |
| `lint --json`, `validate --json` | Keep the marked warning in `diagnostics` and in warning totals. Existing display filters still apply. |
| `--strict` or `--fail-on-warning` | Fail `lint`, `validate` and `compile` on errors or unmarked warnings. Matches alone allow output. Preserve intent and graph failures. Apply the same rule to MCP `strict: true`. |
| `validate` → `next` | Skip marked findings before ranking, including profile matches. Return the next remaining item, or `null` if none. A match alone leaves `at_stage.clean` true. A miss can be picked next and fails strict mode. |
| `score --taste` | Count the original warning in its original layer. Any default `validity` warning still caps an assessable score at 0.5. Drafting and profile-only warnings still do not cap it. |
| `score --brief` | Measure the same satisfied and total assertions. An expectation satisfies no assertion. |
| Evaluation | `sound` still requires a valid compile and zero default lint warnings. Count every match and miss. Keep the same physical-warning checks by code. |

For the three bedrooms, assume a valid plan with no other findings or pending work.
The orientation warning is `pedantic` and in the `validity` layer. With expectations on the
first two rooms, strict validation fails and `next` points to the third room. With all three
marked, strict validation passes and `next` is `null`. Both reports contain three warnings.
Both cap a taste score of 0.8 at 0.5 and neither plan is sound in evaluation.

## Source and Plan JSON

- **Formatting.** Have `fmt` print each prefix on its own line at the target's indentation, in source order.
  Keep comments in order, quote the decoded reason with the language's string escaper and
  preserve the attachment on reparse. Formatting twice must give the same text. An inline
  prefix would crowd the element line. `ast --json` can show the original prefix and span
  once on its statement, before expansion.
- **Plan JSON v1.** Omit the prefix and report the `expect` clause in `planToJson().dropped`
  with count and target ids per storey, including placed copies. The v1 report uses
  `clause: "extension"` with `annotation: "expect"` to keep its public clause type closed. Show it in
  `compile -f json` export notes and its `--json` envelope. Reimport restores no expectations,
  so the same drawing can fail strict validation again. An optional field on each supported
  target would preserve more cases but needs a mapping for flattened loops and shared
  components. Keep the reason in the source until that mapping is defined.

## Compatibility and cost

**Byte-identity law for implementation.** Without `expect`, every storey's SVG, `describe()`,
`lint()` and `compile().diagnostics` must stay byte-identical. Pin SHA-256 per example using
`allStoreysDigestWithDiagnostics` from `test/helpers/byte-identity-digest.ts` on the same
examples on pre-change main and the implementation. No empty marker fields, category fields or
changed goldens. Also compare an annotated plan with a twin whose prefix is replaced by spaces
preserving offsets and line breaks. Within budget, the drawing, measured facts and compile
diagnostics must agree. Lint may differ only by the specified marks and miss warnings.

**Spec budget.** Keep the generated spec below its existing limit. Measure the
in-memory render with the repository examples after integration. Trim only
proven repetition. Describe the prefix in Scripting and use “fails on unexpected
warnings” in the strict validation example.
