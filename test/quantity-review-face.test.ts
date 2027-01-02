/** One face of one straight wall (AF140): gross, openings and net from two stated ends, and no net area where an end, height, top or opening is left open. */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { compile, describe as facts } from "../src/index.js";
// @ts-expect-error plain Node example outside the TypeScript program
import { main, measureFace } from "../tools/quantity-review/face.mjs";

type Json = any;
const dir = "tools/quantity-review/";
const example = readFileSync(`${dir}face.arch`, "utf8");
const order: Json = JSON.parse(readFileSync(`${dir}face.json`, "utf8"));

const plan = (body: string) => `plan "P" {\n  units mm\n${body}\n}\n`;
const WINDOW = "window id=W on n at 2500 from start width 1200 sill 900 head 2400";
/** A wall 100 mm thick, standing alone. */
const alone = (rest = WINDOW, head = "height 2700", line = "(0,0) (6000,0)") =>
  plan(`wall id=n partition thickness 100 ${head} { ${line} }\n${rest}`);
const end = (x: number, y: number, more = {}) => ({ at: [x, y], source: "Order 7", ...more });
const basis = (a: Json = end(0, 0), b: Json = end(6000, 0), name = "B") => ({ name, ends: [a, b] });
const ask = (bases: Json[] = [basis()], more = {}) => ({
  project: "P",
  level: null,
  wall: "n",
  side: { toward: [3000, 1000] },
  bases,
  ...more,
});
/** Measure a plan that has no error, so that a missing net area is this example's own answer. */
function measure(source: string, request: Json = ask()) {
  expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return measureFace(source, request);
}
const only = (source: string, request?: Json) => {
  const { bases } = measure(source, request);
  expect(bases).toHaveLength(1);
  return bases[0];
};
function noNet(row: Json, about: string, reason: RegExp) {
  expect(row.netMm2).toBeNull();
  expect(row.deductions).toEqual([]);
  expect(row.pending.map((p: Json) => p.about)).toContain(about);
  expect(row.pending.map((p: Json) => p.reason).join("\n")).toMatch(reason);
}

it("gives the hand calculation, with the longer basis in a row of its own", () => {
  const report = measureFace(example, order);
  expect(report.bases.map((b: Json) => [b.name, b.lengthMm, b.grossMm2, b.netMm2, b.pending])).toEqual([
    ["axis to axis", 6000, 16_200_000, 14_400_000, []],
    ["corner to corner", 6150, 16_605_000, 14_805_000, []],
  ]);
  for (const { deductions } of report.bases)
    expect(deductions).toMatchObject([{ id: "W1", widthMm: 1200, heightMm: 1500, areaMm2: 1_800_000 }]);
  expect(report.openings).toMatchObject({ status: "found", rows: [{ id: "W1" }] });
  expect(report).not.toHaveProperty("total");

  // Raising this wall alone adds 300 mm over its length and leaves the opening as it was.
  const wall = "wall id=north exterior thickness 150 height";
  const raised = measureFace(example.replace(`${wall} 2700`, `${wall} 3000`), order);
  expect(raised.bases.map((b: Json) => b.netMm2)).toEqual([16_200_000, 16_650_000]);
  expect(raised.bases.map((b: Json) => b.deductions)).toEqual(report.bases.map((b: Json) => b.deductions));
});

it("says what the centreline, the face and the request each measure", () => {
  const outside = measureFace(example, order);
  expect(outside.lengths).toMatchObject({ centreline: { mm: 6000 }, face: { mm: null, reason: /corner/ } });
  const inside = measureFace(example, {
    ...order,
    side: { toward: [3000, 1000] },
    bases: [basis(end(75, 0), end(5925, 0))],
  });
  // The side walls cover 75 mm at each end, and ends on their faces need no name.
  expect(inside.lengths).toMatchObject({ centreline: { mm: 6000 }, face: { mm: 5850 } });
  expect(inside.bases[0]).toMatchObject({ lengthMm: 5850, netMm2: 5850 * 2700 - 1_800_000, pending: [] });

  // The storey's own figure takes both sides and the two end caps, so half of it is no face.
  const quantities = facts(alone(), { facts: ["quantities"] }).quantities!;
  expect(quantities.walls[0]!.length_face_mm).toBe(2 * 6000 + 2 * 100);
  expect(measure(alone()).lengths.face.mm).toBe(6000);
});

it("keeps the physical side when the wall is drawn from its other end", () => {
  const backwards = alone(WINDOW.replace("start", "end"), "height 2700", "(6000,0) (0,0)");
  expect(measure(backwards)).toEqual(measure(alone()));
  const other = ask(undefined, { side: { toward: [3000, -1000] } });
  expect(measure(backwards, other)).toEqual(measure(alone(), other));
  expect(measure(alone(), other).side.normal).toEqual([0, -1]);
  expect(measure(alone()).side.normal).toEqual([0, 1]);

  // A partition stands against one side only.
  const tee = `${WINDOW}\nwall id=p partition thickness 100 { (4500,0) (4500,3000) }`;
  noNet(only(alone(tee)), "ends", /p stands against it between the ends/);
  expect(only(alone(tee), other).netMm2).toBe(14_400_000);
  // Each side of it is a basis of its own, as the message says.
  const parts = measure(
    alone(tee),
    ask([basis(end(0, 0), end(4450, 0), "left"), basis(end(4550, 0), end(6000, 0), "right")]),
  ).bases;
  expect(parts.map((b: Json) => b.netMm2)).toEqual([4450 * 2700 - 1_800_000, 1450 * 2700]);
});

it("refuses two faces at once, and any request with a word that would do nothing", () => {
  for (const side of ["both", "left", null, { toward: [3000, 1000], both: true }])
    expect(() => measureFace(alone(), ask(undefined, { side }))).toThrow(/side/);
  expect(() => measureFace(alone(), ask(undefined, { sides: 2 }))).toThrow(/unknown key "sides"/);
  expect(() => measureFace(alone(), ask([basis(), basis()]))).toThrow(/one name/);
  expect(() => measureFace(alone(), ask([basis({ at: [0, 0] })]))).toThrow(/needs source/);
  expect(() => measureFace(alone(), ask([basis(end(0, 0, { source: " " }))]))).toThrow(/source/);
  expect(() => measureFace(alone(), ask([basis(end(0, 0, { extend: -1 }))]))).toThrow(/extend/);
  // On either face or between them, the point names no side.
  for (const y of [0, 30, 50, -50])
    noNet(only(alone(), ask(undefined, { side: { toward: [3000, y] } })), "side", /not in front/);
});

it("gives only the centreline when an end is not settled", () => {
  // Off the wall, both on one point, and past the end without `extend`.
  noNet(only(alone(), ask([basis(end(0, 400))])), "ends", /end 1 is not on the centreline/);
  noNet(only(alone(), ask([basis(end(0, 0), end(6100, 0))])), "ends", /end 2 is not on the centreline/);
  noNet(only(alone(), ask([basis(end(0, 0), end(0, 0))])), "ends", /one point/);

  // Each side wall has to be named where the measurement runs into it, on both sides of the wall.
  const unnamed = structuredClone(order);
  for (const b of unnamed.bases) for (const e of b.ends) delete e.meets;
  for (const y of [-1000, 1000]) {
    const report = measureFace(example, { ...unnamed, side: { toward: [3000, y] } });
    for (const row of report.bases) {
      noNet(row, "ends", /end 1 falls where west joins[\s\S]*end 2 falls where east joins/);
      expect([row.lengthMm, row.grossMm2]).toEqual([null, null]);
    }
    expect(report.lengths.centreline.mm).toBe(6000);
  }
  // Naming a wall that is not there is no evidence.
  noNet(only(alone(), ask([basis(end(0, 0, { meets: ["west"] }))])), "ends", /names west, which does not join/);

  const join = (to: string) => `${WINDOW}\nwall id=j partition thickness 100 { ${to} }`;
  noNet(only(alone(join("(6000,0) (8000,1500)"))), "ends", /j meets it at a slant/);
  noNet(only(alone(join("(6000,0) arc (7000,1000) radius 1000"))), "ends", /j curves here/);
  noNet(only(alone(join("(5000,100) (7000,100)"))), "ends", /j runs along it/);
  // A wall that carries on in line ends this one, but a basis may not run on over it.
  const inLine = alone(join("(6000,0) (8000,0)"));
  expect(only(inLine).netMm2).toBe(14_400_000);
  noNet(only(inLine, ask([basis(end(0, 0), end(6000, 0, { extend: 75 }))])), "ends", /j runs along it/);
  // None of these matter to the other side, or once the wall comes out.
  const away = "wall id=j partition thickness 100 status demolish { (4500,0) (4500,3000) }";
  expect(only(alone(`${WINDOW}\n${away}`)).netMm2).toBe(14_400_000);
  const far = "wall id=j partition thickness 100 { (4000,2000) (9000,-1500) }";
  expect(only(alone(`${WINDOW}\n${far}`)).netMm2).toBe(14_400_000);
});

it("uses only a height written on the wall, and asks about a roof that is not flat", () => {
  noNet(only(alone(WINDOW, "")), "height", /no height is written/);
  const inherited = `plan "P" {\n  units mm\n  height 2700\n  wall id=n partition thickness 100 { (0,0) (6000,0) }\n  ${WINDOW}\n}`;
  noNet(only(inherited), "height", /the plan's, from floor to floor/);
  // A written 3000 is not the default 3000.
  expect(only(alone(WINDOW, "height 3000")).netMm2).toBe(16_200_000);
  expect(measure(alone(WINDOW, "")).height.mm).toBeNull();

  const roof = (clauses: string) =>
    alone(`${WINDOW}\nroof polygon (-500,-500) (6500,-500) (6500,4500) (-500,4500) ${clauses}`);
  const pitched = roof("ridge x pitch 35 eaves 2400");
  noNet(only(pitched), "top", /roof_1 may cut the top/);
  const top = (shape: string) => ask(undefined, { top: { shape, source: "Section 2" } });
  expect(only(pitched, top("level")).netMm2).toBe(14_400_000);
  noNet(only(pitched, top("sloping")), "top", /slopes/);
  noNet(only(alone(), top("sloping")), "top", /slopes/);
  expect(only(roof("eaves 2800")).netMm2).toBe(14_400_000);
});

it("takes an opening off once, and not at all when its height or outline is open", () => {
  const second = (clauses: string) => alone(`${WINDOW}\nwindow id=V on n at ${clauses}`);
  noNet(
    only(second("2500 from start width 1200 sill 900 head 2400")),
    "openings",
    /W and V are one opening drawn twice/,
  );
  noNet(only(second("3000 from start width 1200 sill 900 head 2400")), "openings", /W and V overlap/);
  expect(only(second("3000 from start width 1200 sill 900 head 2400")).grossMm2).toBe(16_200_000);
  // Side by side, and one above the other. They are listed from the first end, in whatever order they are drawn.
  const before = only(second("1000 from start width 1200 sill 900 head 2400")).deductions;
  expect(before.map((d: Json) => [d.id, d.fromFirstEndMm])).toEqual([
    ["V", 400],
    ["W", 1900],
  ]);
  expect(only(second("3700 from start width 1200 sill 900 head 2400")).netMm2).toBe(12_600_000);
  expect(only(second("2500 from start width 1200 sill 2400 head 2600")).netMm2).toBe(14_160_000);

  const openings: [string, RegExp][] = [
    ["window id=W on n at center width 1200", /W has no written sill or head/],
    ["window id=W on n at center width 1200 sill 900", /W has no written head/],
    ["window id=W on n at center width 1200 head 2400", /W has no written sill/],
    ["door id=W on n at center width 900", /W has no written head/],
    ["opening id=W on n at center width 900", /W has no written head/],
  ];
  for (const [clause, reason] of openings) noNet(only(alone(clause)), "openings", reason);
  expect(only(alone("door id=W on n at center width 900 head 2100")).netMm2).toBe(16_200_000 - 900 * 2100);

  // An end inside the window cuts it. An end on its jamb does not.
  noNet(only(alone(), ask([basis(end(2500, 0))])), "openings", /cuts through W/);
  expect(only(alone(), ask([basis(end(3100, 0))])).netMm2).toBe(2900 * 2700);
  expect(only(alone(), ask([basis(end(1900, 0))])).netMm2).toBe(4100 * 2700 - 1_800_000);
});

it("tells a wall without openings from one nobody could check", () => {
  const none = measure(alone(""));
  expect(none.openings).toEqual({ status: "none in this wall", rows: [] });
  expect(none.bases[0].netMm2).toBe(16_200_000);

  const many = Array.from(
    { length: 65 },
    (_, i) => `window on n at ${50 + i * 90} from start width 60 sill 900 head 2400`,
  );
  const cases: [string, Json, RegExp][] = [
    [alone("door id=x on nowhere at center width 900"), ask(), /does not resolve/],
    [alone(many.join("\n")), ask(), /more than 64 openings/],
    [alone(), ask(undefined, { wall: "m" }), /no walls have this name/],
    [alone(), ask(undefined, { level: 1 }), /no such storey/],
    [alone(), ask(undefined, { project: "Q" }), /another project/],
    [alone("", "height 2700 status demolish"), ask(), /to be demolished/],
  ];
  for (const [source, request, reason] of cases) {
    const report = measureFace(source, request);
    expect(report.openings.status).toBe("not checked");
    expect(report.openings.reason).toMatch(reason);
    noNet(report.bases[0], report.bases[0].pending[0].about, reason);
  }
});

it("adds up to the room's own net perimeter, turned, mirrored, upstairs and in one closed wall", () => {
  // The compiler walks the inside of the room. This example measures four faces one at a time.
  const head = "exterior thickness 150 height 2700";
  const four = `wall id=n ${head} { (0,0) (6000,0) }\nwall id=e ${head} { (6000,0) (6000,4000) }
wall id=s ${head} { (0,4000) (6000,4000) }\nwall id=w ${head} { (0,0) (0,4000) }`;
  // One wall, with a point in the middle of its north run, drawn from there.
  const ring = `wall id=n ${head} { (1000,0) (6000,0) (6000,4000) (0,4000) (0,0) close }`;
  const placed = WINDOW.replace("on n at 2500 from start width 1200", "at (2500,0) width 1200 wall n");
  const sides: [string, number[], number[], number[]][] = [
    ["n", [75, 0], [5925, 0], [3000, 2000]],
    ["e", [6000, 75], [6000, 3925], [3000, 2000]],
    ["s", [75, 4000], [5925, 4000], [3000, 2000]],
    ["w", [0, 75], [0, 3925], [3000, 2000]],
  ];
  const frames: [string, (p: number[]) => number[]][] = [
    ["", ([x, y]) => [x!, y!]],
    [" rotate 90", ([x, y]) => [-y!, x!]],
    [" mirror x", ([x, y]) => [-x!, y!]],
  ];
  for (const walls of [four, ring])
    for (const [place, map] of frames) {
      const source = `plan "P" {\n  units mm
  component bay() {
${walls}
room id=r at (0,0) size 6000x4000 label "Room" uses living
${walls === ring ? placed : WINDOW}
  }
  level 1 { room id=hall at (20000,0) size 3000x3000 label "Hall" uses hall }
  level 2 { place bay() as a at (0,0)${place} }\n}`;
      const level = facts(source, { facts: ["walls", "quantities"] });
      expect(level.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      const upper = level.levels!.find((l) => l.level === 2)!;
      const rows = sides.map(([id, a, b, toward]) => {
        const request = ask([basis(end(...(map(a) as [number, number])), end(...(map(b) as [number, number])))], {
          level: 2,
          wall: walls === ring ? "a.n" : `a.${id}`,
          side: { toward: map(toward) },
        });
        return measure(source, request);
      });
      expect(rows.flatMap((r) => r.bases[0].pending)).toEqual([]);
      const net = upper.quantities!.rooms[0]!.perimeter_net_mm;
      expect(net).toBe(2 * (5850 + 3850));
      expect(rows.reduce((mm, r) => mm + r.bases[0].lengthMm, 0)).toBe(net);
      expect(rows.reduce((mm, r) => mm + r.lengths.face.mm, 0)).toBe(net);
      expect(rows.reduce((mm2, r) => mm2 + r.bases[0].netMm2, 0)).toBe(net! * 2700 - 1_800_000);
    }
});

it("measures a room without square corners between its inside corners", () => {
  const corners = [
    [0, 0],
    [6000, 0],
    [8000, 4000],
    [2000, 4000],
  ] as const;
  const source = plan(`wall id=n exterior thickness 150 height 2700 { ${corners.map((c) => `(${c})`).join(" ")} close }
room id=r polygon ${corners.map((c) => `(${c})`).join(" ")} label "Room" uses living`);
  const sides = corners.map((a, i) => {
    const b = corners[(i + 1) % 4]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u = [(b[0] - a[0]) / length, (b[1] - a[1]) / length] as const;
    // An inside corner is `half / tan(angle / 2)` from the corner of the axes.
    const inset = [i, (i + 1) % 4].map((k) => {
      const [p, o, q] = [corners[(k + 3) % 4]!, corners[k]!, corners[(k + 1) % 4]!];
      const turn = Math.atan2(q[1] - o[1], q[0] - o[0]) - Math.atan2(p[1] - o[1], p[0] - o[0]);
      return 75 / Math.tan(Math.acos(Math.cos(turn)) / 2);
    });
    const on = (s: number, more = {}) => end(a[0] + u[0] * s, a[1] + u[1] * s, more);
    return { from: inset[0]!, to: length - inset[1]!, on };
  });
  const rows = sides.map(({ from, to, on }) =>
    only(source, ask([basis(on(from), on(to))], { side: { toward: [4000, 2000] } })),
  );
  expect(rows.flatMap((row) => row.pending)).toEqual([]);
  const net = facts(source, { facts: ["quantities"] }).quantities!.rooms[0]!.perimeter_net_mm!;
  const sum = rows.reduce((mm, row) => mm + row.lengthMm, 0);
  expect(Math.abs(sum - net)).toBeLessThan(0.51);
  // At the corner of the axes there is no one end to take.
  for (const y of [-1000, 2000])
    noNet(only(source, ask([basis(end(0, 0), end(3000, 0))], { side: { toward: [4000, y] } })), "ends", /slant/);
});

it("waits when an opening of another wall cuts into this one", () => {
  const far = "window id=V on j at 300 from start width 1200 sill 900 head 2400";
  const next = (line: string, opening = far) =>
    alone(`wall id=j partition thickness 100 height 2700 { ${line} }\n${opening}`);
  // The window reaches 300 mm into n. The net is 15,750,000 at most, and never the whole 16,200,000.
  const report = measure(next("(6000,0) (9000,0)"));
  noNet(report.bases[0], "openings", /V, in another stretch of wall, cuts into this one/);
  expect(report.openings).toEqual({ status: "only from another wall", fromOtherWalls: "V", rows: [] });
  // A stretch the window does not reach keeps its net area.
  expect(only(next("(6000,0) (9000,0)"), ask([basis(end(0, 0), end(5700, 0))])).netMm2).toBe(5700 * 2700);
  // On its own jamb it cuts nothing.
  const clear = measure(next("(6000,0) (9000,0)", far.replace("300 from", "600 from")));
  expect([clear.openings.status, clear.bases[0].netMm2]).toEqual(["none in this wall", 16_200_000]);

  // A door through the corner, from either side of the north wall.
  const corner = example.replace("at 3000 from start", "at 300 from start");
  for (const y of [-1000, 1000]) {
    const { openings, bases } = measure(corner, { ...order, side: { toward: [3000, y] } });
    expect(openings).toMatchObject({ status: "found", fromOtherWalls: "D1" });
    for (const row of bases) noNet(row, "openings", /D1, in another/);
  }
  // This door cuts the corner too, but stops short of the outside.
  const short = measure(example.replace("at 3000 from start", "at 500 from start"), order);
  expect([short.bases[0].netMm2, short.openings.fromOtherWalls]).toEqual([14_400_000, undefined]);
  // Round a bend of one wall, at a slant and in a curve.
  const bent = plan(
    `wall id=n partition thickness 100 height 2700 { (0,0) (6000,0) (6000,4000) }\nwindow id=V on n at 6200 from start width 900 sill 900 head 2400`,
  );
  noNet(only(bent, ask([basis(end(0, 0), end(6000, 0, { meets: ["n"] }))])), "openings", /V, in another/);
  for (const line of ["(6000,0) (9000,-1500)", "(6000,0) arc (9000,-3000) radius 3000"])
    expect(measure(next(line, far.replace("at 300", "at 400"))).openings.fromOtherWalls).toBe("V");
  for (const line of ["(6000,0) (9000,-1500)", "(6000,0) arc (9000,-3000) radius 3000"])
    expect(measure(next(line, far.replace("at 300", "at 1600"))).openings.status).toBe("none in this wall");
});

it("stops an extension where no wall carries the face on", () => {
  const to = (extend: number, meets?: string[]) => basis(end(0, 0), end(6000, 0, { extend, meets }));
  // A free end, and 75 mistyped as 750 at a corner.
  noNet(only(alone(), ask([to(10_000)])), "ends", /end 2 runs on past the end of n, where no wall/);
  noNet(only(alone(), ask([to(1)])), "ends", /end 2 runs on past the end of n, where no wall/);
  const typo = structuredClone(order);
  typo.bases[1].ends[0].extend = 750;
  noNet(measure(example, typo).bases[1], "ends", /end 1 runs on past the far side of west/);
  typo.bases[1].ends[0].extend = 76;
  noNet(measure(example, typo).bases[1], "ends", /end 1 runs on past the far side of west/);
  // Short of the far side is the request's own choice.
  typo.bases[1].ends[0].extend = 40;
  expect(measure(example, typo).bases[1].netMm2).toBe(6115 * 2700 - 1_800_000);
  // Inside the wall itself an extension is only another way to write the end.
  expect(only(alone(), ask([basis(end(0, 0), end(5000, 0, { extend: 1000 }))])).netMm2).toBe(14_400_000);

  // A wall with a gap before it, or that stops behind the face, carries nothing on.
  const j = (line: string, thickness = 100) =>
    alone(`${WINDOW}\nwall id=j partition thickness ${thickness} { ${line} }`);
  noNet(only(j("(6300,-1000) (6300,2000)"), ask([to(300, ["j"])])), "ends", /where no wall carries the face on/);
  noNet(only(j("(6000,-3000) (6000,-50)", 60), ask([to(30, ["j"])])), "ends", /where no wall carries the face on/);
  noNet(only(j("(6000,90) (6000,2000)"), ask([to(50, ["j"])])), "ends", /where no wall carries the face on/);
  // The outside corner of a thinner wall is a real one.
  const thin = ask([to(30, ["j"])], { side: { toward: [3000, -1000] } });
  expect(only(j("(6000,0) (6000,3000)", 60), thin).netMm2).toBe(6030 * 2700 - 1_800_000);

  // Naming a partition does not join the two stretches beside it.
  const tee = j("(4500,0) (4500,3000)");
  noNet(
    only(tee, ask([basis(end(0, 0), end(4400, 0, { extend: 1600, meets: ["j"] }))])),
    "ends",
    /j stands against it between the ends/,
  );
  // An end in the partition itself can name it.
  expect(only(tee, ask([basis(end(0, 0), end(4500, 0, { meets: ["j"] }))])).netMm2).toBe(4500 * 2700 - 1_800_000);
});

it("looks for a pitched roof on every storey the wall can reach", () => {
  const house = (wall: string, storey: string, roof = "ridge x pitch 35 eaves 2400", status = "") => `plan "P" {
  units mm
  level 0 { wall id=n partition thickness 100 height 2700 { (0,0) (6000,0) } }
  level 1${storey} {
    wall id=n partition thickness 100 height ${wall} { (0,0) (6000,0) }
    ${WINDOW}
  }
  level 2 height 2700 {
    wall id=up partition thickness 100 { (0,0) (6000,0) }
    roof polygon (-500,-500) (6500,-500) (6500,4500) (-500,4500) ${roof}${status}
  }
}`;
  const on = (level: number) => ask(undefined, { level });
  const low = measure(house("2700", " height 2700"), on(1));
  expect(low.bases[0].netMm2).toBe(14_400_000);
  // It names the storeys it looked at, not the whole plan.
  expect(low.top).toEqual({ shape: "level", source: "no pitched roof on storey 0, 1" });
  noNet(only(house("2701", " height 2700"), on(1)), "top", /roof_1 may cut the top/);
  noNet(only(house("2700", ""), on(1)), "top", /roof_1 may cut the top/);
  const stated = { ...on(1), top: { shape: "level", source: "Section 2" } };
  expect(only(house("5400", " height 2700"), stated).netMm2).toBe(6000 * 5400 - 1_800_000);
  // A roof on a storey below may be carried up past this one.
  const below = house("2700", " height 2700").replace("level 2 height", "level -1 height");
  noNet(only(below, on(1)), "top", /roof_1 may cut the top/);
  // A flat roof with a height, or one to be taken down, cuts nothing.
  expect(only(house("5400", " height 2700", "eaves 2800"), on(1)).netMm2).toBe(6000 * 5400 - 1_800_000);
  noNet(only(house("5400", " height 2700", ""), on(1)), "top", /roof_1 may cut the top/);
  const down = house("5400", " height 2700", undefined, " status demolish");
  expect(only(down, on(1)).netMm2).toBe(6000 * 5400 - 1_800_000);
});

it("reads the walls and openings of other storeys that stand against the face", () => {
  const upper = "window id=U on up at 1000 from start width 1200 sill 900 head 2400";
  const tee = "wall id=p partition thickness 100 { (4500,0) (4500,3000) }";
  const house = ({ wall = 5400, storey = " height 2700", own = WINDOW, above = "", below = "" }) => `plan "P" {
  units mm
  level 0 height 2700 { wall id=g partition thickness 100 { (0,0) (6000,0) }
    ${below}
  }
  level 1${storey} { wall id=n partition thickness 100 height ${wall} { (0,0) (6000,0) }
    ${own}
  }
  level 2 height 2700 { wall id=up partition thickness 100 { (0,0) (6000,0) }
    ${above}
  }
}`;
  const level = (more = {}) => ask(undefined, { level: 1, ...more });
  // The wall drawn again above is the same face. Its window is a hole in it that this row does not take off.
  expect(only(house({}), level()).netMm2).toBe(30_600_000);
  const cut = measure(house({ above: upper }), level());
  noNet(cut.bases[0], "openings", /U on storey 2, in another stretch of wall, cuts into this one/);
  const bare = measure(house({ above: upper, own: "" }), level());
  expect(bare.openings).toEqual({ status: "only from another wall", fromOtherWalls: "U on storey 2", rows: [] });
  noNet(bare.bases[0], "openings", /U on storey 2/);

  // A partition above, on this side only.
  const held = measure(house({ above: tee }), level());
  noNet(held.bases[0], "ends", /p on storey 2 may stand against this face/);
  expect(held.lengths.face).toMatchObject({ mm: null, reason: "p on storey 2 stands against it" });
  expect(only(house({ above: tee }), level({ side: { toward: [3000, -1000] } })).netMm2).toBe(30_600_000);

  // A wall that ends at its own storey meets neither, unless nobody wrote how high that storey is.
  for (const above of [upper, tee]) {
    expect(only(house({ wall: 2700, above }), level()).netMm2).toBe(14_400_000);
    expect(only(house({ wall: 2700, storey: "", above }), level()).netMm2).toBeNull();
  }
  // Up to the sill above there is no hole yet.
  expect(only(house({ wall: 3600, above: upper }), level()).netMm2).toBe(6000 * 3600 - 1_800_000);
  expect(only(house({ wall: 3601, above: upper }), level()).netMm2).toBeNull();

  // A taller wall from the storey below stands against this face too.
  const from = (height: number) => house({ wall: 2700, below: tee.replace("100 {", `100 height ${height} {`) });
  expect(only(from(2700), level()).netMm2).toBe(14_400_000);
  noNet(only(from(5400), level()), "ends", /p on storey 0 may stand against this face/);

  // A side wall right on the one named at this end is settled with it. One that is thicker is not.
  const side = (thickness: number) =>
    house({
      own: `${WINDOW}\nwall id=j partition thickness 100 { (6000,0) (6000,3000) }`,
      above: `wall id=k partition thickness ${thickness} { (6000,0) (6000,3000) }`,
    });
  const named = ask([basis(end(0, 0), end(6000, 0, { meets: ["j"] }))], { level: 1 });
  expect(only(side(100), named).netMm2).toBe(30_600_000);
  noNet(only(side(200), named), "ends", /k on storey 2 may stand against this face/);
});

it("rounds each area once, to the whole mm²", () => {
  for (const [x, y] of [
    [5000, 3333],
    [4999, 1777],
    [-3001, 5003],
  ] as const) {
    const source = alone(
      "window id=W on n at center width 1201 sill 901 head 2402",
      "height 2701",
      `(0,0) (${x},${y})`,
    );
    const row = only(source, ask([basis(end(0, 0), end(x, y))], { side: { toward: [-y * 2, x * 2] } }));
    // Integer arithmetic under one root: gross² = (x² + y²) × 2701².
    const gross = Math.sqrt((x * x + y * y) * 2701 * 2701);
    expect(row.grossMm2).toBe(Math.round(gross));
    expect(row.deductions[0].areaMm2).toBe(1201 * 1501);
    expect(row.netMm2).toBe(Math.round(gross - 1201 * 1501));
  }

  // 2700.5 × 6000.5 is 16,204,350.25 and the window 0.7 × 1501 is 1050.7. The net is 16,203,299.55, so 16,203,300.
  const halves = alone("window id=W on n at center width 0.7 sill 900 head 2401", "height 2700.5", "(0,0) (6000.5,0)");
  const row = only(halves, ask([basis(end(0, 0), end(6000.5, 0))]));
  expect([row.grossMm2, row.deductions[0].areaMm2, row.netMm2]).toEqual([16_204_350, 1051, 16_203_300]);
});

it("checks each opening against the wall it stands in", () => {
  const openings: [string, RegExp][] = [
    ["window id=V on n at 300 from start width 1200 sill 900 head 2400", /V runs past the wall/],
    ["window id=V on n at 5700 from start width 1200 sill 900 head 2400", /V runs past the wall/],
    ["window id=V at (2500,900) width 1200 sill 900 head 2400", /V does not stand in the wall/],
  ];
  for (const [clause, reason] of openings) noNet(only(alone(clause)), "openings", reason);
  const lost = measure(alone("window id=V at (2500,0) width 1200 wall other sill 900 head 2400"));
  noNet(lost.bases[0], "openings", /no wall is known for V/);
  expect(lost.openings.status).toBe("not checked");

  // Right up to the top of the wall, and down to the floor.
  expect(only(alone("window id=V on n at center width 1000 sill 0 head 2700")).netMm2).toBe(5000 * 2700);
  expect(only(alone("opening id=V on n at center width 1000 head 2700")).netMm2).toBe(5000 * 2700);

  // A side wall stands in front of part of the window.
  const hidden = example.replace("W1 on north at 2500", "W1 on north at 650");
  const inside = { ...order, side: { toward: [3000, 1000] } };
  for (const row of measure(hidden, inside).bases) noNet(row, "openings", /a wall stands in front of W1/);
  expect(measure(hidden, order).bases[0].netMm2).toBe(14_400_000);

  // A long list of questions is cut short, and says so.
  const rows = Array.from({ length: 12 }, (_, i) => `window id=V${i} on n at ${300 + i * 450} from start width 300`);
  const { pending } = only(alone(rows.join("\n")));
  expect(pending).toHaveLength(9);
  expect(pending[8].reason).toBe("4 more");
  const name = "V".repeat(129);
  expect(measure(alone(WINDOW.replace("id=W", `id=${name}`))).openings.reason).toMatch(/an opening name over 128/);
  expect(only(alone(WINDOW.replace("id=W", `id=${name.slice(1)}`))).netMm2).toBe(14_400_000);
});

it("starts a door on a stair landing at the landing", () => {
  // The landing is 6 of 13 risers up a 2350 climb.
  const source = (head: number) => `plan "P" {
  units mm
  level -1 height 2350 {
    wall id=n exterior thickness 300 height 2350 { (8000,150) (11000,150) }
    stair id=st6 dir up width 1000 {
      flight at (8300,2000) size 1000x1300
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1560
    }
    door id=front at (9430,150) width 1010 wall n on st6.landing swing in head ${head}
  }
  level 0 { wall id=g exterior thickness 300 { (8000,150) (11000,150) } }
}`;
  const request = ask([basis(end(8000, 150), end(11000, 150))], { level: -1, side: { toward: [9000, 2000] } });
  const row = only(source(1200), request);
  expect(row.deductions).toMatchObject([{ id: "front", widthMm: 1010, heightMm: 1200, areaMm2: 1_212_000 }]);
  expect(measure(source(1200), request).openings.rows[0].sillMm).toBeCloseTo((6 * 2350) / 13, 2);
  noNet(only(source(2100), request), "openings", /front is higher than the wall/);
});

it("measures one straight run of a wall that has more", () => {
  const bend = (rest: string) => alone(WINDOW, "height 2700", rest);
  const near = ask([basis(end(0, 0), end(5950, 0))]);
  expect(only(bend("(0,0) (6000,0) (6000,4000)"), near).netMm2).toBe(5950 * 2700 - 1_800_000);
  // The ends are on two runs, and then on the curved one.
  noNet(only(bend("(0,0) (6000,0) (6000,4000)"), ask([basis(end(0, 0), end(6000, 3000))])), "ends", /not all on one/);
  const curve = bend("(0,0) (6000,0) arc (9000,3000) radius 3000");
  noNet(only(curve, ask([basis(end(6000, 0), end(9000, 3000))])), "ends", /no one straight run/);
  noNet(only(bend("(0,0) arc (6000,0) radius 4000")), "ends", /no one straight run/);

  // Only walls that stand on this storey count as neighbours.
  const upstairs = `plan "P" {\n  units mm\n  level 1 height 2700 {\n${alone().split("\n").slice(2, -2).join("\n")}\n}
  level 2 { wall id=p partition thickness 100 { (4500,0) (4500,3000) } }\n}`;
  expect(only(upstairs, ask(undefined, { level: 1 })).netMm2).toBe(14_400_000);

  // A boundary opened along its whole length is no wall, whether it is measured or meets the one that is.
  const rooms = `room id=a at (0,0) size 3000x3000 label "A" uses living
room id=b at (3000,0) size 3000x3000 label "B" uses kitchen
room id=c at (0,3000) size 6000x2000 label "C" uses hall`;
  const derived = (open: string) => `${rooms}\nwalls from rooms exterior 200 partition 100 {\n${open}\n}`;
  const open = "open between a and b";
  const along = ask([basis(end(3000, 200), end(3000, 2800))], { wall: "a|b", side: { toward: [1000, 1000] } });
  noNet(only(plan(derived(open)), along), "wall", /left open between two rooms/);
  noNet(only(plan(derived(`${open} width 1200`)), along), "wall", /left open between two rooms/);
  const beside = ask([basis(end(100, 0), end(5900, 0))], { side: { toward: [2000, 1000] } });
  noNet(only(alone(`${WINDOW}\n${derived("")}`), beside), "ends", /a\|b stands against it/);
  expect(only(alone(`${WINDOW}\n${derived(open)}`), beside).netMm2).toBe(5800 * 2700 - 1_800_000);
});

it("holds every part of a request to its limit", () => {
  const long = "x".repeat(129);
  const ends = (more: Json) => ask([basis(end(0, 0, more))]);
  const wrong: [Json, RegExp][] = [
    [null, /the request must be an object/],
    [[], /the request must be an object/],
    [ask(undefined, { level: 1.5 }), /level must be/],
    [ask([], {}), /expected 1 to 8 bases/],
    [ask(Array.from({ length: 9 }, (_, i) => basis(undefined, undefined, `B${i}`))), /expected 1 to 8 bases/],
    [ask([{ name: "B", ends: [end(0, 0)] }]), /B needs two ends/],
    [ask([basis(undefined, undefined, long)]), /name must be 1 to 128/],
    [ask(undefined, { wall: long }), /wall must be 1 to 128/],
    [ask(undefined, { project: 7 }), /project must be 1 to 128/],
    [ask(undefined, { side: { toward: [1, Number.NaN] } }), /toward must be a point/],
    [ask(undefined, { side: { toward: [1, 2, 3] } }), /toward must be a point/],
    [ask(undefined, { top: { shape: "flat", source: "x" } }), /top.shape must be level or sloping/],
    [ask(undefined, { top: { shape: "level" } }), /top needs source/],
    [ends({ extend: 10_001 }), /extend must be 0 to 10000/],
    [ends({ extend: "75" }), /extend must be 0 to 10000/],
    [ends({ source: long }), /source must be 1 to 128/],
    [ends({ meets: "west" }), /meets must list up to 8/],
    [ends({ meets: Array.from({ length: 9 }, (_, i) => `w${i}`) }), /meets must list up to 8/],
    [ends({ meets: [""] }), /meets must be 1 to 128/],
  ];
  for (const [request, reason] of wrong) expect(() => measureFace(alone(), request)).toThrow(reason);
  // At the limit each of them is read.
  const eight = Array.from({ length: 8 }, (_, i) => basis(undefined, undefined, `${i}${"x".repeat(127)}`));
  expect(measure(alone(), ask(eight)).bases.map((b: Json) => b.netMm2)).toEqual(eight.map(() => 14_400_000));
  const full = Array.from(
    { length: 64 },
    (_, i) => `window on n at ${50 + i * 90} from start width 60 sill 900 head 2400`,
  );
  expect(only(alone(full.join("\n"))).netMm2).toBe(16_200_000 - 64 * 60 * 1500);
});

it("prints the report and fails the command while a net area is missing", () => {
  const [out, err] = [vi.fn(), vi.fn()];
  expect(main([`${dir}face.arch`, `${dir}face.json`], out, err)).toBe(0);
  expect(JSON.parse(out.mock.calls[0]![0])).toEqual(measureFace(example, order));
  // The same request against a plan that is not the one it names.
  expect(main([`${dir}north-2700.arch`, `${dir}face.json`], out, err)).toBe(1);
  expect(JSON.parse(out.mock.calls[1]![0]).bases[0].netMm2).toBeNull();
  expect(err).not.toHaveBeenCalled();
  expect(main([`${dir}face.arch`], out, err)).toBe(1);
  expect(main([`${dir}face.arch`, `${dir}face.arch`], out, err)).toBe(1);
  expect(err).toHaveBeenCalledTimes(2);
  expect(out).toHaveBeenCalledTimes(2);

  const folder = mkdtempSync(join(tmpdir(), "face-"));
  const file = (name: string, text: string) => {
    writeFileSync(join(folder, name), text);
    return join(folder, name);
  };
  const json = JSON.stringify(order);
  const sizes: [string, string, number, RegExp | undefined][] = [
    [example, json.padEnd(8192), 0, undefined],
    [example, json.padEnd(8193), 1, /the request is too large/],
    [example, json.padEnd(8192 * 3 + 1), 1, /the request is too large/],
    [example.padEnd(65_536 * 3 + 1), json, 1, /the plan is too large/],
  ];
  for (const [source, request, code, reason] of sizes) {
    const fail = vi.fn();
    expect(main([file("plan.arch", source), file("request.json", request)], vi.fn(), fail)).toBe(code);
    if (reason) expect(fail.mock.calls[0]![0]).toMatch(reason);
    else expect(fail).not.toHaveBeenCalled();
  }
  // A plan of more characters than that is read as a file and refused as a plan.
  expect(measureFace(example.padEnd(65_537), order).openings.reason).toMatch(/oversized/);
});
