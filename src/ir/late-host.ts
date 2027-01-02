/**
 * An opening with no wall of its own is hosted after placement (RM9.996, ADR 0016 §3's exception).
 *
 * A `door`, `window` or `opening` born in a `place`d instance and written at a point, which lies
 * on no wall its component could see, is asked once more of every wall of the plan at its placed
 * point: the root's own search (the nearest segment, within its wall's reach). Segments of two
 * different walls equally near are a tie, which is reported and never guessed. A curved segment
 * never hosts here: its jambs and width limit are resolved with the statement.
 *
 * A `wall <name>` written in a component that draws no wall names nothing, and is reported here,
 * where the plan's categories are known: a category is a kind of wall, not a name (RM9.1058).
 *
 * Step meter: two steps per wall segment of the plan for each candidate, charged before its scans,
 * and a report by the length of the names it prints. The first name asked about costs one step per
 * statement and per wall of the plan, and the length of each instance path that draws one.
 * A plan with no such opening charges nothing and is unchanged.
 */
import { chargeSteps } from "../expr.js";
import { type Point, ROOM_FACE_CLASSES } from "../ast.js";
import type { Diagnostic } from "../diagnostics.js";
import { distPointToWallSegment, onWallReach, segmentsOfWall, type WallSegment } from "../geometry.js";
import { fmtMessage } from "../num-format.js";
import { wallPhraseOf } from "../wall-phrase.js";
import type { Entry } from "./expand.js";
import type { RDoor, ROpening, RWall, RWindow } from "./types.js";

/** Distances nearer than this (mm) are one distance: coincident walls reach the plan by two
 *  float evaluation orders (ADR 0016 §3). */
const TIE_MM = 1e-6;

/** The warnings a component raised for an opening it could host on none of its walls. */
export const OFF_WALL_CODES: ReadonlySet<string> = new Set([
  "W_DOOR_OFF_WALL",
  "W_WINDOW_OFF_WALL",
  "W_OPENING_OFF_WALL",
]);

type Hosted = RDoor | RWindow | ROpening;

/** Is `el` off every wall its component saw: hostless, or past the reach of the nearest? */
const offItsWalls = (el: Hosted): boolean =>
  !el.host || distPointToWallSegment(el.at, el.host) > onWallReach(el.host.thickness);

/**
 * Does `e`'s statement leave its host to its position? Written at a point, in an instance, with
 * no `wall <id>`; `category` is its `wall <category>` word, when it wrote one, and `name` the
 * word of a `wall <id>`, which is neither a category's word nor the category of a wall of the plan.
 */
function byPosition(
  e: Entry,
  categories: ReadonlySet<string>,
): { category?: string; name?: undefined } | { name: string } | undefined {
  if (!e.frame) return undefined;
  const n = e.node as { kind: string; at?: unknown; attach?: unknown; between?: unknown; wall?: string };
  if (n.kind !== "door" && n.kind !== "window" && n.kind !== "opening") return undefined;
  if (n.at === undefined || n.attach !== undefined || n.between !== undefined) return undefined;
  if (n.wall === undefined) return {};
  // A name stays inside its component; a category is a kind of wall, not a name.
  // The two the language has words for (`ROOM_FACE_CLASSES`) are kinds even where the plan draws none.
  return categories.has(n.wall) || (ROOM_FACE_CLASSES as readonly string[]).includes(n.wall)
    ? { category: n.wall }
    : { name: n.wall };
}

/** The root's host search over the standing ones of `walls`, which also says whether a second wall is as near. */
function search(
  walls: readonly RWall[],
  at: Point,
  category: string | undefined,
): { host: WallSegment; wall: RWall; tied?: RWall } | undefined {
  // A demolished wall hosts nothing (B3a): a new one on its line is no tie.
  const standing = (w: RWall): boolean =>
    w.status !== "demolish" && (category === undefined || w.category === category);
  let host: WallSegment | undefined;
  let wall: RWall | undefined;
  let best = Infinity;
  for (const w of walls) {
    if (!standing(w)) continue;
    for (const s of segmentsOfWall(w)) {
      const d = distPointToWallSegment(at, s);
      if (d < best) {
        best = d;
        host = s;
        wall = w;
      }
    }
  }
  if (!host || !wall || best > onWallReach(wall.thickness) || host.arc) return undefined;
  for (const w of walls) {
    if (w === wall || !standing(w)) continue;
    if (best + TIE_MM > onWallReach(w.thickness)) continue;
    for (const s of segmentsOfWall(w)) {
      if (distPointToWallSegment(at, s) <= best + TIE_MM) return { host, wall, tied: w };
    }
  }
  return { host, wall };
}

const NOUN = { door: "Door", window: "Window", opening: "Opening" } as const;

function tieDiagnostic(el: Hosted, a: RWall, b: RWall): Diagnostic {
  const named = [a, b].filter((w) => !w._derived && w.id);
  const choose =
    named.length === 2
      ? `add \`wall ${a.id}\` or \`wall ${b.id}\` to it`
      : "give the wall it belongs to an `id=` and add `wall <id>` to it";
  return {
    severity: "warning",
    code: "W_OPENING_HOST_TIE",
    message: `${NOUN[el.kind]} "${el.id}" stands equally near ${wallPhraseOf(a)} and ${wallPhraseOf(b)}, outside its component, so it is hosted by neither`,
    ...(el.span ? { span: el.span } : {}),
    hints: [
      `Write the ${el.kind} in the plan that draws those walls, at (${fmtMessage(el.at.x)}, ${fmtMessage(el.at.y)}), and ${choose}. A component cannot name a wall outside itself.`,
    ],
  };
}

/** The instance paths that draw a wall, themselves or in an instance inside them: a refused wall counts. */
function pathsWithWalls(entries: readonly Entry[], walls: readonly RWall[]): ReadonlySet<string> {
  chargeSteps(entries.length + walls.length);
  const paths = new Set<string>();
  const add = (path: string | undefined): void => {
    for (let p = path ?? ""; p !== "" && !paths.has(p); p = p.slice(0, Math.max(0, p.lastIndexOf(".")))) {
      chargeSteps(p.length);
      paths.add(p);
    }
  };
  for (const e of entries) if (e.frame && (e.node.kind === "wall" || e.node.kind === "walls")) add(e.frame.prefix);
  for (const w of walls) add(w._instance);
  return paths;
}

const OFF_WALL_CODE = {
  door: "W_DOOR_OFF_WALL",
  window: "W_WINDOW_OFF_WALL",
  opening: "W_OPENING_OFF_WALL",
} as const;

function unnamedDiagnostic(el: Hosted, name: string): Diagnostic {
  return {
    severity: "warning",
    code: OFF_WALL_CODE[el.kind],
    message: `${NOUN[el.kind]} "${el.id}" names \`wall ${name}\`, but its component draws no wall`,
    ...(el.span ? { span: el.span } : {}),
    hints: [
      `A component cannot name a wall outside itself. Delete \`wall ${name}\`, and the nearest wall of the plan within reach hosts the ${el.kind}; or write the ${el.kind} in the plan that draws the wall.`,
    ],
  };
}

/**
 * Host every such opening of `entries` (their carried `resolved` elements) on `walls`.
 * `withdraw` takes back the off-wall warning the component raised for a statement now hosted;
 * `report` takes a tie or a name that is no wall's, stamped for the statement's instance and file by the caller.
 */
export function hostAfterPlacement(
  entries: readonly Entry[],
  walls: readonly RWall[],
  skip: (e: Entry) => boolean,
  withdraw: (e: Entry) => void,
  report: (d: Diagnostic, e: Entry) => void,
): void {
  let segments: number | undefined;
  let categories: Set<string> | undefined;
  let walled: ReadonlySet<string> | undefined;
  for (const e of entries) {
    if (!e.frame || skip(e)) continue;
    const el = e.resolved;
    if (!el || (el.kind !== "door" && el.kind !== "window" && el.kind !== "opening")) continue;
    if ((el.kind === "opening" && el._derived) || Object.isFrozen(el) || !offItsWalls(el)) continue;
    if (segments === undefined) {
      chargeSteps(walls.length);
      segments = 0;
      categories = new Set();
      for (const w of walls) {
        segments += w.points.length;
        categories.add(w.category);
      }
    }
    const how = byPosition(e, categories!);
    if (!how) continue;
    if (how.name !== undefined) {
      // A component that draws a wall has been warned by its own search.
      walled ??= pathsWithWalls(entries, walls);
      if (walled.has(e.frame.prefix)) continue;
      chargeSteps(2 * how.name.length + el.id.length);
      report(unnamedDiagnostic(el, how.name), e);
      continue;
    }
    // Two scans of every segment at most: the nearest, then a second wall as near.
    chargeSteps(2 * segments);
    const found = search(walls, el.at, how.category);
    if (!found) continue;
    if (found.tied) {
      // The report prints both walls' names twice and the opening's once: paid before it is built.
      chargeSteps(2 * (found.wall.id.length + found.tied.id.length) + el.id.length);
      report(tieDiagnostic(el, found.wall, found.tied), e);
      continue;
    }
    // Its component warned of a far host, or of walls none of which is of the category asked for.
    const warned = el.host !== null || how.category !== undefined;
    el.host = found.host;
    if (warned) withdraw(e);
  }
}
