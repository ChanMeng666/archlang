/** The floor immediately outside an opening, across the graph, light and printed schedule. */
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";
import { buildingLight } from "../src/analyze/storey-light.js";
import { connectorFaces } from "../src/analyze/connectors.js";
import { DEFAULT_TOL } from "../src/analyze/rooms.js";

const wall = (t: number) => `wall id=w exterior thickness ${t} { (0,0) (6000,0) }`;
const front = (t: number) => `${wall(t)}
room id=a at (0,0) size 6000x${t - 100} uses living
room id=b at (0,${t - 100}) size 2950x3000 uses living
room id=c at (3050,${t - 100}) size 2950x3000 uses living`;
const shallow = (t: number) => `${wall(t)}
room id=a at (0,${t / 2}) size 6000x${t / 2 - 100} uses living
room id=b at (0,${-3000 - t / 2}) size 6000x3000 uses living`;

function check(body: string, kind: string, between: string[], at: number | string = 3000, room = "a", dark = 2) {
  const glass = kind === "door glazed_sliding";
  const src = `plan "Test" {
${body}
${kind} id=d on w at ${at} width ${glass ? 1800 : 900}
schedule openings
}`;
  const { errors, svg } = compile(src, { noCache: true });
  expect(errors, src).toEqual([]);
  const s = describe(src);
  const codes = lint(src).map((d) => d.code);
  const entrance = between[0] === "exterior";
  const light = () => buildingLight([resolvePlan(src).ir!], DEFAULT_TOL)[0]!;
  if (kind === "window") {
    expect(s.windows[0]!.room).toBe(room);
    expect(light().windows[0]!.rooms.map((r) => r.room)).toEqual(between);
    // Both rooms are indoors, so the window lights neither (RM9.936), unless part of it faces undrawn ground.
    expect(codes.filter((c) => c === "W_HABITABLE_NO_WINDOW")).toHaveLength(dark);
  } else {
    const connector = kind === "opening" ? s.openings[0]! : s.doors[0]!;
    expect(connector.between, src).toEqual(between);
    expect(connector.straddles).toBeUndefined();
    expect(s.access.edges[0]).toMatchObject({ between, ambiguous: false });
    expect(s.access.edges[0]!.straddles).toBeUndefined();
    expect(s.access.entrances).toEqual(entrance ? ["d"] : []);
    expect(s.access.rooms.filter((r) => r.reachable).map((r) => r.id)).toEqual(entrance ? ["a"] : []);
    expect(codes.includes("W_NO_ENTRANCE")).toBe(!entrance);
    expect(codes).not.toContain("W_CONNECTOR_AMBIGUOUS");
    if (glass) {
      expect([...light().other].filter(([, r]) => r.doors.length).map(([id]) => id)).toEqual(entrance ? ["a"] : []);
      expect(codes.filter((c) => c === "W_HABITABLE_NO_WINDOW")).toHaveLength(2);
    }
  }
  if (kind !== "opening") {
    const cells = Array.from(svg.matchAll(/>([^<>]*)<\/text>/g), (m) => m[1]);
    const row = cells.indexOf("HAND") + 1;
    expect(row).toBeGreaterThan(0);
    expect(cells.slice(row, row + 2)).toEqual([kind === "window" ? "W01" : "D01", between.join(" / ")]);
  }
}

it.each([800, 1000, 1200])("ignores the gap behind the entrance room at %i mm", (t) => {
  for (const kind of ["door", "opening"]) check(front(t), kind, ["exterior", "a"]);
});

it.each([800, 1000, 1200])("keeps the shallow room opposite the deep one at %i mm", (t) => {
  for (const kind of ["door", "opening", "window"]) check(shallow(t), kind, ["a", "b"]);
});

it("credits daylight through the exterior glazed door", () => {
  check(front(1000), "door glazed_sliding", ["exterior", "a"]);
});

it("withholds daylight through the internal glazed door", () => {
  check(shallow(1000), "door glazed_sliding", ["a", "b"]);
});

it("reads both sides along the radius at the crown of an arc", () => {
  // Opening centre (3000,0), faces at y=±500. The inner floor ends at y=900.
  check(
    `wall id=w exterior thickness 1000 { (6000,3000) arc (0,3000) radius 3000 }
room id=a at (0,500) size 6000x400
room id=b at (0,-3500) size 6000x3000`,
    "door",
    ["a", "b"],
    "50%",
  );
});

it("uses the active tolerance and samples exactly 1 mm past the face only on the host", () => {
  const host = { a: { x: 0, y: 0 }, b: { x: 6000, y: 0 }, wallId: "w", category: "exterior", thickness: 400 };
  const read = (tol: number, y = 0) => {
    const rooms = new Map([["strip", { x: 0, y: y + 201, w: 6000, h: 0.5 }]]);
    return connectorFaces({ at: { x: 3000, y }, host, width: 900 }, rooms, undefined, tol)![1];
  };
  expect(read(200)).toEqual({ holders: ["strip"], cover: [{ id: "strip", mm: 800 }] });
  expect(read(201)).toEqual({ holders: [], cover: [] });
  expect(read(200, 601)).toEqual({ holders: [], cover: [] });
});

const end = (t: number) => `${wall(t).replace("exterior", "partition")}
room id=a at (0,200) size 3000x3000 uses living
room id=b at (0,-3200) size 6000x3000 uses living`;

it.each([400, 800, 1000, 1200])("keeps a sole end contact opposite a full hit at %i mm", (t) => {
  // The aperture overlaps a by 350 mm of its 800 clear. Only the opposite room holds its centre, and it runs the
  // whole clear span: a window serves both and is named by b, the longer. The rest of it faces undrawn ground
  // from b, which it lights. From a it looks into b.
  for (const kind of ["door", "opening", "window"]) check(end(t), kind, ["a", "b"], 3100, "b", 1);
});

it("requires positive clear cover and the original end tolerance on the missed face", () => {
  for (const [x, width, touches] of [
    [3200, 900, true],
    [3201, 900, false],
    [3100, 300, false], // the inset jamb is exactly at x=3000
    [3100, 302, true],
  ] as const) {
    const src = `plan "End" {
${end(800)}
opening id=d on w at ${x} width ${width}
}`;
    expect(compile(src).errors).toEqual([]);
    expect(describe(src).openings[0]!.between).toEqual(touches ? ["a", "b"] : ["b"]);
  }
});

it("checks the sole end contact before treating a missed probe as outside", () => {
  check(end(800).replace("partition", "exterior"), "door", ["a", "b"], 3100);
});

const advice = (src: string) => lint(src).find((d) => d.code === "W_HABITABLE_NO_WINDOW")?.hints?.[0];

it.each([100, 399, 400, 800, 1000, 1081, 1082, 1100, 1200])("rejects a wall ending 300 mm short at %i mm", (t) => {
  for (const window of ["", "window id=x on w at 5850 width 300"]) {
    const src = `plan "End" {
${wall(t)}
room id=a at (6300,0) size 4000x1800 uses living
${window}
}`;
    expect(compile(src).errors).toEqual([]);
    expect(advice(src)).toContain("No `exterior` wall");
    if (window) expect(describe(src).windows[0]!.room).toBeNull();
  }
});

it("suggests only the wall the room can take a window on", () => {
  const body = `${wall(1200)}
wall id=along exterior thickness 1200 { (6300,2400) (10300,2400) }
room id=a at (6300,0) size 4000x1800 uses living`;
  const hint = advice(`plan "Hint" {\n${body}\n}`);
  expect(hint).toContain("Add a `window` on wall `along`");
  const id = hint!.split("`")[3];
  for (const at of [1500, 2500]) {
    const fixed = `plan "Hint" {\n${body}\nwindow on ${id} at ${at} width 900\n}`;
    expect(compile(fixed).errors).toEqual([]);
    expect(describe(fixed).windows[0]!.room).toBe("a");
    expect(advice(fixed)).toBeUndefined();
  }
});

it("checks either end of a straight or curved run, including the arc angle wrap", () => {
  for (const run of ["(0,3000) (6000,3000)", "(6000,3000) (0,3000)", "(6000,3000) arc (0,3000) radius 3000"]) {
    for (const x of [-4201, 6201]) {
      const src = `plan "End" {
wall id=w exterior thickness 1200 { ${run} }
room id=a at (${x},3000) size 4000x1800 uses living
}`;
      expect(compile(src).errors).toEqual([]);
      expect(advice(src), src).toContain("No `exterior` wall");
    }
  }
});

it.each([0, 90, 180, 270])("keeps the same contacts after a %i degree turn and reflection upstairs", (turn) => {
  const place = (floor: number) =>
    ["Front", "Shallow", "End"]
      .map(
        (name, i) =>
          `place ${name}() as p${floor}x${i} at (${i * 15000},0)${turn ? ` rotate ${turn}` : ""}${floor ? " mirror x" : ""}`,
      )
      .join("\n");
  const src = `plan "Levels" {
component Front() {
${front(1000)}
door id=d on w at 3000 width 900
}
component Shallow() {
${shallow(1000)}
door id=d on w at 3000 width 900
}
component End() {
${end(400)}
door id=d on w at 3100 width 900
}
level 0 {
${place(0)}
}
level 1 {
${place(1)}
}
}`;
  const plan = describe(src);
  expect(
    plan.diagnostics.filter((d) => d.severity === "error"),
    src,
  ).toEqual([]);
  expect(plan.levels).toHaveLength(2);
  for (const [i, level] of plan.levels!.entries()) {
    expect(level.doors.map((d) => d.between)).toEqual([
      ["exterior", `p${i}x0.a`],
      [`p${i}x1.a`, `p${i}x1.b`],
      [`p${i}x2.a`, `p${i}x2.b`],
    ]);
  }
});

// Sample the audit sweep on either side of the threshold. At a real gap
// neither of the two front rooms alone accounts for the clear span.
it.each([399, 400, 401, 1200])("leaves a real split face unresolved at %i mm", (t) => {
  const y = t / 2;
  const src = `plan "Grid" {
wall id=w partition thickness ${t} { (0,0) (7000,0) }
wall id=p partition thickness 100 { (3500,0) (3500,3750) }
wall id=q partition thickness 100 height 1050 { (500,1500) (2200,1500) }
room id=a at (0,${y}) size 3450x3000 uses living
room id=b at (3550,${y}) size 3450x3000 uses living
room id=c at (0,${-3000 - y}) size 7000x3000 uses living
door id=d on w at 3500 width 900
schedule openings
}`;
  expect(compile(src).errors).toEqual([]);
  const s = describe(src);
  expect(s.doors[0]!.between).toEqual(t < 400 ? ["a", "b"] : ["c"]);
  expect(s.access.edges[0]).toMatchObject({ ambiguous: true, straddles: ["a", "b"] });
  expect(s.access.entrances).toEqual([]);
});

it("can explain a floor beyond reach without crediting it as a connection", () => {
  const src = `plan "Near miss" {
wall id=w partition thickness 400 { (0,0) (7000,0) }
room id=a at (0,205) size 7000x3000 uses living
room id=b at (0,-3000) size 7000x3000 uses living
door id=d on w at 1150 width 900
}`;
  const why = (s: string) => lint(s).find((d) => d.code === "W_ROOM_DISCONNECTED");
  expect(compile(src).errors).toEqual([]);
  expect(describe(src).doors[0]!.between).toEqual(["b"]);
  expect(why(src)?.hints?.[0]).toContain("Draw both rooms to within 200 mm");
  const fixed = src.replace("(0,205)", "(0,200)");
  expect(compile(fixed).errors).toEqual([]);
  expect(describe(fixed).doors[0]!.between).toEqual(["a", "b"]);
  expect(why(fixed)).toBeUndefined();
});
