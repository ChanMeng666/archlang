/** A hosted opening reaches the room drawn to its wall face (RM9.691, #2608). */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, lintWithCoverage } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";
import { connectorConnection, DEFAULT_TOL, roomBox } from "../src/analyze.js";
import { buildingLight } from "../src/analyze/storey-light.js";
import { computeRoomClearances } from "../src/analyze/occupancy.js";
import type { RDoor, RRoom } from "../src/ir.js";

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
    expect(codes(src).filter((c) => c?.endsWith("_NO_WINDOW") || c === "W_ROOM_DISCONNECTED")).toEqual([]);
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
