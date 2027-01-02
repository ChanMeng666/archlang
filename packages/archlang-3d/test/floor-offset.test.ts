/**
 * A room's `floor_offset` in 3D (RM9.975): not drawn yet, and said so. The preview stands every room on its storey's
 * floor, so the scene is the one of the plan without the clause, and `assumptions` has a row for each such room. A
 * section and an elevation say it on the sheet (RM9.1096).
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { adaptPlan, type DrawnView, drawView, type Scene3D } from "../src/index.js";
import { EXAMPLES_LIST } from "./corpus.js";

const BEFORE = [
  "575cce3f0a5d10366210f741b5cc2f63a7a6f9e269085f238138dc26baf73a72",
  "9db1e359ca48d505900cad3480ac9bfebbf62d3b1469be9af89cb850a04d6606",
  "20fed990ad8d7b9f0eac496f4ce1a8f2a999748f3d478953d43ffba4c44839b6",
];

const plan = (a: string, b: string): string => `plan "F" {
  units mm
  height 3000
  room id=a at (0,0) size 4000x4000${a}
  room id=b at (4000,0) size 4000x4000${b}
  walls from rooms exterior 200 partition 100
}
`;

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r.scene;
}

it("lists each room whose floor the preview leaves on the storey's", () => {
  const rows = (s: Scene3D) => s.meta.assumptions.filter((a) => a.rule === "room-floor-offset-omitted");
  expect(rows(sceneOf(plan("", "")))).toEqual([]);
  expect(rows(sceneOf(plan(" floor_offset 0", " floor_offset 300")))).toEqual([
    {
      kind: "floor",
      id: "b",
      field: "floor_offset",
      value: "300 mm, not drawn: the room's floor, doors and windows stand on the storey floor",
      provenance: "authored",
      rule: "room-floor-offset-omitted",
    },
  ]);
  // Spans apart, the clause being longer than nothing.
  const levels = (src: string) => JSON.stringify(sceneOf(src).levels, (k, v) => (k === "span" ? undefined : v));
  expect(levels(plan("", " floor_offset 300"))).toBe(levels(plan("", "")));
});

/** Two storeys of two rooms; `up` is what the upper right-hand room writes, `down` the one under it. */
const storeys = (down: string, up: string, more = ""): string => `plan "T" {
  units mm${more}
  section A (-500,2000)->(8500,2000) look north
  section C (-500,500)->(3000,500) look north
  ${[0, 1]
    .map(
      (n) => `level ${n} height 3000 {
    room id=a at (0,0) size 4000x4000 label "Living"
    room id=b at (4000,0) size 4000x4000 label "${n ? "Loft" : "Pit"}"${n ? up : down}
    walls from rooms exterior 200 partition 100
    window on b.right at center width 1200
    door on a.bottom at center width 900
  }`,
    )
    .join("\n  ")}
}
`;

type View = Parameters<typeof drawView>[1];
const SECTION: View = { kind: "section", at: "A" };
const SOUTH: View = { kind: "elevation", side: "south" };

function drawn(source: string, ask: View): DrawnView {
  const r = drawView(source, ask);
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r;
}
const said = (source: string, ask: View): string[] =>
  drawn(source, ask)
    .notes.map((n) => n.en)
    .filter((t) => t.startsWith("Not drawn: the floors of rooms"));
const note = (floors: string): string =>
  `Not drawn: the floors of rooms the plan puts above or below the storey's: ${floors}. Those rooms, and the doors and windows beside them, are drawn from the storey floor.`;

describe("a section and an elevation say which room floors they leave at the storey's (RM9.1096)", () => {
  it("names each such room and its level, on every view", () => {
    const src = storeys(" floor_offset -900", " floor_offset 300");
    const both = note('"Pit" -0.900, "Loft" +3.300');
    // `C` meets room `a` only, and the south side shows the door of `a` only: the note is of the whole sheet.
    for (const ask of [
      SECTION,
      { kind: "section", at: "C" } as View,
      SOUTH,
      { kind: "elevation", side: "east" } as View,
    ])
      expect(said(src, ask)).toEqual([both]);
    const { notes, svg, assumptions } = drawn(src, SECTION);
    expect(notes.find((n) => n.en === both)!.zh).toBe(
      '未画平面图抬高或降低的房间地面："Pit" -0.900、"Loft" +3.300。这些房间及其旁的门窗都按本层楼面画出。',
    );
    expect(svg).toContain("未画平面图抬高或降低的房间地面");
    expect(assumptions.filter((a) => a.rule === "room-floor-offset-omitted").map((a) => a.id)).toEqual(["b", "b"]);
  });

  it("draws the building as the plan without the clause is drawn", () => {
    // The note makes the sheet's text longer, so the drawing stands a little higher on it: read from its first point.
    const lines = (src: string, ask: View): string[] => {
      const paths = [...drawn(src, ask).svg.matchAll(/<path[^>]* d="([^"]+)"/g)].map((m) => m[1]!);
      expect(paths.length).toBeGreaterThan(5);
      const [, x0, y0] = /^M([\d.]+) ([\d.]+)/.exec(paths[0]!)!;
      const off = (v: string, from: string) => String(Math.round((Number(v) - Number(from)) * 1000));
      return paths.map((d) =>
        d.replace(/([MLHV])([\d.]+)(?: ([\d.]+))?/g, (_, c: string, p: string, q?: string) =>
          c === "V" ? `V${off(p, y0!)}` : q === undefined ? `${c}${off(p, x0!)}` : `${c}${off(p, x0!)} ${off(q, y0!)}`,
        ),
      );
    };
    for (const ask of [SECTION, SOUTH])
      expect(lines(storeys(" floor_offset -900", ""), ask)).toEqual(lines(storeys("", ""), ask));
  });

  it("gives the levels from the plan's own ±0.000, in metres and with its decimal comma, in feet and inches too", () => {
    expect(said(storeys("", " floor_offset 1ft6in"), SOUTH)).toEqual([note('"Loft" +3.457')]);
    expect(said(storeys("", " floor_offset -0.4"), SOUTH)).toEqual([note('"Loft" +3.000')]);
    const comma = storeys(" floor_offset -900", " floor_offset 300", '\n  sheet text { decimal "," }');
    expect(said(comma, SOUTH)).toEqual([note('"Pit" -0,900; "Loft" +3,300')]);
  });

  it("says nothing of a storey an elevation does not show, which a section does", () => {
    const cellar = storeys(" floor_offset -200", "")
      .replace("level 0", "level -1")
      .replace("level 1", "level 0")
      .replace("units mm", "units mm\n  datum level 0");
    expect(said(cellar, SECTION)).toEqual([note('"Pit" -3.200')]);
    expect(said(cellar, SOUTH)).toEqual([]);
  });

  it("names eight rooms at most, each name cut short, a room with no label by its id", () => {
    const many = (n: number, label: string): string =>
      `plan "M" {\n  height 3000\n${Array.from({ length: n }, (_, i) => `  room id=r${i} at (${i * 2000},0) size 2000x2000${label} floor_offset 150`).join("\n")}\n  walls from rooms exterior 200 partition 100\n}\n`;
    const [eight] = said(many(8, ""), SOUTH);
    expect(eight).toContain('"r7" +0.150. Those');
    const [ten] = said(many(10, ""), SOUTH);
    expect(ten).toContain('"r7" +0.150; and 2 more. Those');
    const [long] = said(many(10, ` label "${"名字".repeat(3000)}"`), SOUTH);
    expect(long!.length).toBeLessThan(600);
  });

  it("leaves the sheet of a plan without the clause as it was, byte for byte, and of one that writes 0", () => {
    const sha = (src: string, ask: View): string => createHash("sha256").update(drawn(src, ask).svg).digest("hex");
    const lane = EXAMPLES_LIST.find(([n]) => n === "laneway-house.arch")![1];
    // Taken with `src/section/draw.ts` as it was before the note.
    expect([sha(storeys("", ""), SECTION), sha(storeys("", ""), SOUTH), sha(lane, SOUTH)]).toEqual(BEFORE);
    for (const ask of [SECTION, SOUTH])
      expect(sha(storeys(" floor_offset 0", " floor_offset 0"), ask)).toBe(sha(storeys("", ""), ask));
  });
});
