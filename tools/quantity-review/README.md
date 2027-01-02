# Why does this window move with the wall?

Two traced plans put the same window 10 ft along a 20 ft wall. One note centres it on the
wall. The other measures it from the west end. The drawings are identical until the room
grows. This offline example reads the reason from each record and leaves it pending when the
record gives none.

A second example lists [the walls to check again when the plan did not change](#the-plan-is-the-same-what-about-the-walls).
A third measures [one face of one wall](#how-much-of-this-wall-face).
A fourth finds [which objects a reissued detail reaches](#a-detail-was-reissued-who-relied-on-it).
A fifth counts [a quantity once when a figure by hand is later drawn](#it-was-measured-by-hand-and-now-it-is-drawn).
A sixth shares [measured lines out by phase or by trade](#now-it-is-wanted-by-phase).
A seventh says [which earlier checks a new draft leaves standing](#the-draft-changed-which-checks-still-hold).

From the repository root with workspace dependencies installed, run

```sh
npm run build
node tools/quantity-review/basis.mjs tools/quantity-review/centred.json tools/quantity-review/from-west.json 25ft
```

The third argument is the next room width. It must be wider than both records. The command prints JSON and writes no files. It
exits 1 with a reason for a bad argument or a record it cannot read.

## Work it out by hand

The room is 20 × 15 ft (6096 × 4572 mm) on wall axes. Widen it to 25 ft (7620 mm) towards
the east. The entrance stays 5 ft from the north end of the west wall.

| Record | What it says about W1 | Editable plan | Centre at 20 ft | Centre at 25 ft |
| --- | --- | --- | --- | --- |
| [centred.json](centred.json) | Centred on the north wall | [centred.arch](centred.arch), `at center` | 3048 | 3810, moved 762 |
| [from-west.json](from-west.json) | 9 ft and twelve 1 in from the west end | [from-west.arch](from-west.arch), `at 120in from start` | 3048 | 3048 |
| [coordinates.json](coordinates.json) | Nothing | [coordinates.arch](coordinates.arch), `at (10ft,0)` | 3048 | Pending |

All three plans draw the same SVG at 20 ft. Edit `let width` in any of them to try the next
size. The third one will redraw with the window at 3048. That is where the coordinate is, not
an answer about what the designer meant. A `# PENDING` comment above a pending opening says so
in the plan itself.

## What a record carries

- The project, revision, storey, origin and axes. This example expects x east and y south from
  the northwest corner of the wall axes.
- Each view's page, scale and storey, with one length as written and as measured on paper.
  The plan is 1:48, the detail 1:24 and the legend 1:12. The written and measured lengths must
  give exactly that scale.
- The legend's symbols. `CL` means centred on the wall and `DIM` a distance from a wall end.
- Lengths as the host wrote them, in `ft`, `in` or `mm`.
- For each note, the opening and storey, the page view, the wall and the symbol. A distance
  also names its end, the point it starts from and every dimension in the chain. The free text
  in `note` is printed but never interpreted.

## When it stays pending

The traced centre must agree with the note, but agreement alone proves nothing. Each record
has a lookalike.

| Looks like | But | Result |
| --- | --- | --- |
| Centred | 10 ft is dimensioned from the west end and also from the east end | Pending, the two notes disagree at the next width |
| Measured from the west | The 10 ft starts on the wall's face, or at the other end | Pending |
| Centred by coordinate | 10 ft is half of 20 ft and no note says so | Pending |

It also stays pending if the legend and detail exchange scales or symbols, the detail is
mirrored, or a note or opening with the same number comes from another storey. A legend
from another storey explains nothing here either. If the plan
view itself fails its scale, axes or storey check, there is no draft at all.

`unresolved` lists what could not be recovered. For these records that is

| Object | Property | Reason |
| --- | --- | --- |
| W1 in `coordinates.json` | What the position follows | Coordinates only |
| W1 | Sill and head | Not in the record |
| D1 | Swing and slide | Not in the record, so the draft shows the compiler's default |
| Walls | Height | Not in the record |

## Feet and inches

ArchLang reads a length in feet or inches as whole millimetres. A length written in `mm` keeps
its decimals, so `304.8mm` stays 304.8. `conversions` keeps the written length beside
the exact value, the value used and the difference.

| Written | Exact mm | Used mm | Residual |
| --- | --- | --- | --- |
| 8in wall | 203.2 | 203 | −0.2 |
| 3ft door | 914.4 | 914 | −0.4 |
| 1ft overhang | 304.8 | 305 | +0.2 |
| 9ft and twelve 1in, added first as 120in | 3048 | 3048 | 0 |
| The same chain rounded one piece at a time | 3048 | 3043 | −5 |

A chain is added before it is rounded. A chain that mixes inches and millimetres is refused.

## What it reuses

`nativeCentre` works out the next centre from the record alone. The widened plan must agree
within 1 mm, which covers two rounded lengths. The entrance is compared with the
[host-side replay](../host-side/README.md) at zero tolerance.

`solverControl` replays the [solver example](../solver-host/README.md). Its door is centred in
the existing plan. The host file stores only a jamb offset. Both pass the native check at 4000
along an 8000 partition. At 10000 they part at 5000 and 4000. If you only need to check today's
positions, the native script is enough. If someone will change the plan next, ask for the note.

Each record is limited to 8192 characters, eight openings, sixteen notes and 64 dimensions in a
chain. It covers one rectangular room with four straight walls, windows and barn doors. It does
not read PDFs, guess a constraint or write back to the host. The [tests](../../test/tools-quantity-review.test.ts)
repeat the mapping on every side, with the wall drawn both ways, and inside turned and mirrored
components.

## The plan is the same. What about the walls?

A floor plan is a horizontal cut, so it draws the same whatever the wall height. Raise one wall
from 2700 to 3000 mm and `impact` lists no change. Its `coverage` says why: it does not read
`wall.height` or `wall.status`. The figure measured from that wall still has to be checked again.

```sh
node tools/quantity-review/wall-changes.mjs tools/quantity-review/north-2700.arch tools/quantity-review/north-3000.arch
```

The command prints JSON and writes no files. Here `impactChanged` is 0 and the row for the ground
floor's `north` has a height of 2700 before, 3000 after and a `deltaMm` of 300. It exits 0 when
both drafts were read, whatever changed, and 1 when one was not.

Each row pairs walls of one storey and sorts what it read about them.

| List | Meaning |
| --- | --- |
| `value` | The height, remodel status, category, thickness, hatch, line or mark is different |
| `basis` | The value is the same and is written another way, such as a wall's own `height 3000` against one from its storey |
| `same` | The value and the way it is written are both the same |
| `unknown` | One or both drafts do not say |

A wall with no `height` of its own takes its storey's, then the plan's. When none is written the
height is null, not 3000. `previewMm` shows the default that a 3D preview would stand the wall at.
Going from a written 3000 to nothing is therefore listed under `basis`, and from 2700 to nothing
under `unknown`. A wall with no `status` is `existing`, as the language defines it.

### Which wall is it?

| `match` | When | What to do |
| --- | --- | --- |
| `matched` | The same storey, component instance and typed id. A generated name such as `partition_2` also needs the same line, with no other wall on it | Read the lists |
| `candidate` | One wall fits by its line or its generated name | Confirm it before reusing an earlier check |
| `split`, `merged` | The pieces fill the other draft's wall, straight or curved | Confirm it, even if one piece kept the id |
| `ambiguous` | Several walls fit equally well, or walls exchanged names | Decide by hand |
| `only before`, `only after` | Nothing fits | Look for it, or treat it as added or removed |

Two plans with different names give candidates only. The script cannot tell a wall that was
deleted and drawn again under the same id from the original.

`wallsUnchanged` is true only when both drafts were read on every storey, every wall is matched
and nothing is left in `value`, `basis` or `unknown`. The one exception is a height missing from both
drafts. It does not make the result false but stays listed under `unknown`.

Openings are not read here. Add a window or widen an `open between` and `wallsUnchanged` stays true,
although the net wall area changed. `impact` lists those edits, and `impactChanged` counts them.

`gaps` names a draft that does not compile, a storey only one draft has or one that was not
compared. `notRead` names what nobody compared: the storey's own `height`, `clear`
and `slab`, and the wall's construction. A hatch is a drawing pattern, so a brick hatch does not
say the wall is brick. `hatch` gives what is `drawn` and the word as `written`. An unknown word such
as `cmu` draws the default hatch, so changing it to `timber` is listed under `basis`.

Each draft is one file of up to 65,536 characters, 1000 walls and 4000 wall points, with no
`import`. A name may have 128 characters. Past a limit the whole draft is unread. The
[tests](../../test/tools-quantity-review-wall-changes.test.ts) also compare every pair with the
drafts exchanged.

## How much of this wall face?

The area of one face is a length times a height, less the openings. The length depends on where
you stop. This example takes both ends from a written request and prints the gross area, each
opening and the net area in mm². If anything needed is left open, `netMm2` is null and `pending` gives the
reason. The gross area stays when only an opening is in question, unless an opening has no known wall or the
wall has more than 64. Then there is no gross area either. Each figure is rounded once, to the
whole mm², so on a slanted wall the net can differ by a few from the printed figures subtracted by hand.

Do not order from this figure. It is one drawn face, without waste, overlaps or the sides of openings.

```sh
node tools/quantity-review/face.mjs tools/quantity-review/face.arch tools/quantity-review/face.json
```

It prints JSON and writes no files. It exits 1 if any net area is missing, or for a request it
cannot read. Work it out by hand for the outside of the north wall, 2700 mm high with a
1200 × 1500 mm window.

| Basis in [face.json](face.json) | Length | Gross mm² | Window | Net mm² |
| --- | --- | --- | --- | --- |
| Axis to axis | 6000 | 16,200,000 | −1,800,000 | 14,400,000 |
| Corner to corner, 75 mm more at each end | 6150 | 16,605,000 | −1,800,000 | 14,805,000 |

With the wall at 3000 mm high the first net area is 16,200,000. Each basis keeps its own row and no
total is given, because they measure one face twice.

### Three lengths

| `lengths` | Answers | Cannot answer |
| --- | --- | --- |
| `centreline` | How long the wall is drawn, 6000 here | Where one face starts and stops |
| `face` | How much of this side no other wall covers. Inside the room it is 5850, between the side walls | The outside, where two walls share a corner. It is null there |
| `bases` | What the request asks for | Whether the request follows a given measuring rule |

`archlang takeoff` adds both sides of every wall and the exposed end caps. For one free-standing
wall 6000 long and 100 thick that is 12,200 mm. Half of it is 6100, not the 6000 of either face.

### What the request says

- `project`, `level` and `wall`. `level` is null for a plan without storeys.
- `side.toward`, a point in front of the face. Left and right change places when the wall is drawn from
  its other end. A point does not. Ask for the other face in a request of its own.
- For each basis, two `ends`. `at` is a point on the wall's centreline, `extend` a length past it and
  `source` where that end comes from. Where the measurement stops inside another wall, `meets` names it.
  Past the end of the wall, `extend` may reach the far side of a wall named there and no farther.
- `top`, only for a wall that a pitched roof may cut. It gives a `shape`, `level` or `sloping`, and a `source`.

`source` is printed and never interpreted. A key the script does not know is refused.

### When there is no net area

| Open question | How to settle it |
| --- | --- |
| The height is not written on the wall. A storey's height runs from floor to floor, and the 3000 mm default is nobody's figure | Write `height` on the wall |
| A roof with a slope, or with no height, on this storey or one below. Also on a storey above, if the wall is higher than its own storey or that storey's height is not written | Say in `top` that the edge is level, if it is. A sloping top gets no area |
| An end falls in a corner or a junction | Name the wall in `meets`, or end at its face |
| An end runs past the wall, where nothing joins it, or past the far side of the wall that does | Shorten `extend` |
| A partition stands against the face between the ends. Naming it in `meets` does not help | Measure each side of it as a basis of its own |
| Another wall meets the face at a slant, curves or runs along it | End the basis clear of it |
| An opening has no written `head`, or a window no written `sill` | Write them |
| An opening of another wall cuts into this face, such as a door through the corner. In a curved wall the cut is read as a circle round its centre, so it can hold back a face it only comes near | Move it clear in the plan, or end the basis clear of it |
| The wall stands higher than its storey, or that storey's height is not written, and a wall or opening of a storey above meets this face. So does a wall from below that stands up into this storey | Write every storey's height and draw the wall once on each storey, no higher than that storey. Then measure each one |
| Two openings overlap or are one drawn twice, or an end cuts through one | Correct the plan or the end |

`openings.status` is `found`, `none in this wall`, `only from another wall` or `not checked`. `fromOtherWalls`
names the openings of other walls that cut into this one. `not checked` comes with a reason and is never
a wall without openings. A door counts as starting at the floor, or at the stair landing it stands on.

Two lists say what the net area passes over. `notAdded` is the sides, sill and head of each opening, so the
area is too small if you need them. `notTakenOff` is columns and fittings against the face and the part above a
ceiling, so the area is too large where there are any. Whether small openings are taken off at all is up to the
rule you work to. This script always takes them off and lists each one, so you can add it back.

The plan has the same [limits as a draft](#which-wall-is-it). A request holds up to 8192 characters and eight bases, and the
wall up to 64 openings. The [tests](../../test/quantity-review-face.test.ts) compare four faces with the room's
net perimeter, turned, mirrored and on an upper storey.

## A detail was reissued. Who relied on it?

Three beams carry the same mark. Two point to detail 5 and one to detail 6, all on sheet D-5. Revision B
changes detail 5 from one layer to two and repeats detail 6 as it was. An estimator had confirmed one
layer for each beam. The report sorts out who has to look again. Do not place an order from it.

```sh
node tools/quantity-review/evidence.mjs tools/quantity-review/reissue.json
```

The command prints JSON and writes no files. It exits 1 with a reason for a record it cannot read.

| Beam | Detail | `status` | Value | Earlier confirmation |
| --- | --- | --- | --- | --- |
| `beam-1`, `beam-2` | 5 | `changed` | 2 layers | No longer holds |
| `beam-3` | 6 | `confirmed` | 1 layer | Still holds |

### What the host supplies

The host is the program that calls this script, or the person who fills in the record: whoever read the
drawings. The script reads no drawing. [reissue.json](reissue.json) lists, in the host's own words and units,

- `expected`, the sheets that should be there, and `issues`, each revision with what it replaces. A later
  letter or a higher number on its own proves nothing.
- `objects` with a storey, and `drawn`, each place where one is shown. `beam-1` is on the plan and on the
  structural sheet and counts once. `beam-2` has the same mark and is a second beam.
- `references`, the callouts from a place to a detail. A detail can point to another. If a reissue gave
  a detail number to other content, a callout without a `revision` can mean either one and is asked about.
  This only knows numbers that appear in the record. If nothing mentions the old detail 6, a callout to
  detail 6 leads straight to the new one.
- `statements`, each with a place, a property, a value, a unit, a kind and a scope. The scope is a list of
  objects, or whatever is `referring` to that place, with an optional `except`. An object that is both
  named and left out is refused. Properties are compared letter by letter, so `Layers` is not `layers`.
- `moves`, a place that kept its content under a new number. It counts once somebody `checkedBy` has looked.
- `confirmations`, with the exact revisions and places that were looked at in `saw`, up to 50.

The kind is `drawn`, `note`, `schedule`, `inferred` or `host default`. A `note` text on a statement is
printed and never interpreted.

### What comes back

| `status` | Meaning |
| --- | --- |
| `stated` | The current drawings state one value |
| `confirmed` | The same, and a confirmation covers every current source. It can also settle a conflict, an inference or a default |
| `changed` | A reissue gave another value and nobody has confirmed it |
| `withdrawn` | The sheet was replaced and the current one does not state it |
| `conflict` | Two current sources disagree, or two confirmations that both looked at them |
| `inferred`, `default` | No drawing states it |
| `pending` | The scope, a callout or the current revision is not settled |

`value` is null unless the status is `stated`, `confirmed` or `changed`. A withdrawn statement is not a
conflict. It stays under `withdrawn` beside the current one.

`toClarify` holds the questions. Each has the values as written with their places, the objects affected
and `settledBy`, what would end it. An object that no statement applies to is asked about too, and so is a
callout to a detail that only speaks of others. `gaps` lists sheets that were not received, are not on the
list, have no clear latest revision or arrived without anything recorded from them. An empty `expected`
counts as no list. `settled` is true only when both are empty.

A confirmation is judged by the revision it looked at, not by when it arrived. One that looked at
revision A does not confirm B, even if its value is right. It carries over when B repeats the same value
in the same place for the same objects, or when a checked move leads there. Every revision in between has
to agree. If the value changed and then changed back, somebody has to look again. The same goes for a
callout that led elsewhere for a while: look at the callout once it is back. Once content moved out of a
detail number, or other content moved in, the number alone no longer says it is the same detail.

If only the page number changed, the value stays and `carriedTo` gives the new place. Over several moves,
the last page that states the property or draws the callouts again is the one that counts, for the objects
it names. An object that the new page leaves out is not covered by the old one.

`count.total` is null while a sheet is missing, a drawn object has no name or an object appears on no
current sheet. `atLeast` is what has been seen so far.

No sheet takes precedence over another. Lengths and areas are compared after conversion and shown as
written. A count is never compared with a length. The [tests](../../test/tools-quantity-review-evidence.test.ts)
also cover callouts in a circle, one page out of three and a detail number that was used again. A record is
limited to 262,144 characters, 500 objects, 1000 statements, 5000 facts and 50 statements about one
property of one object. Longer lists are cut at 20. `valuesLeftOut`, `sourcesLeftOut`, `withdrawnLeftOut`
and `drawnLeftOut` say how many are not shown.

## It was measured by hand, and now it is drawn

Wall 102 was not in the first draft, so somebody scaled 3.60 m² off a sheet and wrote it down. The next
draft shows the wall, and its figure is 3.60 m² too. Wall 103 also measures 3.60 m². The order needs 102 once and
103 as well, and the figures alone cannot tell you that.

```sh
node tools/quantity-review/supplement.mjs tools/quantity-review/supplement.json
```

The command prints JSON and writes no files. It exits 1 while anything is open, or for a record it
cannot read. For [supplement.json](supplement.json) it exits 1, because two of the three totals are open.

| `stage` | Items | `total` |
| --- | --- | --- |
| `drawn` | Walls 101, 102 and 103 at 3.60 each. The figure by hand for 102 is kept in `history` as `replaced` | 10.80 |
| `planned` | Wall 101, an estimate of 3.60 | None, an estimate is not a confirmed figure |
| `as built` | Wall 101, nothing received | None, although the other two stages say 3.60 |

### What the record holds

- `expected`, the list of what has to be measured. Make it without looking at the rows, or whatever the
  rows forgot is missing from the list too. Without a list there is no total.
- `drafts` in the order they came, and `draft`, the one to count. Name an earlier one to go back to it.
- `rows`, each with one figure `of` one thing, and the `drafts` it was read from or checked against.
- `confirmations`. `counts` names the rows that count, `insteadOf` the ones they stand in for, and `value` what
  the counted rows came to when `by` looked.

A thing is a `project`, `scope`, `part`, `side`, `method`, `unit` and `stage`. All seven have to match an item on
the list, letter by letter. Otherwise the row is asked about, and the question says which one differs when it
is only one. No unit is converted. Write a figure as text, `"3.60"`, so that it keeps its decimals.

| `kind` | Meaning |
| --- | --- |
| `measured` | Read off the draft. It goes when the draft goes, and answers only the `drawn` stage |
| `manual` | Taken by a person. It stays until a confirmation names it |
| `estimate` | Provisional. No confirmation turns it into a counted figure |
| `zero`, `excluded` | Somebody looked and there is none, or left it out of the order. Neither has a value |

### When an item stays open

| `status` | Why | What ends it |
| --- | --- | --- |
| `missing` | Nothing was received, or the only figure was not checked for this draft | A figure, or a look at the old one |
| `open` | Two rows are about one item and no confirmation names them all | One that does |
| `part` | The row says `covers` is `part` | The other parts, counted together in one confirmation |
| `provisional` | An estimate | A `measured` or `manual` row that stands in for it |
| `no evidence` | No `source`, nobody behind it, or a reading off a drawing given as planned or as built | The missing one |
| `stale` | The counted rows no longer make the confirmed `value` | A new confirmation |
| `conflict` | Two confirmations count different rows, even if one of them leaves a row out | One of them withdrawn |

An open item leaves the total of its own stage, method and unit null, with `countedSoFar` beside it. A row that is not on
the list, a confirmation across two items, or one method spelled in two ways, such as `net` and `Net`, leaves every total null. Nothing is added across stages, methods
or units. `excluded` lists the items that were left out, in whole or in part, and each line names the rows that
say so. `history` returns each row as it was written, with its `use`.

Sending a row or a confirmation again changes nothing. The same id with other content is refused, and so is a list
that holds one thing twice, or one side of a part beside `both` or a null side.

The script compares names and knows no geometry. If a wall got a new name and the list holds both, both
are counted. A record is limited to 262,144 characters, 500 items, 1000 rows and 1000 confirmations. The
[tests](../../test/quantity-review-supplement.test.ts) compare it with a slower second reading.

## Now it is wanted by phase

The quantities are done. Then an addendum asks for them in two phases, and the trades want their own list. The 14.40 m²
of the north wall become 9.60 and 4.80 in one view and stay 14.40 in the other. The measured line does not change.

```sh
node tools/quantity-review/allocation.mjs tools/quantity-review/allocation.json
node tools/quantity-review/allocation.mjs tools/quantity-review/allocation.json phases
```

The first command prints the whole check as JSON. The second prints one view as CSV. Neither writes a file.
Both exit 1 with the lines to look at if something does not add up.

In [allocation.json](allocation.json) the client has withdrawn phase 2. Its share stays in sight and out of the order.

| `phases`, line 1 | `original` | `in_scope` | `not_allocated` | `withdrawn` |
| --- | --- | --- | --- | --- |
| The line as measured | 14.40 | | | |
| Phase 1 | | 9.60 | | |
| Phase 2 | | | | 4.80 |

### Do you need this?

If every line goes to one phase as a whole, put a phase column beside your lines and use a pivot table. That is
enough, and quicker. This script helps when one line is split between groups, when the shares are revised,
or when a phase is taken out and somebody will ask later where its quantity went.

### What the record holds

- `lines`, each with its own number, method, unit and value as text.
- `views`, one for each way of sharing. Each has its `groups` and `revisions`.
- A revision holds every share of its view, not only the changed ones. `replaces` names the one before it. `changes`
  in the report lists the lines whose shares differ between the last two.
- `withdraw` takes a group out, with everything `within` it. It stays out in later revisions until `restore` names it.

Every share comes from the record. The script never works out how to split a line.

| `kind` | What is wrong with the line |
| --- | --- |
| `not allocated` | Its shares come to less than the line. The rest is shown in a row of its own |
| `too much` | Its shares come to more |
| `given twice` | One group has two shares of it |
| `overlap` | A group and another one within it both have a share |
| `split piece` | A window or another whole piece is shared in fractions |
| `other unit` | A share is not in the unit of the line |
| `withdrawn share changed` | What a withdrawn group held was moved, dropped or added to |
| `two views` | A group is in two views, so a phase may be added to a trade. Each of those views is asked about |
| `method spelling` | Its method differs from another only in capitals, spaces or character width |
| `unknown line`, `unknown group` | The share points nowhere |

With a rest the CSV is still printed and the command exits 1. With any other fault in the view there is no CSV.

### In a spreadsheet

Each share stands in one of the last three columns, so you can add up every column. `in_scope`, `not_allocated` and
`withdrawn` together make `original`. Filter by `method` and `unit` first. Keep one view in a sheet, because each
view holds every line.

`within` names every group that holds this one, from the outside in, such as `P2 > P2 east`. To order for P2, take the
rows where `group` is P2 and the rows where `within` has it. Match the whole name, because a search for P2 also
finds P20. In the JSON, `own` is what the group was given itself
and `withInner` adds everything within it. Do not add up `withInner`, because an inner share is in several of them.

Import `line`, `group` and `within` as text. As numbers, `1.1` and `1.10` become the same line. Import the four
quantities as numbers with a decimal point. `SUM` skips text and gives 0. Then 4.80 may show as 4.8, which is the same quantity.
A name that starts with `=`, `+`, `-` or `@` is refused, because a spreadsheet
may run it as a formula.

A record is limited to 262,144 characters, 1000 lines, eight views, 200 groups in six levels and 50 revisions, with 5000 shares in all
revisions of a view. The [tests](../../test/quantity-review-allocation.test.ts) read the CSV back and add it up again.

## The draft changed. Which checks still hold?

An estimator checked five lines of draft A. Draft B moves the window, draws one detail with two layers in place of one
and takes the shed out of the order. This script goes through the earlier checks line by line.

```sh
node tools/quantity-review/recheck.mjs tools/quantity-review/face.arch tools/quantity-review/recheck-before.json tools/quantity-review/recheck-after.arch tools/quantity-review/recheck-after.json tools/quantity-review/recheck-log.json
```

It prints JSON and writes no files. It exits 1 while any line has to be looked at, or for a record it cannot read.

| Line | `verdict` | Why |
| --- | --- | --- |
| `north net` | `check again` | The window moved, `change.1.window.W1.position`. The area is still 14.40 |
| `north length` | `for reference` | A window does not change the length of its wall |
| `east gross` | `check again` | Detail 5 says two layers now. The wall itself is as it was, so `geometry` stays `for reference` |
| `south gross` | `for reference` | Its detail 6 was reissued with the same words |
| `shed net` | `check again` | Its scope was withdrawn. It is not under `toCheck` or `handOver`, and its row stays in `history` |

`for reference` means that nothing the check looked at has changed. It is not an approval of the new draft.
`cannot tell` means that the files do not settle it. Treat it like `check again`.

### What to give it

Two drafts, a host file for each, and a log. A host file holds

- `quantities`, a record as for [the count by hand](#it-was-measured-by-hand-and-now-it-is-drawn), and `items`, how many
  items its list has. If the two differ, the file was cut short.
- `faces`, for an item the `request` of [one wall face](#how-much-of-this-wall-face) with one basis, and whether its
  figure is the `length`, `gross` or `net`. An item without one can be referred to only while the plan is the same text.
  A figure by hand is not compared with its face, so such a line is `cannot tell`.
- `relies`, for each item the facts it rests on, as an `object` and a `property`. Write `[]` if there are none.
- `evidence`, a record as for [the reissued detail](#a-detail-was-reissued-who-relied-on-it), or null.
- `methods`, each with its `revision` and `rule`.
- `commission`, the `scopes` in force with what each `covers`, and those `withdrawn`.

The log has `checks` and `materials`. A check names its `line`, its `value`, the `parts` somebody looked at and, in `saw`,
the digests of the plan and the host file. The report prints them under `seen`. To take a check back, add
`{ "id": "w1", "kind": "withdrawn", "check": "c1", "by": "estimator" }`.

`materials` lists every version of the host file between the two, each `from` one digest `to` the next. Give the `text` of
any version that is not the last. They are taken as [the editor host](../editor-host/README.md) takes its events. Write
null if you do not know whether there were others.

### What each part looks at

| Part | Goes back when |
| --- | --- |
| `geometry` | The figure, its openings, the wall, a wall an end stops at or the request is different, or the written figure is not the plan's. For an area also when a roof, or a column or anything else that `face.mjs` does not read, changed on that storey, or its `clear` height or a `slab` did. For a net area also when any opening without an id did |
| `construction` | A fact is different, is stated in other words, lost its confirmation, or went and came back. So is anything else the sheets now state of the same object |
| `method` | The rule has another revision or other words |
| `scope` | The scope covers something else, or was not in force before |
| `record` | Another row, source or person stands behind the figure, or no check stands |

A part nobody looked at goes back too. So does a check that was withdrawn, whatever the order of the log and however
often the check is sent again, and a check that looked at another draft or named another value.

### When the whole list goes back

`wholeList` gives the reasons. Then no line is `for reference` and no total is given.

- A plan cannot be read, has another name or has a storey that the other lacks.
- A draft lies between the two, the later one is not the last, or two plans share one draft name.
- A version of the host file is missing, out of order or unknown.
- Nobody said which scopes are in force or which sheets to expect, or a scope is gone without being withdrawn.
- The list was cut short, or a row is about something that is not on it. A version in between is held to this too.
- A withdrawal names a check that is not in the log.

A missing sheet alone sends back only the lines that rest on a detail.

Both drafts are measured whole each time. `handOver` gives the totals of what is still commissioned, and a total waits
while one of its lines does. A line that left the list, or went to another stage, method or unit, holds back the total it
left, and that total stays in sight if it was the only line. A line moved into a withdrawn scope goes back: it is
withdrawn only if the scope it came from was withdrawn too. `revision` holds the rows of the [revision sheet](../editor-host/delivery/REVISIONS.md)
that a line names, and `revisionOthers` counts the rest. Look through that sheet too: a change where no line measures
sends nothing back. A changed `clear` or `slab` has no row there.

It does not know whether you listed every detail a line rests on. A host file is limited to 262,144 characters,
100 faces and 20 versions in between. The log is limited to 1000 checks and to 262,144 characters, and the `text` of every
version in between counts toward them. The [tests](../../test/quantity-review-recheck.test.ts)
work out the same lines by hand.
