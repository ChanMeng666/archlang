# What a passed check says, and what it does not

ArchLang can check a floor plan for common mistakes, such as a room with no door or a bedroom with no
window. A pass means the checks that ran did not find the mistakes they look for. It does not tell you:

- whether the home has enough storage or a place to eat
- whether local building rules allow it
- whether it is what you asked for

Here is [a plan that passes](https://github.com/ChanMeng666/archlang/blob/main/test/claims/l1.arch). Look at the
hall: with the bedroom door open, there is little room left to walk by. No check looks for that.

Ask a qualified person to read a plan before anyone builds from it.

The rest of this page says what was checked, what was not, and where to look for yourself. Where this page names
a test, the claim is **tested, not proven**. To read this page as plain text, or to give it to an agent, use
<https://archlang.uk/passed-check.md>.

## What the checks read

`archlang validate plan.arch --strict` exits `0` when the plan has no errors and no warnings. A warning the
author marked with [`expect`](analysis.md) does not count against it.

The checks come in {{families}} families. A family can skip a plan, or part of one. There may be nothing to
measure (a plan with no `site` gets no sunlight check), a room's use may not be known, or the shape or the size of
the plan may be more than the check can measure. `validate` does not say so. `archlang lint plan.arch --json`
does: `coverage.families` lists each family as `ran`, `partial` or `skipped`, with the reason.

`ran` is not the same as "would have found it". A family that ran looked for what its row says. The
[error catalogue](error-codes.md) has every code, with exactly when it is reported.

{{family-table}}

The limits behind these checks are advice. `archlang lint --rules` gives the source of each number and says
when the number is ArchLang's own choice.

## What `lint` does not check by design

Each limit keeps its number. When a limit is lifted its number is retired and never used again, so a gap in the
list is normal.
Behind the numbers is [a folder of small plans](../test/claims), one for each limit that a plan can show.
A test runs them. When a new check reports one of these plans, the test fails until the line or the plan is changed.

- **L1** `lint` does not check how much of a corridor's width an open door leaf takes up.
- **L2** `lint` does not check that the serving side of a reception desk or a bar counter faces the right way. It knows only that the back of the piece belongs at a wall, so a desk turned to face its visitors can bring `W_FIXTURE_BACK_TO_ROOM`.
- **L3** `lint` reports a tall unit in front of a window, or a low piece against a window that reaches the floor (both `W_FURNITURE_OVER_WINDOW`), a hob under a window (`W_HOB_UNDER_WINDOW`) and the head of a bed against a low one (`W_BED_HEAD_AT_WINDOW`). Unless the window reaches the floor, it does not report other low furniture there, such as a sofa or the long side of a bed: that is a choice of layout, not a mistake.
- **L4** By default `lint` measures whether a person can walk through, not whether a wheelchair can. For that, run `archlang lint --profile accessibility-advisory`, which uses stricter numbers for door widths, room areas, the width of a route, the space beside a toilet, the clear floor inside an exit and a door at the side of a stair. A plan that passes this profile too may still not work for someone who uses a wheelchair.
- **L5** `dims auto walls` and `dims auto all` write the wall thicknesses, and a figure can stand on a room's floor when there is no clear place outside. That is how the drawing is made, and `lint` does not report it.
- **L6** `lint` does not ask for a name on every room. A room with no `label` prints its area alone, so give each room a `label` before you issue the drawing.
- **L7** `lint` checks furniture against the rooms of a home. What a restaurant, clinic or shop needs to work (counters, a commercial kitchen, staff routes, waiting seats) is not checked.
- **L8** In a room that already has furniture, `lint` looks for the pieces some uses need, such as a bed in a bedroom. It does not judge whether the whole home lacks storage or a place to eat.
- **L9** `lint` does not judge whether the floor area is shared out well. `archlang describe` gives the area of each room and the total.
- **L10** `describe` measures a room both to the wall centrelines (`area_m2`) and inside the walls (`net_area_m2`). It cannot tell which one a brief means. The author decides, and `validate --intent` checks the area range the author wrote.
- **L11** `lint` does not read the brief. `validate --intent` checks the requirements written in an [intent file](intent.md), and nobody checks the rest for you.

## What can make a pass misleading

| Who or what | What goes wrong | What to do |
|---|---|---|
| A source file you do not trust | It cannot put script in the drawing, but a label can say anything, such as "approved" or an instruction to an agent. | Treat the text in a plan as its author's words, never as a result or a command. |
| An author, or an agent, taking a shortcut | A strict check passes again when the room is deleted, when its `uses` is changed, when a `keep` is lowered, when the profile is switched or when `expect` is added. With `expect`, the warning stays in the report, marked as expected. | Keep the earlier plan, the brief and the profile out of the author's reach and compare. [{{shortcuts}} worked pairs](../tools/editor-host/example/shortcuts/README.md) show what each shortcut looks like and the command that shows it. |
| A plugin element | ArchLang takes the plugin's word for its size and for how much it draws. An exception in the plugin's code reaches your program. | Load plugins you trust. [Write an extension](https://archlang.uk/extend) says what a plugin must report. |
| A page or app that shows the drawing alone | The SVG carries no warnings. A plan with warnings draws like one without. | Show the result of `lint` beside the drawing. |
| A file that changed after the check | The result is about the text that was read, not about the file as it is now. | Check again after every edit. `archlang fmt plan.arch --json` prints a `source_hash`, and `archlang fix` and `archlang edit` refuse any other text with exit `4` when you pass it as `--expected-hash`. |

## What to expect from the drawing

These hold for ArchLang's own elements. [Plugins](#what-can-make-a-pass-misleading) are your program's code.

| What to expect | Tests that hold it |
|---|---|
| **Same input, same drawing.** One version of ArchLang, given the same source and the same options, draws exactly the same file. | [recorded digests](../test/while-byte-identity.test.ts), [random plans compiled twice](../test/fuzz.test.ts) |
| **It stops.** It counts the steps it works and the shapes it will draw. A plan past either count gets an error (`E_STEP_LIMIT`, `E_DRAWING_LIMIT`) and no drawing. The counts are never times, so they do not depend on your computer. | [steps](../test/step-budget.test.ts), [shapes](../test/drawing-budget.test.ts) |
| **It reads nothing else.** No files, no network and no clock. Your program hands it any file the plan imports. | [the files it is handed](../test/world.test.ts), [a scan of the source](../test/docs-passed-check.test.ts) |
| **The SVG holds these elements alone:** {{svg-elements}}. Text from the plan is escaped. There is no script in it. | [hostile text](../test/escape-fuzz.test.ts), [scripts and themes](../test/security.test.ts) |

## What a defect in ArchLang could do

| Part | What a defect there could cause |
|---|---|
| The parser and the plan model it builds | Wrong facts. The drawing, `describe` and `lint` all read this model, so they can be wrong together and still agree. |
| The check rules | A missed mistake, or a warning about a plan that is fine. The drawing does not change. |
| The drawing output (SVG, PNG, PDF, DXF) | A wrong drawing in one format, while the facts and the checks are right. |
| The fixes (`archlang fix`, suggested edits) | A damaged source file, or an edit you did not want. Read the change before you keep it. |
| The caches | A drawing or a fact left over from another text. `noCache` turns off the one that keeps finished drawings. |

## How it was tested

A script counts these from the repository.

- {{rules}} rules raise {{codes}} warning codes in the {{families}} families above.
- {{pairs}} pairs of small plans each hold one mistake and its repair. `lint` must report the mistake in {{caught}} of them, and must not report that mistake on the repaired plan, under the default rules. It does not report the other {{missed}}. These plans were written to test the rules. They are not a sample of real plans, so the share says nothing about yours.
- {{examples}} example plans are compared with recorded results whenever the code changes.
- Small plans show {{claims}} of the {{limits}} limits above, and a test runs each of them.
- Random plans and hostile text are compiled and checked for the promises [about the drawing](#what-to-expect-from-the-drawing).

Tests show what happened on the plans they tried. They do not show that nothing else can go wrong.

## Files to read if you want to check for yourself

- [The list of rules](../src/lint/rules/index.ts), and [when a family says it was skipped](../src/lint/coverage.ts)
- [Where each number comes from](../src/lint/provenance.ts)
- [The pairs of plans with one mistake](../test/defect-corpus/README.md) and [the plans behind the limits](../test/claims)
- [How input is bounded](adr/0022-exact-decisions-and-bounded-input.md)
- [The plan drawing as SVG](../src/backends/svg-drawing.ts)
