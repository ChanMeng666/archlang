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

## Limits

Each plan is one file of up to 65,536 characters with a paper size, one storey without a `level`
block, four straight walls around one rectangle and up to 64 openings. Positions read are `at center`,
a plain number and a number `from start` or `from end`. Any other form is `cannot tell`. The edit
rewrites literal numbers in the walls and the room. If they are names, `refused` says so and the
expected centre is still given. The [tests](../../../test/interchange-next-edit.test.ts) compare these
answers with the compiler's own positions.
