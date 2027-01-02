/**
 * The opt-in circulation render overlay (ADR 0008): draws, on the `annotations`
 * layer, the entrance→room walk for each reachable room, a marker + clear-width label
 * at each room's bottleneck pinch, and the key functional routes in a muted style.
 *
 * Purely additive and off by default — `toScene` appends these nodes only when
 * `compile(src, { overlays: ["circulation"] })` is set, AFTER all existing nodes and
 * after page-chrome layout, so the default Scene/SVG stay byte-identical (ADR 0007
 * discipline). It reuses existing Scene primitives (line/polygon/text) and existing
 * theme colours (`annotation` / `annotationMuted`) — no new prim kinds or Theme keys —
 * so every backend serializes it with no changes.
 */

import { DEFAULT_TOL, roomBox } from "../analyze.js";
import { buildDoorAccessGraph } from "../analyze/access-graph.js";
import { storeyGroundOf } from "../analyze/ground-walk.js";
import { openRunsRead } from "../analyze/demolished-runs.js";
import { maxOf, minOf } from "../many.js";
import { arrivalAccess, entranceInputs } from "../analyze/arrival-ways.js";
import { computeCirculationOverlay } from "../analyze/circulation-overlay.js";
import { walkSolids } from "../analyze/column-parts.js";
import { withStools } from "../seating-stools.js";
import { walkedFromShafts } from "../analyze/shaft-walk.js";
import { buildingArrivals, type StoreyArrivals } from "../analyze/building-arrivals.js";
import { withRise } from "../lint/climb-rise.js";
import type { Point } from "../ast.js";
import type { RColumn, RDoor, RFurniture, ROpening, RRoom, RVoid, ResolvedPlan } from "../ir.js";
import type { Paint, RenderSizes, SceneNode } from "../scene.js";
import type { Theme } from "../theme.js";
import { voidPieces } from "../elements/void.js";

/** The one line drawn, at the middle of the rooms, where the walks are not measured. */
function unreadNote(rooms: readonly RRoom[], theme: Theme, sizes: RenderSizes, reason: string): SceneNode[] {
  if (rooms.length === 0) return [];
  const boxes = rooms.map(roomBox);
  const x = (minOf(boxes.map((b) => b.x)) + maxOf(boxes.map((b) => b.x + b.w))) / 2;
  const y = (minOf(boxes.map((b) => b.y)) + maxOf(boxes.map((b) => b.y + b.h))) / 2;
  return [
    {
      layer: "annotations",
      prim: {
        t: "text",
        at: { x, y },
        value: `Walks not drawn: ${reason}`,
        size: sizes.dimFont,
        anchor: "middle",
        baseline: "central",
      },
      paint: { fill: theme.annotation },
    },
  ];
}

export function circulationOverlayNodes(
  ir: ResolvedPlan,
  theme: Theme,
  sizes: RenderSizes,
  /** What the building says of this storey's ways in ({@link StoreyArrivals}): its runs are given only on a
   *  storey a shaft reaches and no door from the ground does. Append-only. */
  { runs: arrivals, notWayIn, arrivalsIncomplete }: StoreyArrivals = { runs: [] },
): SceneNode[] {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  if (arrivalsIncomplete) return unreadNote(rooms, theme, sizes, "transfer search incomplete");
  const doors = ir.elements.filter((e): e is RDoor => e.kind === "door");
  const openings = ir.elements.filter((e): e is ROpening => e.kind === "opening");
  const furniture = ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
  const columns = ir.elements.filter((e): e is RColumn => e.kind === "column");
  // The storey's floor voids, exactly as `describe()` and lint pass them: the drawn walks
  // and pinches must come from the grid the reported numbers were measured on.
  const voids = ir.elements.filter((e): e is RVoid => e.kind === "void").flatMap(voidPieces);
  // The runs a `status demolish` wall leaves open (B3a): `ir` is the plan after the demolition,
  // so the walk crosses them as describe()'s does. Empty without one, so the graph is unchanged.
  // Walked from the doors a person arrives by (U.1: a balcony door is none for a room a door from
  // the ground reaches), as `describe().circulation` is on a storey with a door from the ground;
  // the graph itself on every other plan. On a storey a shaft reaches and no door from the ground
  // does, it is walked from the runs that arrive, exactly as `describe().circulation` is: its
  // balcony doors are no entrance (`walkedFromShafts`, PS0.3), so `garden-house`'s upper floor
  // is drawn from its stair, and a storey with no exterior door at all is drawn rather than empty.
  // A door onto water joins nothing (`storeyGroundOf`, backlog 4.5), as in every other access graph.
  const { runs: openRuns, stop } = openRunsRead(ir, DEFAULT_TOL);
  // Too many demolished walls to read which rooms they leave joined: `describe().circulation` is null
  // there, so no walk is drawn, and the drawing says why.
  if (stop) return unreadNote(rooms, theme, sizes, "too many demolished walls to read");
  const access = walkedFromShafts(
    arrivalAccess(
      buildDoorAccessGraph(rooms, doors, DEFAULT_TOL, undefined, openings, openRuns, storeyGroundOf(ir)),
      entranceInputs(ir, new Map(rooms.map((r) => [r.id, roomBox(r)])), false, notWayIn),
    ),
    arrivals,
    rooms,
    ir,
  );
  const overlay = computeCirculationOverlay(
    rooms,
    ir.walls,
    doors,
    openings,
    walkSolids(withStools(furniture), columns, { rooms, walls: ir.walls, doors, openings }).solids,
    access,
    DEFAULT_TOL,
    undefined,
    withRise(ir),
    voids,
    arrivals,
    openRuns,
  );
  if (!overlay) return [];

  const nodes: SceneNode[] = [];
  const w = sizes.thin;
  const pathPaint: Paint = { stroke: theme.annotation, width: w, dash: [w * 8, w * 5], linecap: "square" };
  const routePaint: Paint = { stroke: theme.annotationMuted, width: w, dash: [w * 3, w * 3], linecap: "square" };

  // Keep both custom dash pitches for SVG and PDF. DXF uses the nearest
  // declared pattern, with the shorter HIDDEN dashes for functional routes.
  const polyline = (path: Point[], paint: Paint, cadLineType: "dashed" | "hidden"): void => {
    for (let i = 0; i + 1 < path.length; i++) {
      nodes.push({ layer: "annotations", prim: { t: "line", a: path[i]!, b: path[i + 1]! }, paint, cadLineType });
    }
  };

  for (const r of overlay.rooms) {
    polyline(r.path, pathPaint, "dashed");
    if (!r.pinch) continue;
    const rad = sizes.dimFont * 0.55;
    const { x, y } = r.pinch.at;
    // A small diamond marker.
    nodes.push({
      layer: "annotations",
      prim: {
        t: "polygon",
        pts: [
          { x, y: y - rad },
          { x: x + rad, y },
          { x, y: y + rad },
          { x: x - rad, y },
        ],
      },
      paint: { fill: theme.annotation, stroke: "none" },
    });
    nodes.push({
      layer: "annotations",
      prim: {
        t: "text",
        at: { x, y: y - rad - sizes.dimFont * 0.7 },
        value: String(r.pinch.clearMm),
        size: sizes.dimFont,
        anchor: "middle",
        baseline: "central",
      },
      paint: { fill: theme.annotation },
    });
  }
  for (const rt of overlay.routes) polyline(rt.path, routePaint, "hidden");

  return nodes;
}

/** What draws the overlay, handed in by the callers that ask for it (`compileUncached`, `compileWithWalks`,
 *  the package's `toScene`), so that the compile path does not import it (`src/compile-path.ts`). */
export interface CirculationWalks {
  /** One storey's marks. */
  nodes: typeof circulationOverlayNodes;
  /** The runs a person arrives by, for every storey of a building. */
  arrivals: typeof buildingArrivals;
}

export const circulationWalks: CirculationWalks = { nodes: circulationOverlayNodes, arrivals: buildingArrivals };
