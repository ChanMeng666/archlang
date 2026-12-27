/** The analysis guide's entrance-to-bedroom walk, checked against the CLI and the camera's room stops. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { adaptPlan, buildMesh, walkBuilding, walkRoute } from "../packages/archlang-3d/src/index.js";
import type { SceneSummary } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

const guide = readFileSync("docs/analysis.md", "utf8").replaceAll("\r\n", "\n").replaceAll("\\\n  ", "");
const file = (name: string) => `docs/lessons/entry-route/${name}.arch`;
const source = (name: string) => readFileSync(file(name), "utf8").replaceAll("\r\n", "\n");
const flags = "--json --facts clearances,egress --select rooms,windows,access,circulation,clearances,egress";

async function read(name: string, input?: string) {
  expect(guide).toContain(`(lessons/entry-route/${name}.arch)`);
  const result = await runArch(["describe", input === undefined ? file(name) : "-", ...flags.split(" ")], { input });
  expect(result.status, result.stderr).toBe(0);
  const s: SceneSummary = JSON.parse(result.stdout);
  expect(s.ok, JSON.stringify(s.diagnostics)).toBe(true);
  expect(s.access.entrances).toEqual(["front"]);
  expect(s.access.open_runs_omitted).toBeUndefined();
  const edge = (id: string) => s.access.edges.find((e) => e.doorId === id);
  const width = (id: string) => s.circulation!.rooms.find((r) => r.roomId === id)?.bottleneckClearWidthMm;
  expect(edge("front")).toMatchObject({ estimatedClearWidth: 940, exterior: true });
  expect(width("entry")).toBe(940);
  const exit = s.egress!.rooms.find((r) => r.id === "bed")!;
  expect(exit).toBeDefined();
  return { s, edge, width, exit };
}

it("finds a shared boundary but no crossing from the hall", async () => {
  const { s, width, exit } = await read("no-door");
  expect(width("hall")).toBe(940);
  expect(s.rooms.find((r) => r.id === "hall")!.adjacent).toContain("bed");
  expect(s.access.edges.some((e) => e.between.includes("bed"))).toBe(false);
  expect(s.circulation!.unmeasured).toContainEqual({ roomId: "bed", reason: "no_door_route" });
  expect(exit.hops).toBeNull();
});

it("first falls 100 mm short at the opening even though the walk reaches the bedroom", async () => {
  const { edge, width } = await read("narrow");
  expect(edge("pass")).toMatchObject({ kind: "opening", estimatedClearWidth: 800 });
  expect(edge("direct")!.estimatedClearWidth).toBe(900);
  expect(width("hall")).toBe(800);
  expect(width("bed")).toBe(800);
});

it("separates the approach depth from the door width and the graph route", async () => {
  const command = guide.split("\n").find((line) => line.includes(file("blocked")));
  expect(command).toBe(`npm run -s cli -- describe ${file("blocked")} ${flags}`);
  const { s, edge, width, exit } = await read("blocked");
  expect(width("hall")).toBe(940);
  expect(edge("direct")!.estimatedClearWidth).toBe(900);
  expect(exit.hops).toBe(3);
  expect(s.access.rooms.find((r) => r.id === "bed")!.reachable).toBe(true);
  expect(s.clearances!.doorways.find((d) => d.id === "direct")!.approach).toEqual({
    need_mm: 300,
    blocked_by: { id: "cot", clear_mm: 4950 - (4800 + 100 / 2) },
  });
  expect(s.circulation!.blocked).toEqual([{ roomId: "bed", widestWayInMm: 0 }]);
});

it("first reports a mid-hall floor pinch on reaching the bedroom", async () => {
  const { s, edge, width } = await read("pinch");
  expect(edge("pass")!.estimatedClearWidth).toBe(1000);
  expect(edge("direct")!.estimatedClearWidth).toBe(900);
  expect(s.access.rooms.find((r) => r.id === "bed")!.bottleneckClearWidth).toBe(900);
  expect(s.clearances!.doorways.map((d) => d.approach!.blocked_by)).toEqual([null, null, null]);
  expect(s.clearances!.furniture).toEqual([
    { id: "wardA", category: "wardrobe", room: "hall" },
    { id: "wardB", category: "wardrobe", room: "hall" },
  ]);
  expect(width("hall")).toBe(940);
  expect(width("bed")).toBe(2200 - (100 + 1400));

  // Widen only the gap between the wardrobes, leaving both crossings untouched.
  const wider = await read("pinch", source("pinch").replace("600x1400", "600x1200"));
  expect(wider.width("hall")).toBe(940);
  expect(wider.width("bed")).toBe(900);
});

it("switches from depth to continuous stretch only above 1200 mm", async () => {
  const opening = async (span: number) => {
    const input = source("clear").replace(
      "opening id=pass on inner at 1200 width 1000",
      `opening id=pass on inner at 1200 width ${span}\n  furniture id=ward wardrobe at (2550,100) size 600x900`,
    );
    const { s } = await read("clear", input);
    return s.clearances!.doorways.find((d) => d.id === "pass")!;
  };
  const atLimit = await opening(1200);
  expect(atLimit.approach!.blocked_by).toEqual({ id: "ward", clear_mm: 100 });
  expect(atLimit.stretch).toBeUndefined();

  // The wardrobe ends at y=1000. Only the run to the far jamb at y=1200 + span/2 remains.
  const rounded = await opening(1200.1);
  expect(rounded.width_mm).toBe(1200);
  expect(rounded.stretch!.clear_mm).toBe(800);
  const above = await opening(1201);
  expect(above.approach!.blocked_by).toBeNull();
  expect(above.stretch).toEqual({ clear_mm: 801, need_mm: 1200, pieces: ["ward"] });
  expect((await opening(1400)).stretch!.clear_mm).toBe(900);
  expect((await opening(2000)).stretch!.clear_mm).toBe(1200);
});

it("distinguishes the chosen door from the widest way in and a second independent way out", async () => {
  const { s, edge, width, exit } = await read("alternate");
  expect(width("hall")).toBe(940);
  expect(edge("direct")).toMatchObject({ nominalWidth: 900, estimatedClearWidth: 840 });
  expect(edge("bypass")).toMatchObject({ kind: "opening", estimatedClearWidth: 1100 });
  expect([...edge("bypass")!.between].sort()).toEqual(["bed", "hall"]);
  expect(width("bed")).toBe(940);
  const { steps, nodes } = s.egress!;
  expect(nodes[steps[exit.shortest_route!]!.via]!.id).toBe("direct");
  expect(nodes[exit.next_must_pass!]!.id).toBe("hall");
  expect(exit.second_route).toBe(false);
});

it("can see a shortfall with access alone while the earlier walk is unknown", async () => {
  const result = await runArch(["describe", file("alternate"), "--json", "--select", "access"]);
  expect(result.status, result.stderr).toBe(0);
  const partial = JSON.parse(result.stdout);
  expect(partial.access.edges).toContainEqual(expect.objectContaining({ doorId: "direct", estimatedClearWidth: 840 }));
  expect(partial).not.toHaveProperty("circulation");
  expect(partial).not.toHaveProperty("clearances");
});

// Use the room picker's stops even when the search cannot reach one of them.
function cameraRoutes(name: string) {
  const plan = adaptPlan(source(name));
  if (!plan.ok) throw new Error(plan.refusal.message);
  const floors = walkBuilding(plan.scene.levels, 1600, buildMesh(plan.scene));
  const pose = (room: string) => floors[0]!.stops.find((stop) => stop.room === room)!.pose;
  return (from: string, to: string) => {
    const search = walkRoute(floors, pose(from), pose(to), { allowRoomFallback: true });
    let result = search.next();
    while (!result.done) result = search.next();
    return result.value;
  };
}

it("can jump to the bedroom but cannot walk from Entry to Hall through a window", async () => {
  expect(source("camera-only")).toBe(source("clear").replace("opening id=pass", "window id=pass"));
  const { s, edge, exit } = await read("camera-only");
  expect(s.windows.some((w) => w.id === "pass")).toBe(true);
  expect(edge("pass")).toBeUndefined();
  expect(edge("direct")).toMatchObject({ nominalWidth: 960, estimatedClearWidth: 900 });
  expect(s.circulation!.unmeasured).toContainEqual({ roomId: "hall", reason: "no_door_route" });
  expect(s.circulation!.unmeasured).toContainEqual({ roomId: "bed", reason: "no_door_route" });
  expect(exit.hops).toBeNull();
  const route = cameraRoutes("camera-only");
  expect(route("entry", "hall")).toBeUndefined();
  expect(route("entry", "bed")).toBeUndefined();
  expect(route("hall", "bed")!.length).toBeGreaterThan(1);
});

it("meets 900 mm exactly along the only route", async () => {
  const { edge, width, exit } = await read("clear");
  expect(edge("pass")!.estimatedClearWidth).toBe(1000);
  expect(width("hall")).toBe(940);
  expect(edge("direct")).toMatchObject({ nominalWidth: 960, estimatedClearWidth: 900 });
  expect(width("bed")).toBe(900);
  expect(exit.hops).toBe(3);
  const route = cameraRoutes("clear");
  expect(route("entry", "hall")!.length).toBeGreaterThan(1);
  expect(route("entry", "bed")!.length).toBeGreaterThan(1);
});
