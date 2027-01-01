/** a partition and its door moved 500 mm, read back from the DXF: every part against hand numbers; four planted faults with the digest recomputed; turned, mirrored and back-to-front walls; units and scales; cut arcs; what is left undetermined. */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { editEntities, type Point } from "../scripts/dxf-receiver/door-change.js";
import {
  appended,
  asArc,
  changeAsOrdered,
  check,
  draw,
  FAULTS,
  loose,
  moved,
  NOT_READ,
  ORDER,
  type Order,
  sameDrawn,
  type SecondReader,
  secondReader,
  send,
  source,
  stated,
} from "../scripts/dxf-receiver/door-move.js";
import { sha256 } from "../scripts/dxf-receiver/receiver.js";
import { compile } from "../src/index.js";
import { groupOf } from "./helpers/dxf.js";

type Alter = (after: string, before: string) => string;
interface Case {
  before: string;
  after: string;
  order: Order;
}
const MAIN: Case = { before: source, after: moved(source), order: ORDER };

/** Send a case, alter the later file (or any), record its new digest as a careful sender would, and check. */
function receive(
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
const brief = (r: ReturnType<typeof receive>) => r.findings.map((f) => `${f.severity} ${f.what} ${f.subject}`);

const [before] = stated(source);
const [after] = stated(moved(source));
const NEW_AT: Point = [5000, -4000];

/** Every length of the file multiplied, as a CAD program does when it converts a unit or a sheet. */
function resized(dxf: string, by: number, insunits: number): string {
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
function cut(dxf: string, pieces: number, by = 0, at: Point = NEW_AT): string {
  const body = ["0", "LWPOLYLINE", "5", "FF00", "330", "1F", "100", "AcDbEntity", "8", "A-DOOR"];
  body.push("100", "AcDbPolyline", "90", String(pieces + 1), "70", "0");
  for (let i = 0; i <= pieces; i++) {
    // From straight down (shut) to straight left (open), about the hinge 450 mm above the door's centre.
    const a = ((270 - (90 * i) / pieces) * Math.PI) / 180;
    body.push("10", (at[0] + by + 900 * Math.cos(a)).toFixed(4), "20", (at[1] + 450 + 900 * Math.sin(a)).toFixed(4));
  }
  return appended(loose(dxf, at, { leaf: [0, 0] }), body);
}

const line = (handle: string, layer: string, a: Point, b: Point) => [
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
const CASES: Record<string, Case> = {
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

suite("a partition and its door moved 500 mm, read back from the DXF (AF108)", () => {
  it("compiles the example cleanly, before and after", () => {
    for (const text of [source, moved(source)]) expect(compile(text).diagnostics).toEqual([]);
    expect(() => moved("plan")).toThrow("not unique");
  });

  it("measures every part where the order's own numbers put it, and nothing else has moved", () => {
    const report = receive();
    expect(report.findings).toEqual([]);
    expect(report.verdict).toBe("moved together");
    const [inside, entry, east] = report.storeys[0]!.moves;
    // By hand: the partition runs down the page, so its start is the upper edge, and `left` hangs the leaf there.
    // The opening is 3550 to 4450 down; the leaf opens 900 into the bedroom, to the west.
    const door = (x: number) => ({
      edgeStart: [x, -3550],
      edgeEnd: [x, -4450],
      leafHinge: [x, -3550],
      leafTip: [x - 900, -3550],
      arcCentre: [x, -3550],
      arcOpen: [x - 900, -3550],
      arcShut: [x, -4450],
    });
    expect(inside!.before_mm).toEqual(door(4500));
    expect(inside!.after_mm).toEqual(door(5000));
    expect(new Set(Object.values(inside!.moved_mm).map(String))).toEqual(new Set(["500,0"]));
    // The south entrance runs right to left, so its left-hung leaf stands at 9450 and opens north.
    expect(entry!.after_mm).toMatchObject({ leafHinge: [9450, -7900], leafTip: [9450, -7000], arcShut: [8550, -7900] });
    expect(east!.after_mm).toEqual({ edgeStart: [11900, -3100], edgeEnd: [11900, -4900] });
    for (const row of [entry!, east!])
      expect(new Set(Object.values(row.moved_mm).map(String))).toEqual(new Set(["0,0"]));
    expect(report.storeys[0]!.files.every((f) => f.sameAsOwnExport)).toBe(true);
  });

  // The digest is recomputed each time, so no finding here comes from a hash.
  it.each([
    ["only the old swing arc", ["fail arc door:inside"]],
    ["only the old leaf", ["fail leaf door:inside"]],
    [
      "the whole old drawing",
      [
        "fail opening edge door:inside",
        "fail opening edge door:inside",
        "fail leaf door:inside",
        "fail arc door:inside",
      ],
    ],
    ["the same block on another layer", ["fail another layer door:inside", "fail another layer door:inside"]],
  ])("finds %s", (fault, expected) => {
    const report = receive(MAIN, FAULTS[fault]!);
    expect(brief(report)).toEqual(expected);
    expect(report.verdict).toBe("failed");
    expect(report.storeys[0]!.files[1]!.sameAsOwnExport).toBe(false);
    for (const f of report.findings) expect(f.entity).toMatch(/^(LINE|ARC) [0-9A-F]+ on A-/);
    // How far off, and which entity: the old place is 500 mm to the west.
    for (const f of report.findings.filter((x) => x.what === "leaf" || x.what === "arc")) {
      expect(f.off_mm).toEqual([-500, 0]);
      expect(f.expected![0]).toEqual([5000, -3550]);
      expect(f.measured![0]).toEqual([4500, -3550]);
    }
  });

  it("covers every planted fault", () => {
    expect(Object.keys(FAULTS)).toHaveLength(4);
  });

  it("finds what is left behind beside a door that is right", () => {
    const old: Point = [-500, 0];
    const extra =
      (shift: { leaf?: Point; arc?: Point }, layer?: string): Alter =>
      (dxf) =>
        loose(dxf, NEW_AT, shift, { keep: true, ...(layer ? { layer } : {}) });
    expect(brief(receive(MAIN, extra({ arc: old })))).toEqual(["fail left behind door layer"]);
    expect(brief(receive(MAIN, extra({ leaf: old })))).toEqual(Array(4).fill("fail left behind door layer"));
    // Parked on a layer that is no door layer: one line of the leaf runs from the old hinge to the old tip.
    expect(brief(receive(MAIN, extra({ leaf: old, arc: old }, "TEMP")))).toEqual(
      Array(2).fill("fail left behind door:inside"),
    );
    // One face of the old partition, and an old opening edge.
    for (const [a, b] of [
      [
        [4450, -200],
        [4450, -3550],
      ],
      [
        [4450, -3550],
        [4550, -3550],
      ],
    ] as [Point, Point][]) {
      const report = receive(MAIN, (dxf) => appended(dxf, line("FF10", "A-WALL-INTR", a, b)));
      expect(brief(report)).toEqual(["fail left behind door:inside"]);
      expect(report.findings[0]).toMatchObject({ entity: "LINE FF10 on A-WALL-INTR", measured: [a, b] });
    }
  });

  it("finds an opening, a fixed door or a window that did not do as ordered", () => {
    const shifted =
      (at: string, by: number): Alter =>
      (dxf) =>
        editEntities(dxf, (r) =>
          r.type === "INSERT" && groupOf(r, 10) === at
            ? { ...r, pairs: r.pairs.map(([c, v]) => [c, c === 20 ? String(Number(v) + by) : v]) }
            : r,
        );
    // The door 60 mm along its wall: the wall's opening is right, the leaf and the arc are not in it.
    const off = receive(MAIN, shifted("5000", 60));
    expect(brief(off)).toEqual(["fail leaf door:inside", "fail arc door:inside"]);
    expect(off.findings.map((f) => f.off_mm)).toEqual([
      [0, 60],
      [0, 60],
    ]);
    expect(brief(receive(MAIN, shifted("9000", -5)))).toEqual(["fail leaf door:entry", "fail arc door:entry"]);
    const east = receive(MAIN, shifted("11900", 10));
    expect(new Set(brief(east))).toEqual(new Set(["fail window window:east", "fail window window layer"]));
    // Turned about: it opens into the other room, from the other end.
    const turned = receive(MAIN, (dxf) => dxf.replace("10\n5000\n20\n-4000\n50\n270", "10\n5000\n20\n-4000\n50\n90"));
    expect(turned.verdict).toBe("failed");
    expect(
      brief(turned)
        .filter((w) => /leaf|arc/.test(w))
        .slice(0, 2),
    ).toEqual(["fail leaf door:inside", "fail arc door:inside"]);
  });

  it.each(Object.keys(CASES))("holds for %s", (name) => {
    const c = CASES[name]!;
    const clean = receive(c);
    expect(clean.findings).toEqual([]);
    expect(clean.verdict).toBe("moved together");
    const sheet = stated(c.after).find((s) => s.level === c.order.level)!;
    const fact = sheet.openings.find((o) => o.id === c.order.doors[0])!;
    const back: Point = [0 - c.order.by[0], c.order.by[1]];
    const alters: Record<string, Alter> = {
      arc: (dxf) => loose(dxf, fact.at, { leaf: [0, 0], arc: back }),
      leaf: (dxf) => loose(dxf, fact.at, { leaf: back, arc: [0, 0] }),
      whole: (_dxf, was) => was,
      "another layer": (dxf) =>
        editEntities(dxf, (r) =>
          r.type === "INSERT" && Number(groupOf(r, 10)) === fact.at[0] && Number(groupOf(r, 20)) === fact.at[1]
            ? { ...r, pairs: r.pairs.map(([code, value]) => [code, code === 8 ? "TEMP" : value]) }
            : r,
        ),
    };
    // Redrawn loose where it belongs, it passes: the faults below are found for their shift alone.
    expect(receive(c, (dxf) => loose(dxf, fact.at, { leaf: [0, 0], arc: [0, 0] })).findings).toEqual([]);
    for (const [what, alter] of Object.entries(alters)) {
      const report = receive(c, alter);
      expect(report.verdict, what).toBe("failed");
      const wanted = what === "whole" ? ["leaf", "arc"] : [what];
      for (const w of wanted) expect(brief(report), what).toContain(`fail ${w} door:${fact.id}`);
      expect(report.findings.some((f) => f.what === "record")).toBe(false);
    }
  });

  it("reads all four hangings against the source", () => {
    for (const hinge of ["left", "right"]) {
      for (const into of ["bedroom", "living"]) {
        const say = (text: string) => text.replace("swing into bedroom", `hinge ${hinge} swing into ${into}`);
        const c = { ...MAIN, before: say(source), after: say(moved(source)) };
        const report = receive(c);
        expect(report.findings).toEqual([]);
        // Left is the upper end of the partition, and the bedroom is to the west.
        const y = hinge === "left" ? -3550 : -4450;
        const x = into === "bedroom" ? 4100 : 5900;
        expect(report.storeys[0]!.moves[0]!.after_mm).toMatchObject({ leafHinge: [5000, y], leafTip: [x, y] });
        // Hung the other way in the file than in the source.
        const wrong = receive(c, () => after!.dxf);
        if (hinge === "left" && into === "bedroom") expect(wrong.verdict).toBe("moved together");
        else expect(brief(wrong)).toEqual(expect.arrayContaining(["fail leaf door:inside", "fail arc door:inside"]));
      }
    }
  });

  it.each([
    ["metres", 1 / 1000, 6, 1],
    ["centimetres", 1 / 10, 5, 1],
    ["inches", 1 / 25.4, 1, 1],
    ["a sheet at 1:100 in millimetres", 1 / 100, 4, 100],
    ["a sheet at 1:50 in centimetres", 1 / 500, 5, 50],
  ])("restores model millimetres from %s before measuring", (_name, by, insunits, scale) => {
    const good = receive(MAIN, (dxf) => resized(dxf, by, insunits), { scale });
    expect(good.findings).toEqual([]);
    expect(good.verdict).toBe("moved together");
    const [x, y] = good.storeys[0]!.moves[0]!.moved_mm.arcCentre!;
    expect(Math.abs(x - 500)).toBeLessThan(0.5);
    expect(Math.abs(y)).toBeLessThan(0.5);
    for (const fault of Object.values(FAULTS)) {
      const bad = receive(MAIN, (now, was) => resized(fault(now, was), by, insunits), { scale });
      expect(bad.verdict).toBe("failed");
      const off = bad.findings.find((f) => f.what === "arc" || f.what === "leaf")?.off_mm;
      if (off) expect(Math.abs(off[0] + 500)).toBeLessThan(0.5);
    }
  });

  it("reads an arc cut into straight pieces, and records how far from the arc they can be", () => {
    for (const pieces of [2, 5, 16, 64]) {
      const report = receive(MAIN, (dxf) => cut(dxf, pieces));
      expect(report.findings).toEqual([]);
      const { arc, after_mm } = report.storeys[0]!.moves[0]!;
      expect(arc.after).toMatchObject({ form: "straight pieces", pieces });
      // By hand: a chord over the angle a lies inside the circle by r (1 - cos(a / 2)) at its middle.
      const sagitta = 900 * (1 - Math.cos(Math.PI / 2 / pieces / 2));
      expect(arc.after!.error_mm).toBeGreaterThanOrEqual(sagitta);
      expect(arc.after!.error_mm).toBeLessThan(sagitta + 0.002);
      expect(after_mm.arcOpen).toEqual([4100, -3550]);
    }
    const old = receive(MAIN, (dxf) => cut(dxf, 16, -500));
    expect(brief(old)).toEqual(["fail arc door:inside"]);
    expect(Math.abs(old.findings[0]!.off_mm![0] + 500)).toBeLessThan(0.01);
    // Points that are on no circle, that turn back, or that are too few to give one.
    const where = { type: "LWPOLYLINE", handle: "1", layers: ["A-DOOR"], blocks: [] };
    const on = (deg: number): Point => [900 * Math.cos((deg * Math.PI) / 180), 900 * Math.sin((deg * Math.PI) / 180)];
    expect(asArc({ ...where, points: [0, 30, 60, 90].map(on) }, 0.001)).toMatchObject({ pieces: 3 });
    expect(asArc({ ...where, points: [on(0), on(30), [500, 800], on(90)] }, 0.001)).toBeNull();
    expect(asArc({ ...where, points: [0, 60, 30, 90].map(on) }, 0.001)).toBeNull();
    expect(asArc({ ...where, points: [0, 90].map(on) }, 0.001)).toBeNull();
    expect(
      asArc(
        {
          ...where,
          points: [
            [0, 0],
            [100, 0],
            [200, 0],
          ],
        },
        0.001,
      ),
    ).toBeNull();
  });

  it("returns undetermined when the file does not settle the question", () => {
    const open = (report: ReturnType<typeof receive>, whats: string[]) => {
      expect(report.verdict).toBe("undetermined");
      expect(report.findings.map((f) => f.what)).toEqual(whats);
      return report.findings[0]!.detail;
    };
    // Two arcs, or two whole doors, that both fit.
    open(
      receive(MAIN, (dxf) => loose(dxf, NEW_AT, { arc: [0, 0] }, { keep: true })),
      ["more than one"],
    );
    open(
      receive(MAIN, (dxf) => loose(dxf, NEW_AT, { arc: [0, 0] }, { keep: true, layer: "TEMP" })),
      ["more than one"],
    );
    const twice = (dxf: string) => {
      const at = dxf.indexOf("0\nINSERT\n");
      return dxf.slice(0, at) + dxf.slice(at, dxf.indexOf("\n0\n", at) + 1) + dxf.slice(at);
    };
    expect(open(receive(MAIN, twice), ["more than one", "more than one"])).toContain("does not say which");
    // The unit or the scale: absent, unknown, unconfirmed or contradicted.
    const noUnit = (dxf: string) => dxf.replace("$INSUNITS\n70\n4\n", "$INSUNITS\n70\n0\n");
    expect(open(receive(MAIN, noUnit), ["unit or scale"])).toContain("$INSUNITS is 0");
    expect(
      open(
        receive(MAIN, (dxf) => dxf, { scale: null }),
        ["unit or scale"],
      ),
    ).toContain("states no drawing scale");
    expect(
      open(
        receive(MAIN, (dxf) => resized(dxf, 1, 5)),
        ["unit or scale"],
      ),
    ).toContain("DIMENSION");
    expect(
      open(
        receive(MAIN, (dxf) => resized(dxf, 1 / 100, 4)),
        ["unit or scale"],
      ),
    ).toContain("scale of 1:1");
    expect(
      open(
        receive(MAIN, (dxf) => dxf, { scale: 100 }),
        ["unit or scale"],
      ),
    ).toContain("scale of 1:100");
    const bare = (dxf: string) => editEntities(dxf, (r) => (r.type === "DIMENSION" ? null : r));
    expect(open(receive(MAIN, bare), ["unit or scale"])).toContain("no dimension");
    // The arc is there as something this reader does not read: it is not called missing, and not assumed.
    const spline = (dxf: string) =>
      appended(loose(dxf, NEW_AT, { leaf: [0, 0] }), [
        "0",
        "ELLIPSE",
        "5",
        "FF20",
        "330",
        "1F",
        "100",
        "AcDbEntity",
        "8",
        "A-DOOR",
        "100",
        "AcDbEllipse",
        "10",
        "5000",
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
      ]);
    expect(open(receive(MAIN, spline), ["cannot read", "arc"])).toContain("ELLIPSE FF20 on A-DOOR");
    // With nothing unread there is no doubt: the arc is missing.
    expect(brief(receive(MAIN, (dxf) => loose(dxf, NEW_AT, { leaf: [0, 0] })))).toEqual(["fail arc door:inside"]);
    // A stretched or arrayed block, and one whose definition is gone.
    for (const [groups, why] of [
      ["41\n2\n", "stretched"],
      ["70\n3\n", "array"],
      ["230\n-1\n", "behind"],
    ] as const) {
      const report = receive(MAIN, (dxf) =>
        dxf.replace("10\n5000\n20\n-4000\n50\n270\n", `10\n5000\n20\n-4000\n${groups}50\n270\n`),
      );
      expect(report.verdict).not.toBe("moved together");
      expect(report.findings[0]!.detail).toContain(why);
    }
    // A second reader that took other facts, or could not open the file.
    const stub =
      (answer: (dxf: string) => { drawn?: ReturnType<typeof draw>; error?: string }): SecondReader =>
      (files) => ({
        version: "stub",
        probes: Object.fromEntries(Object.entries(files).map(([n, dxf]) => [n, answer(dxf)])),
      });
    expect(receive(MAIN, undefined, { second: stub((dxf) => ({ drawn: draw(dxf) })) }).verdict).toBe("moved together");
    open(
      receive(MAIN, undefined, { second: stub((dxf) => ({ drawn: { ...draw(dxf), insunits: 6 } })) }),
      Array(2).fill("readers disagree"),
    );
    open(receive(MAIN, undefined, { second: stub(() => ({ error: "no" })) }), Array(2).fill("readers disagree"));
  });

  it("reads a door through nested, mirrored and off-centre blocks", () => {
    // The door's insert wrapped in a block with its base point elsewhere, mirrored twice on the way.
    const wrap = (dxf: string) => {
      const name = groupOfInsert(dxf);
      const outer = [
        "0",
        "BLOCK",
        "5",
        "FF30",
        "330",
        "1F",
        "100",
        "AcDbEntity",
        "8",
        "A-DOOR",
        "100",
        "AcDbBlockBegin",
        "2",
        "WRAP",
        "70",
        "0",
        "10",
        "70",
        "20",
        "30",
        "30",
        "0",
        "3",
        "WRAP",
        "1",
        "",
      ];
      // Inside: mirrored in x. Outside: mirrored in x again, so the door is as it was.
      const inner = [
        "0",
        "INSERT",
        "5",
        "FF31",
        "330",
        "1F",
        "100",
        "AcDbEntity",
        "8",
        "A-DOOR",
        "100",
        "AcDbBlockReference",
        "2",
        name,
        "10",
        "70",
        "20",
        "30",
        "41",
        "-1",
      ];
      const close = [
        "0",
        "ENDBLK",
        "5",
        "FF32",
        "330",
        "1F",
        "100",
        "AcDbEntity",
        "8",
        "A-DOOR",
        "100",
        "AcDbBlockEnd",
      ];
      const end = dxf.indexOf("\n0\nENDSEC\n", dxf.indexOf("\n2\nBLOCKS\n"));
      const withBlock = `${dxf.slice(0, end)}\n${[...outer, ...inner, ...close].join("\n")}${dxf.slice(end)}`;
      return withBlock.replace(
        `${name}\n10\n5000\n20\n-4000\n50\n270\n`,
        "WRAP\n10\n5000\n20\n-4000\n41\n-1\n50\n270\n",
      );
    };
    const groupOfInsert = (dxf: string) => {
      let found = "";
      editEntities(dxf, (r) => {
        if (r.type === "INSERT" && groupOf(r, 10) === "5000") found = groupOf(r, 2)!;
        return r;
      });
      return found;
    };
    const wrapped = wrap(after!.dxf);
    expect(draw(wrapped).arcs.some((a) => a.blocks[0] === "WRAP" && a.blocks.length === 2)).toBe(true);
    expect(receive(MAIN, wrap).findings).toEqual([]);
    // Mirrored once only, the leaf hangs at the other end.
    const once = receive(MAIN, (dxf) => wrap(dxf).replace("-4000\n41\n-1\n50", "-4000\n41\n1\n50"));
    expect(once.verdict).toBe("failed");
    // Blocks that hold themselves end, and say so.
    const loop = after!.dxf.replace(
      "0\nENDBLK\n5\n3A",
      "0\nINSERT\n5\nFF40\n8\nA-DOOR\n2\nDOOR-HINGED-900\n10\n0\n20\n0\n0\nINSERT\n5\nFF41\n8\nA-DOOR\n2\nDOOR-HINGED-900\n10\n0\n20\n0\n0\nENDBLK\n5\n3A",
    );
    expect(loop).not.toBe(after!.dxf);
    expect(draw(loop).problems.some((p) => p.includes("nested too deep"))).toBe(true);
  });

  it("holds the two sources to the order, and the files to the record", () => {
    expect(changeAsOrdered(ORDER, [before!], [after!])).toEqual([]);
    expect(changeAsOrdered({ ...ORDER, by: [400, 0] }, [before!], [after!])).toEqual([
      "door inside changed from 4500,-4000 width 900 left in to 5000,-4000 width 900 left in, not as ordered",
    ]);
    expect(changeAsOrdered({ ...ORDER, doors: ["nobody"] }, [before!], [after!])).toHaveLength(2);
    expect(changeAsOrdered(null, [before!], [after!])).toHaveLength(1);
    // Right in the source, and delivered from it: still not what was ordered.
    const strayed = moved(source).replace("2900 from end", "3000 from end");
    const report = receive({ ...MAIN, after: strayed });
    expect(report.verdict).toBe("failed");
    expect(brief(report)).toContain("fail not as ordered record.json");
    expect(brief(report)).toContain("fail moved otherwise door:entry");

    const folder = mkdtempSync(join(tmpdir(), "door-move-"));
    try {
      const whats = () => check(folder).findings.map((f) => `${f.severity} ${f.file}: ${f.what}`);
      send(folder);
      writeFileSync(join(folder, "after.dxf"), after!.dxf.replaceAll("\n", "\r\n"));
      expect(whats()).toEqual(["fail after.dxf: record"]);
      writeFileSync(join(folder, "after.dxf"), after!.dxf.slice(0, after!.dxf.length >> 1));
      expect(check(folder).verdict).toBe("failed");
      expect(whats()).toContain("open after.dxf: cannot read");
      rmSync(join(folder, "after.dxf"));
      expect(whats()).toEqual(["open after.dxf: file missing"]);
      send(folder);
      writeFileSync(join(folder, "record.json"), "{oops");
      expect(whats()).toContain("open record.json: record");
      send(folder);
      const sliding = moved(source).replace("id=entry on", "id=entry sliding on");
      writeFileSync(join(folder, "after.arch"), sliding);
      expect(whats()).toContain("open after.arch: cannot read");
      expect(check(folder).storeys).toEqual([]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  // CI's builds job installs the pinned reader, where check:dxf runs the clean handoff.
  const python = process.env.ARCHLANG_DXF_PYTHON ?? (process.platform === "win32" ? "python" : "python3");
  const hasReader = spawnSync(python, ["-I", "-c", "import ezdxf"]).status === 0;
  it.skipIf(!hasReader && !process.env.ARCHLANG_DXF_PYTHON)(
    "takes the same lines and arcs as ezdxf from every drawing above",
    () => {
      const files: Record<string, string> = {
        before: before!.dxf,
        after: after!.dxf,
        cut: cut(after!.dxf, 16),
        metres: resized(after!.dxf, 1 / 1000, 6),
        stretched: after!.dxf.replace("-4000\n50\n270\n", "-4000\n41\n2\n50\n270\n"),
        mirrored: after!.dxf.replace("-4000\n50\n270\n", "-4000\n41\n-1\n50\n270\n"),
        arrayed: after!.dxf.replace("-4000\n50\n270\n", "-4000\n70\n3\n50\n270\n"),
      };
      for (const [name, fault] of Object.entries(FAULTS)) files[name] = fault(after!.dxf, before!.dxf);
      for (const [name, c] of Object.entries(CASES)) {
        for (const s of stated(c.after)) files[`${name} ${s.level}`] = s.dxf;
      }
      const { version, probes } = secondReader(python)(files);
      expect(version).toMatch(/^\d/);
      for (const [name, dxf] of Object.entries(files)) {
        expect(probes[name]!.error, name).toBeUndefined();
        const mine = draw(dxf);
        expect(mine.arcs.length + mine.runs.length, name).toBeGreaterThan(0);
        expect(sameDrawn(probes[name]!.drawn, mine), name).toBe(true);
      }
      expect(draw(files.stretched!).problems).toHaveLength(1);
      expect(receive(MAIN, FAULTS["only the old swing arc"], { second: secondReader(python) }).verdict).toBe("failed");
    },
    120_000,
  );

  it("says on its page what is read, what is not, and how to run it", () => {
    const page = readFileSync("scripts/dxf-receiver/DOOR-MOVE.md", "utf8").replace(/\s+/g, " ");
    for (const mode of ["--send", "--receive"]) {
      expect(page).toContain(`node --import tsx scripts/dxf-receiver/door-move.ts ${mode} handoff`);
    }
    for (const text of [...Object.keys(FAULTS), ...NOT_READ]) expect(page.toLowerCase()).toContain(text.toLowerCase());
  });
});
