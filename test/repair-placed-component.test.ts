/**
 * RM9.554: `repair` works on the drawn plan, but a statement inside a `place`d component is written
 * in the component's own coordinates. The number repair writes must be the one that draws the piece
 * where repair put it, whichever way the instance is moved, turned or mirrored: the statement the same
 * room written straight into the plan gets. A statement several storeys draw is rewritten only when
 * they all ask for the same text.
 */
import { resolvePlan } from "../src/resolve-full.js";
import { beforeAll, describe, expect, it } from "vitest";
import { applyFixes } from "../src/fix-apply.js";
import type { RFurniture } from "../src/ir.js";
import { lint } from "../src/lint.js";
import { homesOf, leftHomeOf, type RepairResult, repair } from "../src/repair.js";
import { viewsOf } from "../src/repair-origin.js";

const ROOM = `room id=q at (0,0) size 5000x4000 uses bedroom
    wall id=w exterior thickness 300 { (0,0) (5000,0) (5000,4000) (0,4000) close }`;
const OPENINGS = `door id=d on w at 7000 width 900
    window id=n on w at 2500 width 1200`;

/** One room as component `c`, placed once as `u`. */
const placed = (body: string, where: string, before = ""): string => `plan "r2" {
  units mm
  component c() {
    ${ROOM}
    ${body}
  }
  ${before}
  place c() as u ${where}
}`;

/** The same room written straight into the plan. */
const flat = (body: string, settings = ""): string => `plan "r2" {
  units mm
  ${settings}
  ${ROOM}
  ${body}
}`;

/** The eight ways a `place` can turn and mirror an instance. */
const FRAMES = ["", " rotate 90", " rotate 180", " rotate 270"].flatMap((r) => [r, `${r} mirror x`]);

/** The furniture lines of a source, one space between words. */
const written = (source: string): string[] =>
  source
    .split("\n")
    .filter((l) => l.trim().startsWith("furniture"))
    .map((l) => l.trim());

const furniture = (source: string, level?: number): RFurniture[] => {
  const { ir, levels } = resolvePlan(source);
  const plan = level === undefined ? ir! : levels.find((l) => l.level === level)!.ir;
  return plan.elements.filter((e): e is RFurniture => e.kind === "furniture");
};

/** Every change says where its own output draws the piece. */
const expectTrue = (r: RepairResult, level?: number): void => {
  for (const c of r.changes.filter((x) => x.level === level)) {
    const f = furniture(r.source, level).find((x) => x.id === c.id)!;
    expect({ x: f.at.x, y: f.at.y }).toEqual(c.to);
    if (c.toRotate !== undefined) expect(f.rotate ?? 0).toBe(c.toRotate);
  }
};

const FAULTS = /^W_(FURNITURE|FIXTURE|DOORWAY|SWING)/;
const faults = (source: string): string[] =>
  lint(source)
    .map((d) => d.code!)
    .filter((c) => FAULTS.test(c));

describe("repair inside a placed component", () => {
  it("writes the bed's position in the component's coordinates", () => {
    const r = repair(
      placed(`${OPENINGS}\n    furniture bed id=b1 at (100,1000) size 2000x1500 rotate 270`, "at (1000,500)"),
    );
    expect(written(r.source)).toEqual(["furniture bed id=b1 at (150,1000) size 2000x1500 rotate 270"]);
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]).toMatchObject({ from: { x: 1100, y: 1500 }, to: { x: 1150, y: 1500 } });
    expect(r.changes[0]!.reason).toContain('written in the coordinates of component "c", placed as "u"');
    expect(faults(r.source)).toEqual([]);
  });

  it("turns a bathtub to the `rotate` that `fix` writes", () => {
    const src = placed("furniture bathtub id=t at (4150,1500) size 700x1700 rotate 270", "at (9000,500) rotate 90");
    const r = repair(src);
    expect(written(r.source)).toEqual(["furniture bathtub id=t at (4150,1500) size 700x1700 rotate 90"]);
    expectTrue(r);
    const fixes = lint(src).flatMap((d) => (d.code === "W_FIXTURE_BACK_TO_ROOM" ? (d.fixes ?? []) : []));
    expect(applyFixes(src, fixes).output).toContain("size 700x1700 rotate 90");
    expect(faults(r.source)).toEqual([]);
  });

  // [what, the statements in the component, what repair writes whatever the frame]
  const BODIES: [string, string, string[]][] = [
    [
      "`at`, out of a wall",
      "furniture bed id=b at (100,1000) size 2000x1500 rotate 270",
      ["furniture bed id=b at (150,1000) size 2000x1500 rotate 270"],
    ],
    [
      "`at`, back to the room",
      "furniture wc id=b at (150,1000) size 700x400 rotate 90",
      ["furniture wc id=b at (150,1000) size 700x400 rotate 270"],
    ],
    [
      "`anchor`, re-expressed as an `inset`",
      "furniture wardrobe id=b in q anchor left size 600x1500",
      ["furniture wardrobe id=b in q anchor left inset 150 size 600x1500"],
    ],
    [
      "`anchor … flush`, measured from the wall's face",
      "furniture table id=a at (150,1600) size 200x900\n    furniture chest_of_drawers id=b in q anchor left flush size 500x900",
      [
        "furniture table id=a at (150,1600) size 200x900",
        "furniture chest_of_drawers id=b in q anchor left flush inset 200 size 500x900",
      ],
    ],
    [
      "`centered`, which becomes an `at`",
      "furniture table id=a at (1600,1200) size 1000x1600\n    furniture table id=b in q centered size 1000x1000",
      [
        "furniture table id=a at (1600,1200) size 1000x1600",
        "furniture table id=b at (2600, 1500) size 1000x1000 in q",
      ],
    ],
    [
      "`anchor` with a derived turn, which becomes an `at` and a `rotate`",
      "furniture chest_of_drawers id=a at (150,1100) size 500x800 rotate 270\n    furniture wc id=b in q anchor left flush size 700x400",
      [
        "furniture chest_of_drawers id=a at (150,1100) size 500x800 rotate 270",
        "furniture wc id=b at (150, 1900) size 700x400 rotate 270 in q",
      ],
    ],
  ];
  for (const [what, body, want] of BODIES)
    it(`writes in every frame what it writes at the root: ${what}`, () => {
      expect(written(repair(flat(body)).source), "root").toEqual(want);
      for (const frame of FRAMES) {
        const r = repair(placed(body, `at (9000,500)${frame}`));
        expect(written(r.source), frame).toEqual(want);
        expect(r.changes.length, frame).toBeGreaterThan(0);
        expectTrue(r);
        expect(repair(r.source).source, frame).toBe(r.source);
        expect(r.source, frame).not.toContain("u.q");
      }
    });

  it("snaps to the grid as the component's own statement does", () => {
    const body = "furniture bed id=b at (100,1000) size 2000x1500 rotate 270";
    const want = ["furniture bed id=b at (200,1000) size 2000x1500 rotate 270"];
    expect(written(repair(flat(body, "grid 100")).source)).toEqual(want);
    for (const frame of FRAMES) {
      const r = repair(placed(body, `at (9000,500)${frame}`, "grid 100"));
      expect(written(r.source), frame).toEqual(want);
      expectTrue(r);
    }
  });

  it("measures `flush` from the walls the component can see, not a root wall beside its room", () => {
    // The room has no wall of its own: `flush` finds none, so the piece stands on the room's edge.
    const r = repair(`plan "f" {
  component c() {
    room id=q at (0,0) size 5000x4000 uses bedroom
    furniture chest_of_drawers id=b in q anchor left flush size 500x900
  }
  wall id=w exterior thickness 300 { (1000,500) (6000,500) (6000,4500) (1000,4500) close }
  place c() as u at (1000,500)
}`);
    expect(written(r.source)).toEqual([
      "furniture chest_of_drawers id=b in q anchor left flush inset 150 size 500x900 rotate 270",
    ]);
    expectTrue(r);
    expect(faults(r.source)).toEqual([]);
  });

  it("logs two components' pieces of one name apart", () => {
    const comp = (name: string, bed: string): string =>
      `component ${name}() {\n    ${ROOM}\n    furniture bed id=b at ${bed} rotate 270\n  }`;
    const r = repair(`plan "t" {
  ${comp("a", "(100,1000) size 2000x1500")}
  ${comp("k", "(100,2000) size 2000x1500")}
  place a() as west at (0,0)
  place k() as east at (10000,0)
}`);
    expect(r.changes.map((c) => [c.id, c.from, c.to])).toEqual([
      ["west.b", { x: 100, y: 1000 }, { x: 150, y: 1000 }],
      ["east.b", { x: 10100, y: 2000 }, { x: 10150, y: 2000 }],
    ]);
    expect(new Set(r.changes.map((c) => c.span!.start)).size).toBe(2);
    expectTrue(r);
  });

  it("composes nested places, and reads a room of the inner one", () => {
    const r = repair(`plan "n" {
  component c() {
    ${ROOM}
    furniture table id=t at (3300,3000) size 1000x900
  }
  component o() {
    place c() as i at (100,200) rotate 90 mirror x
    furniture wardrobe id=z in i.q anchor top size 1500x600
  }
  place o() as u at (9000,500) rotate 90
}`);
    expect(written(r.source)).toEqual([
      "furniture table id=t at (3300,2950) size 1000x900",
      "furniture wardrobe id=z in i.q anchor top inset 150 size 1500x600",
    ]);
    expectTrue(r);
    expect(faults(r.source)).toEqual([]);
  });

  it("reports a turn stated by `facing` with the component's own `rotate`", () => {
    const r = repair(
      placed(
        "furniture counter id=b at (150,1500) size 600x600 facing k\n    furniture table id=k at (150,3000) size 600x500",
        "at (9000,500) rotate 90",
      ),
    );
    const said = r.unresolved.find((u) => u.id === "u.b")?.reason ?? "";
    expect(said).toContain("replace it with `rotate 270`");
  });
});

/**
 * RM9.604: a piece moved back into its room lands on the NEAREST grid step, and a half-step goes away
 * from zero. Zero is the component's own origin, where the statement is written, not the plan's: read
 * from the plan's, one half rounded one way at x = 350 and the other way at x = -50.
 */
describe("repair rounds a half-step from the component's own origin", () => {
  /** The plan fast-check found (issue #2440, seed 1994802414), with `f1`'s clause open. */
  const found = (f1 = "flush inset 300", f0 = "at (0,56)", f2 = "at (660,459)"): string =>
    `wall id=w_shell exterior thickness 100 { (0,0) (2000,0) (2000,2000) (0,2000) close }
    room id=r0 at (0,0) size 2000x2000
    furniture id=f0 wc ${f0} size 1000x1200
    furniture id=f1 wc in r0 anchor top-left ${f1} size 800x500
    furniture id=f2 wc ${f2} size 500x300`;
  const atRoot = (body: string): string => `plan "P" {\n  units mm\n  grid 100\n  ${body}\n}`;
  const at = (body: string, where: string): string =>
    `plan "P" {\n  units mm\n  grid 100\n  component body() {\n    ${body}\n  }\n  place body() as g at ${where}\n}`;

  // The card's eight, then both sides of the step where `f1` (350 in) crosses zero, on each axis.
  const ORIGINS: [number, number][] = [
    [0, 0],
    [400, 0],
    [-100, 0],
    [0, -400],
    [5000, 5000],
    [-400, 0],
    [-2000, 0],
    [-5000, -5000],
    [-300, 0],
    [-500, 0],
    [0, -300],
    [-300, -400],
  ];

  // The grid still resolves 56 to 100 and 660 to 700 on the axes that did not move.
  const writtenAtRoot = [
    "furniture id=f0 wc at (100,56) size 1000x1200",
    // 350 mm in on both axes, off `f0`: down runs into the shell, so right, past x = 1100; then y = 350 to 400.
    "furniture id=f1 wc at (1100, 400) size 800x500 rotate 90 in r0",
    // Off `f1`, down to y = 900, then back against the right wall's face, 1950, on the grid.
    "furniture id=f2 wc at (1400,900) size 500x300 rotate 90",
  ];
  it("moves only the x of `f0`, and `f1` and `f2` to the nearest free floor at the root", () => {
    const root = repair(atRoot(found()));
    expect(written(root.source)).toEqual(writtenAtRoot);
    expect(root.changes.map((c) => c.id)).toEqual(["f0", "f1", "f1", "f2", "f2"]);
  });

  it.each(ORIGINS)("moves `f2` to the same local position at (%i,%i)", (x, y) => {
    const where = `(${x},${y})`;
    const r = repair(at(found(), where));
    expect(written(r.source), where).toEqual(writtenAtRoot);
    // Each change is the root's, carried to where the component stands and credited to its piece.
    expect(
      r.changes.map((c) => [c.id, c.kind, c.via, c.from, c.to]),
      where,
    ).toEqual([
      ["g.f0", "moved", "at", { x, y: y + 100 }, { x: x + 100, y: y + 100 }],
      ["g.f1", "moved", "placement", { x: x + 350, y: y + 350 }, { x: x + 1100, y: y + 400 }],
      ["g.f1", "rotated", "rotate", { x: x + 1100, y: y + 400 }, { x: x + 1100, y: y + 400 }],
      ["g.f2", "moved", "at", { x: x + 700, y: y + 500 }, { x: x + 1400, y: y + 900 }],
      ["g.f2", "rotated", "rotate", { x: x + 1400, y: y + 900 }, { x: x + 1400, y: y + 900 }],
    ]);
    expectTrue(r);
    // What it says it left behind is the same too: each now looks at the other from too near.
    expect(
      r.unresolved.map((u) => u.id),
      where,
    ).toEqual(["g.f1", "g.f2"]);
    for (const u of r.unresolved) expect(u.reason, where).toContain("W_FURN_CLEARANCE");
    expect(repair(r.source).source, where).toBe(r.source);
  });

  // Which of several answers a turned instance takes may follow the plan's axes, so the frames are not
  // compared with one another: within one frame, only moving the component changes nothing.
  for (const frame of FRAMES)
    describe(`answers alike under every translation of one frame:${frame || " unturned"}`, () => {
      const seen = ([x, y]: [number, number]) => {
        const first = repair(at(found(), `(${x},${y})${frame}`));
        const second = repair(first.source);
        expectTrue(first);
        expect(second.source, `(${x},${y})`).toBe(first.source);
        expect(second.changes, `(${x},${y})`).toEqual([]);
        return {
          lines: written(first.source),
          changes: first.changes.map((c) => [
            c.id,
            c.kind,
            c.via,
            { x: c.from.x - x, y: c.from.y - y },
            { x: c.to.x - x, y: c.to.y - y },
          ]),
          left: [first, second].map((r) => r.unresolved.map((u) => u.id)),
        };
      };
      let here: ReturnType<typeof seen>;
      beforeAll(() => {
        here = seen([0, 0]);
        expect(here.changes.length).toBeGreaterThan(1);
      });
      const origins: [number, number][] = [...ORIGINS, [-1000, -1000], [1000, 1000]];
      it.each(origins)("at (%i,%i)", (x, y) => {
        expect(seen([x, y])).toEqual(here);
      });
    });

  // [f1's clause, f0, f2]: the reported plan with one number or word changed.
  const beside: [string, string?, string?][] = [
    ["inset 300"],
    ["flush inset 200"],
    ["flush inset 250"],
    ["flush inset 400"],
    ["flush"],
    ["flush inset 300", "at (0,0)"],
    ["flush inset 300", "at (100,100)"],
    ["flush inset 300", "at (0,56)", "at (700,1600)"],
    ["flush inset 300", "at (0,56)", "at (1300,459)"],
  ];
  for (const parts of beside)
    it(`writes what the root writes for ${parts.join(", ")}`, () => {
      const body = found(...parts);
      const root = repair(atRoot(body));
      expect(root.changes.length).toBeGreaterThan(0);
      for (const [x, y] of ORIGINS) {
        const r = repair(at(body, `(${x},${y})`));
        expect(written(r.source), `${parts} at (${x},${y})`).toEqual(written(root.source));
        expect(r.changes.map((c) => c.id)).toEqual(root.changes.map((c) => `g.${c.id}`));
      }
    });

  it("leaves a sound arrangement exactly as written, half-steps and all", () => {
    // Three pieces on the walls, two of them standing half a step off the plan's grid.
    const body = `wall id=w_shell exterior thickness 100 { (0,0) (3000,0) (3000,3000) (0,3000) close }
    room id=r0 at (0,0) size 3000x3000
    furniture id=f0 wc in r0 anchor top-left flush size 400x700
    furniture id=f1 wc in r0 anchor top-right flush size 400x700
    furniture id=f2 table in r0 centered size 700x500`;
    for (const src of [atRoot(body), ...ORIGINS.map(([x, y]) => at(body, `(${x},${y})`))]) {
      const r = repair(src);
      expect(r.changes, src).toEqual([]);
      expect(r.unresolved, src).toEqual([]);
      expect(r.source, src).toBe(src);
    }
  });

  // One table outside its room, half a step off the grid on the axis it does not have to move along.
  const HALVES: [string, string, string][] = [
    ["x", "anchor top inset -600 size 700x500", "at (700, 0) size 700x500 in q"],
    ["y", "anchor left inset -900 size 700x600", "at (0, 700) size 700x600 in q"],
  ];
  const outside = (clause: string): string =>
    `room id=q at (0,0) size 2000x1900 uses bedroom\n    furniture table id=t in q ${clause}`;

  for (const [axis, clause, want] of HALVES) {
    const line = `furniture table id=t ${want}`;
    it(`rounds a half on ${axis} the same way under every turn and mirror, on every side of zero`, () => {
      expect(written(repair(atRoot(outside(clause))).source)).toEqual([line]);
      for (const origin of ["(0,0)", "(-300,-300)", "(-1000,-2000)", "(-5000,900)", "(5000,5000)"])
        for (const frame of [...FRAMES, " mirror y", " rotate 90 mirror y"]) {
          const r = repair(at(outside(clause), origin + frame));
          expect(written(r.source), origin + frame).toEqual([line]);
          expect(r.changes, origin + frame).toHaveLength(1);
          expectTrue(r);
          expect(repair(r.source).source, origin + frame).toBe(r.source);
        }
    });

    it(`and in a plan with no grid it is not rounded at all (${axis})`, () => {
      const bare = (src: string): string => src.replaceAll("grid 100", "grid 0");
      const inset = "furniture table id=t in q anchor";
      const root = written(repair(bare(atRoot(outside(clause)))).source);
      expect(root).toEqual([axis === "x" ? `${inset} top inset 0 size 700x500` : `${inset} left inset 0 size 700x600`]);
      for (const origin of ["(-650.25,-700.5)", "(5000,5000)"])
        for (const frame of FRAMES)
          expect(written(repair(bare(at(outside(clause), origin + frame))).source), origin + frame).toEqual(root);
    });

    it(`and inside a nested \`place\` (${axis})`, () => {
      for (const outer of ["(-1000,0)", "(4000,4000)"])
        for (const frame of FRAMES) {
          const r = repair(`plan "n" {
  grid 100
  component c() {
    ${outside(clause)}
  }
  component k() {
    place c() as i at (100,-300) rotate 90 mirror x
  }
  place k() as u at ${outer}${frame}
}`);
          expect(written(r.source), outer + frame).toEqual([line]);
          expect(r.changes.map((c) => c.id)).toEqual(["u.i.t"]);
          expectTrue(r);
        }
    });

    it(`so storeys on both sides of zero ask for one edit (${axis})`, () => {
      const r = repair(`plan "s" {
  grid 100
  component c() {
    ${outside(clause)}
  }
  level 0 { place c() as u at (0,0) }
  level 1 { place c() as v at (-3000,-3000) }
  level 2 { place c() as w at (3000,0) rotate 90 mirror x }
}`);
      expect(written(r.source)).toEqual([line]);
      expect(r.changes.map((c) => [c.level, c.id])).toEqual([
        [0, "u.t"],
        [1, "v.t"],
        [2, "w.t"],
      ]);
      for (const level of [0, 1, 2]) expectTrue(r, level);
      expect(r.unresolved).toEqual([]);
    });
  }

  it("on a fractional grid, where the way into the plan is not exact", () => {
    // A 25.4 mm grid (an inch): the table stands 12.7 mm past a grid line of its component. In the
    // second room the root's own sums read that half as slightly under one, and what a plan with no
    // `place` gets does not change here, so only the first is compared with the root.
    for (const [w, want] of [
      [2032, 685.8],
      [2082.8, 711.2],
    ] as const) {
      const body = `room id=q at (0,0) size ${w}x1905 uses bedroom
    furniture table id=t in q anchor top inset -609.6 size 685.8x508`;
      const line = [`furniture table id=t at (${want}, 0) size 685.8x508 in q`];
      if (w === 2032) expect(written(repair(inch(atRoot(body))).source)).toEqual(line);
      for (const [x, y] of [[0, 0], [-508, -508], ...INCHES])
        for (const frame of FRAMES) {
          const where = `(${x},${y})${frame}`;
          const r = repair(inch(at(body, where)));
          expect(written(r.source), where).toEqual(line);
          expect(repair(r.source).source, where).toBe(r.source);
        }
    }
  });
});

/** A plan on a 25.4 mm grid (an inch), and grid points of it whose sums a double does not hold. */
const inch = (src: string): string => src.replaceAll("grid 100", "grid 25.4");
const INCHES: [number, number][] = [
  [76.2, 0],
  [0, 6350],
  [6350, 6350],
  [-25.4 * 27, 25.4],
  [-25.4 * 397, -25.4 * 211],
  [25.4 * 1003, 25.4 * 777],
];

/**
 * RM9.604, the review of #2442: a placed coordinate is a rounded sum, 330.2 for 254 + 76.2, so a tie, an
 * equality or a grid line read off the plan depended on where the component stood. Each comparison is
 * made on coordinates measured from the instance's own origin (`src/repair-origin.ts`).
 */
describe("repair reads a placed piece from its component's origin", () => {
  const plan = (body: string, grid: number, where: string, more = ""): string =>
    `plan "P" {\n  grid ${grid}\n  component body() {\n    ${body}\n  }\n  place body() as g at ${where}\n  ${more}\n}`;
  const ROOM_Q = "room id=q at (0,0) size 2540x2540 uses bedroom";
  /** One answer: what is written, each change measured from (x, y), and what is left. */
  const answer = (source: string, [x, y]: [number, number]) => {
    const r = repair(source);
    const again = repair(r.source);
    expect(again.source, source).toBe(r.source);
    expect(again.changes, source).toEqual([]);
    expectTrue(r);
    const mm = (v: number): number => Math.round(v * 1000) / 1000 + 0;
    return {
      lines: written(r.source),
      changes: r.changes.map((c) => [
        c.id,
        c.kind,
        c.via,
        mm(c.from.x - x),
        mm(c.from.y - y),
        mm(c.to.x - x),
        mm(c.to.y - y),
      ]),
      left: r.unresolved.map((u) => u.id),
    };
  };

  // [what, the component, what an unturned instance writes, or null when it leaves the pieces as they are]
  const TIES: [string, string, string[] | null][] = [
    [
      "an equal overlap on both axes",
      `${ROOM_Q}
    furniture table id=a at (0,0) size 508x508
    furniture table id=t at (254,254) size 508x508`,
      ["furniture table id=a at (0,0) size 508x508", "furniture table id=t at (508,254) size 508x508"],
    ],
    [
      "a move out to a grid line, and a half-step written on the other axis",
      `${ROOM_Q}
    furniture table id=a at (0,0) size 508x127
    furniture table id=t in q anchor top-left inset 12.7 size 508x254`,
      ["furniture table id=a at (0,0) size 508x127", "furniture table id=t at (25.4, 127) size 508x254 in q"],
    ],
    [
      "two pieces on one centre",
      `wall id=w exterior thickness 300 { (0,0) (3500,0) (3500,3900) (0,3900) close }
    room id=r at (0,0) size 3500x3900
    furniture chair id=f0 in r centered size 1000x900
    furniture chair id=f1 in r centered size 1500x800`,
      null,
    ],
  ];
  for (const [what, body, want] of TIES)
    it(`answers alike wherever it stands: ${what}`, () => {
      for (const frame of FRAMES) {
        const here = answer(plan(body, 25.4, `(0,0)${frame}`), [0, 0]);
        if (frame === "" && want) expect(here.lines).toEqual(want);
        if (!want) expect([here.changes, here.left], frame).toEqual([[], ["g.f1"]]);
        else expect(here.changes, frame).toHaveLength(1);
        for (const origin of INCHES)
          expect(answer(plan(body, 25.4, `(${origin})${frame}`), origin), `${origin}${frame}`).toEqual(here);
      }
    });

  it("beside a second instance and pieces of the plan's own, the last one placed too", () => {
    const [, body, want] = TIES[0]!;
    for (const [x, y] of INCHES) {
      const r = repair(
        plan(body, 25.4, `(${x},${y})`, "wall id=far partition thickness 100 { (50800,50800) (55880,50800) }"),
      );
      expect(written(r.source), `${x},${y}`).toEqual(want);
      const two = repair(
        `plan "P" {\n  grid 25.4\n  component k() {\n    room id=z at (0,0) size 2540x2540\n  }\n  component body() {\n    ${body}\n  }\n  place k() as first at (50800,50800)\n  place body() as g at (${x},${y})\n}`,
      );
      expect(written(two.source), `${x},${y}`).toEqual(want);
    }
  });

  it("still tells near neighbours apart, by a thousandth of a millimetre", () => {
    // Off the grid: an overlap counts past 1 mm, and the shorter of two overlaps is the way out.
    const near = (t: string): string => `room id=q at (0,0) size 2540x2540 uses bedroom
    furniture table id=a at (0,0) size 508x508
    furniture table id=t at ${t} size 508x508`;
    const cases: [string, string][] = [
      ["(507.001,0)", "(507.001, 0)"], // 0.999 mm over: left
      ["(506.999,0)", "(508, 0)"], // 1.001 mm over: moved
      ["(254.001,254)", "(508, 254)"], // x is the shorter way
      ["(254,254.001)", "(254, 508)"], // y is
    ];
    for (const [from, to] of cases)
      for (const [x, y] of [
        [0, 0],
        [0.1, 0.7],
        [76.2, 330.2],
        [-12345.678, 9876.543],
        [2000000.1, -2000000.3],
      ]) {
        const lines = written(repair(plan(near(from), 0, `(${x},${y})`)).source);
        expect(lines[1]!.replaceAll(", ", ","), `${from} at (${x},${y})`).toContain(
          `at ${to.replaceAll(", ", ",")} size`,
        );
      }
  });

  it("keeps no copy of the walls for each instance", () => {
    // A view holds a copy of its storey's walls, and `repair` keeps one reading of the source across its
    // trials: a view kept with each piece would be a copy of every wall for every instance.
    const N = 30;
    const each = Array.from({ length: N }, (_, i) => i);
    const source = `plan "P" {
  grid 25.4
  ${each
    .map(
      (i) => `component c${i}() {
    wall id=w exterior thickness 101.6 { (0,0) (2540,0) (2540,2540) (0,2540) close }
    room id=q at (0,0) size 2540x2540 uses bedroom
    furniture table id=a at (508,508) size 508x508
    furniture table id=t at (762,762) size 508x508
  }
  place c${i}() as g${i} at (${i * 5080},0)`,
    )
    .join("\n  ")}
}`;
    const r = repair(source);
    expect(r.changes).toHaveLength(N);

    /** Every object and function that `root` keeps alive by its fields and entries. */
    const held = (root: unknown): Set<unknown> => {
      const seen = new Set<unknown>();
      const todo = [root];
      while (todo.length > 0) {
        const v = todo.pop();
        if ((typeof v !== "object" && typeof v !== "function") || v === null || seen.has(v)) continue;
        seen.add(v);
        if (v instanceof Map) todo.push(...v.keys(), ...v.values());
        else todo.push(...Object.values(v));
      }
      return seen;
    };
    const [before, after] = [homesOf(source), homesOf(r.source)];
    const kept = held(before);
    expect(before.pieces.size).toBe(2 * N);
    expect([...kept].filter((v) => (v as { kind?: string }).kind === "wall")).toHaveLength(N);
    // A closure can hold what a walk over fields does not see, so there is none.
    expect([...kept].filter((v) => typeof v === "function")).toEqual([]);
    expect([...leftHomeOf(before, after)]).toEqual([]);
    const now = held(before);
    expect(now.size).toBe(kept.size);
    expect([...now].every((v) => kept.has(v))).toBe(true);

    // And the views themselves: one at a time, the latest instance's.
    const viewOf = viewsOf({
      instances: resolvePlan(source).ir!.instances,
    });
    const first = viewOf({ _instance: "g0" });
    expect(viewOf({ _instance: "g0" })).toBe(first);
    expect(viewOf({ _instance: "g1" })).not.toBe(first);
    expect(viewOf({ _instance: "g0" })).not.toBe(first);
  });

  it("compares root overlaps at the 1 mm boundary before choosing a push", () => {
    // In binary 0.002 + 508.1 - 507.102 is just over 1. These two tables
    // must stay put until the overlap grows by another thousandth.
    const body = (x: number) => `plan "P" {
  grid 0
  room id=q at (0,0) size 2540x2540 uses bedroom
  furniture table id=a at (0.002,0) size 508.1x508
  furniture table id=t at (${x},0) size 508.1x508
}`;
    const exact = body(507.102);
    expect(resolvePlan(exact).ir).toBeDefined();
    expect(repair(exact).source).toBe(exact);
    expect(repair(body(507.101)).changes).toMatchObject([{ id: "t", to: { x: 508.102, y: 0 } }]);
  });

  it("leaves a plan with no `place` on its own numbers", () => {
    // The same tie, written at the coordinates the component stands at: what the root does with it is
    // what it did before, a different answer at each place included.
    const body = (x: number): string => `plan "P" {
  grid 25.4
  room id=q at (${x},0) size 2540x2540 uses bedroom
  furniture table id=a at (${x},0) size 508x508
  furniture table id=t at (${x + 254},254) size 508x508
}`;
    expect(written(repair(body(0)).source)[1]).toBe("furniture table id=t at (508,254) size 508x508");
    expect(written(repair(body(76.2)).source)[1]).toBe("furniture table id=t at (330.2,508) size 508x508");
  });
});

describe("repair of a statement several storeys draw", () => {
  const BED = "furniture bed id=b at (100,1000) size 2000x1500 rotate 270";
  const storeys = (body: string, ...levels: string[]): string => `plan "s" {
  component c() {
    ${ROOM}
    ${body}
  }
${levels.map((l, i) => `  level ${i} { ${l} }`).join("\n")}
}`;

  it("turns a bathtub every storey wants turned", () => {
    const tub = "furniture bathtub id=t at (4150,1500) size 700x1700 rotate 270";
    const r = repair(storeys(tub, "place c() as u at (0,0)", "place c() as u at (0,0)"));
    expect(written(r.source)).toEqual(["furniture bathtub id=t at (4150,1500) size 700x1700 rotate 90"]);
    expect(r.changes.map((c) => [c.level, c.id])).toEqual([
      [0, "u.t"],
      [1, "u.t"],
    ]);
    expect(r.unresolved).toEqual([]);
  });

  it("moves a bed the storeys place differently, when the text they ask for is one", () => {
    const r = repair(
      storeys(
        BED,
        "place c() as u at (1000,500)",
        "place c() as v at (3000,500) rotate 90 mirror y",
        "place c() as u at (0,0)",
      ),
    );
    expect(written(r.source)).toEqual(["furniture bed id=b at (150,1000) size 2000x1500 rotate 270"]);
    for (const level of [0, 1, 2]) expectTrue(r, level);
    expect(r.changes).toHaveLength(3);
    expect(faults(r.source)).toEqual([]);
    expect(repair(r.source).source).toBe(r.source);
  });

  it("leaves one alone that they need changed differently, and its neighbours where they were", () => {
    // A partition of the storey's own runs under its left end on one, under its right end on the other.
    const src = storeys(
      "furniture table id=b at (2000,1000) size 1000x1000",
      "place c() as u at (0,0) wall id=p partition thickness 100 { (2050,300) (2050,3700) } furniture table id=n at (3050,1000) size 300x300",
      "place c() as v at (0,0) wall id=p partition thickness 100 { (2950,300) (2950,3700) }",
    );
    const wants = repair(src.replaceAll(/level 1 .*/g, ""));
    expect(wants.changes.map((c) => c.id)).toEqual(["u.b", "n"]);
    const r = repair(src);
    expect(written(r.source).filter((l) => l.includes("id=b"))).toEqual([
      "furniture table id=b at (2000,1000) size 1000x1000",
    ]);
    expect(r.changes).toEqual([]);
    expect(r.source).toBe(src);
    expect(r.unresolved.map((u) => [u.level, u.id])).toEqual([
      [0, "u.b"],
      [1, "v.b"],
    ]);
    for (const u of r.unresolved)
      expect(u.reason).toContain("which need different edits (level 0: `at (2100, 1000)`, level 1: `at (1900, 1000)`)");
  });

  it("does not write what one storey wants and another does not need", () => {
    const src = storeys(
      "furniture table id=b at (2000,1000) size 1000x1000",
      "place c() as u at (0,0) wall id=p partition thickness 100 { (2050,300) (2050,3700) }",
      "place c() as v at (0,0)",
    );
    const r = repair(src);
    expect(r.source).toBe(src);
    expect(r.unresolved.map((u) => u.id)).toEqual(["u.b"]);
    expect(r.unresolved[0]!.reason).toContain("(level 0: `at (2100, 1000)`, level 1: no edit)");
  });

  // RM9.794, fast-check seed 919702891. A later pass wants yet another move on level 1.
  const mirrored = `plan "P" {
  units mm
  component body() {
    wall id=w_shell exterior thickness 100 { (0,0) (4000,0) (4000,2000) (0,2000) close }
    wall id=w_v1 partition thickness 80 { (2000,0) (2000,2000) }
    room id=r0 at (0,0) size 2000x2000
    room id=r1 at (2000,0) size 2000x2000
    furniture id=f0 wc at (1632,0) size 800x600
    furniture id=f1 wc in r1 centered size 1200x1000
    furniture id=f2 wc at (1275,800) size 1500x400
  }
  level 0 {
    place body() as g at (0,0)
    wall id=own partition thickness 100 { (100,0) (100,4000) }
  }
  level 1 { place body() as h at (0,0) mirror x }
}
`;

  it("reports the move and turn that reached the mirrored storey without also refusing the move", () => {
    const r = repair(mirrored);
    expect(r.source).toBe(
      mirrored
        .replace("in r1 centered size 1200x1000", "at (2750, 500) size 1200x1000 rotate 90 in r1")
        .replace("at (1275,800) size 1500x400", "at (2040,800) size 1500x400 rotate 270"),
    );
    expect(r.changes.filter((c) => c.level === 1 && c.id === "h.f1")).toMatchObject([
      { kind: "moved", from: { x: -3600, y: 500 }, to: { x: -3950, y: 500 } },
      { kind: "rotated", fromRotate: 0, toRotate: 270 },
    ]);
    expectTrue(r, 1);
    expect(r.unresolved.map((u) => [u.level, u.id])).toEqual([
      [0, "g.f0"],
      [0, "g.f2"],
      [1, "h.f0"],
      [1, "h.f2"],
      // `f2` lands beside `f1`, nearer than a WC may stand to one; the input did not have that.
      [0, "g.f2"],
      [1, "h.f2"],
    ]);
    // The one overlap left on a storey is told once, by the piece that could not leave it.
    for (const [i, unit] of [
      [1, "g"],
      [3, "h"],
    ] as const) {
      const final = r.unresolved[i]!;
      expect(final.reason).toContain(`"${unit}.f1"`);
      expect(mirrored.slice(final.span!.start, final.span!.end)).toContain("furniture id=f2");
    }
    expect(lint(r.source).filter((d) => d.code === "W_FURNITURE_OVERLAP" && d.level === 1)).toHaveLength(1);
  });

  it("checks how far the moved fixture is from a wall at its final position", () => {
    const plan = (kind: string) => `plan "P" { units mm
 component body() {
  wall id=w_shell exterior thickness 100 { (0,0) (9000,0) (9000,9000) (0,9000) close }
  wall id=w_v1 partition thickness 80 { (2000,0) (2000,9000) }
  room id=r0 at (0,0) size 2000x9000
  room id=r1 at (2000,0) size 7000x9000
  furniture id=f0 table at (1632,4000) size 2400x600
  furniture id=f1 ${kind} at (4000,4500) size 1200x1000 rotate 90
  furniture id=f2 table at (1675,4800) size 2800x400
 }
 level 0 { place body() as g at (0,0) }
 level 1 { place body() as h at (0,0)
  wall id=v2 partition thickness 100 { (5282,4000) (5282,5500) }
  wall id=stub partition thickness 200 { (5200,5600) (5600,5600) }
  wall id=q partition thickness 100 { (4900,4200) (4900,4480) }
  wall id=r partition thickness 100 { (4460,4140) (5000,4140) }
  furniture id=f3 table at (4600,4250) size 300x200 }
}`;
    const src = plan("shower");
    const r = repair(src);
    expect(r.source).toBe(src.replace("(4000,4500)", "(4032,4500)").replace("(4600,4250)", "(4550,4250)"));
    expect(r.changes.filter((c) => c.id === "g.f1")).toMatchObject([
      { level: 0, kind: "moved", from: { x: 4000, y: 4500 }, to: { x: 4032, y: 4500 } },
    ]);
    expect(r.unresolved.filter((u) => u.id === "g.f1")).toMatchObject([
      { level: 0, reason: "floats too far from any wall to snap automatically" },
    ]);
    // The overlap it ends in is the table's to leave, as the lint has it.
    expect(r.unresolved.find((u) => u.id === "g.f2")?.reason).toContain('and overlaps "g.f1"');
    expect(r.unresolved.some((u) => u.id === "h.f1")).toBe(false);

    // The WC would clear both tables above them, at y = 4000 - 1000, and level 1 has walls in that way: the two
    // storeys want two places of one statement, so it stays and the report gives both.
    const wc = plan("wc");
    const w = repair(wc);
    expect(w.source).toBe(wc.replace("(4600,4250)", "(4550,4250)"));
    for (const [level, id] of [
      [0, "g.f1"],
      [1, "h.f1"],
    ] as const) {
      const notes = w.unresolved.filter((u) => u.id === id);
      expect(notes).toMatchObject([{ level, reason: expect.stringContaining("which need different edits") }]);
      expect(notes[0]!.reason).toContain("(level 0: `at (4000, 3000)`, level 1: `at (4032, 3090)`)");
    }
  });

  it("drops the refusal of a further move into a wall on a single storey", () => {
    // `f2` stands 200 mm higher, so it and `f0` refuse each other and `f1` alone moves.
    const src =
      mirrored.slice(0, mirrored.indexOf("  level 0")).replace("(1275,800)", "(1275,600)") +
      "  place body() as h at (0,0) mirror x\n}\n";
    const r = repair(src);
    expect(furniture(r.source).find((f) => f.id === "h.f1")).toMatchObject({ at: { x: -3950, y: 500 }, rotate: 270 });
    expect(r.changes.filter((c) => c.id === "h.f1").map((c) => c.kind)).toEqual(["moved", "rotated"]);
    expect(r.unresolved.map((u) => u.id)).toEqual(["h.f0", "h.f2"]);
    expect(lint(r.source).filter((d) => d.code === "W_FURNITURE_OVERLAP")).toEqual([]);
    expect(r.unresolved[0]!.reason).toContain("left in place");
  });

  const besideWall = (x: number) =>
    storeys(
      "furniture bathtub id=t at (2100,1500) size 700x1700 rotate 270",
      `place c() as u at (0,0) wall id=p partition thickness 100 { (${x},1400) (${x},3300) }`,
      "place c() as v at (0,0) wall id=q2 partition thickness 100 { (2050,1400) (2050,3300) }",
    );

  it("keeps the refused turn when just one storey wants it", () => {
    const src = besideWall(2850);
    const r = repair(src);
    expect(r.source).toBe(src);
    expect(r.changes).toEqual([]);
    expect(r.unresolved).toMatchObject([
      { level: 0, id: "u.t", reason: expect.stringContaining("(level 0: `rotate 90`, level 1: no edit)") },
    ]);
  });

  it("keeps both refusals when one storey wants a move and a turn and neither stands", () => {
    const src = besideWall(2800);
    const r = repair(src);
    expect(r.source).toBe(src);
    expect(r.changes).toEqual([]);
    expect(r.unresolved).toMatchObject([
      { level: 0, id: "u.t", reason: expect.stringContaining("`at (2050, 1500)` and `rotate 90`") },
      { level: 0, id: "u.t", reason: expect.stringMatching(/^proposed turn: .*left as written$/) },
    ]);
  });

  const sharedTub = "furniture bathtub id=t at (2000,1500) size 700x1700 rotate 270";
  const lower = `place c() as u at (0,0)
    wall id=p partition thickness 100 { (1900,1500) (2800,1500) }
    wall id=r partition thickness 100 { (2750,1500) (2750,3400) }`;
  const upper = `place c() as v at (0,0)
    wall id=p partition thickness 100 { (1900,1500) (2800,1500) }
    wall id=r partition thickness 100 { (2750,1000) (2750,2360) }
    wall id=l partition thickness 100 { (1950,2390) (1950,3400) }`;

  it("names the different turns at a shared proposed position, including a turn already written", () => {
    const src = storeys(sharedTub, lower, upper);
    const r = repair(src);
    expect(r.source).toBe(src.replace("rotate 270", "rotate 90"));
    expect(r.changes.map((c) => [c.level, c.kind, c.toRotate])).toEqual([
      [0, "rotated", 90],
      [1, "rotated", 90],
    ]);
    expect(r.unresolved.map((u) => [u.level, u.id])).toEqual([
      [0, "u.t"],
      [1, "v.t"],
    ]);
    for (const u of r.unresolved) {
      expect(u.reason).toContain("agree on `at (2000, 1550)` but need different turns there");
      expect(u.reason).toContain("(level 0: `rotate 90`, level 1: `rotate 270`)");
      expect(u.reason).not.toContain("need different edits");
    }
    // Each storey on its own can write exactly the placement the note describes.
    expect(written(repair(storeys(sharedTub, lower)).source)).toEqual([
      "furniture bathtub id=t at (2000,1550) size 700x1700 rotate 90",
    ]);
    expect(written(repair(storeys(sharedTub, upper)).source)).toEqual([
      "furniture bathtub id=t at (2000,1550) size 700x1700 rotate 270",
    ]);
  });

  it("shows a differing turn even when the first storeys would all keep the same angle", () => {
    const tub = sharedTub.replace("rotate 270", "rotate 90");
    const src = storeys(tub, lower, lower, lower, lower, upper);
    const r = repair(src);
    expect(r.source).toBe(src);
    expect(r.unresolved.map((u) => u.level)).toEqual([0, 1, 2, 3, 4]);
    expect(r.unresolved[0]!.reason).toContain("agree on `at (2000, 1550)` but need different turns there");
    expect(r.unresolved[0]!.reason).toContain("level 0: `rotate 90`");
    expect(r.unresolved[0]!.reason).toContain("level 4: `rotate 270`, and 1 more");
  });

  it("says only the position was left when the storeys then agree on a turn", () => {
    const tub = "furniture bathtub id=t at (4150,1500) size 700x1700 rotate 270";
    const r = repair(
      storeys(
        tub,
        "place c() as u at (0,0) wall id=p partition thickness 100 { (4000,1500) (4850,1500) }",
        "place c() as u at (0,0)",
      ),
    );
    expect(written(r.source)).toEqual(["furniture bathtub id=t at (4150,1500) size 700x1700 rotate 90"]);
    expect(r.changes.map((c) => [c.level, c.id, c.kind])).toEqual([
      [0, "u.t", "rotated"],
      [1, "u.t", "rotated"],
    ]);
    const said = r.unresolved.filter((u) => u.reason.includes("need different edits"));
    expect(said.map((u) => u.level)).toEqual([0]);
    expect(said[0]!.reason).toMatch(
      /^at its final position it penetrates wall "p" — proposed move: pushed clear of wall "p"/,
    );
    expect(said[0]!.reason).toMatch(/— its position is left as written$/);
    expect(said[0]!.reason).not.toContain("proposed turn:");
    expect(said[0]!.reason).not.toContain("rotate 90");
    expect(said[0]!.reason).toContain("(level 0: `at (4150, 1550)`, level 1: no edit)");
  });

  it("leaves it alone when one of them draws it twice", () => {
    const src = storeys(BED, "place c() as u at (0,0)", "place c() as u at (0,0) place c() as v at (9000,0)");
    const r = repair(src);
    expect(r.source).toBe(src);
    expect(r.unresolved.map((u) => [u.level, u.id])).toEqual([
      [0, "u.b"],
      [1, "u.b"],
      [1, "v.b"],
    ]);
    expect(r.unresolved[0]!.reason).toContain("expands to 3 pieces (u.b, and 2 on other storeys)");
  });

  it("does not count a storey that only names it in an untaken `if`", () => {
    const r = repair(
      storeys(
        BED,
        "place c() as u at (1000,500)",
        "room id=r at (0,0) size 4000x3000 if 1 == 2 { place c() as v at (0,0) }",
      ),
    );
    expect(written(r.source)).toEqual(["furniture bed id=b at (150,1000) size 2000x1500 rotate 270"]);
    expect(r.unresolved).toEqual([]);
  });
});
