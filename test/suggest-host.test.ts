/** RM9.752: an opening suggestion belongs to the room it names, across the full width. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { expect, it, suite } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { type Suggestion, suggestResolved } from "../src/suggest.js";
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
  expect(entry.roomId).toBe("a");
  const fixed = paste(src, entry.candidates[0]!.insertText);
  expect(compile(fixed).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  expect(describe(fixed).doors[0]!.between).toEqual(["exterior", "a"]);
  expect(lint(fixed).map((d) => d.code)).not.toContain("W_NO_ENTRANCE");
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

// Pasting is deliberately confined to tests. The statement goes at the end of the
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
    const { between } = storey.doors.at(-1)!;
    if (h.code === "W_NO_ENTRANCE") {
      const c = h.candidates.find((c) => c.insertText === text)!;
      const room = storey.rooms.find((r) => between.includes(r.id))!;
      expect(between, text).toEqual(["exterior", room.id]);
      expect(c.rationale, text).toContain(`opens "${nameOrId(room)}" to the outside`);
      if (c === h.candidates[0]) expect(room.id, text).toBe(h.roomId);
    } else expect(between, text).toContain(h.roomId);
  }
  return fixed;
}

suite("every tracked plan, including local imports and level blocks", () => {
  const files = execFileSync("git", ["ls-files", "-z", "*.arch"], { encoding: "utf8" }).split("\0").filter(Boolean);
  let invalid = 0,
    offered = 0,
    candidates = 0;
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    const world = makeNodeWorld(dirname(file));
    const resolved = resolvePlan(src, { world });
    if (!resolved.ir) invalid++;
    const hints = suggestResolved(src, resolved);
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
    expect(candidates).toBeGreaterThanOrEqual(350);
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

it.each([
  [1500, 3400],
  [1200, 3500],
])("fits the whole bathroom door within the %i mm hall", (width, door) => {
  const src = bathPlan(width, door);
  const h = suggestTopology(src).find((h) => h.code === "W_BATH_VIA_BEDROOM")!;
  const c = h.candidates[0]!;
  expect(c.rationale).toContain('to "hall"');
  const fixed = checkPaste(src, h, c.insertText, undefined, 3);
  const added = describe(fixed).doors.at(-1)!;
  expect(added.between).toEqual(["hall", "bath"]);
  expect(added.straddles).toBeUndefined();
  const el = resolvePlan(fixed).ir!.elements.at(-1)!;
  if (el.kind !== "door") throw new Error(fixed);
  expect(el.at.x).toBe(width / 2);
  expect(lint(fixed).map((d) => d.code)).not.toContain(h.code);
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
  expect(suggestTopology(saw(200)).incomplete).toBeUndefined();
  const hints = suggestTopology(cutPlan);
  expect(hints.incomplete).toBe(true);
  expect(hints.length).toBe(0);
});

it("shows the interrupted search in human output", { timeout: 30_000 }, async () => {
  const res = await runArch(["suggest", "-"], { input: cutPlan });
  expect(res.status).toBe(0);
  expect(res.stdout).not.toContain("no topology suggestions");
  expect(res.stderr).toContain("search incomplete");
});
it("shows the interrupted search in CLI JSON", { timeout: 30_000 }, async () => {
  const res = await runArch(["suggest", "-", "--json"], { input: cutPlan });
  expect(res.status).toBe(0);
  expect(JSON.parse(res.stdout)).toEqual({ ok: true, suggestions: [], incomplete: true });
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
