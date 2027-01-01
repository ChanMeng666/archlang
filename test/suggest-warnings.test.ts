/** RM9.916: a suggested door clears the furniture on both sides, and a choice says which warnings it adds. */
import { afterAll, expect, it } from "vitest";
import { compile, type Diagnostic, lint, suggestTopology } from "../src/index.js";
import { type Suggestion, type SuggestionCandidate, suggestResolved } from "../src/suggest.js";
import { resolvePlan } from "../src/resolve-full.js";
import { runArch } from "./helpers/cli.js";
import { rng } from "./helpers/order-shuffle.js";

function paste(source: string, hint: Suggestion, text: string) {
  const at = hint.insertAt ?? source.lastIndexOf("}");
  return `${source.slice(0, at)}\n${text}\n${source.slice(at)}`;
}

function warningsOf(source: string): Diagnostic[] {
  const result = compile(source);
  expect(result.errors, source).toEqual([]);
  return [...result.diagnostics, ...lint(source)].filter((d) => d.severity === "warning");
}

const codes = (c: SuggestionCandidate) => (c.warnings ?? []).map((w) => w.code);

/** Paste the choice and compare whole messages: what is there now and was not before is what it must have said. */
function checkChoice(source: string, before: Diagnostic[], hint: Suggestion, c: SuggestionCandidate): Diagnostic[] {
  const edited = paste(source, hint, c.insertText);
  const rest = before.map((d) => d.message);
  const added = warningsOf(edited).filter((d) => {
    const i = rest.indexOf(d.message);
    if (i >= 0) rest.splice(i, 1);
    return i < 0;
  });
  const said = (c.warnings ?? []).map((w) => `${w.code} ${w.message}`);
  expect(said.sort(), edited).toEqual(added.map((d) => `${d.code} ${d.message}`).sort());
  if (c.warnings) expect(c.warnings.length).toBeGreaterThan(0);
  return added;
}

const directions = Array.from({ length: 8 }, (_, i) => i);

/** Mirror either axis and swap them: a box of the plan W x D, printed in the chosen direction. */
function facing(i: number, W: number, D: number) {
  return (x: number, y: number, w: number, h: number) => {
    const u = i & 1 ? W - x - w : x;
    const v = i & 2 ? D - y - h : y;
    return i & 4 ? `at (${v},${u}) size ${h}x${w}` : `at (${u},${v}) size ${w}x${h}`;
  };
}

// The report's F2, in eight directions.
const twoSides = (i: number, pieces: Array<[number, number, number, number]>, partition = 100) => {
  const box = facing(i, 5000, 3800);
  return `plan "P" {
  room id=a ${box(0, 0, 2600, 3800)} uses office
  room id=b ${box(2600, 0, 2400, 3800)} uses bedroom
  walls from rooms exterior 200 partition ${partition}
  door id=front on a.${["left", "right", "left", "right", "top", "bottom", "top", "bottom"][i]} at center width 900
  ${pieces.map((p) => `furniture table ${box(...p)}`).join("\n  ")}
}`;
};
const toB = (source: string) =>
  suggestTopology(source).find((s) => s.roomId === "b" && s.code === "W_ROOM_UNREACHABLE")!;
const between = (h: Suggestion) => h.candidates.filter((c) => c.rationale.includes('connects "b" to "a"'));

it.each(directions)("keeps the door clear of the neighbour's table, direction %i", (i) => {
  for (const partition of [100, 300]) {
    for (const [x, y, w, h] of [
      [700, 1500, 1200, 800],
      [1500, 1000, 1000, 1500],
      [1700, 1900, 400, 400],
    ] as const) {
      const source = twoSides(i, [[x, y, w, h]], partition);
      const before = warningsOf(source);
      const hint = toB(source);
      expect(between(hint), source).toHaveLength(1);
      for (const c of hint.candidates) {
        const added = checkChoice(source, before, hint, c).map((d) => d.code);
        expect(added, source).not.toContain("W_SWING_OBSTRUCTED");
        expect(added, source).not.toContain("W_DOORWAY_BLOCKED");
      }
    }
  }
});

it.each(directions)("withholds a door with no clear stretch, and keeps one that lint clears, direction %i", (i) => {
  // Which room a plain door opens into follows the wall's own direction. One mirror or swap reverses it.
  const intoA = ((i & 1) === 0) === i < 4;
  const along = (gap: number) => twoSides(i, [[2600 - gap - 400, 200, 400, 3400]]);
  // Against the wall the whole way: nothing fits.
  expect(between(toB(along(60)))).toEqual([]);
  // Nearer than the strip the search keeps, yet the landing is clear and the leaf opens the other way.
  for (const gap of [400, 880]) {
    const source = along(gap);
    const hint = toB(source);
    const before = warningsOf(source);
    const middle = warningsOf(paste(source, hint, "door on partition at 50% width 900")).map((d) => d.code);
    expect(middle.includes("W_SWING_OBSTRUCTED"), source).toBe(intoA);
    expect(between(hint), source).toHaveLength(intoA ? 0 : 1);
    for (const c of between(hint)) {
      const added = checkChoice(source, before, hint, c).map((d) => d.code);
      expect(added).not.toContain("W_SWING_OBSTRUCTED");
      expect(added).not.toContain("W_DOORWAY_BLOCKED");
    }
  }
});

it("treats a piece in line with the hinge as in the way", () => {
  // The table ends exactly where the only 900 mm stretch starts.
  const plan = (end: number) => `plan "P" {
    room id=a at (0,0) size 3000x3000
    wall id=w exterior thickness 200 { (0,0) (3000,0) }
    furniture table at (0,${-900}) size ${end}x400
    furniture table at (0,300) size ${end}x400
  }`;
  const offered = (end: number) => suggestTopology(plan(end)).flatMap((h) => h.candidates);
  expect(offered(1500)).toHaveLength(1);
  expect(offered(2100)).toEqual([]);
});

// The report's F3: two of the three windows stand 50 mm from a wall.
const F3 = `plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (6800,0) (6800,4300) (0,4300) close }
  wall id=mid partition thickness 100 { (5300,0) (5300,4300) }
  room id=a at (0,0) size 5300x4300 uses storage
  room id=b at (5300,0) size 1500x4300 uses bedroom
  door id=front at (900,4300) width 900
  door id=d1 on mid at 1000 width 800 swing into b
}`;

it("says why a window is the worse choice, in the library and in both CLI outputs", async () => {
  const hint = suggestTopology(F3)[0]!;
  expect(hint.candidates.map(codes)).toEqual([[], ["W_OPENING_AT_JUNCTION"], ["W_OPENING_AT_JUNCTION"]]);
  expect(Object.keys(hint.candidates[0]!)).toEqual(["insertText", "rationale"]);
  for (const c of hint.candidates) checkChoice(F3, warningsOf(F3), hint, c);
  const json = JSON.parse((await runArch(["suggest", "-", "--json"], { input: F3 })).stdout);
  expect(json.suggestions).toEqual([hint]);
  const text = (await runArch(["suggest", "-"], { input: F3 })).stdout;
  expect(text.match(/^ {4}! adds W_OPENING_AT_JUNCTION: The window/gm)).toHaveLength(2);
});

it("reports the warning of a single choice too", () => {
  const narrow = `plan "P" {
    room id=r at (0,0) size 6000x3000
    wall id=w exterior thickness 200 { (0,0) (1000,0) (1000,-1000) (6000,-1000) }
  }`;
  const [only] = suggestTopology(narrow);
  expect(only!.candidates).toHaveLength(1);
  expect(codes(only!.candidates[0]!)).toContain("W_DOOR_NEAR_CORNER");
  checkChoice(narrow, warningsOf(narrow), only!, only!.candidates[0]!);
});

it.each([40, 50, 100, 200, 250, 2000])("prints coordinates and widths that stand on `grid %i`", (grid) => {
  const at = (n: number) => Math.round(n / grid) * grid;
  const source = `plan "P" {
    grid ${grid}
    room id=a at (0,0) size ${at(2400)}x${at(4500)} uses living
    room id=b at (${at(2400)},0) size ${at(3600)}x${at(4500)} uses kitchen
    wall exterior thickness 200 { (0,0) (${at(2400) + at(3600)},0) (${at(2400) + at(3600)},${at(4500)}) (0,${at(4500)}) close }
    wall partition thickness 100 { (${at(2400)},0) (${at(2400)},${at(4500)}) }
    wall partition thickness 100 { (-9000,0) (-9000,2000) }
    wall exterior thickness 200 { (-9000,0) (-7000,0) }
    door on a.left at center width 1000
  }`.replace("on a.left at center width 1000", `at (0,${at(2250)}) width ${grid === 2000 ? 2000 : at(1000)}`);
  const before = warningsOf(source);
  let seen = 0;
  for (const h of suggestTopology(source)) {
    for (const c of h.candidates) {
      seen++;
      expect(c.insertText).toMatch(/ at \(/);
      expect(codes(c), c.insertText).not.toContain("W_GRID_SNAPPED");
      checkChoice(source, before, h, c);
    }
  }
  expect(seen).toBeGreaterThan(0);
});

it("names warnings on the storey of the suggestion, with repeated ids and a loop of furniture", () => {
  const floor = `room id=a at (0,0) size 2600x3800 uses living label "同名"
      room id=b at (2600,0) size 2400x3800 uses bedroom label "同名"
      walls from rooms exterior 200 partition 100
      door on a.left at 1000 from start width 900
      for i in 0..1 { furniture table at (1700,1300 + i*600) size 500x500 }`;
  const source = `plan "P" { level 0 { ${floor} }\nlevel 1 { ${floor} } }`;
  const before = warningsOf(source);
  const hints = suggestTopology(source);
  expect(hints.map((h) => h.level)).toContain(0);
  let seen = 0;
  for (const h of hints) {
    for (const c of h.candidates) {
      seen++;
      checkChoice(source, before, h, c);
      for (const w of c.warnings ?? []) expect(w.level).not.toBe(h.level);
    }
  }
  expect(seen).toBeGreaterThan(3);
});

it("pays for the scan beside every wall before it starts, and says when it stops", { timeout: 30_000 }, () => {
  // Pieces along every one of the walls: no stretch is clear, so each wall is searched.
  const plan = (walls: number, pieces: number) => `plan "P" {
    room id=r at (0,0) size ${walls * 1000}x3000
    ${Array.from({ length: walls }, (_, i) => `wall exterior thickness ${100 + i / 100} { (${i * 1000},0) (${i * 1000 + 1000},0) }`).join("\n")}
    for i in 0..${pieces - 1} { furniture table at (i*${(walls * 1000) / pieces},-500) size 800x400 }
  }`;
  const search = (source: string) => {
    const resolved = resolvePlan(source);
    expect(resolved.ir).toBeDefined();
    return suggestResolved(source, resolved);
  };
  expect(search(plan(20, 60))).toEqual({ suggestions: [] });
  expect(search(plan(900, 4000))).toEqual({ suggestions: [], incomplete: true });
});

/** Rooms in a row with scattered tables. One plan in two is on a grid; half are mirrored, half swapped. */
function randomPlan(i: number): string {
  const random = rng(0x916000 + i);
  const grid = [0, 50, 100, 0][i % 4]!;
  const unit = grid || 1;
  const pick = (a: number, b: number, step = 1) => a + Math.floor((random() * (b - a)) / step) * step;
  const first = pick(2200, 4200, unit);
  const W = first + pick(2200, 4200, unit);
  const D = pick(2600, 4600, unit);
  const box = facing(((i >> 2) & 7) as number, W, D);
  const swapped = ((i >> 2) & 4) !== 0;
  const lines = [
    `room id=a ${box(0, 0, first, D)} uses living`,
    `room id=b ${box(first, 0, W - first, D)} uses ${["office", "bedroom", "storage", "bath"][pick(0, 4)]}`,
    `walls from rooms exterior 200 partition ${[100, 200, 300][pick(0, 3)]}`,
    `door on a.${swapped ? "left" : "top"} at center width 900`,
  ];
  for (const [x, w] of [
    [0, first],
    [first, W - first],
  ] as const) {
    for (let n = pick(0, 4); n > 0; n--) {
      const [pw, ph] = [pick(300, 1400, 50), pick(300, 1000, 50)];
      lines.push(
        `furniture table ${box(x + 150 + pick(0, Math.max(1, w - pw - 300)), 150 + pick(0, Math.max(1, D - ph - 300)), pw, ph)}`,
      );
    }
  }
  return `plan "P" {\n${grid ? `grid ${grid}\n` : ""}${lines.join("\n")}\n}`;
}

const seen = { plans: 0, choices: 0, warned: 0, interior: 0 };
it.each(Array.from({ length: 50 }, (_, i) => i))(
  "every choice on random furnished plans says what it adds, batch %i",
  (batch) => {
    for (let i = batch * 6; i < batch * 6 + 6; i++) {
      const source = randomPlan(i);
      const before = warningsOf(source);
      seen.plans++;
      for (const h of suggestTopology(source)) {
        for (const c of h.candidates) {
          seen.choices++;
          if (c.rationale.includes("connects")) seen.interior++;
          const added = checkChoice(source, before, h, c);
          if (added.length) seen.warned++;
          for (const d of added) {
            expect(d.code, source).not.toBe("W_GRID_SNAPPED");
            expect(d.code, source).not.toBe("W_DOORWAY_BLOCKED");
            // Only another door's leaf may still meet this one.
            if (d.code === "W_SWING_OBSTRUCTED") expect(d.message, source).not.toContain('"table"');
          }
        }
        // Windows are all one rank, so every clean one comes first.
        if (h.code === "W_BEDROOM_NO_WINDOW") {
          const warned = h.candidates.map((c) => c.warnings !== undefined);
          expect(warned).toEqual([...warned].sort());
        }
      }
    }
  },
);
afterAll(() => {
  if (seen.plans < 300) return; // A filtered run.
  expect(seen.choices).toBeGreaterThan(600);
  expect(seen.warned).toBeGreaterThan(50);
  expect(seen.interior).toBeGreaterThan(100);
});
