# From text to a DXF floor plan, open source

To turn text into a DXF floor plan, write the plan in ArchLang, an open-source (MIT) language for
floor plans, and compile it with `-f dxf`:
`npx -y @chanmeng666/archlang compile plan.arch -f dxf -o plan.dxf`. The file is ASCII DXF in
millimetres, with walls, doors, windows, floors and dimensions on separate named layers, so a CAD
program inserts the plan at true size and you can switch the layers on and off. DXF output needs
nothing beyond the npm package.

ArchLang was created by [Chan Meng](https://github.com/ChanMeng666). The same `.arch` file also
compiles to SVG, PDF and PNG.

## A plan written as text

A two-room cabin: a living room and a bedroom, with the walls derived from the rooms and an overall
dimension chain. Edit it below and it recompiles in your browser.

```arch
plan "Two-room cabin" {
  units mm
  grid 50
  north up
  room id=main  at (0,0)       size 4800x3600 label "Living" uses living
  room id=sleep right-of main  size 3000x3600 label "Bedroom" uses bedroom
  walls from rooms exterior 200 partition 100
  door on main.bottom at center width 900 swing into main
  door between main and sleep at 1800 from start width 800 swing into sleep
  window on main.top width 1800
  window on sleep.top width 1200
  dims auto overall
}
```

Before exporting, check it reads as intended:

```bash
npx -y @chanmeng666/archlang describe cabin.arch --json
npx -y @chanmeng666/archlang lint cabin.arch --json
```

`describe` reports 2 rooms, 2 doors and 2 windows; 28.08 m² measured on the wall centrelines
(living 17.28 m², bedroom 10.8 m²) and 25.5 m² net; and both rooms reachable from the front door.
`lint` reports no warnings. The bundled
[studio example](https://playground.archlang.uk/examples/studio.html) is a larger, furnished plan
of the same kind.

## Export it

```bash
npx -y @chanmeng666/archlang compile cabin.arch -f dxf -o cabin.dxf
```

The command writes `cabin.dxf` beside the source. Add `--json` and the command prints a JSON
result (`ok`, the output path, the byte count and any diagnostics), which is what an agent reads. In the [playground](https://playground.archlang.uk),
the download menu has a DXF option that writes the same kind of file from the browser.

## What the DXF carries

As the [language reference](/reference) states it:

- **Format and units.** ASCII DXF headed AutoCAD 2000 (`AC1015`). The header declares
  `$INSUNITS` 4 (millimetres) and `$MEASUREMENT` 1 (metric), so the plan is inserted at true size.
- **Layers by discipline**, in the NCS style: `A-` for architecture (`A-DOOR`, `A-GLAZ`,
  `A-FLOR`, `A-ANNO-DIMS`, and others), `L-` and `C-` for landscape and civil ground, and `V-` for
  an axonometric view.
- **Walls on two layers.** A wall of category `exterior` goes on `A-WALL-EXTR` and every other wall
  on `A-WALL-INTR`, so you can freeze the partitions and keep the envelope. A remodel's demolished
  and new walls go on `A-WALL-DEMO` and `A-WALL-NEWW`. From the library,
  `toDxf(scene, { loadBearingLayer: true })` also files each wall the author annotated `load_bearing`
  on `A-WALL-LOAD` (`A-WALL-LOAD-NEWW` or `A-WALL-LOAD-DEMO` for a new or a demolished wall). The
  layer records what the author wrote on the wall. It is an annotation, not a structural finding:
  ArchLang checks nothing about what a wall carries.
- **Blocks.** Each door, window and catalogued fixture is a `BLOCK` with one `INSERT`, named by what
  it is, such as `DOOR-HINGED-900` or `WINDOW-FIXED-1500`. One door shape used four times is one
  block with four inserts.
- **Dimensions.** A `dim` or `dims auto` figure with nonzero length is a `DIMENSION` entity
  that measures along its own line. A zero-length dimension uses plain `LINE` and `TEXT` entities.

The cabin's file uses nine of those layers, `A-WALL-EXTR`, `A-WALL-INTR`, `A-DOOR`, `A-GLAZ`,
`A-FLOR`, `A-AREA`, `A-ANNO-DIMS`, `A-ANNO-TEXT` and `A-ANNO-NRTH`, the north arrow's. Each room has a closed centreline
polyline on the non-plotting layer `A-AREA`. Measure those loops once, leaving the separate
`A-FLOR` strokes out of the sum. The `ARCHLANG` XDATA on each loop holds its room id and
label as a JSON pair. Compiling the same source again gives the same bytes.

## Check what the receiver can edit

When using the library, call `toDxf(scene, { roomAreas: true })` on the Scene returned by
`compile` before sending the drawing to another process. Copying the Scene can leave visible
lines where the original had dimensions and door or window blocks. Room outlines can disappear
even when the area text remains. To export elsewhere, send the source and its imports and
compile them there.

The [offline receiver example](https://github.com/ChanMeng666/archlang/tree/main/scripts/dxf-receiver)
checks a two-room drawing with two independent readers. It shows which objects survived, which
properties ezdxf can change and read back, and which text survived a separate save and read,
but it does not test saving edits in a CAD program.

## Where it opens

Any CAD program that reads DXF. The repository's CI reads every exported file with
[ezdxf](https://ezdxf.mozman.at/), an independent DXF reader. The file is a complete AutoCAD 2000
file, with handles, owners and an `OBJECTS` section. A patterned hatch names its standard pattern
and carries the pattern's lines, scaled to the spacing the SVG draws, so a reader with no pattern
library draws it too. Open it in the CAD program you use before you rely on it.

The DXF holds the same 2D drawing as the SVG, as lines, polylines, arcs, text, blocks and dimensions; walls
arrive as linework on their layers, not as wall objects. The plan is a concept or scheme-stage
drawing, not a construction document.

## FAQ

### Can I convert text to a DXF floor plan for free?

Yes. ArchLang is MIT-licensed and runs from npm with `npx`, so
`npx -y @chanmeng666/archlang compile plan.arch -f dxf -o plan.dxf` needs no account and no
licence fee.

### What units does the DXF use?

Millimetres. The header sets `$INSUNITS` to 4 and `$MEASUREMENT` to 1 (metric), and every size in
the `.arch` source is in millimetres, so a 4800 mm room is 4800 drawing units long.

### Can an AI agent produce the DXF?

Yes. An agent with a shell runs the same `compile … -f dxf` command after it has checked the plan
with `describe` and `lint`. Neither MCP server returns DXF text. The hosted server's `link` tool
returns a link that downloads the DXF file, one file a storey; opening it sends the plan to
`mcp.archlang.uk`. On either server `link` also opens the plan in the playground, where the DXF and
a PDF can be downloaded. DXF and vector PDF also come from the CLI and the library.

### Does it export DWG or IFC?

No. The formats are SVG, DXF, PDF, PNG and an ASCII preview. For IFC, the community package
[archlang-ifc](https://www.npmjs.com/package/archlang-ifc) writes a plan as an IFC4 file (independent, not
reviewed by ArchLang's maintainers).

## Next

- [Floor plans as code](/floor-plans-as-code): writing and compiling a plan.
- [Language reference](/reference): every statement, and the export details in full.
- [Generate a floor plan with a coding agent](/floor-plan-with-a-coding-agent): let the agent write the plan.
