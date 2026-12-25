/**
 * One door made 100 mm wider, handed over as DXF and read back by a receiver who holds only files.
 * Run from the checkout with tsx: `--send <folder>` writes the handoff, `--receive <folder>` checks one.
 * Straight walls, quarter-turn doors and ASCII DXF only: the subset two-storey.arch draws.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { compile, describe, planToJson, toDxf } from "../../src/index.js";
import { type DxfRecord, dxfPairs, dxfRecords, dxfSection, groupOf } from "../../test/helpers/dxf.js";
import { isDirectRun } from "../direct-run.js";
import { type Origin, sha256 } from "./receiver.js";

export const source = readFileSync(new URL("./two-storey.arch", import.meta.url), "utf8");

/** The change under test. The same id and width also stand on level 2, which must not move. */
export const CHANGE = { level: 1, id: "inner", from: 900, to: 1000 } as const;
const OPTIONS = { roomAreas: true, drawingOnly: false };
/** DXF coordinates are written to four decimal places, so a measured length may be off by this much. */
export const TOLERANCE_MM = 0.0001;

/** Rewrite one statement of one storey. Any other number of matches is an error, never a guess. */
export function revise(
  text: string,
  change: { level: number; id: string; from: number; to: number; kind?: "door" | "window" } = CHANGE,
) {
  const kind = change.kind ?? "door";
  const head = new RegExp(`^\\s*level ${change.level}\\b`, "m").exec(text);
  if (!head) throw new Error(`no level ${change.level}`);
  const end = text.indexOf("\n  }", head.index);
  const body = text.slice(head.index, end);
  const statement = new RegExp(`(${kind} id=${change.id} [^\\n]*width )${change.from}\\b`, "g");
  if (body.match(statement)?.length !== 1) {
    throw new Error(`level ${change.level}: ${kind} ${change.id} is not unique`);
  }
  return text.slice(0, head.index) + body.replace(statement, `$1${change.to}`) + text.slice(end);
}

export type Point = [x: number, y: number];
/** Where an object comes from. A DXF holds none of these, so the record beside it must. */
export interface SourceKey {
  sourceSha256: string;
  level: number;
  /** The chain of `place`d instances above the object. This example places none. */
  instancePath: string[];
  kind: "door" | "room";
  id: string;
}
export interface DoorFact {
  key: SourceKey;
  /** DXF coordinates: Y points up, so the source's y changes sign. */
  at: Point;
  width: number;
  /** Which end the leaf is hung on and which way it opens, as the source resolves them. */
  hinge: "left" | "right";
  swing: "in" | "out";
}
export interface RoomFact {
  key: SourceKey;
  label: string;
  ring: Point[];
  area_m2: number;
  /** The figure printed under the name, at the drawing's one decimal place. */
  netText: string;
}
/** What the sender states about one storey's file. Written from the source, never from the DXF. */
export interface Sheet {
  origin: Origin;
  name: string;
  doors: DoorFact[];
  rooms: RoomFact[];
}

/** Compile `text` and state each storey's file and facts. */
export function issue(text: string): { sheets: Sheet[]; files: string[] } {
  const { pages, diagnostics } = compile(text, { drawingOnly: OPTIONS.drawingOnly });
  const json = planToJson(text).pages;
  const facts = describe(text);
  if (!pages || !json || !facts.levels) throw new Error(JSON.stringify(diagnostics));
  const sourceSha256 = sha256(text);
  const files = pages.map((page) => toDxf(page.scene, { roomAreas: OPTIONS.roomAreas }));
  const sheets = pages.map((page, i): Sheet => {
    const key = (kind: SourceKey["kind"], id: string): SourceKey => ({
      sourceSha256,
      level: page.level,
      instancePath: [],
      kind,
      id,
    });
    const plan = json[i]!.json;
    const net = new Map(facts.levels![i]!.rooms.map((room) => [room.id, room.net_area_m2]));
    return {
      origin: {
        sourceSha256,
        dependencies: {},
        level: page.level,
        options: OPTIONS,
        units: facts.units,
        dxfSha256: sha256(files[i]!),
      },
      name: page.name ?? "",
      doors: plan.openings
        .filter((o) => o.kind === "door")
        .map((o): DoorFact => {
          if ((o.door_kind ?? "hinged") !== "hinged") throw new Error(`door ${o.id}: only hinged doors are read here`);
          return {
            key: key("door", o.id!),
            at: [o.x!, 0 - o.y!],
            width: o.width,
            hinge: o.hinge === "right" ? "right" : "left",
            swing: o.swing === "out" ? "out" : "in",
          };
        }),
      rooms: plan.rooms.map((room) => ({
        key: key("room", room.id!),
        label: room.label ?? "",
        ring: room.floor_polygon!.map((p): Point => [p.x, 0 - p.y]),
        area_m2: room.area!,
        netText: net.get(room.id!)!.toFixed(1) + " m²",
      })),
    };
  });
  return { sheets, files };
}

/** One door block as it stands in model space, with what its block definition draws. */
export interface DoorRow {
  layer: string;
  block: string;
  at: Point;
  rotation: number;
  /** Group codes 41 and 42. Anything but 1 stretches or mirrors the block. */
  scale: Point;
  defined: boolean;
  /** From the block: the swing arc's radius, its centre (the hinge) and the leaf's end when open. */
  swingRadius: number | null;
  hinge: Point | null;
  openTip: Point | null;
  /** From the wall: the gap between the two wall ends at the opening. */
  wallGap: number | null;
}
export interface LoopRow {
  layer: string;
  id: string;
  label: string;
  closed: boolean;
  ring: Point[];
  area_m2: number;
}
/** What a reader takes from model space, before any repair, explosion or save. */
export interface Reading {
  insunits: number | null;
  doors: DoorRow[];
  /** Straight wall lines per `A-WALL*` layer. */
  walls: Record<string, number>;
  loops: LoopRow[];
  texts: [layer: string, text: string][];
  /** What the reader met and does not read: each is reported, none is guessed at. */
  problems: string[];
}

/** A TEXT value as written, with `\\U+XXXX` turned back into its character. */
export const decoded = (text: string) =>
  text.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));

const QUARTER: Record<number, Point> = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] };

/** Each block by name: its BLOCK record, then its entities in file order. */
export function blocksOf(dxf: string): Map<string, DxfRecord[]> {
  const out = new Map<string, DxfRecord[]>();
  let block: string | undefined;
  for (const record of dxfRecords(dxfSection(dxfPairs(dxf.replaceAll("\r\n", "\n")), "BLOCKS"))) {
    if (record.type === "BLOCK") {
      block = groupOf(record, 2);
      // The BLOCK record leads its own list: its base point is part of what the block draws.
      if (block !== undefined) out.set(block, [record]);
    } else if (record.type === "ENDBLK") block = undefined;
    else if (block !== undefined) out.get(block)!.push(record);
  }
  return out;
}

/** The first reader: ASCII group codes, read by this repository's own test helper. */
export function readTags(dxf: string): Reading {
  const text = dxf.replaceAll("\r\n", "\n");
  const pairs = dxfPairs(text);
  const header = dxfSection(pairs, "HEADER");
  const unit = header[header.findIndex(([code, value]) => code === 9 && value === "$INSUNITS") + 1];
  const blocks = blocksOf(text);
  const model = dxfRecords(dxfSection(pairs, "ENTITIES")).filter((r) => Number(groupOf(r, 67) ?? 0) === 0);
  const layerOf = (record: DxfRecord) => groupOf(record, 8) ?? "0";
  const num = (record: DxfRecord, code: number, missing = 0) => Number(groupOf(record, code) ?? missing);
  const wallLines = model
    .filter((r) => r.type === "LINE" && layerOf(r).startsWith("A-WALL"))
    .map((r): [Point, Point] => [
      [num(r, 10), num(r, 20)],
      [num(r, 11), num(r, 21)],
    ]);
  const reading: Reading = {
    insunits: unit?.[0] === 70 ? Number(unit[1]) : null,
    doors: [],
    walls: {},
    loops: [],
    texts: [],
    problems: [],
  };
  if (!text.trimEnd().endsWith("\nEOF")) reading.problems.push("the file does not end with EOF: it is cut short");
  for (const record of model) {
    const layer = layerOf(record);
    const name = groupOf(record, 2) ?? "";
    if (record.type === "LINE" && layer.startsWith("A-WALL")) reading.walls[layer] = (reading.walls[layer] ?? 0) + 1;
    if (record.type === "INSERT" && name.startsWith("DOOR-")) {
      const at: Point = [num(record, 10), num(record, 20)];
      const rotation = num(record, 50);
      const arc = blocks.get(name)?.find((r) => r.type === "ARC");
      const ends = arc ? [QUARTER[num(arc, 50)], QUARTER[num(arc, 51)]] : [];
      const hinge: Point | null = arc ? [num(arc, 10), num(arc, 20)] : null;
      const radius = arc ? num(arc, 40) : null;
      // The arc runs from the leaf shut (on the wall's line, local y 0) to the leaf open.
      const open = ends.find((e) => e !== undefined && e[1] !== 0);
      if (!(rotation in QUARTER))
        reading.problems.push(`door block at ${at.join(",")} is turned ${rotation}: not a quarter turn`);
      reading.doors.push({
        layer,
        block: name,
        at,
        rotation,
        scale: [num(record, 41, 1), num(record, 42, 1)],
        defined: blocks.has(name),
        swingRadius: radius,
        hinge,
        openTip: hinge && open ? [hinge[0] + open[0] * radius!, hinge[1] + open[1] * radius!] : null,
        wallGap: rotation in QUARTER ? wallGap(wallLines, at, rotation) : null,
      });
    }
    if (record.type === "LWPOLYLINE") {
      const values = (code: number) => record.pairs.filter(([c]) => c === code).map(([, v]) => v);
      if (values(42).some(Number)) {
        reading.problems.push("a room loop has a curved edge: only straight loops are read");
        continue;
      }
      const ys = values(20).map(Number);
      const ring = values(10).map((x, i): Point => [Number(x), ys[i]!]);
      let id = "";
      let label = "";
      if (groupOf(record, 1001) === "ARCHLANG") {
        try {
          const data: unknown = JSON.parse(values(1000).join(""));
          if (!Array.isArray(data) || typeof data[0] !== "string" || typeof data[1] !== "string")
            throw new Error("shape");
          [id, label] = data as [string, string];
        } catch {
          reading.problems.push("a room loop's ARCHLANG data is not the [id, label] it should be");
        }
      }
      reading.loops.push({
        layer,
        id,
        label,
        closed: Boolean(num(record, 70) & 1),
        ring,
        area_m2: shoelace(ring) / 1e6,
      });
    }
    if (record.type === "TEXT" && layer === "A-ANNO-TEXT")
      reading.texts.push([layer, decoded(groupOf(record, 1) ?? "")]);
  }
  return reading;
}

function shoelace(ring: readonly Point[]): number {
  let twice = 0;
  for (const [i, [x, y]] of ring.entries()) {
    const [nx, ny] = ring[(i + 1) % ring.length]!;
    twice += x * ny - nx * y;
  }
  return Math.abs(twice) / 2;
}

/**
 * The clear gap in the wall at an opening: the distance between the two wall lines that cross the wall's
 * axis either side of the insertion point. Measured from the wall, never from the block's name.
 * `rotation` must be a quarter turn; any other gives null.
 */
export function wallGap(lines: readonly [Point, Point][], at: Point, rotation: number): number | null {
  const along = QUARTER[rotation];
  if (!along) return null;
  let before: number | null = null;
  let after: number | null = null;
  for (const [a, b] of lines) {
    const t = (p: Point) => (p[0] - at[0]) * along[0] + (p[1] - at[1]) * along[1];
    const side = (p: Point) => (p[0] - at[0]) * -along[1] + (p[1] - at[1]) * along[0];
    if (t(a) !== t(b) || side(a) * side(b) >= 0) continue;
    if (t(a) < 0 && (before === null || t(a) > before)) before = t(a);
    if (t(a) > 0 && (after === null || t(a) < after)) after = t(a);
  }
  return before === null || after === null ? null : after - before;
}

/** One reason a delivery fails. `what` is stable: a test and a reader can both name it. */
export interface Finding {
  what:
    | "not the original"
    | "stale record"
    | "change not as recorded"
    | "cannot read"
    | "file missing"
    | "readers disagree"
    | "second reader cannot save"
    | "wrong units"
    | "door missing"
    | "door ambiguous"
    | "door scaled"
    | "door width"
    | "door hinge or swing"
    | "door not on door layer"
    | "door unexpected"
    | "wall layer missing"
    | "loop missing"
    | "loop ambiguous"
    | "loop open"
    | "loop on another layer"
    | "loop label"
    | "loop of another storey"
    | "loop unexpected"
    | "text missing";
  subject: string;
  detail: string;
}

const near = (a: number, b: number) => Math.abs(a - b) <= TOLERANCE_MM;
const same = (a: Point, b: Point) => near(a[0], b[0]) && near(a[1], b[1]);
const close = (a: number | null, b: number) => a !== null && near(a, b);

/** Whether two closed rings visit the same vertices in the same cyclic order, either way round. */
function sameRing(a: readonly Point[], b: readonly Point[]): boolean {
  if (a.length !== b.length) return false;
  for (const turn of [b, [...b].reverse()]) {
    for (let shift = 0; shift < turn.length; shift++) {
      if (a.every((p, i) => same(p, turn[(i + shift) % turn.length]!))) return true;
    }
  }
  return false;
}

const path = (key: SourceKey) => `L${key.level}/${[...key.instancePath, `${key.kind}:${key.id}`].join("/")}`;

/** Where a hinged door's block puts the hinge and the open leaf, in the block's own axes. */
export function handing(fact: Pick<DoorFact, "width" | "hinge" | "swing">): { hinge: Point; openTip: Point } {
  const x = ((fact.hinge === "left" ? -1 : 1) * fact.width) / 2;
  return { hinge: [x, 0], openTip: [x, (fact.swing === "in" ? -1 : 1) * fact.width] };
}

/** The parts of a sender's sheet that differ from the receiver's own, by name. */
function recordDiffers(reference: Sheet, sender: unknown): string[] {
  if (typeof sender !== "object" || sender === null) return ["no record for this storey"];
  const theirs = sender as Partial<Sheet>;
  const out = (Object.keys(reference.origin) as (keyof Origin)[])
    .filter((field) => !isDeepStrictEqual(reference.origin[field], theirs.origin?.[field]))
    .map(String);
  if (theirs.name !== reference.name) out.push("name");
  for (const list of ["doors", "rooms"] as const) {
    const stated = Array.isArray(theirs[list]) ? (theirs[list] as (DoorFact | RoomFact)[]) : [];
    if (stated.length !== reference[list].length)
      out.push(`${list}: ${stated.length} stated, the source has ${reference[list].length}`);
    for (const [i, fact] of reference[list].entries()) {
      if (stated[i] !== undefined && !isDeepStrictEqual(stated[i], fact)) out.push(path(fact.key));
    }
  }
  return out;
}

/**
 * Check one received file against what its sender stated and what the receiver's own compile of the
 * source gives. An object is found by its stated position, never by the nearest one.
 */
export function receive(reference: Sheet, sender: unknown, dxf: string, reading: Reading = readTags(dxf)) {
  const findings: Finding[] = [];
  const say = (what: Finding["what"], subject: string, detail: string) => findings.push({ what, subject, detail });
  const receivedSha256 = sha256(dxf);
  const stale = recordDiffers(reference, sender);
  if (stale.length) say("stale record", stale.join("; "), "the record does not state what this source exports");
  if (receivedSha256 !== reference.origin.dxfSha256) {
    say(
      "not the original",
      "dxfSha256",
      `received ${receivedSha256}, the source exports ${reference.origin.dxfSha256}`,
    );
  }
  for (const problem of reading.problems) say("cannot read", "DXF", problem);
  if (reading.insunits !== 4) say("wrong units", "$INSUNITS", `${reading.insunits}, millimetres are 4`);

  const doors = reference.doors.map((fact) => {
    const here = reading.doors.filter((row) => same(row.at, fact.at));
    const [row] = here;
    const want = handing(fact);
    if (here.length === 0) say("door missing", path(fact.key), `no door block at ${fact.at.join(",")}`);
    else if (here.length > 1)
      say("door ambiguous", path(fact.key), `${here.length} door blocks at ${fact.at.join(",")}`);
    else {
      if (row!.scale[0] !== 1 || row!.scale[1] !== 1) {
        say(
          "door scaled",
          path(fact.key),
          `the block is scaled ${row!.scale.join(" by ")}: its drawn size is not its own`,
        );
      }
      if (!close(row!.swingRadius, fact.width) || !close(row!.wallGap, fact.width)) {
        say(
          "door width",
          path(fact.key),
          `swing ${row!.swingRadius} mm, wall gap ${row!.wallGap} mm, source ${fact.width} mm`,
        );
      } else if (!row!.hinge || !row!.openTip || !same(row!.hinge, want.hinge) || !same(row!.openTip, want.openTip)) {
        say(
          "door hinge or swing",
          path(fact.key),
          `the block hangs the leaf at ${row!.hinge} and opens it to ${row!.openTip}; hinge ${fact.hinge}, swing ${fact.swing} put them at ${want.hinge} and ${want.openTip}`,
        );
      }
      if (row!.layer !== "A-DOOR") say("door not on door layer", path(fact.key), row!.layer);
    }
    return {
      key: fact.key,
      at: fact.at,
      expected: fact.width,
      block: row?.block ?? null,
      swingRadius: row?.swingRadius ?? null,
      wallGap: row?.wallGap ?? null,
      hinge: row?.hinge ?? null,
      openTip: row?.openTip ?? null,
      error: here.length === 1 && row!.wallGap !== null ? Math.abs(row!.wallGap - fact.width) : null,
    };
  });
  for (const row of reading.doors) {
    if (!reference.doors.some((fact) => same(row.at, fact.at))) {
      say("door unexpected", row.block, `at ${row.at.join(",")}, where the source has no door`);
    }
  }
  for (const layer of ["A-WALL-EXTR", "A-WALL-INTR"]) {
    if (!reading.walls[layer]) say("wall layer missing", layer, "no wall line on it");
  }
  const loops = reference.rooms.map((fact) => {
    const named = reading.loops.filter((row) => row.id === fact.key.id);
    const [row] = named;
    // The source states areas to two decimal places, so the measured ring is compared at two.
    const area = row ? Math.round(row.area_m2 * 100) / 100 : null;
    if (named.length === 0) say("loop missing", path(fact.key), "no closed outline carries this room's id");
    else if (named.length > 1) say("loop ambiguous", path(fact.key), `${named.length} outlines carry this id`);
    else if (!row!.closed) say("loop open", path(fact.key), "the outline is not closed");
    else {
      if (row!.layer !== "A-AREA")
        say("loop on another layer", path(fact.key), `${row!.layer}, room loops are on A-AREA`);
      if (row!.label !== fact.label)
        say("loop label", path(fact.key), `"${row!.label}", the source says "${fact.label}"`);
      if (!sameRing(row!.ring, fact.ring) || area !== fact.area_m2) {
        say(
          "loop of another storey",
          path(fact.key),
          `${area} m² round other corners; this storey's centrelines enclose ${fact.area_m2} m²`,
        );
      }
    }
    return { key: fact.key, label: fact.label, expected_m2: fact.area_m2, measured_m2: area };
  });
  for (const row of reading.loops) {
    if (!reference.rooms.some((fact) => fact.key.id === row.id)) say("loop unexpected", row.id || "(no id)", row.layer);
  }
  // The printed net figure is a second statement, checked on its own: a right loop cannot vouch for it.
  const remaining = reading.texts.map(([, text]) => text);
  for (const fact of reference.rooms) {
    for (const text of [fact.label, fact.netText]) {
      const at = remaining.indexOf(text);
      if (at < 0) say("text missing", path(fact.key), `"${text}" is not on A-ANNO-TEXT`);
      else remaining.splice(at, 1);
    }
  }
  return { level: reference.origin.level, receivedSha256, units: reading.insunits, doors, loops, findings };
}

const HANDLES = new Set([5, 105, 330, 340, 360]);
const signature = (record: DxfRecord) =>
  [record.type, ...record.pairs.filter(([code]) => !HANDLES.has(code)).map(([code, value]) => `${code}=${value}`)].join(
    "|",
  );

/** The model-space entities that are in one file and not in the other, handles left out. */
export function entityDiff(before: string, after: string) {
  const entities = (dxf: string) => dxfRecords(dxfSection(dxfPairs(dxf), "ENTITIES"));
  const removed = entities(before);
  const added: DxfRecord[] = [];
  const left = removed.map(signature);
  for (const record of entities(after)) {
    const at = left.indexOf(signature(record));
    if (at < 0) added.push(record);
    else {
      left.splice(at, 1);
      removed.splice(at, 1);
    }
  }
  return { removed, added };
}

/** Every point a record holds under one pair of group codes, in file order. */
function points(record: DxfRecord, x: number, y: number): Point[] {
  const ys = record.pairs.filter(([code]) => code === y);
  return record.pairs.filter(([code]) => code === x).map(([, value], i): Point => [Number(value), Number(ys[i]?.[1])]);
}

export interface Change {
  level: number;
  id: string;
  from: number;
  to: number;
}

/**
 * Whether the two sources differ as the record says: that one door, from that width to that width,
 * and in nothing else a sheet states. A door re-hung in the same edit is a second change.
 */
export function changeAsRecorded(stated: unknown, before: readonly Sheet[], after: readonly Sheet[]): string[] {
  const c = stated as Partial<Change> | null;
  if (!c || ![c.level, c.from, c.to].every((n) => typeof n === "number") || typeof c.id !== "string") {
    return ["the record states no change of the form { level, id, from, to }"];
  }
  const out: string[] = [];
  const bare = (fact: DoorFact | RoomFact) => ({ ...fact, key: { ...fact.key, sourceSha256: "" } });
  if (before.length !== after.length) out.push(`${before.length} storeys before, ${after.length} after`);
  let seen = false;
  for (const [i, sheet] of before.entries()) {
    const next = after[i];
    if (!next) continue;
    for (const list of ["doors", "rooms"] as const) {
      if (sheet[list].length !== next[list].length) out.push(`L${sheet.origin.level}: the number of ${list} changed`);
      for (const [k, fact] of sheet[list].entries()) {
        const now = next[list][k];
        if (!now) continue;
        const target = list === "doors" && sheet.origin.level === c.level && fact.key.id === c.id;
        if (!target) {
          if (!isDeepStrictEqual(bare(fact), bare(now)))
            out.push(`${path(fact.key)} changed, and the record does not say so`);
          continue;
        }
        seen = true;
        const [was, is] = [fact as DoorFact, now as DoorFact];
        if (was.width !== c.from || is.width !== c.to) {
          out.push(`${path(fact.key)} goes from ${was.width} to ${is.width}, the record says ${c.from} to ${c.to}`);
        }
        if (!isDeepStrictEqual({ ...bare(was), width: 0 }, { ...bare(is), width: 0 })) {
          out.push(
            `${path(fact.key)} changed in more than its width: hinge ${was.hinge} to ${is.hinge}, swing ${was.swing} to ${is.swing}, at ${was.at} to ${is.at}`,
          );
        }
      }
    }
  }
  if (!seen) out.push(`the source has no door ${c.id} on level ${c.level}`);
  return out;
}

/**
 * Sort every changed entity under the one thing that moved it. A door 100 mm wider moves its own block,
 * the two wall ends at its opening, and the tag and schedule cell that print its width. An entity that
 * fits none of these is `unexplained`, and the comparison fails. A block is compared by what it draws:
 * the same INSERT can stand for a re-hung door.
 */
export function explainChange(before: string, after: string, door: DoorFact, widened: number) {
  const { removed, added } = entityDiff(before, after);
  const classes = { door: 0, wallEnds: 0, wallHatch: 0, tag: 0, scheduleCell: 0 };
  const unexplained: string[] = [];
  const header = (dxf: string, name: string) => {
    const pairs = dxfSection(dxfPairs(dxf), "HEADER");
    const at = pairs.findIndex(([code, value]) => code === 9 && value === name);
    return at < 0 ? [] : pairs.slice(at + 1, at + 3).map(([, value]) => Number(value));
  };
  // Both files must state their extents, and state the same ones.
  const frame = ["$EXTMIN", "$EXTMAX"].every((name) => {
    const was = header(before, name);
    return was.length === 2 && was.every(Number.isFinite) && isDeepStrictEqual(was, header(after, name));
  });
  // The door's tag: the text that starts with its mark, and the box drawn round that text.
  const tagText = (records: DxfRecord[]) =>
    records.filter((r) => r.type === "TEXT" && /^D\d+ \d+$/.test(groupOf(r, 1) ?? ""));
  const boxed = (records: DxfRecord[], tag: DxfRecord | undefined) => {
    if (!tag) return [];
    const [x, y] = [Number(groupOf(tag, 11)), Number(groupOf(tag, 21))];
    const lines = records.filter((r) => r.type === "LINE" && groupOf(r, 8) === "A-ANNO");
    const ends = lines.flatMap((r) => [...points(r, 10, 20), ...points(r, 11, 21)]);
    const inside =
      lines.length === 4 &&
      Math.min(...ends.map((p) => p[0])) < x &&
      x < Math.max(...ends.map((p) => p[0])) &&
      Math.min(...ends.map((p) => p[1])) < y &&
      y < Math.max(...ends.map((p) => p[1]));
    return inside ? lines : [];
  };
  for (const [side, width] of [
    [removed, door.width],
    [added, widened],
  ] as const) {
    const [tag] = tagText(side);
    const mark = tag ? (groupOf(tag, 1) ?? "").split(" ")[0] : undefined;
    const box = boxed(side, tag);
    for (const record of side) {
      const layer = groupOf(record, 8);
      const held = [...points(record, 10, 20), ...points(record, 11, 21)];
      // A wall entity belongs to this door when every vertex it holds is on the wall's own band.
      const onWall =
        layer?.startsWith("A-WALL") && held.length > 0 && held.every((p) => Math.abs(p[0] - door.at[0]) <= 100);
      if (record.type === "INSERT" && same([Number(groupOf(record, 10)), Number(groupOf(record, 20))], door.at))
        classes.door++;
      else if (record.type === "LINE" && onWall) classes.wallEnds++;
      else if (record.type === "HATCH" && layer?.startsWith("A-WALL")) classes.wallHatch++;
      else if (record === tag || box.includes(record)) classes.tag++;
      else if (record.type === "TEXT" && groupOf(record, 1) === String(width) && mark !== undefined)
        classes.scheduleCell++;
      else unexplained.push(signature(record).slice(0, 160));
    }
  }
  // The proof for the wall: move the old opening's two ends out to the new width and the old wall
  // lines and hatch become the new ones exactly. Nothing else on the wall layers may differ.
  const insert = removed.find((r) => r.type === "INSERT");
  const axis = insert && Math.abs(QUARTER[Number(groupOf(insert, 50) ?? 0)]?.[0] ?? 0) === 1 ? 0 : 1;
  const centre = door.at[axis]!;
  const moved = new Map(
    [-1, 1].map((side) => [String(centre + (side * door.width) / 2), String(centre + (side * widened) / 2)]),
  );
  const onAxis = (code: number) => (axis === 0 ? code === 10 || code === 11 : code === 20 || code === 21);
  const wall = (records: DxfRecord[]) => records.filter((r) => groupOf(r, 8)?.startsWith("A-WALL"));
  const shifted = wall(removed).map((r) =>
    signature({
      ...r,
      pairs: r.pairs.map(([code, value]) => [code, onAxis(code) ? (moved.get(value) ?? value) : value]),
    }),
  );
  const wallEndsMoved = isDeepStrictEqual([...shifted].sort(), wall(added).map(signature).sort());
  // The blocks. A name both files define must draw the same thing in both, and the target's block
  // must hang and open the leaf the way it did: the INSERT alone would not show a re-hung door.
  const [was, now] = [blocksOf(before), blocksOf(after)];
  const drawn = (records: DxfRecord[] | undefined) => records?.map(signature);
  const redefinedBlocks = [...now.keys()].filter(
    (name) => was.has(name) && !isDeepStrictEqual(drawn(was.get(name)), drawn(now.get(name))),
  );
  const doorAt = (reading: Reading) => reading.doors.filter((row) => same(row.at, door.at));
  const [old, wide] = [doorAt(readTags(before)), doorAt(readTags(after))];
  const side = (row: DoorRow | undefined) =>
    row?.hinge && row.openTip ? [Math.sign(row.hinge[0]), Math.sign(row.openTip[1])] : null;
  const handingKept =
    old.length === 1 && wide.length === 1 && side(old[0]) !== null && isDeepStrictEqual(side(old[0]), side(wide[0]));
  return {
    removed: removed.length,
    added: added.length,
    classes,
    unexplained,
    wallEndsMoved,
    redefinedBlocks,
    handingKept,
    frameUnchanged: frame,
    ok:
      unexplained.length === 0 &&
      frame &&
      wallEndsMoved &&
      handingKept &&
      redefinedBlocks.length === 0 &&
      classes.door === 2 &&
      removed.length === added.length,
  };
}

/** Rewrite model space one entity at a time, every other line of the file kept as it is. */
export function editEntities(dxf: string, edit: (record: DxfRecord) => DxfRecord | null): string {
  const lines = dxf.split("\n");
  const start = lines.findIndex((line, i) => line === "ENTITIES" && lines[i - 1] === "2") + 1;
  let end = start;
  while (end < lines.length && !(lines[end] === "0" && lines[end + 1] === "ENDSEC")) end += 2;
  if (start === 0 || end >= lines.length) throw new Error("the DXF has no complete ENTITIES section");
  const body = dxfRecords(dxfPairs(lines.slice(start, end).join("\n") + "\n")).flatMap((record) => {
    const row = edit(record);
    return row ? ["0", row.type, ...row.pairs.flatMap(([code, value]) => [String(code), value])] : [];
  });
  return [...lines.slice(0, start), ...body, ...lines.slice(end)].join("\n");
}

const isLoop = (id: string) => (r: DxfRecord) =>
  r.type === "LWPOLYLINE" && r.pairs.some(([code, value]) => code === 1000 && value.includes(`"${id}"`));

/** The faults the check must catch, each planted in the changed storey's file. `other` is the other storey's. */
export const FAULTS: Record<string, (dxf: string, other: string) => string> = {
  /** The wider block stands at the other 900 mm door of the same wall. */
  "widened the wrong one of two equal doors": (dxf) => {
    const swap: Record<string, string> = {
      [`DOOR-HINGED-${CHANGE.to}`]: `DOOR-HINGED-${CHANGE.from}`,
      [`DOOR-HINGED-${CHANGE.from}`]: `DOOR-HINGED-${CHANGE.to}`,
    };
    return editEntities(dxf, (r) =>
      r.type === "INSERT" && groupOf(r, 50) === "270"
        ? { ...r, pairs: r.pairs.map(([code, value]) => [code, code === 2 ? (swap[value] ?? value) : value]) }
        : r,
    );
  },
  "one room loop deleted": (dxf) => editEntities(dxf, (r) => (isLoop("study")(r) ? null : r)),
  "units stated as centimetres": (dxf) => dxf.replace("$INSUNITS\n70\n4\n", "$INSUNITS\n70\n5\n"),
  /** The other storey's room of the same id and name, in place of this storey's. */
  "the other storey's room of the same name": (dxf, other) => {
    const theirs = dxfRecords(dxfSection(dxfPairs(other), "ENTITIES")).find(isLoop("study"))!;
    const handles = (r: DxfRecord) => r.pairs.filter(([code]) => HANDLES.has(code));
    return editEntities(dxf, (r) =>
      isLoop("study")(r) ? { ...r, pairs: [...handles(r), ...theirs.pairs.filter(([code]) => !HANDLES.has(code))] } : r,
    );
  },
};

export interface Probe {
  reading?: Reading;
  /** Set instead of a reading when ezdxf could not open the file. */
  error?: string;
  edits?: Record<string, string>;
  writeBack?: { bytes: string; reading: string };
}
export type SecondReader = (files: Record<string, string>) => { version: string; probes: Record<string, Probe> };

/** The second reader, and what it can save. `python` needs ezdxf (e2e/requirements.txt). */
export const secondReader =
  (python: string): SecondReader =>
  (files) => {
    const script = fileURLToPath(new URL("./door_change.py", import.meta.url));
    const run = spawnSync(python, ["-I", script], { input: JSON.stringify(files), encoding: "utf8" });
    if (run.status !== 0) throw new Error(run.stderr || String(run.error ?? "ezdxf reader failed"));
    return JSON.parse(run.stdout);
  };

/** What a DXF of this drawing does not hold, by where the fact stops. Blank means nobody measured. */
export const LIMITS = {
  notInTheOriginal: [
    "the storey's number and name: the file states neither, so the record beside it must",
    "a door's source id and its chain of placed instances: a block name gives the type and width only",
    "which wall a door stands in: the block and the wall lines are separate objects",
    "a room's uses, and which doors lead to it",
    "the automatic dimension rules: the file holds each dimension, not what made it",
  ],
  lostByAnAdapter: [
    "an ezdxf save: the bytes and SHA-256 change, so a saved copy is never the original",
    "a copied Scene handed to toDxf: dimensions, blocks and room loops (README.md, the table of four transfers)",
  ],
  readerCannot: [
    "the group-code reader: read only, straight room loops only, quarter-turn doors only",
    "ezdxf: reads and saves; does not regenerate a dimension or re-cut a wall when a door changes",
    "both: no font metrics, glyph shapes or plotted output",
  ],
  redrawToRepeatTheChangeInCad: [
    "swap the door block for the wider one, or draw it",
    "move both wall ends at the opening and re-cut the wall hatch",
    "retype the door's tag and the schedule's width cell",
  ],
  /** Left blank on purpose: no CAD program and no plotter was run. */
  notMeasured: { autocad: null, odaFileConverter: null, otherCad: null, plottedSheet: null },
};

const NAMES = { before: "before", after: "after" } as const;
const fileOf = (version: string, level: number) => `${version}.L${level}.dxf`;

/** Write the handoff: both sources, each storey's DXF of each, and the sender's record. */
export function send(folder: string) {
  mkdirSync(folder, { recursive: true });
  const texts = { before: source, after: revise(source) };
  const record: Record<string, Sheet[]> = {};
  for (const version of Object.values(NAMES)) {
    const { sheets, files } = issue(texts[version]);
    writeFileSync(join(folder, `${version}.arch`), texts[version]);
    for (const [i, sheet] of sheets.entries())
      writeFileSync(join(folder, fileOf(version, sheet.origin.level as number)), files[i]!);
    record[version] = sheets;
  }
  writeFileSync(join(folder, "record.json"), JSON.stringify({ change: CHANGE, ...record }, null, 2) + "\n");
}

const EDITS = { doors: "insert x +1", loops: "vertex x +1", texts: "text value" };

/**
 * Check a handoff folder from its files alone. `second` adds the second reader when given. A file that
 * is missing, cut short or not what this example reads becomes a finding, never a stack trace.
 */
export function check(folder: string, second?: SecondReader) {
  const folderFindings: (Finding & { file: string })[] = [];
  const say = (file: string, what: Finding["what"], subject: string, detail: string) =>
    folderFindings.push({ file, what, subject, detail });
  const read = (name: string): string | undefined => {
    try {
      return readFileSync(join(folder, name), "utf8");
    } catch {
      say(name, "file missing", name, "the handoff folder does not hold it");
      return undefined;
    }
  };
  let record: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(read("record.json") ?? "null");
    if (typeof parsed === "object" && parsed !== null) record = parsed as Record<string, unknown>;
    else say("record.json", "stale record", "record.json", "it holds no record");
  } catch {
    say("record.json", "cannot read", "record.json", "it is not JSON");
  }
  // The receiver compiles the source it was sent: its own export is the reference, not the sender's word.
  const reference: Record<string, Sheet[]> = {};
  for (const version of Object.values(NAMES)) {
    const text = read(`${version}.arch`);
    if (text === undefined) continue;
    try {
      reference[version] = issue(text).sheets;
    } catch (e) {
      say(
        `${version}.arch`,
        "cannot read",
        `${version}.arch`,
        `it does not compile to storeys: ${(e as Error).message.slice(0, 200)}`,
      );
    }
  }
  const received: Record<string, string> = {};
  const storeys = [];
  for (const version of Object.values(NAMES)) {
    const stated = Array.isArray(record[version]) ? (record[version] as unknown[]) : [];
    for (const [i, sheet] of (reference[version] ?? []).entries()) {
      const name = fileOf(version, sheet.origin.level as number);
      const dxf = read(name);
      if (dxf === undefined) continue;
      received[name] = dxf;
      storeys.push({ file: name, ...receive(sheet, stated[i], dxf) });
    }
  }
  const { before, after } = reference;
  const change = record.change as Change | undefined;
  let comparison:
    | (ReturnType<typeof explainChange> & { untouched: { level: number; byteIdentical: boolean }[] })
    | null = null;
  if (before && after) {
    const wrong = changeAsRecorded(change, before, after);
    for (const detail of wrong) say("record.json", "change not as recorded", "change", detail);
    const target = before.find((s) => s.origin.level === change?.level)?.doors.find((d) => d.key.id === change?.id);
    const [was, now] = [received[fileOf("before", change?.level ?? 0)], received[fileOf("after", change?.level ?? 0)]];
    if (target && was !== undefined && now !== undefined && change) {
      comparison = {
        ...explainChange(was, now, target, change.to),
        untouched: after
          .filter((s) => s.origin.level !== change.level)
          .map((s) => ({
            level: s.origin.level as number,
            byteIdentical:
              received[fileOf("before", s.origin.level as number)] !== undefined &&
              received[fileOf("before", s.origin.level as number)] ===
                received[fileOf("after", s.origin.level as number)],
          })),
      };
    }
  }
  const readers = ["DXF group codes (Node " + process.version + ")"];
  let capability: Record<string, Pick<Probe, "edits" | "writeBack">> | "second reader not run" =
    "second reader not run";
  if (second) {
    const { version, probes } = second(received);
    readers.push("ezdxf " + version);
    capability = {};
    for (const [name, dxf] of Object.entries(received)) {
      const probe = probes[name] ?? { error: "no answer for this file" };
      const first = readTags(dxf);
      if (probe.error !== undefined) {
        // Both readers refusing the same file is agreement; one opening what the other cannot is not.
        if (first.problems.length === 0)
          say(name, "readers disagree", "ezdxf", `ezdxf cannot open it: ${probe.error.slice(0, 200)}`);
        continue;
      }
      if (!isDeepStrictEqual(probe.reading, first))
        say(name, "readers disagree", "ezdxf", "the two readers took different facts from the file");
      capability[name] = { edits: probe.edits, writeBack: probe.writeBack };
      if (!isDeepStrictEqual(probe.edits, EDITS))
        say(name, "second reader cannot save", "edits", JSON.stringify(probe.edits));
      if (probe.writeBack?.reading !== "preserved")
        say(name, "second reader cannot save", "writeBack", JSON.stringify(probe.writeBack));
    }
  }
  const ok =
    folderFindings.length === 0 &&
    storeys.length === 4 &&
    storeys.every((s) => s.findings.length === 0) &&
    comparison?.ok === true &&
    comparison.untouched.every((u) => u.byteIdentical);
  return {
    ok,
    change: change ?? null,
    tolerance_mm: TOLERANCE_MM,
    readers,
    findings: folderFindings,
    storeys,
    comparison,
    capability,
    limits: LIMITS,
  };
}

if (isDirectRun(import.meta.url)) {
  const [, , mode, folder] = process.argv;
  if ((mode !== "--send" && mode !== "--receive") || !folder) {
    throw new Error("door-change.ts --send <folder> | --receive <folder>");
  }
  if (mode === "--send") send(folder);
  else {
    const report = check(folder, secondReader(process.env.ARCHLANG_DXF_PYTHON ?? "python3"));
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
  }
}
