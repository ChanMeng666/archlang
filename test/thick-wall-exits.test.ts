/** Exact curved contacts and the outside of a door through a thick wall (RM9.743). */
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";
import { connectorConnection, connectorFaces } from "../src/analyze/connectors.js";
import { outwardProbe } from "../src/analyze/outward-probe.js";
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
  // A narrow window right at the corner still meets the ordinary 200 mm rule.
  const narrow = plan(`${body}\nwindow id=v on w at 5850 width 300`);
  expect(compile(narrow).errors).toEqual([]);
  expect(describe(narrow).windows[0]!.room).toBe(x === 6000 ? "a" : null);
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
