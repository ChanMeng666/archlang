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
900 mm square can go straight from centre (550,2100) to (3000,2100).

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
For a plan without level blocks use 1. `left` and `right` follow the upright
bed through mirroring and rotation. Width runs along that side, centred,
and depth runs outwards. The host chooses `open` or `closed` independently
of any drawing angle. All dimensions must be positive and at most 2²⁵ mm.
An invalid or extra term throws a usage error.

Only `heights` is optional. Supply a map such as
`{ work: [0, 900], hung: [1400, 2100] }` for the counter trial. Each measured
interval starts at zero for standing furniture or above zero for a hanging
piece, and ends higher. It applies to static furniture pairs only.

## What the four readings cover

- **`static`** compares resolved furniture boxes on this floor. Two standing
  pieces with overlapping interiors collide. A projected overlap involving
  hanging furniture needs both height intervals. The report shows one pair,
  giving priority to collision, then missing heights. The
  [turning-space lists](../turning-space/turning_space.mjs) identify hanging
  pieces and floor coverings. Rugs and carpets are left out.
- **`swing`** compares the quarter-discs from `doorLeaves()` against standing
  furniture in either state. A hanging piece in the sweep leaves vertical
  clearance unverified. `crossesZone` records travel through the reserved
  area separately. A double door has two sectors. A pocket door has no
  measured sector here.
- **`zone`** checks the whole rectangle against the net floor from
  `describe()`, standing furniture and the selected leaf in its parked
  position. The bed stays in place. Touching an edge is clear.
- **`route`** assumes the requested state. A closed entrance blocks passage.
  For an open single hinged door, the host centres the access edge's estimated
  clear span on the doorway. It checks a straight crossing from the outer
  wall face to the first square inside the room. The square has sides of the
  required width and stays aligned with the plan axes. Its centre must reach
  some point of the zone, boundary included. Inside, the square must fit on
  the floor and clear furniture and the parked leaf. The [passage check](passage.mjs)
  connects clear horizontal and vertical strips at their limiting coordinates.
  Equality counts. The doorway reading, approach obstacle, room-wide grid
  bottleneck and declared side clearance are context. A room walk can start
  at a different entrance. Only the selected opening and the local gaps
  determine this route.

The example handles one rectangular net floor in one closed straight shell
on the selected storey, with walls, a room, doors, windows and furniture.
It reports unsupported layouts and missing evidence as `unverified`.
The source limit is 65,536 UTF-16 units, ids 96 units, with up to 32 levels,
32 elements on the selected floor, 32 shell vertices and 32 net floor edges.
Equipment sweeps, maintenance space, headroom, hardware and other leaves
stay on the unverified list. There is no motion simulation or lint threshold
in this host. See the [tests](../../test/tools-bed-access.test.ts) for
boundary cases and a second calculation on unit tiles.
