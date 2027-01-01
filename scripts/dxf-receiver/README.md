# Receiving a two-room DXF

A floor plan can look complete after a handoff even when a CAD editor can only select individual
strokes. This example checks the model-space objects against an order for
[Partition](partition.arch). It runs locally from this checkout and sends nothing over the network.

## Try the handoff

Use the checkout's Node development dependencies and a Python environment prepared with
[`e2e/requirements.txt`](../../e2e/requirements.txt). The second reader is
[ezdxf](https://ezdxf.mozman.at/) (MIT, development only). The first reads the ASCII group codes
with the repository's [TypeScript reader](../../test/helpers/dxf.ts). The report records both
the Node and ezdxf versions. From the repository root, point the script at that Python interpreter.

On a POSIX shell, run

```sh
export ARCHLANG_DXF_PYTHON=/path/to/venv/bin/python
node --import tsx scripts/dxf-receiver/example.ts > report.json
```

On Windows, use Command Prompt (`cmd.exe`) so redirection preserves the JSON bytes.

```bat
set "ARCHLANG_DXF_PYTHON=C:\path\to\venv\Scripts\python.exe"
node --import tsx scripts/dxf-receiver/example.ts > report.json
```

To try a file transfer, export the same source on the sender and keep `report.json` alongside it.

```sh
npm run cli -- compile scripts/dxf-receiver/partition.arch -f dxf -o partition.dxf --json
```

On the receiver, with the same checkout, run

```sh
node --import tsx scripts/dxf-receiver/example.ts partition.dxf report.json
```

The receiver recompiles the local source. It compares the sender's `reference` with that fresh
export and hashes the received bytes before any repair or save. A different source, dependency set,
storey, option, unit or file digest appears in `mismatches`. A different DXF can still have the
right object counts. Reject it as the original even then. Digests identify content and cannot
authenticate a sender.

With a file, an identity, unit or object mismatch exits 1. Without a file the command checks the
original and reports the three copy experiments alongside it. The readers must agree on every
inventory in either mode. A failed reader stops the comparison. Use trusted copies of this small
straight-edged example only. It has one implicit storey (`single`), no imports (`{}`), millimetres,
`drawingOnly: false` and `roomAreas: true`.

## Read the report

These are observations for this drawing. A future transfer can retain more information.

| Scene passed to `toDxf` | Linear dimensions | Door inserts | Window inserts | Closed room loops | Area basis note | Room names and figures |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 16 | 2 | 2 | 2 | 1 | 4 |
| Object spread | 0 | 0 | 0 | 0 | 1 | 4 |
| `structuredClone` | 0 | 0 | 0 | 0 | 0 | 4 |
| JSON round trip | 0 | 0 | 0 | 0 | 0 | 4 |

Each class lists the expected and received counts, the observed rows, any missing or extra rows
and a recovery step. The first field of each row is its CAD layer. A misplaced object can produce
`wrong layer` with unchanged totals. Check the header separately. `$INSUNITS` must be 4 before using
the coordinates as millimetres.

- **Dimensions** carry the type from group 70 and a flag for a nonempty referenced block.
  Type 0 on `A-ANNO-DIMS` means rotated linear. The printed digits and lines of an exploded
  dimension cannot tell an editor which points it measured.
- **Doors and windows** carry the block name, insertion point in DXF coordinates (Y up) and
  definition flag. The two `WINDOW-1500` inserts share a definition. Their X coordinates
  (2000 and 8000 mm) distinguish them. A block name alone cannot recover a source ID.
- **Room loops** carry the `ARCHLANG` XDATA ID and label, closure flag and centreline area.
  The readers measure each straight polygon in mm² and divide by 1,000,000. Living and Study
  enclose 36 and 60 m². Compare those with `describe().rooms[].area_m2`.
- **Room text** uses net areas of 33.93 and 57.33 m², displayed as 33.9 and 57.3 m².
  The separate note reads “Room areas net of walls (* room outline)”. The asterisk marks a
  fallback to the room outline. A surviving note cannot stand in for missing loops.

A requested class with zero expected objects can match, as with a wall-only plan. Set a class to
`"not requested"` when the order omits it, for example loops with `roomAreas: false` or the sheet
note with `drawingOnly: true`. Leave unknown expectations out for `unchecked`. Neither reports a
loss. Set the order from the source and agreed deliverables before inspecting a copy.

| Evidence | What it establishes |
| --- | --- |
| `readable` | Both readers extracted the same rows from the same input. A clean compile alone says nothing about whether the objects survived. |
| `edits` | ezdxf edits one object per available class, saves a temporary DXF and reopens it to check the same object by handle. It shifts an insertion point or loop vertex by 1 mm, or changes dimension override text or a text value. A lost edit reads `failed`. An absent class is unchecked. |
| `textRoundTrip` | ezdxf separately wrote and reread the unedited drawing in memory and compared model-space `TEXT` strings with multiplicity, decoding the square sign. This includes only the strings that arrived. |
| Unchecked | CAD regeneration and associativity, saving edits in a target editor, byte fidelity, font metrics, glyphs and plotting. |

## Recover missing objects

Export the DXF in the process that holds the original Scene. A spread drops non-enumerable
`parts`, which group dimensions and inserts. The room shapes belong to the original object in a
weak map. The note uses a symbol key that survives spread and is lost in the other two copies.

If another process must export, send the editable source and the exact bytes of each resolved
import. Record each import path and SHA-256 in `dependencies`, the chosen level, units and
options. Recreate that resolution environment, compile again and export the selected original
page with the agreed options. Keep the source for later edits to wall relationships, room intent
and automatic dimensions. A handle in one DXF cannot restore those relationships.

## After a change

[A partition and its door moved](DOOR-MOVE.md) measures the opening, the leaf and the swing arc in
both files and checks that they moved together.

Three more checks use the two-storey drawing [two-storey.arch](two-storey.arch).

- [One door made wider](DOOR-CHANGE.md): the receiver checks from files that only that door changed.
- [One window made wider](WINDOW-VIEWS.md): the same window measured in the plan, the elevation and
  the schedule.
- [Follow one window through three sheets](WINDOW-PAGES.md) checks the printed drawing numbers
  and where the links in a standalone HTML file land.
