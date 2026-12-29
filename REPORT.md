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
