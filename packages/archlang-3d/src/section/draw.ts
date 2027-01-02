/**
 * A plan's section or elevation as one SVG sheet (card DS13): the view asked for, its lines and cut areas in
 * layers, and what a reader must be told of what is not in it. Pure: source in, text out, the same bytes
 * every time. What cannot be drawn is refused by name, never half drawn.
 *
 * Sides. An elevation is named for the side of the building it shows. `top`, `bottom`, `left` and `right` are
 * the plan sheet's own sides and true on every plan. A compass side is taken only where the plan's `north`
 * is a whole quarter turn: the core reads a north of 30 degrees as the nearest quarter for a window's
 * facing, but a face 30 degrees off is no north elevation.
 */
import { outdoorReach } from "../scene3d/steps.js";
import * as core from "@chanmeng666/archlang";
import type { EdgeLoop, SectionSummary, World } from "@chanmeng666/archlang";
import { adaptForDrawing, type Refusal, type Warning3D } from "../adapter/adapt.js";
import {
  type Annotated,
  DEMOLISHED_ROOF_WINDOWS,
  DEMOLISHED_ROOFS,
  DEMOLISHED_WALLS,
  hasDemolishedRoof,
  hasDemolishedRoofWindow,
  layOut,
  NOT_FOR_CONSTRUCTION,
  type Words,
} from "../drawing/annotate.js";
import { chooseSheet, type Sheet } from "../drawing/sheet.js";
import { fitText, MARGIN, type PenName, POCHE, TEXT } from "../drawing/style.js";
import { type Box, type Layer, type Mark, type Quad, type Seg, writeSvg } from "../drawing/svg.js";
import { BESIDE_PARTIAL_ROOF, BESIDE_ROOF } from "../mesh/roof-beside.js";
import {
  type CollectedMesh,
  collectMesh,
  FRAME_RULE,
  OPENED_ROOF,
  OUTLINED_ROOF,
  PARTIAL_ROOF,
  roofsOver,
  WHOLE_ROOF,
} from "../mesh/build.js";
import { coversRoom, ROOF_BUILDUP_MM, RoofCuts } from "../mesh/roof.js";
import { houseStack } from "../mesh/stack.js";
import { flightsInEarth } from "../mesh/steps-place.js";
import { hanging, openUnder, ringsOf } from "../mesh/site-ground.js";
import { cutUnder, inRing as insideRoof, planArea } from "../mesh/slab.js";
import { SlabCuts } from "../mesh/slab-cuts.js";
import { CHEEK, type Solid } from "../mesh/solids.js";
import { GROUND_Z_DEFAULT_RULE, GROUND_Z_RULES } from "../scene3d/ground.js";
import type { Assumption, Level, Polygon, Pt, Roof, Scene3D, Um } from "../scene3d/types.js";
import type { Storey } from "../scene3d/build.js";
import { drawRoofPlan } from "../roofplan/draw.js";
import { roundUm, um } from "../units.js";
import { inRing } from "../walls/ownership.js";
import { type Look, type PreparedView, toView, type View, type ViewCosts, viewLooks } from "./envelope.js";
import { FAULT_ZH } from "./foot.js";
import type { LineKind, SameArc, ViewLine } from "./lines.js";
import { cutLining, type Lined } from "./lining.js";
import { sectionView, standsOn, windowsIn, withDetails, withRoofs } from "./view.js";
import { maxOf, pushAll } from "../many.js";

export type SheetSide = "top" | "right" | "bottom" | "left";
export type CompassSide = "north" | "east" | "south" | "west";
export type Side = SheetSide | CompassSide;
/** Both clockwise from the top of the sheet. */
const SHEET_SIDES: readonly SheetSide[] = ["top", "right", "bottom", "left"];
const COMPASS_SIDES: readonly CompassSide[] = ["north", "east", "south", "west"];
export const SIDES: readonly Side[] = [...COMPASS_SIDES, ...SHEET_SIDES];

/**
 * `at`: the section mark's id; it may be left out on a plan with one. `side`: the side of the building shown. A roof
 * plan (card DS23) is the roofs seen from above.
 */
export type ViewAsk = { kind: "section"; at?: string } | { kind: "elevation"; side: Side } | { kind: "roof-plan" };

export type DrawRefusalCode =
  | Refusal["code"]
  | "E3D_NO_SECTION"
  | "E3D_SECTION_CHOICE"
  | "E3D_SIDE_NOT_SQUARE"
  | "E3D_VIEW_TOO_LARGE"
  | "E3D_VIEW_EMPTY"
  | "E3D_NO_ROOF";

export interface DrawRefusal {
  code: DrawRefusalCode;
  message: string;
  diagnostics?: Refusal["diagnostics"];
}

export interface DrawnView {
  ok: true;
  svg: string;
  /**
   * The drawing's name for a file beside the plan: `section-<mark>` or `elevation-<side>`. Two marks that
   * differ only in case get two names that differ in more, since a file system may not tell `A` from `a`.
   */
  name: string;
  /** What was drawn: a section's mark or an elevation's side, and the way it looks on the plan sheet; or the roof plan. */
  view:
    | { kind: "section"; mark: string; look: Look }
    | { kind: "elevation"; side: Side; look: Look }
    | { kind: "roof-plan" };
  sheet: { scale: string; w_mm: number; h_mm: number; paper?: string };
  /** What the sheet tells its reader is missing or assumed, as it is written there. */
  notes: Words[];
  assumptions: Assumption[];
  warnings: Warning3D[];
}
export type DrawResult = DrawnView | { ok: false; refusal: DrawRefusal };

export interface DrawOptions {
  world?: World;
  coreVersion?: string;
  curveTolMm?: number;
}

/**
 * The most looks (`viewLooks`) one way of working a view out may take; each stops there. A view is counted with its
 * roofs, over it worked out near what changes (`near.ts`), then both ways without them, and refused where that is over
 * it too. A count, never a time. The shipped examples and `haus_winders` stay far below it (`docs/plans/drawing-set/design/section.md`).
 */
export const MAX_VIEW_LOOKS = 2_000_000;

/** Name up to two substantial contributors. Never echo a plan's names or list its parts. */
export function sizeAdvice(costs: ViewCosts, count: number): string {
  const tips = {
    stair: "Stairs split the view into height bands. Try looking along a flight.",
    fence: "Fences can add many overlapping faces. Try a shorter fence or align it with the view.",
    wall: "Walls add face and height changes. Try fewer walls or fewer different wall heights.",
    roof: "Roofs add faces. Try fewer roofs or simpler outlines.",
  };
  const largest = (Object.keys(tips) as Array<keyof typeof tips>)
    .filter((k) => (costs[k] ?? 0) * 10 >= count)
    .sort((a, b) => (costs[b] ?? 0) - (costs[a] ?? 0))
    .slice(0, 2);
  return largest.length
    ? largest.map((k) => tips[k]).join(" ")
    : "Fewer walls, or fewer different heights, make it smaller";
}

const MM = 1000;
const refuse = (code: DrawRefusalCode, message: string): { ok: false; refusal: DrawRefusal } => ({
  ok: false,
  refusal: { code, message },
});

/** How many clockwise quarter turns north is from the top of the sheet; `undefined` when it is not a whole one. */
function quarterTurns(north: Scene3D["meta"]["north"]): number | undefined {
  if (north === undefined || typeof north === "string")
    return Math.max(0, ["up", "right", "down", "left"].indexOf(north ?? "up"));
  return north % 90 === 0 ? (((north / 90) % 4) + 4) % 4 : undefined;
}

/** Whoever looks at the top side of the plan stands above it and looks down the sheet. */
const LOOK_AT: Readonly<Record<SheetSide, Look>> = { top: "down", right: "left", bottom: "up", left: "right" };

const SIDE_WORDS: Readonly<Record<Side, Words>> = {
  north: { zh: "北立面图", en: "North elevation" },
  east: { zh: "东立面图", en: "East elevation" },
  south: { zh: "南立面图", en: "South elevation" },
  west: { zh: "西立面图", en: "West elevation" },
  top: { zh: "平面图上侧立面图", en: "Elevation of the plan's top side" },
  right: { zh: "平面图右侧立面图", en: "Elevation of the plan's right side" },
  bottom: { zh: "平面图下侧立面图", en: "Elevation of the plan's bottom side" },
  left: { zh: "平面图左侧立面图", en: "Elevation of the plan's left side" },
};

/** The extent of `solids` along `k` (0: x, 1: y). */
function extent(solids: readonly Solid[], k: 0 | 1): [number, number] {
  let [lo, hi] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const s of solids)
    for (const p of s.rings[0] ?? []) {
      lo = Math.min(lo, p[k]);
      hi = Math.max(hi, p[k]);
    }
  return [lo, hi];
}
const isBuilding = (s: Solid): boolean => s.kind === "wall" || s.kind === "column" || s.kind === "slab";

/** The solids give the joined corners, columns and slabs. A curved wall can
 * reach farther between two chord vertices. Only its two possible extrema
 * along the sheet axis can extend the span. Use the joined face radius. */
function buildingExtent(solids: readonly Solid[], outlines: readonly (readonly EdgeLoop[])[], view: View): [Um, Um] {
  const at = toView(view);
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const s of solids) {
    if (!isBuilding(s)) continue;
    for (const p of s.rings[0] ?? []) {
      const u = at(p)[0];
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
  }
  // Angles in plan coordinates, where y increases downwards.
  const right = { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }[view.look];
  const turn = 2 * Math.PI;
  for (const loops of outlines)
    for (const loop of loops)
      for (const edge of loop) {
        if (edge.t !== "arc") continue;
        const { center, r, start, sweep } = edge.arc;
        const from = start + Math.min(0, sweep);
        const on = (angle: number) => (((angle - from) % turn) + turn) % turn <= Math.abs(sweep);
        const [u] = at([center.x * MM, center.y * MM]);
        if (on(right)) hi = Math.max(hi, roundUm(u + r * MM));
        if (on(right + Math.PI)) lo = Math.min(lo, roundUm(u - r * MM));
      }
  return [lo, hi];
}

/** A mark line the plan could carry: level across the middle of the building, looking up the sheet. */
function exampleMark(scene: Scene3D, solids: readonly Solid[]): string {
  const building = solids.filter(isBuilding);
  const [[x0, x1], [y0, y1]] = [extent(building, 0), extent(building, 1)];
  const north = scene.meta.north;
  // The quarter the core reads a compass word under, half way going clockwise.
  const turns = quarterTurns(north) ?? ((Math.floor(((north as number) + 45) / 90) % 4) + 4) % 4;
  const up = COMPASS_SIDES[(4 - turns) % 4];
  const y = Math.round((y0 + y1) / 2 / MM);
  return `section A (${Math.floor(x0 / MM) - 1000},${y})->(${Math.ceil(x1 / MM) + 1000},${y}) look ${up}`;
}

/** `ids` as names no two of which are one where case is not told apart: a later one gets `-2`, `-3`, … */
function fileNames(ids: readonly string[]): string[] {
  const taken = new Set(ids.map((id) => id.toLowerCase()));
  const first = new Set<string>();
  return ids.map((id) => {
    const low = id.toLowerCase();
    if (!first.has(low)) {
      first.add(low);
      return id;
    }
    let k = 2;
    while (taken.has(`${low}-${k}`)) k++;
    taken.add(`${low}-${k}`);
    return `${id}-${k}`;
  });
}

interface Chosen {
  view: View;
  said: Exclude<DrawnView["view"], { kind: "roof-plan" }>;
  name: string;
  title: Words;
  /** A section mark's two ends in the view (µm), left to right. */
  ends?: [Um, Um];
}

function choose(
  source: string,
  ask: Exclude<ViewAsk, { kind: "roof-plan" }>,
  opts: DrawOptions,
  scene: Scene3D,
  solids: readonly Solid[],
): Chosen | { ok: false; refusal: DrawRefusal } {
  if (ask.kind === "elevation") {
    const turns = quarterTurns(scene.meta.north);
    const compass = (COMPASS_SIDES as readonly Side[]).indexOf(ask.side);
    if (compass >= 0 && turns === undefined)
      return refuse(
        "E3D_SIDE_NOT_SQUARE",
        `north is ${scene.meta.north} degrees off the top of the plan, so no side of the sheet faces ${ask.side}; name a side of the plan sheet instead: ${SHEET_SIDES.join(", ")}`,
      );
    const k = compass >= 0 ? (compass + (turns as number)) % 4 : (SHEET_SIDES as readonly Side[]).indexOf(ask.side);
    const look = LOOK_AT[SHEET_SIDES[k] as SheetSide];
    const side: Side =
      turns === undefined ? (SHEET_SIDES[k] as SheetSide) : (COMPASS_SIDES[(k + 4 - turns) % 4] as CompassSide);
    return {
      view: { kind: "elevation", look },
      said: { kind: "elevation", side, look },
      name: `elevation-${side}`,
      title: SIDE_WORDS[side],
    };
  }
  const marks: SectionSummary[] =
    core.describe(source, opts.world ? { world: opts.world } : {}).sections ?? ([] as SectionSummary[]);
  const names = marks.map((m) => m.id).join(", ");
  if (marks.length === 0)
    return refuse(
      "E3D_NO_SECTION",
      `the plan marks no section; write one at plan level (outside every level block), for example: ${exampleMark(scene, solids)}`,
    );
  if (ask.at === undefined && marks.length > 1)
    return refuse("E3D_SECTION_CHOICE", `the plan marks ${marks.length} sections; say which with --at: ${names}`);
  const mark = ask.at === undefined ? marks[0] : marks.find((m) => m.id === ask.at);
  if (!mark) return refuse("E3D_SECTION_CHOICE", `the plan marks no section "${ask.at}"; it marks ${names}`);
  const { toward, from, to } = mark;
  const look: Look = toward.y < 0 ? "up" : toward.y > 0 ? "down" : toward.x < 0 ? "left" : "right";
  const view: View = { kind: "section", look, at: um(toward.y === 0 ? from.x : from.y) };
  const at = toView(view);
  const ends = [from, to].map((p) => at([um(p.x), um(p.y)])[0]).sort((a, b) => a - b) as [Um, Um];
  return {
    view,
    said: { kind: "section", mark: mark.id, look },
    name: `section-${fileNames(marks.map((m) => m.id))[marks.indexOf(mark)]}`,
    title: { zh: `${mark.id}–${mark.id} 剖面图`, en: `Section ${mark.id}–${mark.id}` },
    ends,
  };
}

/** ±0 on the scene's z: the ground less what the plan's `site` says it is above ±0. */
export function zeroOf(scene: Scene3D, storeys: readonly Storey[]): Um {
  const ir = storeys[0]?.ir;
  const site = ir?.site ?? ir?.siteWithoutStreet;
  return (scene.meta.groundZ ?? 0) - um(site?.ground ?? 0);
}

/** A printed number as the sheet draws it. */
export type DrawnNumber = (printed: string) => string;

/** A number as printed, for what no sheet draws. */
export const AS_PRINTED: DrawnNumber = (printed) => printed;

/**
 * How this plan's sheets draw a printed number: with a comma where its `sheet text` writes `decimal ","`, as the
 * floor plan does, else as it is (card RM9.967). For drawn text only: a ledger row and a refusal keep the point.
 */
export function drawnNumber(storeys: readonly Storey[]): DrawnNumber {
  const comma = storeys[0]?.ir.sheetText?.entries.some((e) => e.key === "decimal" && e.value === ",");
  return comma ? (printed) => printed.replaceAll(".", ",") : AS_PRINTED;
}

/** A height from ±0 in metres, three places: `+2.800`, `±0.000`, `-2.510`. */
export function levelFigure(v: Um, num: DrawnNumber): string {
  const mm = Math.round(Math.abs(v) / MM);
  const m = num(`${Math.floor(mm / 1000)}.${String(mm % 1000).padStart(3, "0")}`);
  return mm === 0 ? `±${m}` : `${v < 0 ? "-" : "+"}${m}`;
}

/**
 * `lines` less what lies in the earth: below the ground, outside the stretches dug out. `steps`: the plan has a
 * landing solid down to its foot (card RM9.432), whose side against the building would show under the slab.
 */
export function aboveGround(
  lines: readonly ViewLine[],
  ground: Um,
  dug: ReadonlyArray<[Um, Um]>,
  steps = false,
): ViewLine[] {
  return lines.flatMap((l): ViewLine[] => {
    if (l.u0 !== l.u1 && l.z0 !== l.z1) return sloping(l, ground, dug);
    if (l.u0 === l.u1) {
      // On the edge of what is dug out stands the building's own side; what the site has there is in the earth.
      const inDug = dug.some(([a, b]) => (steps && l.cls === "site" ? a < l.u0 && l.u0 < b : a <= l.u0 && l.u0 <= b));
      if (l.z0 >= ground || inDug) return [l];
      return l.z1 > ground ? [{ ...l, z0: ground }] : [];
    }
    if (l.z0 >= ground) return [l];
    return dug.flatMap(([a, b]) => {
      const [u0, u1] = [Math.max(a, l.u0), Math.min(b, l.u1)];
      return u0 < u1 ? [{ ...l, u0, u1 }] : [];
    });
  });
}

/**
 * A sloping line (a sloping foot's, card DS15) less what lies in the earth: what is above the ground, and below it
 * the parts over the stretches dug out. Its first end is the lower.
 */
function sloping(l: ViewLine, ground: Um, dug: ReadonlyArray<[Um, Um]>): ViewLine[] {
  if (l.z0 >= ground) return [l];
  const uAt = (z: number): number => l.u0 + ((l.u1 - l.u0) * (z - l.z0)) / (l.z1 - l.z0);
  const zAt = (u: number): Um => Math.round(l.z0 + ((l.z1 - l.z0) * (u - l.u0)) / (l.u1 - l.u0));
  const dAt = (z: number): Um => Math.round(l.d0 + ((l.d1 - l.d0) * (z - l.z0)) / (l.z1 - l.z0));
  const piece = (ua: number, ub: number): ViewLine => {
    const [za, zb] = [ua === l.u0 ? l.z0 : zAt(ua), ub === l.u1 ? l.z1 : zAt(ub)];
    return { ...l, u0: ua, z0: za, u1: ub, z1: zb, d0: dAt(za), d1: dAt(zb), near: Math.min(dAt(za), dAt(zb)) };
  };
  // Below the ground: from its lower end to where it comes out (all of it if it never does).
  const out: ViewLine[] = [];
  const exit = l.z1 > ground ? Math.round(uAt(ground)) : l.u1;
  const [lo, hi] = [Math.min(l.u0, exit), Math.max(l.u0, exit)];
  for (const [a, b] of dug) {
    const [u0, u1] = [Math.max(a, lo), Math.min(b, hi)];
    if (u0 < u1) out.push(l.u0 < exit ? piece(u0, u1) : piece(u1, u0));
  }
  if (l.z1 > ground) out.push(piece(exit, l.u1));
  return out;
}

/** The rows of an opening that is lower than the plan has it, or gone: the mesh's, then the view's. */
const OPENING_RULES: ReadonlySet<string> = new Set([
  "opening-omitted-at-roof",
  "head-at-roof",
  "opening-omitted-at-slab-above",
  "head-at-slab-above",
  "section-omits-opening-under-slope",
]);
const SLOPED_ROOF_RULE = "section-omits-sloped-roof";
/** Less than this of a storey's plan (µm², a tenth of a square metre) uncovered is a wall's step, not an open part. */
const OPEN_MIN_UM2 = 1e11;

/**
 * The rooms of each storey that neither a roof the plan writes, its own, one carried onto it from below (the roofs the
 * mesh reads, `roofsOver`) or one further up, nor anything of a storey above covers.
 */
function unroofed(
  levels: readonly Level[],
  rows: Assumption[],
  solids: readonly Solid[],
): Array<{ level: Level; rooms: string[] }> {
  const assumed = rows.find((a) => a.rule === "roof-default-footprint");
  // One for all the rooms of the building: past it a room is said as before.
  const cuts = new SlabCuts();
  return levels.flatMap((level, i) => {
    const roofs = roofsOver(level, levels);
    if (assumed && i === levels.length - 1) {
      if (![PARTIAL_ROOF, OUTLINED_ROOF, BESIDE_ROOF, BESIDE_PARTIAL_ROOF].includes(assumed.value as string)) return [];
      // An open wall run can leave a room beyond the assumed slab. Count only the flat
      // solids actually drawn and the planes over them, with shared coverage counted once.
      const cover = solids
        .filter((s) => s.kind === "roof" && s.level === level.level)
        .map(({ rings }): Polygon => ({ outer: rings[0] as Pt[], holes: rings.slice(1) }));
      // Where a wall goes through a flat slab the wall stands, and what is inside a chimney with it (card RM9.417).
      const through = new Set(
        rows.flatMap((a) =>
          a.rule === "wall-through-roof" && a.field === `top_mm(L${level.level})` && "roof" in (a.value as object)
            ? [a.id]
            : [],
        ),
      );
      const opened = new Set(
        rows.flatMap((a) => {
          const v = a.rule === "roof-opened-for-chimney" ? (a.value as { level: number; wall: string }) : undefined;
          return v?.level === level.level ? [v.wall] : [];
        }),
      );
      const cuts = new RoofCuts();
      for (const w of level.walls)
        if (through.has(w.id))
          pushAll(
            cover,
            w.footprint.map((p) => (opened.has(w.id) ? { outer: p.outer } : p)),
          );
        // One on a house wall has no such row, and its own brick does not go round what is inside it.
        else if (opened.has(w.id)) {
          const stack = houseStack(w, level, cuts);
          pushAll(cover, stack ? [stack.plan] : w.footprint);
        }
      const rooms = level.floors
        .filter((f) => {
          const planes = roofs
            .filter((r) => coversRoom(r, f.polygon))
            .flatMap((r) => (r.planes ?? []).map((p) => ({ outer: p.ring })));
          const split = cutUnder(f.polygon, [...cover, ...planes], "roof");
          if (split) return planArea(split.clear) > OPEN_MIN_UM2;
          rows.push({
            kind: "view",
            field: `roof(L${level.level})`,
            value: { unresolved: f.id },
            provenance: "derived",
            rule: "section-room-roof-cut-unresolved",
          });
          return false;
        })
        .map((f) => f.id);
      return rooms.length ? [{ level, rooms }] : [];
    }
    const above = levels
      .slice(i + 1)
      .flatMap((l) => [...ringsOf(l), ...l.outdoor.map((o) => outdoorReach(o).outer), ...l.roofs.map((r) => r.ring)]);
    const open = openUnder([...roofs.map((r) => r.ring), ...above]);
    // A room goes to the middle of its walls and a terrace over it to their faces: what lies between is the wall's own
    // top (card RM9.558).
    const terraced = !!levels[i + 1]?.outdoor.length;
    const tops = level.walls.flatMap((w) => (w.height >= level.storeyHeight ? w.footprint : []));
    const closed = (polygon: Polygon, local: typeof roofs): boolean => {
      const cover = [...local.map((r) => r.ring), ...above].map((outer): Polygon => ({ outer: [...outer] }));
      const split = terraced && tops.length > 0 && cuts.cut(polygon, [...cover, ...tops], "roof");
      return !!split && planArea(split.clear) <= OPEN_MIN_UM2;
    };
    const rooms = level.floors
      .filter(({ polygon }) => {
        const local = roofs.filter((r) => coversRoom(r, polygon));
        const bare =
          local.length === roofs.length ? open(polygon) : openUnder([...local.map((r) => r.ring), ...above])(polygon);
        return bare && !closed(polygon, local);
      })
      .map((f) => f.id);
    return rooms.length > 0 ? [{ level, rooms }] : [];
  });
}

/** Only a passage with no written head inherits the top of its wall when that top moves. */
function loses(
  a: Assumption,
  storeys: Scene3D["levels"],
  down: CollectedMesh["down"],
  heads: ReadonlySet<string>,
): boolean {
  const whole = (a.value as { omitted?: unknown } | null)?.omitted;
  if (a.rule.startsWith("opening-omitted") || whole === "all of it") return true;
  const level = storeys.find((l) => a.field.endsWith(`(L${l.level})`));
  const opening = level?.openings.find((o) => o.id === a.id);
  // The view clips every part of a doorway, including the casing above the head.
  // Its range is on the scene's z, while the head is measured up from this floor, or from the ground it went to.
  if (a.rule === "section-omits-opening-under-slope" && level && opening) {
    const { from } = a.value as { from: number };
    if (um(from) >= level.elevation + opening.head + (down?.get(`${opening.id}(L${level.level})`) ?? 0)) return false;
  }
  // A landing door can extend beyond its own wall. Compare its written
  // head with the top allowed across storeys when the next slab lowers it.
  if (a.rule === "head-at-slab-above" && opening?.on?.top !== undefined) return opening.head > opening.on.top;
  if (!level || opening?.kind !== "opening" || heads.has(`${level.level}/${opening.id}`)) return true;
  const host = level.walls.find((w) => w.id === opening.host);
  return !host || opening.head !== host.height;
}

/**
 * The one heights of the roofs over the storeys that a wall or a post is drawn up to, and no higher; sorted, once each.
 * A window as wide as the wall dormer it stands in leaves no wall beside it: a door, a window or an opening whose head
 * a roof lowers counts as well.
 */
function drawnUpTo(c: CollectedMesh, rows: readonly Assumption[]): Um[] {
  const lowered = new Set(
    rows.flatMap((a) =>
      a.rule === "head-at-roof" || a.rule === "section-omits-opening-under-slope"
        ? [`${a.id} ${/\(L-?\d+\)$/.exec(a.field)?.[0]}`]
        : [],
    ),
  );
  const tops = new Set(
    c.solids.flatMap((s) =>
      s.kind === "wall" || s.kind === "column" || lowered.has(`${s.id} (L${s.level})`) ? [`${s.level}:${s.z1}`] : [],
    ),
  );
  const at = c.roofStops.filter((r) => tops.has(`${r.level}:${r.at}`)).map((r) => r.at);
  return [...new Set(at)].sort((a, b) => a - b);
}

/** The mesh's rows of a wall or a post that stops, whole or in part, at the underside of the slab above. */
const AT_SLAB_RULES: ReadonlySet<string> = new Set(["stops-under-slab-above", "part-stops-under-slab-above"]);

/** What a view cuts short under the pitched roofs of a storey. */
interface CutHere {
  /** A wall or a post goes up to the storey above, not to the roof, or may (`cutUnderRoofs`). */
  floor: boolean;
  /** The same of one that is gone from the storey's floor up. */
  floorGone: boolean;
  /** The walls gone from the storey's floor up, by id. */
  walls: Set<string>;
}

/**
 * The walls and posts a view cuts short, by storey. One goes up to the storey above where the mesh stops it at the
 * slab. Under no slab (a `void`) there is no row for it: one whose highest top is the storey's height is taken to go up
 * too. That can be one that runs out past the roof's edge and keeps the height there with nothing above it, or a gable
 * just as high: the notes then say "to the roof or to the floor above" of walls that all go up to the roof.
 */
function cutUnderRoofs(
  c: CollectedMesh,
  storeys: Scene3D["levels"],
  rows: readonly Assumption[],
): Map<number, CutHere> {
  const name = (kind: string, id: string | undefined, field: string): string => `${kind} ${id ?? ""} ${field}`;
  const height = new Map<string, number>(storeys.slice(0, -1).map((l) => [`top_mm(L${l.level})`, l.storeyHeight / MM]));
  const atFloor = new Set(
    rows.flatMap((a) => {
      const high = a.rule === "top-follows-roof" ? (a.value as { high?: number }).high : undefined;
      const ends = AT_SLAB_RULES.has(a.rule) || (high !== undefined && high === height.get(a.field));
      return ends ? [name(a.kind, a.id, a.field)] : [];
    }),
  );
  const elevation = new Map(storeys.map((l) => [l.level, l.elevation] as const));
  const out = new Map<number, CutHere>();
  for (const l of c.leftOut) {
    if (l.why !== "under-slope" || (l.kind !== "wall" && l.kind !== "column")) continue;
    const here = out.get(l.level) ?? { floor: false, floorGone: false, walls: new Set() };
    out.set(l.level, here);
    const floor = atFloor.has(name(l.kind, l.id, `top_mm(L${l.level})`));
    // From its floor, or from the ground under that.
    const gone = l.from !== undefined && l.from <= (elevation.get(l.level) ?? -Infinity);
    here.floor ||= floor;
    here.floorGone ||= floor && gone;
    if (gone && l.kind === "wall") here.walls.add(l.id);
  }
  return out;
}

/**
 * Whether one of the walls `ids` is a gable: an exterior wall with a face along a verge of one of `roofs`, under the
 * plane that has the verge. A hipped roof has no verge; a wall along the eaves runs across them.
 */
function hasGable(level: Level, ids: ReadonlySet<string>, roofs: readonly Roof[]): boolean {
  const edges = (ring: readonly Pt[]): Array<[Pt, Pt]> => ring.map((p, k) => [p, ring[(k + 1) % ring.length] as Pt]);
  const verges = roofs.flatMap((r) =>
    (r.planes ?? []).flatMap((p) =>
      edges(p.ring).flatMap(([a, b], k) =>
        p.edges[k] === "verge" ? [{ ring: p.ring.map(([x, y]) => ({ x, y })), x: b[0] - a[0], y: b[1] - a[1] }] : [],
      ),
    ),
  );
  if (verges.length === 0) return false;
  return level.walls.some(
    (w) =>
      ids.has(w.id) &&
      w.category === "exterior" &&
      w.footprint
        .flatMap((p) => [p.outer, ...(p.holes ?? [])])
        .flatMap(edges)
        .some(([a, b]) => {
          const [x, y] = [b[0] - a[0], b[1] - a[1]];
          const long = Math.hypot(x, y);
          // Not the wall's own end.
          if (long <= 1.5 * w.thickness) return false;
          const at = [0.25, 0.75].map((t): Pt => [a[0] + t * x, a[1] + t * y]);
          return verges.some(
            (v) =>
              Math.abs(x * v.y - y * v.x) <= 1e-3 * long * Math.hypot(v.x, v.y) &&
              at.some((q) => inRing({ x: q[0], y: q[1] }, v.ring)),
          );
        }),
  );
}

const hasDormer = (r: Roof): boolean => r.planes?.some((p) => p.dormer) ?? false;

/** The most rooms {@link floorOffsetNote} names, and the widest one's name may be, in mm at the notes' size. */
const MOST_ROOMS_NAMED = 8;
const ROOM_NAME_MM = 40;

/**
 * The rooms whose floor the plan lifts or sinks from the storey's (`floor_offset`), which no sheet draws yet (card
 * RM9.1096), with the level each floor should be at; `undefined` where there is none. Said of every room of the
 * storeys the sheet tells of, whether or not the section line meets it: a door or a window of one shows from outside.
 */
function floorOffsetNote(
  storeys: readonly Storey[],
  told: Scene3D["levels"],
  zero: Um,
  num: DrawnNumber,
): Words | undefined {
  const at: string[] = [];
  let more = 0;
  for (const { level, elevation } of told)
    for (const e of storeys.find((s) => s.level === level)?.ir.elements ?? []) {
      if (e.kind !== "room" || !e.floorOffset) continue;
      if (at.length === MOST_ROOMS_NAMED) {
        more++;
        continue;
      }
      const name = fitText(e.label?.replace(/\s+/g, " ").trim() || e.id, TEXT.note, ROOM_NAME_MM);
      at.push(`"${name}" ${levelFigure(elevation + um(e.floorOffset) - zero, num)}`);
    }
  if (at.length === 0) return undefined;
  // Commas between figures that hold commas would run together.
  const [zhAt, enAt] = [at.join("、"), at.join(num(".") === "," ? "; " : ", ")];
  return {
    zh: `未画平面图抬高或降低的房间地面：${zhAt}${more > 0 ? `，另有 ${more} 间` : ""}。这些房间及其旁的门窗都按本层楼面画出。`,
    en: `Not drawn: the floors of rooms the plan puts above or below the storey's: ${enAt}${more > 0 ? `; and ${more} more` : ""}. Those rooms, and the doors and windows beside them, are drawn from the storey floor.`,
  };
}

/** What the sheet's reader is told: what is not there, and what the plan does not say. */
function notesOf(
  c: CollectedMesh,
  zero: Um,
  ground: Um,
  storeys: Scene3D["levels"],
  rows: readonly Assumption[],
  looks: number,
  terrain: boolean,
  heads: ReadonlySet<string>,
  num: DrawnNumber,
): Words[] | number {
  const of = (rule: string): Assumption[] => rows.filter((a) => a.rule === rule);
  const out: Words[] = [];
  const drawn = of("section-roof-buildup-default").length > 0;
  if (drawn)
    out.push({
      zh: `坡屋面按假定的竖向厚度 ${ROOF_BUILDUP_MM} mm 画成实体。`,
      en: `Pitched roofs are drawn solid at an assumed thickness of ${ROOF_BUILDUP_MM} mm, measured upright.`,
    });
  const untold = of(SLOPED_ROOF_RULE).filter((a) => typeof a.value === "object");
  for (const a of untold) {
    const why = (a.value as { omitted: string }).omitted;
    out.push({
      zh: `坡屋面 ${a.id ?? ""} 未画：${FAULT_ZH[why] ?? why}。`,
      en: `Pitched roof ${a.id ?? ""} is not drawn: ${why}.`,
    });
  }
  // Where a dormer's sides are drawn, the boards of the same roof that are not are a wing's (card RM9.453).
  const omitted = of("section-omits-roof-cheek");
  const sided = new Set(c.solids.filter((s) => s.kind === "roof" && s.whole !== s.key).map((s) => s.key));
  const keyOf = ({ id, field }: Assumption): string =>
    `L${/^cheeks\(L(-?\d+)\)$/.exec(field)?.[1]}/roof:${id}:${CHEEK}`;
  const wings = omitted.filter((a) => sided.has(keyOf(a))).length;
  if (wings > 0)
    out.push({
      zh: `未画封住翼部檐口侧面的板（${wings} 处屋面）。`,
      en: `Not drawn: the boards that close the sides of a wing's eaves (roofs: ${wings}).`,
    });
  const cheeks = omitted.length - wings;
  if (cheeks > 0)
    out.push({
      zh: `未画封住老虎窗两侧或翼部檐口侧面的板（${cheeks} 处屋面）。`,
      en: `Not drawn: the boards that close the sides of a dormer or of a wing's eaves (roofs: ${cheeks}).`,
    });
  // A dormer's roof the mesh left a side of open: what it built is drawn, so the rest has to be said, but not of a
  // roof a sentence says is not drawn, or has none of its boards drawn.
  const unsaid = new Set(
    storeys.flatMap((l) => l.roofs.filter(hasDormer).map((r) => `L${l.level}/roof:${r.id}:${CHEEK}`)),
  );
  for (const a of [...of(SLOPED_ROOF_RULE), ...omitted])
    if (!sided.has(keyOf(a))) unsaid.delete(`L${/\(L(-?\d+)\)$/.exec(a.field)?.[1]}/roof:${a.id}:${CHEEK}`);
  const open = of("roof-cheek-board-default").filter(
    (a) => unsaid.has(keyOf(a)) && (a.value as { left_open?: number }).left_open !== undefined,
  ).length;
  if (open > 0)
    out.push({
      zh: `封住老虎窗两侧或翼部檐口侧面的板未画全（${open} 处屋面）。`,
      en: `Not drawn in full: the boards that close the sides of a dormer or of a wing's eaves (roofs: ${open}).`,
    });
  const roofs = of(SLOPED_ROOF_RULE).length - untold.length;
  const cut = cutUnderRoofs(c, storeys, rows);
  if (roofs > 0) {
    const at = drawnUpTo(c, rows).map((z) => levelFigure(z - zero, num));
    // Commas between figures that hold commas would run together.
    const [zhAt, enAt] = [at.join("、"), at.join(num(".") === "," ? "; " : ", ")];
    out.push(
      at.length === 0
        ? { zh: `未画坡屋面（${roofs} 处）。`, en: `Not drawn: pitched roofs (${roofs}).` }
        : [...cut.values()].some((h) => h.floor)
          ? {
              zh: `未画坡屋面（${roofs} 处）；其下被截短的墙、柱，连同其中的门窗，只画到 ${zhAt}；它们实际到坡屋面或上层楼板为止。`,
              en: `Not drawn: pitched roofs (${roofs}). Walls and posts cut short under one, and the doors and windows in them, are drawn only up to ${enAt}; they go up to the roof or to the floor above.`,
            }
          : {
              zh: `未画坡屋面（${roofs} 处）；墙、柱止于坡屋面之处，连同其中的门窗，只画到 ${zhAt}。`,
              en: `Not drawn: pitched roofs (${roofs}). Where walls and posts end at one, they and the doors and windows in them are drawn only up to ${enAt}.`,
            },
    );
  }
  // Every roof window that stays and is not drawn (card RM9.451), those the scene or the mesh could not build too. One of
  // a roof that is not drawn goes with it, and one with a part left out has a row that says so.
  const lost = new Set(of("section-omits-roof-window").map((a) => `${a.id}${/\(L-?\d+\)$/.exec(a.field)?.[0]}`));
  const crossed = new Set(untold.map((a) => `L${/\(L(-?\d+)\)$/.exec(a.field)?.[1]}/roof:${a.id}`));
  const built = windowsIn(c.solids.filter((s) => !crossed.has(s.whole ?? "")));
  const windows =
    storeys.reduce((n, l) => n + (l.roofWindows?.length ?? 0), of("roof-window-under-wing-omitted").length) -
    [...built].filter((w) => !lost.has(w)).length;
  if (windows > 0) out.push({ zh: `未画天窗（${windows} 个）。`, en: `Not drawn: roof windows (${windows}).` });
  // A roof whose one height is its storey's floor leaves nothing that ends under it: all of the storey's, or some.
  const floors = new Map(storeys.map((l) => [l.level, l.elevation] as const));
  const bare = c.roofStops.filter((r) => r.at === floors.get(r.level));
  const gone = new Set(bare.map((r) => r.level));
  const whole = new Set(bare.filter((r) => r.inside).map((r) => r.level));
  // Read the ledger once for all the cut rules. A mesh cut and a view cut name the same opening.
  const lostOpenings = new Set<string>();
  const untrimmed = new Set<string>();
  const missingWalls = new Map<string, boolean>();
  for (const a of rows) {
    if (OPENING_RULES.has(a.rule) && loses(a, storeys, c.down, heads))
      lostOpenings.add(`${/\(L-?\d+\)$/.exec(a.field)?.[0] ?? ""} ${a.id ?? ""}`);
    if (!gone.size || !a.id) continue;
    if (a.rule === "opening-end-bare") untrimmed.add(a.id);
    if (a.rule === "section-omits-top-under-slope" && a.kind === "wall")
      missingWalls.set(`${a.field} ${a.id}`, (a.value as { omitted: string }).omitted === "all of it");
  }
  for (const lv of storeys) {
    const { level } = lv;
    if (!gone.has(level)) continue;
    const some = !whole.has(level);
    const ids = new Set(bare.filter((r) => r.level === level).map((r) => r.roof));
    const here = cut.get(level);
    const atFloor = here ? roofsOver(lv, storeys).filter((r) => ids.has(r.id)) : [];
    // An opening with none of its wall left at an end has no trim node to lose there. It ends at the wall top
    // unless the view omits its host all the way down to the floor, there or everywhere.
    if (untrimmed.size && missingWalls.size) {
      looks += lv.openings.length;
      if (looks > MAX_VIEW_LOOKS) return looks;
      for (const o of lv.openings) {
        const all = untrimmed.has(o.id) ? missingWalls.get(`above_mm(L${level}) ${o.host}`) : undefined;
        if (all === undefined) continue;
        // A full-width opening leaves only a lintel, so the wall loss begins above the floor.
        // On a mixed storey check the opening's own position, not the roof over another wing.
        // Its middle and its ends: it can run from under a roof that stops at the floor to one that does not.
        let lost = all && (!some || here?.walls.has(o.host));
        for (const p of lost ? [] : [o.centre, ...o.jambs]) {
          looks += atFloor.length;
          if (looks > MAX_VIEW_LOOKS) return looks;
          for (const roof of atFloor) {
            looks += roof.ring.length;
            if (looks > MAX_VIEW_LOOKS) return looks;
            if (insideRoof(p, roof.ring)) {
              lost = true;
              break;
            }
          }
          if (lost) break;
        }
        if (lost) lostOpenings.add(`(L${level}) ${o.id}`);
      }
    }
    const gable = here !== undefined && hasGable(lv, here.walls, atFloor);
    const name = lv.name ?? level;
    const [zhGable, enGable] = gable ? ["（含山墙）", ", gables included,"] : ["", ""];
    // Of what goes up to the floor above, some can stand there with a height of its own: only what is cut is named.
    out.push(
      here?.floorGone
        ? {
            zh: `“${name}”层坡屋面下被略去的墙${zhGable}、柱及其中的门窗未画；它们实际到坡屋面或上层楼板为止。`,
            en: `Not drawn on the storey "${name}": walls${enGable} and posts cut away under a pitched roof, and their doors and windows; they go up to the roof or to the floor above.`,
          }
        : {
            zh: `“${name}”层${some ? "部分" : ""}止于坡屋面的墙${zhGable}、柱及其中的门窗未画。`,
            en: `Not drawn on the storey "${name}": ${some ? "some " : ""}walls${enGable} and posts that end at a pitched roof, and their doors and windows.`,
          },
    );
  }
  const openings = lostOpenings.size;
  if (openings > 0)
    out.push({
      zh: `坡屋面或上层楼板下截短或未画的门窗洞口：${openings} 个。`,
      en: `Doors, windows and openings cut short or left out under a pitched roof or the slab above: ${openings}.`,
    });
  // A door on a landing over its own storey that could not be opened there is not drawn at all (card RM9.576).
  const onLanding = of("landing-door-stops-at-storey-top");
  const unbuilt = onLanding.filter((a) => (a.value as { not_built?: string }).not_built !== undefined).length;
  const landing = onLanding.length - unbuilt;
  if (landing > 0)
    out.push({
      zh: `楼梯平台上的门画低了，止于上一层之下：${landing} 扇。`,
      en: `Doors on a stair landing drawn too low, stopping under the storey above: ${landing}.`,
    });
  if (unbuilt > 0)
    out.push({
      zh: `楼梯平台高于门所在楼层、无法在那一层开洞而未画的门：${unbuilt} 扇。`,
      en: `Doors on a stair landing over their own storey, not drawn because no doorway could be opened there: ${unbuilt}.`,
    });
  // A wall or a post a piece of which breaks a condition of a sloping top (`footFault`) is drawn without that piece.
  const said = new Set<string>();
  for (const a of of("section-omits-not-collected")) {
    const why = (a.value as { omitted?: string }).omitted;
    const k = `${a.kind} ${a.id ?? ""} ${a.field} ${why}`;
    if (!why || (a.kind !== "wall" && a.kind !== "column") || said.has(k)) continue;
    said.add(k);
    const [zh, en] = a.kind === "wall" ? ["墙", "Wall"] : ["柱", "Post"];
    out.push({
      zh: `${zh} ${a.id ?? ""} 未画全：${FAULT_ZH[why] ?? why}。`,
      en: `${en} ${a.id ?? ""} is not drawn in full: ${why}.`,
    });
  }
  // A slab that stops under the roof carried onto its storey ends there in a wedge no view collects (card RM9.380).
  const wedges = of("section-omits-not-collected").filter((a) => a.kind === "slab").length;
  if (wedges > 0)
    out.push({
      zh: `未画楼板伸到坡屋面下的斜边（${wedges} 层）。`,
      en: `Not drawn: the sloping edge of the floor slab where it ends under a pitched roof (storeys: ${wedges}).`,
    });
  // Not drawn: a stair the view leaves out, all of it, saying why (`section-omits-stairs`, card DS15), and one built
  // nowhere (off the plan: a stair with nowhere to climb from). One built and kept is drawn, or hidden where it stands
  // behind something: neither is counted. Where one shows, the sheet says how it is drawn.
  const left = of("section-omits-stairs").filter(
    (a) => typeof (a.value as { omitted?: unknown })?.omitted === "string",
  );
  const leftKeys = new Set(left.map((a) => `L${/\(L(-?\d+)\)$/.exec(a.field)?.[1] ?? ""}/stair:${a.id ?? ""}`));
  const kept = new Set(c.solids.filter((s) => s.kind === "stair" && !leftKeys.has(s.key)).map((s) => s.id));
  const stairs = new Set(storeys.flatMap((l) => l.stairs.map((s) => s.id)).filter((id) => !kept.has(id))).size;
  if (stairs > 0) out.push({ zh: `未画楼梯（${stairs} 部）。`, en: `Not drawn: stairs (${stairs}).` });
  for (const a of left) {
    const why = (a.value as { omitted: string }).omitted;
    out.push({
      zh: `楼梯 ${a.id ?? ""} 未画：${FAULT_ZH[why] ?? why}。`,
      en: `Stair ${a.id ?? ""} is not drawn: ${why}.`,
    });
  }
  if (of("section-stair-waist-default").length > 0)
    out.push({
      zh: "楼梯按假定的梯板厚画成实体；未画扶手、栏杆。",
      en: "Stairs are drawn solid on an assumed waist; handrails and balusters are not drawn.",
    });
  const plinths = (of("section-stair-plinth-assumed")[0]?.value as number | undefined) ?? 0;
  if (plinths > 0)
    out.push({
      zh: `楼梯脚高出室外地面，其下画有假定的基座，平面图没有写（${plinths} 部）。`,
      en: `A stair whose foot is above the ground outside stands on an assumed plinth the plan does not write (stairs: ${plinths}).`,
    });
  if (of("v0-omits-vertical-transport").length > 0)
    out.push({ zh: "未画电梯、自动扶梯。", en: "Not drawn: lifts and escalators." });
  if (of("section-omits-demolished").length > 0) out.push({ ...DEMOLISHED_WALLS });
  const demolished = hasDemolishedRoof(rows);
  if (demolished) out.push({ ...DEMOLISHED_ROOFS });
  if (hasDemolishedRoofWindow(rows)) out.push({ ...DEMOLISHED_ROOF_WINDOWS });
  // Whether or not the plan writes a `ground` too (card RM9.557): no sheet draws the triangles.
  if (terrain) {
    const at = levelFigure(ground - zero, num);
    out.push({
      zh: `未画地形；室外地面按 ${at} 画平。`,
      en: `Not drawn: the terrain. The ground is drawn level at ${at}.`,
    });
  }
  if (of(GROUND_Z_DEFAULT_RULE).length > 0)
    out.push({
      zh: `平面图没有写室外地面标高，按 ${levelFigure(0, num)} 画。`,
      en: `The plan gives no ground level; it is taken as ${levelFigure(0, num)}.`,
    });
  const flights = flightsInEarth(storeys, ground);
  if (flights > 0)
    out.push({
      zh: `未画室外地面线及以下的室外踏步（${flights} 处）。`,
      en: `Not drawn: treads of outside steps at or below the ground line (flights: ${flights}).`,
    });
  const gaps = of("roof-flat-gap").map((a) => (a.value as { gap: number }).gap);
  const most = Math.max(0, maxOf(gaps));
  if (most > 0)
    out.push({
      zh: `写了高度的平屋面高出其下的墙或柱，最多空 ${Math.round(most)} mm（${gaps.length} 处）。`,
      en: `A flat roof with a written height stands clear of walls or posts under it, by up to ${Math.round(most)} mm (roofs: ${gaps.length}).`,
    });
  const sunk = of("roof-flat-below-floor").length;
  if (sunk > 0)
    out.push({
      zh: `有 ${sunk} 处平屋面写的高度不到屋面板厚，板底低于本层楼面。`,
      en: `A flat roof is written lower than its own thickness above the floor, so its underside is below that floor (roofs: ${sunk}).`,
    });
  const assumed = of("roof-default-footprint")[0];
  if (assumed?.value === OUTLINED_ROOF)
    out.push({
      zh: "下层轮廓屋面遮挡坡屋面的顶层房间，未覆盖部分按平屋面画。",
      en: "A flat roof is assumed over uncovered parts of top-storey rooms above a lower roof outline.",
    });
  else if (assumed?.value === BESIDE_ROOF)
    out.push({
      zh: "下层的坡屋面没有盖住，或没有高出其楼面的顶层部分，按平屋面画。",
      en: "A flat roof is assumed over the parts of the top storey that the pitched roof from a storey below does not cover or does not rise above.",
    });
  else if (assumed?.value === BESIDE_PARTIAL_ROOF)
    out.push({
      zh: "已声明的屋面盖住不到一半的顶层房间，未覆盖的部分按平屋面画。",
      en: "A flat roof is assumed over the open parts of top-storey rooms that the declared roofs cover less than half of.",
    });
  else if (assumed?.value === PARTIAL_ROOF)
    out.push({
      zh: "顶层墙体轮廓内，已声明的坡面未覆盖的部分和保持层高的墙顶按平屋面画。",
      en: "The flat roof is assumed outside declared planes and over walls that keep the top storey's height.",
    });
  else if (assumed && demolished)
    out.push({
      zh: "顶层没有屋面，图中的平屋面为假定。",
      en: "The top storey has no roof. The flat one drawn is assumed.",
    });
  else if (assumed)
    out.push({
      zh: "平面图没有写屋面，图中的平屋面为假定。",
      en: "The plan writes no roof over the top storey; the flat one is assumed.",
    });
  return out;
}

const PEN_OF: Readonly<Record<LineKind, PenName>> = { cut: "cut", outline: "outline", edge: "edge" };

/**
 * The assumed roof and each storey's slab take their outline from the walls. Joinery may divide the same arc into
 * different chords, in the wall under such an edge or in the one over it. Check their original ends, before the view
 * splits the chords at crossings or at the section plane.
 */
function curvedSeam(
  storeys: readonly Storey[],
  view: View,
  mesh: CollectedMesh,
  ground: Um,
  pay: (n: number) => boolean,
): SameArc {
  const at = toView(view);
  const curved = new Map<number, Map<string, core.RWall>>();
  const top = storeys.at(-1);
  let assumed: boolean | undefined;
  /** The storey's exterior walls with an arc: read once a pair of it meets with a step in depth. */
  const wallsOf = (level: number): Map<string, core.RWall> | undefined => {
    const known = curved.get(level);
    if (known) return known;
    const all = storeys.find((s) => s.level === level)?.ir.walls ?? [];
    if (!pay(storeys.length + all.length)) return undefined;
    const made = new Map(all.flatMap((w) => (w.arcs && w.category === "exterior" ? [[w.id, w] as const] : [])));
    curved.set(level, made);
    return made;
  };
  const roofAssumed = (): boolean => {
    const rows = mesh.mesh.assumptions;
    if (!pay(rows.length)) return false;
    return rows.some(
      (a) =>
        a.rule === "roof-default-footprint" &&
        a.id === `L${top?.level}` &&
        (a.value === WHOLE_ROOF || a.value === OPENED_ROOF),
    );
  };
  return (raw, f, g) => {
    const [below, above] = [raw.solids[f.solid]?.s, raw.solids[g.solid]?.s];
    if (!below || !above || below.z1 !== above.z0 || below.head || above.foot) return false;
    const wall = below.kind === "wall" ? below : above;
    const edge = below.kind === "wall" ? above : below;
    if (wall.kind !== "wall") return false;
    if (edge.kind === "roof") {
      if (edge !== above || edge.head || wall.level !== top?.level || edge.level !== top.level) return false;
      assumed ??= roofAssumed();
      if (!assumed) return false;
      // The ground line covers a joint at its own height.
    } else if (edge.kind !== "slab" || below.z1 === ground) return false;
    const w = wallsOf(wall.level)?.get(wall.id);
    if (!w?.arcs || !pay(w.arcs.length)) return false;
    const same = (p: Pt, q: Pt): boolean => Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])) <= 1;
    for (const arc of w.arcs) {
      if (!arc) continue;
      const [u, d] = at([arc.center.x * MM, arc.center.y * MM]);
      // The near half shows the wall's outer face, the far half its inner one: a facade that curves inwards.
      const near = f.a[1] + f.b[1] < 2 * d;
      if (near !== g.a[1] + g.b[1] < 2 * d) continue;
      const r = (arc.r + (near ? w.thickness : -w.thickness) / 2) * MM;
      const [ax, ay] = at([arc.a.x * MM, arc.a.y * MM]);
      const [bx, by] = at([arc.b.x * MM, arc.b.y * MM]);
      // toView reverses orientation. Allow only the rounding of each coordinate to the nearest µm.
      const sign = -Math.sign(arc.sweep);
      const slack = arc.r * MM * Math.SQRT1_2;
      const on = ([x, y]: Pt) => {
        if (Math.abs(Math.hypot(x - u, y - d) - r) > Math.SQRT1_2) return false;
        const after = sign * ((ax - u) * (y - d) - (ay - d) * (x - u)) >= -slack;
        const before = sign * ((x - u) * (by - d) - (y - d) * (bx - u)) >= -slack;
        return Math.abs(arc.sweep) <= Math.PI ? after && before : after || before;
      };
      // Where the arc meets the next run at an angle, the last chord of both ends at that one corner, off the circle.
      const [a, b] = [on(f.a) && on(g.a), on(f.b) && on(g.b)];
      if ((a && b) || (a && same(f.b, g.b)) || (b && same(f.a, g.a))) return true;
    }
    return false;
  };
}

/** The linings of the roofs drawn, storey by storey, as the core leaves them at a wing's roof and round a dormer. */
function linedStoreys(scene: Scene3D, storeys: readonly Storey[], of: CollectedMesh, rows: readonly Assumption[]) {
  // One at a time: taking the whole namespace apart puts all of the core, its PDF writer too, in a browser bundle.
  const roofValleys = (core as Partial<typeof core>).roofValleys;
  const dormeredSurfaces = (core as Partial<typeof core>).dormeredSurfaces;
  const left = new Set(rows.flatMap((a) => (a.rule === SLOPED_ROOF_RULE ? [`${a.id}\n${a.field}`] : [])));
  return scene.levels.flatMap((level, i): Lined[] => {
    const ir = storeys.find((s) => s.level === level.level)?.ir;
    const roofs = (ir?.elements ?? []).filter(
      (r): r is core.RRoof =>
        r.kind === "roof" &&
        (r.surfaces ?? []).some((s) => s.kind === "ceiling") &&
        level.roofs.some((o) => o.id === r.id && o.planes) &&
        !left.has(`${r.id}\nplanes(L${level.level})`),
    );
    if (!ir || roofs.length === 0) return [];
    const joined = roofValleys?.(ir).surfaces;
    const linings = new Map(
      roofs.map((r) => {
        const own = joined?.get(r) ?? r.surfaces ?? [];
        return [r.id, ((r.dormers && dormeredSurfaces?.(r, own)) || own).filter((s) => s.kind === "ceiling")] as const;
      }),
    );
    const bare = roofs.flatMap((r) =>
      (r.dormers ?? []).flatMap((d) =>
        d.surfaces.some((s) => s.kind === "ceiling") ? [] : d.surfaces.map((surface) => ({ roof: r.id, surface })),
      ),
    );
    const over = scene.levels[i + 1];
    const feet = over ? of.solids.flatMap((s) => (s.kind === "slab" && s.level === over.level ? [s.z0] : [])) : [];
    return [
      {
        level,
        linings,
        bare,
        voids: over?.voids ?? [],
        ...(feet.length > 0 ? { slabFoot: feet.reduce((a, b) => Math.min(a, b)) } : {}),
      },
    ];
  });
}

/** The plan in `source` drawn as `ask` says, or the reason it is not. */
export function drawView(source: string, ask: ViewAsk, opts: DrawOptions = {}): DrawResult {
  if (ask.kind === "roof-plan") return drawRoofPlan(source, opts);
  const heads = new Set<string>();
  const outlines: (readonly EdgeLoop[])[] = [];
  const plan = adaptForDrawing(source, opts, {
    written: new Set<object>(),
    heads,
    ...(ask.kind === "section" ? { outlines } : {}),
  });
  if (!plan.ok) return plan;
  const { scene, storeys } = plan;
  // No sheet draws a terrain, so none is missing from it.
  const warnings = plan.warnings.filter((w) => w.code !== "W3D_TERRAIN_TOO_LARGE");
  // The sheets draw the ground level, and say so (`ground-z-terrain-not-read`): what follows a terrain would
  // stand off that line, so the view is of the plan without it.
  const { terrain: _, ...meta } = scene.meta;
  const built = collectMesh({ ...scene, meta });
  const chosen = choose(source, ask, opts, scene, built.solids);
  if ("ok" in chosen) return chosen;
  const { view, said, name, title, ends } = chosen;
  // The pitched roofs and the walls up to them, where the view can take them; else as a plan whose roofs are not drawn
  // (card RM9.452): a plan is refused only where that is over the limit too.
  // What is built round the roofs comes first of all to go (card RM9.453): with it no roof is lost that is drawn without.
  // Both are counted band by band, then near what changes (`near.ts`, card RM9.668), before the roofs are given up
  // (card RM9.687); the view without them is then counted both ways too. What fits band by band is drawn as it was. So a
  // view is counted at most six times, twice where it has no pitched roof, each time up to the limit and no further.
  let looks = 0;
  let prepared: PreparedView = {};
  const fits = (of: CollectedMesh, near: boolean, costs?: ViewCosts): boolean => {
    prepared = near ? { near } : {};
    looks = viewLooks(of.solids, view, MAX_VIEW_LOOKS, costs, prepared);
    return looks <= MAX_VIEW_LOOKS;
  };
  const whole = withRoofs(built);
  const roofed = whole ? [withDetails(built), whole].filter((of) => of !== undefined) : [];
  const shownOf = roofed.find((of) => fits(of, false)) ?? roofed.find((of) => fits(of, true)) ?? built;
  // Only the view without its roofs can be refused. A discarded roof or an invisible stair cannot be its cause.
  // The costs are the first count's of it, and so is what they are a share of.
  const costs: ViewCosts = {};
  let counted = 0;
  const tooLarge = (count?: number) =>
    refuse(
      "E3D_VIEW_TOO_LARGE",
      `this view takes ${count === undefined ? "more looks than" : `${count} looks, over`} the limit of ${MAX_VIEW_LOOKS}; nothing is drawn. ${sizeAdvice(costs, prepared.near || count === undefined ? counted : count)}`,
    );
  if (shownOf === built && !fits(built, false, costs)) {
    counted = looks;
    if (!fits(built, true)) return tooLarge();
  }
  const roofsDrawn = shownOf !== built;
  const zero = zeroOf(scene, storeys);
  const num = drawnNumber(storeys);
  const site = storeys[0]?.ir.site ?? storeys[0]?.ir.siteWithoutStreet;
  const terrain = (site?.terrain?.tris.length ?? 0) > 0;
  const ground = scene.meta.groundZ ?? 0;
  const groundRows = scene.meta.assumptions.filter((a) => GROUND_Z_RULES.has(a.rule));
  // Telling a curved wall's seams from its edges takes from what the view has left. It refuses no view: past the limit,
  // for the seams or for the notes after them, the view is drawn with every line the envelope has.
  let seams = 0;
  const curved = storeys.some((s) => s.ir.walls.some((w) => w.arcs && w.category === "exterior"));
  const sameArc = curved
    ? curvedSeam(storeys, view, shownOf, ground, (n) => {
        seams += n;
        return looks + seams <= MAX_VIEW_LOOKS;
      })
    : undefined;
  const raw = prepared.draw?.();
  let drawing = sectionView(shownOf, view, sameArc, raw, ground);
  let rows: Assumption[] = [...groundRows, ...drawing.assumptions];
  let notes: Words[] | number =
    looks + seams > MAX_VIEW_LOOKS
      ? looks + seams
      : notesOf(shownOf, zero, ground, scene.levels, rows, looks + seams, terrain, heads, num);
  // Drawn again without the seams, the view has spent nothing on them.
  const resorted = typeof notes === "number" && seams > 0;
  if (resorted) {
    drawing = sectionView(shownOf, view, undefined, raw, ground);
    rows = [...groundRows, ...drawing.assumptions];
    notes = notesOf(shownOf, zero, ground, scene.levels, rows, looks, terrain, heads, num);
    rows.push({
      kind: "view",
      field: "curved_wall_seams",
      value: { drawn: "where two divisions of one curved wall meet", limit: MAX_VIEW_LOOKS },
      provenance: "derived",
      rule: "section-curved-seams-over-limit",
    });
  }
  if (typeof notes === "number") return tooLarge(notes);
  const { bands, lines, dug } = drawing;
  const section = view.kind === "section";
  const shown = aboveGround(
    lines,
    ground,
    dug,
    scene.levels.some((l) => l.outdoor.some((o) => o.steps)),
  );
  // An elevation says nothing of a storey wholly below the ground: the earth is in front of it.
  const told = scene.levels.filter((l) => section || l.elevation + l.storeyHeight > ground);
  const offsets = floorOffsetNote(storeys, told, zero, num);
  if (offsets) notes.push(offsets);
  // A line at the ground's own height is the ground line's, not the building's.
  if (!shown.some((l) => l.z0 < ground || l.z1 > ground))
    return refuse(
      "E3D_VIEW_EMPTY",
      section
        ? "there is nothing to draw: nothing of the plan is cut by the section line or shows above the ground beyond it, the way it looks"
        : "there is nothing to draw: nothing of the plan shows above the ground on this side",
    );
  if (whole && !roofsDrawn) {
    rows.push({
      kind: "view",
      field: "pitched_roofs",
      value: { omitted: "too many sloping parts", limit: MAX_VIEW_LOOKS },
      provenance: "derived",
      rule: "section-roofs-over-limit",
    });
    notes.unshift({
      zh: "本视图中倾斜的部分太多，坡屋面未画。",
      en: "This view has too many sloping parts for its pitched roofs to be drawn.",
    });
  }
  // A section draws the lining the plan declares under a pitched roof, which the preview does not show (card RM9.315).
  const lined = section && roofsDrawn ? linedStoreys(scene, storeys, shownOf, rows) : [];
  let read = looks + (resorted ? 0 : seams);
  const lining =
    lined.length > 0
      ? cutLining(lined, toView(view), bands, windowsIn(shownOf.solids), (n) => {
          read += n;
          return read <= MAX_VIEW_LOOKS;
        })
      : undefined;
  if (lined.length > 0 && !lining) {
    rows.push({
      kind: "view",
      field: "roof_lining",
      value: { omitted: "too many parts", limit: MAX_VIEW_LOOKS },
      provenance: "derived",
      rule: "section-roof-lining-over-limit",
    });
    notes.push({
      zh: "本视图中的部分太多，屋面内衬未画。",
      en: "This view has too many parts for the roof lining to be drawn.",
    });
  }
  if (lining && lining.roofs.size > 0) {
    // The preview's own row says the lining is not shown: not so on this sheet.
    // Its row has no storey, and two storeys' roofs can share an id: there is one for each such roof, in their order.
    const told = new Map<string, boolean[]>();
    for (const l of scene.levels)
      for (const r of storeys.find((o) => o.level === l.level)?.ir.elements ?? []) {
        if (r.kind !== "roof" || !(r.surfaces ?? []).some((o) => o.kind === "ceiling")) continue;
        if (!l.roofs.some((o) => o.id === r.id && o.planes)) continue;
        told.set(r.id, [...(told.get(r.id) ?? []), lining.roofs.has(`L${l.level}/${r.id}`)]);
      }
    rows = rows.filter((r) => r.rule !== "roof-lining-not-shown" || !told.get(r.id ?? "")?.shift());
    rows.push({
      kind: "view",
      field: "roof_lining",
      value: { drawn: "one line, no thickness", roofs: [...lining.roofs] },
      provenance: "authored",
      rule: "section-roof-lining-line",
    });
  }
  if (lining && lining.buried.size > 0)
    rows.push({
      kind: "view",
      field: "roof_lining",
      value: {
        in_roof: "part of the lining is higher than the underside of the roof as drawn",
        drawn_thickness_mm: ROOF_BUILDUP_MM,
        roofs: [...lining.buried],
      },
      provenance: "derived",
      rule: "section-roof-lining-in-roof",
    });
  if (lining && lining.loose.size > 0)
    rows.push({
      kind: "view",
      field: "roof_lining",
      value: { omitted: "the plan declares no lining for a dormer that is cut", roofs: [...lining.loose] },
      provenance: "derived",
      rule: "section-roof-lining-dormer-open",
    });
  if (lining && lining.barred.size > 0)
    rows.push({
      kind: "view",
      field: "roof_window_reveal",
      value: { omitted: "a floor stands between the window and the lining", windows: [...lining.barred] },
      provenance: "derived",
      rule: "section-roof-window-reveal-barred",
    });
  if (lining && lining.windows.size > 0) {
    // The preview's one row on the frames says that no reveal is built: this sheet draws those of the windows it cuts.
    const all = [...windowsIn(shownOf.solids)].every((w) =>
      lining.windows.has(w.replace(/^(.*)\(L(-?\d+)\)$/, "L$2/$1")),
    );
    rows = rows.map((r) => {
      if (r.rule !== FRAME_RULE || r.kind !== "roof_window") return r;
      const { reveal, ...value } = r.value as Record<string, unknown>;
      return { ...r, value: all ? value : { ...value, reveal: { drawn: [...lining.windows], others: reveal } } };
    });
    rows.push({
      kind: "view",
      field: "roof_window_reveal",
      value: { sides: "square to the slope", windows: [...lining.windows] },
      provenance: "default",
      rule: "section-roof-window-reveal-default",
    });
    notes.push({
      zh: "屋面窗的洞壁假定垂直于屋面。",
      en: "The sides of a roof window's opening are assumed square to the slope.",
    });
  }
  // What is round the roofs is named by the notes, one kind at a time; the reason is the same for all of it.
  if (built.detailed && shownOf === whole)
    rows.push({
      kind: "view",
      field: "round_roofs",
      value: { omitted: "too many sloping parts", limit: MAX_VIEW_LOOKS },
      provenance: "derived",
      rule: "section-roof-details-over-limit",
    });
  const assume = (field: string, value: unknown, rule: string): void => {
    rows.push({ kind: "view", field, value, provenance: "default", rule });
  };

  if (ends) {
    const [b0, b1] = buildingExtent(built.solids, outlines, view);
    // Round the overrun, not the two positions. Left and right are sheet directions.
    const left = Math.round((ends[0] - b0) / MM);
    const right = Math.round((b1 - ends[1]) / MM);
    if (left > 0 || right > 0) {
      assume(
        "extent_mm",
        { mark: ends.map((u) => u / MM), building: [b0 / MM, b1 / MM], drawn: "the whole building" },
        "section-runs-past-its-mark",
      );
      const zh = [left > 0 ? `左端 ${left} mm` : "", right > 0 ? `右端 ${right} mm` : ""];
      const en = [left > 0 ? `${left} mm past the left end` : "", right > 0 ? `${right} mm past the right end` : ""];
      notes.push({
        zh: `建筑超出剖切线${zh.filter(Boolean).join("、")}。本图剖切整栋建筑。`,
        en: `The building extends ${en.filter(Boolean).join(" and ")} of the section line. The cut spans the whole building.`,
      });
    }
  }
  if (section && !bands.some((b) => b.cells.some((c) => c.cut && c.cls === "structure"))) {
    assume("cut", "nothing", "section-cuts-nothing");
    notes.push({ zh: "剖切线没有切到墙、柱或楼板。", en: "The section line cuts no wall, post or slab." });
  }
  const slabFoot = (l: Level): Um | undefined => {
    const feet = built.solids.flatMap((s) => (s.kind === "slab" && s.level === l.level ? [s.z0] : []));
    return feet.length > 0 ? feet.reduce((a, b) => Math.min(a, b)) : undefined;
  };
  for (const { level, gap } of hanging(scene.levels, slabFoot, ground, built.mesh)) {
    assume(`below_slab_mm(L${level.level})`, { omitted: gap / MM }, "section-omits-below-slab");
    notes.push({
      zh: `未画楼板与室外地面之间的部分（${num(String(gap / MM))} mm）。`,
      en: `Not drawn: what stands between the floor slab and the ground (${num(String(gap / MM))} mm).`,
    });
  }
  const demolished = hasDemolishedRoof(rows);
  for (const { level, rooms } of unroofed(scene.levels, rows, built.solids)) {
    assume(`roof(L${level.level})`, { none_over: rooms }, "section-no-roof-written");
    const of = level.name ?? `Level ${level.level}`;
    // State only that these rooms have no roof: nothing says whether a demolished one covered them.
    if (demolished) {
      notes.push(
        scene.levels.length > 1
          ? {
              zh: `“${of}”层的部分区域没有屋面。`,
              en: `Part of the storey "${of}" has no roof.`,
            }
          : { zh: "建筑的部分区域没有屋面。", en: "Part of the building has no roof." },
      );
      continue;
    }
    notes.push(
      scene.levels.length > 1
        ? {
            zh: `平面图没有给“${of}”层的一部分写屋面。`,
            en: `The plan writes no roof over part of the storey "${of}".`,
          }
        : { zh: "平面图没有给建筑的一部分写屋面。", en: "The plan writes no roof over part of the building." },
    );
  }
  if (shown.length !== lines.length || shown.some((l, i) => l !== lines[i]))
    assume("below_ground", "omitted outside the building", "section-omits-below-ground");

  const floors = told.map((l) => ({
    z: l.elevation,
    name: l.name ?? (scene.levels.length > 1 ? `层 Level ${l.level}` : "室内地面 Floor"),
  }));
  let roofTop = Number.NEGATIVE_INFINITY;
  // The lining at a full-height jamb can hide all the masonry. Read the building's
  // drawn lines, including secondary ones, but never take a fence for its top.
  for (const l of shown) if (l.cls !== "site") roofTop = Math.max(roofTop, l.z1);
  const partial = rows.some((a) => a.rule === SLOPED_ROOF_RULE);
  const heights = [
    ...floors,
    ...(floors.some((f) => f.z === ground) ? [] : [{ z: ground, name: "室外地面 Ground" }]),
    ...(roofTop > ground && !floors.some((f) => f.z === roofTop)
      ? [{ z: roofTop, name: partial ? "所画最高处 Highest drawn" : "顶 Top" }]
      : []),
  ].sort((a, b) => a.z - b.z);
  // Seen end on, an axis is a point of the view: the plan's x axes when looking up or down it.
  const at = toView(view);
  const along = view.look === "up" || view.look === "down" ? "x" : "y";
  const axes: Array<{ u: Um; label: string }> = [];
  for (const a of scene.levels.flatMap((l) => l.axes ?? [])) {
    if (a.axis !== along) continue;
    const u = at(along === "x" ? [a.pos, 0] : [0, a.pos])[0];
    if (!axes.some((x) => x.u === u)) axes.push({ u, label: a.label });
  }

  const us = [...shown.flatMap((l) => [l.u0, l.u1]), ...axes.map((a) => a.u)];
  const zs = [ground, ...shown.flatMap((l) => [l.z0, l.z1]), ...heights.map((h) => h.z)];
  const span = (xs: readonly number[]): [number, number] =>
    xs.reduce<[number, number]>(
      ([lo, hi], x) => [Math.min(lo, x), Math.max(hi, x)],
      [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
    );
  // A storey inside its roof, with nothing of it drawn, has its floor's mark and no height into the empty air.
  const hidden = new Set(
    shownOf.roofStops.filter((r) => r.inside && !standsOn(built.solids, r.level)).map((r) => r.level),
  );
  const standing = told.filter((l) => !hidden.has(l.level));
  const storeyHeights = standing.map((l) => ({ z0: l.elevation, z1: l.elevation + l.storeyHeight }));
  const [[u0, u1], [z0, z1]] = [span(us), span([...zs, ...storeyHeights.flatMap((s) => [s.z0, s.z1])])];
  const bare: Array<[Um, Um]> = [];
  let from = Number.NEGATIVE_INFINITY;
  for (const [a, b] of dug) {
    bare.push([from, a]);
    from = b;
  }
  bare.push([from, Number.POSITIVE_INFINITY]);
  const annotated: Annotated = {
    u0,
    u1,
    z0,
    z1,
    ground: { z: ground, open: bare },
    levels: heights.map(({ z, name }) => ({ z, text: `${levelFigure(z - zero, num)} ${name}` })),
    storeys: storeyHeights.map((s) => ({ ...s, text: num(String((s.z1 - s.z0) / MM)) })),
    axes,
    axesThrough: section,
    title,
    plan: scene.meta.name,
    notes,
  };
  const sheet: Sheet = chooseSheet((denom, width) => layOut(annotated, denom, width));
  const width = sheet.w - 2 * MARGIN;
  const size = layOut(annotated, sheet.denom, width);
  const laid = layOut(annotated, sheet.denom, width, (sheet.w - size.w) / 2, (sheet.h - size.h) / 2);
  const { x, y } = laid;
  const drawn = (pen: PenName, name: string, want: (l: ViewLine) => boolean): Mark => ({
    t: "lines",
    pen,
    name,
    segs: shown.filter(want).map((l): Seg => [x(l.u0), y(l.z0), x(l.u1), y(l.z1)]),
  });
  const poche: Box[] = bands.flatMap((b) =>
    b.cells.flatMap((c): Box[] =>
      c.cut && c.cls === "structure" && !c.top ? [[x(c.u0), y(b.z1), x(c.u1) - x(c.u0), y(b.z0) - y(b.z1)]] : [],
    ),
  );
  // A cut a sloping foot leans: the trapezoid from its foot to its top.
  const leaning: Quad[] = bands.flatMap((b) =>
    b.cells.flatMap((c): Quad[] => {
      const t = c.top;
      return c.cut && c.cls === "structure" && t
        ? [[x(c.u0), y(b.z0), x(c.u1), y(b.z0), x(t.u1), y(b.z1), x(t.u0), y(b.z1)]]
        : [];
    }),
  );
  const layers: Layer[] = [
    {
      name: "projection",
      marks: [
        drawn(PEN_OF.edge, "edge", (l) => l.kind === "edge"),
        drawn(PEN_OF.outline, "outline", (l) => l.kind === "outline"),
      ],
    },
    {
      name: "cut",
      marks: [
        { t: "fill", boxes: poche, ...(leaning.length > 0 ? { quads: leaning } : {}), fill: POCHE, name: "poche" },
        // Not filled, and in the thin pen: a frame is thinner on the sheet than two heavy lines.
        drawn(PEN_OF.edge, "cut-secondary", (l) => l.kind === "cut" && l.cls !== "structure"),
        drawn(PEN_OF.cut, "cut", (l) => l.kind === "cut" && l.cls === "structure"),
        ...(lining && lining.lines.length > 0
          ? [
              {
                t: "lines",
                pen: PEN_OF.edge,
                name: "lining",
                segs: lining.lines.map(([a, b, c, d]): Seg => [x(a), y(b), x(c), y(d)]),
              } satisfies Mark,
            ]
          : []),
      ],
    },
    { name: "ground", marks: laid.ground },
    { name: "annotation", marks: laid.marks },
  ];
  const svg = writeSvg({
    w: sheet.w,
    h: sheet.h,
    title: `${scene.meta.name}: ${title.zh} ${title.en} (${NOT_FOR_CONSTRUCTION.zh}; ${NOT_FOR_CONSTRUCTION.en})`,
    data: { view: said.kind, look: said.look, scale: `1:${sheet.denom}` },
    layers,
  });
  return {
    ok: true,
    svg,
    name,
    view: said,
    sheet: {
      scale: `1:${sheet.denom}`,
      w_mm: sheet.w,
      h_mm: sheet.h,
      ...(sheet.paper ? { paper: sheet.paper } : {}),
    },
    notes,
    assumptions: rows,
    warnings,
  };
}
