# HUNT-66: the DXF, PDF and GLB files, read by other people's programs

A search for errors only; no code is changed. Everything was run on `integration/batch-0102i` at `8072cef4`, built from
source. `main` at `eca7b7aa` has the same `src/` and 3D sources. The findings were run again on the published 1.91.0 and 1.90.0.

**What was read.** 747 plans of the repository that compile (every example, and the plans of the tests, fixtures and lessons) and
400 generated ones, 1,471 pages in all, each written as DXF, PDF, PNG and SVG, and 1,132 buildings as GLB, doors closed
and doors as drawn. The generated plans turn and mirror a component, stand on one to three storeys, have curved
walls, every window kind and door kind, and names in Chinese, Japanese, Korean, Greek, Cyrillic, accented Latin and CAD codes.

**With what.** ezdxf 1.4.5, LibreOffice Draw, PyMuPDF, poppler, pdf.js, the Khronos glTF validator and trimesh. None of the
repository's own readers was used.

**No file is damaged and nothing is read the wrong way round.** There are three findings. None of them is new in the batch:
all three are in 1.90.0.

## Findings

### 1 · Wrong drawing, P2 · In the SVG and the PNG, the floor opening over a stair vanishes behind the stair when another opening is written first

```arch
plan "Order" {
  room id=a at (0,0) size 9000x4000 label "Landing" uses hall
  wall id=e exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  void id=atrium at (1000,1000) size 2000x2000
  stair id=s at (7900,100) size 1000x3000 dir down
  void id=h at (7900,100) size 1000x3000 rail left
}
```

- **Actual:** the PDF draws the dashed outline and cross of `h` over the stair. In the SVG and the PNG the stair's fill covers
  them; only the balustrade is left.
- **Expected:** the same drawing in all three. Take out `atrium`, which stands 5 m away, and the SVG and the PNG
  show the cross of `h` too.
- **Why:** the SVG puts all nodes of one CAD layer in one group, and the groups stand in the order in which each layer is first met
  (`src/backends/svg-drawing.ts`, the loop over `RENDER_PASSES`). The first `void` opens `A-FLOR-OVHD` before `A-FLOR-STRS`, so every later void is drawn
  under every stair. The PDF keeps the order of the nodes. The comment in that loop describes the effect and cures it for the
  axonometric view only; ground surfaces have a cure of their own. Two overlapping surfaces of the same kind were tried
  (lawn, paving, lawn) and agree.
- **Where it shows:** `examples/showcase/library-pavilion.arch`, upper storey: an atrium and a stairwell. The cross over the
  stairwell is in the PDF and not in the picture. Apart from finding 2, it is the only one of the 747 repository
  plans where the comparison found a line in the PDF that the PNG lacks, or the reverse.
- **Since:** 1.90.0 or earlier.
- **Known?** No card found.

### 2 · Missing in the PDF, P2 · A wall's material is not drawn in the PDF, but its legend is

```arch
plan "Two materials" {
  legend
  room id=a at (0,0) size 4000x3000 label "A" uses living
  wall id=b exterior thickness 250 material brick { (0,0) (4000,0) (4000,3000) }
  wall id=c exterior thickness 250 material concrete { (4000,3000) (0,3000) (0,0) }
}
```

- **Actual:** the PDF fills both walls with one plain colour. Its legend lists brick and concrete, each with its pattern, and neither
  pattern is anywhere on the plan. Nothing is reported.
- **Expected:** the two walls can be told apart, as in the SVG, the PNG and the DXF (which has two named `HATCH` patterns); or the command and the
  reference say that they cannot.
- **Worst under `theme mono`:** walls of every material are plain white in the PDF.
- **Since:** 1.90.0 or earlier.
- **Known?** In part. The comment at the head of `src/export/pdf.ts` says that the walls' pattern "keeps a flat stand-in", and backlog RR.21 (1) is about
  the ink of `style wall`. Floors and ground were given their patterns in the PDF by RM9.114 and RM9.122. No card says that
  the material itself is lost, and the reference says only that the PDF "draws the poché in the plan's colour".

### 3 · Overprint, P3 · In the DXF, the note on room areas is written through a door that opens outward

```arch
plan "Note" {
  room id=a at (0,0) size 5000x4000 label "A" uses living
  wall id=e exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  door id=d at (1000,4000) width 900 wall e swing out
}
```

- **Actual:** "Room areas net of walls (* room outline)" runs from x -100 to about 2400 at y 4433, and the door's leaf and swing stand at
  x 550 to 1450, y 4000 to 4900. The words and the leaf cross.
- **Expected:** the note clear of the drawing, as in the SVG, the PNG and the PDF, where it is at the foot of the page.
- **Why:** `writeAreaNote` (`src/export/dxf.ts`) puts the note in the band the scale bar leaves free. It keeps clear of texts and of the
  sheet marks, and does not look at lines.
- **How often:** 9 of 755 repository pages with the note, none of 643 generated ones, which have larger margins or tables below. A plan with no
  `paper`, no dimensions on that side and a front door at the bottom is enough.
- **Since:** 1.90.0 or earlier.
- **Known?** No card found.

## Seen, not counted

- **LibreOffice puts centred and right-aligned DXF text to the right of its place**, so words in the schedule run over the column lines
  and the title block's values leave the box. It reads the first point of a `TEXT` (group 10) and ignores the alignment point
  (group 11). A file written by ezdxf itself fails there in the same way, so the fault is the reader's. A file whose group 10 held the true
  lower left corner, as AutoCAD writes it, should be right in such programs too; today both groups hold the same point.
- LibreOffice shows a name that holds `%%c` as `%%∅`. The escape is the one that ezdxf reads back exactly (RM9.527).
- ezdxf's strict `readfile` leaves `\U+00B2` as it stands in the file; its `recover` turns it into `²`. Programs built on the first
  have to call ezdxf's own decoder.
- Five of the 1,132 GLB files have a triangle less than 0.005 mm high in a wall; the thinnest, 0.0003 mm, is near the foot of a turned curved
  wall, 150 mm below the floor. The Khronos validator passes them.
- `renderPngFromSvg(svg, { width })` of the library ignores `width` without a word, since the width is read when the SVG is made. The type allows it.
- A tree, a shrub, a pergola, a bicycle and a few others are up to 345 mm larger or smaller in the 3D model than their plan symbol.

## What agreed

- **DXF opens without repair:** strict reading, the audit and the recovering reader find nothing to fix in all 1,471 files. 368 of them saved
  by ezdxf as AutoCAD 2000, 2004, 2007, 2010, 2013 and 2018 and read again are also clean, with the same number of each entity.
- **Units and counts:** millimetres and metric everywhere. Doors, windows and cased openings are as many, and as wide, as
  `describe` says on every page, but for one plan that has a door and no wall. Every room is on `A-AREA` with its id, its name and its area.
- **Wall layers:** on 629 single-storey pages every face line on `A-WALL-EXTR` and `A-WALL-INTR` belongs to a wall of that category, except for
  walls made by `walls from rooms`, for which there was nothing independent to compare with. Pages of several storeys were not checked for this.
- **Outer size:** the walls in the DXF have the size of `bbox_outer`. The exceptions are rooms without walls and the bends and curved
  ends that the reference lists.
- **Dimensions:** the length that each `DIMENSION` measures is the number it shows.
- **Words:** every text of the SVG is in the DXF, apart from the scale bar's, and in the PDF. Three programs read the PDF. The only
  character lost there is one that no embedded font has (✓), and the command warns of it.
- **Lines:** every line of the DXF, blocks taken apart, was laid over the PNG, and the other way round. What the PNG does not show is
  covered there by something drawn over it. Nothing else differs but the scale bar, which the DXF leaves out on purpose.
- **Turned and mirrored components:** 300 units, each turned three ways, mirrored two ways and both, were compared with the
  plain unit turned or mirrored by an independent script: 1,800 pairs, no door, window or fixture the wrong way round.
- **PDF pages:** one page each, the paper's size and the scale `describe` reports. A page is larger than its paper only where
  `drawing_fits` is `false`. Apart from findings 1 and 2 the PDF and the PNG show the same lines.
- **Storeys:** a room named on one storey only was never found on another storey's page. In 3D each storey stands above the one below it.
- **GLB:** the Khronos validator has no error, warning or note on 2,264 files. Every shell is closed, no face or normal is turned round, and no part
  is without a material. Ids are those of `describe`, but for a window that a low roof leaves no room for, which `build --json` lists.
- **GLB from above against the DXF:** walls, open door leaves and the shape and hand of catalogued furniture lie on each other
  on every storey, within 6 mm for walls, 60 mm for furniture and 130 mm for doors, but for the pieces listed above. Attic walls cut by a roof slope are the exception, and are right.

## What was not done

- AutoCAD and the ODA converter were not available: "no repair" is what ezdxf says. LibreOffice opened five files, judged by eye.
- Colours and lineweights in the DXF, and hatch patterns in any format, were not compared, only looked at on some pages.
- The PNG was taken as the picture to compare with. The SVG was not drawn in a browser.
- In 3D, doors were compared by the nearest line of any door, so a small shift would not show, and furniture without a catalogued symbol was not compared.
- Overlays, the axonometric view, `--theme`, `--storey`, the replay, sections, Windows and macOS, and the playground's exports were not tried.
- The vitest suites, e2e and benchmarks were not run; they are CI's.
