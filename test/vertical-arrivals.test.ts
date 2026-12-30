/** RM9.780: the floor and the room where a person steps off a flight or car. */
import { expect, it } from "vitest";
import { DEFAULT_TOL } from "../src/analyze.js";
import { buildingGround } from "../src/analyze/storey-walk.js";
import { resolvePlan } from "../src/resolve-full.js";
import { arrivalRuns } from "../src/vertical-links.js";
import { checkPredicates } from "../src/intent.js";
import { suggestResolved } from "../src/suggest.js";
import { compile, describe, impact, lint, lintWithCoverage, repair } from "../src/index.js";
import type { RRoom } from "../src/ir.js";
import { liftSides } from "../src/lift-sides.js";
import { D4_ELEMENTS, type GroupElement } from "./helpers/d4-oracle.js";

function place(g: GroupElement, name: string): string {
  return `place ${name}() as u at (0,0)${g.rotate ? ` rotate ${g.rotate}` : ""}${g.mirror ? " mirror x" : ""}`;
}

it("a cut below a turn leaves the wall across the departing flight", () => {
  // 12 of 18 risers at 3600 / 18 = 200 mm put the floor at 2400, in the wall from head to top.
  for (const g of D4_ELEMENTS) {
    const plan = (head: string, wall = "") => `plan "Turn" {
  height 3600
  component turn() {
    stair id=s dir up width 1000 {
      flight at (1000,2000) size 1000x3080 risers 12
      landing at (1000,1000) size 1000x1000
      flight at (2000,1000) size 1400x1000 risers 6
    }
    wall id=w interior thickness 100 ${wall} { (0,1500) (3000,1500) }
    opening at (1500,1500) width 1400 wall w ${head}
  }
  ${place(g, "turn")}
}`;
    for (const [src, blocked] of [
      [plan("head 2100"), true],
      [plan("head 2400"), true],
      [plan("head 2401"), false],
      [plan(""), false],
      [plan("head 2100", "height 2400"), false],
    ] as const) {
      const d = describe(src, { facts: ["stairs", "clearances"] });
      expect(
        d.diagnostics.filter((x) => x.severity === "error"),
        src,
      ).toEqual([]);
      expect(d.stairs![0]!.landings![0]!.level_mm).toBe(2400);
      expect(d.clearances!.stairs![0]!.landings.find((l) => l.end === "turn")).toEqual({
        end: "turn",
        need_mm: 1000,
        clear_mm: blocked ? 0 : 1000,
        by: blocked ? { kind: "wall", id: "u.w" } : null,
      });
      expect(lint(src).filter((x) => x.code === "W_STAIR_NO_LANDING")).toHaveLength(blocked ? 1 : 0);
    }
  }
});

/** A placed component per storey, retaining one shaft id through every frame. */
function building(g: GroupElement, ...storeys: [number, string][]): string {
  return `plan "Arrival" {
  grid 1
  ${storeys.map(([, body], i) => `component floor${i}() {\n${body}\n  }`).join("\n  ")}
  ${storeys.map(([level], i) => `level ${level} { ${place(g, `floor${i}`)} }`).join("\n  ")}
}`;
}

it.each([...D4_ELEMENTS])("counts changing cars into a new room, but never a return trip ($name)", (g) => {
  const a = "elevator id=a at (1000,1000) size 1500x1500";
  const b = "elevator id=b at (5000,1000) size 1500x1500";
  const c = "elevator id=c at (5000,2600) size 1000x1000";
  // A from -1 through 2/r to 7, B from 7 to 2/q, C from there to 4.
  const src = building(
    g,
    [
      -1,
      `room id=r at (0,0) size 4000x4000
      wall id=w exterior thickness 200 { (0,0) (4000,0) }
      door on w at 2000 width 1000
      ${a}`,
    ],
    [
      2,
      `wall interior thickness 100 { (4000,0) (4000,4000) }
      room id=r at (0,0) size 4000x4000
      room id=q at (4000,0) size 4000x4000
      ${a}
      ${b}
      ${c}`,
    ],
    [4, `room id=other at (4000,0) size 4000x4000\n${c}`],
    [7, `room id=r at (0,0) size 8000x4000\n${a}\n${b}`],
  );
  const d = describe(src, { facts: ["egress"] });
  expect(d.ok, src).toBe(true);
  expect(d.vertical!.reachable_levels).toEqual([-1, 2, 4, 7]);
  const middle = d.levels![1]!;
  expect(d.egress!.rooms.find((r) => r.id === "u.q")!.no_route).toBe("lift-only");
  expect(middle.access.rooms.find((r) => r.id === "u.q")).toMatchObject({ reachable: true, depthFromEntrance: 1 });
  expect(middle.circulation!.rooms.find((r) => r.roomId === "u.q")).toMatchObject({ entranceId: "u.b" });
  expect(lint(src).filter((x) => x.code === "W_ROOM_UNREACHABLE")).toEqual([]);

  // With A ending on 2, both B and C can only bring us back to q through its door.
  const back = src
    .replace(`8000x4000\n${a}`, "8000x4000")
    .replace("wall interior", "wall id=p interior")
    .replace("room id=q", "door on p at 2000 width 1000\nroom id=q");
  const again = describe(back);
  expect(again.ok, back).toBe(true);
  expect(again.levels![1]!.access.rooms.find((r) => r.id === "u.q")!.depthFromEntrance).toBe(2);
});

it("intersects every part of the head with the upper floor, including between voids", () => {
  const run = "stair id=s at (0,2000) size 1500x4000 dir";
  const tongue = "room id=r polygon (0,0) (3000,0) (3000,2000) (700,2000) (700,3000) (100,3000) (100,2000) (0,2000)";
  const outer = "wall exterior thickness 100 { (-500,0) (2500,0) (2500,7000) (-500,7000) close }";
  const court = "wall exterior thickness 100 { (-100,1000) (2000,1000) (2000,6500) (-100,6500) close }";
  for (const g of D4_ELEMENTS) {
    const warnings = (floor: string) => {
      const src = building(g, [-1, `${run} up`], [3, `${floor}\n${run} down`]);
      expect(describe(src).ok, src).toBe(true);
      return lint(src)
        .filter((x) => x.code === "W_STAIR_NO_VOID")
        .map((x) => x.level);
    };
    // At y = 2001 only x = 100..700 carries floor. No old sample (1, 750, 1499) hits it.
    expect(warnings(tongue)).toEqual([3]);
    expect(warnings(`${tongue}\nvoid at (100,2000) size 600x1000`)).toEqual([]);
    expect(warnings(`${tongue}\nvoid at (100,2000) size 200x1000\nvoid at (310,2000) size 390x1000`)).toEqual([3]);
    expect(warnings(outer)).toEqual([3]);
    expect(warnings(outer.replace("close", ""))).toEqual([]);
    expect(warnings(`${outer}\n${court}`)).toEqual([]);
  }
});

it("sizes the head for the arriving flight even when a narrower symbol shares its box", () => {
  for (const g of D4_ELEMENTS) {
    const plan = (lower: number, upper: number, x: number) =>
      building(
        g,
        [-1, `stair id=s at (0,1500) size 1500x4200 dir up width ${lower}`],
        [
          3,
          `stair id=s at (0,1500) size 1500x4200 dir down width ${upper}
          void id=v at (${x},1000) size 200x500`,
        ],
      );
    // The arriving square is [0,1500]². The 900-wide symbol spans only x = 300..1200.
    const src = plan(1500, 900, 0);
    const head = describe(src, { facts: ["clearances"] }).levels![1]!.clearances!.stairs![0]!.landings;
    expect(head.find((l) => l.end === "head")!.need_mm).toBe(1500);
    const warnings = (s: string) => {
      expect(describe(s).ok, s).toBe(true);
      return lint(s).filter((x) => x.code === "W_STAIR_HEAD_VOID");
    };
    expect(warnings(src).map((w) => w.message)).toEqual([expect.stringContaining("1500 mm short")]);
    expect(warnings(plan(1500, 900, -200))).toEqual([]);
    expect(warnings(plan(900, 1500, 0))).toEqual([]);
    // The 900 mm head starts at x=300. rectsOverlap requires more than 1 mm.
    expect(warnings(plan(900, 1500, 101))).toEqual([]);
    expect(warnings(plan(900, 1500, 102))).toHaveLength(1);
  }
});

it("needs continuous floor over the entire lift exit, across and out from the face", () => {
  const car = "elevator id=e at (1500,1500) size 1500x1500";
  for (const g of D4_ELEMENTS) {
    // A 400 mm notch between y = 3100 and 3500 cuts every way out to the south.
    const src = building(
      g,
      [
        -1,
        `room id=r at (0,0) size 5000x5000
       wall id=w exterior thickness 200 { (0,0) (5000,0) }
       door on w at 2500 width 1000
       ${car}`,
      ],
      [
        4,
        `room id=r polygon (0,0) (5000,0) (5000,3100) (1000,3100) (1000,3500) (5000,3500) (5000,5000) (0,5000)
       ${car}
       room id=q at (5000,0) size 3000x3000
       wall id=p interior thickness 100 { (5000,0) (5000,3000) }
       door on p at 1000 width 1000`,
      ],
    );
    const d = describe(src);
    expect(d.ok, src).toBe(true);
    expect(d.levels![1]!.circulation!.rooms.find((r) => r.roomId === "u.q")).toMatchObject({
      walkDistanceMm: 3500,
      bottleneckClearWidthMm: 900,
    });
  }

  // Two one-mm gaps between the old 50 mm ways. The middle strip is the only candidate.
  const box = (x: number, y: number, w: number, h: number) => ({ at: { x, y }, size: { w, h } });
  const lift = { id: "e", rect: { x: 1500, y: 1500, w: 1500, h: 1500 }, room: "r", tail: "bottom" as const };
  const sides = (width: number, gap: number) => {
    const rooms = [
      { id: "r", ...box(0, 0, 5000, 3100) },
      { id: "a", ...box(0, 3100 + gap, 1924, 500) },
      { id: "b", ...box(1925, 3100 + gap, width, 500) },
      { id: "c", ...box(2526, 3100 + gap, 1000, 500) },
    ] as RRoom[];
    return liftSides([lift], { rooms, connectors: [], walls: [], runs: [], voids: [] }).get("e");
  };
  expect(sides(600, 0)).toEqual(["bottom"]);
  expect(sides(599, 0)).toEqual(["top"]);
  expect(sides(600, 1)).toEqual(["top"]);
});

const foyer = `room id=h at (0,0) size 10000x6000
  wall id=w exterior thickness 200 { (0,0) (10000,0) }
  door on w at 3000 width 1000`;
const attic = "room id=all at (0,0) size 10000x6000";
const flight = (id: string, x: number, dir: string) => `stair id=${id} at (${x},1500) size 1000x3000 dir ${dir}`;

function arrivals(src: string) {
  const { levels, diagnostics } = resolvePlan(src);
  expect(
    diagnostics.filter((d) => d.severity === "error"),
    src,
  ).toEqual([]);
  const ground = buildingGround(levels, DEFAULT_TOL);
  return arrivalRuns(levels, ground.grounded, ground.roomReach);
}

it.each([...D4_ELEMENTS])("keeps the direct head of each stair despite a loop upstairs ($name)", (g) => {
  const both = (d: string) => `${flight("s", 1000, d)}\n${flight("t", 8000, d)}`;
  const src = building(
    g,
    [1, `${foyer}\n${both("up")}`],
    [
      2,
      `room id=a at (0,0) size 5000x6000
      room id=b at (5000,0) size 5000x6000
      ${both("up")}`,
    ],
    [3, `${attic}\n${both("down")}`],
  );
  // Mirroring x leaves the upper edge in place, then the frame turns clockwise.
  const head = ["top", "right", "bottom", "left"][g.rotate / 90];
  expect(
    arrivals(src)
      .get(2)
      ?.map((r) => [r.run.id, r.from, r.edges]),
  ).toEqual([
    ["u.s", { below: true, above: false }, [head]],
    ["u.t", { below: true, above: false }, [head]],
  ]);
});

it.each([...D4_ELEMENTS])("walks through the bedroom door even with a second way via the attic ($name)", (g) => {
  const pair = (d: string) => `${flight("s2", 3200, d)}\n${flight("s3", 8000, d)}`;
  const plan = (width: number) =>
    building(
      g,
      [1, `${foyer}\n${flight("s1", 1000, "up")}`],
      [
        2,
        `room id=hall at (0,0) size 5000x6000 uses hall
        room id=bed at (5000,0) size 5000x6000 uses bedroom
        wall id=p partition thickness 100 { (5000,0) (5000,6000) }
        door id=d on p at 3000 width ${width} swing into bed
        ${pair("up")}
        ${flight("s1", 1000, "down")}`,
      ],
      [3, `${attic}\n${pair("down")}`],
    );
  // A 710 mm door leaves 650 mm after the modeled leaf and stop. Also check
  // 650 nominal and widening the door in the original frame.
  for (const width of g.name === "e" ? [710, 650, 900] : [710]) {
    const src = plan(width);
    const d = describe(src);
    expect(d.ok, src).toBe(true);
    const level = d.levels![1]!;
    expect(level.access.rooms.find((r) => r.id === "u.bed")).toMatchObject({
      depthFromEntrance: 2,
      bottleneckClearWidth: width - 60,
    });
    const walk = level.circulation!;
    expect(walk.entranceId).toBe("u.s1");
    const bedroom = walk.rooms.find((r) => r.roomId === "u.bed")!;
    expect(bedroom.entranceId ?? walk.entranceId).toBe("u.s1");
    expect(bedroom.bottleneckClearWidthMm).toBe(width - 60);
    expect(lint(src).filter((w) => w.level === 2 && w.code === "W_PATH_TOO_NARROW")).toHaveLength(width < 900 ? 1 : 0);
  }
});

it("ignores roundoff at a shared sloping edge but keeps real floor gaps", () => {
  const car = { id: "l", rect: { x: 1500, y: -1450, w: 1500, h: 1500 }, room: "a", tail: "bottom" as const };
  const sides = (start: number, end: number, gap: number) => {
    const ring = (id: string, pts: number[][]) => ({ id, poly: pts.map(([x, y]) => ({ x, y })) }) as RRoom;
    const rooms = [
      ring("a", [
        [1000, -3000],
        [4000, -3000],
        [4000, end],
        [1000, start],
      ]),
      ring("b", [
        [1000, start + gap],
        [4000, end + gap],
        [4000, 3000],
        [1000, 3000],
      ]),
    ];
    return liftSides([car], { rooms, connectors: [], walls: [], runs: [], voids: [] }).get("l");
  };
  expect(sides(0, 500, 0)).toEqual(["bottom"]);
  expect(sides(0.1, 500.7, 0)).toEqual(["bottom"]);
  expect(sides(0.1, 500.7, 0.01)).toEqual(["top"]);
});

const car = "elevator id=l at (1500,1500) size 1500x1500";
it.each([...D4_ELEMENTS])("counts the wall depth only inside a door or opening ($name)", (g) => {
  const exit = (cut: string, y = 3350) => {
    const src = building(
      g,
      [1, `${foyer}\n${car}`],
      [
        2,
        `room id=lobby at (0,0) size 5000x3250
        room id=hall at (0,${y}) size 5000x2000
        wall id=p partition thickness 100 { (0,3300) (5000,3300) }
        ${cut}
        ${car}`,
      ],
    );
    return arrivals(src).get(2)![0]!.edges;
  };
  const front = ["bottom", "left", "top", "right"][g.rotate / 90];
  const back = ["top", "right", "bottom", "left"][g.rotate / 90];
  const opening = "opening at (2250,3300) width 1000 wall p";
  expect(exit(opening)).toEqual([front]);
  expect(exit("opening at (2250,3300) width 600 wall p")).toEqual([front]);
  expect(exit("door on p at 2250 width 1000")).toEqual([front]);
  expect(exit("")).toEqual([back]);
  expect(exit(opening, 3351)).toEqual([back]);
  expect(exit("opening at (2250,3300) width 599 wall p")).toEqual([back]);
});

it("uses the same 1 mm tolerance at the edge of a stair and the edge of a void", () => {
  for (const x of [1499.5, 1499, 1498.9]) {
    const src = `plan "Seam" {
      grid 0.1
      level 1 { stair id=s at (0,2000) size 1500x4000 dir up }
      level 2 {
        room id=r at (${x},0) size 3000x4000
        stair id=s at (0,2000) size 1500x4000 dir down
      }
    }`;
    expect(describe(src).ok, src).toBe(true);
    expect(lint(src).filter((w) => w.code === "W_STAIR_NO_VOID")).toHaveLength(x < 1499 ? 1 : 0);
  }
});

it("allows wall bands at either end of a narrow lift face", () => {
  for (const width of [600, 700, 800]) {
    const sides = (thickness: number) => {
      const lift = `elevator id=l at (1500,1500) size ${width}x1500`;
      const wall = (x: number) => `wall partition thickness ${thickness} { (${x},2800) (${x},3800) }`;
      const src = building(
        D4_ELEMENTS[0]!,
        [1, `${foyer}\n${lift}`],
        [2, `${attic}\n${lift}\n${wall(1500)}\n${wall(1500 + width)}`],
      );
      return arrivals(src).get(2)![0]!.edges;
    };
    expect(sides(width / 4)).toEqual(["bottom"]);
    expect(sides(width / 4 + 2)).toEqual(["top"]);
  }
});

function transferBuilding(n = 121, extra = "", sealed = false) {
  const cars = Array.from({ length: n }, (_, i) => `elevator id=a${i} at (${i * 3000 + 500},500) size 1500x1500`);
  const rooms = cars.map((_, i) => `room id=r${i} at (${i * 3000},0) size 3000x3000`);
  const other = "elevator id=other at (3500,3500) size 1500x1500";
  return `plan "Transfers" {
    level 1 {
      wall id=w exterior thickness 100 { (0,0) (3000,0) }
      door on w at 1500 width 900
      ${rooms[0]}
      ${cars[0]}
    }
    level 2 {
      ${rooms.join("\n")}
      ${sealed ? cars[0] : cars.join("\n")}
      ${extra}
    }
    level 3 {
      ${rooms[0]}
      room id=r1 at (3000,0) size 3000x6000
      ${cars[0]}
      ${other}
    }
    level 4 {
      room id=top at (0,0) size ${n * 3000}x6000
      ${cars.join("\n")}
      ${other}
    }
  }`;
}

it("reports exhausted transfer searches only on the crowded storey", { timeout: 30_000 }, () => {
  const src = transferBuilding();
  const d = describe(src);
  expect(d.ok).toBe(true);
  expect(d.vertical!.transfers_omitted).toEqual([2]);
  expect(d.levels![2]!.circulation!.rooms.find((r) => r.roomId === "r1")?.entranceId).toBe("other");
  const { diagnostics, coverage } = lintWithCoverage(src);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const reach = coverage!.families.find((f) => f.family === "reachability")!;
  expect(reach.skipped).toContainEqual(expect.objectContaining({ reason: "arrival-budget", levels: [2] }));
  expect(diagnostics.filter((d) => d.code === "W_ROOM_UNREACHABLE")).toEqual([]);
});

it.each([...D4_ELEMENTS])("keeps the walk through a door after a change of lifts ($name)", (g) => {
  const a = "elevator id=a at (1000,1500) size 1500x1500";
  const b = "elevator id=b at (4500,1500) size 1500x1500";
  const pair = (d: string) => `${flight("s2", 7300, d)}\n${flight("s3", 11500, d)}`;
  const plan = (width: number, first: boolean) =>
    building(
      g,
      [1, `${foyer}\n${a}`],
      [
        2,
        `room id=r at (0,0) size 3500x6000
      room id=x at (3500,0) size 6000x6000 uses hall
      room id=y at (9500,0) size 4500x6000 uses bedroom
      wall id=p partition thickness 100 { (9500,0) (9500,6000) }
      door on p at 3000 width ${width} swing into y
      ${a}
      ${first ? b : pair("up")}
      ${first ? pair("up") : b}`,
      ],
      [
        3,
        `room id=P at (0,0) size 6500x6000
      room id=Q at (6500,0) size 7500x6000
      ${a}
      ${b}
      ${pair("down")}`,
      ],
    );
  for (const width of g.name === "e" ? [710, 900] : [710]) {
    const src = plan(width, !!g.mirror);
    const d = describe(src);
    expect(d.ok, src).toBe(true);
    const level = d.levels![1]!;
    expect(level.access.rooms.find((r) => r.id === "u.y")).toMatchObject({
      depthFromEntrance: 2,
      bottleneckClearWidth: width - 60,
    });
    expect(level.circulation!.rooms.find((r) => r.roomId === "u.y")).toMatchObject({
      entranceId: "u.b",
      bottleneckClearWidthMm: width - 60,
    });
    expect(lint(src).filter((w) => w.level === 2 && w.code === "W_PATH_TOO_NARROW")).toHaveLength(
      width === 710 ? 1 : 0,
    );
  }
});

it("walks from the other end of a split stair reached by transfer", () => {
  const src = building(
    D4_ELEMENTS[0]!,
    [1, `${foyer}\n${flight("s", 1000, "up")}`],
    [
      2,
      `room id=a at (0,0) size 10000x3000
    room id=b at (0,3000) size 10000x3000
    wall partition thickness 100 { (0,3000) (1000,3000) }
    wall partition thickness 100 { (2000,3000) (10000,3000) }
    ${flight("s", 1000, "up")}
    stair id=t at (8000,500) size 1000x2000 dir up`,
    ],
    [
      3,
      `${attic}\n${flight("s", 1000, "down")}
    stair id=t at (8000,500) size 1000x2000 dir down`,
    ],
  );
  const d = describe(src);
  expect(d.ok, src).toBe(true);
  const level = d.levels![1]!;
  for (const room of ["u.a", "u.b"]) {
    expect(level.access.rooms.find((r) => r.id === room)).toMatchObject({
      reachable: true,
      depthFromEntrance: 1,
      bottleneckClearWidth: 1000,
    });
    expect(level.circulation!.rooms.map((r) => r.roomId)).toContain(room);
  }
  expect(level.circulation!.unmeasured ?? []).toEqual([]);
  expect(arrivals(src).get(2)![0]!.edges).toEqual(["top"]);
});

function narrowLobby(width: number, arc = false, gap = 0) {
  const lift = "elevator id=l at (1500,1500) size 700x1500";
  return building(
    D4_ELEMENTS[0]!,
    [1, `${foyer}\n${lift}`],
    [
      2,
      `
    room id=lobby at (0,0) size 5000x3250
    room id=hall at (0,${3350 + gap}) size 5000x2000
    wall id=w partition thickness 100 { (0,3300) ${arc ? "arc (3700,3300) radius 100000" : "(5000,3300)"} }
    opening on w at 1850 width ${width}
    ${lift}`,
    ],
  );
}

it("allows a 75% opening between wall faces without bridging a real floor gap", () => {
  const edge = (width: number, gap = 0) => arrivals(narrowLobby(width, false, gap)).get(2)![0]!.edges;
  expect(edge(550)).toEqual(["bottom"]);
  expect(edge(525)).toEqual(["bottom"]);
  expect(edge(524)).toEqual(["top"]);
  expect(edge(550, 1)).toEqual(["top"]);
});

it("does not fill a threshold on a curved wall", () => {
  const edge = (arc: boolean, gap = 0) => arrivals(narrowLobby(1000, arc, gap)).get(2)![0]!.edges;
  expect(edge(false)).toEqual(["bottom"]);
  expect(edge(true)).toEqual(["top"]);
  expect(edge(true, -100)).toEqual(["bottom"]);
});

it("reports unread reachability unless a complete storey already fails", { timeout: 30_000 }, () => {
  const check = (src: string) => {
    const d = describe(src);
    expect(d.ok).toBe(true);
    expect(d.vertical?.transfers_omitted).toEqual([2]);
    return checkPredicates([{ kind: "reachable", gate: false }], d)[0]!;
  };
  const src = transferBuilding();
  const result = check(src);
  expect(result).toMatchObject({ pass: false, unread: true });
  expect(result.detail).toMatch(/level 2/);
  expect(result.detail).not.toContain("unreachable");
  const other = check(src.replace("level 1 {", "level 1 {\nroom id=sealed at (-3000,0) size 3000x3000"));
  expect(other.pass).toBe(false);
  expect(other.unread).toBeUndefined();
  expect(other.detail).toContain("sealed");
  expect(other.detail).not.toContain("on level 2");
});

const partition = "wall id=p partition thickness 100 { (3000,0) (3000,3000) }";
it("does not propose a connecting door on an unread transfer storey", { timeout: 30_000 }, () => {
  const read = (src: string) => suggestResolved(src, resolvePlan(src));
  const door = { level: 2, roomId: "r1", code: "W_ROOM_UNREACHABLE" };
  expect(read(transferBuilding(2, partition, true)).suggestions).toContainEqual(expect.objectContaining(door));
  const incomplete = read(transferBuilding(121, partition));
  expect(incomplete.suggestions).not.toContainEqual(expect.objectContaining(door));
  expect(incomplete.incomplete).toBe(true);
});

it("does not count a withheld warning as a repair or a regression", { timeout: 30_000 }, () => {
  const before = transferBuilding(
    3,
    `wall id=q partition thickness 100 { (6000,0) (6000,3000) }
    door on q at 1500 width 900`,
    true,
  );
  const after = transferBuilding(121, partition);
  const code = "W_ROOM_UNREACHABLE";
  expect(lint(before)).toContainEqual(expect.objectContaining({ level: 2, code }));
  for (const result of [impact(before, after), impact(after, before)]) {
    expect(result.diagnostics.healed.map((d) => d.code)).not.toContain(code);
    expect(result.diagnostics.broke.map((d) => d.code)).not.toContain(code);
    expect(result.coverage.diagnostics.not_read).toEqual(
      expect.arrayContaining([
        code,
        "W_BATH_VIA_BEDROOM",
        "W_ROOM_VIA_PRIVATE",
        "W_PATH_TOO_NARROW",
        "W_CIRCUITOUS_PATH",
        "W_STAIR_NO_TRANSFER",
      ]),
    );
    expect(result.coverage.diagnostics.not_read).not.toContain("W_NO_ENTRANCE");
  }
});

it("leaves furniture alone when its circulation guard cannot check transfers", { timeout: 30_000 }, () => {
  const item = "furniture wardrobe at (2200,2200) size 600x600 in r1";
  expect(repair(transferBuilding(2, item)).changed).toBe(true);
  const src = transferBuilding(121, item);
  const result = repair(src);
  expect(result.unresolved).toContainEqual(
    expect.objectContaining({ level: 2, reason: expect.stringMatching(/transfer/i) }),
  );
  expect(result.source).toBe(src);
});

it("labels the circulation overlay only where the transfer check stopped", { timeout: 30_000 }, () => {
  const result = compile(transferBuilding(), { overlays: ["circulation"] });
  expect(result.errors).toEqual([]);
  const affected = result.pages!.map((p) => p.svg.includes("Walks not drawn: transfer search incomplete"));
  expect(affected).toEqual([false, true, false, false]);
});
