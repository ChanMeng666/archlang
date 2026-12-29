/** Walks through exterior thresholds, with grid-aligned rooms in every quarter turn and reflection. */
import { expect, it } from "vitest";
import { describe, lint } from "../src/index.js";

const frames = ["", "rotate 90", "rotate 180", "rotate 270"].flatMap((r) => [r, `${r} mirror x`]);
const shell = `wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=a at (0,0) size 4000x3000
  door id=d at (2000,3000) width 1000 swing out`;

const plan = (body: string, frame: string) => `plan "Walk" {
  component unit() { ${body} }
  place unit() as u at (0,0) ${frame}
}`;

const pathWarning = (src: string) => lint(src).find((d) => d.code === "W_PATH_TOO_NARROW");

it.each(frames)("starts on the first floor inside the door, never behind the cabinet (%s)", (frame) => {
  const sealed = plan(`${shell}
    furniture id=f cabinet at (1000,2400) size 2000x500`, frame);
  const s = describe(sealed);
  expect(s.access!.rooms[0]).toMatchObject({ reachable: true, depthFromEntrance: 1, bottleneckClearWidth: 940 });
  expect(s.circulation!.rooms).toEqual([]);
  expect(s.circulation!.blocked).toEqual([{ roomId: "u.a", widestWayInMm: 0 }]);

  // The centre is still eroded, but there is a clear strip on one side of the door.
  const beside = sealed.replace("2000x500", "950x500");
  expect(describe(beside).circulation!.rooms[0]?.roomId).toBe("u.a");
  if (frame === "") {
    expect(pathWarning(sealed)?.message).toContain("no gap at all");
    expect(pathWarning(beside)).toBeUndefined();
  }
});

it("does not jump a shallow cabinet at a polygon threshold or between two leaves", () => {
  const polygon = shell.replace("at (0,0) size 4000x3000", "polygon (0,0) (4000,0) (4000,3000) (2000,3000) (0,3000)");
  for (const body of [polygon, shell.replace("id=d at", "id=d double at").replace("width 1000", "width 1800")]) {
    const src = plan(`${body}
      furniture cabinet at (500,2700) size 3000x200`, "");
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
  const src = upper("", `door id=p at (2000,0) width 1000 swing out
    outdoor id=t balcony at (1000,-1600) size 4000x1600`);
  const access = (s: string) => describe(s).levels![1]!.access!.rooms[1]!.reachable;
  expect(access(src)).toBe(true);
  expect(access(src.replace("4000x1600", "2000x1600"))).toBe(false);
});
