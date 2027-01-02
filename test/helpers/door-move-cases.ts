/**
 * The deliveries `test/dxf-door-move.test.ts` checks, shared with `npm run check:dxf`: CI's test shards have no
 * ezdxf, so the two readers are compared, and the bad files refused by both, in the job that installs it.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Point } from "../../scripts/dxf-receiver/door-change.js";
import {
  appended,
  check,
  draw,
  FAULTS,
  type Finding,
  loose,
  moved,
  ORDER,
  type Order,
  sameDrawn,
  type SecondReader,
  secondReader,
  send,
  source,
  stated,
  type Verdict,
} from "../../scripts/dxf-receiver/door-move.js";
import { sha256 } from "../../scripts/dxf-receiver/receiver.js";

export type Alter = (after: string, before: string) => string;
export interface Case {
  before: string;
  after: string;
  order: Order;
}
export const MAIN: Case = { before: source, after: moved(source), order: ORDER };

/** Send a case, alter the later file (or any), record its new digest as a careful sender would, and check. */
export function receive(
  c: Case = MAIN,
  alter?: Alter,
  options: { file?: string; scale?: number | null; second?: SecondReader; both?: boolean } = {},
) {
  const folder = mkdtempSync(join(tmpdir(), "door-move-"));
  try {
    send(folder, { before: c.before, after: c.after }, c.order);
    const level = c.order.level === null ? "" : `.L${c.order.level}`;
    const names = { before: `before${level}.dxf`, after: options.file ?? `after${level}.dxf` };
    const text = (name: string) => readFileSync(join(folder, name), "utf8");
    const [was, now] = [text(names.before), text(names.after)];
    const record = JSON.parse(text("record.json"));
    const put = (name: string, dxf: string) => {
      writeFileSync(join(folder, name), dxf);
      record.dxfSha256[name] = sha256(dxf);
      if (options.scale !== undefined) record.scale[name] = options.scale;
    };
    if (alter) put(names.after, alter(now, was));
    if (alter && options.both) put(names.before, alter(was, was));
    writeFileSync(join(folder, "record.json"), JSON.stringify(record));
    return check(folder, options.second);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
export const NEW_AT: Point = [5000, -4000];

/** Every length of the file multiplied, as a CAD program does when it converts a unit or a sheet. */
export function resized(dxf: string, by: number, insunits: number): string {
  const lines = dxf.split("\n");
  const from = lines.findIndex((l, i) => l === "BLOCKS" && lines[i - 1] === "2");
  for (let i = from + 1; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i]);
    if ((code >= 10 && code <= 14) || (code >= 20 && code <= 24) || code === 40) {
      lines[i + 1] = String(Math.round(Number(lines[i + 1]) * by * 1e4) / 1e4);
    }
  }
  return lines.join("\n").replace("$INSUNITS\n70\n4\n", `$INSUNITS\n70\n${insunits}\n`);
}

/** The moved door drawn loose, its arc cut into straight pieces. */
export function cut(dxf: string, pieces: number, by = 0, at: Point = NEW_AT): string {
  const body = ["0", "LWPOLYLINE", "5", "FF00", "330", "1F", "100", "AcDbEntity", "8", "A-DOOR"];
  body.push("100", "AcDbPolyline", "90", String(pieces + 1), "70", "0");
  for (let i = 0; i <= pieces; i++) {
    // From straight down (shut) to straight left (open), about the hinge 450 mm above the door's centre.
    const a = ((270 - (90 * i) / pieces) * Math.PI) / 180;
    body.push("10", (at[0] + by + 900 * Math.cos(a)).toFixed(4), "20", (at[1] + 450 + 900 * Math.sin(a)).toFixed(4));
  }
  return appended(loose(dxf, at, { leaf: [0, 0] }), body);
}

export const line = (handle: string, layer: string, a: Point, b: Point) => [
  ...["0", "LINE", "5", handle, "330", "1F", "100", "AcDbEntity", "8", layer, "100", "AcDbLine"],
  ...["10", String(a[0]), "20", String(a[1]), "11", String(b[0]), "21", String(b[1])],
];

/* Other drawings of the same kind of move. */
const wallCase = (points: (d: number) => string, at: (d: number) => string, clause: string, by: Point): Case => {
  const plan = (d: number) => `plan "case" {
  units mm
  dims auto all
  wall id=shell exterior thickness 200 { (-6000,-6000) (9000,-6000) (9000,9000) (-6000,9000) close }
  wall id=p partition thickness 100 { ${points(d)} }
  door id=inside at ${at(d)} width 900 wall p ${clause}
  door id=entry at (0,9000) width 900 wall shell
  window id=east at (9000,0) width 1800 wall shell
}
`;
  return { before: plan(0), after: plan(1), order: { level: null, doors: ["inside"], by } };
};
const placed = (how: string, by: Point): Case => {
  const plan = (x: number, y: number) => `plan "placed" {
  units mm
  dims auto all
  component part() {
    wall id=p partition thickness 100 { (0,0) (3000,0) }
    door id=inside at (1000,0) width 900 wall p hinge right swing in
  }
  place part() as k at (${x},${y}) ${how}
  wall id=shell exterior thickness 200 { (-6000,-6000) (9000,-6000) (9000,9000) (-6000,9000) close }
}
`;
  return { before: plan(0, 0), after: plan(...by), order: { level: null, doors: ["k.inside"], by } };
};
const two = readFileSync("scripts/dxf-receiver/two-storey.arch", "utf8");
const twoAfter = (() => {
  const end = two.indexOf("  level 2 ");
  const ground = two
    .slice(0, end)
    .replace("{ (4000,0) (4000,6000) }", "{ (4500,0) (4500,6000) }")
    .replace("at (0,0) size 4000x6000", "at (0,0) size 4500x6000")
    .replace("at (4000,0) size 5000x6000", "at (4500,0) size 4500x6000")
    .replace("at (4000,1500)", "at (4500,1500)")
    .replace("at (4000,4500)", "at (4500,4500)");
  return ground + two.slice(end);
})();
export const CASES: Record<string, Case> = {
  "a wall across the page": wallCase(
    (d) => `(-3000,${500 * d}) (4000,${500 * d})`,
    (d) => `(0,${500 * d})`,
    "swing in",
    [0, 500],
  ),
  "the same wall written back to front": wallCase(
    (d) => `(4000,${500 * d}) (-3000,${500 * d})`,
    (d) => `(0,${500 * d})`,
    "hinge right swing out",
    [0, 500],
  ),
  "a wall at 45 degrees": wallCase(
    (d) => `(${-3000 + 400 * d},${-3000 - 300 * d}) (${3000 + 400 * d},${3000 - 300 * d})`,
    (d) => `(${400 * d},${-300 * d})`,
    "hinge right swing in",
    [400, -300],
  ),
  "a wall at 30.1 degrees": wallCase(
    (d) => `(0,${500 * d}) (4326,${2508 + 500 * d})`,
    (d) => `(2163,${1254 + 500 * d})`,
    "hinge left swing out",
    [0, 500],
  ),
  "a move of less than the wall is thick": wallCase(
    (d) => `(${60 * d},-3000) (${60 * d},4000)`,
    (d) => `(${60 * d},0)`,
    "",
    [60, 0],
  ),
  "a move of exactly the wall's thickness": wallCase(
    (d) => `(${100 * d},-3000) (${100 * d},4000)`,
    (d) => `(${100 * d},0)`,
    "",
    [100, 0],
  ),
  "a door slid along a wall that stays": wallCase(
    () => "(0,-3000) (0,4000)",
    (d) => `(0,${1200 * d})`,
    "swing out",
    [0, 1200],
  ),
  "a placed component": placed("", [0, 500]),
  "a mirrored component": placed("mirror x", [0, 500]),
  "a turned component": placed("rotate 90", [500, 0]),
  "two doors of one storey of two": {
    before: two,
    after: twoAfter,
    order: { level: 1, doors: ["inner", "back"], by: [500, 0] },
  },
};

const entity = (type: string, handle: string, layer: string, marker: string) => [
  ...["0", type, "5", handle, "330", "1F", "100", "AcDbEntity", "8", layer, "100", marker],
];
export const arcOn = (layer: string, at: Point, from = 180, to = 270, radius = 900, handle = "FF50") => [
  ...[...entity("ARC", handle, layer, "AcDbCircle"), "10", String(at[0]), "20", String(at[1]), "40", String(radius)],
  ...["100", "AcDbArc", "50", String(from), "51", String(to)],
];
export const polylineOn = (layer: string, points: readonly Point[], flags = 0, bulge?: number) => [
  ...[...entity("LWPOLYLINE", "FF51", layer, "AcDbPolyline"), "90", String(points.length), "70", String(flags)],
  ...points.flatMap(([x, y], i) => [
    ...["10", x.toFixed(4), "20", y.toFixed(4)],
    ...(bulge !== undefined && i === 0 ? ["42", String(bulge)] : []),
  ]),
];
/** Points on the swing arc of `inside` with its hinge at `hinge`, from the far edge to the open leaf. */
export const swingPoints = (hinge: Point, pieces: number): Point[] =>
  Array.from({ length: pieces + 1 }, (_, i) => {
    const a = ((270 - (90 * i) / pieces) * Math.PI) / 180;
    return [hinge[0] + 900 * Math.cos(a), hinge[1] + 900 * Math.sin(a)];
  });
export const linesOn = (layer: string, points: readonly Point[]) =>
  points
    .slice(1)
    .flatMap((p, i) =>
      line(
        (0xfe00 + i).toString(16).toUpperCase(),
        layer,
        points[i]!.map((n) => Number(n.toFixed(4))) as Point,
        p.map((n) => Number(n.toFixed(4))) as Point,
      ),
    );
/** Where the door's hinge was, and where it is. */
export const OLD_HINGE: Point = [4500, -3550];
export const NEW_HINGE: Point = [5000, -3550];
const extra =
  (body: readonly string[]): Alter =>
  (dxf) =>
    appended(dxf, body);

export interface Bad {
  alter: Alter;
  verdict: Verdict;
  /** One finding it must hold. */
  what: Finding["what"];
  /** And the entity that finding names. */
  entity?: string;
  scale?: number;
}
/** Files to refuse: the right delivery with one thing wrong, its digest recomputed. */
export const BAD: Record<string, Bad> = {
  ...Object.fromEntries(
    (
      [
        ["only the old swing arc", "arc"],
        ["only the old leaf", "leaf"],
        ["the whole old drawing", "opening edge"],
        ["the same block on another layer", "another layer"],
      ] as const
    ).map(([name, what]): [string, Bad] => [name, { alter: FAULTS[name]!, verdict: "failed", what }]),
  ),
  ...Object.fromEntries(
    ["A-WALL-INTR", "A-WALL-EXTR", "A-GLAZ", "A-ANNO", "TEMP", "0"].map((layer): [string, Bad] => [
      `the old arc kept on ${layer}`,
      { alter: extra(arcOn(layer, OLD_HINGE)), verdict: "failed", what: "left behind", entity: `ARC FF50 on ${layer}` },
    ]),
  ),
  ...Object.fromEntries(
    ["A-WALL-INTR", "A-GLAZ", "TEMP"].map((layer): [string, Bad] => [
      `the old arc kept on ${layer} as a polyline`,
      {
        alter: extra(polylineOn(layer, swingPoints(OLD_HINGE, 16))),
        verdict: "failed",
        what: "left behind",
        entity: `LWPOLYLINE FF51 on ${layer}`,
      },
    ]),
  ),
  "the old arc kept as one curved polyline": {
    // From the far edge clockwise to the open leaf: a quarter turn, so the bulge is tan(22.5 degrees).
    alter: extra(polylineOn("TEMP", swingPoints(OLD_HINGE, 1), 0, 0 - Math.tan(Math.PI / 8))),
    verdict: "failed",
    what: "left behind",
    entity: "LWPOLYLINE FF51 on TEMP",
  },
  "the old arc kept as loose lines": {
    alter: extra(linesOn("TEMP", swingPoints(OLD_HINGE, 16))),
    verdict: "failed",
    what: "left behind",
    entity: "LINE FE00 on TEMP",
  },
  "part of the old arc kept": {
    alter: extra(arcOn("TEMP", OLD_HINGE, 200, 250)),
    verdict: "failed",
    what: "left behind",
    entity: "ARC FF50 on TEMP",
  },
  "the old leaf kept as a closed polyline": {
    alter: extra(polylineOn("TEMP", [OLD_HINGE, [3600, -3550], [3600, -3600], [4500, -3600]], 1)),
    verdict: "failed",
    what: "left behind",
    entity: "LWPOLYLINE FF51 on TEMP",
  },
  "the opening closed along one face": {
    alter: extra(line("FF10", "A-WALL-INTR", [4950, -200], [4950, -7800])),
    verdict: "failed",
    what: "opening closed",
    entity: "LINE FF10 on A-WALL-INTR",
  },
  "the opening closed on a slant": {
    alter: extra(line("FF10", "A-WALL-INTR", [4950, -3550], [5050, -4450])),
    verdict: "failed",
    what: "opening closed",
  },
  "the opening closed by a polyline": {
    alter: extra(
      polylineOn("A-WALL-INTR", [
        [5050, -3550],
        [5050, -4000],
        [5050, -4450],
      ]),
    ),
    verdict: "failed",
    what: "opening closed",
  },
  "the opening closed by a curved wall": {
    alter: extra([
      "0",
      "ARC",
      "5",
      "FF52",
      "330",
      "1F",
      "100",
      "AcDbEntity",
      "8",
      "A-WALL-INTR",
      "100",
      "AcDbCircle",
      "10",
      "15000",
      "20",
      "-4000",
      "40",
      "10000",
      "100",
      "AcDbArc",
      "50",
      "175",
      "51",
      "185",
    ]),
    verdict: "failed",
    what: "opening closed",
    entity: "ARC FF52 on A-WALL-INTR",
  },
  "a part of a wall inside the opening": {
    alter: extra(line("FF10", "A-WALL-INTR", [5050, -3900], [5050, -4100])),
    verdict: "failed",
    what: "opening closed",
  },
  "a sheet at 1:100 in metres": {
    alter: (dxf) => resized(dxf, 1 / 100_000, 6),
    verdict: "undetermined",
    what: "unit or scale",
    scale: 100,
  },
  "the right arc as loose lines": {
    alter: (dxf) => appended(loose(dxf, NEW_AT, { leaf: [0, 0] }), linesOn("A-DOOR", swingPoints(NEW_HINGE, 16))),
    verdict: "undetermined",
    what: "arc",
    entity: "LINE FE0",
  },
  "the old arc as a kind of curve that is not read": {
    alter: extra([
      ...entity("ELLIPSE", "FF20", "TEMP", "AcDbEllipse"),
      "10",
      "4500",
      "20",
      "-3550",
      "11",
      "900",
      "21",
      "0",
      "40",
      "1",
      "41",
      "3.14159",
      "42",
      "4.71239",
    ]),
    verdict: "undetermined",
    what: "cannot read",
  },
  "a spare line with a coordinate that is no number": {
    alter: extra(line("FF10", "TEMP", [Number.NaN, 0], [100, 0])),
    verdict: "undetermined",
    what: "cannot read",
  },
  "a file cut short": {
    alter: (dxf) => dxf.slice(0, dxf.length - 30),
    verdict: "undetermined",
    what: "cannot read",
  },
};

// check:dxf calls readersDiffer first, then asks about each of the same deliveries by filename.
// Reuse only this fixture batch, for the same Python and the exact bytes that reader saw.
let batch:
  | { python: string; version: string; byText: Map<string, ReturnType<SecondReader>["probes"][string]> }
  | undefined;

function fromBatch(read: SecondReader): SecondReader {
  const saved = batch;
  if (!saved || !("python" in read) || read.python !== saved.python) return read;
  return (files) => {
    const probes: ReturnType<SecondReader>["probes"] = {};
    for (const [name, text] of Object.entries(files)) {
      const probe = saved.byText.get(text);
      if (!probe) return read(files);
      probes[name] = probe;
    }
    return { version: saved.version, probes };
  };
}

/** What is wrong with the answer to a bad file, or nothing. */
export function badProblem(bad: Bad, second?: SecondReader): string | null {
  const report = receive(MAIN, bad.alter, {
    ...(bad.scale ? { scale: bad.scale } : {}),
    ...(second ? { second: fromBatch(second) } : {}),
  });
  const hit = report.findings.some(
    (f) => f.what === bad.what && (bad.entity === undefined || (f.entity ?? "").startsWith(bad.entity)),
  );
  const beside = report.findings.filter((f) => f.what === "record" || f.what === "readers disagree");
  if (report.verdict === bad.verdict && hit && beside.length === 0) return null;
  return `${report.verdict}: ${JSON.stringify(report.findings.slice(0, 4))}`;
}

/** Every drawing of this check through both readers. Returns the files they read differently, and how many were compared. */
export function readersDiffer(python: string): { compared: number; differ: string[] } {
  const [before] = stated(MAIN.before);
  const [after] = stated(MAIN.after);
  const files: Record<string, string> = {
    before: before!.dxf,
    after: after!.dxf,
    cut: cut(after!.dxf, 16),
    metres: resized(after!.dxf, 1 / 1000, 6),
    stretched: after!.dxf.replace("-4000\n50\n270\n", "-4000\n41\n2\n50\n270\n"),
    mirrored: after!.dxf.replace("-4000\n50\n270\n", "-4000\n41\n-1\n50\n270\n"),
    arrayed: after!.dxf.replace("-4000\n50\n270\n", "-4000\n70\n3\n50\n270\n"),
    "on layer 0": onLayerZero(after!.dxf),
    "wall outside": appended(after!.dxf, arcOn("A-WALL-INTR", [-4939, -4000], -90, 90, 10000)),
    "wall inside": appended(after!.dxf, arcOn("A-WALL-INTR", [15049, -4000], 93, 273, 10000)),
    "old fitted arc on a spare layer": resized(
      appended(after!.dxf, polylineOn("TEMP", swingPoints(OLD_HINGE, 16))),
      1 / 2000,
      6,
    ),
    "spare circle": appended(after!.dxf, [
      ...entity("CIRCLE", "FF60", "TEMP", "AcDbCircle"),
      "10",
      "4500",
      "20",
      "-3550",
      "40",
      "900",
    ]),
    "numbers that are not finite": appended(after!.dxf, [
      ...line("FF10", "A-DOOR", [Number.NaN, 0], [100, 0]),
      ...line("FF11", "A-DOOR", [0, 0], [100, 0]),
      ...arcOn("TEMP", [0, Number.NaN]),
      ...polylineOn("A-WALL-INTR", [
        [0, 0],
        [Number.NaN, 50],
        [300, 50],
      ]),
    ]),
    "both ways round": appended(after!.dxf, [
      ...polylineOn(
        "TEMP",
        [
          [0, 0],
          [100, 50],
          [300, 50],
        ],
        1,
        0.3,
      ),
      ...polylineOn(
        "A-DOOR",
        [
          [0, 0],
          [100, 50],
        ],
        0,
        -2.5,
      ),
    ]),
  };
  for (const [name, bad] of Object.entries(BAD)) {
    // ezdxf refuses a file with its end cut off; that answer is checked by badProblem.
    if (name !== "a file cut short") files[name] = bad.alter(after!.dxf, before!.dxf);
  }
  for (const [name, c] of Object.entries(CASES)) {
    for (const s of stated(c.after)) files[`${name} ${s.level}`] = s.dxf;
  }
  const { version, probes } = secondReader(python)(files);
  const byText = new Map<string, (typeof probes)[string]>();
  for (const [name, text] of Object.entries(files)) {
    const probe = probes[name];
    if (probe) byText.set(text, probe);
  }
  batch = { python, version, byText };
  const differ = Object.entries(files).filter(([name, dxf]) => {
    const mine = draw(dxf);
    return (
      mine.strokes.length === 0 || mine.arcs.length + mine.runs.length === 0 || !sameDrawn(probes[name]?.drawn, mine)
    );
  });
  return { compared: Object.keys(files).length, differ: differ.map(([name]) => name) };
}

/** The door's block with its contents on layer 0, which a CAD program draws on the insert's layer. */
export function onLayerZero(dxf: string): string {
  const start = dxf.indexOf("\n2\nDOOR-HINGED-900\n", dxf.indexOf("\n2\nBLOCKS\n"));
  const end = dxf.indexOf("\n0\nENDBLK\n", start);
  return dxf.slice(0, start) + dxf.slice(start, end).replaceAll("\n8\nA-DOOR\n", "\n8\n0\n") + dxf.slice(end);
}
