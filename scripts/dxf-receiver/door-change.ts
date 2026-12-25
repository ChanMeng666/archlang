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
        .map((o) => ({ key: key("door", o.id!), at: [o.x!, 0 - o.y!], width: o.width })),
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

type DoorRow = [
  layer: string,
  block: string,
  x: number,
  y: number,
  rotation: number,
  defined: boolean,
  swingRadius: number | null,
  wallGap: number | null,
];
type LoopRow = [layer: string, id: string, label: string, closed: boolean, ring: Point[], area_m2: number];
/** What a reader takes from model space, before any repair, explosion or save. */
export interface Reading {
  insunits: number | null;
  doors: DoorRow[];
  /** Straight wall lines per `A-WALL*` layer. */
  walls: Record<string, number>;
  loops: LoopRow[];
  texts: [layer: string, text: string][];
}

/** A TEXT value as written, with `\U+XXXX` turned back into its character. */
export const decoded = (text: string) =>
  text.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));

const QUARTER: Record<number, Point> = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] };

/** The first reader: ASCII group codes, read by this repository's own test helper. */
export function readTags(dxf: string): Reading {
  const pairs = dxfPairs(dxf.replaceAll("\r\n", "\n"));
  const header = dxfSection(pairs, "HEADER");
  const unit = header[header.findIndex(([code, value]) => code === 9 && value === "$INSUNITS") + 1];
  const swing = new Map<string, number | null>();
  let block: string | undefined;
  for (const record of dxfRecords(dxfSection(pairs, "BLOCKS"))) {
    if (record.type === "BLOCK") block = groupOf(record, 2);
    else if (record.type === "ENDBLK") block = undefined;
    else if (block !== undefined) {
      const radius = record.type === "ARC" ? Number(groupOf(record, 40)) : null;
      if (!swing.has(block) || swing.get(block) === null) swing.set(block, radius);
    }
  }
  const model = dxfRecords(dxfSection(pairs, "ENTITIES")).filter((r) => Number(groupOf(r, 67) ?? 0) === 0);
  const layerOf = (record: DxfRecord) => groupOf(record, 8) ?? "0";
  const num = (record: DxfRecord, code: number) => Number(groupOf(record, code) ?? 0);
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
  };
  for (const record of model) {
    const layer = layerOf(record);
    const name = groupOf(record, 2) ?? "";
    if (record.type === "LINE" && layer.startsWith("A-WALL")) reading.walls[layer] = (reading.walls[layer] ?? 0) + 1;
    if (record.type === "INSERT" && name.startsWith("DOOR-")) {
      const at: Point = [num(record, 10), num(record, 20)];
      const rotation = num(record, 50);
      reading.doors.push([
        layer,
        name,
        ...at,
        rotation,
        swing.has(name),
        swing.get(name) ?? null,
        wallGap(wallLines, at, rotation),
      ]);
    }
    if (record.type === "LWPOLYLINE") {
      const values = (code: number) => record.pairs.filter(([c]) => c === code).map(([, v]) => v);
      if (values(42).some(Number)) throw new Error("Curved room loop outside the straight-edge example");
      const ys = values(20).map(Number);
      const ring = values(10).map((x, i): Point => [Number(x), ys[i]!]);
      const data = groupOf(record, 1001) === "ARCHLANG" ? values(1000).join("") : "";
      const [id, label] = data ? JSON.parse(data) : ["", ""];
      reading.loops.push([layer, id, label, Boolean(num(record, 70) & 1), ring, shoelace(ring) / 1e6]);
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
 * The clear gap in the wall at a door: the distance between the two wall lines that cross the wall's
 * axis either side of the insertion point. Measured from the wall, never from the block's name.
 */
export function wallGap(lines: readonly [Point, Point][], at: Point, rotation: number): number | null {
  const along = QUARTER[rotation];
  if (!along) throw new Error("Door rotation outside the quarter-turn example");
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
    | "wrong units"
    | "door missing"
    | "door ambiguous"
    | "door width"
    | "door not on door layer"
    | "door unexpected"
    | "wall layer missing"
    | "loop missing"
    | "loop ambiguous"
    | "loop open"
    | "loop of another storey"
    | "loop unexpected"
    | "text missing";
  subject: string;
  detail: string;
}

const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
const close = (a: number | null, b: number) => a !== null && Math.abs(a - b) <= TOLERANCE_MM;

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

/**
 * Check one received file against what its sender stated and what the receiver's own compile of the
 * source gives. An object is found by its stated position, never by the nearest one.
 */
export function receive(reference: Sheet, sender: Sheet, dxf: string, reading: Reading = readTags(dxf)) {
  const findings: Finding[] = [];
  const say = (what: Finding["what"], subject: string, detail: string) => findings.push({ what, subject, detail });
  const receivedSha256 = sha256(dxf);
  const stale = (Object.keys(reference.origin) as (keyof Origin)[]).filter(
    (field) => !isDeepStrictEqual(reference.origin[field], sender.origin[field]),
  );
  if (stale.length)
    say("stale record", stale.join(", "), "the record was written for another source, storey or export");
  if (receivedSha256 !== reference.origin.dxfSha256) {
    say(
      "not the original",
      "dxfSha256",
      `received ${receivedSha256}, the source exports ${reference.origin.dxfSha256}`,
    );
  }
  if (reading.insunits !== 4) say("wrong units", "$INSUNITS", `${reading.insunits}, millimetres are 4`);

  const doors = reference.doors.map((fact) => {
    const here = reading.doors.filter((row) => same([row[2], row[3]], fact.at));
    const [row] = here;
    if (here.length === 0) say("door missing", path(fact.key), `no door block at ${fact.at.join(",")}`);
    else if (here.length > 1)
      say("door ambiguous", path(fact.key), `${here.length} door blocks at ${fact.at.join(",")}`);
    else if (!close(row![6], fact.width) || !close(row![7], fact.width)) {
      say("door width", path(fact.key), `swing ${row![6]} mm, wall gap ${row![7]} mm, source ${fact.width} mm`);
    } else if (row![0] !== "A-DOOR") say("door not on door layer", path(fact.key), row![0]);
    return {
      key: fact.key,
      at: fact.at,
      expected: fact.width,
      block: row?.[1] ?? null,
      swingRadius: row?.[6] ?? null,
      wallGap: row?.[7] ?? null,
      error: here.length === 1 && row![7] !== null ? Math.abs(row![7] - fact.width) : null,
    };
  });
  for (const row of reading.doors) {
    if (!reference.doors.some((fact) => same([row[2], row[3]], fact.at))) {
      say("door unexpected", row[1], `at ${row[2]},${row[3]}, where the source has no door`);
    }
  }
  for (const layer of ["A-WALL-EXTR", "A-WALL-INTR"]) {
    if (!reading.walls[layer]) say("wall layer missing", layer, "no wall line on it");
  }
  const loops = reference.rooms.map((fact) => {
    const named = reading.loops.filter((row) => row[1] === fact.key.id);
    const [row] = named;
    if (named.length === 0) say("loop missing", path(fact.key), "no closed outline carries this room's id");
    else if (named.length > 1) say("loop ambiguous", path(fact.key), `${named.length} outlines carry this id`);
    else if (!row![3]) say("loop open", path(fact.key), "the outline is not closed");
    else if (
      row![0] !== "A-AREA" ||
      row![2] !== fact.label ||
      !sameRing(row![4], fact.ring) ||
      row![5] !== fact.area_m2
    ) {
      say(
        "loop of another storey",
        path(fact.key),
        `${row![2]} ${row![5]} m², this storey's is ${fact.label} ${fact.area_m2} m²`,
      );
    }
    return { key: fact.key, label: fact.label, expected_m2: fact.area_m2, measured_m2: row?.[5] ?? null };
  });
  for (const row of reading.loops) {
    if (!reference.rooms.some((fact) => fact.key.id === row[1])) say("loop unexpected", row[1] || "(no id)", row[0]);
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

/**
 * Sort every changed entity under the one thing that moved it. A door 100 mm wider moves its own block,
 * the two wall ends at its opening, and the tag and schedule cell that print its width. An entity that
 * fits none of these is `unexplained`, and the comparison fails.
 */
export function explainChange(before: string, after: string, door: DoorFact, widened: number) {
  const { removed, added } = entityDiff(before, after);
  const classes = { door: 0, wallEnds: 0, wallHatch: 0, tag: 0, scheduleCell: 0 };
  const unexplained: string[] = [];
  const header = (dxf: string, name: string) => {
    const pairs = dxfSection(dxfPairs(dxf), "HEADER");
    const at = pairs.findIndex(([code, value]) => code === 9 && value === name);
    return pairs.slice(at + 1, at + 3).map(([, value]) => Number(value));
  };
  const frame = ["$EXTMIN", "$EXTMAX"].every((name) => isDeepStrictEqual(header(before, name), header(after, name)));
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
  return {
    removed: removed.length,
    added: added.length,
    classes,
    unexplained,
    wallEndsMoved,
    frameUnchanged: frame,
    ok: unexplained.length === 0 && frame && wallEndsMoved && classes.door === 2 && removed.length === added.length,
  };
}

/** Rewrite model space one entity at a time, every other line of the file kept as it is. */
export function editEntities(dxf: string, edit: (record: DxfRecord) => DxfRecord | null): string {
  const lines = dxf.split("\n");
  const start = lines.findIndex((line, i) => line === "ENTITIES" && lines[i - 1] === "2") + 1;
  let end = start;
  while (!(lines[end] === "0" && lines[end + 1] === "ENDSEC")) end += 2;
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

/** The second reader, and what it can save. `python` needs ezdxf (e2e/requirements.txt). */
export function secondReader(python: string, files: Record<string, string>) {
  const script = fileURLToPath(new URL("./door_change.py", import.meta.url));
  const run = spawnSync(python, ["-I", script], { input: JSON.stringify(files), encoding: "utf8" });
  if (run.status !== 0) throw new Error(run.stderr || String(run.error ?? "ezdxf reader failed"));
  return JSON.parse(run.stdout) as {
    version: string;
    probes: Record<
      string,
      { reading: Reading; edits: Record<string, string>; writeBack: { bytes: string; reading: string } }
    >;
  };
}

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

/** Check a handoff folder from its files alone. `python` adds the second reader when given. */
export function check(folder: string, python?: string) {
  const record = JSON.parse(readFileSync(join(folder, "record.json"), "utf8")) as Record<"before" | "after", Sheet[]>;
  const read = (name: string) => readFileSync(join(folder, name), "utf8");
  const received: Record<string, string> = {};
  const storeys = [];
  let failed = false;
  for (const version of Object.values(NAMES)) {
    // The receiver compiles the source it was sent: its own export is the reference, not the sender's word.
    const reference = issue(read(`${version}.arch`)).sheets;
    for (const [i, sheet] of reference.entries()) {
      const name = fileOf(version, sheet.origin.level as number);
      received[name] = read(name);
      const sender = record[version][i] ?? sheet;
      const report = receive(sheet, sender, received[name]);
      failed ||= report.findings.length > 0;
      storeys.push({ file: name, ...report });
    }
  }
  const level = (version: string, n: number) => received[fileOf(version, n)]!;
  const after = issue(read("after.arch")).sheets;
  const before = issue(read("before.arch")).sheets;
  const target = before.find((s) => s.origin.level === CHANGE.level)!.doors.find((d) => d.key.id === CHANGE.id)!;
  const change = explainChange(level("before", CHANGE.level), level("after", CHANGE.level), target, CHANGE.to);
  const untouched = after
    .filter((s) => s.origin.level !== CHANGE.level)
    .map((s) => ({
      level: s.origin.level,
      byteIdentical: level("before", s.origin.level as number) === level("after", s.origin.level as number),
    }));
  failed ||= !change.ok || untouched.some((u) => !u.byteIdentical);
  const readers = ["DXF group codes (Node " + process.version + ")"];
  let capability: unknown = "second reader not run";
  if (python) {
    const second = secondReader(python, received);
    readers.push("ezdxf " + second.version);
    const disagree = Object.keys(received).filter(
      (name) => !isDeepStrictEqual(second.probes[name]!.reading, readTags(received[name]!)),
    );
    if (disagree.length) throw new Error("ezdxf and group codes disagree on " + disagree.join(", "));
    capability = Object.fromEntries(
      Object.entries(second.probes).map(([name, p]) => [name, { edits: p.edits, writeBack: p.writeBack }]),
    );
  }
  return {
    ok: !failed,
    change: CHANGE,
    tolerance_mm: TOLERANCE_MM,
    readers,
    storeys,
    comparison: { ...change, untouched },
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
    const report = check(folder, process.env.ARCHLANG_DXF_PYTHON ?? "python3");
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
  }
}
