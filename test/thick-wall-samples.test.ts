/** The same shallow floor controls the swing, window, tag and connector advice (RM9.787). */
import { expect, it } from "vitest";
import { noLine } from "./helpers/thickness-line.js";
import { roomBox } from "../src/analyze/rooms.js";
import { windowFacingPage } from "../src/site.js";
import { compile, describe, lint, resolvePlan } from "../src/index.js";

const plan = (body: string) => `plan "Shallow" {
wall id=w exterior thickness 1000 { (0,0) (6000,0) }
room id=a at (0,500) size 6000x350
${body}
}`;

it("opens inward onto the shallow floor", () => {
  const src = plan("door id=d on w at 3000 width 900 swing inward");
  expect(compile(src).errors).toEqual([]);
  expect(resolvePlan(src).ir!.elements.find((e) => e.kind === "door")).toMatchObject({ swing: "in" });
});

it("draws the sill outside and the opening tag on the shallow floor", () => {
  const src = plan("schedule openings\nwindow id=x on w at 3000 width 1200");
  const c = compile(src);
  expect(c.errors).toEqual([]);
  expect(c.svg).toContain('points="2200,-500 2200,-700 3800,-700 3800,-500"');
  expect(c.svg).toMatch(/<text x="3000" y="644"[^>]*>W01<\/text>/);
});

it("names the two shallow rooms when each stops 1 mm short", () => {
  const src = `plan "Gap" {
wall id=w partition thickness 1000 { (0,0) (6000,0) }
room id=a at (0,501) size 6000x250 label "Hall"
room id=b at (0,-751) size 6000x250 label "Study"
door id=d on w at 3000 width 900
}`;
  expect(compile(src).errors).toEqual([]);
  const hints = lint(src)
    .filter((d) => d.code === "W_ROOM_DISCONNECTED")
    .map((d) => d.hints?.[0]);
  expect(hints).toHaveLength(2);
  for (const hint of hints) expect(hint).toContain("Draw both rooms to within 500 mm");
  for (const inset of [500, 490]) {
    const fixed = src.replace("0,501", `0,${inset}`).replace("0,-751", `0,${-250 - inset}`);
    expect(compile(fixed).errors).toEqual([]);
    expect(describe(fixed).doors[0]!.between).toEqual(["a", "b"]);
    expect(lint(fixed).map((d) => d.code)).not.toContain("W_ROOM_DISCONNECTED");
  }
});

it("reads a shallow polygon on the opposite side from the plan centre", () => {
  const src = plan("window on w at 3000 width 1200")
    .replace("at (0,500) size 6000x350", "polygon (0,0) (6000,0) (6000,850) (0,850)")
    .replace("window on", "room id=b at (8000,-5000) size 4000x3000\nwindow on");
  expect(compile(src).errors).toEqual([]);
  expect(describe(src).windows[0]).toMatchObject({ room: "a", facing: "N" });
  const host = {
    a: { x: 0, y: 0 },
    b: { x: 6000, y: 0 },
    category: "exterior",
    wallId: "w",
    index: 0,
    thickness: 1000,
  };
  const rooms = new Map([["a", { x: 0, y: 500, w: 6000, h: 350 }]]);
  expect(windowFacingPage({ x: 3000, y: 0 }, null, host, { x: 3000, y: -2000 }, rooms)).toBe("N");
});

it("finds a named polygon for swing into and an unoccupied far side for a hint", () => {
  const src = plan("door on w at 3000 width 900 swing into a")
    .replace("at (0,500) size 6000x350", "polygon (0,500) (6000,500) (6000,850) (0,850)")
    .replace("w exterior", "w partition")
    .replace(
      "door on",
      "wall id=s exterior thickness 200 { (8000,0) (12000,0) }\nroom id=b at (8000,0) size 4000x3000\ndoor on s at 2000 width 900\ndoor on",
    );
  expect(compile(src).errors).toEqual([]);
  expect(compile(src).diagnostics.map((d) => d.code)).not.toContain("W_SWING_ROOM_NOT_ADJACENT");
  expect(
    lint(src)
      .find((d) => d.code === "W_ROOM_UNREACHABLE")
      ?.hints?.join(" "),
  ).toContain("there is no floor behind it");
});

it("keeps an inward swing that only the original distance could resolve", () => {
  const src = plan("door on w at 3000 width 900 swing inward").replace("(0,500)", "(0,800)");
  expect(compile(src).errors).toEqual([]);
  expect(resolvePlan(src).ir!.elements.find((e) => e.kind === "door")).toMatchObject({ swing: "in" });
});

it("checks a repeated opening on each floor in its own frame", () => {
  const src = `plan "Two" {
component Wing() {
  wall id=w exterior thickness 21in { (0,0) (6000,0) }
  room id=a at (0,10.5in) size 6000x180 label "卧室" uses bedroom
  window on w at 50% width 900
}
level 0 {
  place Wing() as east at (0,0)
  place Wing() as west at (13000,0) mirror x
}
level 1 {
  place Wing() as up at (8000,8000) rotate 90
}
}`;
  expect(compile(src).errors).toEqual([]);
  const levels = describe(src).levels!;
  expect(levels.map((level) => level.windows.map((w) => w.room))).toEqual([["east.a", "west.a"], ["up.a"]]);
  expect(lint(src).map((d) => d.code)).not.toContain("W_BEDROOM_NO_WINDOW");
});

it.each([23, 52])("reads the true arc at %i percent between floor vertices", (at) => {
  for (const shape of [
    "circle at (3000,3000) radius 2640",
    // Neither the 7.5 degree chord nor the full-thickness point reaches this strip.
    "polygon (5640,3000) arc (360,3000) radius 2640 (600,3000) arc (5400,3000) radius 2400 cw",
  ]) {
    const src = (item: string) => `plan "Drum" {
  wall id=w exterior thickness 720 { (6000,3000) arc (0,3000) radius 3000 }
  room id=r ${shape} uses living
  ${item}
}`;
    const win = src(`window on w at ${at}% width 800`);
    const c = compile(win);
    expect(c.errors).toEqual([]);
    // Outside radius = 3000 + 360 + 0.2 * 720.
    expect(c.svg).toContain("A 3504 3504");
    const elements = resolvePlan(win).ir!.elements;
    const r = elements.find((e) => e.kind === "room")!;
    const w = elements.find((e) => e.kind === "window")!;
    const boxes = new Map([[r.id, roomBox(r)]]);
    expect(windowFacingPage(w.at, null, w.host, { x: 9000, y: -3000 }, boxes)).toBe(at === 23 ? "E" : "N");
    const reversed = win
      .replace("wall id=w", "schedule openings\nwall id=w")
      .replace("(6000,3000) arc (0,3000) radius 3000", "(0,3000) arc (6000,3000) radius 3000 cw")
      .replace(`at ${at}%`, `at ${100 - at}%`);
    const tagged = compile(reversed);
    expect(tagged.errors).toEqual([]);
    const tag = tagged.svg.match(/<text x="([^"]+)" y="([^"]+)"[^>]*>W01<\/text>/)!;
    expect(Math.hypot(Number(tag[1]) - 3000, Number(tag[2]) - 3000)).toBeLessThan(2640);
    const door = src(`door on w at ${at}% width 900 swing into r`);
    const res = resolvePlan(door);
    expect(res.diagnostics).toEqual([]);
    expect(res.ir!.elements.find((e) => e.kind === "door")).toMatchObject({ swing: "out" });
  }
});

it("looks beyond a 10 mm gap for a sill, tag, page normal and named swing", () => {
  const across = (item: string) =>
    plan(item).replace("at (0,500) size 6000x350", "polygon (0,510) (6000,510) (6000,3510) (0,3510)");
  const src = across("schedule openings\nwindow on w at 3000 width 1200");
  const c = compile(src);
  expect(c.errors).toEqual([]);
  expect(c.svg).toContain('points="2200,-500 2200,-700 3800,-700 3800,-500"');
  expect(c.svg).toMatch(/<text x="3000" y="644"[^>]*>W01<\/text>/);
  // Looking farther for direction must never close a real gap.
  expect(describe(src).windows[0]!.room).toBeNull();
  const elements = resolvePlan(src).ir!.elements;
  const r = elements.find((e) => e.kind === "room")!;
  const w = elements.find((e) => e.kind === "window")!;
  const boxes = new Map([[r.id, roomBox(r)]]);
  expect(windowFacingPage(w.at, null, w.host, { x: 3000, y: -3000 }, boxes)).toBe("N");
  const res = resolvePlan(across("door on w at 3000 width 900 swing into a"));
  expect(res.diagnostics).toEqual([]);
  expect(res.ir!.elements.find((e) => e.kind === "door")).toMatchObject({ swing: "in" });
});

it("keeps the thickness figure on the floor side of a chained facade", () => {
  for (const depth of [350, 3000]) {
    for (const sign of [1, -1]) {
      const y = sign === 1 ? 500 : -500 - depth;
      const src = noLine(`plan "Thickness" {
paper A1
scale 1:200
dims auto all
wall id=w exterior thickness 1000 { (0,0) (6000,0) }
room id=r at (0,${y}) size 6000x${depth} label ""
window id=x on w at 1600 width 900
}`);
      const c = compile(src);
      expect(c.errors).toEqual([]);
      const figure = /<text x="3000" y="([^"]+)"[^>]*>1000<\/text>/.exec(c.svg);
      expect(figure).not.toBeNull();
      expect(sign * Number(figure![1])).toBeGreaterThan(500);
    }
  }
});

it("measures an arc door's distance to the actual rectangle corner", () => {
  // At the arc midpoint (3000,0), the 200 mm wall allows 300 mm.
  // The 174/232 and 180/240 triangles have hypotenuses 290 and 300.
  for (const [dx, dy, adjacent] of [
    [174, 232, true],
    [180, 240, true],
    [181, 240, false],
    [290, 290, false],
  ] as const) {
    const result = resolvePlan(`plan "Corner" {
wall id=w exterior thickness 200 { (6000,3000) arc (0,3000) radius 3000 }
room id=r at (${3000 + dx},${dy}) size 2000x2000
door on w at 50% width 800 swing into r
}`);
    expect(
      result.diagnostics.map((d) => d.code),
      `${dx},${dy}`,
    ).toEqual(adjacent ? [] : ["W_SWING_ROOM_NOT_ADJACENT"]);
    expect(result.ir!.elements.find((e) => e.kind === "door")).toMatchObject({
      at: { x: 3000, y: 0 },
      swing: adjacent ? "out" : "in",
    });
  }
});

it.each([false, true])("reads floor across a gap on either face for drawing only (reverse %s)", (reverse) => {
  const rooms = ["room id=a at (0,500) size 6000x3000", "room id=b at (0,-3510) size 6000x3000"];
  if (reverse) rooms.reverse();
  const source = (item: string) => `plan "Both" {
wall id=w exterior thickness 1000 { (0,0) (6000,0) }
${rooms.join("\n")}
${item}
}`;
  // A touches the + face. B starts 10 mm behind the - face. The drawing
  // sees both, so a tag goes to the first room and the page centre breaks
  // the compass tie. Neither the window's contact nor the swing changes.
  const win = source("schedule openings\nwindow on w at 3000 width 1200");
  const c = compile(win);
  expect(c.errors).toEqual([]);
  const tag = /<text x="3000" y="([^"]+)"[^>]*>W01<\/text>/.exec(c.svg);
  expect(tag).not.toBeNull();
  expect((reverse ? -1 : 1) * Number(tag![1])).toBeGreaterThan(500);
  const elements = resolvePlan(win).ir!.elements;
  const w = elements.find((e) => e.kind === "window")!;
  const boxes = new Map(elements.filter((e) => e.kind === "room").map((r) => [r.id, roomBox(r)]));
  expect(windowFacingPage(w.at, null, w.host, { x: 3000, y: -3000 }, boxes)).toBe("S");
  expect(describe(win).windows[0]!.room).toBe("a");
  const door = resolvePlan(source("door on w at 3000 width 900 swing inward"));
  expect(door.diagnostics).toEqual([]);
  expect(door.ir!.elements.find((e) => e.kind === "door")).toMatchObject({ swing: "in" });
  const dims = compile(noLine(source("paper A1\nscale 1:200\ndims auto all\nwindow on w at 1600 width 900")));
  expect(dims.errors).toEqual([]);
  // Three stations have floor on both sides. A tie keeps the -normal order.
  expect(dims.svg).toMatch(/<text x="3000" y="-[^"]+"[^>]*>1000<\/text>/);
});
