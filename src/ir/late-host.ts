/**
 * An opening with no wall of its own is hosted after placement (RM9.996, ADR 0016 §3's exception).
 *
 * A `door`, `window` or `opening` born in a `place`d instance and written at a point, which lies
 * on no wall its component could see, is asked once more of every wall of the plan at its placed
 * point: the nearest standing wall, where it reaches the point. Two different walls equally near are a
 * tie, which is reported and never guessed, whatever order they were written in. A curved segment
 * never hosts here (its jambs and width limit are resolved with the statement), and neither does a
 * wall being demolished. The opening's heights are then read again against its new wall, and so is
 * the inside of the building, for the two doors that read it unasked ({@link unwrittenSide}).
 *
 * Whether an opening is off its component's walls is read in the component's own frame, where it
 * was resolved, so a `place` at a fractional point cannot make one a candidate by rounding.
 *
 * A `wall <name>` written in a component that draws no wall names nothing, and is reported here,
 * where the plan's categories are known: a category is a kind of wall, not a name.
 *
 * Step meter: two steps per wall segment of the plan for each candidate, charged before its scans,
 * and a report by the length of the names it prints. The first name asked about costs one step per
 * statement and per wall of the plan, and the length of each instance path that draws one. Finding the candidates reads each
 * instance's openings once, which the element budget bounds; it is not charged, so a plan with no
 * such opening charges nothing and is unchanged.
 */
import { chargeSteps } from "../expr.js";
import { type DoorNode, type OpeningNode, type Point, ROOM_FACE_CLASSES, type WindowNode } from "../ast.js";
import { DOOR_HEAD, hostWallHeight, resolveOpeningHeights, WINDOW_HEAD, WINDOW_SILL } from "../datum.js";
import type { Diagnostic } from "../diagnostics.js";
import { distPointToWallSegment, onWallReach, segmentsOfWall, type WallSegment } from "../geometry.js";
import { unwrittenSide } from "../elements/door.js";
import { fmtMessage } from "../num-format.js";
import { wallPhraseOf } from "../wall-phrase.js";
import type { ResolveCtx } from "../registry.js";
import type { Entry } from "./expand.js";
import type { RDoor, ResolvedElement, ROpening, RWall, RWindow } from "./types.js";

/** Distances nearer than this (mm) are one distance: coincident walls reach the plan by two
 *  float evaluation orders (ADR 0016 §3). */
const TIE_MM = 1e-6;

/**
 * What a component reported of an opening against the host it saw, or for want of one: off every
 * wall, its heights against that wall's, and a curved host's jambs. Withdrawn when a wall of the
 * plan hosts the opening; the heights are then read again against that wall.
 */
export const OLD_HOST_CODES: ReadonlySet<string> = new Set([
  "W_DOOR_OFF_WALL",
  "W_WINDOW_OFF_WALL",
  "W_OPENING_OFF_WALL",
  "E_OPENING_ABOVE_WALL",
  "E_SILL_ABOVE_HEAD",
  "E_HEIGHT_RANGE",
  "E_DOOR_KIND_CURVED",
  "E_ARC_DOORWAY_WIDTH",
]);

type Hosted = RDoor | RWindow | ROpening;

/** Is `el` off every wall its component saw: hostless, or past the reach of the nearest? */
const offItsWalls = (el: Hosted): boolean =>
  !el.host || distPointToWallSegment(el.at, el.host) > onWallReach(el.host.thickness);

type OpeningStatement = DoorNode | WindowNode | OpeningNode;

/**
 * Does `e`'s statement leave its host to its position? Written at a point, in an instance, on no
 * stair landing; `category` is its `wall <category>` word, when it wrote one, and `name` the word
 * of a `wall <id>`, which is neither a category's word nor the category of a wall of the plan.
 */
function byPosition(
  e: Entry,
  categories: ReadonlySet<string>,
): { category?: string; name?: undefined } | { name: string } | undefined {
  if (!e.frame) return undefined;
  const n = e.node as OpeningStatement;
  if (n.at === undefined || n.attach !== undefined) return undefined;
  if ("between" in n && n.between !== undefined) return undefined;
  if (n.kind === "door" && n.landing !== undefined) return undefined;
  if (n.wall === undefined) return {};
  // A name stays inside its component; a category is a kind of wall, not a name.
  // The two the language has words for (`ROOM_FACE_CLASSES`) are kinds even where the plan draws none.
  return categories.has(n.wall) || (ROOM_FACE_CLASSES as readonly string[]).includes(n.wall)
    ? { category: n.wall }
    : { name: n.wall };
}

/** A wall as near as the nearest, which reaches the point, with its first straight segment that near. */
interface Near {
  wall: RWall;
  seg?: WallSegment;
}

/**
 * The plan's own order of questions (`hostInfoForWalls`): which standing wall of `category` is
 * nearest `at`, and then whether it reaches. A nearer wall that does not reach is not passed over
 * for one behind it. Every wall as near as the nearest is gathered before any is chosen, so the
 * answer does not depend on the order they stand in `walls`; of those, the ones that reach are
 * returned, in that order.
 */
function nearest(walls: readonly RWall[], at: Point, category: string | undefined): Near[] {
  const asked = (w: RWall): boolean => w.status !== "demolish" && (category === undefined || w.category === category);
  let best = Infinity;
  for (const w of walls) {
    if (!asked(w)) continue;
    for (const s of segmentsOfWall(w)) {
      const d = distPointToWallSegment(at, s);
      if (d < best) best = d;
    }
  }
  const near: Near[] = [];
  if (best === Infinity) return near;
  for (const w of walls) {
    if (!asked(w) || best > onWallReach(w.thickness)) continue;
    let found: Near | undefined;
    for (const s of segmentsOfWall(w)) {
      if (distPointToWallSegment(at, s) > best + TIE_MM) continue;
      found ??= { wall: w };
      if (!s.arc) found.seg ??= s;
    }
    if (found) near.push(found);
  }
  return near;
}

const NOUN = { door: "Door", window: "Window", opening: "Opening" } as const;

/** How a statement of `kind` in the plan says it stands in `w`; absent where it has no way to. */
function sayWall(w: RWall, kind: Hosted["kind"]): string | undefined {
  if (!w._derived) return w.id ? `\`wall ${w.id}\` after its width` : undefined;
  // A window is never placed between two rooms, and a derived ring has no name.
  const pair = kind === "window" ? undefined : w._derived.between;
  return pair ? `\`between ${pair[0]} and ${pair[1]} at center\` in place of \`at (…)\`` : undefined;
}

function tieDiagnostic(el: Hosted, a: RWall, b: RWall): Diagnostic {
  const ways = [sayWall(a, el.kind), sayWall(b, el.kind)];
  const choose =
    a.category !== b.category
      ? `Add \`wall ${a.category}\` or \`wall ${b.category}\` to the ${el.kind} to say which kind of wall it stands in.`
      : ways[0] !== undefined && ways[1] !== undefined
        ? `Write the ${el.kind} in the plan that draws those walls, at (${fmtMessage(el.at.x)}, ${fmtMessage(el.at.y)}), with ${ways[0]} or ${ways[1]}. A component cannot name a wall outside itself.`
        : `Write the ${el.kind} in the plan that draws those walls and place it by the room edge it stands on (\`on <room>.<edge>\`). A component cannot name a wall outside itself.`;
  return {
    severity: "warning",
    code: "W_OPENING_HOST_TIE",
    message: `${NOUN[el.kind]} "${el.id}" stands equally near ${wallPhraseOf(a)} and ${wallPhraseOf(b)}, outside its component, so it is hosted by neither`,
    ...(el.span ? { span: el.span } : {}),
    hints: [choose],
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
      `A component cannot name a wall outside itself. Delete \`wall ${name}\`, and the nearest wall of the plan hosts the ${el.kind}, where that wall reaches it; or write the ${el.kind} in the plan that draws the wall.`,
    ],
  };
}

/**
 * Put `el` on `host`, a wall of the plan, and read its heights again against that wall, as the
 * statement reads them of its own host: a default that follows the wall, a head above it
 * (`E_OPENING_ABOVE_WALL`). What it kept of a curved or named host it has left goes. `ctx` is set
 * to the statement (its id, bindings and defaults) and to the plan's walls and rooms by the caller.
 */
export function standOn(ctx: ResolveCtx, el: Hosted, node: OpeningStatement, host: WallSegment): void {
  el.host = host;
  delete el.jambs;
  if (el.kind !== "window") delete el._hostNamed;
  delete el._head;
  if (el.kind === "door" && node.kind === "door") {
    const { sill: _, ...heads } = resolveOpeningHeights(
      ctx,
      `Door "${ctx.id}"`,
      node,
      { sill: 0, head: DOOR_HEAD },
      host,
      node.span,
    );
    Object.assign(el, heads);
    if (node.swing === undefined) el.swing = unwrittenSide(el, host, ctx.rooms, ctx) ?? el.swing;
  } else if (el.kind === "window" && node.kind === "window") {
    const defaults = { sill: WINDOW_SILL, head: WINDOW_HEAD };
    Object.assign(el, resolveOpeningHeights(ctx, `Window "${ctx.id}"`, node, defaults, host, node.span));
  } else if (el.kind === "opening" && node.kind === "opening") {
    const full = hostWallHeight(host, ctx.walls, ctx.storeyHeight);
    const { sill: _, ...heads } = resolveOpeningHeights(
      ctx,
      `Opening "${ctx.id}"`,
      node,
      { sill: 0, head: full },
      host,
      node.span,
    );
    Object.assign(el, heads);
  }
}

/**
 * Host every such opening of `entries` (their carried `resolved` elements) on `walls`.
 * `localOf` is the element as its component resolved it, in its own frame. `host` puts a hosted
 * opening on its wall ({@link standOn}, after taking back what {@link OLD_HOST_CODES} names);
 * `report` takes a tie or a name that is no wall's, stamped for the statement's instance and file by the caller.
 */
export function hostAfterPlacement(
  entries: readonly Entry[],
  walls: readonly RWall[],
  skip: (e: Entry) => boolean,
  localOf: (e: Entry) => ResolvedElement | undefined,
  host: (e: Entry, el: Hosted, seg: WallSegment) => void,
  report: (d: Diagnostic, e: Entry) => void,
): void {
  let segments: number | undefined;
  let categories: Set<string> | undefined;
  let walled: ReadonlySet<string> | undefined;
  for (const e of entries) {
    if (!e.frame || skip(e)) continue;
    const el = e.resolved;
    if (!el || (el.kind !== "door" && el.kind !== "window" && el.kind !== "opening")) continue;
    if ((el.kind === "opening" && el._derived) || Object.isFrozen(el)) continue;
    const local = localOf(e);
    if (!local || local.kind !== el.kind || Object.isFrozen(local) || !offItsWalls(local as Hosted)) continue;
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
    // Plan JSON writes the statement's own `wall` word back, never the category of the far wall its
    // component gave it (and a word no wall answers to, which leaves no host to read one from).
    const word = (e.node as OpeningStatement).wall;
    if (word !== undefined) (local as Hosted)._wallWord = word;
    if (how.name !== undefined) {
      // A component that draws a wall has been warned by its own search.
      walled ??= pathsWithWalls(entries, walls);
      if (walled.has(e.frame.prefix)) continue;
      chargeSteps(2 * how.name.length + el.id.length);
      report(unnamedDiagnostic(el, how.name), e);
      continue;
    }
    // A reader of the plan knows this opening may stand in a wall outside its component, and of
    // which category; its own body's row in Plan JSON writes no far host's.
    (local as Hosted)._hostLeft = how;
    el._hostLeft = how;
    // Two scans of every segment: the nearest distance, then every wall that near.
    chargeSteps(2 * segments);
    const near = nearest(walls, el.at, how.category);
    if (near.length === 0) continue;
    if (near.length > 1) {
      // The report prints both walls' names twice and the opening's once: paid before it is built.
      chargeSteps(2 * (near[0]!.wall.id.length + near[1]!.wall.id.length) + el.id.length);
      report(tieDiagnostic(el, near[0]!.wall, near[1]!.wall), e);
      continue;
    }
    const seg = near[0]!.seg;
    if (seg) host(e, el, seg);
  }
}
