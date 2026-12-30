/** a door onto open air the storey's own walls close in is no entrance: a gap or a gate opens it, and `access` and `egress` agree (RM9.613). */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { storeyGroundOf } from "../src/analyze/ground-walk.js";
import { MAX_ALONG_WORK, MAX_FLOOR_WORK, roomRegionSize, takeCourtWork } from "../src/analyze/walled-courts.js";
import type { RRoom } from "../src/ir.js";
import { roomRegion } from "../src/analyze/net-area.js";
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

/** The four turns, and each of them mirrored. */
const ALL: Turn[] = [0, 1, 2, 3].flatMap((k) =>
  [1, -1].map((m) => ({
    name: `${k * 90} degrees${m < 0 ? ", mirrored" : ""}`,
    p: ([x, y]: P): P => {
      let q: P = [m * x, y];
      for (let i = 0; i < k; i++) q = [-q[1], q[0]];
      return q;
    },
  })),
);
const wallOf = (t: Turn, id: string, ps: P[], close = false, kind = "exterior thickness 200"): string =>
  `wall id=${id} ${kind} { ${run(t, ps)}${close ? " close" : ""} }`;
const doorAt = (t: Turn, id: string, x: number, y: number): string => `door id=${id} at ${at(t, [x, y])} width 900`;
const box = (x: number, y: number, w: number, h: number): P[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

for (const t of ALL)
  describe(`what is no court, ${t.name}`, () => {
    /** Four rooms round a well 3 x 3 m; `n` and `s` have a door onto it, and `s` no other. */
    const round = (more: string): string => `
    room id=n ${rect(t, 0, 0, 9000, 3000)} label "N" uses hall
    room id=w ${rect(t, 0, 3000, 3000, 3000)} label "W" uses office
    room id=e ${rect(t, 6000, 3000, 3000, 3000)} label "E" uses office
    room id=s ${rect(t, 0, 6000, 9000, 3000)} label "S" uses office
    ${wallOf(t, "shell", box(0, 0, 9000, 9000), true)}
    ${wallOf(t, "well", box(3000, 3000, 3000, 3000), true)}
    ${[
      [0, 3000],
      [6000, 3000],
      [0, 6000],
      [6000, 6000],
    ]
      .map(([x, y], i) =>
        wallOf(
          t,
          `p${i}`,
          [
            [x!, y!],
            [x! + 3000, y!],
          ],
          false,
          "partition thickness 100",
        ),
      )
      .join("\n    ")}
    ${doorAt(t, "wd", 1500, 3000)}
    ${doorAt(t, "ed", 7500, 3000)}
    ${doorAt(t, "d1", 4500, 3000)}
    ${doorAt(t, "d2", 4500, 6000)}
    ${more}`;
    const stair = (dir: string): string => `stair id=st ${rect(t, 500, 500, 1000, 1500)} dir ${dir}`;
    const over = (ground: string, more = ""): string => `plan "Over" {
  units mm
  level 0 {
    ${ground}
  }
  level 1 {${round(`${stair("down")}\n    ${more}`)}
  }
}`;
    const below = `room id=g ${rect(t, 0, 0, 9000, 9000)} label "G" uses living
    ${wallOf(t, "shell", box(0, 0, 9000, 9000), true)}
    ${doorAt(t, "front", 2500, 0)}
    ${stair("up")}`;
    const onRoof = (src: string): unknown[] => [
      describePlan(src).levels![1]!.access.edges.filter((e) => e.closedGround !== undefined),
      describePlan(src).levels![1]!.access.entrances,
      codes(src).filter((c) => c === "W_EXTERIOR_DOOR_ONTO_ROOF").length,
      codes(src).filter((c) => c === "W_ROOM_UNREACHABLE").length,
    ];

    it("a walled-in roof upstairs: its doors warn, and nobody crosses it", () => {
      expect(onRoof(over(below))).toEqual([[], ["d1", "d2"], 2, 1]);
      // Behind parapets, with a deck drawn on it, it is no court either.
      const deck = over(below, `outdoor id=deck deck ${rect(t, 3100, 3100, 2800, 2800)}`);
      expect(onRoof(deck).slice(0, 2)).toEqual([[], ["d1", "d2"]]);
    });
    it("a well over a court of the storey below is none; the court itself is", () => {
      const src = over(round(`${stair("up")}\n    ${doorAt(t, "front", 2500, 0)}`));
      expect(describePlan(src).levels!.map((l) => l.access.entrances)).toEqual([["front"], ["d1", "d2"]]);
    });
    it("a court upstairs that lies over nothing is one", () => {
      const beside = `room id=g ${rect(t, 20000, 0, 4000, 4000)} label "G" uses living
    ${wallOf(t, "shell", box(20000, 0, 4000, 4000), true)}`;
      expect(describePlan(over(beside, doorAt(t, "front", 2500, 0))).levels![1]!.access.entrances).toEqual(["front"]);
    });

    /** A bedroom, a court and a gallery behind it, in one shell; `mid` stands between the last two. */
    const gallery = (more: string): string => `plan "Gallery" {
  units mm
  ${wallOf(t, "shell", box(0, 0, 10000, 9000), true)}
  ${wallOf(t, "back", [
    [0, 3000],
    [10000, 3000],
  ])}
  room id=bed ${rect(t, 0, 0, 10000, 3000)} label "Bed" uses bedroom
  room id=gallery ${rect(t, 0, 6000, 10000, 3000)} label "Gallery" uses living
  ${doorAt(t, "bd", 5000, 3000)}
  ${more}
}`;
    const mid = wallOf(t, "mid", [
      [0, 6000],
      [10000, 6000],
    ]);
    const front = doorAt(t, "front", 5000, 9000);
    it("a room lies open to it: the room across it is reached", () => {
      expect(access(gallery(front)).entrances.sort()).toEqual(["bd", "front"]);
      expect(codes(gallery(front))).not.toContain("W_ROOM_UNREACHABLE");
      // With a wall between, it is a court, and the gallery needs a door onto it.
      expect(access(gallery(`${front}\n  ${mid}`)).entrances).toEqual(["front"]);
      expect(codes(gallery(`${front}\n  ${mid}`))).toContain("W_ROOM_UNREACHABLE");
    });
    it("a gate leads from it into a carport that is open to the outside", () => {
      const carport = `plan "Carport" {
  units mm
  ${wallOf(t, "shell", box(0, 0, 8000, 5000), true)}
  ${wallOf(t, "yard", [
    [0, 5000],
    [0, 9000],
    [8000, 9000],
    [8000, 5000],
  ])}
  room id=hall ${rect(t, 0, 0, 8000, 5000)} label "Hall" uses hall
  room id=car ${rect(t, 0, 9000, 4000, 5000)} label "Carport" uses garage
  ${doorAt(t, "back", 5000, 5000)}
  ${doorAt(t, "gate", 2000, 9000)}
}`;
      expect(closedOf(carport)).toEqual({});
      for (const c of ["W_ROOM_UNREACHABLE", "W_NO_ENTRANCE"]) expect(codes(carport)).not.toContain(c);
      // Walled, the carport is a room like another, and the yard is shut.
      const walled = carport.replace(
        /\n\}$/,
        `\n  ${wallOf(t, "cw", [
          [0, 9000],
          [0, 14000],
          [4000, 14000],
          [4000, 9000],
        ])}\n}`,
      );
      expect(Object.keys(closedOf(walled)).sort()).toEqual(["back", "gate"]);
    });
    it("the way in is through rooms: the gallery opens onto a second court", () => {
      // bed - court - gallery's own court: people come into the gallery over ground it lies open to.
      const src = gallery(
        `${wallOf(t, "annexw", box(12000, 0, 9000, 9000), true)}
  ${wallOf(t, "link", [
    [10000, 9000],
    [12000, 9000],
  ])}
  ${wallOf(t, "link2", [
    [10000, 0],
    [12000, 0],
  ])}
  room id=annex ${rect(t, 12000, 0, 9000, 9000)} label "Annex" uses office
  ${doorAt(t, "g2", 10000, 7500).replace("width", "wall shell width")}
  ${doorAt(t, "a2", 12000, 7500).replace("width", "wall annexw width")}`,
      );
      expect(closedOf(src)).toEqual({});
      expect(codes(src)).not.toContain("W_ROOM_UNREACHABLE");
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

describe("a stair up to a room that lies open", () => {
  it("people may come in there, so the court below keeps its doors; a walled storey above changes nothing", () => {
    const two = (walls: string): string => {
      const ground = house({ wall: [ROUND], front: false, more: "stair id=st at (500,500) size 1000x2600 dir up" });
      return `plan "Two" {
  units mm
  level 0 {${ground.slice(ground.indexOf("units mm") + 8, ground.lastIndexOf("}"))}  }
  level 1 {
    room id=porch at (0,0) size 8000x5000 label "Porch" uses hall
    ${walls}
    stair id=st at (500,500) size 1000x2600 dir down
  }
}`;
    };
    const entrances = (src: string) => describePlan(src).levels![0]!.access.entrances;
    expect(entrances(two(""))).toEqual(["back"]);
    const walled = "wall id=up exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }";
    expect(entrances(two(walled))).toEqual([]);
  });
});

describe("the work it does is counted", () => {
  /** A garden shut in by a zigzag wall of `n` teeth, and `m` small houses, each `reach` into it. */
  const zigzag = (n: number, m: number, reach: number): string => {
    const teeth = Array.from({ length: n }, (_, i): P[] => [
      [i * 400, 10000],
      [i * 400 + 200, 13000],
    ]).flat();
    const w = n * 400;
    return `plan "Zigzag" {
  units mm
  ${wallOf(TURNS[0]!, "z", [...teeth, [w, 10000], [w, 30000], [0, 30000]], true, "exterior thickness 20")}
  ${Array.from({ length: m }, (_, i) => `room id=r${i} at (${-3000 + i},${9000 + reach - i}) size ${w + 6000}x3000 label "R" uses living`).join("\n  ")}
}`;
  };
  it("a line over every tooth, for hundreds of rooms: under both caps, and the old answer past them", () => {
    takeCourtWork();
    const src = zigzag(300, 200, 1000);
    suggestTopology(src);
    lint(src);
    const work = takeCourtWork();
    expect(work.floor).toBeLessThanOrEqual(MAX_FLOOR_WORK);
    expect(work.along).toBeLessThanOrEqual(MAX_ALONG_WORK);
    expect(closedOf(src)).toEqual({});
  }, 30_000);
  it("a row of rooms along a garden with a zigzag wall: the hints' lines are read, and counted", () => {
    const [n, m] = [20, 150];
    const w = m * 3000;
    const teeth = Array.from({ length: n }, (_, i): P[] => [
      [w - (i * w) / n, 15000],
      [w - ((i + 0.5) * w) / n, 13000],
    ]).flat();
    const src = `plan "Row" {
  units mm
  ${wallOf(TURNS[0]!, "s", box(0, 0, w, 4000), true)}
  ${wallOf(TURNS[0]!, "z", [[w, 4000], ...teeth, [0, 15000], [0, 4000]], false, "exterior thickness 20")}
  ${Array.from({ length: m }, (_, i) => `room id=r${i} at (${i * 3000},0) size 3000x4000 label "R" uses living\n  ${i ? `wall partition thickness 100 { (${i * 3000},0) (${i * 3000},4000) }` : ""}`).join("\n  ")}
}`;
    takeCourtWork();
    expect(suggestTopology(src).some((x) => x.code === "W_NO_ENTRANCE")).toBe(true);
    const work = takeCourtWork();
    for (const [got, cap] of [
      [work.floor, MAX_FLOOR_WORK],
      [work.along, MAX_ALONG_WORK],
    ] as const) {
      expect(got).toBeGreaterThan(0);
      expect(got).toBeLessThanOrEqual(cap);
    }
  }, 30_000);
  /** A closed garden with a door, 1,990 free walls, and rooms drawn over all of them. */
  const covered = (rooms: number): string => `
    wall id=g exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
    for i in 0..1989 { wall exterior thickness 101 { (10000+(i%45)*1000, 10000+floor(i/45)*1000) (10500+(i%45)*1000, 10000+floor(i/45)*1000) } }
    ${rooms > 0 ? `for i in 0..${rooms - 1} { room at (-10000,-10000) size 80000x80000 label "R" uses living }` : ""}`;
  it("a storey past the cap is refused by counting: not one curve is built", () => {
    const src = `plan "B" {\n  units mm\n${covered(300)}\n  door id=d on g at 2000 width 900\n}`;
    const { ir } = resolvePlan(src);
    takeCourtWork();
    expect(storeyGroundOf(ir!).mayClose()).toBe(false);
    expect(takeCourtWork()).toEqual({ floor: 0, along: 0, curves: 0 });
  }, 30_000);
  it("nor for what lies under a court upstairs, and the court then keeps its doors", () => {
    const yard = (more: string): string =>
      house({ wall: [ROUND], front: false })
        .replace(/^plan "House" \{\n {2}units mm/, more)
        .replace(/\}$/, "");
    const two = (n: number): string => `plan "T" {
  units mm
  level 0 {
    ${Array.from({ length: n }, (_, i) => `room id=u${i} at (${20000 - i},0) size 9000x4000 label "U" uses living`).join("\n    ")}
    ${Array.from({ length: n }, (_, i) => `room id=v${i} at (${-30000 - i},7000) size 80000x1 label "V" uses living`).join("\n    ")}
  }
  level 1 {${yard("")}  }
}`;
    const cost = (n: number) => {
      const upper = resolvePlan(two(n)).levels[1]!.ir;
      takeCourtWork();
      const shut = storeyGroundOf(upper).mayClose();
      return { shut, curves: takeCourtWork().curves };
    };
    // Both lie over a room, so both are open; under the cap that was measured, past it only the storey's own floor was.
    const own = cost(400);
    const measured = cost(10);
    expect([own.shut, measured.shut]).toEqual([false, false]);
    const alone = resolvePlan(`plan "A" {\n  units mm\n${yard("")}}`).ir!;
    takeCourtWork();
    storeyGroundOf(alone).mayClose();
    expect(own.curves).toBe(takeCourtWork().curves);
    expect(measured.curves).toBeGreaterThan(own.curves);
  }, 30_000);
  it("a room's size, counted, is its region's own", () => {
    const { ir } = resolvePlan(`plan "S" {
  units mm
  room id=a at (0,0) size 3000x2000 label "A" uses living
  room id=b polygon (5000,0) (9000,0) (9000,4000) (7000,4000) (7000,2000) (5000,2000) label "B" uses living
  room id=c circle at (15000,2000) radius 1500 label "C" uses living
}`);
    const rooms = ir!.elements.filter((e): e is RRoom => e.kind === "room");
    expect(rooms).toHaveLength(3);
    const twice = { ...rooms[1]!, poly: rooms[1]!.poly!.flatMap((p) => [p, { ...p }]) };
    const bowed: RRoom = {
      ...rooms[0]!,
      edges: [
        { t: "line", a: { x: 0, y: 0 }, b: { x: 3000, y: 0 } },
        { t: "line", a: { x: 3000, y: 0 }, b: { x: 3000, y: 0 } },
        { t: "line", a: { x: 3000, y: 0 }, b: { x: 0, y: 2000 } },
        { t: "line", a: { x: 0, y: 2000 }, b: { x: 0, y: 0 } },
      ],
    };
    for (const r of [...rooms, twice, bowed]) {
      const { curves, insideCost, box: b } = roomRegion(r);
      expect(roomRegionSize(r), r.id).toEqual({ curves: curves.length, insideCost, box: b });
    }
  });
  it("each line has its share, whatever was asked before it; past it no stretch is named", () => {
    const line = { a: { x: -1000, y: 11500 }, b: { x: 41000, y: 11500 } };
    const ask = (rooms: number): number => {
      const ground = storeyGroundOf(resolvePlan(zigzag(100, rooms, -7000)).ir!);
      takeCourtWork();
      const got = ground.closedAlong(line.a, line.b).length;
      const { along } = takeCourtWork();
      expect(along * 2 * 4 * rooms).toBeLessThanOrEqual(MAX_ALONG_WORK);
      expect(ground.closedAlong(line.a, line.b).length).toBe(got);
      expect(takeCourtWork().along).toBe(0);
      return got;
    };
    // The garden lies in the 99 gaps between teeth, and half a gap at each end.
    expect(ask(1)).toBe(101);
    expect(ask(40)).toBe(0);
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

/** `src` as one storey's body. */
const bodyOf = (src: string): string => src.slice(src.indexOf("units mm") + 8, src.lastIndexOf("}"));
const levels = (...bodies: string[]): string =>
  `plan "L" {\n  units mm\n${bodies.map((b, i) => `  level ${i} {\n${b}\n  }`).join("\n")}\n}`;
const upper = (src: string) => describePlan(src).levels![1]!.access;

for (const t of ALL)
  describe(`the wall below shows beside a court upstairs, ${t.name} (RM9.620)`, () => {
    /** A house of two storeys, and upstairs a walled yard beside it (x > 6000), over nothing but what `under` draws. */
    const beside = (low: number, high: number, under = "", off = 0): string =>
      levels(
        `room id=g ${rect(t, 0, 0, 6000, 5000)} label "G" uses living
    ${wallOf(t, "w0", box(0, 0, 6000, 5000), true, `exterior thickness ${low}`)}
    ${doorAt(t, "front", 2500, 0)}
    stair id=st ${rect(t, 500, 500, 1000, 2600)} dir up
    ${under}`,
        `room id=u ${rect(t, 0, 0, 6000 + off, 5000)} label "U" uses living
    ${wallOf(t, "w1", box(0, 0, 6000 + off, 5000), true, `exterior thickness ${high}`)}
    ${wallOf(
      t,
      "yw",
      [
        [6000 + off, 0],
        [10000, 0],
        [10000, 5000],
        [6000 + off, 5000],
      ],
      false,
      `exterior thickness ${high}`,
    )}
    ${doorAt(t, "yd", 6000 + off, 2500)}
    stair id=st ${rect(t, 500, 500, 1000, 2600)} dir down`,
      );
    it("a wall below thicker than the one on it is no roof, however little or much", () => {
      for (const [low, high] of [
        [200, 200],
        [201, 200],
        [300, 200],
        [600, 100],
        [200, 300],
      ] as const)
        expect(upper(beside(low, high)).entrances, `${low} under ${high}`).toEqual([]);
      // Nor is a wall that stands flush with the outer or the inner face of the one below.
      for (const off of [-100, 100]) expect(upper(beside(300, 100, "", off)).entrances, `${off}`).toEqual([]);
    });
    it("a room's floor or a walled-in region below still is one, a strip of it or all", () => {
      const lean = `room id=lean ${rect(t, 6000, 0, 400, 5000)} label "Lean" uses storage`;
      expect(upper(beside(300, 200, lean)).entrances).toEqual(["yd"]);
      const court = wallOf(t, "cw", [
        [6000, 0],
        [10000, 0],
        [10000, 5000],
        [6000, 5000],
      ]);
      expect(upper(beside(300, 200, court)).entrances).toEqual(["yd"]);
    });
  });

for (const t of ALL)
  describe(`a terrace drawn as a room, open to the outside, ${t.name} (RM9.620)`, () => {
    const terrace = (more = ""): string =>
      `room id=terrace ${rect(t, 8000, 0, 3000, 5000)} label "Terrace" uses living
  ${doorAt(t, "td", 8000, 2500)}
  ${more}`;
    const back = doorAt(t, "back", 2500, 5000);
    const plan = (more: string, o: Yard = {}): string =>
      house({ wall: [ROUND], front: false, back: false, more: `${back}\n  ${more}`, ...o }, t);
    const front = doorAt(t, "front", 2000, 0);
    it("the court is shut where the front door leads to every room", () => {
      const src = plan(terrace(front));
      expect(access(src).entrances).toEqual(["front"]);
      expect(closedOf(src)).toEqual({ back: "yard" });
      expect(access(src).rooms.every((r) => r.reachable)).toBe(true);
      expect(exits(src)).toEqual(["front"]);
      expect(codes(src)).not.toContain("W_ROOM_UNREACHABLE");
    });
    it("it keeps its doors where a room has no other way in than the terrace", () => {
      expect(access(plan(terrace())).entrances).toEqual(["back"]);
      // The front door leads to the hall alone; the living room is reached over the terrace, and has a door onto the court.
      const parted = plan(terrace(`${front}\n  ${doorAt(t, "lb", 6000, 5000)}`))
        .replace(/^ *opening id=through.*$/m, "")
        .replace(back, "");
      expect(access(parted).entrances.sort()).toEqual(["front", "lb"]);
      expect(codes(parted)).not.toContain("W_ROOM_UNREACHABLE");
      // With a door from the hall onto the court too, every room is reached over it, and it is shut.
      expect(access(parted.replace(front, `${front}\n  ${back}`)).entrances).toEqual(["front"]);
    });
    it("a front door that may be none does not count: onto a balcony, onto water", () => {
      for (const kind of ["balcony", "water"]) {
        const src = plan(terrace(`${front}\n  outdoor id=o ${kind} ${rect(t, 0, -3100, 4000, 3000)}`));
        expect(access(src).entrances, kind).toContain("back");
      }
    });
    it("a gate from the court into an open carport opens the court, front door or not", () => {
      const car = `room id=car ${rect(t, 0, 11000, 4000, 4000)} label "Carport" uses garage
  ${doorAt(t, "gate", 2000, 11000)}`;
      expect(access(plan(`${front}\n  ${car}`)).entrances.sort()).toEqual(["back", "front", "gate"]);
      // Two of them in a row lead out as one does.
      const far = `${car.replace("id=car", "id=shed")}
  room id=out ${rect(t, 0, 15000, 4000, 3000)} label "Out" uses garage`;
      expect(access(plan(`${front}\n  ${far}`)).entrances).toContain("back");
    });
  });

for (const t of ALL)
  it(`a door onto undrawn floor indoors leads nowhere out of doors, ${t.name} (RM9.620)`, () => {
    /** The hall stops 1 m short of the partition, whose opening leads into the strip nobody drew. */
    const src = (more: string): string =>
      house({ wall: [ROUND], front: false, back: false, more }, t).replace(
        `room id=hall ${rect(t, 0, 0, 4000, 5000)}`,
        `room id=hall ${rect(t, 0, 0, 3000, 5000)}`,
      );
    const doors = `${doorAt(t, "front", 2000, 0)}
  ${doorAt(t, "back", 6000, 5000)}
  ${doorAt(t, "lb", 2000, 5000)}`;
    expect(src("")).toContain(`room id=hall ${rect(t, 0, 0, 3000, 5000)}`);
    expect(access(src(doors)).entrances).toEqual(["front"]);
    expect(Object.keys(closedOf(src(doors))).sort()).toEqual(["back", "lb"]);
    // A door from the street into that strip makes it a way in, and the hall lies open to it.
    const street = `door id=sg at ${at(t, [3500, 0])} width 500`;
    expect(access(src(`${doors}\n  ${street}`)).entrances).toEqual(expect.arrayContaining(["front", "back", "lb"]));
  });

describe("a room that lies open on another storey (RM9.620)", () => {
  const stair = (dir: string): string => `stair id=st at (500,500) size 1000x2600 dir ${dir}`;
  const porch = (dir: string) => `room id=porch at (0,0) size 8000x5000 label "Porch" uses hall\n    ${stair(dir)}`;
  it("a front door that leads to every room shuts the court below it; without one the court stays a way in", () => {
    const two = (front: boolean): string =>
      levels(bodyOf(house({ wall: [ROUND], front, more: stair("up") })), porch("down"));
    expect(describePlan(two(true)).levels![0]!.access.entrances).toEqual(["front"]);
    expect(describePlan(two(false)).levels![0]!.access.entrances).toEqual(["back"]);
    expect(codes(two(true))).not.toContain("W_ROOM_UNREACHABLE");
  });
  it("a component with a terrace and a court, placed twice, turned and mirrored", () => {
    const src = (how: string, front: string): string => `plan "P" {
  units mm
  component house() {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
    wall id=garden exterior thickness 200 { (0,5000) (0,11000) (8000,11000) (8000,5000) }
    room id=hall at (0,0) size 8000x5000 label "" uses hall
    room id=terrace at (8000,0) size 3000x5000 label "露台" uses living
    door id=td on shell at 10500 width 900
    door id=back on shell at 17000 width 900
    ${front}
  }
  place house() as a at (0,0) ${how}
  place house() as b at (40000,0)
}`;
    for (const how of ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y"]) {
      expect(access(src(how, "door id=front on shell at 2000 width 1000")).entrances, how).toEqual([
        "a.front",
        "b.front",
      ]);
      expect(access(src(how, "")).entrances, how).toEqual(["a.back", "b.back"]);
    }
  });
});

describe("the walls near a room are the ones counted for it (RM9.620)", () => {
  /** A shell of `n` edges round 150 rooms in one hall, and a court of 2.5 x 3 m among them. `gap` leaves the court open. */
  const round = (n: number, more = "", x0 = 0): string => {
    const [R, w, h] = [30000, 2500, 3000];
    const ring = Array.from({ length: n }, (_, i): P => {
      const a = (2 * Math.PI * i) / n;
      return [x0 + Math.round(R * Math.cos(a)), Math.round(R * Math.sin(a))];
    });
    const cells = Array.from(
      { length: 151 },
      (_, i): P => [x0 - 18750 + (i % 15) * w, -15000 + Math.floor(i / 15) * h],
    );
    const [cx, cy] = cells[82]!;
    return `
  ${wallOf(TURNS[0]!, "ring", ring, true)}
  ${wallOf(TURNS[0]!, "court", box(cx, cy, w, h), true)}
  ${cells
    .filter((_, i) => i !== 82)
    .map(([x, y], i) => `room id=r${i} at (${x},${y}) size ${w}x${h} label "R" uses living`)
    .join("\n  ")}
  door id=cd on court at 1200 width 900
  ${more}`;
  };
  const plan = (body: string): string => `plan "Round" {\n  units mm\n${body}\n}`;
  it("150 rooms in a shell of 200 edges are read, under the cap", () => {
    takeCourtWork();
    expect(closedOf(plan(round(200)))).toEqual({ cd: "@cd" });
    const { floor } = takeCourtWork();
    expect(floor).toBeGreaterThan(0);
    expect(floor).toBeLessThanOrEqual(MAX_FLOOR_WORK);
  }, 30_000);
  it("and as a shell of few edges is: a gate, a room that runs out through the shell", () => {
    // The ring of 24 edges was read before any curve was left out of the count.
    const spill = (x: number): string => `room id=spill at (${x},-1000) size 9000x2000 label "S" uses living`;
    for (const [more, want] of [
      ["", ["cd"]],
      ["stair id=st at (-650,900) size 1000x1400 dir up", []],
      // No wall parts it from the hall: kept inside the shell the court is shut, run out through it, it is not.
      [spill(20000), ["cd"]],
      [spill(25000), []],
    ] as const)
      for (const n of [24, 200]) expect(Object.keys(closedOf(plan(round(n, more)))), `${n}: ${more}`).toEqual(want);
  }, 30_000);

  for (const t of TURNS.slice(0, 3))
    it(`a shell of 20 bows: the bow a bay runs out through is kept, the others are left out, ${t.name}`, () => {
      const bows = Array.from({ length: 20 }, (_, i) => `arc ${at(t, [2000 * i + 2000, 0])} radius 1000 cw`).join(" ");
      /** A bay in the bow over x = 20000 to 22000, whose outer face stands 923 mm out at the bay's corners. */
      const src = (depth: number): string => `plan "Bows" {
  units mm
  wall id=shell exterior thickness 100 { ${at(t, [0, 0])} ${bows} ${run(t, [
    [40000, 10000],
    [0, 10000],
  ])} close }
  ${wallOf(
    t,
    "sill",
    [
      [20000, 0],
      [22000, 0],
    ],
    false,
    "partition thickness 100",
  )}
  ${wallOf(t, "court", box(20000, 6000, 2000, 2500), true, "exterior thickness 100")}
  ${Array.from({ length: 20 }, (_, i) => `room id=h${i} ${rect(t, 2000 * i, 0, 2000, 6000)} label "H" uses living`).join("\n  ")}
  room id=bay ${rect(t, 20500, -depth, 1000, depth)} label "Bay" uses living
  opening id=bo at ${at(t, [21000, 0])} width 800
  door id=cd at ${at(t, [21000, 6000])} width 900
}`;
      takeCourtWork();
      expect(Object.keys(closedOf(src(900)))).toEqual(["cd"]);
      // Every room against the 20 bows of each face of the shell would be more than 21 x 40 curves.
      expect(takeCourtWork().curves).toBeLessThan(21 * 40);
      expect(access(src(950)).entrances).toEqual(["cd"]);
    });

  describe("one building has one cap", () => {
    // Beside one another, so that no court lies over a storey below.
    const tower = (n: number): string => levels(...Array.from({ length: n }, (_, i) => round(500, "", i * 100000)));
    const shut = (src: string, order: (n: number) => number[]): boolean[] => {
      const irs = resolvePlan(src).levels.map((l) => l.ir);
      const out: boolean[] = [];
      for (const i of order(irs.length)) out[i] = storeyGroundOf(irs[i]!).mayClose();
      return out;
    };
    it("its storeys share it from the lowest up, whichever is asked first", () => {
      const src = tower(8);
      takeCourtWork();
      const up = shut(src, (n) => Array.from({ length: n }, (_, i) => i));
      expect(takeCourtWork().floor).toBeLessThanOrEqual(MAX_FLOOR_WORK);
      const first = up.indexOf(false);
      expect(first).toBeGreaterThan(0);
      expect(up.slice(first).some(Boolean)).toBe(false);
      expect(shut(src, (n) => Array.from({ length: n }, (_, i) => n - 1 - i))).toEqual(up);
      expect(takeCourtWork().floor).toBeLessThanOrEqual(MAX_FLOOR_WORK);
    }, 30_000);
  });
  it("and one share for the hints' lines: a storey with many rooms leaves less to each line of the others", () => {
    const zig = (rooms: number): string => {
      const teeth = Array.from({ length: 100 }, (_, i): P[] => [
        [i * 400, 10000],
        [i * 400 + 200, 13000],
      ]).flat();
      return `${wallOf(TURNS[0]!, "z", [...teeth, [40000, 10000], [40000, 30000], [0, 30000]], true, "exterior thickness 20")}
    ${Array.from({ length: rooms }, (_, i) => `room id=r${i} at (${-3000 + i},${2000 - i}) size 46000x3000 label "R" uses living`).join("\n    ")}`;
    };
    const ask = (rooms: number): { got: number; along: number } => {
      const ir = resolvePlan(levels(zig(1), zig(rooms))).levels[0]!.ir;
      takeCourtWork();
      const got = storeyGroundOf(ir).closedAlong({ x: -1000, y: 11500 }, { x: 41000, y: 11500 }).length;
      return { got, along: takeCourtWork().along };
    };
    expect(ask(1).got).toBe(101);
    const many = ask(40);
    expect(many.got).toBe(0);
    expect(many.along * 2 * 4 * 41).toBeLessThanOrEqual(MAX_ALONG_WORK);
  }, 30_000);
  it("which rooms the doors lead to is paid for first; past the cap the court keeps its doors", () => {
    /** A hall with `n` corners along the court and `doors` more doors on the street, and an open terrace. */
    const src = (n: number, doors: number): string => {
      const comb = Array.from({ length: n }, (_, i): P => [8000 - Math.round((i * 8000) / n), 5000 - 200 * (i % 2)]);
      return `plan "Doors" {
  units mm
  ${wallOf(TURNS[0]!, "shell", box(0, 0, 8000, 5000), true)}
  ${wallOf(TURNS[0]!, "g0", ROUND)}
  room id=hall polygon ${run(TURNS[0]!, [[0, 0], [8000, 0], ...comb, [0, 5000]])} label "H" uses hall
  room id=terrace at (8000,0) size 3000x5000 label "T" uses living
  door id=td on shell at 10500 width 900
  door id=front on shell at 500 width 900
  door id=back on shell at 17000 width 900
  ${Array.from({ length: doors }, (_, i) => `door id=x${i} on shell at ${1200 + i * 25} width 20`).join("\n  ")}
}`;
    };
    takeCourtWork();
    expect(Object.keys(closedOf(src(200, 10)))).toEqual(["back"]);
    expect(takeCourtWork().floor).toBeLessThanOrEqual(MAX_FLOOR_WORK);
    expect(closedOf(src(200, 200))).toEqual({});
    expect(takeCourtWork().floor).toBeLessThanOrEqual(MAX_FLOOR_WORK);
  }, 30_000);
  it("past a hint's share `suggest` still offers no door onto a court that `describe` calls closed", () => {
    /** A house with a door onto its yard alone, whose far wall has 250 edges, and `n` rooms upstairs. */
    const src = (n: number): string => {
      const teeth = Array.from({ length: 125 }, (_, i): P[] => [
        [8000 - 64 * i, 11000],
        [7968 - 64 * i, 10800],
      ]).flat();
      return levels(
        `${wallOf(TURNS[0]!, "shell", box(0, 0, 8000, 5000), true)}
    ${wallOf(TURNS[0]!, "g0", [[8000, 5000], ...teeth, [0, 11000], [0, 5000]], false, "exterior thickness 4")}
    room id=hall at (0,0) size 8000x5000 label "H" uses hall
    door id=back on shell at 15000 width 900`,
        `for i in 0..${n - 1} { room at (20000+(i%40)*1000, floor(i/40)*1000) size 1000x1000 label "R" uses storage }`,
      );
    };
    // 640 rooms upstairs leave a line along the back of the house just enough, 670 just too little. A share or a cost
    // that moves by 3 % fails here: choose the two counts again, on either side of it.
    const [under, past] = [640, 670];
    const ground = storeyGroundOf(resolvePlan(src(1)).levels[0]!.ir);
    ground.mayClose();
    takeCourtWork();
    expect(ground.closedAlong({ x: 0, y: 5200 }, { x: 8000, y: 5200 })).toHaveLength(1);
    const cost = takeCourtWork().along;
    // Two lines an edge, four edges a room, the hall's among them, and one edge to spare.
    const used = [under, past].map((n) => (cost * 2 * (4 * (n + 1) + 1)) / MAX_ALONG_WORK);
    expect(used[0]).toBeGreaterThan(0.97);
    expect(used[0]).toBeLessThan(1);
    expect(used[1]).toBeGreaterThan(1);
    expect(used[1]).toBeLessThan(1.03);

    /** Does each place offered, written into the plan, make a way in, as `describe` reads it? Up to the first that does not. */
    const waysIn = (n: number): boolean[] => {
      const places = suggestTopology(src(n))
        .filter((x) => x.code === "W_NO_ENTRANCE")
        .flatMap((x) => x.candidates);
      const out: boolean[] = [];
      for (const c of places) {
        const done = src(n).replace(/(door id=back.*)/, `$1\n    ${c.insertText}`);
        out.push(describePlan(done).levels![0]!.access.hasEntrance);
        if (!out.at(-1)) break;
      }
      return out;
    };
    expect(describePlan(src(past)).levels![0]!.access.edges[0]!.closedGround).toBe("@back");
    // Past the share the lines are not read, but each place is tried in the plan before it is offered.
    for (const n of [under, past]) {
      const all = waysIn(n);
      expect(all.length, `${n} rooms`).toBeGreaterThan(0);
      expect(all, `${n} rooms`).not.toContain(false);
    }
  }, 30_000);
});
