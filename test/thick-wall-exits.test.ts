/** Exact curved contacts and the outside of a door through a thick wall (RM9.743). */
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";
import { connectorConnection, connectorFaces } from "../src/analyze/connectors.js";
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
