/** RM9.752: an opening suggestion belongs to the room it names, across the full width. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { expect, it, suite } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { type Suggestion, suggestResolved } from "../src/suggest.js";
import type { ResolvedPlan } from "../src/ir.js";
import type { Point } from "../src/ast.js";
import { MAX_ALONG_WORK, takeCourtWork } from "../src/analyze/walled-courts.js";
import { DEFAULT_TOL } from "../src/analyze/rooms.js";
import { roomEdges } from "../src/geometry/room-ring.js";
import { VERTEX_EPS } from "../src/geometry/polygon.js";
import { segmentsOfWall } from "../src/geometry.js";
import { nameOrId } from "../src/element-name.js";
import { runArch } from "./helpers/cli.js";
import { call, connect } from "../packages/mcp/test/helpers.js";
import { rng } from "./helpers/order-shuffle.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { compile, describe, lint, resolvePlan, suggestTopology, type World } from "../src/index.js";

const bent = (leg: number, gap = 1000) => `plan "P" {
  room id=a at (0,0) size 6000x3000
  room id=b at (${leg},-${gap + 2000}) size ${6000 - leg}x2000
  wall id=w exterior thickness 200 { (0,0) (${leg},0) (${leg},-${gap}) (6000,-${gap}) }
}`;

function paste(src: string, text: string, at = src.lastIndexOf("}")): string {
  return `${src.slice(0, at)}\n${text}\n${src.slice(at)}`;
}

it("keeps the entrance to a on its short leg instead of projecting onto b (hunt 28 F2)", () => {
  const src = bent(1000);
  const entry = suggestTopology(src).find((s) => s.code === "W_NO_ENTRANCE")!;
  expect(entry.roomId).toBe("b");
  expect(entry.candidates).toHaveLength(2);
  const first = checkPaste(src, entry, entry.candidates[0]!.insertText);
  expect(describe(first).doors[0]!.between).toEqual(["exterior", "b"]);
  expect(lint(first).map((d) => d.code)).not.toContain("W_DOOR_NEAR_CORNER");
  expect(lint(first).map((d) => d.code)).not.toContain("W_NO_ENTRANCE");
  const fixed = checkPaste(src, entry, entry.candidates[1]!.insertText);
  expect(lint(fixed).map((d) => d.code)).toContain("W_DOOR_NEAR_CORNER");
  expect(compile(fixed).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  expect(describe(fixed).doors[0]!.between).toEqual(["exterior", "a"]);
  expect(lint(fixed).map((d) => d.code)).not.toContain("W_NO_ENTRANCE");

  const occupied = paste(src, "window on w at 64.286% width 4800");
  const only = suggestTopology(occupied).find((h) => h.code === "W_NO_ENTRANCE")!;
  expect(only.roomId).toBe("a");
  expect(only.candidates.map((c) => c.insertText)).toEqual(["door on w at 7.143% width 900"]);
  checkPaste(occupied, only, only.candidates[0]!.insertText);
});

it("checks both jambs, even at a redundant vertex and after printing the station", () => {
  for (const leg of [899, 900, 901, 1199, 1200, 1201]) {
    const src = `plan "Fit" {
      room id=r at (0,0) size 6000x3000 uses bedroom
      wall id=w exterior thickness 200 { (0,0) (500,0) (${leg},0) (${leg},-1000) (6000,-1000) }
    }`;
    const hints = suggestTopology(src);
    expect(
      hints.map((s) => s.code),
      src,
    ).toEqual([...(leg >= 900 ? ["W_NO_ENTRANCE"] : []), ...(leg >= 1200 ? ["W_BEDROOM_NO_WINDOW"] : [])]);
    for (const h of hints) {
      const fixed = paste(src, h.candidates[0]!.insertText);
      const el = resolvePlan(fixed).ir!.elements.at(-1)!;
      if (el.kind !== "door" && el.kind !== "window") throw new Error(fixed);
      expect(el.at.y, fixed).toBe(0);
      expect(el.at.x - el.width / 2, fixed).toBeGreaterThanOrEqual(0);
      expect(el.at.x + el.width / 2, fixed).toBeLessThanOrEqual(leg);
      expect(
        lint(fixed).map((d) => d.code),
        fixed,
      ).not.toContain(h.code);
    }
  }
});

it("treats a vertex at the seam of a closed wall like any other straight vertex", () => {
  const src = `plan "Seam" {
    room id=r at (0,0) size 1000x2000
    wall id=w exterior thickness 200 { (500,0) (1000,0) (1000,2000) (0,2000) (0,0) close }
  }`;
  const entry = suggestTopology(src)[0]!;
  const text = "door on w at 0% width 900";
  expect(entry.candidates.map((c) => c.insertText)).toContain(text);
  checkPaste(src, entry, text);
});

it("uses a second covered stretch after subtracting existing openings, never the gap", () => {
  const src = `plan "Interrupted" {
    room id=a at (0,0) size 9000x3000
    wall id=w exterior thickness 200 { (0,0) (2200,0) (2200,-1000) (7600,-1000) (7600,0) (9000,0) }
    window on w at 1100 width 1200
  }`;
  const door = suggestTopology(src)[0]!.candidates[0]!;
  const fixed = paste(src, door.insertText);
  const el = resolvePlan(fixed).ir!.elements.at(-1)!;
  if (el.kind !== "door") throw new Error(fixed);
  expect(el.at.y).toBe(0);
  expect(el.at.x).toBeCloseTo(8300, 0);
  expect(describe(fixed).doors[0]!.between).toContain("a");
});

it("checks the snapped centre and width, even when the unsnapped door fits", () => {
  const src = `plan "Grid" {
    grid 200
    room id=a at (0,0) size 6000x3000
    wall id=w exterior thickness 200 { (0,0) (1000,0) (1000,-1000) (6000,-1000) }
  }`;
  // Width snaps to 1000, but the centre must be at 400 or 600. Neither fits.
  expect(describe(src).ok).toBe(true);
  expect(suggestTopology(src)).toEqual([]);
  const wider = src.replaceAll("(1000,", "(1200,");
  expect(suggestTopology(wider)).toHaveLength(1);
  const fixed = paste(wider, suggestTopology(wider)[0]!.candidates[0]!.insertText);
  expect(describe(fixed).doors[0]).toMatchObject({ between: ["exterior", "a"], width: 1000 });
});

it("uses the actual wall line for an unnamed host, including near a parallel leg", () => {
  const src = `plan "Point" {
    room id=a at (0,0) size 6000x3000
    wall exterior thickness 200 { (0,-100) (1400,-100) (1400,-1500) (6000,-1500) }
    wall exterior thickness 200 { (2500,0) (3600,0) }
  }`;
  const h = suggestTopology(src)[0]!;
  expect(h.candidates[0]!.insertText).toBe("door at (700, -100) width 900");
  const fixed = paste(src, h.candidates[0]!.insertText);
  expect(describe(fixed).doors[0]!.between).toContain("a");
});

// Independent of the search: extend a covered interval from the first jamb
// until no incident edge can extend it any further. A gap of any size matters.
function checkDoorSpan(ir: ResolvedPlan, ids: string[], text: string) {
  const door = ir.elements.at(-1)!;
  if (door.kind !== "door" || !door.host || door.host.arc) throw new Error(text);
  const host = door.host;
  const axis = host.a.x === host.b.x ? "y" : "x";
  const cross = axis === "x" ? "y" : "x";
  const left = door.at[axis] - door.width / 2;
  const right = door.at[axis] + door.width / 2;
  type Side = { a: Point; b: Point };
  const check = (edges: Side[], tol: number, who: string) => {
    const sides = edges.filter(({ a, b }) => a[cross] === b[cross] && Math.abs(a[cross] - door.at[cross]) <= tol);
    let end = left;
    for (;;) {
      let next = end;
      for (const { a, b } of sides) {
        if (Math.min(a[axis], b[axis]) <= end + VERTEX_EPS) next = Math.max(next, a[axis], b[axis]);
      }
      if (next === end) break;
      end = next;
    }
    expect(end + VERTEX_EPS, `${text} extends beyond ${who}`).toBeGreaterThanOrEqual(right);
  };
  const wall = ir.walls.find((w) => w.id === host.wallId)!;
  check(
    segmentsOfWall(wall).filter((s) => !s.arc),
    VERTEX_EPS,
    wall.id,
  );
  for (const id of ids) {
    if (id === "exterior") continue;
    const room = ir.elements.find((e) => e.kind === "room" && e.id === id);
    if (room?.kind !== "room") throw new Error(`${text} has no room ${id}`);
    check(
      roomEdges(room).filter((e) => e.t === "line"),
      DEFAULT_TOL,
      id,
    );
  }
}

// Independently paste every public candidate at the end of the
// indicated storey so the added door/window is its last one, even with repeated ids.
function checkPaste(src: string, h: Suggestion, text: string, world?: World, before = 0) {
  const fixed = paste(src, text, h.insertAt);
  const errors = compile(fixed, { world }).diagnostics.filter((d) => d.severity === "error");
  expect(errors, text).toEqual([]);
  const summary = describe(fixed, { world });
  expect(summary.ok, text).toBe(true);
  const storey = h.level === undefined ? summary : summary.levels!.find((l) => l.level === h.level)!;
  if (h.code === "W_BEDROOM_NO_WINDOW") {
    expect(storey.windows, text).toHaveLength(before + 1);
    expect(storey.windows.at(-1)?.room, text).toBe(h.roomId);
  } else {
    expect(storey.doors, text).toHaveLength(before + 1);
    const { between, straddles } = storey.doors.at(-1)!;
    const c = h.candidates.find((c) => c.insertText === text)!;
    expect(between, text).toHaveLength(2);
    expect(straddles, text).toBeUndefined();
    if (h.code === "W_NO_ENTRANCE") {
      const room = storey.rooms.find((r) => between.includes(r.id))!;
      expect(between, text).toEqual(["exterior", room.id]);
      expect(c.rationale, text).toContain(`opens "${nameOrId(room)}" to the outside`);
      if (c === h.candidates[0]) expect(room.id, text).toBe(h.roomId);
    } else {
      expect(between, text).toContain(h.roomId);
      const other = between.find((id) => id !== h.roomId)!;
      if (other === "exterior") expect(c.rationale, text).toContain("directly to the");
      else expect(c.rationale, text).toContain(` to "${other}"`);
    }
    const result = resolvePlan(fixed, { world });
    const ir = h.level === undefined ? result.ir! : result.levels.find((l) => l.level === h.level)!.ir;
    checkDoorSpan(ir, between, text);
  }
  return fixed;
}

suite("every tracked plan, including local imports and level blocks", () => {
  const files = execFileSync("git", ["ls-files", "-z", "*.arch"], { encoding: "utf8" }).split("\0").filter(Boolean);
  let invalid = 0,
    offered = 0,
    candidates = 0;
  const interrupted: string[] = [];
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    const world = makeNodeWorld(dirname(file));
    const resolved = resolvePlan(src, { world });
    if (!resolved.ir) invalid++;
    const { suggestions: hints, incomplete } = suggestResolved(src, resolved, { world });
    if (incomplete) interrupted.push(file);
    if (hints.length) offered++;
    // One test per paste: chain30 alone gives 59 candidates.
    for (const h of hints) {
      const ir = h.level === undefined ? resolved.ir! : resolved.levels.find((l) => l.level === h.level)!.ir;
      const kind = h.code === "W_BEDROOM_NO_WINDOW" ? "window" : "door";
      const before = ir.elements.filter((el) => el.kind === kind).length;
      for (const c of h.candidates) {
        candidates++;
        it(`${file} · level ${h.level ?? "-"} · ${h.roomId} · ${c.insertText}`, async () => {
          await yieldToEventLoop();
          checkPaste(src, h, c.insertText, world, before);
        });
      }
    }
  }
  it("exercises the whole corpus and hundreds of non-empty candidates", () => {
    expect(files.length).toBeGreaterThanOrEqual(703);
    expect(files.length - invalid).toBeGreaterThanOrEqual(690);
    expect(offered).toBeGreaterThanOrEqual(85);
    expect(candidates).toBeGreaterThanOrEqual(361);
    expect(interrupted).toEqual([]);
  });
});

it.each(Array.from({ length: 200 }, (_, i) => i))("bent wall %i keeps the opening inside the known leg", (i) => {
  const rand = rng(0x28c0de + i);
  const leg = Math.floor(800 + rand() * 1400);
  const length = Math.floor(5400 + rand() * 12000);
  const depth = Math.floor(500 + rand() * 3500);
  const shift = Math.floor(rand() * 201) - 100;
  const swap = !!(i & 1);
  const mirror = !!(i & 2);
  const point = (x: number, y: number) => {
    const u = mirror ? length - x : x;
    return swap ? `(${y},${u})` : `(${u},${y})`;
  };
  const pts = [point(0, shift), point(leg, shift), point(leg, -depth), point(length, -depth)];
  if (i & 4) pts.reverse();
  const src = `plan "Bend" {
    room id=r at (0,0) size ${swap ? `3000x${length}` : `${length}x3000`} uses bedroom label "${i % 2 ? "卧室" : ""}"
    wall id=w exterior thickness 200 { ${pts.join(" ")} }
  }`;
  expect(describe(src).ok, src).toBe(true);
  const hints = suggestTopology(src);
  // One uninterrupted leg at most 100 mm off the room, every other leg is
  // perpendicular or too far away. The oracle knows its extent before projection.
  expect(
    hints.map((h) => h.code),
    src,
  ).toEqual([...(leg >= 900 ? ["W_NO_ENTRANCE"] : []), ...(leg >= 1200 ? ["W_BEDROOM_NO_WINDOW"] : [])]);
  for (const h of hints) {
    expect(h.roomId).toBe("r");
    expect(h.candidates).toHaveLength(1);
    const fixed = checkPaste(src, h, h.candidates[0]!.insertText);
    const el = resolvePlan(fixed).ir!.elements.at(-1)!;
    if (el.kind !== "door" && el.kind !== "window") throw new Error(fixed);
    const t = swap ? el.at.y : el.at.x;
    const x = mirror ? length - t : t;
    expect(swap ? el.at.x : el.at.y, fixed).toBe(shift);
    expect(x - el.width / 2, fixed).toBeGreaterThanOrEqual(0);
    expect(x + el.width / 2, fixed).toBeLessThanOrEqual(leg);
  }
});

const bathPlan = (width: number, door: number) => `plan "Bath" {
  wall id=ext exterior thickness 200 { (0,0) (4000,0) (4000,5000) (0,5000) close }
  wall id=pv partition thickness 100 { (${width},0) (${width},3000) }
  wall id=ph partition thickness 100 { (0,3000) (4000,3000) }
  room id=hall at (0,0) size ${width}x3000 uses hall
  room id=bed at (${width},0) size ${4000 - width}x3000 uses bedroom
  room id=bath at (0,3000) size 4000x2000 uses bath
  door at (750,0) width 900 wall ext
  door at (${width},1500) width 900 wall pv
  door at (${door},3000) width 800 wall ph
}`;

it("fits the whole bathroom door within the 1500 mm hall", () => {
  const src = bathPlan(1500, 3400);
  const h = suggestTopology(src).find((h) => h.code === "W_BATH_VIA_BEDROOM")!;
  const c = h.candidates[0]!;
  expect(c.rationale).toContain('to "hall"');
  const fixed = checkPaste(src, h, c.insertText, undefined, 3);
  const added = describe(fixed).doors.at(-1)!;
  expect(added.between).toEqual(["hall", "bath"]);
  expect(added.straddles).toBeUndefined();
  const el = resolvePlan(fixed).ir!.elements.at(-1)!;
  if (el.kind !== "door") throw new Error(fixed);
  expect(el.at.x).toBe(750);
  expect(lint(fixed).map((d) => d.code)).not.toContain(h.code);
});

it("offers no bathroom door within a 1200 mm hall, where its jambs have no nib", () => {
  // Between the outside wall's face (100) and the partition's (1150), a 100 mm nib each side leaves 850 mm.
  const narrow = bathPlan(1200, 3500);
  const other = suggestTopology(narrow).find((h) => h.code === "W_BATH_VIA_BEDROOM")!;
  const junctions = (s: string) => lint(s).filter((d) => d.code === "W_OPENING_AT_JUNCTION").length;
  expect(other.candidates.map((c) => c.insertText)).toEqual([
    "door on ext at 61.111% width 900",
    "door on ext at 44.444% width 900 hinge right swing in",
    "door on ext at 77.778% width 900",
  ]);
  for (const choice of other.candidates) {
    expect(choice.insertText).toMatch(/^door on ext /);
    const clean = checkPaste(narrow, other, choice.insertText, undefined, 3);
    expect(junctions(clean)).toBe(junctions(narrow));
    expect(lint(clean).map((d) => d.code)).not.toContain(other.code);
  }
});

it("joins adjacent spans of a polygon hall through a vertex but never across a recess", () => {
  const plan = (ring: string) => bathPlan(1500, 3400).replace("at (0,0) size 1500x3000", `polygon ${ring}`);
  for (const ring of [
    "(0,0) (1500,0) (1500,3000) (750,3000) (0,3000)",
    "(750,3000) (1500,3000) (1500,0) (0,0) (0,3000)",
  ]) {
    const src = plan(ring);
    const h = suggestTopology(src).find((s) => s.code === "W_BATH_VIA_BEDROOM")!;
    expect(h.candidates[0]!.insertText).toBe("door on ph at 18.75% width 900");
    checkPaste(src, h, h.candidates[0]!.insertText, undefined, 3);
  }
  const gap = plan("(0,0) (1500,0) (1500,3000) (850,3000) (850,2400) (650,2400) (650,3000) (0,3000)");
  const h = suggestTopology(gap).find((s) => s.code === "W_BATH_VIA_BEDROOM")!;
  expect(h.candidates.every((c) => c.insertText.startsWith("door on ext "))).toBe(true);
});

const row = `plan "Row" {
  ${Array.from({ length: 10 }, (_, i) => {
    const x = i * 3000;
    return `room id=r${i} at (${x},0) size 3000x3000
    wall partition thickness 100 { (${x},0) (${x + 3000},0) (${x + 3000},3000) (${x},3000) close }
    ${i > 0 && i < 9 ? `door at (${x},1500) width 900` : ""}`;
  }).join("\n")}
  wall id=entry exterior thickness 200 { (0,0) (3000,0) }
  door on entry at 50% width 900
}`;

it("accepts the coincident ninth wall when the tenth sorts first by id", () => {
  const h = suggestTopology(row).find((h) => h.roomId === "r9")!;
  const text = h.candidates[0]!.insertText;
  expect(text).toBe("door at (27000, 1500) width 900");
  const fixed = checkPaste(row, h, text, undefined, 9);
  expect(describe(fixed).doors.at(-1)!.between).toEqual(["r8", "r9"]);
  const door = resolvePlan(fixed).ir!.elements.at(-1)!;
  if (door.kind !== "door") throw new Error(fixed);
  expect(door.host?.wallId).toBe("partition_9");
  expect(h.candidates[0]!.rationale).toContain('wall "partition_9"');
});

const split = `plan "Split" {
  room id=a at (0,0) size 6000x3000
  wall exterior thickness 200 { (0,0) (3200,0) }
  wall exterior thickness 200 { (3200,0) (6000,0) }
  window at (1600,0) width 2400
}`;

it("uses the shorter wall when a window blocks the longer one", () => {
  const h = suggestTopology(split)[0]!;
  expect(h.code).toBe("W_NO_ENTRANCE");
  const text = h.candidates[0]!.insertText;
  expect(text).toBe("door at (4600, 0) width 900");
  checkPaste(split, h, text);
  const bedroom = split.replace("6000x3000", "6000x3000 uses bedroom").replace("window", "door");
  const win = suggestTopology(bedroom).find((s) => s.code === "W_BEDROOM_NO_WINDOW")!;
  expect(win.candidates[0]!.insertText).toBe("window at (4600, 0) width 1200");
  checkPaste(bedroom, win, win.candidates[0]!.insertText);
});

const bay = `plan "Bay" {
  room id=r at (0,0) size 4000x4000 uses bedroom
  wall id=bow exterior thickness 200 { (3000,4000) arc (1000,4000) radius 1000 cw }
}`;

it("sites a window on the wall and the part of a bay that the missing-window hint names", () => {
  type Pt = [number, number];
  const turns: Array<(p: Pt) => Pt> = [
    ([x, y]) => [x, y],
    ([x, y]) => [12000 - y, x],
    ([x, y]) => [12000 - x, 12000 - y],
    ([x, y]) => [12000 - x, y],
  ];
  for (const [t, turn] of turns.entries()) {
    const box = (x: number, y: number, w: number, h: number) => {
      const [a, b] = [turn([x, y]), turn([x + w, y + h])];
      return `at (${Math.min(a[0], b[0])},${Math.min(a[1], b[1])}) size ${Math.abs(a[0] - b[0])}x${Math.abs(a[1] - b[1])}`;
    };
    for (const back of [false, true]) {
      const cw = (t === 3) !== back ? "ccw" : "cw";
      const points = (ps: Pt[]) => (back ? [...ps].reverse() : ps).map((p) => `(${turn(p).join(",")})`);
      const arc = (ps: string[], r: number) => `${ps[0]} arc ${ps[1]} radius ${r} ${cw}`;
      const shared = points([
        [6000, 300],
        [6000, 4300],
      ]);
      const [from, , , to] = points([
        [9000, 300],
        [6000, 300],
        [6000, 4300],
        [6000, 5300],
      ]);
      const alone = points([
        [6000, 600],
        [6000, 3400],
      ]);
      const two = `room id=n ${box(0, 1700, 6000, 4300)} uses storage`;
      const cases: Array<[string, boolean]> = [
        // The bay all to itself, and one whose middle lights the room next door: its own wall, then one run of a longer wall.
        [`room id=l ${box(0, 0, 6000, 4000)} USE\n  wall exterior id=bay thickness 200 { ${arc(alone, 1400)} }`, false],
        [
          `room id=l ${box(0, -3700, 6000, 5400)} USE\n  ${two}\n  wall exterior id=bay thickness 200 { ${arc(shared, 3000)} }`,
          true,
        ],
        [
          `room id=l ${box(0, -3700, 6000, 5400)} USE\n  ${two}\n  wall exterior id=bay thickness 200 { ${from} ${arc(shared, 3000)} ${to} }`,
          true,
        ],
      ];
      for (const [body, placed] of cases) {
        const source = (use: string) => `plan "P" {\n  ${body.replace("USE", `uses ${use}`)}\n}`;
        const hint = lint(source("living")).find((d) => d.code === "W_HABITABLE_NO_WINDOW")!.hints![0]!;
        expect(hint, source("living")).toContain("Add a `window` on wall `bay`");
        const place = /`bay` \(`at ([\d.]+)%`/.exec(hint)?.[1];
        expect(place !== undefined, source("living")).toBe(placed);
        const choices = suggestTopology(source("bedroom")).find((s) => s.roomId === "l")!.candidates;
        expect(choices, source("bedroom")).toHaveLength(1);
        const at = Number(/^window on bay at ([\d.]+)% /.exec(choices[0]!.insertText)![1]);
        // Every place from the one to the other lights this room: they are on the same part of the wall.
        for (let i = 0; i <= 4; i++) {
          const pct = at + ((Number(place ?? 50) - at) * i) / 4;
          const pasted = paste(source("living"), `window on bay at ${pct}% width 300`);
          expect(describe(pasted).windows[0]!.room, pasted).toBe("l");
        }
        // Do as either says, and the warning is gone.
        for (const text of [choices[0]!.insertText, `window on bay at ${place ?? 50}% width 300`]) {
          const fixed = lint(paste(source("living"), text));
          expect(fixed.filter((d) => d.code === "W_HABITABLE_NO_WINDOW")).toEqual([]);
        }
      }
    }
  }
});

it("offers a window on the bay itself and no door on its chord", () => {
  const hints = suggestTopology(bay);
  expect(hints.map((h) => h.code)).toEqual(["W_BEDROOM_NO_WINDOW"]);
  const text = hints[0]!.candidates[0]!.insertText;
  expect(text).toBe("window on bow at 50% width 1200");
  const fixed = checkPaste(bay, hints[0]!, text);
  expect(lint(fixed).map((d) => d.code)).not.toContain("W_BEDROOM_NO_WINDOW");
  const closed = paste(bay, "wall partition thickness 100 { (1000,4000) (3000,4000) }");
  expect(describe(closed).ok).toBe(true);
  expect(suggestTopology(closed)).toEqual([]);
});

const choices = `plan "Entries" {
  wall id=shell exterior thickness 200 { (0,0) (9000,0) }
  room id=a at (0,0) size 3000x3000
  room id=b at (3000,0) size 3000x3000
  room id=c at (6000,0) size 3000x3000
}`;

it("keeps all three entrance choices even when each one serves a different room", () => {
  const h = suggestTopology(choices)[0]!;
  expect(h.roomId).toBe("a");
  expect(h.candidates.map((c) => describe(checkPaste(choices, h, c.insertText)).doors[0]!.between)).toEqual([
    ["exterior", "a"],
    ["exterior", "b"],
    ["exterior", "c"],
  ]);
});

const decimal = `plan "Decimal" {
  room id=a at (100.3,0) size 900x2000
  wall id=w exterior thickness 200 { (0,0) (5000,0) }
}`;

it("admits an exact decimal fit but not a room 0.001 mm too short", () => {
  const h = suggestTopology(decimal)[0]!;
  const text = h.candidates[0]!.insertText;
  expect(text).toBe("door on w at 11.006% width 900");
  checkPaste(decimal, h, text);
  const narrow = decimal.replace("900x2000", "899.999x2000");
  expect(describe(narrow).ok).toBe(true);
  expect(suggestTopology(narrow)).toEqual([]);
});

// The left half of the door probe crosses 2,299 sloping edges.
// Counting corners only once misses the ring read at every cut.
const saw = (points: number) => `plan "Cuts" {
  room id=a at (0,0) size 3000x3000
  wall id=w exterior thickness 300 { (0,0) (3000,0) }
  room id=b polygon (1120,-500) ${Array.from({ length: points }, (_, i) => `(${1120 + i / 10},${i % 2 ? -350 : -250})`).join(" ")} (${1120 + (points - 1) / 10},-500)
}`;
const cutPlan = saw(2300);
it("reports an incomplete room probe instead of an empty all-clear", { timeout: 30_000 }, () => {
  let stops = 0;
  const stopped = () => {
    stops++;
  };
  expect(suggestTopology(saw(200), {}, stopped)).toHaveLength(1);
  expect(stops).toBe(0);
  expect(suggestTopology(cutPlan, {}, stopped)).toEqual([]);
  expect(stops).toBe(1);
});

it("shows the interrupted search in human output", { timeout: 30_000 }, async () => {
  const res = await runArch(["suggest", "-"], { input: cutPlan });
  expect(res.status).toBe(0);
  expect(res.stdout).not.toContain("No suitable opening was found.");
  expect(res.stderr).toContain("search incomplete");
});
it("shows the interrupted search in CLI JSON", { timeout: 30_000 }, async () => {
  const res = await runArch(["suggest", "-", "--json"], { input: cutPlan });
  expect(res.status).toBe(0);
  expect(JSON.parse(res.stdout)).toEqual({ ok: true, suggestions: [], incomplete: true });
});
it("documents interrupted JSON searches in the CLI manifest", async () => {
  const res = await runArch(["manifest", "--json"]);
  expect(res.status).toBe(0);
  const commands: Array<{ name: string; output: string }> = JSON.parse(res.stdout).commands;
  expect(commands.find((c) => c.name === "suggest")?.output).toContain("incomplete: true");
});
it("shows the interrupted search in MCP", { timeout: 30_000 }, async () => {
  const client = await connect();
  try {
    expect(await call(client, "suggest", { source: cutPlan })).toMatchObject({
      ok: true,
      suggestions: [],
      incomplete: true,
    });
  } finally {
    await client.close();
  }
});

it("tries both halls that give a bathroom a private route", () => {
  const src = bathPlan(3000, 3600).replace(
    "3000x3000 uses hall",
    `1500x3000 uses kitchen
   room id=other at (1500,0) size 1500x3000 uses living
   wall id=div partition thickness 100 { (1500,0) (1500,3000) }
   door on div at 50% width 900`,
  );
  const h = suggestTopology(src).find((h) => h.code === "W_BATH_VIA_BEDROOM")!;
  expect(h.candidates.map((c) => c.insertText)).toEqual([
    "door on ph at 56.25% width 900",
    "door on ph at 18.75% width 900",
    "door on ext at 61.111% width 900",
  ]);
  // A bathroom door off the kitchen warns. A cleaner hall can move up within the tier, but the other hall still
  // beats the outside.
  const ways = h.candidates.slice(0, 2);
  expect(ways.map((c) => describe(checkPaste(src, h, c.insertText, undefined, 4)).doors.at(-1)!.between)).toEqual([
    ["other", "bath"],
    ["hall", "bath"],
  ]);
});

// Two neighbours on one side. The window leaves at most 300 mm on its
// partition, so the first neighbour needs the second partition to fit.
it.each(Array.from({ length: 48 }, (_, i) => i))("split unnamed walls between three rooms %i", (i) => {
  const rand = rng(0x752000 + i);
  const short = [899, 900, 901][i % 4] ?? Math.floor(700 + rand() * 1800);
  const first = 3200 + short;
  const second = Math.floor(1200 + rand() * 4200);
  const width = first + second;
  const point = (x: number, y: number) => (i & 4 ? `(${y},${x})` : `(${x},${y})`);
  const size = (x: number, y: number) => (i & 4 ? `${y}x${x}` : `${x}x${y}`);
  const wall = (x: number, y: number) => `wall partition thickness 100 { ${point(x, 3000)} ${point(y, 3000)} }`;
  const src = `plan "Neighbours" {
   room id=r at (0,0) size ${size(width, 3000)}
   room id=a at ${point(0, 3000)} size ${size(first, 2700)} uses hall label "过道"
   room id=b at ${point(first, 3000)} size ${size(second, 2700)} uses hall label "过道"
   wall exterior thickness 200 { ${point(0, 5700)} ${point(width, 5700)} }
   ${wall(0, 3200)}
   ${wall(first, 3200)}
   ${wall(first, width)}
   door at ${point(1500, 5700)} width 900
   door at ${point(first + 600, 5700)} width 900
   window at ${point(1600, 3000)} width 2400
 }`;
  expect(describe(src).ok, src).toBe(true);
  const hints = suggestTopology(src);
  expect(
    hints.map((h) => [h.code, h.roomId]),
    src,
  ).toEqual([["W_ROOM_UNREACHABLE", "r"]]);
  const h = hints[0]!;
  const actual = h.candidates
    .map((c) => {
      const fixed = checkPaste(src, h, c.insertText, undefined, 2);
      const el = resolvePlan(fixed).ir!.elements.at(-1)!;
      if (el.kind !== "door") throw new Error(fixed);
      return i & 4 ? el.at.y : el.at.x;
    })
    .sort((a, b) => a - b);
  expect(actual, src).toEqual([...(short >= 900 ? [3200 + short / 2] : []), first + second / 2]);
});

it("keeps courtyard work bounded across wall retries, including a warm cache", { timeout: 30_000 }, () => {
  const sections = Array.from(
    { length: 300 },
    (_, i) => `wall exterior thickness ${100 + i / 10} { (${400 * i},0) (${400 * (i + 1)},0) }`,
  );
  const turns = Array.from({ length: 50 }, (_, i) => `(${2400 * i},80) (${2400 * i + 1200},150)`);
  const src = `plan "Garden" {
    room id=r at (0,-3000) size 120000x3000
    ${sections.join("\n    ")}
    wall exterior thickness 10 { ${turns.join(" ")} (120000,80) (120000,6000) (0,6000) close }
  }`;
  const resolved = resolvePlan(src);
  expect(resolved.ir).toBeDefined();
  takeCourtWork();
  const first = suggestResolved(src, resolved);
  const { along } = takeCourtWork();
  expect(along).toBeLessThanOrEqual(MAX_ALONG_WORK);
  expect(along).toBeGreaterThan(0);
  expect(first).toEqual({ suggestions: [], incomplete: true });
  expect(suggestResolved(src, resolved)).toEqual(first);
  // Completed lines are cached. The interrupted one has to be read again.
  const retry = takeCourtWork().along;
  expect(retry).toBeGreaterThan(0);
  expect(retry).toBeLessThan(along);
});

it("pays for lower footprints before probing each possible roof door", { timeout: 30_000 }, () => {
  const plan = (n: number) => `plan "Roof" {
    level 1 "Ground" {
      room id=low polygon (0,-2000) ${Array.from({ length: n }, (_, i) => `(${i * 100},5000)`).join(" ")} (1800000,5000) (1800000,-2000)
    }
    level 2 "Upper" {
      room id=hall at (-5000,0) size 3000x3000
      wall id=front exterior thickness 200 { (-5000,0) (-2000,0) }
      door on front at 50% width 900
      room id=r at (0,0) size 1800000x3000
      wall id=w exterior thickness 200 { (0,0) (1800000,0) }
      ${Array.from({ length: 899 }, (_, i) => `window at (${(i + 1) * 2000},0) width 300 wall w`).join("\n      ")}
    }
  }`;
  for (const n of [2, 4000]) {
    const src = plan(n);
    const resolved = resolvePlan(src);
    expect(resolved.levels).toHaveLength(2);
    expect(suggestResolved(src, resolved)).toEqual(
      n === 2 ? { suggestions: [] } : { suggestions: [], incomplete: true },
    );
  }
});
