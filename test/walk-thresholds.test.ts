/** Walks through exterior thresholds, with grid-aligned rooms in every quarter turn and reflection. */
import { expect, it } from "vitest";
import { buildDoorAccessGraph } from "../src/analyze/access-graph.js";
import { computeCirculation } from "../src/analyze/circulation.js";
import { buildNav } from "../src/analyze/nav-grid.js";
import { levelIsGrounded, slabReader, storeyGrounded } from "../src/analyze/storey-walk.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { resolvePlan } from "../src/resolve-full.js";
import { describe, diffPlans, lint } from "../src/index.js";

const frames = ["", "rotate 90", "rotate 180", "rotate 270"].flatMap((r) => [r, `${r} mirror x`.trim()]);
const shell = `wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=a at (0,0) size 4000x3000
  door id=d at (2000,3000) width 1000 swing out`;

const plan = (body: string, frame: string) => `plan "Walk" {
  component unit() { ${body} }
  place unit() as u at (0,0) ${frame}
}`;

const pathWarning = (src: string) => lint(src).find((d) => d.code === "W_PATH_TOO_NARROW");

it.each(frames)("starts on the first floor inside the door, never behind the cabinet (%s)", (frame) => {
  const sealed = plan(
    `${shell}
    furniture id=f cabinet at (1000,2400) size 2000x500`,
    frame,
  );
  const s = describe(sealed);
  expect(s.access!.rooms[0]).toMatchObject({ reachable: true, depthFromEntrance: 1, bottleneckClearWidth: 940 });
  expect(s.circulation!.rooms).toEqual([]);
  expect(s.circulation!.blocked).toEqual([{ roomId: "u.a", widestWayInMm: 0 }]);

  // The centre is still eroded, but there is a clear strip on one side of the door.
  const beside = sealed.replace("2000x500", "950x500");
  expect(describe(beside).circulation!.rooms[0]?.roomId).toBe("u.a");
  if (frame === "rotate 180") expect(pathWarning(sealed)?.message).toContain("no gap at all");
});

const outside = "wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }";
const split = `${outside}
  wall partition thickness 200 { (0,3000) (8000,3000) }
  room id=b at (0,0) size 8000x3000
  room id=a at (0,3000) size 8000x3000
  door id=inner at (6500,3000) width 900
  door id=d sliding at (4000,6000) width 4000
  furniture sofa at (3300,5200) size 1700x700
  furniture sideboard at (0,4800) size 3400x400`;

it.each(frames)("walks past the sofa even when the nearer start is a dead end (%s)", (frame) => {
  const src = plan(split, frame);
  const walk = describe(src).circulation!;
  expect(walk.rooms.map((r) => r.roomId)).toEqual(["u.b", "u.a"]);
  expect(walk.blocked).toBeUndefined();
  expect(pathWarning(src)).toBeUndefined();
});

it.each([
  ["right", 2600],
  ["left", 3500],
] as const)("walks beside the fixed panel of a glazed slider (slide %s)", (slide, x) => {
  const src = plan(
    // The sofa stands 100 mm inside the wall and leaves 1000 mm of the 3000.
    `${outside}
    room id=a at (0,0) size 8000x6000
    door id=d glazed_sliding at (4000,6000) width 3000 slide ${slide}
    furniture sofa at (${x},5000) size 1900x900`,
    "",
  );
  expect(describe(src).circulation!.rooms[0]).toMatchObject({ roomId: "u.a", bottleneckClearWidthMm: 1000 });
  expect(pathWarning(src)).toBeUndefined();
});

it("keeps the far side when the centre itself opens into a pocket", () => {
  const src = plan(split.replace("(4000,6000) width 4000", "(2700,6000) width 5400"), "");
  // The side that leads on is the 400 mm from the sofa, at 5000, to the jamb, at 5400.
  expect(describe(src).circulation!.rooms[0]).toMatchObject({ roomId: "u.b", bottleneckClearWidthMm: 400 });
});

function entranceWalk(body: string) {
  const { ir, diagnostics } = resolvePlan(plan(body, ""));
  expect(ir, JSON.stringify(diagnostics)).toBeTruthy();
  const elements = ir!.elements;
  const rooms = elements.filter((e) => e.kind === "room");
  const doors = elements.filter((e) => e.kind === "door");
  const furniture = elements.filter((e) => e.kind === "furniture");
  const access = buildDoorAccessGraph(rooms, doors, 200);
  return {
    nav: (entranceSteps: number) =>
      buildNav(rooms, ir!.walls, doors, [], furniture, [], [], access, 200, 300, [], undefined, {
        navCells: 0,
        entranceSteps,
      }),
    walk: (entranceSteps: number) =>
      computeCirculation(rooms, ir!.walls, doors, [], furniture, access, 200, 300, [], [], [], {
        stats: { navCells: 0, entranceSteps },
      }),
  };
}

it("uses bounded work for entrance starts without an outer step meter", () => {
  const { nav, walk } = entranceWalk(split);
  expect(nav(0).kind).toBe("none");
  const full = nav(MAX_EVAL_STEPS);
  expect(full.kind).toBe("ok");
  if (full.kind === "ok") {
    expect(full.sources.map((k) => (k % full.g.nx) * 100 + 50).sort((a, b) => a - b)).toEqual([2950, 5350]);
  }
  // The probes stop once both patches are reached. Extending the jambs adds no work.
  const wider = entranceWalk(split.replace("width 4000", "width 6000"));
  // 80 × 60 labels, two passes over 1638 free cells. Each of 27 samples
  // visits two columns, one wall and one floor cell each. Eight hits, two starts.
  const steps = 80 * 60 + 2 * 1638 + 1 + 27 * (1 + 2 * 2) + 8 + 2;
  for (const read of [nav, wider.nav]) {
    expect(withStepMeter(0, () => read(MAX_EVAL_STEPS))).toMatchObject({ used: steps, value: { kind: "ok" } });
  }
  expect(walk(steps - 1)).toBeNull();
  expect(walk(steps)?.rooms[0]?.roomId).toBe("u.b");
  expect(withStepMeter(MAX_EVAL_STEPS - steps + 1, () => nav(MAX_EVAL_STEPS))).toHaveProperty("signal");
});

it("does not jump a shallow cabinet at a polygon threshold or between two leaves", () => {
  const polygon = shell.replace("at (0,0) size 4000x3000", "polygon (0,0) (4000,0) (4000,3000) (2000,3000) (0,3000)");
  for (const body of [polygon, shell.replace("id=d at", "id=d double at").replace("width 1000", "width 1800")]) {
    const src = plan(
      `${body}
      furniture cabinet at (500,2700) size 3000x200`,
      "",
    );
    expect(describe(src).circulation!.blocked).toEqual([{ roomId: "u.a", widestWayInMm: 0 }]);
  }
});

it.each(frames)("skips a gate onto bare water but allows a bridge drawn over it (%s)", (frame) => {
  const court = `${shell}
    wall exterior thickness 200 { (0,3000) (0,6000) (4000,6000) (4000,3000) }
    opening id=g at (2000,6000) width 1000`;
  const pond = "outdoor water at (0,6100) size 4000x1500";
  const bridge = "outdoor deck at (1400,6100) size 1200x1500";
  const read = (surfaces: string) => describe(plan(`${court}\n${surfaces}`, frame), { facts: ["egress"] }).egress!;
  const wet = read(pond);
  expect(wet.exits).toEqual([]);
  expect(wet.rooms[0]).toMatchObject({ hops: null, no_route: "no-way-out" });
  expect(wet.not_walked).toContainEqual({ id: "u.g", kind: "opening", reason: "onto-unwalkable-ground" });
  expect(read(`${bridge}\n${pond}`).exits).toEqual([]);
  for (const dry of [read(""), read(`${pond}\n${bridge}`)]) {
    expect(dry.exits[0]?.door).toBe("u.g");
    expect(dry.rooms[0]?.hops).toBe(2);
  }
});

const upper = (frame: string, landing = "") => `plan "Balcony" {
  component lower() {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=a at (0,0) size 8000x6000
    door id=d at (0,4000) width 1000
    stair id=s at (1500,1500) size 1000x3000 dir up
  }
  component upper() {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    wall partition thickness 200 { (4000,0) (4000,6000) }
    room id=b at (0,0) size 4000x6000
    room id=c at (4000,0) size 4000x6000
    stair id=s at (1500,1500) size 1000x3000 dir down
    void at (1500,1500) size 1000x3000
    opening id=q at (6000,0) width 1000
    outdoor id=v balcony at (5000,-1600) size 2000x1600
    ${landing}
  }
  level 1 { place lower() as u at (0,0) ${frame} }
  level 2 { place upper() as u at (0,0) ${frame} }
}`;

it.each(frames)("keeps the balcony opening listed and arrives by stair (%s)", (frame) => {
  const src = upper(frame);
  const level = describe(src).levels![1]!;
  expect(level.circulation!.entranceId).toBe("u.s");
  expect(level.access!.entrances).toEqual(["u.q"]);
  expect(level.access!.rooms).toEqual([
    { id: "u.b", depthFromEntrance: 1, reachable: true, bottleneckClearWidth: 1000 },
    { id: "u.c", depthFromEntrance: null, reachable: false, bottleneckClearWidth: null },
  ]);
  expect(lint(src).filter((d) => d.code === "W_ROOM_UNREACHABLE")).toHaveLength(1);
});

it("walks through a cased opening onto a shared balcony only", () => {
  const src = upper(
    "",
    `door id=p at (2000,0) width 1000 swing out
    outdoor id=t balcony at (1000,-1600) size 4000x1600`,
  );
  const access = (s: string) => describe(s).levels![1]!.access!.rooms[1]!.reachable;
  expect(access(src)).toBe(true);
  expect(access(src.replace("4000x1600", "2000x1600"))).toBe(false);
});

it("prepays the opening probe and includes the edge of the balcony", () => {
  const room = shell.replace("door id=d", "opening id=d").replace(" swing out", "");
  const read = (x: number) => {
    const src = plan(
      `${room}
      outdoor balcony at (100,4100) size 900x600
      outdoor balcony at (${x},3000) size 1000x1000`,
      "",
    );
    const { ir, diagnostics } = resolvePlan(src);
    expect(ir, JSON.stringify(diagnostics)).toBeTruthy();
    // The access graph has its own room-index budget. Build it before metering the slab probe.
    const graph = describe(src).access;
    const rooms = ir!.elements.filter((e) => e.kind === "room");
    const outdoors = ir!.elements.filter((e) => e.kind === "outdoor");
    const openings = ir!.elements.filter((e) => e.kind === "opening");
    return {
      grounded: storeyGrounded(ir!, 200),
      slab: (steps: number) => slabReader(rooms, outdoors, steps)(openings[0]!),
      probe: () => levelIsGrounded(graph, rooms, [], outdoors, undefined, openings),
    };
  };
  // The point (2000,3200) is on the balcony's edge. Moving it 1 mm clears the probe.
  const edge = read(2000);
  const off = read(2001);
  expect(edge.grounded).toBe(false);
  expect(off.grounded).toBe(true);
  expect(edge.slab(0)).toBeNull();
  expect(edge.slab(1)).toBeNull();
  expect(edge.slab(2)).toBeNull();
  expect(off.slab(2)).toBeUndefined();
  expect(edge.slab(3)?.surface).toBe("balcony");
  // One step each for the opening, rooms and box probes leaves no step for the ring.
  expect(withStepMeter(MAX_EVAL_STEPS - 3, off.probe)).toHaveProperty("value", true);
  expect(withStepMeter(MAX_EVAL_STEPS - 3, edge.probe)).toHaveProperty("signal");
  expect(withStepMeter(MAX_EVAL_STEPS - 4, edge.probe)).toHaveProperty("value", false);
});

const passage = (frame: string, gap: number, way: string) =>
  plan(
    `wall exterior thickness 200 { (0,0) (10000,0) (10000,5000) (0,5000) close }
    wall partition thickness 200 { (6000,0) (6000,5000) }
    room id=a at (0,0) size 6000x5000
    room id=b at (6000,0) size 4000x5000
    door id=d at (0,2500) width 1200
    ${way}
    furniture cabinet at (2400,100) size 1200x${2400 - gap / 2}
    furniture cabinet at (2400,${2500 + gap / 2}) size 1200x${2400 - gap / 2}`,
    frame,
  );

it.each(frames)("caps a smaller body's walk at the mandatory opening (%s)", (frame) => {
  const src = passage(frame, 600, "opening id=e at (6000,2500) width 200");
  expect(describe(src).circulation!.blocked).toEqual([{ roomId: "u.b", widestWayInMm: 200 }]);
  expect(pathWarning(src)?.message).toContain("500 mm below the 700 mm minimum");
  if (frame !== "mirror x" && frame !== "rotate 90") return;
  const wider = src.replace("width 200", "width 350");
  expect(describe(wider).circulation!.blocked?.[0]?.widestWayInMm).toBe(350);
});

it("rounds connector widths to whole millimetres without rounding an open route to zero", () => {
  const withWidth = (mm: number) => passage("", 650, `opening id=e at (6000,2500) width ${mm}`);
  for (const [input, expected] of [
    [457.2, 457],
    [457.7, 458],
    [0.4, 1],
  ] as const) {
    const s = describe(withWidth(input));
    expect(s.access.rooms[1]!.bottleneckClearWidth).toBeCloseTo(input, 5);
    expect(s.circulation!.blocked).toEqual([{ roomId: "u.b", widestWayInMm: expected }]);
  }
  expect(pathWarning(withWidth(457.2))?.message).toContain("squeezes to 457 mm");
});

it.each(frames)("distinguishes a point route from a sealed room (%s)", (frame) => {
  const src = passage(frame, 200, "door id=e at (6000,2500) width 1000");
  const width = describe(src).circulation!.blocked![0]!.widestWayInMm;
  // The cabinets are 200 mm apart. The grid trial does not measure that gap.
  expect(width).toBe(1);
  expect(pathWarning(src)?.message).toContain("a body 100 mm wide cannot pass on the grid. Only a point gets through");
  if (frame !== "rotate 90 mirror x") return;
  const shut = passage(frame, 0, "door id=e at (6000,2500) width 1000");
  expect(describe(shut).circulation!.blocked).toEqual([{ roomId: "u.b", widestWayInMm: 0 }]);
  expect(pathWarning(shut)?.message).toContain("no gap at all");
});

it("limits the walk by the doorway still open when a wider alternative is sealed", () => {
  const src = passage(
    "",
    600,
    `opening id=e at (6000,2500) width 200
    opening id=other at (6000,1000) width 800
    furniture cabinet at (6100,300) size 600x1400`,
  );
  const s = describe(src);
  expect(s.access.rooms[1]!.bottleneckClearWidth).toBe(800);
  expect(s.circulation!.blocked).toEqual([{ roomId: "u.b", widestWayInMm: 200 }]);
});

it("reports a change from no gap to a point route and distinguishes the walk from the main entrance", () => {
  const way = "door id=e at (6000,2500) width 1000";
  const src = passage("", 200, way);
  expect(diffPlans(passage("", 0, way), src).summary).toContain(
    "Walk to u.b: blocked (widest way in 0 mm) → blocked (a body 100 mm wide cannot pass on the grid. Only a point gets through)",
  );
  const own = src.replace("4000x5000", "4000x5000 uses bedroom").replace(
    way,
    `${way}
    door id=side at (10000,2500) width 1000`,
  );
  expect(describe(own).access.mainEntrance?.door).toBe("u.d");
  const message = pathWarning(own)?.message;
  expect(message).toContain("From the main entrance");
  expect(message).toContain("a body 100 mm wide cannot pass on the grid. Only a point gets through");
});
