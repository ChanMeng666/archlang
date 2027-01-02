/** A hosted opening reaches the room drawn to its wall face (RM9.691, #2608). */
import { describe as suite, expect, it, vi } from "vitest";
import * as roomGeometry from "../src/analyze/rooms.js";
import { compile, describe, lint, lintWithCoverage } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";
import { connectorConnection, DEFAULT_TOL, EXTERIOR_NODE, roomBox } from "../src/analyze.js";
import { buildingLight } from "../src/analyze/storey-light.js";
import { computeRoomClearances } from "../src/analyze/occupancy.js";
import type { RDoor, RRoom } from "../src/ir.js";
import { windowSummaries } from "../src/describe/openings.js";
import { planCenterOfRooms } from "../src/site.js";
import { buildLintContext } from "../src/lint/context.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { habitableNoWindow } from "../src/lint/rules/room-contents.js";
import { roomNotEquatorFacing } from "../src/lint/rules/site.js";

const plan = (body: string): string => {
  const src = `plan "Face" {\n  units mm\n${body}\n}`;
  expect(compile(src, { noCache: true }).errors, src).toEqual([]);
  return src;
};

const entry = `wall id=w_n exterior thickness 72cm { (36cm,36cm) (7.19m,36cm) }
room id=flur at (72cm,72cm) size 380cm x 184cm uses hall
door id=haustuer on w_n at 353.5cm width 101cm`;

const bay = (t: number, y: number) => `wall id=w exterior thickness ${t} { (0,0) (7000,0) }
room id=r at (0,${y}) size 7000x3500 uses living
door id=d on w at 1200 width 900
window id=x on w at 3500 width 900
opening id=o on w at 5900 width 900`;

const codes = (src: string) => lint(src).map((d) => d.code);

suite("hosted openings at thick wall faces", () => {
  it("reads the reported front door alone as an entrance and runs all four families", () => {
    for (const y of [72, 71]) {
      const src = plan(entry.replace("72cm,72cm", `72cm,${y}cm`));
      const s = describe(src);
      expect(s.doors[0]!.between).toEqual(["exterior", "flur"]);
      expect(s.access.entrances).toEqual(["haustuer"]);
      expect(s.access.rooms[0]).toMatchObject({ id: "flur", reachable: true, depthFromEntrance: 1 });
      expect(s.circulation?.rooms[0]?.roomId).toBe("flur");
      const { diagnostics, coverage } = lintWithCoverage(src);
      expect(diagnostics).toEqual([]);
      for (const family of ["reachability", "doors", "circulation", "privacy"])
        expect(coverage!.families).toContainEqual({ family, status: "ran" });
    }
  });

  it.each([200, 400, 410, 720])("agrees at the centreline, face and 10 mm inside a %i mm wall", (t) => {
    for (const y of [0, t / 2, t / 2 - 10]) {
      const src = plan(bay(t, y));
      const s = describe(src);
      expect(s.doors[0]!.between).toEqual(["exterior", "r"]);
      expect(s.openings[0]!.between).toEqual(["exterior", "r"]);
      expect(s.windows[0]).toMatchObject({ room: "r", facing: "N" });
      expect(s.access.entrances).toEqual(["d", "o"]);
      expect(codes(src)).toEqual([]);
      const { ir } = resolvePlan(src);
      expect(buildingLight([ir!], DEFAULT_TOL)[0]!.windows[0]!.rooms).toEqual([{ room: "r", facing: "N" }]);
    }
  });

  it("names the outside wall until a window is put on it and names both ends of a quoted door move", () => {
    const living = entry.replace("uses hall", "uses living");
    const warning = (src: string) => lint(plan(src)).find((d) => d.code === "W_HABITABLE_NO_WINDOW");
    expect(warning(living)?.hints?.[0]).toContain("Add a `window` on wall `w_n`");
    for (const at of [1500, 1850]) expect(warning(`${living}\nwindow on w_n at ${at} width 900`)).toBeUndefined();
    const tee = plan(`${entry.replace("uses hall", 'label "入口" uses hall')}
wall id=p partition thickness 100 { (3310,360) (3310,2560) }`);
    const junction = "W_OPENING_AT_JUNCTION";
    const move = lint(tee)
      .find((d) => d.code === junction)
      ?.hints?.find((h) => h.startsWith("Move"));
    expect(move).toContain('still opens between the outside and "入口"');
    const clause = move!.split("`")[1]!;
    expect(clause).toBe("on w_n at 2035");
    const fixed = tee.replace("on w_n at 353.5cm", clause);
    expect(compile(fixed).errors).toEqual([]);
    expect(codes(fixed)).not.toContain(junction);
    expect(describe(fixed).doors[0]!.between).toEqual(["exterior", "flur"]);
  });

  it("finds a missing face of a partition and gives each room the shared window", () => {
    const src = plan(
      bay(720, 360).replace("exterior", "partition") + "\nroom id=b at (0,-3500) size 7000x3500 uses bedroom",
    );
    const s = describe(src);
    expect(s.doors[0]!.between).toEqual(["r", "b"]);
    expect(s.openings[0]!.between).toEqual(["r", "b"]);
    // The window already had an edge room at the centreline. Keep its name.
    expect(s.windows[0]!.room).toBe("b");
    // It stands between two rooms indoors, so it lights neither (RM9.936).
    expect(codes(src).filter((c) => c?.endsWith("_NO_WINDOW") || c === "W_ROOM_DISCONNECTED")).toEqual([
      "W_BEDROOM_NO_WINDOW",
      "W_HABITABLE_NO_WINDOW",
    ]);
    const { ir } = resolvePlan(src);
    expect(buildingLight([ir!], DEFAULT_TOL)[0]!.windows[0]!.rooms).toEqual([
      { room: "r", facing: "N" },
      { room: "b", facing: "S" },
    ]);
  });

  it("uses the true arc between floor-ring vertices, including for a polygonal clearance grid", () => {
    const src = plan(`wall id=w exterior thickness 720 { (6000,3000) arc (0,3000) radius 3000 }
room id=r circle at (3000,3000) radius 2640 uses living
door id=d on w at 52% width 900
window id=x on w at 23% width 800
opening id=o on w at 78% width 800`);
    const s = describe(src);
    expect(s.doors[0]!.between).toEqual(["exterior", "r"]);
    expect(s.openings[0]!.between).toEqual(["exterior", "r"]);
    expect(s.windows[0]!.room).toBe("r");
    expect(codes(src).filter((c) => c === "W_HABITABLE_NO_WINDOW" || c === "W_ROOM_DISCONNECTED")).toEqual([]);
    const { ir } = resolvePlan(src);
    const rooms = ir!.elements.filter((e): e is RRoom => e.kind === "room");
    const doors = ir!.elements.filter((e): e is RDoor => e.kind === "door");
    const [floor] = computeRoomClearances(rooms, [], doors, [], ir!.walls, DEFAULT_TOL);
    expect(floor!.reachableClearAreaM2).toBeGreaterThan(20);
  });

  it("recovers the opposite face when two existing contacts are on the same side", () => {
    const src = plan(`wall id=w partition thickness 720 { (0,0) (8000,0) }
room id=a at (0,-4360) size 8000x4000
room id=b at (0,0) size 4000x4000
room id=c at (4000,0) size 4000x4000
door id=d on w at 4000 width 900`);
    expect(describe(src).access.edges[0]).toMatchObject({
      between: ["a", "b"],
      straddles: ["b", "c"],
      ambiguous: false,
    });
  });

  it("keeps a two-room answer when a third room is just inside half the wall thickness", () => {
    const src = plan(`wall id=w partition thickness 720 { (0,0) (8000,0) }
room id=a at (0,-4000) size 8000x4000
room id=b at (0,0) size 4000x4000
room id=c at (4000,0) size 4000x4000
door id=d on w at 3700 width 900`);
    const { ir } = resolvePlan(src);
    const boxes = new Map(ir!.elements.filter((e): e is RRoom => e.kind === "room").map((r) => [r.id, roomBox(r)]));
    const d = ir!.elements.find((e): e is RDoor => e.kind === "door")!;
    expect(connectorConnection(d, boxes, DEFAULT_TOL, "drop")).toMatchObject({ between: ["a", "b"], ambiguous: false });
    expect(describe(src).doors[0]).toMatchObject({ between: ["a", "b"], straddles: ["b", "c"] });
    expect(codes(src)).toContain("W_ROOM_DISCONNECTED");
  });

  it.each([0, 350, 360])("stops at a 250 mm deep room starting %i mm from the centreline", (y) => {
    const src = plan(
      bay(720, y).replace("7000x3500", "7000x250") + `\nroom id=back at (0,${y + 250}) size 7000x3500 uses bedroom`,
    );
    const s = describe(src);
    expect(s.doors[0]!.between).toEqual(["exterior", "r"]);
    expect(s.openings[0]!.between).toEqual(["exterior", "r"]);
    expect(s.windows[0]!.room).toBe("r");
    expect(s.access.rooms.find((r) => r.id === "back")?.reachable).toBe(false);
    expect(codes(src)).toEqual(expect.arrayContaining(["W_BEDROOM_NO_WINDOW", "W_ROOM_DISCONNECTED"]));
    const behind = src.replace("uses bedroom", "uses living");
    expect(compile(behind).errors).toEqual([]);
    expect(lint(behind).find((d) => d.code === "W_HABITABLE_NO_WINDOW")?.hints?.[0]).toContain("No `exterior` wall");
  });

  it("stops at the face, and a distant nearest segment lends no reach to a free door", () => {
    for (const body of [
      bay(720, 361),
      bay(720, 2360)
        .replace("on w at 1200", "at (1200,2000)")
        .replace("on w at 3500", "at (3500,2000)")
        .replace("on w at 5900", "at (5900,2000)"),
    ]) {
      const src = plan(body);
      const s = describe(src);
      expect(s.doors[0]!.between).toEqual(["exterior"]);
      expect(s.windows[0]!.room).toBeNull();
      expect(s.openings[0]!.between).toEqual(["exterior"]);
      expect(codes(src)).toEqual(
        expect.arrayContaining(["W_NO_ENTRANCE", "W_ROOM_DISCONNECTED", "W_HABITABLE_NO_WINDOW"]),
      );
    }
  });

  it("follows both transformed instances on their own storeys", () => {
    const src = plan(`component Bay() {
${bay(720, 360)}
}
level 0 { place Bay() as a at (0,0) rotate 90 }
level 1 { place Bay() as b at (12000,0) mirror x }`);
    const levels = describe(src).levels!;
    expect(levels.map((l) => l.windows[0]!.room)).toEqual(["a.r", "b.r"]);
    expect(levels.map((l) => l.windows[0]!.facing)).toEqual(["E", "N"]);
    expect(levels.map((l) => l.doors[0]!.between)).toEqual([
      ["exterior", "a.r"],
      ["exterior", "b.r"],
    ]);
    expect(levels.map((l) => l.openings![0]!.between)).toEqual([
      ["exterior", "a.r"],
      ["exterior", "b.r"],
    ]);
    expect(codes(src)).toEqual([]);
  });
});

suite("edge contacts at gaps and room ends", () => {
  const wall = (t: number) => `wall id=w exterior thickness ${t} { (0,0) (8000,0) }`;

  it.each([200, 390])("keeps the entrance beside a gap in a %i mm wall", (t) => {
    // The centre is 210 mm past b and 90 mm short of c. The span covers both.
    const src = plan(`${wall(t)}
room id=b at (0,${t / 2}) size 3850x4000
room id=c at (4150,${t / 2}) size 3850x4000
door id=d on w at 4060 width 1000`);
    const s = describe(src);
    expect(s.doors[0]).toMatchObject({ between: ["exterior", "c"], straddles: ["b", "c"] });
    expect(s.access.edges[0]).toMatchObject({ between: ["exterior", "c"], ambiguous: false });
    expect(s.access.entrances).toEqual(["d"]);
    expect(s.access.rooms.map((r) => r.reachable)).toEqual([false, true]);
    expect(codes(src)).not.toContain("W_NO_ENTRANCE");
  });

  it.each([200, 390])("prints both rooms in the window schedule on a %i mm wall", (t) => {
    const src = plan(`${wall(t)}
room id=b at (0,${t / 2}) size 3950x4000
room id=c at (4050,${t / 2}) size 3950x4000
window id=x on w at 4000 width 900
schedule openings`);
    expect(compile(src).svg).toContain(">b / c</text>");
  });

  it.each([200, 390, 400, 720])("keeps one contact up to 200 mm past the room end on a %i mm wall", (t) => {
    for (const x of [4100, 4200, 4201]) {
      const src = plan(`${wall(t)}
room id=r at (0,${Math.min(t / 2, 200)}) size 4000x3500
door id=d on w at ${x} width 900`);
      const s = describe(src);
      const within = x <= 4200;
      expect(s.doors[0]!.between).toEqual(within ? ["exterior", "r"] : ["exterior"]);
      expect(s.access.edges[0]!.ambiguous).toBe(false);
      expect(s.access.entrances).toEqual(within ? ["d"] : []);
      expect(s.access.rooms[0]!.reachable).toBe(within);
      expect(codes(src).includes("W_NO_ENTRANCE")).toBe(!within);
    }
  });

  it("does not restore two contacts on the same side when both normals miss", () => {
    const src = plan(`${wall(400)}
room id=b at (0,200) size 3950x4000
room id=c at (4050,200) size 3950x4000
door id=d on w at 4000 width 900`);
    const s = describe(src);
    expect(s.doors[0]).toMatchObject({ between: [], straddles: ["b", "c"] });
    expect(s.access.edges[0]!.ambiguous).toBe(true);
    expect(s.access.entrances).toEqual([]);
  });
});

// Each placement keeps its own wall and rooms. Reversing the authored
// rooms changes their map order without changing the physical layout.
function reviewPlan(turn: number, mirror: boolean, reverse: boolean): string {
  const rows: string[] = ['plan "Wall faces" {', "units mm", "site { hemisphere north }"];
  let x = 10000;
  function place(id: string, walls: string, rooms: string[], holes = "") {
    const transform = `${turn ? ` rotate ${turn}` : ""}${mirror ? " mirror x" : ""}`;
    rows.push(
      `component Bay${id}() {`,
      walls,
      ...(reverse ? rooms.reverse() : rooms),
      holes,
      "}",
      `place Bay${id}() as ${id} at (${x},10000)${transform}`,
    );
    x += 20000;
  }

  for (const t of [400, 720]) {
    place(
      `tee${t}`,
      `wall id=w partition thickness ${t} { (0,0) (8000,0) }
wall id=p partition thickness 100 { (4000,0) (4000,4360) }`,
      [
        `room id=b at (0,${t / 2}) size 3950x4000`,
        `room id=c at (4050,${t / 2}) size 3950x4000`,
        `room id=a at (0,${-4000 - t / 2}) size 8000x4000`,
      ],
      "door id=d on w at 4000 width 900",
    );
  }
  const w = "wall id=w exterior thickness 720 { (0,0) (7000,0) }";
  const living = "room id=l at (0,360) size 7000x3500 uses living";
  const spare = "room id=z at (0,5000) size 7000x1500 uses hall";
  place("near", w, [living, spare], "window id=x on w at 300 width 500");
  place("wing", w, [living, "room id=other at (0,-3860) size 7000x3500 uses hall"]);
  for (const at of [3350, 3500]) {
    place(
      `side${at}`,
      w,
      ["room id=a at (0,360) size 3500x3500 uses living", "room id=b at (3500,360) size 3500x3500 uses living"],
      `window id=x on w at ${at} width 200`,
    );
  }
  for (const y of [250, 450, 700]) {
    place(
      `deep${y}`,
      w.replace("720", "1400"),
      y === 450
        ? ["room id=l at (0,450) size 7000x150 uses hall", "room id=back at (0,600) size 7000x3000 uses hall"]
        : [`room id=l at (0,${y}) size 7000x3500 uses hall`, spare],
      "door id=d on w at 1200 width 900\nwindow id=x on w at 3200 width 500\nopening id=o on w at 5500 width 900",
    );
  }
  place("inside", w, ["room id=r at (0,-2000) size 7000x4000 uses hall", spare], "window id=x on w at 3000 width 500");
  // The 3-4-5 wall's inward unit normal is (-0.6, 0.8). Its inner
  // face starts at (-216, 288) and its outward normal points mostly north.
  place(
    "slope",
    "wall id=w exterior thickness 720 { (0,0) (5600,4200) }",
    [
      "room id=l polygon (-216,288) (5384,4488) (3284,7288) (-2316,3088) uses hall",
      "room id=z at (0,-3000) size 4000x1500 uses hall",
    ],
    "door id=d on w at 1200 width 900\nwindow id=x on w at 4200 width 500",
  );
  return [...rows, "}"].join("\n");
}

suite("wall faces under rotations, reflections and both room orders", () => {
  it.each([
    [0, "N"],
    [90, "E"],
    [180, "S"],
    [270, "W"],
  ] as const)("keeps the same physical contacts after a %i degree turn", (turn, facing) => {
    for (const mirror of [false, true]) {
      for (const reverse of [false, true]) {
        const src = reviewPlan(turn, mirror, reverse);
        const { ir, diagnostics } = resolvePlan(src);
        expect(
          diagnostics.filter((d) => d.severity === "error"),
          src,
        ).toEqual([]);
        const ctx = buildLintContext(ir!, DEFAULT_RULESET, [habitableNoWindow, roomNotEquatorFacing]);
        const edges = ctx.access().edges;
        for (const t of [400, 720]) {
          const id = `tee${t}`;
          const edge = edges.find((e) => e.doorId === `${id}.d`)!;
          expect(edge).toMatchObject({ ambiguous: true, between: [`${id}.a`, ""] });
          expect(edge.straddles?.slice().sort()).toEqual([`${id}.b`, `${id}.c`]);
        }

        const windows = windowSummaries(
          ctx.windows,
          ctx.roomRects,
          DEFAULT_TOL,
          undefined,
          planCenterOfRooms(ctx.roomRects),
          0,
          () => ctx.wallSegs,
        );
        const light = buildingLight([ir!], DEFAULT_TOL)[0]!.windows;
        const checkLight = (id: string, room: string) => {
          expect(windows.find((w) => w.id === `${id}.x`)).toMatchObject({ room, facing });
          expect(light.find((w) => w.el.id === `${id}.x`)?.rooms).toEqual([{ room, facing }]);
        };
        checkLight("near", "near.l");
        checkLight("side3350", "side3350.a");
        for (const id of ["side3500.x", "inside.x"]) {
          expect(windows.find((w) => w.id === id)?.room).toBeNull();
          expect(light.find((w) => w.el.id === id)?.rooms).toEqual([]);
        }

        for (const id of ["slope", "deep250", "deep450", "deep700"]) {
          checkLight(id, `${id}.l`);
          for (const kind of id === "slope" ? ["d"] : ["d", "o"]) {
            expect(edges.find((e) => e.doorId === `${id}.${kind}`)).toMatchObject({
              ambiguous: false,
              between: [EXTERIOR_NODE, `${id}.l`],
            });
          }
        }

        const aspects = roomNotEquatorFacing.check(ctx);
        expect(aspects).toHaveLength(facing === "S" ? 0 : 2);
        for (const d of aspects) expect(d.message).toContain(`they face ${facing}.`);
        const advice = habitableNoWindow.check(ctx).map((d) => d.hints![0]!);
        expect(advice).toHaveLength(4);
        expect(advice.find((h) => h.includes("wing.l"))).toContain("No `exterior` wall");
        for (const id of ["side3350.b", "side3500.a", "side3500.b"]) {
          expect(advice.find((h) => h.includes(id))).toContain("Add a `window`");
        }
      }
    }
  });
});

it("resolves repeated inward swings with bounded work", () => {
  const src = `plan "Repeated" {\nwall id=w exterior thickness 1000 { (0,0) (3040000,0) }
for i in 0..1900 {
  room at (i*1600,510) size 1600x2500
  door at (i*1600 +800,0) width 800 wall w swing inward
}
}`;
  const result = resolvePlan(src);
  expect(result.diagnostics).toEqual([]);
  const doors = result.ir!.elements.filter((e) => e.kind === "door");
  expect(doors).toHaveLength(1900);
  expect(doors.every((d) => d.swing === "in")).toBe(true);
});

it("reads the existing thin-wall floor shapes without rebuilding each room for every swing", () => {
  const boxes = vi.spyOn(roomGeometry, "roomBox");
  try {
    const result = resolvePlan(`plan "Thin" {
wall id=w exterior thickness 200 { (0,0) (51200,0) }
for i in 0..32 {
  room at (i*1600,100) size 1600x2500
  door at (i*1600 +800,0) width 800 wall w swing inward
}
}`);
    expect(result.diagnostics).toEqual([]);
    const doors = result.ir!.elements.filter((e) => e.kind === "door");
    expect(doors).toHaveLength(32);
    expect(doors.every((d) => d.swing === "in")).toBe(true);
    expect(boxes.mock.calls.length).toBeLessThanOrEqual(32);
  } finally {
    boxes.mockRestore();
  }
});
