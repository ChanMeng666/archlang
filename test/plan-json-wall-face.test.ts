/** RM9.928: a flush change of thickness between `face` walls comes back from Plan JSON as it was drawn, in every orientation, and a document without one is unchanged. */

import Ajv2020 from "ajv/dist/2020.js";
import { describe as group, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  lint,
  PLAN_JSON_SCHEMA,
  type PlanJson,
  planJsonToArch,
  planToJson,
} from "../src/index.js";

type XY = readonly [number, number];
interface Run {
  id: string;
  t: number;
  a: XY;
  b: XY;
  tail?: string;
}

/** A 720 mm wall carried on as a 450 mm one, and the three walls that close the ring, all clockwise on the page. */
const RING: readonly Run[] = [
  { id: "n1", t: 720, a: [0, 0], b: [5000, 0] },
  { id: "n2", t: 450, a: [5000, 0], b: [8000, 0] },
  { id: "e", t: 300, a: [8000, 0], b: [8000, 4000] },
  { id: "s", t: 300, a: [8000, 4000], b: [0, 4000] },
  { id: "w", t: 300, a: [0, 4000], b: [0, 0] },
];

const walls = (runs: readonly Run[], map: (p: XY) => XY, flips: boolean, reversed: (i: number) => boolean): string =>
  runs
    .map(({ id, t, a, b, tail = "" }, i) => {
      const back = reversed(i);
      const [p, q] = (back ? [b, a] : [a, b]).map((c) => map(c).join(","));
      return `wall id=${id} exterior thickness ${t} ${tail}face ${back !== flips ? "right" : "left"} { (${p}) (${q}) }`;
    })
    .join("\n  ");

const plan = (body: string): string => `plan "Step" {\n  units mm\n  ${body}\n}\n`;
const facts = (s: string): object => {
  const {
    freedom: _f,
    diagnostics: _d,
    ...rest
  } = describePlan(s, { facts: ["walls"] }) as unknown as Record<string, unknown>;
  return rest;
};
const net = (s: string): number | undefined => describePlan(s).rooms[0]!.net_area_m2;

/** One trip: nothing reported, the same drawing, facts and lint, and a document that is its own image. */
function trip(source: string): PlanJson {
  const first = compile(source, { noCache: true });
  expect(first.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const { json, dropped } = planToJson(source);
  expect(dropped).toBeUndefined();
  const back = planJsonToArch(json);
  expect(back.diagnostics).toEqual([]);
  expect(compile(back.source!, { noCache: true }).svg).toBe(first.svg);
  expect(facts(back.source!)).toEqual(facts(source));
  expect(lint(back.source!).map((d) => d.code)).toEqual(lint(source).map((d) => d.code));
  expect(planToJson(back.source!).json).toEqual(json);
  return json!;
}

const FRAMES: ReadonlyArray<readonly [name: string, map: (p: XY) => XY, flips: boolean]> = [
  ["as drawn", ([x, y]) => [x, y], false],
  ["turned 90", ([x, y]) => [-y, x], false],
  ["turned 180", ([x, y]) => [-x, -y], false],
  ["turned 270", ([x, y]) => [y, -x], false],
  ["mirrored in x", ([x, y]) => [-x, y], true],
  ["mirrored in y", ([x, y]) => [x, -y], true],
  ["mirrored on a diagonal", ([x, y]) => [y, x], true],
  ["mirrored on the other diagonal", ([x, y]) => [-y, -x], true],
];

group("a flush `face` step through Plan JSON (RM9.928)", () => {
  for (const [name, map, flips] of FRAMES)
    for (const [order, reversed] of [
      ["forwards", () => false],
      ["backwards", () => true],
      ["alternating", (i: number) => i % 2 === 1],
    ] as const)
      it(`${name}, written ${order}`, () => {
        const src = plan(
          `${walls(RING, map, flips, reversed)}\n  room id=a from walls at (${map([1000, 1000]).join(",")}) label "A"`,
        );
        // 7.4 x 3.25 m less the thick part, 4.7 x 0.27 m.
        expect(net(src)).toBe(22.78);
        const json = trip(src);
        expect(json.walls.map((w) => w.face?.side)).toEqual(
          RING.map((_, i) => (reversed(i) !== flips ? "right" : "left")),
        );
      });

  it("carries two steps, inches, a fraction of a millimetre, a height, a hatch and a doomed pair", () => {
    trip(
      plan(
        walls(
          [
            { id: "a", t: 720, a: [0, 0], b: [5000.25, 0], tail: "material brick scale 2 angle 30 height 2400 " },
            { id: "b", t: 450.5, a: [5000.25, 0], b: [8000, 0] },
            { id: "c", t: 600, a: [8000, 0], b: [9000, 0], tail: "status new " },
          ],
          ([x, y]) => [x, y],
          false,
          () => false,
        ),
      ),
    );
    trip(
      plan(
        "wall id=p exterior thickness 30in face left { (0,0) (200in,0) }\n  wall id=q exterior thickness 18in face left { (200in,0) (360in,0) }",
      ),
    );
    trip(
      plan(
        walls(
          [
            { id: "a", t: 720, a: [0, 0], b: [5000, 0], tail: "status demolish " },
            { id: "b", t: 450, a: [5000, 0], b: [8000, 0], tail: "status demolish " },
          ],
          ([x, y]) => [x, y],
          false,
          () => false,
        ),
      ),
    );
  });

  it("keeps a door, a window and the grid", () => {
    trip(
      plan(
        `grid 5\n  ${walls(
          RING,
          ([x, y]) => [x, y],
          false,
          () => false,
        )}\n  room id=a from walls at (1000,1000) uses living\n  door id=d at (6500,225) width 900 wall exterior\n  window id=v at (2000,360) width 1200 wall exterior`,
      ),
    );
  });

  for (const frame of ["", " rotate 90", " rotate 180", " rotate 270", " mirror x", " mirror y", " rotate 90 mirror x"])
    it(`in a placed component${frame}`, () => {
      const json = trip(
        plan(
          `component bay() {\n    ${walls(
            RING,
            ([x, y]) => [x, y],
            false,
            () => false,
          )}\n  }\n  place bay() as one at (20000,20000)${frame}`,
        ),
      );
      expect(json.components![0]!.body.walls.every((w) => w.face !== undefined)).toBe(true);
      // The flattened rows are regenerated from the component: they give the geometry alone.
      expect(json.walls.some((w) => w.face !== undefined)).toBe(false);
    });

  it("on each storey that has one", () => {
    const ring = walls(
      RING,
      ([x, y]) => [x, y],
      false,
      () => false,
    );
    const two = `plan "L" {\n units mm\n level 0 { ${ring} }\n level 1 { ${ring} }\n}`;
    expect(planToJson(two).json!.walls[0]!.face).toBeDefined();
  });

  it("writes no `face` where no measured run steps, a transverse joint and equal runs included", () => {
    const level = RING.map((r) => ({ ...r, t: r.id === "n1" ? 450 : r.t }));
    const src = plan(
      walls(
        level,
        ([x, y]) => [x, y],
        false,
        () => false,
      ),
    );
    expect(trip(src).walls.some((w) => "face" in w)).toBe(false);
  });

  const stepped = (): PlanJson =>
    planToJson(
      plan(
        `${walls(
          RING,
          ([x, y]) => [x, y],
          false,
          () => false,
        )}\n  room id=a from walls at (1000,1000)`,
      ),
    ).json!;

  it("is in the schema", () => {
    const check = new Ajv2020({ strict: false }).compile(PLAN_JSON_SCHEMA);
    const json = stepped();
    expect(check(json), JSON.stringify(check.errors)).toBe(true);
    (json.walls[0]!.face as { side: string }).side = "up";
    expect(check(json)).toBe(false);
  });

  it("says so when an edit to `points` or `thickness` leaves the two lines apart, and when `face` is malformed", () => {
    const read = (edit: (j: PlanJson) => void) => {
      const json = stepped();
      edit(json);
      return planJsonToArch(json);
    };
    const moved = read((j) => {
      j.walls[2]!.points[0]!.x += 500;
      j.walls[3]!.points[0]!.x += 500;
    });
    expect(moved.diagnostics.map((d) => [d.code, d.message])).toEqual([
      ["W_JSON_IGNORED_FIELD", expect.stringContaining("/walls/2/points: `points` ignored because `face`")],
    ]);
    expect(moved.diagnostics[0]!.message).toContain("1 more row");
    // Without `face` the edited centrelines are read.
    const plain = read((j) => {
      j.walls[2]!.points[0]!.x += 500;
      for (const w of j.walls) delete w.face;
    });
    expect(plain.diagnostics).toEqual([]);
    expect(plain.source).not.toContain(" face ");

    for (const face of [
      7,
      {},
      { side: "up", points: [] },
      { side: "left", points: [{ x: 0, y: 0 }] },
      { side: "left", points: [{ x: 0 }, 3] },
    ]) {
      const bad = read((j) => {
        (j.walls[0] as { face: unknown }).face = face;
      });
      expect(bad.source).toBeUndefined();
      expect(bad.diagnostics.every((d) => d.code === "E_JSON_SCHEMA" && d.message.includes("/walls/0/face"))).toBe(
        true,
      );
    }
  });
});
