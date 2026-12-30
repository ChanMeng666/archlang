# Which way does this window open?

This [offline replay](check.mjs) draws one possible side-hung turn over one storey.
The dot is the pivot, the solid line is the open sash and the dashed arc traces its
free edge. Hide the **Window swing** layer in Inkscape to see the plan underneath.
This two-dimensional sketch cannot establish tap clearance, collision or usable space.

## Reproduce the question

From the repository root after `npm run build`, use a new output directory.

```sh
out=$(mktemp -d) || exit 1
node dist/cli.js compile tools/window-swing/w.arch --annotate -o "$out/w.svg"
node dist/cli.js compile tools/window-swing/w.arch -f json -o "$out/w.json"
node tools/window-swing/check.mjs tools/window-swing/w.arch tools/window-swing/host.json
node tools/window-swing/check.mjs tools/window-swing/w.arch tools/window-swing/host.json --overlay "$out/turn.svg"
```

In [w.arch](w.arch), the annotated `A-GLAZ` lines for window `w` meet at (1400, 0)
and run to (1550, ±75) mm. The chevron marks the hinged jamb. The arc of radius
900 in `A-DOOR` belongs to the door below. On a curved wall even the glazing can
contain arc commands. Count only the dashed path in the new `window-swing` group.
See [the window marks](../../src/elements/window.ts) and
[their tests](../../test/window-kinds.test.ts).

Plan JSON gives `window_kind: "casement"`, `hinge: "left"`, centre (2000, 0)
and opening width 1200 mm. `describe()` gives the exposure N. None tells us which
face the sash turns towards, how far it turns, its effective width or the pin location.
For a minimal counterexample, keep the very same plan and change only the host's
face from `right` to `left`, with a source for that choice. The 45° tip changes
from (2157.107, 707.107) to (2157.107, −707.107) mm. Both fit the same chevron.

## Supply one trial

[host.json](host.json) is synthetic. Use the explicit level (1 for a plan without
level blocks) and full authored window id, including an instance prefix such as
`b.w`. Give each of these five fields a `value` and a short, nonblank `source`.
The tool checks that a source is supplied but cannot verify its accuracy.

| Field | Meaning in the trial |
| --- | --- |
| `mode` | `turn` for casement or the turn mode of `tilt_turn`. A `tilt_turn` in `tilt` mode has no plan swing. |
| `face` | `right` or `left` looking from the resolved wall start to its end, with page y increasing down. Right of an eastbound wall is down. |
| `angleDeg` | 45 or 90 degrees from closed. |
| `sashMm` | Pivot to free edge in mm, at least 1 and no longer than the remaining opening. |
| `centrelineInsetMm` | Axis on the wall centreline, in mm from the hinged jamb towards the other jamb. Supply zero explicitly for the jamb itself. Stay on the hinged half, short of the midpoint. |

The report separates the supplied `host`, the `plan` values from `resolvePlan()`
and the derived `geometryMm`. A left hinge starts at the first jamb along the
wall, a right hinge at the last. Reversing the run reverses both the jamb order
and the face directions. For a reflected placement exchange the host's face names
to reflect the whole trial. The authored hinge travels with the run. The host
chooses the face in the final frame, independently of north and room labels.

In this example the left jamb is 2000 − 1200/2 = 1400. Trial A puts the pivot
50 mm farther along, at (1450, 0). Its 1000 mm radius puts the closed tip at
(2450, 0). At 45° each offset is 1000/√2 mm. At 90° the tip is (1450, 1000).
With a right hinge the pivot moves to (2550, 0) and the 45° tip to
(1842.893, 707.107). The [replay tests](../../test/tools-window-swing.test.ts)
check the path endpoints, radius and sweep in the SVG itself.

## Read the result

The command prints JSON. Only `--overlay` with a new file name and a `modelled`
result writes an SVG. The copy can grow its viewBox and background to fit the
arc. With the layer off, `replay(source, host)` returns the plain compiled page
for a supported trial. The script makes no edits to the source or the compiler.

- Exit 0 covers a modelled trial and `not-applicable` (fixed, tilt-only or sliding).
- Exit 1 means `unverified`. Check the reason, including missing evidence, an
  unknown hinge, an unresolved identity or an unsupported shape. Use a straight
  run on a plain plan. Curved hosts, corner legs and paper sheets are outside
  this model. The repository's internal authored-id and corner markers keep
  generated names and mitres out of the trial.
- Exit 2 covers usage and file errors. Bounded work applies to both inputs and
  the selected drawing. Source notes and ids take up to 128 characters each.

For a single trial a separate host record keeps the assumptions visible and easy
to switch off. A host with surveyed hardware could instead supply measured plan
coordinates for the axis and closed tip. A reusable joinery schedule could supply
a product's width and pivot offsets, with face and mode confirmed for each placement.
Neither alternative is implemented here.
