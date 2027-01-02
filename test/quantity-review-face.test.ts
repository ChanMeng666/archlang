/** One face of one straight wall (AF140): gross, openings and net from two stated ends, and no net area where an end, height, top or opening is left open. */
import { readFileSync } from "node:fs";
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
  // Side by side, and one above the other.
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
});
