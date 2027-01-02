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
