/**
 * A partition and its door moved 500 mm, handed over as DXF, and read back by a receiver who holds only files.
 * The opening's two edges, the leaf and the swing arc are each measured from what the file draws, in both
 * drawings, and each must have moved by the ordered distance; the doors and windows outside the order must not.
 * Run from the checkout with tsx: `--send <folder>` writes the handoff, `--receive <folder>` checks one.
 * DOOR-MOVE.md says what is read and what is not.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { compile, planToJson, toDxf } from "../../src/index.js";
import { type DxfRecord, dxfPairs, dxfRecords, dxfSection, groupOf } from "../../test/helpers/dxf.js";
import { isDirectRun } from "../direct-run.js";
import { blocksOf, editEntities, type Point } from "./door-change.js";
import { sha256 } from "./receiver.js";

export const source = readFileSync(new URL("./moved-partition.arch", import.meta.url), "utf8");
const VERSIONS = ["before", "after"] as const;
const LINE_OF_THE_MOVE = "let split = 4500";

/** What was ordered, in the source's coordinates (y down). Every opening not named stays where it is. */
export interface Order {
  level: number | null;
  doors: string[];
  by: Point;
}
export const ORDER: Order = { level: null, doors: ["inside"], by: [500, 0] };
export const moved = (text: string) => {
  if (text.split(LINE_OF_THE_MOVE).length !== 2) throw new Error("the line to move is not unique");
  return text.replace(LINE_OF_THE_MOVE, "let split = 5000");
};

/* ---------- What the source states ---------- */

export interface OpeningFact {
  id: string;
  kind: "door" | "window";
  /** DXF axes in millimetres: y points up, so the source's y changes sign. */
  at: Point;
  width: number;
  /** The host wall's own direction, a unit vector. `hinge` and `swing` are read along it. */
  along: Point;
  hinge?: "left" | "right";
  swing?: "in" | "out";
}

type PlanPage = NonNullable<ReturnType<typeof planToJson>["json"]>;
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const add = (a: Point, b: Point, k = 1): Point => [a[0] + b[0] * k, a[1] + b[1] * k];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
/** The component of `a` to the left of the unit vector `along`. */
const across = (a: Point, along: Point) => along[0] * a[1] - along[1] * a[0];
const unit = (a: Point): Point => {
  const size = Math.hypot(...a);
  return [a[0] / size, a[1] / size];
};

/**
 * The direction of the straight wall at a point, by the rules the language reference states: a written wall
 * runs from its first point to its last; a wall derived from rooms runs clockwise on the page round the
 * building, and a partition from its end with the smaller y, then x. Worked out here from the plan's own
 * points, never taken from the exporter's block rotation.
 */
function wallDirection(plan: PlanPage, at: { x: number; y: number }): Point | null {
  const through = (ring: readonly { x: number; y: number }[], closed: boolean) =>
    ring.flatMap((a, i): Point[] => {
      const b = ring[i + 1] ?? (closed ? ring[0] : undefined);
      if (!b || (a.x === b.x && a.y === b.y)) return [];
      const d: Point = [b.x - a.x, b.y - a.y];
      const p: Point = [at.x - a.x, at.y - a.y];
      const size = Math.hypot(...d);
      const t = dot(p, d) / size;
      return Math.abs(across(p, unit(d))) <= 0.01 && t > 0 && t < size ? [unit(d)] : [];
    });
  const written = (plan.walls ?? []).flatMap((wall) => through(wall.points, wall.closed === true));
  if (written.length > 0) {
    return written.every((d) => Math.hypot(...sub(d, written[0]!)) < 1e-9) ? written[0]! : null;
  }
  const rooms = (plan.rooms ?? []).flatMap((room) => {
    const ring = room.floor_polygon ?? [];
    const twice = ring.reduce((sum, a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      return sum + a.x * b.y - b.x * a.y;
    }, 0);
    // With y down, a positive sum is clockwise on the page.
    return through(twice > 0 ? ring : [...ring].reverse(), true);
  });
  if (rooms.length === 1) return rooms[0]!;
  const [d] = rooms;
  if (!d) return null;
  return d[1] > 1e-9 || (Math.abs(d[1]) <= 1e-9 && d[0] > 0) ? d : [0 - d[0], 0 - d[1]];
}

export interface Stated {
  level: number | null;
  openings: OpeningFact[];
  dxf: string;
}

/** Compile a source and state, per storey, where its openings are. Throws on what this example does not read. */
export function stated(text: string): Stated[] {
  const result = compile(text);
  const json = planToJson(text);
  const scenes = result.pages ?? (result.scene ? [{ level: null, scene: result.scene }] : []);
  const plans = json.pages?.map((page) => page.json) ?? (json.json ? [json.json] : []);
  if (scenes.length === 0 || plans.length !== scenes.length) {
    throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("; ") || "no drawing");
  }
  return scenes.map((page, i) => ({
    level: page.level,
    dxf: toDxf(page.scene, { roomAreas: true }),
    openings: (plans[i]!.openings ?? []).flatMap((o): OpeningFact[] => {
      if (o.kind !== "door" && o.kind !== "window") return [];
      const name = `${o.kind} ${o.id ?? "(no id)"}`;
      if (o.id === undefined) throw new Error(`${name}: an opening is followed by its id`);
      if (o.kind === "door" && (o.door_kind ?? "hinged") !== "hinged") {
        throw new Error(`${name}: only hinged doors are read here`);
      }
      const d = wallDirection(plans[i]!, { x: o.x!, y: o.y! });
      if (!d) throw new Error(`${name}: no single straight wall runs through it`);
      return [
        {
          id: o.id,
          kind: o.kind,
          at: [o.x!, 0 - o.y!],
          width: o.width,
          along: [d[0], 0 - d[1]],
          ...(o.kind === "door"
            ? { hinge: o.hinge === "right" ? "right" : "left", swing: o.swing === "out" ? "out" : "in" }
            : {}),
        },
      ];
    }),
  }));
}

/** Where a door's parts belong. The leaf opens to the right of the wall's direction for `in`, to the left for `out`. */
export function partsOf(fact: OpeningFact) {
  const half = fact.width / 2;
  const start = add(fact.at, fact.along, -half);
  const end = add(fact.at, fact.along, half);
  const [hinge, shut] = fact.hinge === "right" ? [end, start] : [start, end];
  const left: Point = [0 - fact.along[1], fact.along[0]];
  const tip = add(hinge, left, (fact.swing === "out" ? 1 : -1) * fact.width);
  return { start, end, hinge, shut, tip };
}

/** The openings that did not change as ordered, or changed without an order. */
export function changeAsOrdered(order: unknown, before: readonly Stated[], after: readonly Stated[]): string[] {
  const o = order as Partial<Order> | null | undefined;
  const numbers = Array.isArray(o?.by) && o.by.length === 2 && o.by.every((n) => Number.isFinite(n));
  if (!o || !numbers || !Array.isArray(o.doors) || o.doors.length === 0 || o.level === undefined) {
    return ["the record states no order of the form { level, doors, by: [x, y] }"];
  }
  const out: string[] = [];
  const by: Point = [o.by![0], 0 - o.by![1]];
  const wanted = new Set<string>(o.doors);
  if (
    !isDeepStrictEqual(
      before.map((s) => s.level),
      after.map((s) => s.level),
    )
  )
    out.push("the storeys differ");
  for (const sheet of before) {
    const next = after.find((s) => s.level === sheet.level)?.openings ?? [];
    for (const extra of next.filter((n) => !sheet.openings.some((f) => f.id === n.id))) {
      out.push(`${extra.kind} ${extra.id} is new, and the order does not say so`);
    }
    for (const fact of sheet.openings) {
      const now = next.find((n) => n.id === fact.id);
      const target = sheet.level === o.level && fact.kind === "door" && wanted.has(fact.id);
      if (target) wanted.delete(fact.id);
      const at = target ? add(fact.at, by) : fact.at;
      if (!now) out.push(`${fact.kind} ${fact.id} is gone`);
      else if (
        !isDeepStrictEqual({ ...now, at: null }, { ...fact, at: null }) ||
        Math.hypot(...sub(now.at, at)) > 1e-6
      ) {
        out.push(`${fact.kind} ${fact.id} changed from ${said(fact)} to ${said(now)}, not as ordered`);
      }
    }
  }
  for (const id of wanted) out.push(`the source has no door ${id} on level ${o.level}`);
  return out;
}
const said = (f: OpeningFact) => `${f.at.join(",")} width ${f.width} ${f.hinge ?? ""} ${f.swing ?? ""}`.trim();

/* ---------- What a DXF draws ---------- */

/**
 * An entity of the file: its handle finds it again, `layers` are its own and those of the inserts above it.
 * What a block holds on layer `0` is drawn on the layer of the insert, so that is the layer it has here.
 */
export interface Where {
  type: string;
  handle: string;
  layers: string[];
  /** The blocks it was drawn through, outermost first. */
  blocks: string[];
}
export interface Stroke extends Where {
  ends: [Point, Point];
}
export interface Arc extends Where {
  centre: Point;
  radius: number;
  ends: [Point, Point];
  middle: Point;
}
/** What says that an entity was left out: its numbers hold no place. Exported for the tests. */
export const NOT_FINITE = "a coordinate is not a finite number";

/** The straight stretch of a polyline, on any layer: lines, or an arc some program cut into pieces. */
export interface Run extends Where {
  points: Point[];
}
/** Model space in the file's own numbers, before any unit or scale is applied. */
export interface Drawn {
  insunits: number | null;
  strokes: Stroke[];
  arcs: Arc[];
  runs: Run[];
  /** Each straight dimension: the figure it prints, and the distance it spans in the file's numbers. */
  dimensions: { handle: string; printed: string; span: number }[];
  problems: string[];
}

type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const apply = (m: Matrix, [x, y]: Point): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** `outer` after `inner`. */
const compose = (outer: Matrix, inner: Matrix): Matrix => {
  const o = apply(outer, [inner[4], inner[5]]);
  const x = sub(apply(outer, [inner[0], inner[1]]), [outer[4], outer[5]]);
  const y = sub(apply(outer, [inner[2], inner[3]]), [outer[4], outer[5]]);
  return [x[0], x[1], y[0], y[1], o[0], o[1]];
};
const RAD = Math.PI / 180;
/** Most entities one file may draw through its blocks: nested blocks can multiply without end. */
export const MAX_DRAWN = 100_000;
const MAX_DEPTH = 8;
const NOT_GEOMETRY = new Set(["HATCH", "TEXT", "MTEXT", "DIMENSION", "ATTDEF", "ATTRIB", "SEQEND", "POINT"]);
export type Family = "door" | "wall" | "window" | null;
/** What an entity belongs to, by its own layer, the layers of its inserts and the names of its blocks. */
export function familyOf(w: Pick<Where, "layers" | "blocks">): Family {
  const on = (stem: string) => w.layers.some((l) => l === stem || l.startsWith(`${stem}-`));
  if (on("A-DOOR") || w.blocks.some((b) => b.startsWith("DOOR-"))) return "door";
  if (on("A-GLAZ") || w.blocks.some((b) => b.startsWith("WINDOW-"))) return "window";
  return on("A-WALL") ? "wall" : null;
}

/**
 * Told of every record that is reached, also of those that leave no trace in {@link Drawn}. `blocks` of a record
 * is the very list that its insert was announced with as `inner`, so it tells two inserts of one block apart.
 */
export type Watch = (where: Where, record: DxfRecord, inner?: string[]) => void;

/** Take out the entities with a coordinate that is no finite number, and say so once for each. */
function onlyFinite<T extends Where>(entities: readonly T[], numbers: (e: T) => number[], said: Set<string>): T[] {
  return entities.filter((e) => {
    if (numbers(e).every(Number.isFinite)) return true;
    said.add(`${e.type} ${e.handle} on ${e.layers.at(-1)}: ${NOT_FINITE}`);
    return false;
  });
}
const strokeNumbers = (s: Stroke) => s.ends.flat();
const arcNumbers = (a: Arc) => [...a.centre, a.radius, ...a.ends.flat(), ...a.middle];

/** The first reader: ASCII group codes. `door_change.py --move` takes the same facts with ezdxf. */
export function draw(dxf: string, watch?: Watch): Drawn {
  const text = dxf.replaceAll("\r\n", "\n");
  const pairs = dxfPairs(text);
  const header = dxfSection(pairs, "HEADER");
  const declared = header[header.findIndex(([code, value]) => code === 9 && value === "$INSUNITS") + 1];
  const blocks = blocksOf(text);
  const out: Drawn = {
    insunits: declared?.[0] === 70 ? Number(declared[1]) : null,
    strokes: [],
    arcs: [],
    runs: [],
    dimensions: [],
    problems: [],
  };
  if (!text.trimEnd().endsWith("\nEOF")) out.problems.push("the file does not end with EOF: it is cut short");
  let drawn = 0;
  /** A polyline's curved edges as arcs, and each stretch of straight ones as a run. */
  const polyline = (r: DxfRecord, where: Where, m: Matrix, refuseCurve: (() => void) | null) => {
    const points: { at: Point; bulge: number }[] = [];
    for (const [code, value] of r.pairs) {
      if (code === 10) points.push({ at: [Number(value), 0], bulge: 0 });
      else if (code === 20 && points.length) points.at(-1)!.at[1] = Number(value);
      else if (code === 42 && points.length) points.at(-1)!.bulge = Number(value);
    }
    if (Number(groupOf(r, 70) ?? 0) & 1 && points.length > 1) points.push({ at: points[0]!.at, bulge: 0 });
    let run: Point[] = [];
    const flush = () => {
      if (run.length > 1) out.runs.push({ ...where, points: run });
      run = [];
    };
    for (const [i, { at: p, bulge: b }] of points.entries()) {
      run.push(apply(m, p));
      const q = points[i + 1]?.at;
      if (b === 0 || !q || (p[0] === q[0] && p[1] === q[1])) continue;
      flush();
      if (refuseCurve) {
        refuseCurve();
        return;
      }
      // The bulge is the tangent of a quarter of the angle, positive when the arc runs anticlockwise.
      const d = sub(q, p);
      const half: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const left: Point = [0 - d[1], d[0]];
      const centre = apply(m, add(half, left, (1 - b * b) / (4 * b)));
      const start = apply(m, p);
      const middle = apply(m, add(half, left, 0 - b / 2));
      out.arcs.push({
        ...where,
        centre,
        radius: Math.hypot(...sub(start, centre)),
        ends: [start, apply(m, q)],
        middle,
      });
    }
    flush();
  };
  const walk = (records: readonly DxfRecord[], m: Matrix, layers: string[], names: string[]) => {
    for (const r of records) {
      if (++drawn > MAX_DRAWN) return;
      const num = (code: number, missing = 0) => Number(groupOf(r, code) ?? missing);
      const point = (x: number): Point => [num(x), num(x + 10)];
      const own = (groupOf(r, 8) ?? "0").toUpperCase();
      const where: Where = {
        type: r.type,
        handle: groupOf(r, 5) ?? "",
        layers: [...layers, own === "0" ? (layers.at(-1) ?? own) : own],
        blocks: names,
      };
      // On any layer: an old arc can be parked anywhere, and what is not read cannot be ruled out.
      const unread = (why: string) => {
        out.problems.push(`${r.type} ${where.handle} on ${where.layers.at(-1)}: ${why}`);
      };
      const even = () => {
        const [x, y] = [Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3])];
        return Math.abs(x - y) <= 1e-9 * x && Math.abs(m[0] * m[2] + m[1] * m[3]) <= 1e-9 * x * y;
      };
      const stretched = "its block is stretched, so it is no longer an arc";
      if (r.type !== "INSERT") watch?.(where, r);
      if (r.type === "INSERT") {
        const name = (groupOf(r, 2) ?? "").toUpperCase();
        const inner: Where = { ...where, blocks: [...names, name] };
        watch?.(where, r, inner.blocks);
        const refuse = (why: string) => {
          out.problems.push(`INSERT ${where.handle} of ${name}: ${why}`);
        };
        const block = blocks.get(groupOf(r, 2) ?? "");
        if (!block) refuse("its block is not in the file");
        else if (num(230, 1) < 0) refuse("it is drawn from behind");
        else if (num(70, 1) > 1 || num(71, 1) > 1) refuse("it is an array");
        else if (names.length >= MAX_DEPTH) refuse("its blocks are nested too deep");
        else {
          const [cos, sin] = [Math.cos(num(50) * RAD), Math.sin(num(50) * RAD)];
          const [sx, sy] = [num(41, 1), num(42, 1)];
          const turn: Matrix = [cos * sx, sin * sx, 0 - sin * sy, cos * sy, ...point(10)];
          const [bx, by] = [Number(groupOf(block[0]!, 10) ?? 0), Number(groupOf(block[0]!, 20) ?? 0)];
          walk(block.slice(1), compose(m, compose(turn, [1, 0, 0, 1, 0 - bx, 0 - by])), inner.layers, inner.blocks);
        }
      } else if (r.type === "LINE") out.strokes.push({ ...where, ends: [apply(m, point(10)), apply(m, point(11))] });
      else if (r.type === "ARC") {
        if (num(230, 1) < 0) unread("it is drawn from behind");
        else if (!even()) unread(stretched);
        else {
          const [centre, radius, from] = [point(10), num(40), num(50)];
          const sweep = (((num(51) - from) % 360) + 360) % 360 || 360;
          const on = (deg: number) =>
            apply(m, add(centre, [Math.cos(deg * RAD) * radius, Math.sin(deg * RAD) * radius]));
          const ends: [Point, Point] = [on(from), on(from + sweep)];
          out.arcs.push({
            ...where,
            centre: apply(m, centre),
            radius: radius * Math.hypot(m[0], m[1]),
            ends,
            middle: on(from + sweep / 2),
          });
        }
      } else if (r.type === "LWPOLYLINE") {
        if (num(230, 1) < 0) unread("it is drawn from behind");
        else polyline(r, where, m, even() ? null : () => unread(stretched));
      } else if (r.type === "DIMENSION") {
        if (names.length > 0 || (num(70) & 7) > 1) continue;
        const written = groupOf(r, 1) ?? "";
        const shown = blocks.get(groupOf(r, 2) ?? "")?.find((e) => e.type === "TEXT");
        const printed = written && written !== "<>" ? written : shown && groupOf(shown, 1);
        const d = sub(point(14), point(13));
        const span =
          num(70) & 1 ? Math.hypot(...d) : Math.abs(dot(d, [Math.cos(num(50) * RAD), Math.sin(num(50) * RAD)]));
        if (printed) out.dimensions.push({ handle: where.handle, printed, span });
      } else if (r.type === "CIRCLE" ? familyOf(where) : !NOT_GEOMETRY.has(r.type)) {
        // A whole circle on a furniture layer is no part of a door; any other kind could be drawn as one.
        unread("this kind of entity is not read");
      }
    }
  };
  walk(
    dxfRecords(dxfSection(pairs, "ENTITIES")).filter((r) => Number(groupOf(r, 67) ?? 0) === 0),
    IDENTITY,
    [],
    [],
  );
  if (drawn > MAX_DRAWN) out.problems.push(`the file draws more than ${MAX_DRAWN} entities`);
  const said = new Set<string>();
  out.strokes = onlyFinite(out.strokes, strokeNumbers, said);
  out.arcs = onlyFinite(out.arcs, arcNumbers, said);
  out.runs = onlyFinite(out.runs, (r) => r.points.flat(), said);
  out.dimensions = out.dimensions.filter((d) => {
    if (Number.isFinite(d.span)) return true;
    said.add(`DIMENSION ${d.handle}: ${NOT_FINITE}`);
    return false;
  });
  out.problems.push(...said);
  return out;
}

/* ---------- Back to millimetres in the building ---------- */

/** Millimetres per `$INSUNITS` unit, for the units a plan is sent in. */
const UNIT_MM: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 };
/** Coordinates and angles are written to four decimals, so each may be off by half the last one. */
const HALF_DIGIT = 0.00005;
/** How far a point can be from where the file's author put it, when one unit of the file is `factor` mm. */
const pointTolerance = (factor: number) => 4 * HALF_DIGIT * Math.max(1, factor);
/** The circle of a cut arc is fitted to three rounded points, which a quarter turn magnifies about fivefold. */
const CUT = 5;
/** Past this, "in place" would say too little about a door, so the file is not measured. */
export const MAX_TOLERANCE_MM = 1;
const tooCoarse = (mm: number) => mm > MAX_TOLERANCE_MM + 1e-9;

/**
 * Model millimetres per unit of the file. `$INSUNITS` and the stated drawing scale give one answer and the
 * dimensions printed in the file another; they must agree. With no dimension there is one witness only.
 */
export function restore(drawn: Drawn, scale: unknown): { factor: number } | { reason: string } {
  const mm = UNIT_MM[drawn.insunits ?? -1];
  if (mm === undefined) return { reason: `$INSUNITS is ${drawn.insunits}: the file's unit is not known` };
  if (typeof scale !== "number" || !(scale > 0) || !Number.isFinite(scale)) {
    return { reason: "the record states no drawing scale" };
  }
  const factor = mm * scale;
  if (tooCoarse(pointTolerance(factor))) {
    return {
      reason: `one unit of the file is ${factor} mm, and coordinates are written to four decimals: positions are only known to ${round(pointTolerance(factor))} mm, and ${MAX_TOLERANCE_MM} mm is the most this check accepts`,
    };
  }
  let counted = 0;
  for (const { handle, printed, span } of drawn.dimensions) {
    const digits = /^\d{1,9}(?:\.(\d{1,6}))?$/.exec(printed);
    if (!digits || span < 100 * HALF_DIGIT) continue;
    const figure = Number(printed);
    const off = 10 ** -(digits[1]?.length ?? 0) / 2 + 4 * HALF_DIGIT * factor;
    if (Math.abs(span * factor - figure) > off) {
      return {
        reason: `DIMENSION ${handle} prints ${printed} over ${round(span)} units of the file, which at ${mm} mm a unit and a scale of 1:${scale} are ${round(span * factor)} mm`,
      };
    }
    counted++;
  }
  if (counted === 0) return { reason: "the file prints no dimension that confirms its unit and scale" };
  return { factor };
}
const round = (n: number) => Math.round(n * 10_000) / 10_000;
const at4 = (p: Point): Point => [round(p[0]), round(p[1])];

/** An arc of the file in millimetres, with how far what is drawn can be from the true arc. */
interface Swing extends Arc {
  /** 0 for a native arc. For a cut one, the straight pieces run inside the arc by at most this much. */
  error_mm: number;
  pieces: number;
}

/**
 * A run of straight pieces as the arc its vertices lie on, or null. The circle comes from the run's own first,
 * middle and last vertices, never from where the door should be. `tolerance` is how far a vertex may be off it.
 */
export function asArc(run: Run, tolerance: number): Swing | null {
  const p = run.points;
  if (p.length < 3 || Math.hypot(...sub(p[0]!, p.at(-1)!)) <= tolerance) return null;
  const [a, b, c] = [p[0]!, p[p.length >> 1]!, p.at(-1)!];
  const [u, v] = [sub(b, a), sub(c, a)];
  const twice = 2 * (u[0] * v[1] - u[1] * v[0]);
  // Three points nearly on one line give no circle worth the name.
  if (Math.abs(twice) < 0.1 * dot(v, v)) return null;
  const centre = add(a, [(v[1] * dot(u, u) - u[1] * dot(v, v)) / twice, (u[0] * dot(v, v) - v[0] * dot(u, u)) / twice]);
  const radius = Math.hypot(...sub(a, centre));
  const way = Math.sign(twice);
  let sagitta = 0;
  let sweep = 0;
  for (const [i, q] of p.entries()) {
    if (Math.abs(Math.hypot(...sub(q, centre)) - radius) > tolerance) return null;
    const next = p[i + 1];
    if (!next) continue;
    const [s, e] = [sub(q, centre), sub(next, centre)];
    const step = Math.atan2(way * (s[0] * e[1] - s[1] * e[0]), dot(s, e));
    if (step <= 0) return null;
    sweep += step;
    sagitta = Math.max(sagitta, radius * (1 - Math.cos(step / 2)));
  }
  if (sweep >= 2 * Math.PI) return null;
  const s = sub(a, centre);
  const [cos, sin] = [Math.cos((way * sweep) / 2), Math.sin((way * sweep) / 2)];
  const middle = add(centre, [s[0] * cos - s[1] * sin, s[0] * sin + s[1] * cos]);
  return { ...run, centre, radius, ends: [a, c], middle, error_mm: sagitta + tolerance, pieces: p.length - 1 };
}

interface Model {
  tolerance: (reach: number) => number;
  strokes: Stroke[];
  arcs: Swing[];
  problems: string[];
}
function toModel(drawn: Drawn, factor: number): Model {
  const mm = (p: Point): Point => [p[0] * factor, p[1] * factor];
  // An insertion point, a point in the block and, for what is turned, two angles over the part's own length.
  const tolerance = (reach: number) => pointTolerance(factor) + 2 * reach * HALF_DIGIT * RAD;
  const problems = [...drawn.problems];
  const arcs = drawn.arcs.map(
    (arc): Swing => ({
      ...arc,
      centre: mm(arc.centre),
      radius: arc.radius * factor,
      ends: [mm(arc.ends[0]), mm(arc.ends[1])],
      middle: mm(arc.middle),
      error_mm: 0,
      pieces: 1,
    }),
  );
  const strokes = drawn.strokes.map((s): Stroke => ({ ...s, ends: [mm(s.ends[0]), mm(s.ends[1])] }));
  for (const run of drawn.runs) {
    const points = run.points.map(mm);
    const arc = asArc({ ...run, points }, CUT * tolerance(0));
    const door = familyOf(run) === "door";
    if (arc && door && tooCoarse(CUT * tolerance(0))) {
      problems.push(
        `LWPOLYLINE ${run.handle} on ${run.layers.at(-1)}: at this scale its arc is known only to ${round(CUT * tolerance(0))} mm`,
      );
      continue;
    }
    if (arc) arcs.push(arc);
    // Three corners always lie on some circle, so off the door layers the pieces are kept as lines as well.
    if (arc && door) continue;
    const { points: _points, ...where } = run;
    for (let i = 0; i + 1 < points.length; i++) strokes.push({ ...where, ends: [points[i]!, points[i + 1]!] });
  }
  // A number the file can write may still be too large once it is in millimetres.
  const said = new Set<string>();
  const finite = {
    strokes: onlyFinite(strokes, strokeNumbers, said),
    arcs: onlyFinite(arcs, arcNumbers, said),
  };
  return { tolerance, ...finite, problems: [...problems, ...said] };
}

/* ---------- The check ---------- */

export type Verdict = "moved together" | "failed" | "undetermined";
export interface Finding {
  /** `open`: the file does not settle it. `fail`: the file shows it is wrong. */
  severity: "open" | "fail";
  what:
    | "cannot read"
    | "unit or scale"
    | "record"
    | "file missing"
    | "not as ordered"
    | "readers disagree"
    | "opening edge"
    | "opening closed"
    | "wall not at opening"
    | "leaf"
    | "leaf outline"
    | "arc"
    | "more than one"
    | "another layer"
    | "left behind"
    | "window"
    | "moved otherwise";
  file: string;
  subject: string;
  detail: string;
  entity?: string;
  expected?: Point[];
  measured?: Point[];
  /** Measured less expected, in DXF axes. */
  off_mm?: Point;
}
const named = (w: Where) =>
  `${w.type} ${w.handle} on ${w.layers.join(" > ")}${w.blocks.length ? ` in ${w.blocks.join(" > ")}` : ""}`;

type Parts = Partial<
  Record<"edgeStart" | "edgeEnd" | "leafHinge" | "leafTip" | "arcCentre" | "arcOpen" | "arcShut", Point>
>;
interface Measured {
  id: string;
  kind: OpeningFact["kind"];
  parts: Parts;
  arc: { form: "arc" | "straight pieces"; pieces: number; error_mm: number } | null;
}
interface Sheet {
  model: Model;
  measured: Map<string, Measured>;
  /** The wall lines that meet the opening's two edges, and the edges: what must not stay behind. */
  hosts: Map<string, { edges: Stroke[]; faces: Stroke[] }>;
  /** Entities accounted for by openings in this file, including shared wall faces. */
  claimed: Set<Where>;
}

/** Whether a line runs for more than a point inside the box `t0..t1` by `s0..s1` of an opening's own axes. */
function enters(line: readonly Point[], t: [number, number], s: [number, number], least: number): boolean {
  const [a, b] = [line[0]!, line[1]!];
  const d = sub(b, a);
  let [from, to] = [0, 1];
  for (const [k, lo, hi] of [
    [0, ...t],
    [1, ...s],
  ] as const) {
    if (d[k] === 0) {
      if (a[k] < lo || a[k] > hi) return false;
      continue;
    }
    const [u, v] = [(lo - a[k]) / d[k], (hi - a[k]) / d[k]];
    from = Math.max(from, Math.min(u, v));
    to = Math.min(to, Math.max(u, v));
  }
  return (to - from) * Math.hypot(...d) > least;
}

/** Split the actual sweep at the sides of the opening. Between crossings one point settles the interval. */
function arcEnters(arc: Arc, local: (p: Point) => Point, t: Point, s: Point, least: number): boolean {
  const c = local(arc.centre);
  const start = sub(local(arc.ends[0]), c);
  const mid = sub(local(arc.middle), c);
  const from = Math.atan2(start[1], start[0]);
  const sweep = 2 * Math.atan2(across(mid, start), dot(mid, start));
  const r = arc.radius;
  if (!(r > 0) || Math.abs(sweep) * r <= least) return false;
  const span = Math.abs(sweep);
  const cuts = [0, span];
  const cut = (angle: number) => {
    const u = (angle - from) * Math.sign(sweep);
    const a = u < 0 ? u + 2 * Math.PI : u;
    if (a > 0 && a < span) cuts.push(a);
  };
  for (const x of t) {
    const a = Math.acos((x - c[0]) / r);
    cut(a);
    cut(-a);
  }
  for (const y of s) {
    const a = Math.asin((y - c[1]) / r);
    cut(a);
    cut(a < 0 ? -Math.PI - a : Math.PI - a);
  }
  cuts.sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const lo = cuts[i - 1]!;
    const hi = cuts[i]!;
    if ((hi - lo) * r <= least) continue;
    const a = from + (Math.sign(sweep) * (lo + hi)) / 2;
    const x = c[0] + r * Math.cos(a);
    const y = c[1] + r * Math.sin(a);
    if (x >= t[0] && x <= t[1] && y >= s[0] && y <= s[1]) return true;
  }
  return false;
}

/** The openings of a fact's width in walls of its direction, each found by its own two wall ends. */
function gapsOf(walls: readonly Stroke[], fact: OpeningFact, t: number) {
  const ends = walls.flatMap((s) => {
    const [a, b] = s.ends.map(
      (p): Point => [dot(sub(p, fact.at), fact.along), across(sub(p, fact.at), fact.along)],
    ) as [Point, Point];
    if (Math.abs(a[0] - b[0]) > t || Math.abs(a[1] - b[1]) <= t) return [];
    return [{ s, t: a[0], lo: Math.min(a[1], b[1]), hi: Math.max(a[1], b[1]) }];
  });
  const faced = (e: (typeof ends)[number], sign: number) =>
    [e.lo, e.hi].every((v) =>
      walls.some((w) => {
        const own = w.ends.map((p): Point => [dot(sub(p, fact.at), fact.along), across(sub(p, fact.at), fact.along)]);
        return [own, [...own].reverse()].some(
          ([p, q]) => Math.hypot(p![0] - e.t, p![1] - v) <= t && Math.abs(q![1] - v) <= t && sign * (q![0] - e.t) > t,
        );
      }),
    );
  return ends
    .filter((e) => faced(e, -1))
    .flatMap((e) =>
      ends
        .filter(
          (f) => Math.abs(f.t - e.t - fact.width) <= 2 * t && Math.abs(f.lo - e.lo) <= t && Math.abs(f.hi - e.hi) <= t,
        )
        .filter((f) => faced(f, 1))
        .map((f) => {
          // The same point of the wall's thickness as the stated position has: its middle.
          const mid = (e.lo + e.hi) / 2;
          const left: Point = [0 - fact.along[1], fact.along[0]];
          const at = (k: number) => add(add(fact.at, fact.along, k), left, mid);
          return { edges: [e.s, f.s] as [Stroke, Stroke], at: [at(e.t), at(f.t)] as [Point, Point] };
        }),
    );
}

/**
 * The quarter circle from the far edge to the open leaf, drawn as loose lines end to end; empty unless the
 * lines go all the way. Each step must go on round the hinge, so the leaf's own end line is not taken for one.
 */
function looseArc(strokes: readonly Stroke[], want: ReturnType<typeof partsOf>, w: number, t: number): Stroke[] {
  const from = sub(want.shut, want.hinge);
  const way = Math.sign(across(sub(want.tip, want.hinge), unit(from)));
  const turn = (p: Point) => {
    const d = sub(p, want.hinge);
    return Math.atan2(way * across(d, unit(from)), dot(d, unit(from)));
  };
  const round = strokes.filter((s) => s.ends.every((p) => Math.abs(Math.hypot(...sub(p, want.hinge)) - w) <= t));
  const out: Stroke[] = [];
  let at = want.shut;
  while (Math.hypot(...sub(at, want.tip)) > t) {
    const next = round.flatMap((s) =>
      ([s.ends, [s.ends[1], s.ends[0]]] as const)
        .filter(([a, b]) => Math.hypot(...sub(a, at)) <= t && turn(b) > turn(at) + t / w)
        .map(([, b]) => ({ s, b })),
    );
    if (next.length === 0) return [];
    out.push(...next.map((n) => n.s));
    at = next[0]!.b;
  }
  // One straight line from edge to leaf is no arc.
  return out.length > 1 ? out : [];
}

/** Index outline joins in model space. Neighbouring cells can share a join, and even points
 * in the same cell must pass the file's distance test. Only actual joins seed the index. */
function outlineLocations(precision: number) {
  // Allow the same unit-conversion roundoff as tooCoarse, including at cell boundaries.
  const t = precision + 1e-9;
  const cells = new Map<string, Point[]>();
  return (p: Point, register = false) => {
    const x = Math.floor(p[0] / t);
    const y = Math.floor(p[1] / t);
    for (const i of [x, x - 1, x + 1]) {
      for (const j of [y, y - 1, y + 1]) {
        const hit = cells.get(`${i},${j}`)?.find((q) => Math.hypot(...sub(p, q)) <= t);
        if (hit) return hit;
      }
    }
    if (register) {
      const cell = `${x},${y}`;
      const bucket = cells.get(cell);
      if (bucket) bucket.push(p);
      else cells.set(cell, [p]);
    }
    return p;
  };
}

/** Follow all displaced or indistinguishable leaves together. Only a closed return to the other
 * end of the same leaf accounts for its three outline lines. A neighbour may touch either end. */
function accountForOutlines(strokes: Stroke[], candidates: Set<Where>, claimed: Set<Where>, tolerance: number) {
  const endAt = outlineLocations(tolerance);
  const cornerAt = outlineLocations(tolerance);
  const pairs = new Map<Point, Set<Point>>();
  for (const s of strokes) {
    if (!candidates.has(s) || familyOf(s) !== "door") continue;
    const a = endAt(s.ends[0], true);
    const b = endAt(s.ends[1], true);
    for (const [p, q] of [
      [a, b],
      [b, a],
    ] as const) {
      const others = pairs.get(p);
      if (others) others.add(q);
      else pairs.set(p, new Set([q]));
    }
  }
  if (!pairs.size) return;
  const corners = new Map<Point, { end: Point; lines: Stroke[] } | null>();
  for (const s of strokes) {
    if (claimed.has(s) || familyOf(s) !== "door") continue;
    for (const [p, q] of [s.ends, [s.ends[1], s.ends[0]]] as const) {
      const end = endAt(p);
      if (!pairs.has(end)) continue;
      const at = cornerAt(q, true);
      const corner = corners.get(at);
      if (corner === undefined) corners.set(at, { end, lines: [s] });
      else if (corner?.end === end) corner.lines.push(s);
      else corners.set(at, null);
    }
  }
  for (const s of strokes) {
    if (claimed.has(s) || familyOf(s) !== "door") continue;
    const a = corners.get(cornerAt(s.ends[0]));
    const b = corners.get(cornerAt(s.ends[1]));
    if (!a || !b || !pairs.get(a.end)?.has(b.end)) continue;
    claimed.add(s);
    for (const side of [a, b]) {
      for (const line of side.lines) claimed.add(line);
      side.lines.length = 0;
    }
  }
}

/** Measure one storey's file against what its source states. Every position comes from an entity of the file. */
function measure(file: string, facts: readonly OpeningFact[], model: Model, findings: Finding[]): Sheet {
  const { tolerance } = model;
  const same = (a: Point, b: Point, reach = 0) => Math.hypot(...sub(a, b)) <= tolerance(reach);
  const pair = (ends: readonly Point[], a: Point, b: Point, reach: number) =>
    (same(ends[0]!, a, reach) && same(ends[1]!, b, reach)) || (same(ends[0]!, b, reach) && same(ends[1]!, a, reach));
  const say = (f: Omit<Finding, "file">) => findings.push({ file, ...f });
  const walls = model.strokes.filter((s) => familyOf(s) === "wall");
  const glass = model.strokes.filter((s) => familyOf(s) === "window");
  const claimed = new Set<Where>();
  const sheet: Sheet = { model, measured: new Map(), hosts: new Map(), claimed };
  // Missing at the required position is conclusive unless something went unread.
  // Competing candidates elsewhere affect only the measurement of the displacement.
  const lost = model.problems.length > 0 ? "open" : "fail";
  // First reserve everything at its stated position. For each remaining part count candidates in both
  // directions before assigning one. A lone stray that could belong to two doors is still ambiguous.
  type Search = () => () => void;
  const missing: [Search[], Search[], Search[]] = [[], [], []];
  const checkOutlines: (() => void)[] = [];
  const inPlace = new Map<Where, (() => void) | null>();
  const contested = new Set<Where>();
  const possible = new Set<Where>();
  function unique<T>(choices: T[], entities: (choice: T) => Where[]) {
    for (const choice of choices) {
      for (const entity of entities(choice)) {
        if (possible.has(entity)) contested.add(entity);
        possible.add(entity);
      }
    }
    const candidate = choices.length === 1 ? choices[0] : undefined;
    return () => (candidate && !entities(candidate).some((e) => contested.has(e)) ? candidate : undefined);
  }

  for (const fact of facts) {
    const subject = `${fact.kind}:${fact.id}`;
    const want = partsOf(fact);
    const half = fact.width / 2;
    const parts: Parts = {};
    const row: Measured = { id: fact.id, kind: fact.kind, parts, arc: null };
    sheet.measured.set(fact.id, row);

    // The opening: the nearest wall line across the wall's axis on either side.
    const along = (p: Point) => dot(sub(p, fact.at), fact.along);
    const side = (p: Point) => across(sub(p, fact.at), fact.along);
    const crossing = walls.filter(
      ({ ends: [a, b] }) =>
        Math.abs(along(a) - along(b)) <= tolerance(0) &&
        Math.min(side(a), side(b)) < 0 - tolerance(0) &&
        Math.max(side(a), side(b)) > tolerance(0),
    );
    const host = { edges: [] as Stroke[], faces: [] as Stroke[] };
    sheet.hosts.set(fact.id, host);
    const astray: Omit<Finding, "file">[] = [];
    let shared = false;
    for (const [name, sign] of [
      ["edgeStart", -1],
      ["edgeEnd", 1],
    ] as const) {
      const reach = (s: Stroke) => sign * along(s.ends[0]);
      const ahead = crossing.filter((s) => reach(s) > 0);
      const near = Math.min(...ahead.map(reach));
      const here = ahead.filter((s) => reach(s) - near <= tolerance(0));
      const expected = add(fact.at, fact.along, sign * half);
      if (
        near > half + tolerance(0) &&
        facts.some(
          (other) =>
            other !== fact &&
            Math.abs(across(other.along, fact.along)) < 1e-9 &&
            same(add(other.at, fact.along, (-sign * other.width) / 2), expected),
        )
      ) {
        shared = true;
        say({
          severity: "open",
          what: "opening edge",
          subject,
          detail: "the adjoining openings have no separate wall end here",
          expected: [at4(expected)],
        });
        continue;
      }
      if (here.length === 0) {
        astray.push({
          severity: lost,
          what: "opening edge",
          subject,
          detail: `no wall end on this side of ${at4(fact.at)}`,
          expected: [at4(expected)],
        });
        continue;
      }
      const at = add(fact.at, fact.along, sign * near);
      if (Math.abs(near - half) > tolerance(0)) {
        astray.push({
          severity: "fail",
          what: "opening edge",
          subject,
          entity: named(here[0]!),
          detail: `the nearest wall end is ${round(near)} mm from the ${fact.kind}'s centre, half its width is ${half}`,
          expected: [at4(expected)],
          measured: [at4(at)],
          off_mm: at4(sub(at, expected)),
        });
        continue;
      }
      if (here.length > 1) {
        say({
          severity: "open",
          what: "more than one",
          subject,
          entity: here.slice(0, 4).map(named).join("; "),
          detail: `${here.length} wall ends stand at the same opening edge`,
        });
        continue;
      }
      parts[name] = at;
      host.edges.push(here[0]!);
      for (const corner of here[0]!.ends) {
        const face = walls.find(
          (s) =>
            s !== here[0] &&
            [s.ends, [s.ends[1], s.ends[0]] as const].some(
              ([a, b]) =>
                same(a, corner) &&
                Math.abs(side(b) - side(corner)) <= tolerance(0) &&
                sign * along(b) > near + tolerance(0),
            ),
        );
        if (face) host.faces.push(face);
        else
          say({
            severity: lost,
            what: "wall not at opening",
            subject,
            entity: named(here[0]!),
            detail: `no wall face runs on from ${at4(corner)}`,
          });
      }
    }

    if (astray.length === 2) {
      // Neither edge is here. Another opening of this width, in a wall of this direction, is where it stayed.
      missing[0].push(() => {
        const taken = new Set([...sheet.hosts.values()].flatMap((h) => h.edges));
        const gaps = gapsOf(walls, fact, tolerance(0)).filter((g) => !g.edges.some((e) => taken.has(e)));
        const pick = unique(gaps, (g) => g.edges);
        const count = gaps.length;
        return () => {
          const gap = pick();
          if (!gap) {
            if (count === 0) for (const f of astray) say(f);
            else
              say({
                severity: lost,
                what: "opening edge",
                subject,
                detail: "no opening here, and the other openings cannot be assigned uniquely",
                expected: [at4(want.start), at4(want.end)],
              });
            return;
          }
          for (const [k, name] of (["edgeStart", "edgeEnd"] as const).entries()) {
            const expected = [want.start, want.end][k]!;
            const at = gap.at[k]!;
            parts[name] = at;
            say({
              severity: "fail",
              what: "opening edge",
              subject,
              entity: named(gap.edges[k]!),
              detail: `the wall's opening is not at this ${fact.kind}`,
              expected: [at4(expected)],
              measured: [at4(at)],
              off_mm: at4(sub(at, expected)),
            });
          }
        };
      });
    } else for (const f of astray) say(f);

    if (host.edges.length === 2 || (shared && host.edges.length === 1)) {
      // Between the edges the wall is open from face to face, both faces included.
      const sides = host.edges.flatMap((s) => s.ends.map(side));
      const t = tolerance(0);
      const local = (p: Point): Point => [along(p), side(p)];
      const span: Point = [2 * t - half, half - 2 * t];
      const depth: Point = [Math.min(...sides) - t, Math.max(...sides) + t];
      const shut = (s: Stroke | Arc) =>
        say({
          severity: "fail",
          what: "opening closed",
          subject,
          entity: named(s),
          detail: "a wall line runs through the opening",
          measured: s.ends.map(at4),
        });
      for (const s of walls) {
        if (!host.edges.includes(s) && enters(s.ends.map(local), span, depth, t)) shut(s);
      }
      for (const a of model.arcs) {
        if (familyOf(a) === "wall" && a.pieces === 1 && arcEnters(a, local, span, depth, t)) shut(a);
      }
    }

    if (fact.kind === "window") {
      const panes = glass.filter(
        (s) =>
          s.ends.every((p) => Math.abs(Math.abs(along(p)) - half) <= tolerance(half)) &&
          Math.abs(along(s.ends[0]) - along(s.ends[1])) > half,
      );
      // Its lines cover the opening: some lie either side of the wall's axis or on it.
      const offs = panes.map((s) => side(s.ends[0]));
      if (panes.length === 0 || Math.min(...offs) > tolerance(0) || Math.max(...offs) < 0 - tolerance(0)) {
        say({
          severity: lost,
          what: "window",
          subject,
          detail: "no glazing line spans its opening",
          expected: [at4(want.start), at4(want.end)],
        });
      }
      continue;
    }

    const w = fact.width;
    const report = (what: "leaf" | "arc", hits: Where[]) => {
      if (hits.length > 1) {
        say({
          severity: "open",
          what: "more than one",
          subject,
          entity: hits.slice(0, 4).map(named).join("; "),
          detail: `${hits.length} entities draw this door's ${what}: the file does not say which is meant`,
        });
      }
      const wrong = hits[0]!.layers.filter((l) => l !== "A-DOOR");
      if (hits.length === 1 && wrong.length > 0) {
        say({
          severity: "fail",
          what: "another layer",
          subject,
          entity: named(hits[0]!),
          detail: `its ${what} is on ${wrong.join(" and ")}, doors are on A-DOOR`,
        });
      }
    };

    const reserve = (what: "leaf" | "arc", hits: Where[], measure: () => void) => {
      report(what, hits);
      for (const hit of hits) {
        claimed.add(hit);
        if (inPlace.has(hit) && hits.length === 1) {
          say({
            severity: "open",
            what: "more than one",
            subject,
            entity: named(hit),
            detail: `one ${what} fits more than one door`,
          });
        }
        inPlace.set(hit, hits.length === 1 && !inPlace.has(hit) ? measure : null);
      }
    };

    // The swing: a quarter circle about the hinge from the open leaf to the far edge.
    const bow = unit(add(sub(want.tip, want.hinge), sub(want.shut, want.hinge)));
    const fits = (arc: Swing, by: Point) => {
      const slack = arc.pieces > 1 ? CUT : 1;
      const on = (p: Point, q: Point) => Math.hypot(...sub(p, add(q, by))) <= slack * tolerance(w);
      return (
        on(arc.centre, want.hinge) &&
        ((on(arc.ends[0], want.tip) && on(arc.ends[1], want.shut)) ||
          (on(arc.ends[1], want.tip) && on(arc.ends[0], want.shut))) &&
        on(arc.middle, add(want.hinge, bow, w))
      );
    };
    const take = (arc: Swing) => {
      const from = sub(want.tip, want.hinge);
      const tipFirst = dot(sub(arc.ends[0], arc.centre), from) > dot(sub(arc.ends[1], arc.centre), from);
      parts.arcCentre = arc.centre;
      parts.arcOpen = arc.ends[tipFirst ? 0 : 1];
      parts.arcShut = arc.ends[tipFirst ? 1 : 0];
      row.arc = {
        form: arc.pieces > 1 ? "straight pieces" : "arc",
        pieces: arc.pieces,
        error_mm: Math.ceil(arc.error_mm * 1e4) / 1e4,
      };
    };
    const arcs = model.arcs.filter((a) => fits(a, [0, 0]));
    // Before the leaf: these lines meet it at its tip, and are not part of its outline.
    const pieces = arcs.length > 0 ? [] : looseArc(model.strokes, want, w, tolerance(w));
    for (const s of pieces) claimed.add(s);
    if (arcs.length > 0) {
      reserve("arc", arcs, () => take(arcs[0]!));
    } else if (pieces.length > 0) {
      say({
        severity: "open",
        what: "arc",
        subject,
        entity: pieces.slice(0, 4).map(named).join("; "),
        detail: `${pieces.length} loose lines stand where the swing arc belongs: the file does not say they are one`,
        expected: [at4(want.hinge), at4(want.tip), at4(want.shut)],
      });
    } else {
      missing[2].push(() => {
        const loose = model.arcs.filter(
          (a) => !claimed.has(a) && familyOf(a) === "door" && fits(a, sub(a.centre, want.hinge)),
        );
        const pick = unique(loose, (a) => [a]);
        const count = loose.length;
        return () => {
          const one = pick();
          if (one) take(one);
          say({
            severity: one ? "fail" : lost,
            what: "arc",
            subject,
            detail: one
              ? "the swing arc is not at this door"
              : count
                ? "no swing arc at this door, and the other swings cannot be assigned uniquely"
                : "no swing arc at this door",
            expected: [at4(want.hinge), at4(want.tip), at4(want.shut)],
            ...(one
              ? {
                  entity: named(one),
                  measured: [at4(one.centre), at4(parts.arcOpen!), at4(parts.arcShut!)],
                  off_mm: at4(sub(one.centre, want.hinge)),
                }
              : {}),
          });
        };
      });
    }

    // The leaf: the line from the hinge to where the leaf stands open, then the rest of its outline.
    const leaves = model.strokes.filter((s) => pair(s.ends, want.hinge, want.tip, w));
    if (leaves.length > 0) {
      const [leaf] = leaves;
      const flip = same(leaf!.ends[0], want.hinge, w) ? 0 : 1;
      reserve("leaf", leaves, () => {
        parts.leafHinge = leaf!.ends[flip];
        parts.leafTip = leaf!.ends[1 - flip];
      });
      if (leaves.length > 1) {
        for (const l of leaves) possible.add(l);
        continue;
      }
      const outline: Stroke[] = [leaf!];
      let open = leaf!.ends[1 - flip]!;
      while (outline.length < 4) {
        const next = model.strokes.filter(
          (s) => !claimed.has(s) && familyOf(s) === "door" && s.ends.some((p) => same(p, open, w)),
        );
        const [first, ...rest] = next;
        if (!first || !rest.every((s) => pair(s.ends, first.ends[0], first.ends[1], w))) break;
        if (rest.length > 0) report("leaf", next);
        outline.push(first);
        for (const s of next) claimed.add(s);
        open = next[0]!.ends[same(next[0]!.ends[0], open, w) ? 1 : 0];
      }
      // A single line is a leaf too. An outline that was begun has to come back to the hinge.
      // The next door can have the same hinge. Let it claim its own lines first.
      checkOutlines.push(() => {
        const around = model.strokes.some(
          (s) => !claimed.has(s) && familyOf(s) === "door" && s.ends.some((p) => same(p, leaf!.ends[flip], w)),
        );
        if ((outline.length > 1 && !same(open, leaf!.ends[flip], w)) || around) {
          say({
            severity: "fail",
            what: "leaf outline",
            subject,
            entity: named(leaf!),
            detail: "the lines round the leaf do not close at its hinge",
          });
        }
      });
    } else {
      missing[1].push(() => {
        const loose = model.strokes.filter((s) => {
          if (claimed.has(s) || familyOf(s) !== "door") return false;
          const d = sub(s.ends[1], s.ends[0]);
          const run = sub(want.tip, want.hinge);
          return Math.abs(Math.hypot(...d) - w) <= tolerance(w) && Math.abs(across(d, unit(run))) <= tolerance(w);
        });
        const pick = unique(loose, (l) => [l]);
        const count = loose.length;
        return () => {
          const one = pick();
          const turn = one && dot(sub(one.ends[1], one.ends[0]), sub(want.tip, want.hinge)) < 0 ? 1 : 0;
          if (one) {
            parts.leafHinge = one.ends[turn];
            parts.leafTip = one.ends[1 - turn];
          }
          say({
            severity: one ? "fail" : lost,
            what: "leaf",
            subject,
            detail: one
              ? "the leaf is not at this door"
              : count
                ? "no leaf at this door, and the other leaves cannot be assigned uniquely"
                : "no leaf at this door",
            expected: [at4(want.hinge), at4(want.tip)],
            ...(one
              ? {
                  entity: named(one),
                  measured: [at4(one.ends[turn]), at4(one.ends[1 - turn]!)],
                  off_mm: at4(sub(one.ends[turn], want.hinge)),
                }
              : {}),
          });
        };
      });
    }
  }
  for (const assign of inPlace.values()) assign?.();
  for (const group of missing) {
    for (const decide of group.map((look) => look())) decide();
  }
  for (const candidate of possible) claimed.add(candidate);
  if (possible.size) accountForOutlines(model.strokes, possible, claimed, tolerance(0));
  for (const check of checkOutlines) check();
  for (const host of sheet.hosts.values()) {
    // A shared cut still has a measured outer jamb and its two wall faces.
    for (const s of [...host.edges, ...host.faces]) claimed.add(s);
  }
  for (const s of [...model.arcs, ...model.strokes]) {
    if (familyOf(s) !== "door" || claimed.has(s)) continue;
    say({
      severity: "fail",
      what: "left behind",
      subject: "door layer",
      entity: named(s),
      detail: "it belongs to no door of the source",
      measured: s.ends.map(at4),
    });
  }
  return sheet;
}

/** What the later file must no longer hold: the moved door's old wall, and the old door on any layer. */
function leftBehind(file: string, was: Sheet, now: Sheet, fact: OpeningFact, findings: Finding[]) {
  const { strokes, arcs, tolerance } = now.model;
  const same = (a: Point, b: Point) => Math.hypot(...sub(a, b)) <= tolerance(fact.width);
  const subject = `door:${fact.id}`;
  const say = (s: Where & { ends: [Point, Point] }, detail: string) =>
    findings.push({
      severity: "fail",
      what: "left behind",
      file,
      subject,
      entity: named(s),
      detail,
      measured: s.ends.map(at4),
    });
  /** Whether two lines lie on one another for more than a point. */
  const overlap = (a: Stroke, b: Stroke) => {
    const d = unit(sub(a.ends[1], a.ends[0]));
    if (b.ends.some((p) => Math.abs(across(sub(p, a.ends[0]), d)) > tolerance(0))) return false;
    const [s, e] = b.ends.map((p) => dot(sub(p, a.ends[0]), d)).sort((x, y) => x - y) as [number, number];
    return Math.min(e, Math.hypot(...sub(a.ends[1], a.ends[0]))) - Math.max(s, 0) > tolerance(0);
  };
  const old = was.hosts.get(fact.id);
  const next = now.hosts.get(fact.id);
  // Without the new opening there is nothing to tell the old wall from, and that is already a finding.
  if (old && next && next.edges.length === 2) {
    const held = [...next.edges, ...next.faces];
    for (const s of strokes) {
      // Another door may now use this jamb, or still use the face between the two openings.
      if (familyOf(s) !== "wall" || now.claimed.has(s)) continue;
      const on = [...old.edges, ...old.faces].find((o) => overlap(o, s));
      if (on && !held.some((h) => overlap(h, on))) say(s, "a wall line still stands where the moved wall was");
    }
  }
  // Entities on door layers are already accounted for. This finds the old door parked on any other layer, a
  // wall's or a window's included. An arc is known by its centre and radius, so a trimmed one is found too.
  const want = partsOf(fact);
  const w = fact.width;
  const parked = (s: Where) => familyOf(s) !== "door" && !now.claimed.has(s);
  for (const s of strokes) {
    const [a, b] = s.ends;
    if (!parked(s)) continue;
    if ((same(a, want.hinge) && same(b, want.tip)) || (same(b, want.hinge) && same(a, want.tip))) {
      say(s, "the old leaf is still drawn");
    }
  }
  const [u, v] = [unit(sub(want.tip, want.hinge)), unit(sub(want.shut, want.hinge))];
  const found = arcs.filter((a) => {
    const slack = a.pieces > 1 ? CUT * tolerance(0) : tolerance(w);
    if (!parked(a) || Math.hypot(...sub(a.centre, want.hinge)) > slack || Math.abs(a.radius - w) > slack) return false;
    // Measure in the old swing's axes. Sharing a circle, or just an endpoint, is not sharing the swing.
    const start = sub(a.ends[0], a.centre);
    const middle = sub(a.middle, a.centre);
    const from = Math.atan2(dot(start, v), dot(start, u));
    const to = from + Math.sign(across(v, u)) * 2 * Math.atan2(across(middle, start), dot(middle, start));
    return [-2 * Math.PI, 0, 2 * Math.PI].some(
      (base) => Math.min(Math.max(from, to), base + Math.PI / 2) - Math.max(Math.min(from, to), base) > slack / w,
    );
  });
  for (const a of found) {
    if (a.pieces > 1 && tooCoarse(CUT * tolerance(0))) {
      findings.push({
        severity: "open",
        what: "cannot read",
        file,
        subject,
        entity: named(a),
        detail: `a possible old swing arc is known only to ${round(CUT * tolerance(0))} mm`,
      });
    } else say(a, "the old swing arc is still drawn");
  }
  // The same arc as loose lines: chords of the old quarter circle that together cover half of it or more.
  const drawnAs = new Set(found.map((a) => a.handle));
  const chordsOf = strokes.filter(
    (s) =>
      parked(s) &&
      !drawnAs.has(s.handle) &&
      s.ends.every((p) => {
        const d = sub(p, want.hinge);
        return Math.abs(Math.hypot(...d) - w) <= tolerance(w) && Math.min(dot(d, u), dot(d, v)) >= 0 - tolerance(w);
      }),
  );
  const angle = chordsOf.reduce((sum, s) => sum + 2 * Math.asin(Math.min(1, Math.hypot(...sub(...s.ends)) / 2 / w)), 0);
  if (chordsOf.length > 1 && angle >= Math.PI / 4) {
    say(chordsOf[0]!, `the old swing arc is still drawn, as ${chordsOf.length} lines`);
  }
}

/** The glazing lines of one file that the other lacks. Lines on one another are counted, not merged. */
function glassMoved(a: Sheet, b: Sheet): Stroke[] {
  const of = (s: Sheet) => s.model.strokes.filter((x) => familyOf(x) === "window");
  const left = of(b);
  const slack = Math.max(a.model.tolerance(0), b.model.tolerance(0)) * 2;
  return of(a).filter((s) => {
    const same = (p: Point, q: Point) => Math.hypot(...sub(p, q)) <= slack;
    const k = left.findIndex(
      (t) =>
        (same(s.ends[0], t.ends[0]) && same(s.ends[1], t.ends[1])) ||
        (same(s.ends[0], t.ends[1]) && same(s.ends[1], t.ends[0])),
    );
    if (k < 0) return true;
    left.splice(k, 1);
    return false;
  });
}

export interface Delivery {
  /** Per storey and version: the DXF as received. */
  drawn: Drawn;
  name: string;
}
const rounded = (parts: Parts = {}): Parts =>
  Object.fromEntries(Object.entries(parts).map(([name, p]) => [name, at4(p)])) as Parts;
/** Compare one storey's two files with what the two sources state and the order asks. */
export function compareStorey(
  files: { before: Delivery; after: Delivery },
  facts: { before: readonly OpeningFact[]; after: readonly OpeningFact[] },
  order: { doors: readonly string[]; by: Point },
  scale: { before: unknown; after: unknown },
) {
  const findings: Finding[] = [];
  const sheets: Partial<Record<(typeof VERSIONS)[number], Sheet>> = {};
  const factor: Record<string, number | null> = {};
  /** How closely each file fixes a point, and the centre of an arc cut into pieces. */
  const tolerance_mm: Record<string, { point: number; cut_arc: number } | null> = {};
  for (const version of VERSIONS) {
    const { drawn, name } = files[version];
    for (const problem of drawn.problems)
      findings.push({ severity: "open", what: "cannot read", file: name, subject: "DXF", detail: problem });
    const back = restore(drawn, scale[version]);
    factor[version] = "factor" in back ? back.factor : null;
    const near = "factor" in back ? pointTolerance(back.factor) : null;
    tolerance_mm[version] = near === null ? null : { point: round(near), cut_arc: round(CUT * near) };
    if ("reason" in back)
      findings.push({ severity: "open", what: "unit or scale", file: name, subject: "DXF", detail: back.reason });
    else {
      const model = toModel(drawn, back.factor);
      for (const problem of model.problems.slice(drawn.problems.length))
        findings.push({ severity: "open", what: "cannot read", file: name, subject: "DXF", detail: problem });
      sheets[version] = measure(name, facts[version], model, findings);
    }
  }
  const moves: {
    id: string;
    kind: string;
    ordered_mm: Point;
    before_mm: Parts;
    after_mm: Parts;
    moved_mm: Record<string, Point | null>;
    arc: { before: Measured["arc"]; after: Measured["arc"] };
  }[] = [];
  const { before, after } = sheets;
  if (before && after) {
    const file = files.after.name;
    const known = new Set(findings.map((f) => f.subject));
    for (const fact of facts.before) {
      const subject = `${fact.kind}:${fact.id}`;
      const [was, now] = [before.measured.get(fact.id), after.measured.get(fact.id)];
      const target = fact.kind === "door" && order.doors.includes(fact.id);
      const by: Point = target ? [order.by[0], 0 - order.by[1]] : [0, 0];
      const slack = [
        [before, was],
        [after, now],
      ] as const;
      const allowed = (part: string) =>
        slack.reduce(
          (sum, [sheet, m]) =>
            sum + sheet.model.tolerance(fact.width) * (part.startsWith("arc") && (m?.arc?.pieces ?? 1) > 1 ? CUT : 1),
          0,
        );
      const names = [
        "edgeStart",
        "edgeEnd",
        ...(fact.kind === "door" ? ["leafHinge", "leafTip", "arcCentre", "arcOpen", "arcShut"] : []),
      ] as (keyof Parts)[];
      const shift: Record<string, Point | null> = {};
      for (const part of names) {
        const [a, b] = [was?.parts[part], now?.parts[part]];
        shift[part] = a && b ? at4(sub(b, a)) : null;
        // A part already reported as out of place is not reported a second time.
        if (a && b && !known.has(subject) && Math.hypot(...sub(sub(b, a), by)) > allowed(part)) {
          findings.push({
            severity: "fail",
            what: "moved otherwise",
            file,
            subject,
            detail: `${part} moved by ${at4(sub(b, a))} mm, the order says ${by}`,
            expected: [at4(add(a, by))],
            measured: [at4(b)],
            off_mm: at4(sub(sub(b, a), by)),
          });
        }
      }
      moves.push({
        id: fact.id,
        kind: fact.kind,
        ordered_mm: by,
        before_mm: rounded(was?.parts),
        after_mm: rounded(now?.parts),
        moved_mm: shift,
        arc: { before: was?.arc ?? null, after: now?.arc ?? null },
      });
      if (target && (by[0] !== 0 || by[1] !== 0)) leftBehind(file, before, after, fact, findings);
    }
    for (const [from, to, why] of [
      [before, after, "a glazing line of the earlier file is not in this one"],
      [after, before, "a glazing line the earlier file does not have"],
    ] as const) {
      for (const s of glassMoved(from, to))
        findings.push({
          severity: "fail",
          what: "window",
          file,
          subject: "window layer",
          entity: named(s),
          detail: why,
          measured: s.ends.map(at4),
        });
    }
  }
  return { mm_per_unit: factor, tolerance_mm, moves, findings };
}

export const verdictOf = (findings: readonly Pick<Finding, "severity">[]): Verdict =>
  findings.some((f) => f.severity === "fail") ? "failed" : findings.length > 0 ? "undetermined" : "moved together";

/* ---------- The handoff folder ---------- */

const fileOf = (version: string, level: number | null) => `${version}${level === null ? "" : `.L${level}`}.dxf`;
export interface SentRecord {
  order: Order;
  /** The drawing scale each file's coordinates are at: 1 for model space, 100 for a sheet at 1:100. */
  scale: Record<string, number>;
  sourceSha256: Record<string, string>;
  dxfSha256: Record<string, string>;
}

/** Write the handoff: both sources, each storey's DXF of each, and the sender's record. */
export function send(folder: string, texts = { before: source, after: moved(source) }, order: Order = ORDER) {
  mkdirSync(folder, { recursive: true });
  const record: SentRecord = { order, scale: {}, sourceSha256: {}, dxfSha256: {} };
  for (const version of VERSIONS) {
    writeFileSync(join(folder, `${version}.arch`), texts[version]);
    record.sourceSha256[version] = sha256(texts[version]);
    for (const { level, dxf } of stated(texts[version])) {
      const name = fileOf(version, level);
      writeFileSync(join(folder, name), dxf);
      record.scale[name] = 1;
      record.dxfSha256[name] = sha256(dxf);
    }
  }
  writeFileSync(join(folder, "record.json"), `${JSON.stringify(record, null, 2)}\n`);
}

export type SecondReader = (files: Record<string, string>) => {
  version: string;
  probes: Record<string, { drawn?: Drawn; error?: string }>;
};
/** ezdxf, through the Python reader the width check uses (e2e/requirements.txt). */
export function secondReader(python: string) {
  const read: SecondReader = (files) => {
    const script = fileURLToPath(new URL("./door_change.py", import.meta.url));
    const run = spawnSync(python, ["-I", script, "--move"], {
      input: JSON.stringify(files),
      encoding: "utf8",
      maxBuffer: 1 << 28,
    });
    if (run.status !== 0) {
      const why = run.error?.message ?? run.stderr.trim().split("\n").at(-1);
      throw new Error(
        `The second reader needs Python with ezdxf (e2e/requirements.txt); set ARCHLANG_DXF_PYTHON to it. "${python}" answered: ${why}`,
      );
    }
    return JSON.parse(run.stdout);
  };
  return Object.assign(read, { python });
}

/** Whether two readings hold the same facts: numbers to a millionth, handles left out (ezdxf may renumber). */
export function sameDrawn(a: unknown, b: unknown): boolean {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a));
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return a === b;
  const keys = (o: object) =>
    Object.keys(o)
      .filter((k) => k !== "handle")
      .sort();
  return (
    Array.isArray(a) === Array.isArray(b) &&
    isDeepStrictEqual(keys(a), keys(b)) &&
    keys(a).every((k) => sameDrawn((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  );
}

const MAX_FINDINGS = 60;

/** Check a handoff folder from its files alone. Anything missing or unreadable is a finding, never a throw. */
export function check(folder: string, second?: SecondReader) {
  const findings: Finding[] = [];
  const say = (severity: Finding["severity"], what: Finding["what"], file: string, detail: string) =>
    findings.push({ severity, what, file, subject: file, detail });
  const read = (name: string): string | undefined => {
    try {
      return readFileSync(join(folder, name), "utf8");
    } catch {
      say("open", "file missing", name, "the handoff folder does not hold it");
      return undefined;
    }
  };
  let record: Partial<SentRecord> = {};
  const written = read("record.json");
  try {
    const parsed: unknown = JSON.parse(written ?? "{}");
    if (typeof parsed === "object" && parsed !== null) record = parsed as Partial<SentRecord>;
    else say("open", "record", "record.json", "it holds no record");
  } catch {
    say("open", "record", "record.json", "it is not JSON");
  }
  const sources: Partial<Record<string, Stated[]>> = {};
  for (const version of VERSIONS) {
    const name = `${version}.arch`;
    const text = read(name);
    if (text === undefined) continue;
    if (record.sourceSha256?.[version] !== sha256(text))
      say("fail", "record", name, "its SHA-256 is not the one recorded");
    try {
      sources[version] = stated(text);
    } catch (e) {
      say("open", "cannot read", name, (e as Error).message.slice(0, 300));
    }
  }
  const readers = [`DXF group codes (Node ${process.version})`];
  const storeys: (ReturnType<typeof compareStorey> & {
    level: number | null;
    files: { name: string; sha256: string; sameAsOwnExport: boolean }[];
  })[] = [];
  const { before, after } = sources;
  if (before && after) {
    for (const detail of changeAsOrdered(record.order, before, after))
      say("fail", "not as ordered", "record.json", detail);
    const texts: Record<string, string> = {};
    for (const [version, sheets] of [
      ["before", before],
      ["after", after],
    ] as const) {
      for (const { level } of sheets) {
        const name = fileOf(version, level);
        const dxf = read(name);
        if (dxf === undefined) continue;
        texts[name] = dxf;
        if (record.dxfSha256?.[name] !== sha256(dxf))
          say("fail", "record", name, "its SHA-256 is not the one recorded");
      }
    }
    const drawn = new Map(Object.entries(texts).map(([name, dxf]) => [name, draw(dxf)]));
    if (second) {
      const { version, probes } = second(texts);
      readers.push(`ezdxf ${version}`);
      for (const [name, mine] of drawn) {
        const probe = probes[name] ?? { error: "no answer for this file" };
        if (probe.error !== undefined) {
          if (mine.problems.length === 0)
            say("open", "readers disagree", name, `ezdxf cannot open it: ${probe.error.slice(0, 200)}`);
        } else if (!sameDrawn(probe.drawn, mine))
          say("open", "readers disagree", name, "the two readers took different facts from the file");
      }
    }
    const order = record.order;
    const usable = Array.isArray(order?.by) && Array.isArray(order.doors);
    for (const was of before) {
      const now = after.find((s) => s.level === was.level);
      const names = { before: fileOf("before", was.level), after: fileOf("after", was.level) };
      const [a, b] = [drawn.get(names.before), drawn.get(names.after)];
      if (!now || !a || !b || !usable) continue;
      const storey = compareStorey(
        { before: { name: names.before, drawn: a }, after: { name: names.after, drawn: b } },
        { before: was.openings, after: now.openings },
        order.level === was.level ? order : { doors: [], by: [0, 0] },
        { before: record.scale?.[names.before], after: record.scale?.[names.after] },
      );
      findings.push(...storey.findings);
      storeys.push({
        level: was.level,
        files: [
          {
            name: names.before,
            sha256: sha256(texts[names.before]!),
            sameAsOwnExport: texts[names.before] === was.dxf,
          },
          { name: names.after, sha256: sha256(texts[names.after]!), sameAsOwnExport: texts[names.after] === now.dxf },
        ],
        ...storey,
      });
    }
  }
  return {
    verdict: verdictOf(findings),
    order: record.order ?? null,
    readers,
    findings_total: findings.length,
    findings: findings.slice(0, MAX_FINDINGS),
    storeys: storeys.map(({ findings: _all, ...rest }) => rest),
    not_read: NOT_READ,
  };
}

/** What a pass does not say. */
export const NOT_READ = [
  "whether a layer is switched off or frozen",
  "walls that hold no opening, and the wall's hatch",
  "door tags, schedules and the dimensions' positions",
  "whole circles outside door, window and wall families",
  "any CAD program: none was run",
];

/* ---------- Faults for the tests and for trying the check ---------- */

/** Draw one door as loose lines and an arc, its leaf and its arc each shifted, in place of its insert. */
export function loose(
  dxf: string,
  at: Point,
  shift: { leaf?: Point; arc?: Point },
  options: { keep?: boolean; layer?: string } = {},
) {
  // Isolate the insert before expanding its block. Other instances share the definition's entity handles.
  const matches = (r: DxfRecord) =>
    r.type === "INSERT" && Number(groupOf(r, 10)) === at[0] && Number(groupOf(r, 20)) === at[1];
  let count = 0;
  const alone = editEntities(dxf, (r) => {
    if (!matches(r)) return null;
    count++;
    return r;
  });
  if (count !== 1) throw new Error(`expected one insert at ${at}, found ${count}`);
  const { strokes, arcs } = draw(alone);
  const kept = options.keep ? dxf : editEntities(dxf, (r) => (matches(r) ? null : r));
  let next = 0xf000;
  const layer = options.layer ?? "A-DOOR";
  const head = (type: string) => [
    "0",
    type,
    "5",
    (next++).toString(16).toUpperCase(),
    "330",
    "1F",
    "100",
    "AcDbEntity",
    "8",
    layer,
  ];
  const xy = (code: number, p: Point) => [String(code), String(round(p[0])), String(code + 10), String(round(p[1]))];
  const degrees = (c: Point, p: Point) =>
    String(round((((Math.atan2(p[1] - c[1], p[0] - c[0]) / RAD) % 360) + 360) % 360));
  const body: string[] = [];
  if (shift.leaf) {
    for (const s of strokes) {
      body.push(
        ...head("LINE"),
        "100",
        "AcDbLine",
        ...xy(10, add(s.ends[0], shift.leaf)),
        ...xy(11, add(s.ends[1], shift.leaf)),
      );
    }
  }
  if (shift.arc) {
    for (const a of arcs) {
      body.push(
        ...head("ARC"),
        "100",
        "AcDbCircle",
        ...xy(10, add(a.centre, shift.arc)),
        "40",
        String(round(a.radius)),
      );
      body.push("100", "AcDbArc", "50", degrees(a.centre, a.ends[0]), "51", degrees(a.centre, a.ends[1]));
    }
  }
  return appended(kept, body);
}

/** Model space with more entities at its end, as lines of group codes and values. */
export function appended(dxf: string, body: readonly string[]): string {
  const start = dxf.indexOf("\n2\nENTITIES\n");
  const end = dxf.indexOf("\n0\nENDSEC\n", start);
  if (start < 0 || end < 0) throw new Error("the DXF has no complete ENTITIES section");
  return dxf.slice(0, end) + body.map((line) => `\n${line}`).join("") + dxf.slice(end);
}

/** The deliveries the check must refuse. Each takes the later file and the earlier one; `inside` stands at x 5000. */
export const FAULTS: Record<string, (after: string, before: string) => string> = {
  "only the old swing arc": (after) => loose(after, [5000, -4000], { leaf: [0, 0], arc: [-500, 0] }),
  "only the old leaf": (after) => loose(after, [5000, -4000], { leaf: [-500, 0], arc: [0, 0] }),
  "the whole old drawing": (_after, before) => before,
  "the same block on another layer": (after) =>
    editEntities(after, (r) =>
      r.type === "INSERT" && groupOf(r, 10) === "5000"
        ? { ...r, pairs: r.pairs.map(([code, value]) => [code, code === 8 ? "A-DOOR-OLD" : value]) }
        : r,
    ),
};

/** Exit codes: a verdict's own, and two that are no verdict on the files. */
export const EXIT = { "moved together": 0, failed: 1, usage: 2, undetermined: 3, "check did not run": 4 } as const;

if (isDirectRun(import.meta.url)) {
  const [, , mode, folder] = process.argv;
  if ((mode !== "--send" && mode !== "--receive") || !folder) {
    console.error("door-move.ts --send <folder> | --receive <folder>");
    process.exitCode = EXIT.usage;
  } else {
    try {
      if (mode === "--send") send(folder);
      else {
        const report = check(folder, secondReader(process.env.ARCHLANG_DXF_PYTHON ?? "python3"));
        console.log(JSON.stringify(report, null, 2));
        process.exitCode = EXIT[report.verdict];
      }
    } catch (e) {
      console.error(`The check did not run, so this says nothing about the files. ${(e as Error).message}`);
      process.exitCode = EXIT["check did not run"];
    }
  }
}
