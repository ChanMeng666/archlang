# editor-host

A minimal host for an editor that embeds ArchLang: a document whose source the author keeps
changing, a drawing beside it, and a check. The host has three questions to answer for each
revision, and it must not answer them wrong: **can it be drawn**, **did the check finish**, and
**what is left to handle**. `host.mjs` answers them from the public `compile()` and `lint()` alone,
and keeps each revision's source, compile, drawing and check results together. The design case it
follows is [editing a door in a document](../../docs/plans/product-roadmap/design/agent-design.md#editor-host).

For edits across processes, see [handing over a draft](#handing-a-draft-to-a-second-process)
and [keeping a confirmed door width when the partition moves](#keeping-a-confirmed-door-width).
For two plans that draw the same and part at the next edit, see [interchange](interchange/README.md).
To hold a draft made from somebody's sheet against that sheet, see [is this draft really that sheet?](interchange/README.md#is-this-draft-really-that-sheet)
To send a drawing with the sources you cleared, see [send the sources along](interchange/README.md#send-the-sources-along).

To check a changed plan in a project of your own, with four files to copy and no code to write, see
[was only the agreed change made?](example/projects/README.md)

For what goes with the drawing once a draft is chosen, see [delivery](delivery/README.md).

Written against this repository's source after `@chanmeng666/archlang` 1.74.1; `host.mjs` uses only
`compile()` and `lint()`. Copy `host.mjs` into your own project and install the package beside it:

```sh
npm install @chanmeng666/archlang
node host.mjs example/1-valid.arch example/2-unclosed.arch example/3-empty.arch example/4-notes.arch
node host.mjs --no-check example/1-valid.arch
node host.mjs --locale zh example/names/habitacion.arch
```

Each file is the next revision of one document. The command prints one line per revision and exits
0 only when the last one is `clean`. What it prints is in `example/session.txt` and
`example/session-no-check.txt`.

## The four states

| State | When | What the editor shows |
|---|---|---|
| `cannot-draw` | `compile()` returned an error, or no SVG | The last drawing, marked with the revision it came from, as a reference only. The new source stays in the editor to copy out |
| `unchecked` | Drawn, but the check did not run: none is available, or it failed part way | The drawing; no pass |
| `needs-attention` | Drawn and checked, and the compiler or the check returned a diagnostic | The drawing, and each diagnostic's code, UTF-16 span, storey and file |
| `clean` | Drawn and checked, and neither returned anything | The drawing |

The state is read from each diagnostic's `severity` and from whether a step ran, never from a
message's words: messages are prose and change between releases. The host keeps each diagnostic
whole, as returned. Its list of what to handle names the `code`, `severity`, UTF-16 `span`, `level`
(a multi-storey plan reports a shared problem once per storey) and `file` (set when the span is in
an imported file, not in the editor's buffer: never paint it over the editor's text).

**`clean` means `lint()` returned nothing, not that every rule applied.** A rule about bedrooms
judges only a room whose use is known. A room whose label names no use, and that writes no `uses`,
is outside those rules, and `lint()` says nothing about it (see the name table below). `lint()`
does not report what it skipped; `lintWithCoverage()` does, but this example keeps to `compile()`
and `lint()`.

## Traps this host avoids

- **`lint()` returns `[]` for a plan that does not resolve.** It checked nothing, so that empty
  list is not a pass. The host does not run the check on a revision that cannot be drawn, and
  records `check.ran: false`, `diagnostics: null`, never `[]`.
- **A door without a host wall can appear in both reports.** The host keeps both reports intact.
  Its list of what to handle takes `W_DOOR_OFF_WALL` from the compiler so each door appears once.
- **An empty plan draws.** `plan "x" {}` compiles with `W_EMPTY_PLAN` and `lint()` returns `[]`.
  The compile warning stays in the list of what to handle; the check's empty list does not erase
  it. An empty file cannot be drawn (`E_PARSE`), and it keeps its `W_EMPTY_PLAN` too.
- **A stale drawing is not the new draft.** When a revision cannot be drawn, `viewOf()` still
  returns the last drawing, with `fromRevision` and `current: false`, so the screen can say so.
- **Nothing throws a draft away.** A broken or empty source, a check that throws, or a `compile`
  the host passes in that throws, each give a record with the source kept as it was typed. (The
  command itself still fails on a file it cannot read, or a package that does not load.)

## A room with no window, under different names

The check reads a room's use from its label when the plan does not say it with `uses`. Only the
name changes in `example/names/`; the room has no window in all four.

| File | Label | What `lint()` returns |
|---|---|---|
| `room.arch` | `Room` | nothing: no use is read from the name |
| `habitacion.arch` | `Habitación` | `W_BEDROOM_NO_WINDOW` and `W_ALIAS_MATCH`: read as a bedroom, and flagged as a guess |
| `estancia.arch` | `Estancia` | nothing: no use is read from the name |
| `estancia-uses-bedroom.arch` | `Estancia`, `uses bedroom` | `W_BEDROOM_NO_WINDOW` only |

The host shows the difference as returned. `Room` and `Estancia` read `clean` because no rule
about bedrooms looked at them, not because the room passed one. The use guessed for `Habitación`
is kept: `W_ALIAS_MATCH` carries a fix that writes `uses bedroom`. To get the same answer for every
name, the author writes the use; the host does not hide the bedroom warnings to make the rows
agree.
Switching the host's own language (`--locale`) changes only its state words: the source, the codes,
the spans and the state are the same in every language.

## When a passing draft drops a requirement

[Compare ten shortcut drafts](example/shortcuts/README.md) that pass strict validation with
their originals. Each pair includes a command that shows what the pass missed or what changed.
Two more examples show how `impact` distinguishes a softer grade from a lower minimum.

## Changing one door's width

`edit.mjs` adds one narrow edit to the same host: set one number, see what it reaches, then cancel,
confirm or take it back. It uses the public `applyLetOverride()` to make the candidate and
`impact()` to compare it with the original, and `host.mjs`'s `runRevision()` to draw each side.

```sh
node edit.mjs --set front_w=1000 --target d_front --protect d_inner example/doors/independent.arch
```

The command previews each file and never writes; `example/doors/session.txt` is what it prints for
the six files there. Writing is `openEditor(store)`'s, over a store the host owns
(`{ read(), write(text) }`): `preview(request)`, `view("original" | "candidate")`, `cancel()`,
`confirm()` and `revert()`. Only `confirm()` and `revert()` write, once each.

**What it can write.** One door's width, set by one top-level `let` whose value is one numeric
literal, which that door alone reads. The door changes by its width only: `impact()` calls it a
resize, its `describe()` row keeps every other field, and its drawn opening widens by the same
amount at both jambs, so it does not move. The jambs are read off the opening's shape (the scene
node `compile(…, { annotate: true })` tags with the door's id as its primary shape): on a straight
wall it is a rectangle whose two short edges are the jambs, measured along the wall, not its
bounding box. `impact()` calls a door whose position reads the width (`at (600 + front_w / 2)
from start`) a resize all the same; the jambs tell it apart. Every protected element is checked by
`impact()`'s lock and unchanged; nothing else changes or holds still; no `keep` that held breaks,
none that still holds names the door, and none appears or vanishes; and neither `impact()` nor the candidate's own compile and check report
anything new. The source then differs from the original only in that number.

**How it finds the number.** `applyLetOverride()` returns the new text and the old and new value,
but no offset. The host compares the original and the candidate: their common start and common end
bound a window, and only the placements of the old value that this window allows are tried, each
checked against both whole texts. A placement that is not unique is refused. The old and the new
value must hold no blank and no comment (the override's own check lets a comment through, since
the lexer drops it), and the override must take the old value back as a numeric literal, giving
the original byte for byte. In `example/doors/independent.arch`, the first of two 900 mm doors
becomes 1000 mm and the second stays 900 mm, in LF or CRLF; a Chinese comment and the same number
in other text stand ahead of the parameter, so a search for the first `900` would edit a comment.

**What it will not write**, and why (`REASONS` in `edit.mjs`, read from codes, ids and grades,
never from a message's words). Each leaves the document untouched:

- `shared.arch`, where both doors read `front_w`: `also-changes d_inner`, and
  `protected-changed d_inner` when it is protected.
- `reassigned.arch`, a name that is not a top-level `let`, or a value that is not a number:
  `not-a-parameter`, with `applyLetOverride()`'s `E_SET_OVERRIDE`.
- The value the parameter already has: `no-change`.
- `comment-in-value.arch` (a comment between `=` and the number), an expression (`2 * 450`,
  `2*450`), or a new value given with a comment (`1000 # x`): `not-only-the-number`.
- A width the wall cannot take (`4000`): `candidate-cannot-draw` and `new-diagnostics`, with
  `E_OPENING_NIB`.
- `kept-equal.arch` (`keep equal width d_front d_inner`): `keep-broken`, and for a hard keep also
  `new-findings W_KEEP_VIOLATED`. A soft or advisory keep is refused too: `impact()` reports a
  broken keep under `keeps`, not under `diagnostics`. A keep that still holds but names the door
  is `keep-touched`. A keep broken before and after is `keep-still-broken` when what it misses by
  moved (`describe()`'s per-target `residuals`): with `d_back` 1400 wide and
  `keep equal width d_inner d_front d_back soft`, `front_w` 1000 takes `d_front` off it too, while
  `impact()`, which keys a broken keep by its largest residual (500 mm at `d_back` both times),
  counts it unchanged.
- An element that reads the parameter but holds still (a window `max(front_w, 1200)` wide):
  `scope-unproven`. So is a plan so large that `impact()` left out what some element depends on
  (`unknown`, `contacts_omitted`): one that should have followed may be there.
- A grid axis that reads the parameter: `also-changes`, with the axis's label.
- A parameter read anywhere else besides the door's width, such as the site boundary or a
  demolished wall (in a component too): `scope-unproven` too. `impact()` has no row for these, so
  when nothing else blocked the edit the host counts the reads in the plan's parsed form and wants
  exactly one. The same door's `head` changes its `describe()` row, so it gets `not-a-door-width`
  first; a position that reads the width gets `door-moved`, and a `keep` inside an `if` that reads
  it `keep-added-or-removed`.
- A door in a component that takes the width as an argument (`front(front_w)`): `scope-unproven`,
  since the parameter is read at the call, not in the door's width. A door whose width names the
  top-level parameter itself can be written, inside a component too. A door with no `id` is refused
  under the id `describe()` gives it (`door_1`): `scope-unproven`. Write an `id` on it first.
- A parameter the target does not read: `target-unchanged`. A target that is not a door, or that
  changes other than by its width: `not-a-door-width` (`fields` names a `describe()` field that
  moved, such as a `between` door's `centreline_at`). A door that moves as it widens:
  `door-moved`. A door on a curved wall, whose opening is the cut's annular sector with no two
  straight jambs to measure: `door-shape-unread`, so whether it moved is not known.
- A `keep` inside an `if` that reads the parameter, so the edit adds or removes it:
  `keep-added-or-removed`.
- A request with no target, a target that is also protected, or a `protect` that is not a list of
  ids: `request`.
- An original that does not draw: `original-cannot-draw`. `two-storey.arch`: `multi-storey`.
- The document changed after the preview, even with the same widths, or after the confirm:
  `stale`, and the later text stays.

**View-only plans.** A plan the host can draw but not write in is still shown: one that has two or
more `level` blocks (from the storeys above the lowest, in `other_storeys`, this host lists only rooms
whose net area alone changed, so it would not show that the upper door reads the same parameter), one whose door width is not a top-level numeric `let`, or one where the
number cannot be replaced alone. This is an example of one narrow edit, not an editor for the
whole language.

**Getting the original back.** Every preview keeps the original verbatim (`preview.original`, and
the `original` side of `view()`). After a confirm, `revert()` writes it back byte for byte, from
the editor's own copy (not the object `confirm()` returned, which the host may change), but only
while the document still holds what the confirm wrote; if it has changed since, `revert()` writes
nothing and returns the original to copy out. A missing or malformed preview or commit is refused
(`nothing-to-confirm`, `nothing-to-revert`), never thrown.

## What an edit does to the diagnostics

Before a confirm, every preview with a candidate carries `preview.diagnostics`, the list
`changes.mjs` makes (`diagnosticList(original, candidate)`; `presentDiagnostics()` gives its lines,
and `node edit.mjs --list …` prints them under each file; `example/changes/session.txt`). It
pairs nothing itself: its entries are `impact()`'s own `diagnostics`, and what is unchecked is
each draft's own `lintWithCoverage()` coverage.

- **New**: `impact()`'s `broke`, each in the candidate draft, with the object (room, door, …) it
  names and its storey.
- **Fixed**: `impact()`'s `healed`, each in the original draft.
- **Unchanged**: a count only. `impact()` reports how many, not which, so no code is listed.
- **Unchecked**: per draft, the rule families that did not fully run and why, and the rooms with
  no use.

In `example/changes/two-bedrooms.arch`, moving the window from Bedroom A to Bedroom B lists
`W_BEDROOM_NO_WINDOW` once as new (Bedroom A, in the candidate) and once as fixed (Bedroom B, in
the original). Both drafts hold the same codes the same number of times, so a count by code would
see nothing; the list does not net them out.

When the list cannot say that much, it says why (`NOTES` in `changes.mjs`), keeps both drafts'
compile and check results as returned (`raw`), and lists nothing as new, fixed or unchanged
(`null`, never an empty list). The preview is then refused (`diagnostics-not-compared`): an empty
list is never a pass.

- `not-resolved`: a draft does not parse or resolve (a width the wall cannot take).
- `out-of-range`: a draft's compile files `E_OUT_OF_RANGE` (`RANGE_CODES`; `cause` is the code):
  a coordinate, length or setting outside the modelling range was refused, a value and not a
  count or a cap that stopped the check part way. (`E_RULESET_VALUE` is `lint()`'s, and its check
  reports no coverage: `coverage-missing`. `E_INPUT_TOO_LARGE` and `E_RATE_LIMITED` are a hosted
  server's and never reach a compile.)
- `check-skipped`: a draft's check did not run. `check-truncated`: it threw or returned no list
  (`cause: "failed"`); its coverage files a skip that is not one of `PLAN_SKIPS` (what the plan
  lacks: no site, no use, one storey, no entrance); or its compile files a code of the
  catalogue's limits family other than `RANGE_CODES` (`LIMIT_CODES`: `W_DIAGNOSTIC_LIMIT`,
  `W_LABEL_LIMIT`, the other `E_*` limits; `cause` is the code). Every other skip is a count or a cap that cut a rule family short
  (`annotation-budget`, `stair-budget`, `enclosure-budget`, …), or a rule passing over one
  element it does not measure (`curved-window-host`, `curved-wc-wall`, `curved-landing-wall`,
  `unsupported-host-geometry`, `curved-approach`, `wide-wc-pan`, `no-roof-plane`, `roof-junction`,
  `curved-opening-host`, `curved-room-under-roof`, `overlapping-roofs`, `stair-roof-unclear`, `roof-outline`, `curved-front-wall`, `unsized-column`, `landing-door`,
  `roof-not-carried`); `cause` names it, with its `family`. Those last
  are filed once per storey, so a window that moves onto a curved wall beside another leaves the
  coverage as it was, and the tall unit it no longer stands over would read as fixed. The
  package exports its skip reasons as a type only, so the host cannot read the list: a reason
  added later counts as a cut, which refuses an edit rather than passing one.
- `coverage-missing`: a draft's check ran but reported no coverage (a plain `lint()`,
  `cause: "none"`) or coverage the host cannot read (`cause: "malformed"`).
- `rules-differ`: the drafts' checks carry different rule labels, or a label other than
  `"default"`, the one `impact()` compares with (a host that kept the original's result from an
  older release). It compares labels only: no ruleset version or digest is exposed, so a check
  labelled `"default"` is taken at its word.
- `coverage-changed`: the drafts' checks skipped different things, so a finding that came or went
  may be a rule that stopped or started judging. With the front door switched off by an `if`, the
  candidate has no way in, the privacy rules skip it (`no-entrance`), and `W_ROOM_VIA_PRIVATE` at
  Bedroom B goes: that is not listed as fixed.
- `finding-changed`: both drafts hold a finding under one code at one object, and its text differs.
  `impact()` pairs by code and object, so a door that already swung into a chair and now swings
  further into it would read as unchanged. The host does not judge which text is worse; it refuses.
- `fixed-or-skipped`: a finding is gone, and the candidate's check skipped rooms (`no-uses`,
  `non-rectangular-room`, `no-kitchen-fixtures`, …). The coverage names such a room once however many
  objects stand in it, so a WC moved into an L-shaped bathroom that already holds one leaves the
  coverage as it was, and `W_FIXTURE_BACK_TO_ROOM` goes because nothing judged it there. The package
  does not export which rule family a code belongs to, so a skip in any family counts. The one
  exception is an edit the preview has shown to change one door's width in place and nothing else:
  it carries nothing into another room, so what it cures is listed as fixed.
- `unpairable`: a diagnostic cannot be tied to one object. `shared-statement`: its innermost
  statement makes several elements, read over the same elements `impact()` names diagnostics by
  (`resolvePlan()`'s, walls included): `example/changes/row.arch`, two bedrooms from one `for`,
  and `example/changes/partitions.arch`, two partitions from one `for`, one of which stops 80 mm
  short of the shell (`W_WALL_END_SHORT`). The list reads spans alone, which both copies share, and
  refuses; `impact()` itself knows the copy each finding was raised on (RM2.3). The walls of `walls from rooms` share their
  statement too. `same-span`: its draft returns it twice at one span. `renumbered`: an id the
  resolver assigned names a different statement in each draft (read from the statement's text):
  `room_3` moves to another room when a room written ahead of it appears or goes, and
  `impact()`, which pairs by id, would list the same warning as fixed on one id and new on
  another. An id written in its statement (`id=bed_b`) is the author's, so a change to that
  statement's own text is not a renumbering; but one id written in both branches of an `if` moves
  to the other statement when the edit flips the branch, with a warning that reads the same, so a
  written id is read from where its statements stand, carried across the edit: each one outside
  the edited text must stand where a statement with that id stands in the other draft.
  A finding is tied to its object as `impact()` names it: an opening `open between a and b`
  derives is `opening between a and b`, not its resolved id `a|b:open`. `no-element`: a diagnostic with no span
  (`W_NO_ENTRANCE`); it is still listed, with no object, and the list still stands.

**What the list does not see.** It pairs nothing itself, so what `impact()` keys as the same is
the same here unless its text differs. A finding that changes without its text changing is counted
as unchanged. Since RM-D332 a second chair moved into a door's swing is not such a case:
`W_SWING_OBSTRUCTED` names every piece the leaf meets, so its text changes and the list gives
`finding-changed`, as it does for any change of text, a piece leaving the swing included. A `double`
door's warning still names only the pieces of its first obstructed leaf, so a piece moved into the
other leaf's swing reads as unchanged. So does a finding with no span that moved, which `impact()`
pairs by code alone (cards RM9.215, RM9.283 and RM2.3).

**Across storeys** (`example/changes/shaft.arch`, card RM2.3). Moving the ground floor's flight of
a stair that runs through two storeys changes the stair on the lowest storey alone, the only one whose
changes this host lists, but every warning it raises is filed on the upper storey's copy:
`W_SHAFT_FOOTPRINT_MISMATCH`, `W_STAIR_NO_LANDING` (twice, at one span) and `W_STAIR_NO_VOID`, all
on level 2. The list refuses it (`same-span`), and a warning on level 2 cannot be traced to the
level 1 statement that caused it; the host does not try. Such a plan is view-only in `edit.mjs`
(`multi-storey`) anyway.

**Keeps** are listed apart (`keeps`): `impact()` takes a broken hard keep's `W_KEEP_VIOLATED` out
of its diagnostics once both sides resolve, and a soft or advisory keep is never a diagnostic, so
the list names each keep that broke or healed, or that the edit makes appear or vanish, with the
draft it stands in (`kept-equal.arch`: `keep broken, in the candidate: equal width d_front
d_inner`).

A check is `{ rules, run(source) }` per draft (`previewEdit(source, request, { checks })`,
`openEditor(store, { checks })`); absent, it is the package's `lintWithCoverage()`; `null` means
none.

## Moving a shared wall

From the repository root, after `npm run build`, run

```sh
node tools/editor-host/shared-wall.mjs
```

The plan is made up. The command runs offline and writes nothing. It tries 23 positions
for the wall between the living room and the study. The entrance and both windows stay
fixed. The inner door moves with the wall. All lengths are in millimetres.

The drawing starts at x = 4300. It asks for shorter clear spans of at least 3800 and
3300. The new request raises the study minimum to 3650. Measure between wall faces.
At the start the study is 3700 wide on centrelines but has just 3550 clear.

`run()` keeps the request, original text, candidate texts and results apart.
`applyLetOverride()` changes one number in a copy. Each copy goes through `compile()`.
`impact()` checks the three locks and reports a newly disconnected room.
`describe()` shows which rooms the inner door joins. Its `keep min clear` rows
give the measured spans. Subtracting each signed margin recovers the limit in that
drawing. The host checks for changed or missing limits.

`validateIntent()` measures the new minimums between wall faces
(`roomDimensions[].clearSpanMm`), and the host compares those readings with the request
it kept. For comparison it also checks the same numbers on centrelines (`widthMm`). Together
with the drawing's own limits that leaves nine positions. Six meet the request.
The study falls short at 4250, 4300 and 4350. Each rejected row shows why.
A missing reading gets “not checked”. A room open on a side has none, and neither has one with
a wall the reading leaves out: a wall that stops inside the room, a curved wall or a slanted one.
A deleted or repeated limit gets no reading either. Nor does a request for a particular clear
direction, because a shorter side gives no direction.

The check does not limit what else a candidate changes. A change that moves a reading, such
as a thicker partition, is judged by that reading. One that leaves every reading, limit and lock
as it was, such as a new label, gets through. Of the new lint warnings the check
refuses just a disconnected room.

`by-hand.mjs` works from lengths alone. Each room loses half an outside wall and
half the partition. Here the shorter sides are horizontal, so the living room has
x − 150 clear and the study has 7850 − x. The command compares both readings and
both decisions at every position. It picks no winner.

`test/tools-editor-host-shared-wall.test.ts` also changes the width and wall thicknesses.
It tries a lower, softer, repeated or deleted limit, a moved entrance, a missing or moved inner
door, a missing outside wall and an extra wall, one at a time. These files stay in the repository, outside the npm package.

## Who may use a draft

After the build, run this from the repository root.

```sh
node tools/editor-host/grant.mjs
```

Three hosts try the same wall position in memory. One may try it and stop.
One may use it as the next draft. One needs a yes for each draft.
None may write the file or send anything. The example does neither.

`openGrant()` keeps a copy of the original and the terms. This example writes
the goal, suggestions, preference and scope in the function, each with who
supplied it. The caller sets the try count, the expiry and the separate
rights to try, choose and write. It can also pass other `limits`. Without
them the grant keeps the shared-wall request.
`decide(grant, original, draft, now)` takes time from the caller.
Each trial counts, including a repeat or a failed check.
The host can use `approve(original, draft)` to record a yes before a trial.
It covers those exact source texts and import tables. It gives no extra write right.
Just the last yes is kept, and the next `decide()` after it counts as a try.
An answer that checked a draft returns that text as `draft`. Use that text, not the
object the candidate came in.
A grant checked in the same process is a convention between honest parts.
It is not a security boundary.

This host accepts just a change to the number in `wall_x`.
It checks the rooms, partition and inner door against the original.
It checks thickness even when a wall moves. A move of less than 10 mm is judged like
any other. It replays the edit to catch extra text. Drawing comments and tool input cannot grant permission.

Each side supplies its own `source` and optional in-memory `imports`.
The host compares the files actually read. A changed import is out of scope.
Even with unchanged imports the shared-wall check cannot read them.
That gives `unknown`, as does a failed compile, a missing import or an
object the host cannot pair, a plan of two storeys, a limit that is not there exactly
once and a span it cannot measure. A draft that throws when it is read is `unknown`
too, and counts as a try. The host keeps the differences it can read.
An unknown result cannot become the next draft.

## Handing a draft to a second process

After the build, run this from the repository root.

```sh
node tools/editor-host/handoff.mjs
```

The first process moves the wall to x = 3950 and hands the draft over. The second starts with
none of the host's own variables and no history. (Windows adds a few of its own, such as
`PATH` and `TEMP`.) It gets one package on a pipe, measures the draft again
and makes the next edit: living at least 3950, study at least 3650, the wall moved as little
as possible. It answers x = 4100, which is 150 mm right of the draft it got and 200 mm left of
the first drawing. The command also hands over the wrong draft, and the second process refuses it.

`pack()` holds both sources with their imports, the kept request, the next task, the tool
version, the units, the storey, the measured spans and a list of what was not checked.
`order()` is what the host recorded itself: the versions and a SHA-256 of each part.
Send the two by different routes. A package that swaps the draft everywhere agrees with
itself, and just the order shows it. If the host records the wrong draft too, nothing here finds it.

`receive(text, order, { installed, permit })` answers for the package it read:

| What is wrong | Answer |
|---|---|
| A different package format | `refused` (`wrong-format`) before checking the fields specific to this version |
| Another parent draft, original, import, request, next task, unit, storey or tool version | `refused`, with the part named (`wrong-parent`, `wrong-import`, …) |
| A part missing on either side, or a picture where the source should be | `unknown` (`missing`). Nothing is rebuilt from a preview |
| A limit or position that is null, not a number or not a length, even when both sides agree on it | `unknown` (`missing` or `malformed`), with the field named |
| Text that is not a package, or one nested too deep | `unknown` (`unreadable`) |
| Any field it does not know, such as a permission | `refused` (`unexpected-field`) |
| The draft no longer meets the kept request, or reads differently from the package | `parent-does-not-hold` or `reading-differs` |
| A next task that asks for less than the kept request | `refused` (`request-lowered`) |
| A preference it does not know | `unknown` (`unknown-preference`) |
| Rooms that do not share exactly one upright wall line | `unknown` (`wall-not-measured`) |

Permission is never handed over. The second process has what its own host gives it in `permit`.
With no permit the new draft is `try-only`, whatever the first process was allowed to do.
A permit without an expiry or a time allows nothing, and neither does one with a field it does
not know. For one call to `receive`, `tries` must cover every position in the search, including
those that fail the limits. Checking the parent and checking the chosen draft use separate
grants and cost no extra positions. One position needs one try. If a positive allowance falls
short, `tries-exhausted` gives the number of `positions` requested and the `tries` allowed.
A refusal shows no draft.

The two distances come from the measured wall, so `wall_x` may be written 3950, 395cm or 3.95m.

When several positions are left, the answer is `unknown` with all of them: `no-preference` if the
task names none, `tie` if two are equally near. If the task allows a person to take over (`takeover: true`) it is
`person-decides`. Either way both sources come back in `recover`, and no draft is picked.
`handTo()` starts the second process. If that gives no answer, the answer is `unknown` (`no-answer`),
also when it ends well and prints nothing, or nothing `handTo()` can read.
If it exits with a nonzero code, `reason.found` reports that exit even when the pipe closes early.

This is the shared-wall example and nothing wider: one storey, no imported files in the
measuring (an unchanged import gives `unknown`), one number to change. The draft handed over
must be one such change away from the original. The digests show a mix-up.
They are not a signature.

## Keeping a confirmed door width

After the build, run this from the repository root.

```sh
node tools/editor-host/continuation.mjs
```

In the [one-millimetre example](../../docs/plans/product-roadmap/design/agent-continuation.md#latest-width),
the author first accepted the partition at x = 5000 mm, then widened `inside` from 900 to
1049 mm. The next job is to move the partition and that door back to x = 4500 mm.
Only the number in `let split` may change.

The command starts a fresh process for each delivery and prints one JSON object.
Each result has an `answer`, the `checks` that ran and the exact source to edit `next`.

| Delivery | What the receiver finds | Next source |
|---|---|---|
| `good` | `next-draft`. The door moves 500 mm west, still joins the bedroom and living room, opens into the bedroom and measures 1049 mm across | The 4500 draft |
| `rollback` | `refused`. The locks on `entry` and `east` pass, but `after.inside.widthMm` measures 900 | The 5000 draft with the wider door |
| `stale` | `refused` with `wrong-parent`. The old order matches the old 900 mm parent. The host holds a newer one | The same 5000 draft with the wider door |

`review(readHost, delivery)` gets the current `source`, `order` and time (`now`) from the host.
The order carries the parent digest, original request, confirmed nominal width, allowed move and
expiry. The receiver gets the host's order and time separately from the returned order and the
two sources on the pipe. The host reads again before adopting the checked text. A changed
parent, even one extra newline, changed terms or an expired order leave the host's current text
in `next`. A refusal names the field in `reason.field`. Nothing writes a file or grants permission.

The receiver has 60 seconds to reply. A timeout, a nonzero exit, or empty or unreadable
output gives `refused` with `no-answer` and keeps the current source in `next`.
`reason.found` reports the error (such as `ETIMEDOUT`), exit code, signal or output problem.
`reason.stderr` carries the receiver's error output.

A lock on the whole of `inside` would reject the move itself. Instead the receiver reads the
partition and door centres from `resolvePlan()`, the connection from `describe()` and the open
leaf from `doorSwing()`. It checks which of these two rectangular rooms lies west of the wall.
An unreadable swing or a missing requirement stops the move. The width is nominal. The bedroom
still has no window (`W_BEDROOM_NO_WINDOW`).

This covers one pair of rooms on a 1 mm grid, with no level blocks or imports. The receiver
checks at most 65536 UTF-16 code units per source. The example keeps all three trials in memory.
`test/tools-editor-host-continuation.test.ts` runs the receivers against a temporary package
built from the source and checks the whole-door lock separately.

## Why a wall move failed

After `npm run build`, run

```sh
node tools/editor-host/wall-move.mjs
```

Add `--json` for the full report. The plan is the two-room one from the
[10 mm grid example](../../docs/plans/product-roadmap/design/agent-continuation.md#grid), with the
partition at x = 5000 mm. The south door `entry` and the window `east` must stay where they are.

| Requested | Landed | Answer |
|---|---|---|
| 8400 | 8400 | Everything checked holds |
| 8405 | 8410 | Grid rounding. The wall lands 5 mm past the request and carries `entry` and `east` 10 mm east, so both locks fail |
| 8410, 9000 | not checked | `entry` does not fit (`E_OPENING_NIB`). The printed message says whether a jamb is too short or the opening runs past its wall. Nothing was drawn, so the locks never ran |
| 9000, with `entry` written at a fixed point | 9000 | `entry` has not moved, but it now joins the outside to the bedroom |

Each check has one of three results: `holds`, `changed` or `not checked`. A refused draft has no
positions, so its openings, locks and warnings are `not checked`. That is never counted as a pass
or as a broken lock. `causes` lists every reason found, and one row can have several.

`changeTable(readHost, candidates)` takes the host's `source` and `order`. The order names the
number that may change, the wall (by the two rooms it separates), the openings that stay put, the
rooms each opening serves and the entrance. `sense` is `-1` when a larger number moves the wall
towards a smaller coordinate, as in a mirrored plan. `next` is the host's own draft unless
`accept` in the order names that exact change **and** all its checks hold. The order of the
candidates makes no difference, and a grant that fails never falls back to the nearest fit.

To split a movement between the edit and the grid, the table draws one position nearby that
needs no rounding and scales the movement from there. This assumes the position follows the
number in a straight line. Without such a neighbour `gridMm` is `not checked`. The grid is blamed
for at most half its size on the wall, and one whole grid on an opening, which stands on two rounded
lengths. This is read from where the wall stands, since a rounded `at` gives no warning. A wall
further off reads `wall-off-request`. A jump smaller than that, from an `if` in the
plan, can still pass for rounding. A host draft whose wall is already rounded is refused
(`rounded-parent`).

For each opening the table also measures both ends against the wall that hosts it. A door whose
centre touches a wall can still stick out past the corner. An entrance must keep its rooms, stand
whole on its wall and lead outside. Any new compiler or lint warning stops a row from being ready.
So does a `keep` that breaks, appears or goes, or one whose grade or limit was edited. One that
starts to hold as written does not.
When the two drafts' warnings cannot be paired, for example after a door's own line is rewritten
inside a component, `warnings` is `not checked` and its `notes` say why.

`tradeOffs(readHost, target, options)` checks several ways out against one wanted position, with
the search from [candidate-comparison](../candidate-comparison/README.md). On a 1 mm grid, with
the wall wanted at 9000:

| Way out | Gives up | Still unmet |
|---|---|---|
| Stop the wall at 8400 | the wall's position | nothing |
| Move `entry` to 9600 | the entrance's position | the lock on `entry` |
| Put the wall at 9600, with `entry` in the bedroom | the wall's position and the entrance's rooms | the lock on `entry`, the entrance, `W_ENTRANCE_INTO_PRIVATE` |

`restores` says whether undoing the change gives back the host's text exactly. None of these is
granted, even when it draws. A fix the compiler suggests for an opening that does not fit is applied and
judged the same way, under `suggested`. 8400 is the last position that fits for this door width,
grid, wall thickness and way of measuring. A 966 mm door on a 1 mm grid fits up to 8367.

The checks are in `wall-check.mjs`, which needs only the package, `changes.mjs` and `digest.mjs`. The
number may also be a length with a unit, such as `4.5m` or `14ft6in`.

This covers one storey and one straight wall made by `walls from rooms`. It does not list changes
to rooms or furniture. An opening on a curved wall has its ends `not checked`. `LIMITS` holds the
most candidates, openings and edits it takes. `test/tools-editor-host-wall-move.test.ts` repeats
the four positions and the ways out with the plan turned, mirrored and written backwards.

## Widening a room whose width is an expression

After `npm run build`, run

```sh
node tools/editor-host/parameter-edit.mjs
```

Add `--json` for the full report. The bedroom is written `size (split - 100) x 7800`. Asked for
4900 mm, `edit()` answers `expression`, since the width is not one number it can replace. The host
can allow a change to `split` instead.

| Run | What `edit()` says | Answer |
|---|---|---|
| `notGranted` | `expression` | `parameter-not-granted`. It names `split` as the number the width reads |
| `widened` | `expression` | `split` goes from 4500 to 5000. 3.80 m² of net floor passes from the living room to the bedroom. The comments and `W_BEDROOM_NO_WINDOW` stay |
| `conflict` | `expression` | 9000 leaves no room for the entrance (`E_OPENING_NIB`). `next` is still the 5000 text |
| `direct` | `ok` | The width is written `span`, so the draft is `edit()`'s own |
| `derived` | `unreported-read` | Another `let` reads `span`. That refusal stands and nothing is tried |

`propose(readHost, request)` takes the fields `edit()` takes and, for an expression, `to`: the new
number for the parameter in `via`. The number is checked against the width asked for. It is never
worked out from it.

The host's record holds `source`, `now`, the `order` from
[the section above](#keeping-a-confirmed-door-width) and a `grant`:

- `room` is the room that may change, and `parameter` the one number that may. With `null`, only a
  width written as a plain number may change.
- `affects` says what each object may do in answer, such as `inside: "moved"`. A wall without an id
  goes by the name `impact()` gives it. The word must be the one `impact()` uses, and `impact()` has
  one word for each object. So an object that is `moved` may read the number only in its position, and
  one that is `resized` only in its position, `size` or `width`. A sill or a label that reads it too
  gives `field-not-granted`. A room that moves an edge by less than 10 mm reads `changed`. That word
  covers any change the object makes, so write it only when that is meant. A room whose outline
  stays while a wall on or in it changes reads `net-area`. To allow it write `store: "net-area"`. The
  room may not read the number itself then. Any other word a grant gives a room covers its net area too,
  which `affected` shows as `netAreaM2`. If the net area of any room cannot be worked out, or differs
  and `impact()` did not report it, the answer is `not-compared`. A plan with `level` blocks is
  refused (`levels`).
- `keep` lists the openings that hold still.

The parameter must be the only binding of that name anywhere in the plan, and be written as plain
digits. A formula, parentheses or a unit stops it, and so does a loop, a component or an inner `let`
that uses the name again. Each place that reads the number must be in a root statement whose id is in
`affects`. Another `let` or an `if` gives `unreported-read` with its line, since `impact()`
may say nothing about it. An object outside the list, or an axis that moves, gives `outside-grant`, and `affected` shows
everything the change reached.

A draft from `split` then goes to the receiver in `continuation.mjs`, which has the last word on the
door, the partition and the position the order names. A draft from `edit()` does not: that order is
written for `split`. Both are held against the grant, and both read the host again before `next`
changes. One extra newline in the host's text is `changed-draft`. Each refusal has a `step` that says
what to do next. It can name a right to ask the host for, and never grants one.

`deliver(readHost, result, request, block)` looks at the text that is really handed over. `result`
carries a digest of the order and the grant. If the host has withdrawn or changed either since, the
answer is `changed-order`. It then runs the request again, so a result put together by hand, or one
that belongs to another request, gives `nothing-checked`. The checked bytes pass with the fingerprint
they have. Other line endings, or more or fewer newlines at the end, are checked again and get a new
fingerprint. Any other difference is refused, and `text` is the checked draft. When the draft no longer
stands there is no `text`, and `next` is the host's own.

`candidate(source, grant, request)` is the part without the AF104 order, for other plans of one storey.
`test/tools-editor-host-parameter-edit.test.ts` follows each step on the plan mirrored, turned and
written backwards.

## What the door editor does not do

- It does not edit anything but one top-level number, as above.
- It does not check that a brief's requirements are met; that is another report.
- Imports come from `@chanmeng666/archlang` only: `host.mjs` takes `compile` and `lint`,
  `edit.mjs` takes `applyLetOverride`, `compile`, `describe` and `impact` (and `host.mjs` and
  `changes.mjs`), and `changes.mjs` takes `compile`, `impact`, `lintWithCoverage` and
  `resolvePlan`. No editor,
  no reformatting of the plan, no Plan JSON.

`test/tools-editor-host.test.ts` holds the session output, the four states, the stale-drawing
reference, the traps above, records with a failure cleared (each caught by an independent run of
`compile()` and `lint()`), messages that are never read, storey levels, the name table and the
language switch; `test/tools-editor-host-edit.test.ts` holds the edit above, and
`test/tools-editor-host-changes.test.ts` the list of what it does to the diagnostics. Under
vitest the package name resolves to `src/index.ts`. The case that runs `host.mjs` as a process
needs a build (`dist/`) and is skipped without one; the case that runs `edit.mjs` as a process
runs the source through tsx, so it needs no build. Nothing here is part of the npm package, and
the core never reads it.

## One set, or the component behind it

`examples/showcase/kit-of-parts.arch` places one `bedroom_set` in the main bedroom and one in
bedroom 2, both from `lib/furniture-sets.arch`. Somebody asks for a main bed of 1800 mm instead of
1600. From the repository root, after `npm run build`, run

```sh
node tools/editor-host/shared-set.mjs
```

It writes nothing. The host makes the same request under three grants:

| Grant | Edit | What changes | Answer |
|---|---|---|---|
| One set (`main_set`), may choose | `bedroom_set(1600)` to `bedroom_set(1800)` in the plan | the main bed and its far nightstand | `next-draft` |
| The shared component, may choose | the bed's width and the far nightstand's offset, 200 mm more each, in the library | the same two, and the same two in bedroom 2 | `refused`: `lock-changed` |
| One set, trial only | as the first | as the first | `try-only`: it can be neither chosen nor written |

The refused edit leaves the plan's own file as it was, character for character. It comes back with
the first edit as `alternative`, checked against the same locks, and with the grant that edit needs.
The host is never given that as a choice already made.

**The scope is read from the resolved plans.** `shared-set.mjs` resolves the original and the draft
and compares every element, wall, placed set and setting on every storey, and every import the plan
really read. A row outside the sets the grant names, by storey, is `outside-scope`. A wall outside them
whose only change is the openings cut in it for the granted sets' own doors and windows is not. So a set on
another storey that nobody granted stops the shared edit, and so does a one-line edit that moves
rooms. The source has to agree too: all of the edit has to stand inside the one `place` or
`component` the grant names (`outside-statement`). A grant for one set covers its whole statement,
its position included. `impact()` gives the lock, the new findings and what it could not tell; its
`ok` says that the comparison ran, not that a lock held.

**What a lock protects.** The one element it names, not what stands in it. The host holds a locked id
to more than `impact()`'s lock does: every resolved field on every storey, so a new label
on a locked bed is refused as well.

- With only the room `r_bed2` locked, and both sets granted, the shared edit passes: the room is as it
  was and its bed is wider. Lock the bed and the nightstands.
- A wall of a granted set can take floor from the room it stands in. The grant covers that wall, so the
  draft passes, and the room is listed under `netAreas` with its net area before and after.
- As shipped, the set's pieces have no `id=`. A lock on `bed2_set.double_bed_2` is refused, and the
  host answers `unknown`: it does not take the second piece before for the second piece after. The
  walk writes `near`, `bed` and `far` on them in memory; the example's files stay as they are.
- `impact()` checks a lock on the lowest storey only. A locked id that also stands on another storey
  is held there by the host's own comparison. An id that stands only above the lowest storey is refused.

**Old text and writing.** An edit names the text it replaces. Text that is gone, or stands more than
once, is refused; the host never takes the first or the nth. `commit()` reads every file the plan
reads again and writes nothing if one of them differs, an import the edit does not touch included.
It writes one file, once; `folderStore()` writes a temporary file beside it and renames that, so a write
that fails leaves the plan as it was. `revert()` puts that file back, under the same check. The check and the write are
two steps: a host with several writers has to hold its own lock around them.

The compiler's `edit()` changes a room's width and refuses a plan with an `import`, so it is no way
to do this.

Not covered:

- A set placed inside an `if`, a `for` or another component cannot be granted alone
  (`outside-statement`). One inside a `zone` can.
- Pieces made by a `for` cannot have ids of their own, so a change to them may stay `unknown`.

## When a shared door type changes

A practice keeps its door types in one library file. Somebody changes one, and every plan that
places it may read differently. From the repository root, after `npm run build`, run

```sh
node tools/editor-host/dependency.mjs
```

The flat is made up and held in memory: two bedroom doors placed from `room_door(w)`, a store door
from `store_door()`, and a file nobody imports. The events are a list in the file. Nothing listens
for them, waits, or reports anywhere, and nothing is written.

The first event gives the room door a heavier frame, so its leaf is 100 mm narrower than ordered.
`openRounds(original, { tool, allow, protect, choose }).handle(event)` answers:

| Event | Answer |
|---|---|
| The room door's own text changed | `round`: `door_a` and `door_b` changed, with the partition they stand in (`partition_2`), `door_s` is as it was, and the walk into bedroom A is newly too narrow (`W_PATH_TOO_NARROW`, filed at the room) |
| The same event again, under any id | `no-task` (`already-applied`), naming the round that made that step from that text. Its draft is handed on only while every file that round read is unchanged |
| The same step from the same files after the change was undone | `no-task` (`already-handled`): nothing is chosen twice, so a change that keeps flipping ends |
| A comment in the library; two imports that change places; a file the plan does not read; an event that changes nothing | `no-task` (`resolves-the-same`, `not-read`, `no-change`). The host's copy follows the file all the same. A round that is still open stays open: the answer lists it under `carried` with what it has not mended |
| Nothing drawn moved, and the compiler or the check says something it did not | `full-check` (`findings-differ`) |
| A file the host does not hold, written against a text | `unknown` (`file-not-held`). Written against an empty file it is a new file |
| The library now imports the plan, or a type places itself | `stopped`, on the compiler's own `E_IMPORT_CYCLE` or `E_RECURSION`. The host keeps the last library that resolved |
| The doors that changed cannot be named for certain | `full-check`: every placed door is to be gone over, and none is called untouched |
| The comparison did not finish | `unknown` (`not-compared`) |
| Another tool version, a text that does not match its digest, a field it does not know, the plan's own file, a path the host does not hold that is written with `./`, `..`, `//` or a backslash (`path-not-plain`) or differs from one it holds only in case (`path-differs-in-case`) | `refused` |
| An id the host took for another change | `refused` (`event-id-reused`). Only an event the host took holds its id, so a delivery that was refused does not shut out the true one |

**Naming the doors.** The host resolves the plan before and after (`resolved()` and
`differences()` of `shared-set.mjs`, every storey) and takes each changed row to the innermost
placed component it stands in. The round names its doors only when every changed row stands in a
component whose own text changed, under the name the plan imports it by. A wall is cut by the doors
that stand in it, so the wall of a changed door has a changed row too. It is listed with those doors
when its openings are all that changed in it, and each that changed is a changed door's (`cutFor()`
of `shared-set.mjs`, which reads `openings[].ownerId` of the resolved wall). Otherwise it is a
`full-check`, and so it is when the event was written against another text than the host holds
(`base-differs`), when the library reads other files than before (`imports-differ`), or when
`impact()` could not say which automatic id became which. A `let` at the top of the library that
two types read is such a case: no type's text changed, and two doors did. Rooms whose net area
changed though their outline did not stand apart, under `netAreas`, and cause no `full-check`.

The compiler compiles a plan whole, so a round saves no compile time. What is local is which doors
get a task, and what a repair may change.

**Two repairs, each on its own copy.** `repair(round, copy, edits, other)` tries one edit on one of
the working copies the host allowed in `allow`, through `openGrant()` of `shared-set.mjs`, on the
plan as the event left it. A copy the host did not allow is refused before anything is computed.

- `local`: order bedroom A's door 100 mm wider in the plan. Only `door_a` and its opening in the partition change: `next-draft`.
- `shared`: make every frame lighter in the library. It mends the walk too, and widens bedroom
  B's door, which the host protects: `refused` (`lock-changed`), with the local repair as the
  alternative.

**What a round counts.** `broke` and `healed` are `impact()`'s lists, with the `keep`s it reports
broken or mended. `impact()` pairs a finding by its code and its object, so one that was there and
reads worse now is not in them. The round therefore also counts for itself, from `compile()` and
`lint()` on both sides, each finding by storey, code and text: `fresh` (stands now, did not before),
`gone`, and `still` (stood before and stands unchanged). Two storeys that raise the same words count twice.

A repair has to take away every `fresh` finding: one left standing, on any storey, makes it a trial
(`not-mended`). So does a finding the repair adds (`adds-findings`), and a repair that takes nothing
away (`mends-nothing`). Where the event added nothing, a repair may mend what is `still` there. The
first repair that passes is the round's draft and no later one is (`already-chosen`). A round with
nothing standing takes no repair (`nothing-to-mend`), a `full-check` takes none
(`doors-not-named`), and neither does a round another event has overtaken (`superseded`: a file the
round read is no longer as the round left it). A file the round did not read may have moved on; the
repair is tried on the files the host holds now. Choosing writes nothing: the host's copy follows the
library and never the draft.

Not covered:

- Two spellings of one file that differ in more than case (a link, another folder that holds a copy)
  are two files to the host.
- Findings are filed where `impact()` files them. The narrow walk stands at the room, so the round
  lists it as new "at something that did not change" and does not say which door caused it.
- A file imported whole (`import "wing.arch" as wing`) has no component text to compare, so a change
  to it is a `full-check`.
- A door placed from a component is not checked against the furniture of the plan around it by
  `W_SWING_OBSTRUCTED`, so this example cannot show a leaf that newly meets a wardrobe.

`test/tools-editor-host-dependency.test.ts` sets every round against the whole plan worked out
again from `describe()`, `resolvePlan()` and `lint()`, on two storeys and with a mirrored door as well.

## When a client stops a check

After `npm run mcp:build`, run

```sh
node tools/editor-host/receipts.mjs
```

Add `--json` for the full reports. `receipts.mjs` keeps a record of tool calls for whoever takes the
draft over: which checks never ran, which may have run unseen, and which answered. The command asks
the MCP server's own `impact` and `validate`, started on this machine, about the
[wall move above](#why-a-wall-move-failed), and a pretend client stops the calls in different ways.

| What happened | Calls the server got | What the record says |
|---|---|---|
| Cancelled before sending | 0 | All five checks `not run`. Next: `needs-permission` |
| Sent, no reply | 1 | `unknown`. Next: `host-decides-whether-to-ask-again` |
| The server refused x = 9000, and `validate` was cancelled | 1 | `geometry-refused` with `E_OPENING_NIB`. The locks, keeps, warnings and `validate` are `not run`. Next: `change-the-draft` |
| The client reported nothing | 0 | `unknown` (`no-client-event`). The record does not guess that permission was missing |
| Allowed in a new session | 2 | Every check `passed`, counted as retries apart from the two first stops |

The count is the example's own. A server cannot see a call that never reached it, so the record
never uses such a count: it goes by the client's events alone.

`start({ parent, lock })` opens a record on the draft the host has accepted. `propose(source)` sets
the draft in hand. `request("impact")` or `request("validate")` writes down one call and returns its
`id`, `tool` and `arguments` for the host's client to send. `record({ id, event })` takes what the
client reports:

| Event | Meaning |
|---|---|
| `allowed`, `refused` | The answer to the permission question. A refused call was not sent |
| `sent` | The call left the client |
| `cancelled` | Stopped. Add `sent: false` only if the client knows that the call never left. Without it, delivery is unknown |
| `reply`, with `result` | What the tool returned |

An event with any other field is refused, so a sentence such as "I ran the check" cannot stand in
for one. `report()` gives:

- `verified`: the last draft whose checks all passed while it was the one in hand, or the host's own `parent`.
- `pending`: the draft in hand while anything about it is open.
- `checks`, `notRun` and `unknown`: each check as `passed`, `failed`, `not run` or `unknown`, with the reason.
- `next`: one thing to do. It is advice. Nothing here sends, asks for permission or tries again.
- `attempts`: how many calls were `blocked`, `unanswered` or `answered`, first attempts and retries apart.
- `requests`: every call with its permission, delivery, draft fingerprint, findings and `scope` (the locks and storeys
  compared, and what `impact` says it did not read).

A reply counts only for the exact text it was asked about: its `source_hash` must be the SHA-256 of
that draft, its locks must be the ones asked for, and it must be the report of the tool that was asked:
a reply from `lint` never stands in for `validate`. A late reply is filed with the older draft
and leaves the one in hand alone. The same reply twice counts once. Two different replies
to one call make its checks `unknown`. A drawing, or text that is no report, settles nothing.
Only an error in `GEOMETRY_CODES` is a geometry refusal. A parse error or an unknown name is
`draft-refused`, and a parent that does not resolve is `call-failed`.

`save()` returns the record as `text` with its `digest`. Send them by different routes, as with
[a draft handed over](#handing-a-draft-to-a-second-process), and open it with `resume(text, digest)`.
The text holds the drafts, so treat it like the plan itself. No permission comes with it.

Not covered:

- A reply does not repeat the `against` text. That it compared with the right parent rests on the client
  returning each reply under the right `id`.
- A record does not note the server's version. After an upgrade, start a new one.
- Two sessions that resume one saved record number their calls alike. Continue it in one place.
- A lock is checked on the lowest storey. An id that also stands higher up leaves `locks` `not run`.
- `validate` runs without `strict`, so a plan with warnings passes, except for `W_KEEP_VIOLATED`. `impact` reports
  the new ones. Where it says that it could not read some warning codes, `warnings` is `not run` and lists them.
- `keeps` `passed` (`no-new-break`) means that nothing new broke. `impact` only counts a keep that was already
  broken or unmeasured in the parent, in `unchanged` with the ones that hold. A hard one that is broken shows in
  `validate`, and then neither check passes. A soft one, or one that was not measured, shows in neither:
  read `keeps` from `describe`.

`LIMITS` holds the most calls, drafts and locks it takes. `test/tools-editor-host-receipts.test.ts`
runs these cases against the real tools, with the plan turned, mirrored and written backwards.
