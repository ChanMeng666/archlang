/**
 * One window made 100 mm wider, measured again in three drawings of the same source: the storey's plan
 * (DXF), the elevation that sees the window (SVG, from the separate 3D package) and the door and window
 * schedule. Each drawing is read on its own; none of them vouches for another.
 * This module is the library; `window-check.ts` is the command, and checks `dist/` before loading it:
 * the elevation's package reads the core from `dist/`, while this file reads `src/`.
 */
import { drawView } from "../../packages/archlang-3d/src/section/draw.js";
import { compile, describe, planToJson, toDxf } from "../../src/index.js";
import { dxfPairs, dxfRecords, dxfSection, groupOf } from "../../test/helpers/dxf.js";
import { blocksOf, editEntities, type Point, revise, source, TOLERANCE_MM, wallGap } from "./door-change.js";
import { sha256 } from "./receiver.js";

export { source };
/** The change under test. Level 2 has a window of the same id and width at the same place. */
export const CHANGE = { kind: "window", level: 1, id: "w_a", from: 1500, to: 1600 } as const;
export const SIDES = ["north", "south"] as const;
export type Side = (typeof SIDES)[number];

export interface WindowKey {
  sourceSha256: string;
  level: number;
  instancePath: string[];
  kind: "window";
  id: string;
}
/** What the source says about one window, in the three ways the drawings show it. */
export interface WindowFact {
  key: WindowKey;
  /** Plan position in DXF coordinates (Y up) and the width along the wall. */
  plan: { at: Point; width: number };
  /**
   * The side of the building the window is on, its extent there and its sill and head above the floor.
   * `occludedBy` lists the walls of its storey that stand in front and rise above its sill.
   */
  facade: {
    side: Side;
    fromWest: [number, number];
    sill: number;
    head: number;
    occludedBy: string[];
    hidden: "no" | "part" | "all";
  };
  /** The schedule names a room and a type, never the window. */
  schedule: { room: string; width: number };
}
export interface Storey {
  level: number;
  name: string;
  /** Height of the storey's floor above the lowest storey's, in mm. */
  elevation: number;
  windows: WindowFact[];
  /**
   * What else may show as an opening-like shape on a face: an outside door there, and a wall standing
   * in front of it. Each is a span west to east. They explain a shape; they are not measured.
   */
  alsoDrawn: Record<Side, [number, number][]>;
}
/** Every drawing of one source, each with its own digest, and the facts to look for in them. */
export interface Views {
  sourceSha256: string;
  /** The outer faces of the building, west to east, in plan mm. */
  outer: [west: number, east: number];
  storeys: Storey[];
  plans: { level: number; dxf: string; svg: string; dxfSha256: string; svgSha256: string }[];
  elevations: { side: Side; svg: string; sha256: string }[];
}

/** Compile `text` once per drawing and state what each must show. */
export function views(text: string): Views {
  const { pages, diagnostics } = compile(text);
  const json = planToJson(text).pages;
  const facts = describe(text);
  if (!pages || !json || !facts.levels) throw new Error(JSON.stringify(diagnostics));
  const sourceSha256 = sha256(text);
  let west = Number.POSITIVE_INFINITY;
  let east = Number.NEGATIVE_INFINITY;
  const storeys = pages.map((page, i): Storey => {
    const plan = json[i]!.json;
    const level = facts.levels![i]!;
    const label = new Map(level.rooms.map((room) => [room.id, room.label ?? room.id]));
    const segments = plan.walls.flatMap((wall) =>
      wall.points.flatMap((p, k) => {
        const q = wall.points[k + 1] ?? (wall.closed ? wall.points[0]! : undefined);
        return q
          ? [
              {
                id: wall.id ?? "",
                a: p,
                b: q,
                half: (wall.thickness ?? 0) / 2,
                height: wall.height ?? Number.POSITIVE_INFINITY,
              },
            ]
          : [];
      }),
    );
    for (const s of segments) {
      west = Math.min(west, s.a.x - s.half, s.b.x - s.half);
      east = Math.max(east, s.a.x + s.half, s.b.x + s.half);
    }
    const ys = segments.filter((s) => s.id === "shell").flatMap((s) => [s.a.y, s.b.y]);
    const faceOf = (y: number): Side | undefined =>
      y === Math.min(...ys) ? "north" : y === Math.max(...ys) ? "south" : undefined;
    // A wall counts as in front of a face when any of it reaches beyond that face's outer surface,
    // whichever way it runs. Its span is its two ends widened by half its thickness.
    const inFront = (side: Side, y: number, hostHalf: number) =>
      segments
        .filter((s) =>
          side === "north"
            ? Math.min(s.a.y, s.b.y) - s.half < y - hostHalf
            : Math.max(s.a.y, s.b.y) + s.half > y + hostHalf,
        )
        .map((s) => ({
          id: s.id,
          height: s.height,
          from: Math.min(s.a.x, s.b.x) - s.half,
          to: Math.max(s.a.x, s.b.x) + s.half,
        }));
    const hostHalfAt = (x: number, y: number) =>
      segments.find((s) => s.a.y === y && s.b.y === y && Math.min(s.a.x, s.b.x) <= x && x <= Math.max(s.a.x, s.b.x))
        ?.half ?? 0;
    const alsoDrawn: Storey["alsoDrawn"] = { north: [], south: [] };
    for (const o of plan.openings) {
      const side = faceOf(o.y!);
      if (o.kind === "door" && side) alsoDrawn[side].push([o.x! - o.width / 2, o.x! + o.width / 2]);
    }
    for (const side of SIDES) {
      const y = side === "north" ? Math.min(...ys) : Math.max(...ys);
      for (const w of inFront(side, y, hostHalfAt((west + east) / 2, y))) alsoDrawn[side].push([w.from, w.to]);
    }
    const windows = plan.openings
      .filter((o) => o.kind === "window")
      .map((opening): WindowFact => {
        const o = { ...opening, x: opening.x!, y: opening.y! };
        const seen = level.windows.find((w) => w.id === o.id)!;
        const side = faceOf(o.y);
        if (!side || seen.facing !== (side === "north" ? "N" : "S"))
          throw new Error(`window ${o.id} is not on the north or south face`);
        const span: [number, number] = [o.x - o.width / 2, o.x + o.width / 2];
        const [sill, head] = [seen.sill!, seen.head!];
        // A wall in front hides what it covers, sideways and in height. One no higher than the sill
        // hides nothing of the window. One that ends exactly at a jamb counts as covering: its end
        // and the jamb are then one line on the sheet.
        const covers = inFront(side, o.y, hostHalfAt(o.x, o.y)).filter(
          (c) => c.from <= span[1] && c.to >= span[0] && c.height > sill,
        );
        // A wall exactly as high as the head leaves the head line on the sheet: that is part, not all.
        const all = covers.some((c) => c.from <= span[0] && c.to >= span[1] && c.height > head);
        return {
          key: { sourceSha256, level: page.level, instancePath: [], kind: "window", id: o.id! },
          plan: { at: [o.x, 0 - o.y], width: o.width },
          facade: {
            side,
            fromWest: span,
            sill,
            head,
            occludedBy: covers.map((c) => c.id),
            hidden: all ? "all" : covers.length ? "part" : "no",
          },
          schedule: { room: label.get(seen.room ?? "") ?? seen.room ?? "", width: o.width },
        };
      });
    return { level: page.level, name: page.name ?? "", elevation: level.heights!.elevation, windows, alsoDrawn };
  });
  const plans = pages.map((page) => {
    const dxf = toDxf(page.scene);
    return { level: page.level, dxf, svg: page.svg, dxfSha256: sha256(dxf), svgSha256: sha256(page.svg) };
  });
  const elevations = SIDES.map((side) => {
    const drawn = drawView(text, { kind: "elevation", side });
    if (!drawn.ok) throw new Error(drawn.refusal.message);
    return { side, svg: drawn.svg, sha256: sha256(drawn.svg) };
  });
  return { sourceSha256, outer: [west, east], storeys, plans, elevations };
}

/**
 * Each window block in the plan: where it stands, how wide its block draws it and how wide the gap in
 * the wall is there. The two widths are separate measurements: a block swapped for another leaves the gap.
 */
export function readPlan(dxf: string) {
  const text = dxf.replaceAll("\r\n", "\n");
  if (!text.trimEnd().endsWith("\nEOF")) throw new Error("the file does not end with EOF: it is cut short");
  const model = dxfRecords(dxfSection(dxfPairs(text), "ENTITIES"));
  const blocks = blocksOf(text);
  const num = (record: (typeof model)[number], code: number, missing = 0) => Number(groupOf(record, code) ?? missing);
  const walls = model
    .filter((r) => r.type === "LINE" && (groupOf(r, 8) ?? "").startsWith("A-WALL"))
    .map((r): [Point, Point] => [
      [num(r, 10), num(r, 20)],
      [num(r, 11), num(r, 21)],
    ]);
  return model
    .filter((r) => r.type === "INSERT" && (groupOf(r, 2) ?? "").startsWith("WINDOW-"))
    .map((r) => {
      const at: Point = [num(r, 10), num(r, 20)];
      const block = groupOf(r, 2)!;
      // This example has two panes 50 mm apart in a 200 mm wall. The outermost
      // line belongs to the projecting sill, which runs past both jambs.
      const panes = (blocks.get(block) ?? []).filter(
        (l) =>
          l.type === "LINE" && groupOf(l, 8) === "A-GLAZ" && Math.abs(num(l, 20)) === 25 && num(l, 20) === num(l, 21),
      );
      const [a, b] = panes;
      const width = (l: (typeof model)[number]) => {
        const left = num(l, 10);
        const right = num(l, 11);
        return left === -right ? Math.abs(right - left) : null;
      };
      const blockWidth =
        panes.length === 2 && a && b && num(a, 20) === -num(b, 20) && width(a) === width(b) ? width(a) : null;
      return {
        layer: groupOf(r, 8) ?? "0",
        block,
        at,
        scale: [num(r, 41, 1), num(r, 42, 1)] as Point,
        blockWidth,
        wallGap: wallGap(walls, at, num(r, 50)),
      };
    });
}

type Segment = [x0: number, y0: number, x1: number, y1: number];

/** The straight strokes of one `<path class>` of an elevation sheet, in paper mm. */
function strokes(svg: string, cls: string): Segment[] {
  const out: Segment[] = [];
  for (const [, d] of svg.matchAll(new RegExp(`<path class="${cls}" d="([^"]*)"`, "g"))) {
    let x = 0;
    let y = 0;
    for (const [, op, args] of d!.matchAll(/([MHVL])([^MHVL]*)/g)) {
      const n = args!.trim().split(/\s+/).map(Number);
      const [nx, ny] = op === "H" ? [n[0]!, y] : op === "V" ? [x, n[0]!] : [n[0]!, n[1]!];
      if (op !== "M") out.push([x, y, nx, ny]);
      [x, y] = [nx, ny];
    }
  }
  return out;
}

export interface Opening {
  /** Paper mm on the elevation sheet: the two jambs, the head, and where the jambs end. */
  paper: { left: number; right: number; head: number; foot: number };
  /** Model mm: distance of each jamb from the sheet's left outline, and the head above the ground line. */
  fromLeft: [number, number];
  headAboveGround: number;
}

/** An elevation sheet read on its own: its side, scale, datum, outline, storey marks and openings. */
export function readElevation(svg: string) {
  const title = /<text[^>]*>[^<]*?(North|South|East|West) elevation {2}1:(\d+)<\/text>/.exec(svg);
  if (!title) throw new Error("not an elevation sheet");
  const scale = Number(title[2]);
  const ground = /data-layer="ground"[^>]*>\s*<path d="M[\d.]+ ([\d.]+)H/.exec(svg);
  const outline = strokes(svg, "outline").filter((s) => s[0] === s[2]);
  if (!ground || outline.length < 2) throw new Error("the sheet has no ground line or no outline");
  const groundY = Number(ground[1]);
  const left = Math.min(...outline.map((s) => s[0]));
  const right = Math.max(...outline.map((s) => s[0]));
  // The storey marks are text: "+2.700 First" is a name and a height in metres.
  const marks = [...svg.matchAll(/<text[^>]*>([±+-])(\d+\.\d{3}) ([^<]*)<\/text>/g)].map(([, sign, metres, name]) => ({
    name: name!,
    elevation: Math.round(Number(metres) * 1000) * (sign === "-" ? -1 : 1),
  }));
  const edges = strokes(svg, "edge");
  const mm = (paper: number) => Math.round(paper * scale * 1e6) / 1e6;
  const openings: Opening[] = [];
  // An opening shows as two jambs of one height joined by a head line across their tops.
  for (const head of edges.filter((s) => s[1] === s[3] && s[0] !== s[2])) {
    const [a, b] = [Math.min(head[0], head[2]), Math.max(head[0], head[2])];
    const jamb = (x: number) =>
      edges
        .filter((s) => s[0] === x && s[2] === x && Math.min(s[1], s[3]) === head[1])
        .map((s) => Math.max(s[1], s[3]));
    const foot = jamb(a).find((y) => jamb(b).includes(y));
    if (foot === undefined) continue;
    openings.push({
      paper: { left: a, right: b, head: head[1], foot },
      fromLeft: [mm(a - left), mm(b - left)],
      headAboveGround: mm(groundY - head[1]),
    });
  }
  return { side: title[1]!.toLowerCase(), scale, width: mm(right - left), marks, openings };
}

export interface Row {
  tag: string;
  rooms: string;
  width: number;
  /** The width as printed: its decimal places are the precision the row is compared at. */
  widthText: string;
  type: string;
  /** The row's height on the plan sheet, in the sheet's own units. */
  y: number;
}

/** The door and window schedule as printed on a plan sheet: one row per text line under the heading. */
export function readSchedule(svg: string): Row[] {
  const at = svg.indexOf(">DOOR &amp; WINDOW SCHEDULE<");
  if (at < 0) return [];
  const lines = new Map<number, string[]>();
  for (const [, y, text] of svg.slice(at).matchAll(/<text x="[^"]*" y="([^"]*)"[^>]*>([^<]*)<\/text>/g)) {
    lines.set(Number(y), [...(lines.get(Number(y)) ?? []), text!.replaceAll("&amp;", "&")]);
  }
  return [...lines]
    .filter(([, cells]) => cells.length === 5 && /^[DW]\d+$/.test(cells[0]!))
    .map(([y, [tag, rooms, width, type]]) => ({
      tag: tag!,
      rooms: rooms!,
      width: Number(width),
      widthText: width!,
      type: type!,
      y,
    }));
}

export interface Finding {
  what:
    | "not this source's drawing"
    | "cannot read"
    | "wrong view"
    | "storey mark in elevation"
    | "window missing in plan"
    | "window unexpected in plan"
    | "window scaled in plan"
    | "window width in plan"
    | "opening missing in elevation"
    | "opening ambiguous in elevation"
    | "opening unexpected in elevation"
    | "opening width in elevation"
    | "schedule row missing"
    | "schedule row unexpected"
    | "schedule width";
  subject: string;
  detail: string;
}
export type Status = "measured" | "out of view" | "occluded" | "partly occluded" | "ambiguous" | "failed";
/** One window in one drawing. Which of the measurement fields is set depends on the drawing. */
export interface ViewRow {
  key: WindowKey;
  view: string;
  status: Status;
  planCoordinate?: { at: Point; blockWidth: number | null; wallGap: number | null };
  projection?: { fromLeft: [number, number] | null; width: number | null; headAboveGround: number | null };
  paper?: Opening["paper"] | null;
  error?: number | null;
  tolerance?: number;
  occludedBy?: string[];
  drawn?: number;
  row?: Row | null;
  candidates?: string[];
  widthsAgree?: boolean;
}

const path = (key: WindowKey, view: string) => `L${key.level}/window:${key.id} in ${view}`;
const near = (a: number | null, b: number, tolerance = TOLERANCE_MM) => a !== null && Math.abs(a - b) <= tolerance;
/** A source width at the number of decimal places a schedule cell prints. */
const printed = (width: number, like: string) => Number(width.toFixed((like.split(".")[1] ?? "").length));

/**
 * Measure every window of `reference` in each received drawing. A window is looked up by what the
 * source states (its plan point; its centre on the facade and its head height; its room in the
 * schedule), never by the nearest thing drawn. A drawing that cannot be read is a finding.
 */
export function checkViews(reference: Views, received: Views) {
  const findings: Finding[] = [];
  const say = (what: Finding["what"], subject: string, detail: string) => findings.push({ what, subject, detail });
  const attempt = <T>(subject: string, read: () => T): T | undefined => {
    try {
      return read();
    } catch (e) {
      say("cannot read", subject, (e as Error).message.slice(0, 200));
      return undefined;
    }
  };
  const rows: ViewRow[] = [];
  const [west, east] = reference.outer;
  for (const [i, plan] of reference.plans.entries()) {
    const got = received.plans[i];
    if (sha256(got?.dxf ?? "") !== plan.dxfSha256)
      say("not this source's drawing", `plan L${plan.level} (DXF)`, sha256(got?.dxf ?? ""));
    if (sha256(got?.svg ?? "") !== plan.svgSha256)
      say("not this source's drawing", `plan L${plan.level} (sheet)`, sha256(got?.svg ?? ""));
  }
  const sheets = reference.elevations.flatMap((want, i) => {
    const svg = received.elevations[i]?.svg ?? "";
    if (sha256(svg) !== want.sha256) say("not this source's drawing", `${want.side} elevation`, sha256(svg));
    const sheet = attempt(`${want.side} elevation`, () => readElevation(svg));
    if (!sheet) return [];
    if (sheet.side !== want.side) say("wrong view", `${want.side} elevation`, `the sheet's title says ${sheet.side}`);
    // The storey marks are the sheet's own statement of which storey is at which height.
    for (const storey of reference.storeys) {
      if (!sheet.marks.some((m) => m.name === storey.name && m.elevation === storey.elevation)) {
        say("storey mark in elevation", `${want.side} elevation`, `no mark "${storey.name}" at ${storey.elevation} mm`);
      }
    }
    return [{ ...sheet, asked: want.side, tolerance: (2 * 0.0005 + 1e-9) * sheet.scale }];
  });
  // West-to-east spans turned the way a sheet looks: seen from the north, east is on the left.
  const onSheet = (side: Side, [a, b]: [number, number]): [number, number] =>
    side === "north" ? [east - b, east - a] : [a - west, b - west];
  const centre = (span: readonly [number, number]) => (span[0] + span[1]) / 2;
  for (const [i, storey] of reference.storeys.entries()) {
    const planView = `plan L${storey.level}`;
    const inserts = attempt(`${planView} (DXF)`, () => readPlan(received.plans[i]?.dxf ?? "")) ?? [];
    const schedule = (attempt(`${planView} (sheet)`, () => readSchedule(received.plans[i]?.svg ?? "")) ?? []).filter(
      (row) => row.type === "window",
    );
    const at = (a: Point, b: Point) => near(a[0], b[0]) && near(a[1], b[1]);
    for (const insert of inserts) {
      if (!storey.windows.some((fact) => at(insert.at, fact.plan.at))) {
        say(
          "window unexpected in plan",
          `${insert.block} in ${planView}`,
          `at ${insert.at.join(",")}, where the source has no window`,
        );
      }
    }
    // The schedule is compared room by room: a row names its room, so the widths printed for a room
    // must be the widths of that room's windows, whichever row is which.
    const rooms = new Set([...storey.windows.map((w) => w.schedule.room), ...schedule.map((row) => row.rooms)]);
    const agree = new Map<string, boolean>();
    for (const room of rooms) {
      const view = `${room} in schedule L${storey.level}`;
      const mine = schedule.filter((row) => row.rooms === room);
      const want = storey.windows.filter((w) => w.schedule.room === room).map((w) => w.schedule.width);
      const sorted = (list: number[]) => [...list].sort((a, b) => a - b);
      const like = mine[0]?.widthText ?? "";
      const same =
        mine.length === want.length &&
        sorted(mine.map((row) => row.width)).every((w, k) => w === sorted(want.map((x) => printed(x, like)))[k]);
      agree.set(room, same);
      if (mine.length > want.length)
        say("schedule row unexpected", view, `${mine.length} window rows, the source has ${want.length} windows there`);
      else if (mine.length < want.length)
        say("schedule row missing", view, `${mine.length} window rows, the source has ${want.length} windows there`);
      else if (!same)
        say(
          "schedule width",
          view,
          `rows print ${mine.map((row) => row.widthText).join(", ")}, the source has ${want.join(", ")}`,
        );
    }
    for (const sheet of sheets) {
      // A shape with its head at a window head height of this storey must be a window of the source,
      // an outside door or a wall in front. Anything else at that height is an opening nobody wrote.
      const heads = new Set(storey.windows.map((w) => storey.elevation + w.facade.head));
      const known = [
        ...storey.windows.filter((w) => w.facade.side === sheet.asked).map((w) => w.facade.fromWest),
        ...storey.alsoDrawn[sheet.asked],
      ].map((span) => onSheet(sheet.asked, span));
      const seen = new Set<string>();
      for (const o of sheet.openings) {
        if (![...heads].some((h) => near(o.headAboveGround, h, sheet.tolerance))) continue;
        if (known.some((span) => near(centre(o.fromLeft), centre(span), sheet.tolerance))) continue;
        const where = `${centre(o.fromLeft)} mm from the left, head at ${o.headAboveGround} mm`;
        if (!seen.has(where))
          say("opening unexpected in elevation", `L${storey.level} in ${sheet.asked} elevation`, where);
        seen.add(where);
      }
    }
    for (const fact of storey.windows) {
      // 1. The plan: the block at the stated point, what the block draws, and the wall gap there.
      const here = inserts.filter((w) => at(w.at, fact.plan.at));
      const [insert] = here;
      let planOk = here.length === 1;
      if (here.length !== 1)
        say("window missing in plan", path(fact.key, planView), `${here.length} window blocks at ${fact.plan.at}`);
      else {
        if (insert!.scale[0] !== 1 || insert!.scale[1] !== 1) {
          planOk = false;
          say("window scaled in plan", path(fact.key, planView), `the block is scaled ${insert!.scale.join(" by ")}`);
        }
        if (!near(insert!.wallGap, fact.plan.width) || !near(insert!.blockWidth, fact.plan.width)) {
          planOk = false;
          say(
            "window width in plan",
            path(fact.key, planView),
            `block ${insert!.block} draws ${insert!.blockWidth} mm, wall gap ${insert!.wallGap} mm, source ${fact.plan.width} mm`,
          );
        }
      }
      rows.push({
        key: fact.key,
        view: planView,
        status: planOk ? "measured" : "failed",
        planCoordinate: { at: fact.plan.at, blockWidth: insert?.blockWidth ?? null, wallGap: insert?.wallGap ?? null },
      });
      // 2. Each elevation: the facade interval the source gives, turned the way the sheet looks.
      for (const sheet of sheets) {
        const view = `${sheet.asked} elevation`;
        if (fact.facade.side !== sheet.asked) {
          rows.push({ key: fact.key, view, status: "out of view" });
          continue;
        }
        const want = onSheet(sheet.asked, fact.facade.fromWest);
        const head = storey.elevation + fact.facade.head;
        const { tolerance } = sheet;
        const centred = sheet.openings.filter(
          (o) => near(centre(o.fromLeft), centre(want), tolerance) && near(o.headAboveGround, head, tolerance),
        );
        if (fact.facade.hidden !== "no") {
          // A wall stands in front. Wholly hidden, the sheet must show nothing there; partly hidden,
          // what shows is not measured. Neither is a pass.
          if (fact.facade.hidden === "all" && centred.length > 0) {
            say(
              "opening unexpected in elevation",
              path(fact.key, view),
              `drawn, though ${fact.facade.occludedBy.join(", ")} hides it`,
            );
          }
          rows.push({
            key: fact.key,
            view,
            status: fact.facade.hidden === "all" ? (centred.length ? "failed" : "occluded") : "partly occluded",
            occludedBy: fact.facade.occludedBy,
            drawn: centred.length,
          });
          continue;
        }
        const [found] = centred;
        const measured = found ? Math.round((found.fromLeft[1] - found.fromLeft[0]) * 1e6) / 1e6 : null;
        const error = measured === null ? null : Math.abs(measured - fact.plan.width);
        if (centred.length === 0)
          say(
            "opening missing in elevation",
            path(fact.key, view),
            `nothing centred ${centre(want)} mm from the left with its head at ${head} mm`,
          );
        else if (centred.length > 1)
          say(
            "opening ambiguous in elevation",
            path(fact.key, view),
            `${centred.length} openings share the centre and head`,
          );
        else if (error! > tolerance)
          say(
            "opening width in elevation",
            path(fact.key, view),
            `${measured} mm between the jambs, source ${fact.plan.width} mm`,
          );
        rows.push({
          key: fact.key,
          view,
          status: centred.length > 1 ? "ambiguous" : found && error! <= tolerance ? "measured" : "failed",
          projection: {
            fromLeft: found?.fromLeft ?? null,
            width: measured,
            headAboveGround: found?.headAboveGround ?? null,
          },
          paper: found?.paper ?? null,
          error,
          tolerance,
        });
      }
      // 3. The schedule: one window in the room has its own row; several share the room's verdict.
      const view = `schedule L${storey.level}`;
      const mine = schedule.filter((row) => row.rooms === fact.schedule.room);
      const widthsAgree = agree.get(fact.schedule.room) ?? false;
      if (storey.windows.filter((w) => w.schedule.room === fact.schedule.room).length > 1) {
        rows.push({ key: fact.key, view, status: "ambiguous", candidates: mine.map((row) => row.tag), widthsAgree });
      } else rows.push({ key: fact.key, view, status: widthsAgree ? "measured" : "failed", row: mine[0] ?? null });
    }
  }
  return { ok: findings.length === 0, rows, findings };
}

/** What the three drawings give to pair on, and the smallest fact each one lacks. */
export const GAPS = {
  plan: {
    gives: ["block name with the nominal width", "insertion point", "layer", "the wall lines either side"],
    lacks: "the window's id and the storey: the record beside the file must state both",
  },
  elevation: {
    gives: ["side and scale in the title", "ground line", "storey names with heights", "outline", "opening edges"],
    lacks: "any id on an opening: an edge is found by the facade position and head height the source gives",
  },
  schedule: {
    gives: ["a mark (W01)", "the room's name", "width", "type"],
    lacks: "the window's id: the mark is made by the drawing, so two windows of one room are ambiguous",
  },
  notRead: [
    "a section: a window the cut passes through is drawn differently and is not measured here",
    "east and west elevations: the sample has no opening on those faces",
    "what hides a window other than a wall of its own storey (a fence, a wing, a roof, a wall of another storey)",
    "the visible part of a partly hidden window: it is listed, not measured",
    "sill height: the drawn sill piece covers the opening's lower edge",
    "an opening nobody wrote whose head is at no window head height of its storey",
    "position on a printed sheet, and any link between sheets",
  ],
};

/** The wrong handoffs the check must catch. Each returns drawings that disagree with `good`'s source. */
export const FAULTS: Record<string, (good: Views, earlier: Views) => Views> = {
  /** The other window of the same width was widened, in every drawing alike. */
  "the other window of the same width was widened": () => views(revise(source, { ...CHANGE, id: "w_b" })),
  /** The plan sheet, and so the schedule, is the one from before the change. */
  "the schedule is the earlier one": (good, earlier) => ({
    ...good,
    plans: good.plans.map((p, i) => (p.level === CHANGE.level ? { ...p, svg: earlier.plans[i]!.svg } : p)),
  }),
  /** The wall was cut to the new width and the window symbol left as it was. */
  "the plan keeps the earlier window block": (good) => ({
    ...good,
    plans: good.plans.map((p) =>
      p.level === CHANGE.level
        ? {
            ...p,
            dxf: editEntities(p.dxf, (r) =>
              r.type === "INSERT"
                ? {
                    ...r,
                    pairs: r.pairs.map(([c, v]) => [
                      c,
                      c === 2 && v === `WINDOW-${CHANGE.to}` ? `WINDOW-${CHANGE.from}` : v,
                    ]),
                  }
                : r,
            ),
          }
        : p,
    ),
  }),
  "one opening is left out of the plan": (good) => ({
    ...good,
    plans: good.plans.map((p) =>
      p.level === CHANGE.level
        ? {
            ...p,
            dxf: editEntities(p.dxf, (r) =>
              r.type === "INSERT" && groupOf(r, 2) === `WINDOW-${CHANGE.to}` ? null : r,
            ),
          }
        : p,
    ),
  }),
  "one opening is left out of the elevation": (good) => {
    const target = good.storeys.find((s) => s.level === CHANGE.level)!.windows.find((w) => w.key.id === CHANGE.id)!;
    return {
      ...good,
      elevations: good.elevations.map((e) => {
        if (e.side !== target.facade.side) return e;
        const sheet = readElevation(e.svg);
        const head = good.storeys.find((s) => s.level === CHANGE.level)!.elevation + target.facade.head;
        const gone = sheet.openings.find(
          (o) => o.fromLeft[1] - o.fromLeft[0] === CHANGE.to && o.headAboveGround === head,
        )!;
        const x = (n: number) => String(n);
        // Take the two jambs off the sheet: the strokes that start at either jamb's x.
        const svg = e.svg.replace(/M([\d.]+) ([\d.]+)V([\d.]+)/g, (stroke, sx: string, y0: string) =>
          (sx === x(gone.paper.left) || sx === x(gone.paper.right)) && Number(y0) === gone.paper.foot ? "" : stroke,
        );
        return { ...e, svg };
      }),
    };
  },
  /** The north sheet drawn as if east were on the right. */
  "the elevation is mirrored": (good) => ({
    ...good,
    elevations: good.elevations.map((e) => {
      if (e.side !== "north") return e;
      const outline = strokes(e.svg, "outline").filter((s) => s[0] === s[2]);
      const sum = Math.min(...outline.map((s) => s[0])) + Math.max(...outline.map((s) => s[0]));
      const flip = (d: string) =>
        d.replace(
          /([MH])([\d.]+)/g,
          (_, op: string, x: string) => op + (Math.round((sum - Number(x)) * 1000) / 1000).toString(),
        );
      return {
        ...e,
        svg: e.svg.replace(/(<path class="edge" d=")([^"]*)/, (_, head: string, d: string) => head + flip(d)),
      };
    }),
  }),
  "the south sheet is handed in as the north one": (good) => ({
    ...good,
    elevations: good.elevations.map((e) =>
      e.side === "north" ? { ...e, svg: good.elevations.find((o) => o.side === "south")!.svg } : e,
    ),
  }),
};

const DIGEST = "not this source's drawing";

/** Before and after, each checked against its own source, and the other storey's window left alone. */
export function report() {
  const before = views(source);
  const after = views(revise(source, CHANGE));
  const checks = { before: checkViews(before, before), after: checkViews(after, after) };
  const width = (v: ReturnType<typeof checkViews>, level: number, id: string) =>
    v.rows.filter((r) => r.key.level === level && r.key.id === id).map((r) => [r.view, r.status]);
  const otherStorey = after.plans
    .filter((p) => p.level !== CHANGE.level)
    .map((p) => ({
      level: p.level,
      planByteIdentical: p.dxf === before.plans.find((b) => b.level === p.level)!.dxf,
    }));
  // A planted fault counts as caught only by what was measured: a digest alone would catch anything.
  const faults = Object.fromEntries(
    Object.entries(FAULTS).map(([name, plant]) => [
      name,
      [...new Set(checkViews(after, plant(after, before)).findings.map((f) => f.what))].filter((w) => w !== DIGEST),
    ]),
  );
  return {
    ok:
      checks.before.ok &&
      checks.after.ok &&
      otherStorey.every((o) => o.planByteIdentical) &&
      Object.values(faults).every((f) => f.length > 0),
    change: CHANGE,
    sources: { before: before.sourceSha256, after: after.sourceSha256 },
    target: width(checks.after, CHANGE.level, CHANGE.id),
    ...checks,
    otherStorey,
    faults,
    gaps: GAPS,
  };
}
