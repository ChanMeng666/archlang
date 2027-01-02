/** RM9.1052: a round bay on a straight facade never ends the overall dimension, its own room or not (RM-D93). */
import { expect, it } from "vitest";
import { compile, lint } from "../src/index.js";
import { measureExtent, sideGeoms } from "../src/facade.js";
import { bayLines } from "../src/facade-bays.js";
import type { RRoom } from "../src/ir.js";
import { resolvePlan } from "../src/resolve-full.js";

/** The figures `dims auto` prints, one list per storey, without the radii. */
function figures(body: string, mode = "overall"): string[][] {
  const out = compile(`plan "Bay" {\n dims auto ${mode}\n${body}\n}`);
  expect(out.errors).toEqual([]);
  return (out.pages ?? [{ scene: out.scene! }]).map(({ scene }) =>
    scene.nodes.flatMap(({ layer, prim }) =>
      layer === "dims" && prim.t === "text" && /^\d/.test(prim.value) ? [prim.value] : [],
    ),
  );
}
const overall = (body: string) => figures(body)[0];

const wall = (category: string, points: string) => `wall ${category} thickness 200 { ${points} }`;
const arc = "(6000,1000) arc (6000,3000) radius 1250 cw";
const chord = "(6000,1000) (6000,3000)";
const closed = wall("exterior", "(0,0) (6000,0) (6000,4000) (0,4000) close");
const open = wall("exterior", "(6000,1000) (6000,0) (0,0) (0,4000) (6000,4000) (6000,3000)");
const round = wall("exterior", arc);
/** One house: centrelines 0 to 6000 and 0 to 4000, so 6200 by 4200 outside. */
const houses: Record<string, string> = {
  "closed house, exterior arc": `${closed}\n${round}`,
  "house open at the bay, exterior chord": `${open}\n${round}\n${wall("exterior", chord)}`,
  "house open at the bay, partition chord": `${open}\n${round}\n${wall("partition", chord)}`,
  "closed house, partition arc": `${closed}\n${wall("partition", arc)}`,
  "one wall, arc and all": wall("exterior", `(0,0) (6000,0) ${arc} (6000,4000) (0,4000) close`),
  "closed house, arc in two halves": `${closed}\n${wall("exterior", "(6000,1000) arc (6500,2000) radius 1250 cw arc (6000,3000) radius 1250 cw")}`,
  "closed house, no wall on the bay": closed,
};
const living = 'room id=a at (0,0) size 6000x4000 uses living label "Living"';
const bays: Record<string, string> = {
  none: "",
  "one room": `room id=b polygon ${arc} uses office label "Bay"`,
  "an extra vertex on the chord": `room id=b polygon ${arc} (6000,2200) label ""`,
  "two arcs":
    'room id=b polygon (6000,1000) arc (6500,2000) radius 1250 cw arc (6000,3000) radius 1250 cw label "书房"',
  "to the outer face": 'room id=b polygon (6100,1100) arc (6100,2900) radius 1100 cw label ""',
  "two rooms": `room id=b polygon (6000,1000) arc (6500,2000) radius 1250 cw (6000,2000) label ""
    room id=c polygon (6000,2000) (6500,2000) arc (6000,3000) radius 1250 cw label ""`,
};

for (const [name, shell] of Object.entries(houses))
  it(`${name}: 6200 by 4200 whatever room the bay has, in all eight positions`, () => {
    for (const bay of Object.values(bays)) {
      const body = `${shell}\n${living}\n${bay}`;
      expect(overall(body)).toEqual(["6200", "4200"]);
      for (const angle of [0, 90, 180, 270])
        for (const mirror of ["", "mirror x"])
          expect(
            overall(`component c() {\n${body}\n}\nplace c() as k at (15000.25,8000.5) rotate ${angle} ${mirror}`),
          ).toEqual(angle % 180 ? ["4200", "6200"] : ["6200", "4200"]);
    }
  });

it("gives every chain the same ends with the bay's room as without", () => {
  for (const house of Object.values(houses)) {
    expect(figures(`${house}\n${living}\n${bays["one room"]}`, "walls")).toEqual(
      figures(`${house}\n${living}`, "walls"),
    );
    const all = figures(`${house}\n${living}\n${bays["one room"]}`, "all")[0]!;
    expect(all.filter((f) => f === "6200" || f === "4200")).toHaveLength(2);
    // The bay's two corners are ticks of the room chain.
    expect(all.join(" ")).toContain("1000 2000 1000");
  }
});

it("needs only a short pier beside the bay", () => {
  // Feet 150 from the corner centrelines: half-chord 1850.
  const wide = "(6000,150) arc (6000,3850) radius 2000 cw";
  expect(overall(`${closed}\n${living}\n${wall("exterior", wide)}\nroom polygon ${wide}`)).toEqual(["6200", "4200"]);
});

it("reads each storey by itself, and several bays on two facades", () => {
  const scallops = Array.from(
    { length: 3 },
    (_, i) => `wall exterior thickness 200 { (${500 + i * 1800},0) arc (${1900 + i * 1800},0) radius 800 cw }
      room polygon (${500 + i * 1800},0) arc (${1900 + i * 1800},0) radius 800 cw label ""`,
  ).join("\n");
  const body = `${houses["closed house, exterior arc"]}\n${living}\n${bays["one room"]}\n${scallops}`;
  expect(figures(`level 1 { ${body} }\nlevel 2 { ${closed}\n${living} }`)).toEqual([
    ["6200", "4200"],
    ["6200", "4200"],
  ]);
});

it("keeps a rectangular bay, a bay with straight sides and a round wing at their own outer edge", () => {
  const rect = `${closed}\n${living}\n${wall("exterior", "(6000,1000) (6900,1000) (6900,3000) (6000,3000)")}
    room at (6000,1000) size 900x2000`;
  expect(overall(rect)).toEqual(["7100", "4200"]);
  // Feet at 6400, rise 500, half a wall on both sides.
  const bow = "(6000,1000) (6400,1000) arc (6400,3000) radius 1250 cw (6000,3000)";
  expect(overall(`${closed}\n${living}\n${wall("exterior", bow)}\nroom polygon ${bow}`)).toEqual(["7100", "4200"]);
  const wing = "(6000,1000) (8000,1000) arc (8000,3000) radius 1000 cw (6000,3000)";
  const shell = wall("exterior", `(0,0) (6000,0) ${wing} (6000,4000) (0,4000) close`);
  expect(overall(`${shell}\n${living}\nroom polygon ${wing}`)).toEqual(["9200", "4200"]);
});

it("keeps the span to a 250 wall when the grid moves the bay's room off its outer face", () => {
  // Drawn at 6125, 1125 and 2875; the grid of 50 puts them at 6150, 1150 and 2900.
  const shell = `wall exterior thickness 250 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    wall exterior thickness 250 { ${arc} }`;
  const body = `${shell}\n${living}\nroom polygon (6125,1125) arc (6125,2875) radius 1150 cw label ""`;
  expect(overall(`grid 50\n${body}`)).toEqual(["6250", "4250"]);
  expect(overall(body)).toEqual(["6250", "4250"]);
});

it("cuts two bays apart at the corner of the house they share", () => {
  const east = "(6000,1000) arc (6000,4000) radius 1800 cw";
  const south = "(6000,4000) arc (3000,4000) radius 1800 cw";
  const body = `${closed}\n${living}\n${wall("exterior", `${east} arc (3000,4000) radius 1800 cw`)}
    room polygon ${east} label ""\nroom polygon ${south} label ""`;
  for (const angle of [0, 90, 180, 270])
    for (const mirror of ["", "mirror x"])
      expect(overall(`component c() {\n${body}\n}\nplace c() as k at (0,0) rotate ${angle} ${mirror}`)).toEqual(
        angle % 180 ? ["4200", "6200"] : ["6200", "4200"],
      );
});

/** A house 6000 by 4000 from `y` down, with the east end given, and a room in every part of it. */
const house = (y: number, kind: "flat" | "bay" | "apse") => {
  const curve =
    kind === "bay"
      ? `(6000,${y + 1000}) arc (6000,${y + 3000}) radius 1250 cw`
      : `(6000,${y}) arc (6000,${y + 4000}) radius 2000 cw`;
  const east = kind === "flat" ? `(6000,${y}) (6000,${y + 4000})` : curve;
  const shell = kind === "bay" ? `(6000,${y}) ${curve} (6000,${y + 4000})` : east;
  return `${wall("exterior", `(0,${y}) ${shell} (0,${y + 4000}) close`)}
    room at (0,${y}) size 6000x4000 label ""
    ${kind === "flat" ? "" : `room polygon ${curve} label ""`}`;
};

it("judges each curve by the wall at its own ends, not by one in line with it elsewhere", () => {
  // The apse is a half circle of 2000, so it ends at 8000 and half a wall.
  const ring = "(0,0) (6000,0) arc (6000,4000) radius 2000 cw (0,4000)";
  const single = `${wall("exterior", `${ring} close`)}\nroom polygon ${ring}`;
  const plans: [string, string[]][] = [
    [`${single}\n${house(8000, "flat")}`, ["8200", "12200"]],
    [`${single}\n${house(8000, "bay")}`, ["8200", "12200"]],
    [`${house(0, "bay")}\n${house(8000, "apse")}`, ["8200", "12200"]],
    [`${house(0, "bay")}\n${house(8000, "flat")}`, ["6200", "12200"]],
  ];
  for (const [body, want] of plans)
    for (const angle of [0, 90, 180, 270])
      for (const mirror of ["", "mirror x"])
        expect(overall(`component c() {\n${body}\n}\nplace c() as k at (0,0) rotate ${angle} ${mirror}`)).toEqual(
          angle % 180 ? [...want].reverse() : want,
        );
});

it("still ends at a full-width apse, whose chord is no facade", () => {
  // Half-chord 2000, radius 2500: the arc stands 1000 past x=6000.
  const shell = wall("exterior", "(6000,0) (0,0) (0,4000) (6000,4000)");
  const apse = wall("exterior", "(6000,0) arc (6000,4000) radius 2500 cw");
  const cut = wall("partition", "(6000,0) (6000,4000)");
  // The second room is drawn to the chord wall's outer face, so that wall runs 100 past each of its ends.
  for (const room of [
    "room polygon (6000,0) arc (6000,4000) radius 2500 cw",
    "room polygon (6100,100) arc (6100,3900) radius 2400 cw",
  ]) {
    const body = `${shell}\n${apse}\n${cut}\n${living}\n${room}`;
    expect(overall(body)).toEqual(["7200", "4200"]);
    // With no wall marked the width is unknown, and lint says so.
    const unmarked = body.replaceAll("exterior", "partition");
    expect(overall(unmarked)).toEqual(["4200"]);
    const said = lint(`plan "Apse" {\n dims auto overall\n${unmarked}\n}`).filter(
      (d) => d.code === "W_OVERALL_NOT_DIMENSIONED",
    );
    expect(said.map((d) => d.message)).toEqual([expect.stringContaining("along x is not drawn")]);
  }
});

it("counts its work first, and past the limit no span is drawn rather than a wrong one", () => {
  const ir = resolvePlan(
    parse(`plan "P" {\n dims auto overall\n${houses["closed house, exterior arc"]}\n${living}\n${bays["one room"]}\n}`)
      .ast!,
  ).ir!;
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  expect(bayLines(ir, rooms, 100)!.size).toBe(1);
  expect(bayLines(ir, rooms, 2)).toBeNull();
  const ext = measureExtent(ir)!;
  expect(sideGeoms(ir, ext).bottom).toMatchObject({ lo: -100, hi: 6100 });
  const { bottom, left } = sideGeoms(ir, { ...ext, unread: true });
  expect([bottom.low, bottom.high, left.low, left.high]).toEqual([null, null, null, null]);
});
