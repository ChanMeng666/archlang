# One door made wider, checked by the person who receives the DXF

You change one door in a plan and send the new DXF to someone who works in CAD. They need to know
that the door they asked for is the one that changed, that nothing else moved, and that the file in
front of them is the file you sent. This example does that check from files alone. It runs on your
machine and sends nothing anywhere.

The drawing is [two-storey.arch](two-storey.arch): two storeys, two rooms on each ("Café" and
"书房"), and a door called `inner`, 900 mm wide, on both. The change is one number: `inner` on level 1
becomes 1000 mm. Level 2 keeps its own `inner` at 900 mm.

## Try it

You need this checkout with its Node development dependencies, and a Python environment with
[`e2e/requirements.txt`](../../e2e/requirements.txt) installed. From the repository root:

```sh
export ARCHLANG_DXF_PYTHON=/path/to/venv/bin/python
node --import tsx scripts/dxf-receiver/door-change.ts --send handoff
node --import tsx scripts/dxf-receiver/door-change.ts --receive handoff > report.json
```

On Windows, use Command Prompt (`cmd.exe`) and `set "ARCHLANG_DXF_PYTHON=C:\path\to\venv\Scripts\python.exe"`.

`--send` writes a folder with seven files: the source before and after (`before.arch`, `after.arch`),
one DXF per storey for each, and `record.json`, which says where every file came from. Copy the
folder to the receiver however you like. `--receive` reads only that folder. It exits 1 when
anything is wrong and prints what it found either way. A file that is missing, cut short or not
what this example reads is a line in the report, not a crash.

## What the receiver checks

Two readers open each DXF before anything repairs or saves it: the repository's own group-code
reader, and [ezdxf](https://ezdxf.mozman.at/) 1.4.5. They must agree on every fact below, or the
check fails with "readers disagree". It also fails when ezdxf cannot save one of the three test
edits, or when saving loses a fact. The report names both versions.

| Question | How it is answered |
| --- | --- |
| Is the record about these files? | The receiver compiles the source itself and compares the record with what it gets, field by field: the hashes, and every door's and room's id, position, width and area. An empty record, one for an earlier source, or one that is wrong about a door is refused as a stale record, with the fields named. |
| Is this the file that was sent? | The SHA-256 of the received bytes equals the one the receiver gets by exporting the source again. |
| Is the change the one stated? | `record.json` states the change (level, id, from, to). The two sources must differ in that door's width and in nothing else the record covers. |
| Is it in millimetres? | The header's `$INSUNITS` is 4. |
| Is each door there, at its width? | Each door in the source is looked up at its own position. Its width is measured twice: the swing arc's radius in the block, and the gap between the two wall ends at the opening. Both must match the source to 0.0001 mm, the precision the file is written to. A block the file scales or mirrors is reported. |
| Is it hung and opening the right way? | Which side the hinge is on and which way the leaf opens are read from what the block draws: the swing arc's centre and the open leaf's end. They must be where the source's `hinge` and `swing` put them. |
| Are the walls on their layers? | Wall lines exist on `A-WALL-EXTR` and `A-WALL-INTR`. |
| Is each room's outline right? | Each room has one closed outline that carries its id. It must be on `A-AREA`, carry the room's name, have this storey's wall centrelines as corners (to 0.0001 mm), and enclose the source's area at the two decimals the source states (24 and 30 m² on level 1). Each of these has its own line in the report. |
| Is the printed area right? | The net figure under each name (22.3 and 28.1 m²) is compared with the source separately. A correct outline does not excuse a wrong figure. |
| Did the names survive? | "Café" and "书房" are stored as ASCII escapes (`\U+4E66\U+623F`) and both readers turn them back. |
| Did only the door change? | Every entity that differs between the two level 1 files is sorted under a cause. Anything without one fails the check. Block definitions are compared too: a door hung on the other side has the same placement line in the file, and only its block differs. |

For this change the two level 1 files differ in 14 entities each way, and all of them belong to the
door: its block, six wall lines and one hatch where the opening got wider, the door's tag with its
box, and the width cell in the door schedule. The check also moves the old opening's two wall ends
out by 50 mm each and confirms that this gives exactly the new wall. Both files state the drawing's
extents and they are the same, the door is hung and opens as before, and the level 2 file is the
same byte for byte.

A storey's number, a door's id and the source it came from are not in a DXF. The record pairs them:
source SHA-256, level, the chain of placed components (none here), kind and id, with the position
where the object must be found. The check never picks the nearest object.

## Mistakes it catches

Each of these was planted in the changed file and is reported by name:

- **Widened the wrong one of two equal doors.** The wider block sits at the other 900 mm door of
  the same wall. Both doors are reported: the swing no longer matches the wall gap.
- **One room loop deleted.** The room is reported as having no outline.
- **Units stated as centimetres.** Reported from the header before any length is trusted.
- **The other storey's room of the same name.** Same id, same label, another storey's corners.
  Reported because the corners are not this storey's centrelines.

It also refuses the level 2 file handed in as level 1, the change made on level 2 instead, the
"before" file under the "after" name, and a door that was re-hung or made to open the other way
along with the widening. A copy with Windows line endings reads the same and is still
reported as "not the original", because its bytes differ.

## What this does not tell you

- **No CAD program was run.** AutoCAD, the ODA File Converter, other CAD programs and a plotted
  sheet are blank in the report (`notMeasured`), not passed.
- **A saved copy is not the original.** ezdxf can change a door's position, a loop's corner and a
  text and read them back after saving. Saving without any edit keeps every fact above and still
  changes the bytes. The report lists these as two answers (`writeBack`).
- **ezdxf does not redraw.** To repeat this change by hand in CAD, the receiver would have to:
  swap the door block for the wider one, or draw it; move both wall ends at the opening and re-cut
  the wall hatch; retype the door's tag and the schedule's width cell. Sending the changed source and
  exporting again avoids all three.
- **This is one small drawing, and the readers are not general DXF readers.** They read ASCII DXF
  as ArchLang writes it: hinged doors at a quarter turn in straight walls, and straight room outlines.
  A sliding or folding door, a door at another angle, a curved outline, a file cut short, or
  outline data that is not the room's id and name is reported as "cannot read". Nothing is guessed.
- **A door's handing is read for the four cases of this export** (hinge left or right, opening in
  or out). A block drawn another way is reported as not matching, not interpreted.

## Using the steps with another tool

The report keeps three kinds of loss apart, so the same steps can compare tools:

- `notInTheOriginal`: facts the DXF never held, such as the storey's number or a door's source id.
- `lostByAnAdapter`: facts a conversion or a save removed, such as the original bytes.
- `readerCannot`: things a reader does not do, such as regenerating a dimension.

Keep the record beside the files, hash the received bytes first, look each object up by its stated
position, and leave a cell blank when nobody measured it.
