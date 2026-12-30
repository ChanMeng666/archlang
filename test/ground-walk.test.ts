/** ground shut off from the street is no way in: fences, walls and water close it, a gate, a gap and undrawn ground do not (RM1.3e). */

import { describe, expect, it, vi } from "vitest";
import * as polygon from "../src/geometry/polygon.js";
import { readFileSync } from "node:fs";
import { describe as describePlan, lint, lintWithCoverage, resolvePlan, suggestTopology } from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { storeyGroundOf, takeGroundWork } from "../src/analyze/ground-walk.js";
import { openGround } from "../src/lint/ground-hint.js";
import { closedGroundWork } from "./helpers/ground-work.js";
import { DEFAULT_BODY_RADIUS_MM } from "../src/analyze/nav-grid.js";
import { MAX_GROUND_WORK, MIN_GAP_MM } from "../src/analyze/ground-walk.js";
import { CATALOG_CATEGORIES, fixtureSpec } from "../src/fixtures-catalog.js";
import { OUTDOOR_KINDS } from "../src/ast.js";
import { groundRoute } from "../src/elements/outdoor.js";

type P = [number, number];
/** How a plan is turned: each point of the south-facing house, mapped. */
interface Turn {
  name: string;
  p(q: P): P;
  /** The gate's `rotate` for a leaf along the back garden's far (or front) edge. */
  rotate: number;
}
const TURNS: Turn[] = [
  { name: "as drawn", p: ([x, y]) => [x, y], rotate: 0 },
  { name: "a quarter turn", p: ([x, y]) => [-y, x], rotate: 90 },
  { name: "a half turn", p: ([x, y]) => [-x, -y], rotate: 180 },
  { name: "mirrored", p: ([x, y]) => [-x, y], rotate: 0 },
];
const pts = (t: Turn, ps: P[]): string =>
  ps
    .map((q) =>
      t
        .p(q)
        .map((n) => n + 0)
        .join(","),
    )
    .map((s) => `(${s})`)
    .join(" ");
const rect = (t: Turn, x: number, y: number, w: number, h: number): string => {
  const [a, b] = [t.p([x, y]), t.p([x + w, y + h])];
  return `at (${Math.min(a[0], b[0]) + 0},${Math.min(a[1], b[1]) + 0}) size ${Math.abs(a[0] - b[0])}x${Math.abs(a[1] - b[1])}`;
};

const ROUND: P[] = [
  [-2000, 5000],
  [-2000, 12000],
  [10000, 12000],
  [10000, 5000],
];

interface Site {
  /** The drive in front of the house; `null` draws no street or path. */
  drive?: string | null;
  /** The back fence's points, run by run. */
  fence?: P[][];
  /** More statements, from the turn. */
  more?: (t: Turn) => string;
  front?: boolean;
}
/** A house 8 x 5 m with a street in front (y < 0), a lawn behind (y > 5000), and doors both ways. */
const house = (s: Site, t: Turn = TURNS[0]!): string => `plan "House" {
  units mm
  wall id=shell exterior thickness 200 { ${pts(t, [
    [0, 0],
    [8000, 0],
    [8000, 5000],
    [0, 5000],
  ])} close }
  wall id=mid partition thickness 100 { ${pts(t, [
    [4000, 0],
    [4000, 5000],
  ])} }
  room id=hall ${rect(t, 0, 0, 4000, 5000)} label "Hall" uses hall
  room id=living ${rect(t, 4000, 0, 4000, 5000)} label "Living" uses living
  ${s.drive === null ? "" : `outdoor id=drive ${s.drive ?? "driveway"} ${rect(t, -2000, -6000, 12000, 5900)}`}
  outdoor id=lawn lawn ${rect(t, -2000, 5100, 12000, 6900)}
  ${(s.fence ?? []).map((f) => `fence { ${pts(t, f)} }`).join("\n  ")}
  ${s.more?.(t) ?? ""}
  ${s.front === false ? "" : "door id=front on shell at 2000 width 1000"}
  opening id=through on mid at 2500 width 1000
  door id=back on shell at 15000 width 900
}`;
const closedOf = (src: string): Record<string, string> =>
  Object.fromEntries(
    describePlan(src).access.edges.flatMap((e) => (e.closedGround === undefined ? [] : [[e.doorId, e.closedGround]])),
  );
/** The fence from wall to wall round the back lawn, closed onto the house's own corners. */
const SEALED: P[][] = [[[0, 5000], ...ROUND, [8000, 5000]]];

const gateTurns: Turn[] = [...TURNS, { name: "three quarter turns", p: ([x, y]) => [y, -x], rotate: 270 }];

describe.each(gateTurns)("a gate on a shallow yard, $name", (t) => {
  const shallow = (y: number): P[] => [
    [0, 5000],
    [-2000, 5000],
    [-2000, y],
    [10000, y],
    [10000, 5000],
    [8000, 5000],
  ];
  const slant: P[] = [
    [4000, 5000],
    [0, 8000],
    [0, 12000],
    [10000, 12000],
    [10000, 5000],
    [8000, 5000],
  ];
  const yard = (fence: P[][], x: number, y: number, width: number) =>
    house(
      {
        front: false,
        fence,
        more: (u) => `furniture garden_gate ${rect(u, x, y, width, width)} rotate ${u.rotate}`,
      },
      t,
    );

  it.each(["parallel", "slanted"])("keeps the %s fence's gate jambs clear of the nearby wall", (kind) => {
    const src = kind === "slanted" ? yard([slant], 2900, 5450, 1000) : yard([shallow(5500)], 2900, 5500, 1000);
    const d = describePlan(src);
    expect(d.ok).toBe(true);
    expect(d.access.entrances).toEqual(["back"]);
    expect(lint(src).map((w) => w.code)).not.toContain("W_NO_ENTRANCE");
  });

  it("opens the full projected width even when the centre of the leaf is blocked", () => {
    // A tiny cut at the crossing would be entirely inside this fenced rectangle.
    const island: P[] = [
      [3300, 5200],
      [3500, 5200],
      [3500, 5700],
      [3300, 5700],
      [3300, 5200],
    ];
    const back = (y: number) => {
      const d = describePlan(yard([slant, island], 2900, y, 1000));
      expect(d.ok).toBe(true);
      expect(d.access.closed_ground_omitted).toBeUndefined();
      return d.access.entrances;
    };
    expect(back(5450)).toEqual(["back"]);
    // At the left end of the leaf (x=2900) the slant is at y=5825.
    expect(back(5826)).toEqual(["back"]);
    expect(back(5827)).toEqual([]);
  });

  it("names the offset on the courtyard side of the fence and clears it when aligned", () => {
    const warning = (y: number) => {
      const src = yard([shallow(7000)], 2000, y, 1200);
      expect(describePlan(src).ok).toBe(true);
      return lint(src).find((w) => w.code === "W_NO_ENTRANCE");
    };
    expect(warning(5800)?.hints?.[0]).toContain("its back edge stands 1200 mm off the line");
    expect(warning(7000)).toBeUndefined();
  });
});

describe("what is declared (RM1.3e, RM-D438)", () => {
  it("a street or a path is drawn with paving, gravel or a driveway", () => {
    expect(OUTDOOR_KINDS.filter(groundRoute)).toEqual(["paving", "gravel", "driveway"]);
  });
  it("one family lets a person through a fence: the garden gate, under both its words", () => {
    expect(CATALOG_CATEGORIES.filter((c) => fixtureSpec(c)?.passage)).toEqual(["garden_gate", "yard_gate"]);
  });
  it("the gap is the walking body's width", () => {
    expect(MIN_GAP_MM).toBe(2 * DEFAULT_BODY_RADIUS_MM);
  });
});

for (const t of TURNS)
  describe(`a back door onto a lawn, ${t.name}`, () => {
    it("is no way in behind an unbroken fence, and names the lawn", () => {
      const s = describePlan(house({ fence: SEALED }, t));
      expect(s.access.entrances).toEqual(["front"]);
      expect(s.access.edges.find((e) => e.doorId === "back")).toMatchObject({
        between: ["", "living"],
        exterior: false,
        closedGround: "lawn",
      });
      // Reached from the front door, through the hall.
      expect(s.access.rooms.find((r) => r.id === "living")).toMatchObject({ reachable: true, depthFromEntrance: 2 });
      expect(s.doors.find((d) => d.id === "back")!.between).toContain("exterior");
    });
    it("is a way in where no street or path is drawn, as before", () => {
      for (const drive of [null, "lawn", "patio"])
        expect(describePlan(house({ fence: SEALED, drive }, t)).access.entrances).toEqual(["front", "back"]);
    });
    it("is a way in with no fence, though the lawn touches no drive: undrawn ground is crossed", () => {
      expect(closedOf(house({}, t))).toEqual({});
    });
    it("a garden_gate on the fence line opens it; the same piece beside a fence it does not run along does not", () => {
      const gate = (at: string, rotate: number, word = "garden_gate") => `furniture ${word} ${at} rotate ${rotate}`;
      // The leaf is on the piece's back edge, which lies on the far fence.
      const far = (u: Turn) => rect(u, 3000, 12000, 1200, 1200);
      expect(closedOf(house({ fence: SEALED, more: (u) => gate(far(u), u.rotate) }, t))).toEqual({});
      expect(closedOf(house({ fence: SEALED, more: (u) => gate(far(u), u.rotate, "yard_gate") }, t))).toEqual({});
      // Turned square to the fence, its side is what touches it.
      expect(closedOf(house({ fence: SEALED, more: (u) => gate(far(u), (u.rotate + 90) % 360) }, t))).toEqual({
        back: "lawn",
      });
      // Set back from the fence, it opens nothing.
      const off = (u: Turn) => rect(u, 3000, 9000, 1200, 1200);
      expect(closedOf(house({ fence: SEALED, more: (u) => gate(off(u), u.rotate) }, t))).toEqual({ back: "lawn" });
      // Another piece in its place opens nothing.
      expect(closedOf(house({ fence: SEALED, more: (u) => gate(far(u), u.rotate, "shed") }, t))).toEqual({
        back: "lawn",
      });
    });
    it("opens only along the closed leaf, within 1 mm on either side, even inside the swing", () => {
      const yard = (offset: number) =>
        house(
          {
            fence: SEALED,
            front: false,
            more: (u) => `furniture garden_gate ${rect(u, 3000, 12000 + offset, 1200, 1200)} rotate ${u.rotate}`,
          },
          t,
        );
      for (const offset of [-1201, -600, -2, -1, 0, 1, 2]) {
        const src = yard(offset);
        const result = describePlan(src);
        expect(result.ok).toBe(true);
        const open = Math.abs(offset) <= 1;
        expect(result.access.entrances, String(offset)).toEqual(open ? ["back"] : []);
        const warning = lint(src).find((d) => d.code === "W_NO_ENTRANCE");
        expect(!!warning).toBe(!open);
        if (offset === -600) expect(warning?.hints?.[0]).toContain("back edge stands 600 mm off the line");
      }
    });
    it("a gap closes under 600 mm and opens at it, between two runs and between a run and the wall", () => {
      const runs = (gap: number): P[][] => [
        [
          [0, 5000],
          [-2000, 5000],
          [-2000, 12000],
          [4000, 12000],
        ],
        [
          [4000 + gap, 12000],
          [10000, 12000],
          [10000, 5000],
          [8000, 5000],
        ],
      ];
      expect(closedOf(house({ fence: runs(599) }, t))).toEqual({ back: "lawn" });
      expect(closedOf(house({ fence: runs(600) }, t))).toEqual({});
      // The wall's face stands 100 off its line, so a fence ending at 8100 + gap leaves the gap.
      const short = (gap: number): P[][] => [[[0, 5000], ...ROUND, [8100 + gap, 5000]]];
      expect(closedOf(house({ fence: short(599) }, t))).toEqual({ back: "lawn" });
      expect(closedOf(house({ fence: short(600) }, t))).toEqual({});
    });
    it("a fence that stops at the wall's face closes; a fence across one open lawn cuts it in two", () => {
      expect(closedOf(house({ fence: [[[-100, 5000], ...ROUND, [8100, 5000]]] }, t))).toEqual({ back: "lawn" });
      // The door is in the near half, which the far fence alone does not shut in.
      expect(
        closedOf(
          house(
            {
              fence: [
                [
                  [-2000, 9000],
                  [10000, 9000],
                ],
              ],
            },
            t,
          ),
        ),
      ).toEqual({});
    });
    it("a path inside the fence keeps it a way in; one a later surface covers does not", () => {
      const path = (u: Turn) => `outdoor id=path gravel ${rect(u, 5000, 8000, 1000, 2000)}`;
      expect(closedOf(house({ fence: SEALED, more: path }, t))).toEqual({});
      const hidden = (u: Turn) => `${path(u)}\n  outdoor id=bed planting ${rect(u, 4500, 7500, 2000, 3000)}`;
      expect(closedOf(house({ fence: SEALED, more: hidden }, t))).toEqual({ back: "lawn" });
    });
    it("only exposed water stops a narrow gap at a fence end", () => {
      const entrance = (gap: number, layers: string) => {
        const result = describePlan(
          house(
            {
              front: false,
              fence: [
                [
                  [0, 5000],
                  [-2000, 5000],
                  [-2000, 12000],
                  [4000, 12000],
                ],
                [
                  [4000 + gap, 12000],
                  [10000, 12000],
                  [10000, 5000],
                  [8000, 5000],
                ],
              ],
              more: () => layers,
            },
            t,
          ),
        );
        expect(result.ok).toBe(true);
        expect(result.access.closed_ground_omitted).toBeUndefined();
        return result.access.entrances;
      };
      const patch = rect(t, 4000, 11600, 500, 800);
      expect(entrance(500, `outdoor water ${patch}\n  outdoor deck ${patch}`)).toEqual([]);
      expect(entrance(500, `outdoor deck ${patch}\n  outdoor water ${patch}`)).toEqual([]);
      // The deck hides the middle of each long bank. Each tip is 360 mm from the bank's
      // line, so the two exposed ends are exactly 600 mm away at a half-width of 480.
      const bridge = (half: number) =>
        `outdoor water ${rect(t, 4360, 11000, 600, 2000)}\n  outdoor deck ${rect(t, 4300, 12000 - half, 720, 2 * half)}`;
      expect(entrance(1320, bridge(479))).toEqual([]);
      expect(entrance(1320, bridge(480))).toEqual(["back"]);
    });
    it("water closes ground as a fence does, and a deck laid over it is a bridge", () => {
      const moat = (u: Turn) =>
        [
          rect(u, -3000, 5000, 1000, 8000),
          rect(u, 10000, 5000, 1000, 8000),
          rect(u, -3000, 12000, 14000, 1000),
          rect(u, -3000, 4000, 3100, 1000),
          rect(u, 7900, 4000, 3100, 1000),
        ]
          .map((r, i) => `outdoor id=m${i} water ${r}`)
          .join("\n  ");
      expect(closedOf(house({ more: moat }, t))).toEqual({ back: "lawn" });
      const bridge = (u: Turn) => `${moat(u)}\n  outdoor id=bridge deck ${rect(u, 3000, 11900, 1000, 1200)}`;
      expect(closedOf(house({ more: bridge }, t))).toEqual({});
    });
    it("a garden wall closes, and a door in it with no room on either side opens it", () => {
      const wall = (u: Turn) =>
        `wall id=garden exterior thickness 200 { ${pts(u, [[0, 5000], ...ROUND, [8000, 5000]])} }`;
      expect(closedOf(house({ more: wall }, t))).toEqual({ back: "lawn" });
      for (const way of ["door", "opening"])
        expect(
          closedOf(house({ more: (u) => `${wall(u)}\n  ${way} id=yard on garden at 15000 width 900` }, t)),
        ).toEqual({});
      // A window lets no one through.
      expect(closedOf(house({ more: (u) => `${wall(u)}\n  window id=w on garden at 15000 width 900` }, t))).toEqual({
        back: "lawn",
      });
    });
  });

describe("a door in a garden wall is a way, however narrow (review of 10d798e5)", () => {
  const t = TURNS[0]!;
  const walled = (thickness: number, way: string) =>
    house({
      more: () =>
        `wall id=garden exterior thickness ${thickness} { ${pts(t, [[0, 5000], ...ROUND, [8000, 5000]])} }\n  ${way}`,
    });
  for (const thickness of [200, 300])
    for (const width of [600, 700, 750, 800, 900])
      it(`${width} wide in a ${thickness} wall`, () => {
        expect(closedOf(walled(thickness, ""))).toEqual({ back: "lawn" });
        for (const way of ["door", "opening"]) {
          expect(closedOf(walled(thickness, `${way} id=yard on garden at 15000 width ${width}`))).toEqual({});
          // Hard against the corner at (-2000,12000), where the next wall runs off.
          expect(closedOf(walled(thickness, `${way} id=yard on garden at ${9000 + width / 2} width ${width}`))).toEqual(
            {},
          );
        }
      });
  // The garden wall leaves the house's side walls, so its own ends stand there with the door beside them.
  const fromTheSide = (thickness: number, width: number, off: number, u = t) =>
    house(
      {
        more: () =>
          `wall id=garden exterior thickness ${thickness} { ${pts(u, [
            [0, 2500],
            [-2000, 2500],
            [-2000, 12000],
            [10000, 12000],
            [10000, 2500],
            [8000, 2500],
          ])} }
  door id=yard on garden at ${100 + off + width / 2} width ${width}`,
      },
      u,
    );
  for (const thickness of [200, 300])
    for (const width of [600, 700, 750])
      it(`${width} wide in a ${thickness} wall, beside the T where the wall leaves the house`, () => {
        for (const u of TURNS)
          for (const off of [0, 50]) expect(closedOf(fromTheSide(thickness, width, off, u)), u.name).toEqual({});
      });
  it("a gap the wall itself leaves is still measured between its faces", () => {
    const gap = (g: number) =>
      house({
        more: () =>
          `wall id=g1 exterior thickness 200 { (0,5000) (-2000,5000) (-2000,12000) (4000,12000) }
  wall id=g2 exterior thickness 200 { (${4000 + g},12000) (10000,12000) (10000,5000) (8000,5000) }`,
      });
    expect(closedOf(gap(799))).toEqual({ back: "lawn" });
    expect(closedOf(gap(800))).toEqual({});
  });
});

describe("an end that stands on a wall is not loose past it", () => {
  // The fence runs past the house's right side, whose partition ends in that side's wall.
  const passage = (x: number, more: string, t: Turn) =>
    house(
      {
        fence: [
          [
            [0, 5000],
            [-2000, 5000],
            [-2000, 12000],
            [x, 12000],
            [x, -6000],
          ],
        ],
        more: () => more,
      },
      t,
    );
  const cross = (t: Turn) =>
    `wall id=cross partition thickness 300 { ${pts(t, [
      [4000, 2500],
      [8000, 2500],
    ])} }`;
  for (const t of TURNS)
    it(`a partition inside closes no passage outside, ${t.name}`, () => {
      expect(closedOf(passage(8720, "", t))).toEqual({});
      expect(closedOf(passage(8720, cross(t), t))).toEqual({});
    });
  it("an end that does stand in the passage still closes a gap no body fits through", () => {
    // From the house's face at 8100: the stub's end is 599, then 600, short of the fence.
    const stub = (gap: number) =>
      passage(9400, `fence { (8000,2500) (${9400 - gap},2500) }\n  fence { (0,-6000) (9400,-6000) }`, TURNS[0]!);
    expect(closedOf(stub(599))).toEqual({ back: "lawn" });
    expect(closedOf(stub(600))).toEqual({});
  });
});

describe("each closed ground is its own", () => {
  const divide: P[] = [
    [4000, 5000],
    [4000, 12000],
  ];
  /** Two back gardens on one lawn, a door from each room onto its own, and no way between the rooms. */
  const gardens = (t: Turn, dividing: P[][], front = true) =>
    house({ fence: [...SEALED, ...dividing], front, more: () => "door id=hb on shell at 19000 width 900" }, t).replace(
      /\n[^\n]*id=through[^\n]*/,
      "",
    );
  const living = (src: string) => describePlan(src).access.rooms.find((r) => r.id === "living")?.reachable;
  for (const t of TURNS)
    it(`a fence with no gap between two gardens joins no rooms, ${t.name}`, () => {
      const src = gardens(t, [divide]);
      expect(src).not.toContain("id=through");
      expect(closedOf(src)).toEqual({ hb: "lawn#1", back: "lawn#2" });
      expect(living(src)).toBe(false);
      expect(lint(src).map((d) => d.code)).toContain("W_ROOM_UNREACHABLE");
      // With no dividing fence, or a gap in it, they are one garden and one name.
      for (const one of [[], [[divide[0]!, [4000, 11400] as P]]]) {
        expect(closedOf(gardens(t, one))).toEqual({ hb: "lawn", back: "lawn" });
        expect(living(gardens(t, one))).toBe(true);
      }
    });
  it("two leaves of one doorway onto two gardens are two doors, onto one a pair", () => {
    const leaves = (dividing: P[][]) =>
      describePlan(
        house({
          fence: [...SEALED, ...dividing],
          more: () =>
            "door id=l1 on shell at 17750 width 700 hinge left\n  door id=l2 on shell at 18450 width 700 hinge right",
        }),
      ).access.edges.filter((e) => /^l[12]$/.test(e.doorId));
    const down: P[] = [
      [2900, 5000],
      [2900, 12000],
    ];
    const one = leaves([]);
    const two = leaves([down]);
    expect([one.length, two.length]).toEqual([1, 2]);
    expect(two[0]!.closedGround).not.toBe(two[1]!.closedGround);
  });
  it("the hint clears the warning only on the side the street is on", () => {
    const src = gardens(TURNS[0]!, [divide], false);
    const d = lint(src).find((x) => x.code === "W_NO_ENTRANCE")!;
    expect(d.hints![0]).toContain("onto the closed ground of `lawn`");
    expect(d.hints![0]).toContain("on the side the street or path is on");
    const codes = (gate: string) =>
      lint(src.replace("outdoor id=lawn", `furniture garden_gate ${gate}\n  outdoor id=lawn`)).map((x) => x.code);
    expect(codes("at (1000,12000) size 1200x1200")).not.toContain("W_NO_ENTRANCE");
    // In the fence between the two: both stay shut.
    expect(codes("at (4000,8000) size 1200x1200 rotate 90")).toContain("W_NO_ENTRANCE");
  });
});

describe("a stair, a lift or an escalator out of doors leads off the ground (RM1.3e)", () => {
  const with_ = (more: string) => closedOf(house({ fence: SEALED, more: () => more }));
  it("opens the closed ground it stands on", () => {
    expect(with_("stair id=st at (1000,8000) size 1000x3000 dir up")).toEqual({});
    expect(with_("elevator id=st at (1000,8000) size 1500x1500")).toEqual({});
    expect(with_("escalator id=st at (1000,7000) size 1000x4500 dir up")).toEqual({});
  });
  it("opens nothing from inside the house, nor from past the fence", () => {
    expect(with_("stair id=st at (500,500) size 1000x3000 dir up")).toEqual({ back: "lawn" });
    expect(with_("stair id=st at (1000,13000) size 1000x3000 dir up")).toEqual({ back: "lawn" });
  });
  it("a basement whose sunken yard has a stair up to the street has a way in", () => {
    const yard = (more: string) => house({ fence: SEALED, front: false, more: () => more });
    expect(lint(yard("")).map((d) => d.code)).toContain("W_NO_ENTRANCE");
    expect(lint(yard("stair id=st at (1000,8000) size 1000x3000 dir up")).map((d) => d.code)).not.toContain(
      "W_NO_ENTRANCE",
    );
  });
});

describe("what reads the graph beside the entrances", () => {
  it.each(["courtyard-home", "row-houses"])("reads space syntax for %s", (f) => {
    const s = describePlan(readFileSync(`examples/showcase/${f}.arch`, "utf8"), { facts: ["syntax"] });
    expect(s.syntax, f).toBeDefined();
  });

  it("space syntax counts no closed ground as a space", () => {
    // exterior – hall – living, and a door from the living room onto the closed lawn: k = 3.
    // Hall is 1 from both others (mean 1); living is 1 and 2 (mean 1.5).
    const s = describePlan(house({ fence: SEALED }), { facts: ["syntax"] }).syntax!;
    expect([s.k, s.cycleRank]).toEqual([3, 0]);
    expect(s.rooms.map((r) => [r.id, r.depth, r.meanDepth])).toEqual([
      ["hall", 1, 1],
      ["living", 2, 1.5],
    ]);
  });
  /** The lawn goes round three sides, fenced from the front corners: only the front opens onto the street. */
  const around = (more: string, living = "living", hall = "hall") => `plan "Around" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=mid partition thickness 100 { (4000,0) (4000,5000) }
  room id=hall at (0,0) size 4000x5000 label "Hall" uses ${hall}
  room id=living at (4000,0) size 4000x5000 label "Living" uses ${living}
  outdoor id=drive driveway at (-2000,-6000) size 12000x5900
  outdoor id=lawn lawn at (-3000,100) size 14000x11900
  fence { (0,0) (-3000,0) (-3000,12000) (11000,12000) (11000,0) (8000,0) }
  ${more}
}`;
  const sites = (src: string, code: string) =>
    suggestTopology(src)
      .filter((s) => s.code === code)
      .flatMap((s) => s.candidates.map((c) => c.insertText));
  it("suggest sites no door onto the closed ground", () => {
    for (const [src, code] of [
      [around(""), "W_NO_ENTRANCE"],
      [around("door id=back on shell at 15000 width 900"), "W_NO_ENTRANCE"],
      [around("door id=front on shell at 2000 width 1000"), "W_ROOM_UNREACHABLE"],
    ] as const) {
      const got = sites(src, code);
      expect(got.length).toBeGreaterThan(0);
      for (const at of got) {
        const fixed = src.replace(/\n}$/, `\n  ${at}\n}`);
        expect(
          lint(fixed).map((d) => d.code),
          at,
        ).not.toContain(code);
        expect(at.startsWith("door on mid") || describePlan(fixed).access.entrances.length > 0, at).toBe(true);
      }
    }
  });
  it("the hint for a front door measures only wall the street reaches", () => {
    const src = around(
      "door id=front on shell at 2000 width 1000\n  door id=x on mid at 2500 width 900",
      "living",
      "bedroom",
    );
    const d = lint(src).find((x) => x.code === "W_ENTRANCE_INTO_PRIVATE")!;
    // The living room's 4 m on the street, not its 5 m on the garden.
    expect(d.hints!.join(" ")).toContain("a straight run of 4000 mm");
    expect(d.hints!.join(" ")).not.toContain("5000 mm");
  });
  it("names the gate that stands beside the fence and not on it", () => {
    const hint = (gate: string) =>
      lint(around(`door id=back on shell at 15000 width 900\n  ${gate}`))
        .filter((x) => x.code === "W_NO_ENTRANCE")
        .flatMap((x) => x.hints ?? [])[0];
    const off =
      "move the `garden_gate` at (3000,12040) (its back edge stands 40 mm off the line) onto the fence; or leave a gap";
    expect(hint("furniture garden_gate at (3000,12040) size 1200x1200")).toContain(off);
    // Following it, or standing a millimetre off, opens the fence.
    expect(hint("furniture garden_gate at (3000,12000) size 1200x1200")).toBeUndefined();
    expect(hint("furniture garden_gate at (3000,12001) size 1200x1200")).toBeUndefined();
    // Too far to be meant for the fence, or turned square to it: not named.
    expect(hint("furniture garden_gate at (3000,12700) size 1200x1200")).not.toContain("move the");
    expect(hint("furniture garden_gate at (3000,12040) size 1200x1200 rotate 90")).not.toContain("move the");
  });
});

describe("the warning and its remedies", () => {
  const only = house({ fence: SEALED, front: false });
  const codes = (src: string) => lint(src).map((d) => d.code);
  it("W_NO_ENTRANCE names the ground; each thing its hint offers clears it", () => {
    const d = lint(only).find((x) => x.code === "W_NO_ENTRANCE")!;
    expect(d.message).toBe(
      "The plan's only door to the outside opens onto ground shut off from the street or path the plan draws, so there is no way into the building.",
    );
    expect(d.hints![0]).toMatch(
      /^`back` opens onto the closed ground of `lawn`, .*gap of at least 600 mm.*`garden_gate`/,
    );
    const gate = "furniture garden_gate at (3000,12000) size 1200x1200";
    expect(codes(house({ fence: SEALED, front: false, more: () => gate }))).not.toContain("W_NO_ENTRANCE");
    const path = "outdoor paving at (6000,5100) size 1000x3000";
    expect(codes(house({ fence: SEALED, front: false, more: () => path }))).not.toContain("W_NO_ENTRANCE");
    expect(codes(house({ fence: SEALED }))).not.toContain("W_NO_ENTRANCE");
  });
  const hint = (src: string) =>
    lint(src)
      .find((x) => x.code === "W_NO_ENTRANCE")!
      .hints!.join(" ");
  it("a garden wall is opened by a gap or a door in it, and the hint offers no gate", () => {
    const walled = (more = "", ring: P[] = [...ROUND, [8000, 5000]]) =>
      house({
        front: false,
        more: (t) => `wall id=garden exterior thickness 200 { ${pts(t, [[0, 5000], ...ring])} }\n  ${more}`,
      });
    expect(hint(walled())).toContain("in the garden wall, or put a `door` or an `opening` in it");
    expect(hint(walled())).not.toMatch(/garden_gate|fence|deck/);
    // The door in an exterior wall it offers beside that is one the street reaches.
    expect(hint(walled())).toContain("an `exterior` wall the street or path reaches");
    for (const way of ["door", "opening"])
      expect(codes(walled(`${way} id=yard on garden at 15000 width 900`))).not.toContain("W_NO_ENTRANCE");
    expect(codes(walled("furniture garden_gate at (3000,12000) size 1200x1200"))).toContain("W_NO_ENTRANCE");
    // A gap of 600 mm between faces.
    expect(codes(walled("", [...ROUND.slice(0, 3), [10000, 5900]]))).not.toContain("W_NO_ENTRANCE");
  });
  it("water is bridged by a deck", () => {
    const moat = (more = "") =>
      house({
        front: false,
        more: () =>
          `${["(-3000,5000) size 1000x8000", "(10000,5000) size 1000x8000", "(-3000,12000) size 14000x1000", "(-3000,4000) size 3100x1000", "(7900,4000) size 3100x1000"].map((r, i) => `outdoor id=m${i} water at ${r}`).join("\n  ")}\n  ${more}`,
      });
    expect(hint(moat())).toContain("on the side the street or path is on, lay a `deck` across the water.");
    expect(hint(moat())).not.toMatch(/garden_gate|fence|garden wall/);
    expect(codes(moat("outdoor deck at (3000,11900) size 1200x1200"))).not.toContain("W_NO_ENTRANCE");
  });
  it("a courtyard is shut in by the building, so the hint names no gap", () => {
    const src = readFileSync("examples/showcase/courtyard-home.arch", "utf8");
    const { ir } = resolvePlan(src);
    const ground = storeyGroundOf(ir!);
    const keys = new Set(describePlan(src).access.edges.flatMap((e) => (e.closedGround ? [e.closedGround] : [])));
    expect(keys.size).toBeGreaterThan(0);
    expect(openGround(ground, keys)).toBeNull();
  });
  const studio = (door: string) =>
    house({
      fence: SEALED,
      more: () => `wall id=st exterior thickness 200 { (0,8000) (3000,8000) (3000,11000) (0,11000) close }
  room id=studio at (0,8000) size 3000x3000 label "Studio" uses office
  ${door}`,
    });
  it("a studio in the closed garden is reached across it, from the house", () => {
    const src = studio("door id=ds on st at 1500 width 900");
    const s = describePlan(src);
    expect(closedOf(src)).toEqual({ back: "lawn", ds: "lawn" });
    expect(s.access.rooms.find((r) => r.id === "studio")).toMatchObject({ reachable: true, depthFromEntrance: 4 });
    // Reached, and not without going outside.
    expect(codes(src)).not.toContain("W_ROOM_UNREACHABLE");
    expect(codes(src)).not.toContain("W_ROOM_NO_CLEAR_PATH");
  });
  it("closed ground nothing else opens onto leaves its room unreached, and says what opens it", () => {
    const src = studio("door id=ds on st at 1500 width 900").replace(
      "  door id=back on shell at 15000 width 900\n",
      "",
    );
    const d = lint(src).find((x) => x.code === "W_ROOM_UNREACHABLE")!;
    expect(d.hints!.join(" ")).toContain('Its door "ds" opens onto the closed ground of "lawn"');
    const open = src.replace("fence {", "furniture garden_gate at (5000,12000) size 1200x1200\n  fence {");
    expect(codes(open)).not.toContain("W_ROOM_UNREACHABLE");
  });
});

describe("W_ROOM_VIA_PRIVATE tells no exterior wall from wall onto closed ground", () => {
  const FULL = "(0,0) (0,-3000) (15000,-3000) (15000,8000) (0,8000) (0,5000)";
  const three = (fence: string, more = "") => `plan "T" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,5000) (0,5000) close }
  wall id=a partition thickness 100 { (4000,0) (4000,5000) }
  wall id=b partition thickness 100 { (8000,0) (8000,5000) }
  room id=hall at (0,0) size 4000x5000 label "Hall" uses hall
  room id=bed at (4000,0) size 4000x5000 label "Bed" uses bedroom
  room id=living at (8000,0) size 4000x5000 label "Living" uses living
  outdoor id=drive driveway at (-6000,-3000) size 5900x11000
  outdoor id=lawn lawn at (0,-3000) size 15000x2900
  outdoor id=side lawn at (12100,-100) size 2900x5200
  outdoor id=back lawn at (0,5100) size 15000x2900
  fence { ${fence} }
  door id=front on shell at 31500 width 1000
  door id=d1 on a at 2500 width 900
  door id=d2 on b at 2500 width 900
  ${more}
}`;
  const via = (src: string) =>
    lint(src)
      .find((d) => d.code === "W_ROOM_VIA_PRIVATE")
      ?.hints?.join(" ");
  it("names the closed ground and what opens it; done, a door there clears the warning", () => {
    const h = via(three(FULL))!;
    expect(h).toContain("has exterior wall, but it faces the closed ground of lawn");
    expect(h).toContain("leave a gap of at least 600 mm in the fence, or stand a `garden_gate` on it");
    expect(h).not.toMatch(/no exterior wall|move partitions/);
    const gate = "furniture garden_gate at (6000,8000) size 1200x1200";
    expect(via(three(FULL, `${gate}\n  door id=out on shell at 18500 width 1000`))).toBeUndefined();
  });
  it("quotes only the part of a wall that faces open ground", () => {
    // The fence leaves the top wall at x = 11000: 3 m of the living room's 4 m stay on open ground.
    const h = via(three("(11000,0) (11000,-3000) (15000,-3000) (15000,8000) (0,8000) (0,5000)"))!;
    expect(h).toContain("has a straight run of 3000 mm of exterior wall");
    // At 9000 the middle of the wall is closed, and 1 m is too little for a front door and its jambs.
    const less = via(three("(9000,0) (9000,-3000) (15000,-3000) (15000,8000) (0,8000) (0,5000)"))!;
    expect(less).not.toContain("straight run of");
    // At 9500 it is closed too, and 1.5 m is enough.
    expect(via(three("(9500,0) (9500,-3000) (15000,-3000) (15000,8000) (0,8000) (0,5000)"))).toContain(
      "straight run of 1500 mm",
    );
  });
  it("suggest sites a door on the open part of an edge that is closed at its middle", () => {
    // The street reaches x < 2500 of the front wall; the rest, and the other sides, are fenced in.
    const src = house({
      front: false,
      drive: "gravel",
      fence: [
        [
          [1500, 0],
          [1500, -7000],
          [10500, -7000],
          [10500, 12000],
          [-2000, 12000],
          [-2000, 5000],
          [0, 5000],
        ],
      ],
      more: () => "outdoor id=side lawn at (1500,-6500) size 9000x6400",
    }).replace("at (-2000,-6000) size 12000x5900", "at (-2000,-6000) size 3400x5900");
    const got = suggestTopology(src)
      .filter((s) => s.code === "W_NO_ENTRANCE")
      .flatMap((s) => s.candidates.map((c) => c.insertText));
    expect(got.length).toBeGreaterThan(0);
    for (const at of got)
      expect(describePlan(src.replace(/\n}$/, `\n  ${at}\n}`)).access.entrances.length, at).toBeGreaterThan(0);
    // One of them on the front wall itself, whose hall edge is closed at its middle.
    expect(got.some((at) => Number(/at ([\d.]+)%/.exec(at)?.[1]) < 6)).toBe(true);
  });
});

describe("shapes that are not one ring", () => {
  it("a courtyard, a ring inside a ring, is closed by the building's own walls", () => {
    const src = `plan "Court" {
  units mm
  wall id=outer exterior thickness 200 { (0,0) (9000,0) (9000,9000) (0,9000) close }
  wall id=inner exterior thickness 200 { (3000,3000) (6000,3000) (6000,6000) (3000,6000) close }
  room id=a polygon (0,0) (9000,0) (9000,3000) (0,3000) label "Living" uses living
  outdoor id=court patio at (3100,3100) size 2800x2800
  outdoor paving at (0,-3000) size 9000x2900
  door id=front on outer at 4500 width 1000
  door id=yard on inner at 1500 width 900
}`;
    expect(closedOf(src)).toEqual({ yard: "court" });
    // With one wall of the ring open there is a way round.
    expect(
      closedOf(src.replace("(3000,6000) close }", "(3000,6000) }").replace("(9000,9000) (0,9000) close }", "}")),
    ).toEqual({});
  });
  it("a round garden wall closes as a straight one does, and a door in it opens it", () => {
    const src = (more: string) => `plan "Round" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=a at (0,0) size 6000x4000 label "Living" uses living
  wall id=bow exterior thickness 200 { (0,4000) arc (6000,4000) radius 3100 }
  outdoor id=drive driveway at (0,-3000) size 6000x2900
  outdoor id=lawn lawn at (0,4100) size 6000x4000
  door id=front on shell at 2000 width 1000
  door id=back on shell at 13000 width 900
  ${more}
}`;
    expect(closedOf(src(""))).toEqual({ back: "lawn" });
    expect(closedOf(src("door id=yard on bow at 4000 width 900"))).toEqual({});
  });
  it("each storey reads its own ground: a street on another storey closes nothing here", () => {
    const body = (s: string) => s.slice(s.indexOf("units mm") + 8, s.lastIndexOf("}"));
    const two = `plan "Two" {
  units mm
  level 0 {${body(house({ fence: SEALED, drive: null }))}  }
  level 1 {${body(house({ fence: SEALED }))}  }
}`;
    const s = describePlan(two);
    expect(s.levels!.map((l) => l.access.entrances)).toEqual([["front", "back"], ["front"]]);
  });
});

describe("the work is counted and bounded", () => {
  const ponds = (water: string, deck: string) => `plan "Water" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  room id=r at (0,-3000) size 4000x3000
  door id=d on w at 2000 width 900
  outdoor id=a lawn at (0,0) size 4000x3000
  outdoor paving at (0,3000) size 4000x1000
  fence { (0,0) (0,3000) (1800,3000) }
  fence { (2300,3000) (4000,3000) (4000,0) }
  ${water}
  outdoor deck ${deck}
}`;

  it("still reads the 500 mm gap with 82 covered ponds, only one within reach", () => {
    const water = Array.from({ length: 82 }, (_, i) => `outdoor water at (${1800 + i * 3000},2600) size 500x800`);
    const src = ponds(water.join("\n  "), "at (1600,2500) size 246000x1000");
    takeGroundWork();
    const d = describePlan(src);
    const work = takeGroundWork();
    expect(d.ok).toBe(true);
    expect(d.access.closed_ground_omitted).toBeUndefined();
    expect(d.access.entrances).toEqual([]);
    expect(d.access.edges[0]?.closedGround).toBe("a");
    expect(work).toBe(345_594);
    expect(work).toBeLessThanOrEqual(MAX_GROUND_WORK);
    expect(lint(src).map((w) => w.code)).toContain("W_NO_ENTRANCE");
  });

  it("includes half the wall thickness when screening banks near a loose end", () => {
    const back = (x: number) => {
      const src = house({
        front: false,
        fence: [
          [
            [5600, 12000],
            [10000, 12000],
            [10000, 5000],
            [8000, 5000],
          ],
        ],
        more: () => `wall exterior thickness 200 { (0,5000) (-2000,5000) (-2000,12000) (${x},12000) }
  outdoor water at (4700,11600) size 900x800`,
      });
      const d = describePlan(src);
      expect(d.ok).toBe(true);
      expect(d.access.closed_ground_omitted).toBeUndefined();
      return d.access.entrances;
    };
    expect(back(4001)).toEqual([]);
    expect(back(4000)).toEqual(["back"]);
  });

  it("never probes a zero-length bank where two cut parameters round to the same point", () => {
    // The lawn and deck both cut the 801 mm bank at y=3000, a fraction 401/801 from its end.
    const src = ponds("outdoor water at (1800,2600) size 500x801", "at (1600,3000) size 400.4x500");
    const { ir } = resolvePlan(src);
    expect(ir).toBeDefined();
    const probes = vi.spyOn(polygon, "pointInPolygon");
    try {
      const ground = storeyGroundOf({ ...ir! });
      ground.closedAt({ x: 2000, y: 200 });
      expect(ground.closedGroundOmitted).toBeUndefined();
      expect(probes.mock.calls.length).toBeGreaterThan(1);
      expect(probes.mock.calls.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
    } finally {
      probes.mockRestore();
    }
  });

  /** `n` strips of lawn in a closed fence, the most lines the reading meets per statement. */
  const strips = (n: number): string =>
    house({
      fence: SEALED,
      more: () =>
        Array.from(
          { length: n },
          (_, i) => `outdoor lawn at (${-1900 + (i % 100) * 110},${5200 + Math.floor(i / 100) * 90}) size 200x150`,
        ).join("\n  "),
    });
  const yards = () => {
    const body = (n: number) => {
      const src = strips(n);
      return src.slice(src.indexOf("units mm") + "units mm".length, src.lastIndexOf("}"));
    };
    return `plan "Yards" { units mm\n level 0 { ${body(20)} } level 2 { ${body(200)} } }`;
  };

  it("reports the street fallback once, on the storey that exceeded its ground budget", () => {
    const src = yards();
    const summary = describePlan(src);
    expect(summary.ok, JSON.stringify(summary.diagnostics)).toBe(true);
    expect(summary.access).not.toHaveProperty("closed_ground_omitted");
    expect(summary.access.edges.find((e) => e.doorId === "back")?.closedGround).toBe("lawn");
    const upper = summary.levels![1]!.access;
    expect(upper.closed_ground_omitted).toBe("budget");
    expect(upper.entrances).toContain("back");
    const notes = lintWithCoverage(src).coverage!.families.flatMap((f) =>
      (f.skipped ?? []).filter((s) => s.reason === "closed-ground-budget").map((s) => [f.family, f.status, s.levels]),
    );
    expect(notes).toEqual([["reachability", "partial", [2]]]);
  });

  it("names the affected storey in human describe output, respecting --level", async () => {
    const human = async (...args: string[]) => {
      const result = await runArch(["describe", "-", ...args], { input: yards() });
      expect(result.status, result.stderr).toBe(0);
      return result.stdout.split("\n").filter((line) => line.includes("street or path check"));
    };
    expect(await human()).toEqual([expect.stringContaining("Access on level 2:")]);
    expect(await human("--level", "2")).toEqual([expect.stringContaining("even behind a barrier")]);
    expect(await human("--level", "0")).toEqual([]);
  });

  it("past the cap no ground is closed, and no more than the cap is spent", () => {
    expect(closedGroundWork(strips(20)).closed).toBe("lawn");
    // 200 stop at the side probes, 1,500 at the pair tests.
    for (const n of [200, 1500]) {
      const { work, closed } = closedGroundWork(strips(n));
      expect(work).toBeLessThanOrEqual(MAX_GROUND_WORK);
      expect(closed).toBe(undefined);
    }
  }, 30_000);
  it("an arc wall is paid for by its chords, and every door in a garden wall by the lines it reads", () => {
    const arcs = (n: number, doors: number) =>
      house({
        fence: SEALED,
        more: () =>
          [
            ...Array.from(
              { length: n },
              (_, i) =>
                `wall id=a${i} partition thickness 100 { (0,${5400 + i * 20}) arc (6000,${5400 + i * 20}) radius 3100 }`,
            ),
            ...Array.from({ length: doors }, (_, i) => `door id=ad${i} on a${i % n} at 3000 width 700`),
          ].join("\n  "),
      });
    const chords = (n: number) => closedGroundWork(arcs(n, 0)).work;
    // Each of 100 doors reads the thousands of chords of 100 arcs: past the cap before a line is cut.
    for (const [n, doors] of [
      [100, 0],
      [100, 100],
      [200, 200],
    ] as const) {
      const { work, closed } = closedGroundWork(arcs(n, doors));
      expect(work).toBeLessThanOrEqual(MAX_GROUND_WORK);
      expect(closed).toBe(undefined);
    }
    // To the unit: a chord or a door left out of the count shows here (review of 49a7ecd7).
    expect([0, 1, 2].map((doors) => closedGroundWork(arcs(1, doors)).work)).toEqual([3350, 3534, 3718]);
    expect(chords(2)).toBeGreaterThan(chords(1));
  }, 30_000);
  it("a storey with no street asks for nothing", () => {
    expect(closedGroundWork(house({ fence: SEALED, drive: null })).work).toBe(0);
    expect(resolvePlan(house({ fence: SEALED })).ir).not.toBeNull();
  });
});
