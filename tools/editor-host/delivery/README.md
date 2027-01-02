# What goes with the drawing

When a draft is chosen, someone else has to order the doors from it. These
examples work out that paperwork from one revision of a plan and the records supplied for it. The plan is
[the two-door flat](../../../docs/plans/product-roadmap/design/four-sheets.md#revisions) in its three revisions.

| Revision | What changed |
|---|---|
| A | The partition stands at x = 5000 mm and both doors are 900 mm |
| B | The inner door `inside` is widened to 1049 mm |
| C | The partition goes back to x = 4500 mm and the door goes with it |

The scripts live in this repository only. They read files, print, and write nothing. Run them from the
repository root after `npm run build`.

## The parts of each door

```sh
node tools/editor-host/delivery/parts.mjs B
node tools/editor-host/delivery/parts.mjs B --json
```

Every door has its own rows, also when two doors are the same size.

```text
Door inside, level 1
  opening.nominal      1049 mm [written] Width in the door's own line. two-doors.arch vB line 8
  frame.outside        1039 mm [computed from assumed figures] Outer edge to outer edge, along the wall. inside-node.jsonl v1 line 1
  leaf.thickness       35 mm [assumed] Synthetic horizontal section, leaf open into the bedroom. inside-node.jsonl v1 line 2
  leaf.width           unknown: inside-node.jsonl:2 does not say
```

(Four of the rows.) The front door `entry` has no records, so its frame, leaf, hinge, handle and floor level are all unknown.

| `basis` | Where the figure comes from |
|---|---|
| `written` | The number stands in the door's own line of the plan |
| `computed` | Worked out from the plan or from the records in `sources`. `assumed` is true when one of them is assumed |
| `supplied` | A record somebody supplied for this project |
| `assumed` | A record that is itself an assumption. All the records of this example are |
| `unknown` | Nobody said. `reason` tells what is missing |

The opening is the nominal one. It is not the hole left for the frame, and no part is worked out from
it. The same goes for the swing the plan draws and for a door's default height. The `reading` rows come from
[the door width example](../../door-widths/README.md): the plan's estimate, the width at the stop and the width
at the handle, each in a row of its own.

### Supply the records

One JSON object per line, so that each row can cite a file, a version and a line. See
[inside-node.jsonl](example/inside-node.jsonl) and [inside-hardware.jsonl](example/inside-hardware.jsonl).

- `id` is the part's own id, used once in the whole delivery. `part` is `frame`, `leaf`, `hinge`, `handle` or
  `floor`. `level` and `door` name the door, `<instance>.<id>` inside a placed component.
- `fits` is the door the record was made for: its nominal width, the room it opens into and its wall. `revisions`
  lists the revisions it may be used for. Leave it out if any will do.
- `basis` is `supplied` or `assumed`, and `method` says how the figures were taken.
- `zero` is the edge of the opening that positions start from, such as `north`. `reference` is the level that
  heights start from.

Leave out what you do not know. To use your own plan, call `doorParts({ id, file, source }, evidence)`. Each
entry of `evidence` is `{ file, version, text }`.

### When the records do not agree

A record that does not fit is not used. Where two say different things, the row is unknown and lists both under
`claims`. `problems` names the door, the parts and the lines.

| Code | What is wrong |
|---|---|
| `other-door` | The door has another width, room or wall than the record was made for, as when two doors' records are exchanged |
| `part-id-twice`, `part-twice` | Two records share an id, or describe the same part of one door |
| `basis-conflict`, `basis-not-on-wall` | Positions start from different edges, or from an edge the wall does not have |
| `height-basis-conflict`, `cut-misses-handle` | Heights start from different levels, or the section does not pass through the handle |
| `hinge-conflict` | The hinge is on the other edge than the plan draws |
| `handle-conflict`, `does-not-fit` | The handle's figures do not add up, or a position cannot be right |
| `other-revision`, `no-such-door`, `generated-id`, `not-one-leaf` | The record is for another revision or a door this example cannot match |

If two doors are alike in width, room and wall, or only the figures of two records were exchanged, nothing here
can tell. That takes the original documents.

### Limits

- Doors of one hinged leaf in a straight wall. Other doors are listed with their opening only.
- `resolvePlan()` gives no host wall for a door made by a component. Its wall, edges and swing are
  unknown, and a record cannot be matched to it.
- One plan file of up to 65,536 characters with up to 200 doors, eight evidence files of the same size and 400 records.
- The records are synthetic. Nothing here is a site measurement, a shop drawing or a statement that someone
  can get through.
