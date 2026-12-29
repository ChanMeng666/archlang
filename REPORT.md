# ArchLang source round trips

Audited `10a7d3bc9083014d91edd401111dfebcfe036de6` on Linux, Node 24.22.3.
From the repository root run `npm ci`, `npm run build`, then the commands below.
Only the report and reproduction scripts belong to this branch.

## Triage

Batch 1 has five minimized plans and five observed failures. F1–F4 have no exact match
in [cards.md](docs/plans/product-roadmap/cards.md). F5 is tracked separately in
the backlog. Similar symptoms are grouped by cause. P1 means silent drawing changes
or an unusable conversion, P2 means lost information or an unstable rewrite, P3
means a layout or attachment difference with no observed drawing change.

## Formatter witnesses

Run `node report/fmt.mjs`. For each input it runs `node dist/cli.js fmt - --json`
twice, feeding the first `formatted` to the second, and checks the library separately.
Each block is a complete `.arch` without a final newline. F5 uses escapes for exact
bytes. Both passes exit 0 in all five cases. Excerpts below omit unchanged lines.

### F1 · P2 · A comment inside one expression attaches to a different binding

```arch
plan "P" { let a=1 let b=2 + # B
3 }
```

Actual output includes `let a = 1  # B` then `let b = 2 + 3`.
The offset of `# B` is between the plus and the last operand of **b**, after
the start of b. Keep it with b. In `src/format.ts`, `weaveSlots` steps back
to the preceding slot for an interior comment of a leaf, then tests whether
that slot ended on the same physical line. RM9.525 covers block membership,
not this reassignment between siblings.

### F5 · P2 · The second format still changes a CRLF file (known)

Input bytes as a JSON string are `"plan \"P\" { # note\r \r\n}"`.
The first output contains `# note\r\r\n`, the second `# note\r\n`.
The second CLI answer has `changed:true`. Library equality fails too.
[Language reference](docs/language-reference.md#L60) says “Once the file is formatted,
`archlang fmt plan.arch --json` reports `changed: false`.”
`src/lexer.ts` (`lex`) removes trailing CRs before `src/doc.ts`
(`printDoc` / `trimBlanksEnd`) removes the space and exposes another CR.
No matching roadmap card. Same cause as [RR.20](docs/backlog.md#L2532),
distinct from RM9.744 W2 about pairing identical lines.

### F2 · P3 · Hoisting a setting leaves its trailing comment on a binding

```arch
plan "P" { let a=1 north up # N
}
```

Actual output has `north up` by itself and `let a = 1  # N`.
The token immediately preceding the comment is `up`. Keep it on `north up`.
`src/format.ts` (`formatPlan`) emits settings separately from the slots
passed to `weaveSlots`. RM1.2d covers an absent north. RM9.525 mentions
site and theme blocks, not the north line.

### F3 · P3 · A file footer becomes a plan comment

```arch
plan "P" {} # end
```

Actual suffix is `  # end\n}\n`. The original brace depth at the comment
is 0, the output depth is 1. Keep it after the closing brace.
`src/format.ts` (`formatPlan`) selects body comments with a lower bound
only. RM9.525 has a related same-block criterion but no file footer case.

### F4 · P3 · A point group separator disappears

```arch
plan "P" { wall w thickness 100 { (0,0)

(3000,0) } }
```

Actual line is `wall w thickness 100 { (0, 0) (3000, 0) }`.
There are two line breaks between points in the input and zero in the output.
Under the requested blank-line rule one empty line should separate these
points. In `src/format.ts`, `wallDoc` falls back to plain printing when
there is no comment, bypassing `slotsDoc` and `gapHasBlank`. RM9.525
covers comments, RM9.632 B1 gaps by standalone comments. This stricter
layout check comes from the audit brief.

## Diagnostics and explicit settings

Run `node --import tsx report/diagnostics.mjs`. It calls the CLI dispatcher with
`fmt - --json` or `validate - --stage drafting --json` and runs the named public
functions on the exact strings. Each snippet starts at column one and ends at `}`.

### F6 · P2 · Formatting erases the evidence for parser warnings

```arch
plan "P" { north up north down }
```

`describe().diagnostics` codes change from `[W_SETTING_REPEATED,W_EMPTY_PLAN]`
to `[W_EMPTY_PLAN]`. The settings printed are `units mm` and `north down`.
[Language reference](docs/language-reference.md#L99) says the second setting
“still overrides the first one's value (the last one wins), and is
`W_SETTING_REPEATED`”. The drawing is identical. One repetition became zero.

The same check fails with `plan "P" { theme { foo: "x" } }` and
`plan "P" { style wall { strok: "x" } }`. Only `units mm` and, for the
second, an empty style block survive. `W_UNKNOWN_THEME_KEY` and
`W_UNKNOWN_STYLE_KEY` respectively disappear, leaving just `W_EMPTY_PLAN`.
The parser [warns and ignores an unknown attribute](docs/language-reference.md#L5774).
The requested formatter invariant requires preserving the warning-producing text
or refusing the edit. This matters for a subsequent strict check.

`src/parser.ts` (`#settingWritten`, `#parseTheme`, `#parseStyle`) records
the warning but retains only effective values. `src/format.ts` (`readsBack`,
`contentOf`, `formatPlan`) accepts the smaller tree. No matching card found.
RM9.632 protects parsed content and boundaries. These examples lose warnings
even though the effective values agree.

### J1 · P2 · A round trip silently reopens the drafting north question

```arch
plan "P" { north up column id=c at (0,0) size 300x300 }
```

`planToJson` has neither `north` nor `dropped`. `planJsonToArch` returns
`plan "P" {\n  units mm\n  column id=c at (0,0) size 300x300\n}\n`.
The SVG matches. Before, `at_stage.clean` is true and `next` is null.
After, `clean` is false and `next.message` starts “The plan writes no
`north`”. Both commands exit 0.

[Stages](docs/analysis.md#L3626) says “Any written `north`, `north hidden`
included, answers it.” Carry explicit up, or disclose the loss of its
authorship as for automatic ids. `src/plan-json/to-json.ts` (`resolvedToJson`,
`northIsDefault`) omits up. Even a supplied `"north":"up"` is skipped in
`src/plan-json/emit.ts` (`emitArch`). `src/cli/commands-analyze.ts`
(`northUnstated`) reads presence. No matching card. RM1.2d concerns
`fmt` adding an absent north, the opposite direction on a different path.

### Position-only differences (excluded from defect counts)

```arch
plan "P" { room id=a at (0,0) size 3x3 }
```

The first `describe` warning `W_LENGTH_IN_METRES` spans [35,38) then
[50,53). The first `lint` warning `W_ROOM_TOO_SMALL` spans [11,38)
then [25,53). Raw bytes differ. The two strings put `3x3` at precisely
offsets 35 and 50, as expected for source locations.
See `src/format.ts` (`formatPlan`), `src/describe-full.ts` (`describe`),
`src/lint.ts` (`lint`) and the span exclusion in
[test/plan-json-roundtrip-law.test.ts](test/plan-json-roundtrip-law.test.ts#L21).
These differences are reported separately to retain the strict byte result.

## Corpus and generated sweep

Run `node report/sweep.mjs --list`. Seed `0x3700abcd`, fixed path order from
`git ls-files`, one count per distinct UTF-8 source. No import world is supplied.
Sixteen distinct tracked inputs failed initial compilation and are excluded.
The generator varies positions, widths, grids, relation expressions, placement,
indentation, LF, CRLF, CR and mixed files. Half omit the final newline.

| Group | Read | Distinct | Compiled | Different describe bytes | Different lint bytes | Either | JSON compared |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Repository | 703 | 689 | 673 | 71 | 397 | 404 | 127 |
| Generated | 480 | 480 | 480 | 61 | 377 | 377 | 325 |
| Total | 1183 | 1169 | 1153 | 132 | 774 | 781 | 452 |

Among 1,153 eligible sources, 781 fail the literal byte test. All 781 agree
after excluding `span` and keys ending in `Span`. No changed SVG or second-pass
drift here. All generated comment markers and their following gap survive.
For the 452 single-document exports without a loss declaration, actual JSON
serialization, re-emission and compilation all preserve SVG. The other 701
had declared losses, multiple pages or no document and get no pass credit.
The reduced cases above are separate targeted probes.
