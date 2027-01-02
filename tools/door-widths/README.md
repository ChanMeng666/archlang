# How wide is each door, and who says so

This [offline script](check.mjs) gives every doorway of a plan a row of its own. Each row keeps three
widths apart. One is estimated from the plan. Two are read off a section you supply, at the stop and
at the handle. None of them fills in for another.

It lives in this repository only and is not part of the npm package. From the repository root after `npm run build`:

```sh
node tools/door-widths/check.mjs tools/door-widths/example.arch tools/door-widths/section.json
node tools/door-widths/check.mjs tools/door-widths/example.arch tools/door-widths/section.json --json
```

The [example](example.arch) walks from a 900 mm front door through a cased opening to a 1049 mm
bedroom door. [section.json](section.json) is synthetic and covers the bedroom door alone.

```text
Level 1
  front: hinged, 1 leaf, outside to entry
    drawn width     900 mm
    plan estimate   840 mm (900 mm, less 60 mm once)
    at the stop     unknown, no section supplied for this door
    at the handle   unknown, no section supplied for this door
  inside: hinged, 1 leaf, hall to bed
    drawn width     1049 mm
    plan estimate   989 mm (1049 mm, less 60 mm once)
    at the stop     1000 mm at 90 degrees, face of the open leaf on the passage side to face of the stop on the latch side
    at the handle   955 mm at 90 degrees, outermost point of the handle on the passage side to face of the stop on the latch side
    section         Synthetic section, no built door, from hinge-side edge of the drawn opening, along the wall
```

The way to the bedroom narrows to 840 mm at `front`. That figure stands under **Route to bed**, never
in the row of `inside`. Leave out `section.json` and both readings of `inside` become unknown while
its estimate stays at 989 mm.

## The columns

| In the JSON | What it is |
|---|---|
| `nominal_mm` | The doorway as drawn (`access.edges[].nominalWidth`). Of a pair, both leaves together |
| `leaves`, `leaf_mm` | How many panels the door kind draws, and the width of the one the estimate reads. `leaf_mm` is `null` where the estimate reads the whole doorway instead (`bifold`, and `barn` or `pocket` with `slide both`). A `glazed_sliding` door with `slide both` has 4 panels, and its `leaf_mm` is the half of the doorway its middle two open. An opening has 0 leaves |
| `estimate_mm` | `access.edges[].estimatedClearWidth`, unchanged. `null` (**not measured**) for a kind of door whose number of panels the script does not know |
| `estimated_over_mm` | The width the estimate starts from, `leaf_mm` if there is one and otherwise `nominal_mm` |
| `deduction_mm`, `deductions` | What the estimate took off, and how often (0 or 1). A `double`, `sliding` or `glazed_sliding` door or a pair loses it once, from one leaf |
| `section` | Your section, with `at_stop_mm` and `at_handle_mm` worked out from its positions |
| `checks`, `checks_count` | The `lint()` warnings about this door that carry figures, at most 16, and how many there are. Each has its `code`, the door's `role` in it (`subject` or `other`) and its `values`, read with `diagnosticValues` and never from the sentence. [Error codes](../../docs/error-codes.md) lists the fields of each code |
| `missing` | The reason for every `null` in the row |
| `rooms[].route_narrowest_mm` | The narrowest figure on the widest route through the door graph. It belongs to a doorway, or on a plan with levels possibly to a stair flight. The text says **narrowest doorway** only on a plan without levels |
| `rooms[].set_by` | The one doorway that can have set that figure. `null` when several share the estimate (`same_estimate` lists up to 16) or the plan has levels, where a stair can set it |
| `rooms[].walk_narrowest_mm` | The narrowest place on the measured walk, furniture included (`circulation`) |

`status` tells whether the doorway joins two spaces. A door onto water is still listed. A
storey's `omitted` names whatever `describe()` says it did not read in full, for example
`circulation.columns_omitted`. Every walk on that storey is then printed as **not fully read**.

## Supply a section

Measure every position in mm along one line across the doorway, from one `datum`. Name the door by
its level (1 on a plan without levels) and its full id, `<instance>.<id>` inside a placed component.
For a pair use either leaf and that leaf's drawn width.

- `nominal_mm` is the drawn width the section was made for. If the plan now draws another width, the
  readings are withheld.
- `angle_deg` is how far the leaf of a `hinged` or `double` door was open. A reading is printed with its
  angle and is not converted to any other. Every other kind slides, folds or lifts. Leave the angle out
  there, or the script stops with exit 2.
- `leaf_face`, `stop` and `handle` each take `at_mm` and the `surface` that was measured. On a door that does not swing,
  `leaf_face` is the edge of the parked panel, or the jamb where the panel clears the doorway. Say in
  `surface` how far the door was open.
- `source` says who measured what.

Leave out what you do not have. The readings that need it stay unknown and name the gap. Without a
`handle` you still get the width at the stop. A handle outside the passage, a section wider than
the doorway, a second section for a door and an unknown door stop the script with exit 2.
A plan that does not compile gives its error code and exit 1. The plan has to fit in one file.

## What `describe()` does not say

The widths come from `describe()` alone, and the script works none of these out for itself.

| Not in the public result | Smallest plan that shows it | In the row |
|---|---|---|
| The allowance. Only the widths before and after it are given | Pocket doors of 40 and 50 mm both read 0 | `deduction_mm` is `null` at 0 |
| Whether the allowance or the stair set the estimate of a door `on <stair>.landing` | Doors of 1400 and 1500 mm on the landing of a 1000 mm stair both read 1000 | `deduction_mm` is `null` |
| How far a door opens | A `barn` door with `open 0` and with `open 1` gives the same facts | `angle_deg` is `null` without a section, and always on a door that does not swing |
| The stop, the handle and the face of the open leaf | Any door | `null` without a section |
| The finished width of an opening between its linings | Any `opening` | `null` |
| How many panels a door has | Only its `kind` is given | `leaves` comes from the [table of door kinds](../../docs/language-reference.md) |

The 60 mm in the example is the difference of two published widths. It is an allowance, not a
measured leaf or stop. The readings do not say whether a person or a wheelchair gets through, and the
script compares them with no rule or standard.
