/** Exact curved contacts and the outside of a door through a thick wall (RM9.743). */
import { expect, it, vi } from "vitest";
import { compile, describe, lint, makeVirtualWorld, windowFloorSide } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";
import * as connectors from "../src/analyze/connectors.js";
import { connectorConnection, connectorFaces } from "../src/analyze/connectors.js";
import { outwardProbe } from "../src/analyze/outward-probe.js";
import { buildLintContext } from "../src/lint/context.js";
import { habitableNoWindow } from "../src/lint/rules/room-contents.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { reach } from "./helpers/import-walk.js";
import { roomBox } from "../src/analyze/rooms.js";
import type { RDoor, RRoom } from "../src/ir.js";

const plan = (body: string) => `plan "Exit" {\n${body}\n}`;

function curved(at: number, partition = false) {
  return `wall id=w ${partition ? "partition" : "exterior"} thickness 1000 { (6000,3000) arc (0,3000) radius 3000 }
room id=a polygon (500,3000) arc (3000,500) radius 2500 cw (3000,3000) uses living
room id=b polygon (3000,500) arc (5500,3000) radius 2500 cw (3000,3000) uses living
${partition ? "room id=other at (0,-3500) size 6000x3100" : ""}
door id=d on w at ${at}% width 900`;
}

it.each([47, 48, 51, 52, 53])("measures the two true arc spans at %i percent", (at) => {
  const src = plan(curved(at));
  expect(compile(src).errors).toEqual([]);
  const d = describe(src);
  const between = ["exterior", at > 50 ? "a" : "b"];
  expect(d.doors[0]).toMatchObject({ between, straddles: ["a", "b"] });
  expect(d.access.edges[0]).toMatchObject({ between, ambiguous: false, straddles: ["a", "b"] });
  expect(d.access.entrances).toEqual(["d"]);
  expect(lint(src).map((x) => x.code)).not.toContain("W_NO_ENTRANCE");

  const { elements } = resolvePlan(src).ir!;
  const boxes = new Map(elements.filter((e): e is RRoom => e.kind === "room").map((r) => [r.id, roomBox(r)]));
  const door = elements.find((e): e is RDoor => e.kind === "door")!;
  const face = connectorFaces(door, boxes)!.find((f) => f.cover.length === 2)!;
  // The dividing radius is at 50%. Each inset jamb is 400 mm along the host.
  const angle = ((at - 50) * Math.PI) / 100;
  expect(face.cover[0]!.mm).toBeCloseTo(2499 * (400 / 3000 + angle), 5);
  expect(face.cover[1]!.mm).toBeCloseTo(2499 * (400 / 3000 - angle), 5);

  // The landing lies outside the two sectors. Its far side must still
  // find the room at the true radius, even when its chord is out of reach.
  boxes.set("foot", { x: 2000, y: -4000, w: 2000, h: 3000 });
  const foot = {
    at: { x: 2500, y: -3000 },
    size: { w: 1000, h: 1000 },
    width: 1000,
    edge: "top" as const,
    landing: { x: 3000, y: -1000 },
  };
  expect(connectorConnection({ ...door, _foot: foot }, boxes, 200).between).toEqual([between[1], "foot"]);
});

it.each(["rotate 90", "mirror x", "rotate 270 mirror x"])("reads both kinds of curved wall under %s", (pose) => {
  for (const partition of [false, true]) {
    const src = plan(`component Wing() {\n${curved(52, partition)}\n}\nplace Wing() as k at (9000,9000) ${pose}`);
    expect(compile(src).errors).toEqual([]);
    const d = describe(src);
    expect(d.access.edges[0]).toMatchObject({
      between: partition ? ["k.a", "k.other"] : ["exterior", "k.a"],
      straddles: ["k.a", "k.b"],
      ambiguous: false,
    });
    expect(d.access.entrances).toEqual(partition ? [] : ["k.d"]);
  }
});

const shallow = `wall id=w exterior thickness 1000 { (0,0) (6000,0) }
room id=a at (0,0) size 6000x900 uses living
room id=b at (0,900) size 2950x3000 uses living
room id=c at (3050,900) size 2950x3000 uses living
door id=d on w at 3000 width 900`;

function exits(body: string) {
  const src = plan(body);
  expect(compile(src).errors).toEqual([]);
  const d = describe(src, { facts: ["egress"] });
  expect(d.egress!.omitted).toBeUndefined();
  return d;
}

it("walks out of the shallow room even though the longer probe lands in a gap", () => {
  const d = exits(shallow);
  expect(d.access.entrances).toEqual(["d"]);
  expect(d.egress!.exits).toMatchObject([{ door: "d", room: "a" }]);
  expect(d.egress!.rooms[0]!.hops).toBe(1);
  expect(d.egress!.not_walked).toBeUndefined();
});

it("keeps the outside probe a full thickness away when looking for water", () => {
  for (const bottom of [400, 800]) {
    const d = exits(shallow + `\noutdoor water at (0,-3000) size 6000x${3000 - bottom}`);
    expect(d.access.entrances).toEqual([]);
    expect(d.access.edges[0]!.onto).toBe("water");
    expect(d.egress!.exits).toEqual([]);
    expect(d.egress!.not_walked).toMatchObject([{ id: "d", reason: "onto-unwalkable-ground" }]);
  }
});

const back = `wall id=other exterior thickness 100 { (0,3900) (6000,3900) }
door id=f on other at 1500 width 900`;

it("reads the street side from the near floor", () => {
  const d = exits(`site { street north }\n${shallow}\n${back}`);
  expect(d.access.mainEntrance).toEqual({ door: "d", basis: "street", candidates: ["d"] });
});

it("keeps a balcony at the old probe position out of the exits and street candidates", () => {
  const d = exits(`site { street north }\n${shallow}\n${back}
outdoor balcony id=bal at (0,-3000) size 6000x2200`);
  expect(d.egress!.exits.map((e) => e.door)).toEqual(["f"]);
  expect(d.egress!.not_walked).toBeUndefined();
  expect(d.access.mainEntrance).toMatchObject({ door: "f", candidates: ["f"] });
});

it("falls back when the near faces agree and keeps the tolerance boundary inclusive", () => {
  const host = { a: { x: 0, y: 0 }, b: { x: 6000, y: 0 }, wallId: "w", category: "exterior", thickness: 400 };
  const door = { at: { x: 3000, y: 0 }, host };
  const near = (p: { y: number }) => p.y === 201;
  expect(outwardProbe(door, near, 200)?.p).toEqual({ x: 3000, y: -400 });
  expect(outwardProbe(door, near, 201)).toBeNull();
  for (const both of [true, false]) {
    expect(outwardProbe(door, (p) => (Math.abs(p.y) === 201 ? both : p.y < 0))?.p).toEqual({ x: 3000, y: 400 });
  }
});

const hint = (src: string) => lint(src).find((d) => d.code === "W_HABITABLE_NO_WINDOW")?.hints?.[0];

it.each([6000, 6100, 6200])("rejects a perpendicular room edge at x=%i beside a thick wall end", (x) => {
  const body = `wall id=w exterior thickness 1000 { (0,0) (6000,0) }
room id=a at (${x},0) size 4000x1800 uses living`;
  const fixed = plan(`${body}\nwindow id=v on w at 5700 width 600`);
  expect(compile(fixed).errors).toEqual([]);
  expect(describe(fixed).windows[0]!.room).toBeNull();
  expect(hint(plan(body))).toContain("No `exterior` wall");
  expect(hint(fixed)).toContain("No `exterior` wall");
  // A narrow window right at the corner is within 200 mm of the room's edge, but its glass ends at x=5950 at the
  // most: the room stands past the wall's end, with no floor behind the window.
  const narrow = plan(`${body}\nwindow id=v on w at 5850 width 300`);
  expect(compile(narrow).errors).toEqual([]);
  expect(describe(narrow).windows[0]!.room).toBeNull();
  expect(hint(narrow)).toContain("No `exterior` wall");
});

it("still suggests an almost parallel wall and credits a window on it", () => {
  const body = `wall id=w exterior thickness 1000 { (0,0) (6000,500) }
room id=a at (1000,650) size 4000x1800 uses living`;
  expect(hint(plan(body))).toContain("Add a `window` on wall `w`");
  for (const at of [2800, 3200]) {
    const src = plan(`${body}\nwindow id=v on w at ${at} width 900`);
    expect(compile(src).errors).toEqual([]);
    expect(describe(src).windows[0]!.room).toBe("a");
    expect(hint(src)).toBeUndefined();
  }
});

it("keeps the outside probe for access analysis off the playground compiler path", () => {
  const probe = "src/analyze/outward-probe.ts";
  expect(reach("src/describe-path.ts")).toContain(probe);
  expect(reach("src/compile-path.ts")).not.toContain(probe);
});

const crossing = (t: number) => `wall id=w exterior thickness ${t} { (0,0) (6000,0) }
room id=a at (0,${t / 2}) size 6000x3000
room id=b at (0,${-3010 - t / 2}) size 6000x3000
door id=d on w at 3000 width 900`;

const deepBay = (t: number) => `wall id=w exterior thickness ${t} { (1200,3000) arc (4800,3000) radius 3000 cw }
room id=living at (1200,3000) size 3600x3000 uses living`;

it.each([1000, 100, 200, 300, 399, 400, 500, 600, 700, 800, 900, 1100, 1200])(
  "rejects an exit when its outside sample is in a room (%i mm wall)",
  (t) => {
    expect(exits(crossing(t)).egress!.exits).toEqual([]);
  },
);

it.each([1000, 400, 500, 600, 700, 800, 900, 1100, 1200])(
  "names the exterior arc of a deep bay opening into the room (%i mm wall)",
  (t) => {
    const body = deepBay(t);
    expect(hint(plan(body))).toContain("Add a `window` on wall `w`");
    for (const at of [50, 55]) {
      const src = plan(body + `\nwindow on w at ${at}% width 1200`);
      expect(compile(src).errors).toEqual([]);
      expect(describe(src).windows[0]!.room).toBe("living");
      expect(hint(src)).toBeUndefined();
    }
  },
);

it("breaks an equal split on a curved face by declaration order", () => {
  for (const first of ["a", "b"]) {
    const [wall, a, b, door] = curved(50).split("\n").filter(Boolean);
    const src = plan([wall, ...(first === "a" ? [a, b] : [b, a]), door].join("\n"));
    expect(compile(src).errors).toEqual([]);
    expect(describe(src).doors[0]!.between).toEqual(["exterior", first]);
  }
});

it.each(["rotate 90", "mirror x", "rotate 270 mirror x"])(
  "keeps the outside and equal arc contacts under %s",
  (pose) => {
    const turn = (body: string) => `component Wing() {\n${body}\n}\nplace Wing() as k at (8500,9000) ${pose}`;
    expect(exits(turn(crossing(1000))).egress!.exits).toEqual([]);
    expect(exits(turn(curved(50))).doors[0]!.between).toEqual(["exterior", "k.a"]);
    expect(hint(plan(turn(deepBay(1000))))).toContain("Add a `window`");
  },
);

it("keeps the advice when a collinear vertex divides the bay chord", () => {
  const body = deepBay(1000).replace(
    "at (1200,3000) size 3600x3000",
    "polygon (1200,3000) (3000,3000) (4800,3000) (4800,6000) (1200,6000)",
  );
  expect(compile(plan(body)).errors).toEqual([]);
  expect(hint(plan(body))).toContain("Add a `window` on wall `w`");
  const fixed = plan(body + "\nwindow on w at 50% width 1200");
  expect(compile(fixed).errors).toEqual([]);
  expect(describe(fixed).windows[0]!.room).toBe("living");
  expect(hint(fixed)).toBeUndefined();
  const closed = body + "\nwall partition thickness 100 { (1200,3000) (4800,3000) }";
  expect(hint(plan(closed))).toContain("No `exterior` wall");
});

it.each([200, 1000])("keeps the daylight warning with bounded work on a deep bay (%i mm wall)", (t) => {
  const ir = resolvePlan(plan(deepBay(t))).ir!;
  const skipped: string[] = [];
  const ctx = buildLintContext(ir, DEFAULT_RULESET, [habitableNoWindow], undefined, (reason) => skipped.push(reason));
  const read = (left: number) =>
    habitableNoWindow.check({ ...ctx, building: { ...ctx.building, planSteps: { left } } });
  expect(read(1000)[0]!.hints![0]).toContain("Add a `window` on wall `w`");
  expect(skipped).toEqual([]);
  const limited = read(0);
  expect(limited.map((d) => d.code)).toEqual(["W_HABITABLE_NO_WINDOW"]);
  expect(limited[0]!.hints![0]).toContain("Check for an outside edge");
  expect(skipped).toEqual(["plan-budget"]);
});

it.each([100, 200, 300, 399])("names a thin bay and credits its installed window (%i mm wall)", (t) => {
  expect(hint(plan(deepBay(t)))).toContain("Add a `window` on wall `w`");
  const src = plan(deepBay(t) + "\nwindow on w at 50% width 1200");
  expect(compile(src).errors).toEqual([]);
  expect(describe(src).windows[0]!.room).toBe("living");
  expect(hint(src)).toBeUndefined();
});

it.each(["", "rotate 90", "mirror x", "rotate 270 mirror x"])(
  "pastes the named thin bay on an upper storey under %s",
  (pose) => {
    for (const reverse of [false, true]) {
      const arc = reverse
        ? "(4800,3000) arc (1200,3000) radius 3000 ccw"
        : "(1200,3000) arc (4800,3000) radius 3000 cw";
      const draw = (window = "") =>
        plan(`grid 0
        component Bay() {
          wall id=w exterior thickness 200 { ${arc} }
          room id=living polygon (1200,3000) (3000,3000) (4800,3000) (4800,6000) (1200,6000) label "客厅" uses living
        }
        level 1 { wall partition thickness 100 { (0,0) (6000,0) } }
        level 2 { place Bay() as k at (8500.5,9000.5) ${pose}
          ${window}
        }`);
      const advice = hint(draw());
      expect(advice).toContain("Add a `window` on wall `k.w`");
      const host = advice!.split("`")[3]!;
      for (const width of [1200, 2 * 3000 * Math.asin(1800 / 3000)]) {
        const fixed = draw(`window on ${host} at 50% width ${width}`);
        expect(compile(fixed).errors).toEqual([]);
        expect(describe(fixed).levels![1]!.windows[0]!.room).toBe("k.living");
        expect(hint(fixed)).toBeUndefined();
      }
    }
  },
);

it.each(["shared", "inward"])("keeps ordinary window samples for the %s arc", (kind) => {
  const shared = kind === "shared";
  for (const pose of ["", "rotate 90", "mirror x", "rotate 270 mirror x"]) {
    for (const reverse of [false, true]) {
      const end = shared ? 8000 : 6000;
      const run = reverse ? `(${end},3000) arc (0,3000)` : `(0,3000) arc (${end},3000)`;
      const rooms = shared ? ["a", "b"] : ["a"];
      const draw = (windows = "") =>
        plan(`grid 0
          component Wing() {
            wall id=w exterior thickness 200 { ${run} radius ${shared ? 32125 : 21500} ${shared !== reverse ? "cw" : "ccw"} }
            room id=a at (0,3000) size ${shared ? 4000 : 6000}x4000 uses living
            ${shared ? "room id=b at (4000,3000) size 4000x4000 uses living" : ""}
          }
          place Wing() as k at (12500.5,9000.5) ${pose}
          ${windows}`);
      const hints = lint(draw()).filter((d) => d.code === "W_HABITABLE_NO_WINDOW");
      const hosts = hints.map((d) => d.hints![0]!.split("`")[3]);
      expect(hosts).toEqual(rooms.map(() => "k.w"));
      for (const width of [800, 1000]) {
        const fixed = draw(
          hosts.map((host, i) => `window on ${host} at ${(i === 0) !== reverse ? 25 : 75}% width ${width}`).join("\n"),
        );
        expect(compile(fixed).errors).toEqual([]);
        expect(describe(fixed).windows.map((w) => w.room)).toEqual(rooms.map((id) => "k." + id));
        expect(hint(fixed)).toBeUndefined();
      }
    }
  }
});

it("bounds exact plan floor reads without skipping a window on the floor edge", () => {
  const src = plan(`grid 0 wall id=w exterior thickness 720 { (0,0) (6000,0) }
    room id=far circle at (3000,6000) radius 1000
    room id=near circle at (3000,1361) radius 1000
    window on w at 50% width 800`);
  const { elements } = resolvePlan(src).ir!;
  const w = elements.find((e) => e.kind === "window")!;
  const read = windowFloorSide(elements);
  const calls = vi.spyOn(connectors, "onFace");
  try {
    for (const gap of [0, 0.0000005]) {
      calls.mockClear();
      expect(read({ ...w, at: { x: w.at.x, y: w.at.y - gap } })).toBe(1);
      expect(calls.mock.calls.map(([, b]) => b.y)).toEqual([361]);
    }
  } finally {
    calls.mockRestore();
  }
});

it.each([200, 399])("keeps the bay closed at a partition (%i mm wall)", (t) => {
  const src = plan(deepBay(t) + "\nwall partition thickness 100 { (1200,3000) (4800,3000) }");
  expect(compile(src).errors).toEqual([]);
  expect(hint(src)).toContain("No `exterior` wall");
});

// Each place is one where describe() gives the window to the living room.
it.each([200, 399])("names a place beside a room that stands in the bay (%i mm wall)", (t) => {
  for (const [obstacle, at] of [
    ["room id=other at (2600,2800) size 800x200", 25],
    ["room id=other at (2600,2100) size 800x250", 25],
    // No floor crosses the normal, but the window centre touches this edge.
    ["room id=other at (3100,2200) size 800x200", 40],
  ] as const) {
    const src = plan(deepBay(t) + "\n" + obstacle);
    expect(compile(src).errors).toEqual([]);
    expect(hint(src)).toContain(`Add a \`window\` on wall \`w\` (\`at ${at}%\`), which`);
    const fixed = plan(deepBay(t) + "\n" + obstacle + `\nwindow on w at ${at}% width 900`);
    expect(compile(fixed).errors).toEqual([]);
    expect(describe(fixed).windows[0]!.room).toBe("living");
    expect(hint(fixed)).toBeUndefined();
  }
});

it("keeps two placements of the same imported bay distinct", () => {
  const world = makeVirtualWorld({ "bay.arch": plan(deepBay(200)) });
  const draw = (windows: string) =>
    plan(`import "bay.arch" as Bay
    place Bay() as a at (0,0)
    place Bay() as b at (14000,0) mirror x
    ${windows}`);
  const advice = (src: string) => lint(src, { world }).filter((d) => d.code === "W_HABITABLE_NO_WINDOW");
  const hosts = advice(draw("")).map((d) => d.hints![0]!.split("`")[3]);
  expect(hosts).toEqual(["a.w", "b.w"]);
  const fixed = draw(hosts.map((host) => `window on ${host} at 50% width 1200`).join("\n"));
  expect(compile(fixed, { world }).errors).toEqual([]);
  expect(describe(fixed, { world }).windows.map((w) => w.room)).toEqual(["a.living", "b.living"]);
  expect(advice(fixed)).toEqual([]);
});

it("checks the mouth even when a thin bay's ends are close to the room", () => {
  const body = `grid 0 wall id=w exterior thickness 300 { (-301,0) arc (301,0) radius 301 cw }
room id=a at (-301,0) size 602x3000 label "" uses living`;
  expect(hint(plan(body))).toContain("Add a `window` on wall `w`");
  const fixed = plan(`${body}\nwindow on w at 50% width ${Math.PI * 301}`);
  expect(compile(fixed).errors).toEqual([]);
  expect(describe(fixed).windows[0]!.room).toBe("a");
  expect(hint(fixed)).toBeUndefined();
  const closed = plan(body + "\nwall partition thickness 100 { (-301,0) (301,0) }");
  expect(compile(closed).errors).toEqual([]);
  expect(hint(closed)).toContain("No `exterior` wall");
});

it("rejects a wall across the mouth of a deep bay", () => {
  const closed = deepBay(1000) + "\nwall partition thickness 100 { (1200,3000) (4800,3000) }";
  expect(compile(plan(closed)).errors).toEqual([]);
  expect(hint(plan(closed))).toContain("No `exterior` wall");
});

it("checks the far point even on a gate with both near samples empty", () => {
  const gate = crossing(1000).replace("(0,500)", "(0,510)");
  expect(exits(gate).egress!.exits).toEqual([]);
  const clear = crossing(1000).replace("(0,-3510)", "(0,-4001)");
  expect(exits(clear).egress!.exits).toMatchObject([{ room: "a", door: "d" }]);
});
