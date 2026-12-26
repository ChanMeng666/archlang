/** a door onto open air the storey's own walls close in is no entrance: a gap or a gate opens it, and `access` and `egress` agree (RM9.613). */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { storeyGroundOf } from "../src/analyze/ground-walk.js";
import { describe as describePlan, lint, resolvePlan, suggestTopology } from "../src/index.js";

type P = [number, number];
const TURNS: Array<{ name: string; p(q: P): P }> = [
  { name: "as drawn", p: ([x, y]) => [x, y] },
  { name: "a quarter turn", p: ([x, y]) => [-y, x] },
  { name: "a half turn", p: ([x, y]) => [-x, -y] },
  { name: "mirrored", p: ([x, y]) => [-x, y] },
];
type Turn = (typeof TURNS)[number];
const at = (t: Turn, q: P): string =>
  `(${t
    .p(q)
    .map((n) => n + 0)
    .join(",")})`;
const run = (t: Turn, ps: P[]): string => ps.map((q) => at(t, q)).join(" ");
const rect = (t: Turn, x: number, y: number, w: number, h: number): string => {
  const [a, b] = [t.p([x, y]), t.p([x + w, y + h])];
  return `at (${Math.min(a[0], b[0]) + 0},${Math.min(a[1], b[1]) + 0}) size ${Math.abs(a[0] - b[0])}x${Math.abs(a[1] - b[1])}`;
};

/** The wall round a yard behind the house (y > 5000), from one corner of the house to the other. */
const ROUND: P[] = [
  [0, 5000],
  [0, 11000],
  [8000, 11000],
  [8000, 5000],
];
interface Yard {
  /** The garden wall's runs; none leaves the yard open. */
  wall?: P[][];
  more?: string;
  front?: boolean;
  back?: boolean;
  /** The drawn ground of the yard; `null` draws none. */
  ground?: string | null;
}
/** A house 8 x 5 m with a front door (y = 0) and a back door onto the yard, and no street drawn. */
const house = (s: Yard, t: Turn = TURNS[0]!): string => `plan "House" {
  units mm
  wall id=shell exterior thickness 200 { ${run(t, [
    [0, 0],
    [8000, 0],
    [8000, 5000],
    [0, 5000],
  ])} close }
  wall id=mid partition thickness 100 { ${run(t, [
    [4000, 0],
    [4000, 5000],
  ])} }
  ${(s.wall ?? []).map((w, i) => `wall id=g${i} exterior thickness 200 { ${run(t, w)} }`).join("\n  ")}
  room id=hall ${rect(t, 0, 0, 4000, 5000)} label "Hall" uses hall
  room id=living ${rect(t, 4000, 0, 4000, 5000)} label "Living" uses living
  ${s.ground === null ? "" : `outdoor id=yard ${s.ground ?? "patio"} ${rect(t, 100, 5100, 7800, 5800)}`}
  ${s.front === false ? "" : "door id=front on shell at 2000 width 1000"}
  opening id=through on mid at 2500 width 1000
  ${s.back === false ? "" : "door id=back on shell at 15000 width 900"}
  ${s.more ?? ""}
}`;
const access = (src: string) => describePlan(src).access;
const closedOf = (src: string): Record<string, string> =>
  Object.fromEntries(
    access(src).edges.flatMap(
      (e): Array<[string, string]> => (e.closedGround === undefined ? [] : [[e.doorId, e.closedGround]]),
    ),
  );
const codes = (src: string): Array<string | undefined> => lint(src).map((d) => d.code);
/** The room doors `egress` reads as a way out. */
const exits = (src: string): string[] =>
  (
    describePlan(src, { facts: ["egress"] }) as unknown as { egress: { exits: Array<{ door: string }> } }
  ).egress.exits.map((e) => e.door);

for (const t of TURNS)
  describe(`a back door onto a walled yard, ${t.name}`, () => {
    it("is no entrance where the walls close the yard on every side", () => {
      const src = house({ wall: [ROUND] }, t);
      expect(access(src).entrances).toEqual(["front"]);
      expect(access(src).edges.find((e) => e.doorId === "back")).toMatchObject({
        exterior: false,
        closedGround: "yard",
      });
      expect(access(src).rooms.map((r) => r.depthFromEntrance)).toEqual([1, 2]);
      expect(exits(src)).toEqual(["front"]);
      expect(describePlan(src).caption).toContain("entrance via front.");
    });
    it("is one where the wall leaves a gap, however far round", () => {
      const src = house(
        {
          wall: [
            [
              [0, 5000],
              [0, 11000],
              [3000, 11000],
            ],
            [
              [4000, 11000],
              [8000, 11000],
              [8000, 5000],
            ],
          ],
        },
        t,
      );
      expect(access(src).entrances).toEqual(["front", "back"]);
      expect(exits(src)).toEqual(["front", "back"]);
    });
    it("is one where a door or an opening stands in the garden wall", () => {
      for (const gate of ["door id=gate on g0 at 9000 width 900", "opening id=gate on g0 at 9000 width 900"])
        expect(access(house({ wall: [ROUND], more: gate }, t)).entrances).toEqual(["front", "back"]);
    });
  });

describe("what closes a court", () => {
  it("nothing drawn on it: it is named by the door, as egress names it", () => {
    const src = house({ wall: [ROUND], ground: null });
    expect(closedOf(src)).toEqual({ back: "@back" });
  });
  it("a round garden wall closes as a straight one does", () => {
    const arc = (gate: string) =>
      house({ more: `wall id=bow exterior thickness 200 { (0,5000) arc (8000,5000) radius 4000 ccw }\n  ${gate}` });
    const other = (gate: string) => arc(gate).replace(" ccw", " cw");
    const shut = [arc(""), other("")].map((s) => access(s).entrances.length);
    // One of the two arcs bows over the house and leaves the yard open.
    expect(shut.sort()).toEqual([1, 2]);
    const src = access(arc("")).entrances.length === 1 ? arc : other;
    expect(access(src("door id=gate on bow at 6000 width 900")).entrances).toEqual(["front", "back"]);
  });
  it("a fence closes nothing without a street", () => {
    const f = "fence { (0,5000) (0,11000) (8000,11000) (8000,5000) }";
    expect(access(house({ more: f })).entrances).toEqual(["front", "back"]);
  });
  it("a demolished garden wall closes nothing", () => {
    const src = house({ wall: [ROUND] }).replace(
      "wall id=g0 exterior thickness 200",
      "wall id=g0 exterior thickness 200 status demolish",
    );
    expect(resolvePlan(src).ir).not.toBeNull();
    expect(access(src).entrances).toEqual(["front", "back"]);
  });
  it("a stair out of doors leads out of the yard, as off any closed ground", () => {
    const src = house({ wall: [ROUND], more: "stair id=st at (1000,7000) size 1000x3000 dir up" });
    expect(access(src).entrances).toEqual(["front", "back"]);
  });
  it("a balcony is another rule's to read", () => {
    expect(closedOf(house({ wall: [ROUND], ground: "balcony" }))).toEqual({});
  });
  it("two leaves of one doorway stay one door", () => {
    const src = house({
      wall: [ROUND],
      back: false,
      more: "door id=l1 on shell at 14500 width 700 hinge left\n  door id=l2 on shell at 15200 width 700 hinge right",
    });
    const e = access(src).edges.filter((x) => x.closedGround !== undefined);
    expect(e.flatMap((x) => x.leaves ?? [x.doorId])).toEqual(["l1", "l2"]);
    expect(e.every((x) => x.closedGround === "yard")).toBe(true);
  });
});

describe("a court in a court", () => {
  /** A walled pavilion court inside the yard, with a cell in it whose door opens onto the inner court. */
  const nested = (more: string): string =>
    house({
      wall: [ROUND],
      more: `wall id=inner exterior thickness 200 { (1000,6000) (7000,6000) (7000,10000) (1000,10000) close }
  wall id=cellw exterior thickness 200 { (1000,6000) (3000,6000) (3000,10000) (1000,10000) close }
  room id=cell at (1000,6000) size 2000x4000 label "Cell" uses office
  door id=dc on cellw at 4000 width 900
  ${more}`,
    });
  it("each is shut, under its own key", () => {
    const c = closedOf(nested(""));
    expect(Object.keys(c).sort()).toEqual(["back", "dc"]);
    expect(c.back).not.toBe(c.dc);
  });
  it("a gate between the two makes them one, still shut; one in the outer wall opens both", () => {
    const joined = "door id=g1 on inner at 8000 width 900";
    const c = closedOf(nested(joined));
    expect(c.back).toBe(c.dc);
    expect(access(nested(joined)).rooms.find((r) => r.id === "cell")).toMatchObject({ reachable: true });
    expect(codes(nested(joined))).not.toContain("W_ROOM_UNREACHABLE");
    expect(closedOf(nested(`${joined}\n  door id=g2 on g0 at 9000 width 900`))).toEqual({});
    // The outer gate alone leaves the inner court shut.
    expect(Object.keys(closedOf(nested("door id=g2 on g0 at 9000 width 900")))).toEqual(["dc"]);
  });
});

describe("a component placed turned and mirrored", () => {
  const src = (how: string): string => `plan "P" {
  units mm
  component house() {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
    wall id=garden exterior thickness 200 { (0,5000) (0,11000) (8000,11000) (8000,5000) }
    room id=hall at (0,0) size 8000x5000 label "Hall" uses hall
    door id=front on shell at 2000 width 1000
    door id=back on shell at 17000 width 900
  }
  place house() as a at (0,0) ${how}
  place house() as b at (40000,0)
}`;
  it.each(["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y"])("%s", (how) => {
    const { ir, diagnostics } = resolvePlan(src(how));
    expect(ir, JSON.stringify(diagnostics)).not.toBeNull();
    expect(access(src(how)).entrances).toEqual(["a.front", "b.front"]);
    expect(Object.keys(closedOf(src(how)))).toEqual(["a.back", "b.back"]);
  });
});

describe("a storey reads its own walls and its own street", () => {
  const body = (s: string): string => s.slice(s.indexOf("units mm") + 8, s.lastIndexOf("}"));
  it("the walls of another storey close nothing here", () => {
    const two = `plan "Two" {
  units mm
  level 0 {${body(house({}))}  }
  level 1 {${body(house({ wall: [ROUND] }))}  }
}`;
    expect(describePlan(two).levels!.map((l) => l.access.entrances)).toEqual([["front", "back"], ["front"]]);
  });
  it("where a street or path is drawn, RM1.3e answers as it did: ground nobody drew is not closed", () => {
    const drive = "outdoor id=drive driveway at (-2000,-6000) size 12000x5900";
    expect(closedOf(house({ wall: [ROUND], more: drive }))).toEqual({ back: "yard" });
    expect(closedOf(house({ wall: [ROUND], more: drive, ground: null }))).toEqual({});
    expect(access(house({ wall: [ROUND], ground: "paving" })).entrances).toEqual(["front", "back"]);
  });
});

describe("the warnings and what they advise", () => {
  const only = house({ wall: [ROUND], front: false });
  it("W_NO_ENTRANCE names the court, and each thing its hint offers clears it", () => {
    const d = lint(only).find((x) => x.code === "W_NO_ENTRANCE")!;
    expect(d.message).toBe(
      "The plan's only door to the outside opens onto open ground the storey's walls close in, so there is no way into the building.",
    );
    expect(d.hints).toEqual([
      "`back` opens onto the courtyard `yard`, walled in on every side: if a garden wall stands between it and the outside, put a `door` or an `opening` in that wall. Or: Add a `door` (or a cased `opening`) on an `exterior` wall that faces the outside.",
    ]);
    for (const [at, w] of [
      [9000, 900],
      [3000, 1200],
    ])
      for (const kind of ["door", "opening"]) {
        const gate = house({ wall: [ROUND], front: false, more: `${kind} id=gate on g0 at ${at} width ${w}` });
        expect(codes(gate)).not.toContain("W_NO_ENTRANCE");
      }
    expect(codes(house({ wall: [ROUND] }))).not.toContain("W_NO_ENTRANCE");
    const unnamed = lint(house({ wall: [ROUND], front: false, ground: null })).find((x) => x.code === "W_NO_ENTRANCE")!;
    expect(unnamed.hints![0]).toContain("`back` opens onto a courtyard, walled in");
  });
  it("suggest sites the missing entrance on a wall that faces the outside, never on the court", () => {
    for (const src of [only, house({ wall: [ROUND], front: false, back: false })]) {
      const s = suggestTopology(src).find((x) => x.code === "W_NO_ENTRANCE")!;
      expect(s.candidates.length).toBeGreaterThan(0);
      for (const c of s.candidates) {
        const done = `${src.slice(0, src.lastIndexOf("}"))}  ${c.insertText}\n}`;
        expect(codes(done), c.insertText).not.toContain("W_NO_ENTRANCE");
      }
    }
  });
  it("the stretch of a line in the court is measured, to the walls' faces", () => {
    const g = storeyGroundOf(resolvePlan(house({ wall: [ROUND], back: false })).ir!);
    const [r, ...rest] = g.closedAlong({ x: -2000, y: 8000 }, { x: 10000, y: 8000 });
    expect(rest).toEqual([]);
    expect(r!.from * 12000).toBeCloseTo(2100, 6);
    expect(r!.to * 12000).toBeCloseTo(9900, 6);
  });
  it("a room only a shut court leads to is unreached, and the hint says how to open it", () => {
    const studio = (more: string) =>
      house({
        wall: [ROUND],
        back: false,
        more: `wall id=st exterior thickness 200 { (1000,7000) (4000,7000) (4000,10000) (1000,10000) close }
  room id=studio at (1000,7000) size 3000x3000 label "Studio" uses office
  door id=ds on st at 1500 width 900
  ${more}`,
      });
    const d = lint(studio("")).find((x) => x.code === "W_ROOM_UNREACHABLE")!;
    expect(d.hints!.join(" ")).toContain('Its door "ds" opens onto the courtyard "yard", walled in on every side:');
    for (const fix of ["door id=gate on g0 at 9000 width 900", "door id=back on shell at 15000 width 900"])
      expect(codes(studio(fix))).not.toContain("W_ROOM_UNREACHABLE");
  });
});

describe("the bound", () => {
  /** A yard beside a lattice of `n` x `n` crossing garden walls. */
  const lattice = (n: number): string =>
    house({
      wall: [ROUND],
      more: Array.from(
        { length: n },
        (_, i) =>
          `wall partition thickness 100 { (20000,${i * 1000}) (${20000 + n * 1000},${i * 1000}) }\n  wall partition thickness 100 { (${20500 + i * 1000},-500) (${20500 + i * 1000},${n * 1000}) }`,
      ).join("\n  "),
    });
  it("a storey refused for its caps keeps the answer it had", () => {
    expect(closedOf(lattice(10))).toEqual({ back: "yard" });
    expect(closedOf(lattice(45))).toEqual({});
    expect(access(lattice(45)).entrances).toEqual(["front", "back"]);
  }, 30_000);
});

describe("the shipped plan it was measured on", () => {
  it("courtyard-family's two doors onto its court are no entrance, and are the ones egress leaves out", () => {
    const src = readFileSync("examples/courtyard-family.arch", "utf8");
    expect(closedOf(src)).toEqual({ d_l_court: "court", d_h_court: "court" });
    expect(access(src).entrances).toEqual(["d_front", "d_garage", "d_back", "d_garden"]);
    expect(exits(src)).toEqual(access(src).entrances);
    expect(access(src).mainEntrance).toMatchObject({ door: "d_front", basis: "street" });
  });
});
