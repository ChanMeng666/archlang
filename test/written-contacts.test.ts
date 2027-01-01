/**
 * A wall and a room written in feet and inches meet by the lengths written, not by each length's
 * rounded millimetres (RM9.839). `16in` centred on `8ft` ends at 8ft8in, where the room starts, and
 * is drawn 406 mm wide on 2438 with the room from 2642: 1 mm apart. The drawing stays rounded.
 *
 * The oracle is the same plan written in exact decimal millimetres by hand, which no imperial
 * literal and none of this code reaches.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, planToJson, planFromJson, format, resolvePlan, type World } from "../src/index.js";
import { roomBox } from "../src/analyze.js";
import type { RRoom } from "../src/ir.js";
import { suggestTopology } from "../src/suggest.js";
import { makeVirtualWorld } from "../src/world.js";

const POSES = ["as drawn", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"];
const body = (t: string, c: string, f: string): string => `
  wall id=w exterior thickness ${t} { (0,${c}) (6000,${c}) }
  room id=r at (0,${f}) size 6000x3000 uses bedroom
  window id=n on w at 50% width 1200
  door id=d on w at 15% width 900`;
const plan = (t: string, c: string, f: string, pose = "as drawn"): string =>
  pose === "as drawn"
    ? `plan "p" {${body(t, c, f)}\n}`
    : `plan "p" {\ncomponent C() {${body(t, c, f)}\n}\nplace C() as u at (9000,9000) ${pose}\n}`;

const codes = (src: string, world?: World): string[] => lint(src, { world }).map((d) => d.code ?? "");
/** What the plan's one door and one window are read to reach. */
function reached(src: string, world?: World) {
  const d = describe(src, { world });
  expect(d.diagnostics.filter((x) => x.severity === "error")).toEqual([]);
  const bare = (id: string | null | undefined) => id?.split(".").at(-1) ?? null;
  return { window: bare(d.windows[0]!.room), door: d.doors[0]!.between.map(bare).sort() };
}
const TOUCHES = { window: "r", door: ["exterior", "r"] };
const APART = { window: null, door: ["exterior"] };
const LOST = ["W_ROOM_DISCONNECTED", "W_BEDROOM_NO_WINDOW"];

suite("a wall and a room written in inches", () => {
  it.each(POSES)("meet where the written lengths meet, %s", (pose) => {
    for (const [t, c, f] of [
      ["16in", "8ft", "8ft8in"],
      ["17in", "1in", "9.5in"],
      ["16in", "8ft", "9ft-4in"],
      ["2 * 8in", "8ft", "8ft8in"],
    ] as const) {
      const src = plan(t, c, f, pose);
      expect([f, reached(src)]).toEqual([f, TOUCHES]);
      for (const code of LOST) expect(codes(src)).not.toContain(code);
    }
  });

  it.each(POSES)("stay apart when written a sixteenth apart, %s", (pose) => {
    for (const f of ["8ft8.0625in", "8ft9in", "8ft + 8.0625in"]) {
      const src = plan("16in", "8ft", f, pose);
      expect([f, reached(src)]).toEqual([f, APART]);
      expect(codes(src)).toEqual(expect.arrayContaining(LOST));
    }
  });

  it("add up halves and sixteenths as written", () => {
    // 16 * 0.5in is 8in, drawn 208 mm; 128 * 0.0625in is 8in, drawn 256 mm.
    for (const sum of ["16*0.5in", "128*0.0625in", Array(16).fill("0.5in").join("+")]) {
      expect(reached(plan("16in", "8ft", `8ft+${sum}`))).toEqual(TOUCHES);
      expect(reached(plan("16in", "8ft", `8ft+0.0625in+${sum}`))).toEqual(APART);
    }
  });

  it("agree with the same plan in exact decimals over every whole-inch wall and centre", () => {
    let lost = 0;
    for (let t = 16; t <= 30; t += 1)
      for (const c of [0, 1, 7, 96]) {
        const f = c + t / 2;
        const inches = plan(`${t}in`, `${c}in`, `${f}in`);
        const exact = plan(`${(t * 254) / 10}`, `${(c * 254) / 10}`, `${(f * 254) / 10}`);
        expect([t, c, reached(inches)]).toEqual([t, c, reached(exact)]);
        const [half, at, edge] = [Math.round(t * 25.4) / 2, Math.round(c * 25.4), Math.round(f * 25.4)];
        if (edge - at > half + 0.5) lost++;
      }
    // Rounded, this many of them stand apart by more than the half millimetre allowed before.
    expect(lost).toBeGreaterThan(3);
  });

  it("take component parameters, loops and modules with them", () => {
    const comp = `component C(t, c, f) {${body("t", "c", "f")}\n}`;
    const call = (f: string) => `plan "p" {\n${comp}\nplace C(16in, 8ft, ${f}) as u at (0,0) rotate 90\n}`;
    expect(reached(call("8ft8in"))).toEqual(TOUCHES);
    expect(reached(call("8ft8.0625in"))).toEqual(APART);
    const main = `plan "p" {\nimport "lib.arch": C\nplace C() as u at (0,0)\n}`;
    const lib = (f: string) =>
      makeVirtualWorld({ "lib.arch": `plan "l" {\ncomponent C() {${body("16in", "8ft", f)}\n}\n}` });
    expect(reached(main, lib("8ft8in"))).toEqual(TOUCHES);
    expect(reached(main, lib("8ft8.0625in"))).toEqual(APART);
  });

  it("keep a room whose edge only part of a wall backs square", () => {
    const src = `plan "p" {
  wall id=w exterior thickness 16in { (0,8ft) (6000,8ft) }
  room id=r polygon (0,8ft8in) (3000,8ft8in) (6000,8ft8in) (6000,6000) (0,6000) uses bedroom
  window id=n on w at 50% width 1200
  door id=d on w at 15% width 900
}`;
    expect(reached(src)).toEqual(TOUCHES);
    const short = src.replace("(0,8ft) (6000,8ft)", "(0,8ft) (2900,8ft)");
    expect(
      roomBox(room(short))
        .poly!.slice(0, 3)
        .map((p) => p.y),
    ).toEqual([2641, 2641, 2641]);
  });
});

const room = (src: string, id = "r"): RRoom =>
  resolvePlan(src).ir!.elements.find((e): e is RRoom => e.kind === "room" && e.id === id)!;

suite("other shapes", () => {
  it("walls a wet room in on all four sides", () => {
    const wc = (side: string) => `plan "p" {
  wall id=w exterior thickness 16in { (8ft,8ft) (20ft,8ft) (20ft,18ft) (8ft,18ft) close }
  room id=r at (8ft8in,8ft8in) size ${side}x8ft8in uses wc
}`;
    expect(codes(wc("10ft8in"))).not.toContain("W_ROOM_NOT_ENCLOSED");
    expect(codes(wc("10ft7in"))).toContain("W_ROOM_NOT_ENCLOSED");
    expect(codes(wc("10ft8in").replace("8ft8in,8ft8in", "8ft8.0625in,8ft8in"))).toContain("W_ROOM_NOT_ENCLOSED");
  });

  it("a round room on the inner face of a round wall", () => {
    // Centre line 9ft8in = 2946.4 (2946), face 9ft = 2743.2 (2743), wall 16in (406): 2946 - 203.
    // At 9ft11in = 3022.6 (3023) the face is 9ft3in = 2819.4 (2819): 204 mm off a 203 mm half.
    const round = (r: string) => `plan "p" {
  wall id=w exterior thickness 16in { (-9ft11in,0) arc (9ft11in,0) radius 9ft11in cw arc (-9ft11in,0) radius 9ft11in cw }
  room id=r circle at (0,0) radius ${r} uses wc
}`;
    expect(codes(round("9ft3in"))).not.toContain("W_ROOM_NOT_ENCLOSED");
    expect(codes(round("9ft2.9375in"))).toContain("W_ROOM_NOT_ENCLOSED");
  });

  it("each storey on its own", () => {
    const storey = (n: number, f: string) => `level ${n} {${body("16in", "8ft", f)}\n}`;
    const d = describe(`plan "p" {\n${storey(1, "8ft8.0625in")}\n${storey(2, "8ft8in")}\n}`);
    expect(d.levels!.map((l) => l.windows[0]!.room)).toEqual([null, "r"]);
  });

  it("a wall written backwards, a loop, and one component placed twice", () => {
    for (const pose of POSES) {
      const back = (f: string) =>
        plan("16in", "8ft", f, pose).replace("{ (0,8ft) (6000,8ft) }", "{ (6000,8ft) (0,8ft) }");
      expect(reached(back("8ft8in"))).toEqual(TOUCHES);
      expect(reached(back("8ft8.0625in"))).toEqual(APART);
    }
    const sides = (src: string) => describe(src).windows.map((w) => w.room !== null);
    const loop = (f: string) => `plan "p" {
  for i in 0..2 {
    wall exterior thickness 16in { (i*30ft,8ft) (i*30ft+20ft,8ft) }
    room at (i*30ft,${f}) size 20ftx10ft uses bedroom
    window at (i*30ft+10ft,8ft) width 4ft
  }
}`;
    expect(sides(loop("8ft8in")).every(Boolean)).toBe(true);
    expect(sides(loop("8ft8.0625in")).some(Boolean)).toBe(false);
    const twice = (f: string) => `plan "p" {
component C(f) {${body("16in", "8ft", "f")}
}
place C(${f}) as u at (0,0)
place C(8ft9in) as v at (12000,0) mirror x
}`;
    expect(sides(twice("8ft8in"))).toEqual([true, false]);
  });

  it("a wall marked for demolition holds nothing", () => {
    const src = (mark: string) => `plan "p" {
  wall id=w exterior thickness 16in${mark} { (0,8ft) (6000,8ft) }
  room id=r at (0,8ft8in) size 6000x3000
}`;
    expect(room(src(""))._contact).toBeDefined();
    expect(room(src(" status demolish"))._contact).toBeUndefined();
  });

  it("walks the room as the touching metric plan is walked", () => {
    const walk = (src: string) => describe(src).circulation!.rooms[0]!;
    const inches = walk(plan("16in", "8ft", "8ft8in"));
    const metric = walk(plan("406", "2438", "2641"));
    expect(inches.bottleneckClearWidthMm).toBe(metric.bottleneckClearWidthMm);
    // The floors are drawn 1 mm apart, so the walk may end one 100 mm grid cell along.
    expect(Math.abs(inches.walkDistanceMm! - metric.walkDistanceMm!)).toBeLessThanOrEqual(100);
  });

  it("leaves an edge shared with another room where it is", () => {
    const src = `plan "p" {
  wall id=w exterior thickness 16in { (0,8ft) (4000,8ft) }
  room id=r at (0,8ft8in) size 6000x3000 uses bedroom
  room id=b at (4203,0) size 1797x8ft8in uses hall
}`;
    expect(describe(src).rooms.find((x) => x.id === "r")!.adjacent).toEqual(["b"]);
    expect(room(src)._contact).toBeUndefined();
  });
});

suite("bounded work", () => {
  const rooms = (n: number, at: (i: number) => [number, number]): RRoom[] => {
    const rows = Array.from({ length: n }, (_, i) => {
      const [x, y] = at(i).map((v) => `${v}ft`);
      return `wall exterior thickness 16in { (${x},${y}+8ft) (${x}+10ft,${y}+8ft) }
room at (${x},${y}+8ft8in) size 10ftx8ft`;
    });
    return resolvePlan(`plan "p" {\n${rows.join("\n")}\n}`).ir!.elements.filter((e): e is RRoom => e.kind === "room");
  };

  it("reads every room of a large plan", () => {
    const read = rooms(2000, (i) => [20 * Math.floor(i / 50), 20 * (i % 50)]);
    expect(read.filter((r) => r._contact)).toHaveLength(2000);
  });

  it("keeps the drawn reading when every room lies on every other", () => {
    const read = rooms(1500, () => [0, 0]);
    expect(read).toHaveLength(1500);
    expect(read.some((r) => r._contact)).toBe(false);
  });
});

suite("what does not move", () => {
  it("a metric plan 1 mm apart is apart, alone and after a round trip", () => {
    expect(reached(plan("406", "2438", "2642"))).toEqual(APART);
    expect(reached(plan("406", "2438", "2641"))).toEqual(TOUCHES);
    // An inch somewhere else in the plan proves nothing about these lengths.
    const mixed = plan("406", "2438", "2642").replace("width 900", "width 3ft");
    expect(reached(mixed)).toEqual(APART);
    // Plan JSON and fmt hold millimetres, so what the inches said is gone.
    const src = plan("16in", "8ft", "8ft8in");
    const json = planToJson(src).json!;
    expect(reached(planFromJson(json).source!)).toEqual(APART);
    expect(reached(format(src))).toEqual(APART);
  });

  it("the drawing and the printed sizes stay rounded, whatever was analysed first", () => {
    const src = plan("16in", "8ft", "8ft8in");
    const metric = plan("406", "2438", "2642");
    describe(src);
    lint(src);
    expect(compile(src).svg).toBe(compile(metric).svg);
    const r = describe(src).rooms[0]!;
    const m = describe(metric).rooms[0]!;
    expect([r.bbox, r.area_m2, r.floor_polygon]).toEqual([m.bbox, m.area_m2, m.floor_polygon]);
  });

  it("a site datum with a fraction of an inch does not stop the reading", () => {
    const src = plan("16in", "8ft", "8ft8in").replace(
      '"p" {',
      '"p" {\n  site { street south datum 10ft0.0625in "EGM96" }',
    );
    expect(reached(src)).toEqual(TOUCHES);
  });
});

it("a suggested window pastes back and lights the room in every pose", () => {
  for (const pose of POSES) {
    const bare = plan("16in", "8ft", "8ft8in", pose).replace(/ *window id=n.*\n/, "\n");
    const text = suggestTopology(bare).find((s) => s.code === "W_BEDROOM_NO_WINDOW")?.candidates[0]?.insertText;
    expect(text).toMatch(/^window on (u\.)?w at/);
    const fixed = `${bare.slice(0, -1)}  ${text}\n}`;
    expect(codes(fixed)).not.toContain("W_BEDROOM_NO_WINDOW");
    expect(reached(fixed)).toEqual(TOUCHES);
  }
});
