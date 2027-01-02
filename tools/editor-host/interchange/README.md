# The drawing looks the same. Can the next person still edit it?

Someone hands over a plan and the next person widens the room. In one draft the window was centred
on the wall, in the other it stood 3000 mm from the west end. Both export the same SVG, DXF, PNG and
PDF. This offline example says what the source, a plan that went through Plan JSON and a tracing of
the sheet can each still tell about the next edit.

From the repository root with workspace dependencies installed, run

```sh
npm run build
cd tools/editor-host/interchange
node next-edit.mjs centred.arch from-start.arch 8000 traced.json
```

The third argument is the next width in millimetres and must be wider than the plan. The tracing is
optional. The command prints JSON and writes no files. It exits 1 with a reason for a bad argument or
a plan it cannot read.

## Work it out by hand

The room is 6000 × 4000 mm on wall axes and W1 stands at 3000. Make it 8000 wide twice, once by
moving the east side and once by moving the west side.

| Source | Says | East side to 8000 | West side to −2000 |
| --- | --- | --- | --- |
| [centred.arch](centred.arch), [room-centred.arch](room-centred.arch) | `at center` | 4000 | 2000 |
| [from-start.arch](from-start.arch), [room-from-start.arch](room-from-start.arch) | `at 3000 from start` | 3000 | 1000 |
| The same plan with `at (3000,0)` | Nothing | Nobody knows | Nobody knows |

A window left at the coordinate 3000 gives the right answer in one cell of this table. That is why
both sides are moved: `agrees` on the east side alone does not show that the reason survived.

Only the east and west sides are moved. For a window on the east or west wall both edits leave its
distance along that wall alone, so `agrees` says nothing there about its reason. Read `position follows`.

`expected` comes from the source's own words and plain arithmetic. `got` comes from the edited plan.

## What each one can still tell

`planJson` and `drawing` list each property with a `status`.

| `status` | Meaning |
| --- | --- |
| `kept` | The same value and, for a position, the same reason |
| `number only` | A value is there without its reason, or one nobody wrote in the source |
| `not expressed` | The receiver's copy does not state it |
| `cannot tell` | The source gave no reason, a plan uses a form that is not read here, such as `at 50%`, or the sheet has no scale that fits |
| `changed` | The receiver's copy says something else, or has an opening the source does not |

A barn door and a hinged door are the same `kind`. `door type` tells them apart.

Positions are whole millimetres after rounding, so distances up to 1 mm apart count as the same. `11ft` is
3352.8 mm and a window placed by it stands at 3353. `agrees` allows the same 1 mm.

A plan whose walls come from its rooms keeps `on studio.north at center` through Plan JSON. For a
window on a wall you drew yourself, run the command and read `position follows`. Plan JSON may list
nothing under `dropped` and still hand back a coordinate.

Heights need the same care. A wall or window head with no height in the source can come back with a
number, the default. It is listed as `number only`. Do not count it as a checked height.

`drawing` uses [the record of a traced plan](../../quantity-review/README.md#what-a-record-carries).
[traced.json](traced.json) holds measurements and no note, so nothing in it says what W1 follows.
Without a scale, or with one that disagrees with a written length, the measurements are withdrawn too.
A floor plan does not show a wall's height, a sill or a head.

## Were the files really the same?

`files` compares the two plans byte for byte in each format. `not run` means the optional package for
PNG or PDF is not installed. It does not mean `same`. `failed` gives the exporter's own message.

`walls` is the [wall comparison](../../quantity-review/README.md#the-plan-is-the-same-what-about-the-walls).
Try it on [taller.arch](taller.arch), which raises the north wall from 2700 to 3000 mm. All four files
stay the same and the wall is listed with a `deltaMm` of 300.

```sh
node next-edit.mjs centred.arch taller.arch 8000
```

## Send the sources along

A drawing can also travel with its sources, in a plain folder. The sender says in a
[release](release.json) what may leave. The receiver holds the folder against an order that came another
way, such as by message. From this folder, with a new folder of your own in place of `../../../../studio-set`:

```sh
node source-set.mjs collect . release.json ../../../../studio-set > ../../../../studio-order.json
node source-set.mjs receive ../../../../studio-set ../../../../studio-order.json
```

Windows PowerShell 5.1 saves what `>` catches as UTF-16, which `receive` cannot read. Run the first line
through `cmd /c "..."` there.

| In the release | Says |
| --- | --- |
| `entry`, `sources` | The plan, a file directly in the project folder, and every `.arch` file that may leave |
| `comments` | `true` lets sources with comments out |
| `levels` | The storeys that may leave, and are drawn. Empty for a plan without `level` blocks |
| `resources`, `font` | Other files to send as they are, and the font to put in the PDF, or `null` |
| `options`, `products` | `width`, `overlays` and `drawingOnly` of `compile()`, and which of `svg`, `dxf` and `pdf` to draw |
| `next` | The width of the next edit to agree on |

`collect` follows the imports itself. If the plan needs a file that is not in `sources`, or one source has a comment
or a storey that was not cleared, all the sources stay behind and only the cleared drawings, resources and font go.
Nothing is cut out of a source, since the rest would be another file. `collect` then exits 1 and tells the
sender which file it was. The set and the order give the reason only, under `withheld`.

`receive` answers three questions apart:

| Answer | `yes` means |
| --- | --- |
| `sources` | Every source, resource and font is the one in the order, byte for byte |
| `redraw` | The sources draw each file again, byte for byte |
| `nextEdit` | Both edits above put each opening where the sender's source put it |

The places of an opening are compared to 1 mm, as everywhere on this page, since a plan's grid moves them that much.

A source that says `at 3000 from start` in place of `at center` gives `redraw` yes and the other two no.
`answer` is `complete` only when all three are yes and `findings` is empty, and only then is the exit code 0. It is
`drawings only` when the sender held the sources back, `refused` when something is wrong and `unknown`
when something could not be checked. `findings` names each file with a `code`:

| `code` | What it means |
| --- | --- |
| `differs-from-order` | Other bytes than agreed. `listAgrees` is true when somebody worked the digest in the set out again |
| `missing`, `module-missing` | A file of the order, or one that a source imports, is not there |
| `wrong-storey` | A drawing is listed under another storey. When its bytes are another storey's, `redraw` gives that storey in `shows` |
| `path-twice`, `path-leaves-folder`, `path-not-plain`, `link` | Two entries, or folders above them, are one on some system, or a path leads elsewhere. For the first three nothing is opened |
| `not-listed`, `file-not-listed`, `not-in-order` | The list, the folder and the order do not name the same files |
| `wrong-tool`, `wrong-entry`, `wrong-options`, `wrong-use`, `wrong-digest`, `wrong-size`, `gaps-changed`, `list-differs` | The list says something else than the order. The order counts |
| `list-unreadable`, `not-readable`, `too-many-files`, `too-large` | The set cannot be read within the limits |

The order is the only thing that can show a swap, so an order found inside the folder is refused. From a program,
`handTo(folder, order)` receives in a new process without your environment variables.

- Comments and `level` blocks are the only things looked for. Names, labels, a `reason`, unused components and what
  stands outside the `level` blocks leave with the file, and some of it is drawn. Read them before you clear a source.
- An `.arch` file, or any file the plan imports, cannot go as a resource or as the font. Others are sent as they are. Nothing looks inside them, and nothing checks the font's licence.
- The same version of ArchLang has to redraw the files. With another one `redraw` is `unknown`. An SVG or a DXF
  names its font and does not hold it. Another version of the optional `pdfkit` can give other PDF bytes.
- `nextEdit` has the limits below, so it stays `unknown` for a plan with storeys. It does not look at heights.
- A set holds up to 64 files of 16 MiB each and 32 MiB together. It is not signed, packed into one file or encrypted.

## Limits

Each plan is one file of up to 65,536 characters with a paper size, one storey without a `level`
block, four straight walls around one rectangle and up to 64 openings. Positions read are `at center`,
a plain number and a number `from start` or `from end`. Any other form is `cannot tell`. The edit
rewrites literal numbers in the walls and the room. If they are names, `refused` says so and the
expected centre is still given. The [tests](../../../test/interchange-next-edit.test.ts) compare these
answers with the compiler's own positions.

## Is this draft really that sheet?

A program read a sheet and wrote a plan. It compiles without a warning, but one window is 300 mm off and
another was never read. [`lint` cannot tell](../../../docs/recognition-to-plan-json.md#what-the-checks-do-and-do-not-tell-you),
because it has not seen the sheet. This example holds the draft against a list of what should be there
and lengths taken from the sheet itself. It asks both ways, so it also lists what is missing and what nobody asked for.

```sh
node compare-input.mjs survey.json recognised.json
node compare-input.mjs survey.json corrected.arch
node compare-input.mjs underlay.json
```

The draft is `.arch` or Plan JSON. The command prints JSON and writes no files. It exits 0 only when
`coverage.complete` is true, 1 when anything is open and 2 when it cannot read a file.

| Object in [survey.json](survey.json) | On the sheet | [recognised.json](recognised.json) | `status` |
| --- | --- | --- | --- |
| W1, centre | 3000 | 3300 | `changed`, `offMm` 300 |
| W1, width | 1200 | 1200 | `kept` |
| W2 | 4000 on the south wall | Not there | `not expressed` |
| North wall, height | 2700 in a note | Not written | `not expressed` |

[corrected.arch](corrected.arch) agrees on all 13 properties. [underlay.json](underlay.json) is a scan without
a scale and no draft. Nothing in it is checked, and each place that was read keeps its pixels for the day a scale turns up.

### What goes into the survey

- `checklist`, what should be there and who says so. Make it from the originals or on site, not from the draft.
  `total` is the number of objects there should be, or null if nobody knows. `properties` names what is
  compared and `toleranceMm`, up to 100, how far apart is still the same.
- `evidence`, [the record of sheets, revisions and statements](../../quantity-review/README.md#what-the-host-supplies).
  Labels, schedules and notes go here, with `width`, `thickness`, `height`, `sill` or `head` as the property.
- `views`. Each drawing on a sheet has its own unit, scale and layers, and two `anchors`: points whose place
  in the building is known, in the draft's coordinates. `checks` are more such points. `y` says
  whether the sheet counts down the page, like an image, or up, like a PDF. For a mirrored view give the
  other one. `readTo` is the smallest step that could be read on it.
- `readings`, points on a view in the sheet's own unit. `by` is `measured`, or `recognised` if the program
  that wrote the draft also supplied the point.
- `matches`, for an object with another name in the draft. Otherwise an object pairs with the same name, or its
  `mark`, on the same storey. A generated name such as `window_2` never pairs by itself. `edge` picks one
  side of a wall with several, counted from 0.

| Kind | Properties |
| --- | --- |
| `window`, `door`, `opening` | `centre` (1 point), `width` (2), `sill`, `head` |
| `wall` | `line` (its 2 ends), `thickness` (2), `height` |
| `room` | `corners` (2 opposite ones, for a room drawn with `size`) |

### What comes back

`status` has the [meanings above](#what-each-one-can-still-tell), with the sheet as the source. A position that is `kept`
is in the right place. What it follows is still unknown. `number only` is a number in the draft that nobody read on
the originals, or a height that it states for the storey or the plan and not on the wall. `originals` gives the sheet, revision, place,
view, layer, unit, scale and raw points behind each answer.

Only `checked: true` counts. A value can be `kept` and still not be checked, and `reason` says why.

| Looks right | But |
| --- | --- |
| The draft agrees with the view | Nothing but the two anchors fixed its scale, or an anchor came from the draft |
| The third point fits | It lies on the line of the anchors, where a mirrored view would fit as well, or the object lies farther out, or farther from that line |
| The window is where it was measured | That point also set the scale, or the recogniser supplied it |
| The label and the draft agree | A measurement beside the label could not be used, because its view has the wrong scale or its layer was not read. A confirmation that looked at both places settles it |
| The label and the draft say 1200 | The drawing measures 1120. `draftAgreesWith` names the side and the question stays open until a confirmation has looked at both |
| The wall is 3000 high | No sheet says so. 3000 is the default |
| The wall is in the draft | It is marked `status demolish`, or an `open between` takes up all of it |
| Every listed object is there | The list is short, its `total` is null or it was made from the draft |
| There are two windows | Both names lead to one (`merged`), one is drawn as two (`split`), or one is on another storey |

A length taken at the scale of another view shows as `changed`, and `fitsScaleOf` names the view that it fits.
`notOnList` has the draft's elements and the evidence's objects that the checklist leaves out. `notLookedAt` counts the draft's other
kinds and storeys, and lists the evidence's objects on other storeys, layers that were not read and statements with a property that is not compared. `notAsked` gives the
properties nobody put on the list, so check it before you rely on `complete`.

The script takes the survey's word for who measured what. It reads no image, PDF or DXF, and corrects nothing. Curved walls and rooms of
other shapes are `cannot tell`. A survey has up to 524,288 characters, 500 objects, 50 views and 800 readings. Its
`evidence` keeps [its own limits](../../quantity-review/README.md#what-comes-back). A draft has up to 65,536 characters
of `.arch`, no `import` and up to 2000 elements. Together they make
up to 10,000 pairs of an object and an element. Lists are cut at 20 with a `LeftOut` count. The
[tests](../../../test/interchange-compare-input.test.ts) try each row of this table.

## The draft came from a DXF

See [two DXF files, two questions](cad-cases.md). It reads walls and window blocks out of a plan DXF whose layers
you name and hands them to the comparison above. It also shows why a surveyor's mesh needs another check.
