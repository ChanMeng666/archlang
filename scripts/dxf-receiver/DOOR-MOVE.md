# A partition and its door moved, checked by the person who receives the DXF

You move a partition 500 mm and its door goes with it. The person who gets the DXF needs to know that
the opening in the wall, the door leaf and the swing arc all moved, by that distance, and that the
front door and the window stayed where they were. This example measures each of those from the
lines and arcs in the file. It runs on your machine and sends nothing anywhere.

The drawing is [moved-partition.arch](moved-partition.arch): a bedroom and a living room with a
partition at 4500 mm. The change moves it to 5000. The door `inside` is placed `between` the two rooms,
so it follows. The door `entry` and the window `east` must not move.

## Try it

You need this checkout with its Node development dependencies, and a Python environment with
[`e2e/requirements.txt`](../../e2e/requirements.txt) installed. From the repository root:

```sh
export ARCHLANG_DXF_PYTHON=/path/to/venv/bin/python
node --import tsx scripts/dxf-receiver/door-move.ts --send handoff
node --import tsx scripts/dxf-receiver/door-move.ts --receive handoff > report.json
```

`--send` writes both sources, a DXF of each and `record.json`. The record holds the order (which
doors, and by how much), the drawing scale of each file and the SHA-256 of every file. `--receive`
reads only that folder.

| `verdict` | Exit code | Meaning |
| --- | ---: | --- |
| `moved together` | 0 | Every part was found once, where the source puts it, and moved as ordered. |
| `failed` | 1 | The files show something wrong. |
| `undetermined` | 3 | The files do not settle it. Nothing was assumed. |
| none | 4 | The check did not run, for example because Python has no ezdxf. The reason is on standard error, and it says nothing about the files. |

A wrong command line exits with 2.

## What is measured

Each part is measured in both files, and the difference is the distance it moved.

| Part | Read from |
| --- | --- |
| The opening's two edges | The nearest wall end on either side of the door, and the wall faces that run on from it. No wall line may run through the opening between them. |
| The leaf | The line from the hinge to the end of the open leaf, and the outline round it |
| The swing arc | Its centre, its two ends and its middle |
| A window | The opening's two edges and the glazing lines |

Blocks are opened first, with their insertion point, base point, turn, scale and mirroring, also
when one block holds another. What a block holds on layer `0` counts as being on the layer of its insert. A door redrawn as loose lines is read the same way.

Where each part belongs comes from the source: the opening's position and width, the direction of the wall it stands in, and
the `hinge` and `swing` read along that direction as the language reference defines them. The
exporter's own block rotation is not used for this. Two readers, the repository's group-code reader
and [ezdxf](https://ezdxf.mozman.at/) 1.4.5, must take the same lines and arcs from each file.

**Units and scale come first.** Coordinates are turned back into millimetres in the building with the
file's `$INSUNITS` and the scale in the record. The dimensions printed in the file must agree: a
dimension that prints 9000 has to span 9000 mm after the conversion. An unknown unit, a missing scale, a
contradiction or a file with no dimension gives `undetermined`.

The report's `tolerance_mm` says how closely the file fixes a point, and the centre of an arc cut into pieces. It
takes coordinates to be written to four decimals. In millimetres that is 0.0002 mm. A file in metres
gives 0.2 mm, and the same file as a sheet at 1:100 gives 20 mm, which could hide a door that is out of place.
Past 1 mm the answer is `undetermined`.

**An arc cut into straight pieces** is accepted as an open polyline of at least two pieces. The circle is fitted to the
polyline's own points. The report gives the number of pieces and `error_mm`, the most the pieces
can lie away from the true arc. For a 900 mm door in 16 pieces that is about 1.1 mm. When the arc is
there only as loose lines, the answer is `undetermined`.

## Mistakes it catches

When a part can be identified, the finding names it by type, handle, layer and block and gives its
expected and measured positions and the difference in millimetres. The check catches these mistakes
even when the sender has recomputed the file's SHA-256.

- **Only the old swing arc.** The opening and the leaf moved and the arc did not.
- **Only the old leaf.** The opening and the arc moved and the leaf did not.
- **The whole old drawing** under the new name.
- **The same block on another layer.** The door is in the right place and its insert is not on `A-DOOR`.

It also reports an old leaf or arc left in the file beside the new ones, on any layer and also as a
polyline; an old wall line left on a wall layer; a wall line across the opening; and a front door or window that moved.

Two equal-width doors can use the same block. The check measures each insertion where it is drawn.
An opening edge or wall face that still serves a neighbouring opening may stay. A wall arc is checked
against the opening along its actual sweep.

If a readable drawing lacks a part at the required position, the check returns `failed`. For example,
if both doors moved but both swing arcs stayed behind, the receiver can see that neither door has its
arc. If the receiver cannot tell which stray arc belongs to which door, each arc displacement is `null`.

When two arcs or two leaves fit the same door at the required position, the result is `undetermined`
unless the check proves another error. A shared opening with no wall end between the doors leaves
the dividing edge unknown. The receiver still measures the outer edges and their wall faces.
A measured part that stayed in place has a displacement of `[0, 0]`. Resending the old drawing when
a move was ordered still fails the check.

A possible old swing fitted from straight pieces on another layer has the same precision requirement
as one on the door layer. A trimmed arc must overlap the old swing. An unread curve or block on any
layer, or a disagreement between the readers, leaves the result `undetermined` unless there is a proven
error. So does a coordinate that is not a finite number: the finding names the entity, and the rest of the
drawing is still compared. The exception for whole circles is below.

## What a pass does not tell you

- Whether a layer is switched off or frozen.
- Walls that hold no opening, and the wall's hatch.
- Door tags, schedules and the dimensions' positions.
- Whole circles outside door, window and wall families. Both readers ignore these `CIRCLE` entities.
  In a door, window or wall family, a `CIRCLE` is unread and gives `undetermined` on an otherwise
  correct drawing. The family includes the layers and block names of enclosing inserts.
- Any CAD program: none was run.

It reads hinged doors and windows in straight walls, at any angle, from ASCII DXF. Another kind of door or a
curved wall is reported as "cannot read". The report says whether each file is byte for byte what
this checkout exports (`sameAsOwnExport`). That is information only: a converted copy is measured, not refused.
