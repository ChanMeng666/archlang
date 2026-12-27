/** The analysis guide's entrance-to-bedroom walk, checked against the CLI and the camera's room stops. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { adaptPlan, buildMesh, walkBuilding, walkRoute } from "../packages/archlang-3d/src/index.js";
import type { SceneSummary } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

const guide = readFileSync("docs/analysis.md", "utf8").replaceAll("\r\n", "\n").replaceAll("\\\n  ", "");
const file = (name: string) => `docs/lessons/entry-route/${name}.arch`;
const flags = "--json --facts clearances,egress --select rooms,windows,access,circulation,clearances,egress";

async function read(name: string) {
  expect(guide).toContain(`(lessons/entry-route/${name}.arch)`);
  const result = await runArch(["describe", file(name), ...flags.split(" ")]);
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

// Use the same stops as the room picker. A positive control checks the search from the same two rooms.
function cameraRoute(name: string) {
  const plan = adaptPlan(readFileSync(file(name), "utf8"));
  if (!plan.ok) throw new Error(plan.refusal.message);
  const floors = walkBuilding(plan.scene.levels, 1600, buildMesh(plan.scene));
  const pose = (room: string) => floors[0]!.stops.find((stop) => stop.room === room)!.pose;
  const search = walkRoute(floors, pose("entry"), pose("bed"), { allowRoomFallback: true });
  let result = search.next();
  while (!result.done) result = search.next();
  return result.value;
}

it("allows a camera jump but breaks at the window before the narrow bedroom door", async () => {
  const { s, edge, exit } = await read("camera-only");
  expect(s.windows.some((w) => w.id === "glass")).toBe(true);
  expect(edge("pass")).toBeUndefined();
  expect(edge("direct")!.estimatedClearWidth).toBe(840);
  expect(s.circulation!.unmeasured).toContainEqual({ roomId: "hall", reason: "no_door_route" });
  expect(exit.hops).toBeNull();
  expect(cameraRoute("camera-only")).toBeUndefined();
});

it("meets 900 mm exactly along the only route", async () => {
  const { edge, width, exit } = await read("clear");
  expect(edge("pass")!.estimatedClearWidth).toBe(1000);
  expect(width("hall")).toBe(940);
  expect(edge("direct")).toMatchObject({ nominalWidth: 960, estimatedClearWidth: 900 });
  expect(width("bed")).toBe(900);
  expect(exit.hops).toBe(3);
  expect(cameraRoute("clear")!.length).toBeGreaterThan(1);
});
