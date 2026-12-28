# Can someone reach the chosen side of the bed?

The [bed review](../bed-review/README.md) checks whether a bed was kept.
This read-only host example checks one bed in the current drawing. A door can
open and the room can be reachable while the bedside is cut off.

From the repository root after `npm ci` and `npm run build`, run one trial.

```sh
node --import tsx tools/bed-access/check.mjs clear
node --import tsx tools/bed-access/check.mjs cabinet
node --import tsx tools/bed-access/check.mjs pinch
node --import tsx tools/bed-access/check.mjs separated
node --import tsx tools/bed-access/check.mjs unknown
```

Each prints one JSON report and exits 0, including a blocked or unverified
reading. Missing, unknown or extra arguments give usage and exit 2. The
example writes no file and makes no approval or compliance decision.

## Work the numbers

Every trial starts with [the same room](room.arch), in mm. The 200 mm shell
leaves floor from (100,100) to (5900,4100). The bed spans x = 4000–5500 and
y = 1100–3100. Centring 1200 on y = 2100 and going 1000 to the left gives
x = 3000–4000 and y = 1500–2700. The declared `clear sides 1000` measures
the smaller side, 5900 − 5500 = 400. Its warning says nothing about which
side the host chose.

The open leaf runs from the hinge at (0,2580) to (960,2580). Its estimated clear width
is 960 − 60 = 900, exactly the requested width. With the door open, a clear
900 mm square can go straight from centre (550,2100) to (3550,2100).
Its right edge then touches the bed at x = 4000. The square spans
x = 3100–4000 and y = 1650–2550, entirely inside the reserved area.
Reaching the outer corner (3000,1500) with the centre would leave most
of the square outside the area.

| Trial | Static furniture | Entry swing | Bedside area | Passage |
| --- | --- | --- | --- | --- |
| `clear` | Clear | Clear | Clear | Clear |
| `cabinet` | Clear | Clear | Occupied | Blocked |
| `pinch` | Clear | Clear | Clear | Blocked |
| `separated` | 500 mm vertical gap | Clear | Clear | Clear |
| `unknown` | Unverified | Clear | Clear | Clear |

- In `cabinet` the wardrobe fills the reserved rectangle and just touches the bed.
- In `pinch` a wardrobe at (2000,100) spans 600 × 3200. It starts beyond
  the door's 960 mm radius and ends before the bedside. The only way round
  has 4100 − (100 + 3200) = 800 mm. The room walk still reports 900.
  Reducing the wardrobe’s plan depth to 3100 leaves exactly 900 mm for the detour.
- In `separated` a 1600 × 350 upper cabinet projects over the first 350 mm
  of a 1600 × 600 counter. The host measured their vertical intervals above
  the floor as [1400,2100] and [0,900]. The gap is 1400 − 900 = 500.
  The identical plan in `unknown` has no such measurements.

## Supply the terms in the host

```js
import { readFileSync } from "node:fs";
import { checkBedAccess } from "./tools/bed-access/check.mjs";

const source = readFileSync("tools/bed-access/room.arch", "utf8");
const report = checkBedAccess(source, {
  level: 1, bed: "cot", side: "left", widthMm: 1200, depthMm: 1000,
  entry: "entry", doorState: "open", clearWidthMm: 900,
});
console.log(report.zone, report.route);
```

Use exact resolved ids on the selected level, including instance prefixes.
The host accepts `bed` and `double_bed`. Other categories, including
`bunk_bed`, `daybed`, `crib` and `hospital_bed`, give `unsupported bed category`.
A missing id gives `missing bed`. The check reads the post-remodelling
layout. Walls marked `status demolish` have already been removed.
For a plan without level blocks use 1. `left` and `right` follow the upright
bed through mirroring and rotation. Width runs along that side, centred,
and depth runs outwards. The host chooses `open` or `closed` independently
of any drawing angle. All dimensions must be positive and at most 2²⁵ mm.
An invalid or extra term throws a usage error.

Two optional terms control vertical comparisons.

- `heights` maps furniture ids to measured [bottom, top] intervals in mm
  above the floor, for example `{ work: [0, 900], hung: [1400, 2100] }`.
  Each interval starts at zero for standing furniture or above zero for a
  hanging piece, and ends higher. A wall-mounted `tv` can therefore sit
  above a sideboard. Both intervals are needed to verify the separation.
- `bodyHeightMm` gives the height to keep free over the square and the
  reserved area. If omitted, the report shows `bodyHeightMm: null`.
  An underside below the required width still blocks passage. Otherwise,
  if the area or route relies on fitting under a measured piece, that
  reading is `unverified` with reason `missing body height` and its id in
  `by`. For example, a cabinet covering the bedside at [900,1800] leaves
  both readings unverified for the request above. Adding `bodyHeightMm: 900`
  clears both at equality. At 901 the cabinet blocks both. Ceiling headroom
  remains unverified.

## What the four readings cover

- **`static`** compares resolved furniture boxes on this floor. Two standing
  pieces with overlapping interiors collide. A projected overlap involving
  hanging furniture needs both height intervals. The report shows one pair,
  giving priority to collision. A piece across or outside the net floor
  boundary leaves the result unverified and `by` identifies it. The
  [turning-space lists](../turning-space/turning_space.mjs) and the
  wall-mounted TV follow the catalogue's overhead and clear-of-floor
  categories. Rugs and carpets are left out.
- **`swing`** compares the quarter-discs from `doorLeaves()` against standing
  furniture in either state. This check ignores heights. A hanging piece
  in the sweep leaves vertical clearance unverified. `crossesZone` records
  travel through the reserved area separately. A double door has two
  sectors. A pocket door has no measured sector here. `unverifiedDoors`
  lists each other door id on this level. Only the selected door's sweep
  and parked position are checked.
- **`zone`** checks the entire rectangle against the net floor, furniture
  and the selected leaf in its parked position. A hanging piece below
  the required height blocks the area. When the answer depends on an
  unknown height, `by` names the piece and the status is `unverified`.
- **`route`** assumes the requested state. A closed entrance blocks passage.
  For an open single hinged door, the host centres the access edge's estimated
  clear span on the doorway. The crossing starts at the outer wall face
  and includes the reveal. Obstacles wholly outside that face do not affect
  this route. The check covers no exterior approach.

  Inside, an axis-aligned square of the required width must fit on the
  floor and clear furniture and the parked leaf. At the destination one
  edge rests against the chosen bed side. In each direction the square
  must fit within the reserved span if that span is at least as wide as
  the square. For a narrower span the square must cover it. For example,
  reducing the depth to 400 mm still lets the 900 mm square stand at
  (3550,2100), covering the last 400 mm next to the bed.

  The [passage check](passage.mjs) first tries to avoid all hanging
  pieces whose clearance is uncertain. A verified detour counts. To
  identify one obstacle, the host considers measured low pieces first,
  then those with missing furniture or body heights, in source order
  within each group. `by` names the piece at which the last route disappears.

Plan coordinates and the entry margin are rounded to 0.000001 mm for
comparison so equivalent decimal edges coincide. Touching counts as
clear. On a 0.1 mm grid the 899.8 mm gap beside a 3100.2 mm screen
admits 899.8 mm and blocks 899.801 mm. The entry comparison uses the
access edge estimate (`estimatedMm`). The whole-mm doorway display
(`doorwayMm`) may round 899.8 to 900. The doorway approach, room-wide
grid bottleneck and declared side clearance are context. A room walk
can start at a different entrance.

The example handles one rectangular net floor in one closed straight shell
on the selected storey, with walls, a room, doors, windows and furniture.
It reports unsupported layouts and missing evidence as `unverified`.
The source limit is 65,536 UTF-16 units, ids 96 units, with up to 32 levels,
32 elements on the selected floor, 32 shell vertices and 32 net floor edges.
Equipment sweeps, maintenance space, ceiling headroom and door hardware
stay on the unverified list. There is no motion simulation or lint threshold
in this host. See the [tests](../../test/tools-bed-access.test.ts) for
boundary cases and a second calculation on unit tiles.
