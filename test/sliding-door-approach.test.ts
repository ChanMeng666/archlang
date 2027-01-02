/**
 * The clear floor before a sliding door is read on the part that opens (RM9.1103): `W_DOORWAY_BLOCKED` and
 * `W_EXIT_APPROACH_BLOCKED` measured the whole doorway, so a sofa before the fixed glass was in the way, and one across
 * the half that opens was not.
 *
 * The oracle is another door: a `pocket` door exactly as wide as the part that opens, standing there. Its doorway is
 * whole, so the older reading of it is right.
 */

import { expect, it } from "vitest";
import { compile, describe, lint, repair, resolvePlan } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { slideUnwritten } from "../src/lint/rules/doors.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";

const CODES = ["W_DOORWAY_BLOCKED", "W_EXIT_APPROACH_BLOCKED"];
const FRAMES = ["", " rotate 90", " rotate 180", " rotate 270", " mirror x", " mirror y", " rotate 90 mirror x"];

/** A 9 m hall with one door from outside in its top wall, drawn as a component and placed in `frame`. */
const hall = (door: string, piece: string, frame = "", reversed = false): string => `plan "P" {
  component hall() {
    wall id=w exterior thickness 200 { ${reversed ? "(9000,0) (0,0) (0,6000) (9000,6000)" : "(0,0) (9000,0) (9000,6000) (0,6000)"} close }
    room id=r at (0,0) size 9000x6000 label "Hall" uses entry
    door id=d ${door}
    ${piece}
  }
  place hall() as u at (0,0)${frame}
}`;
/** `[x, width]` of the door written, and of the part of it that opens. */
const pocket = (x: number, w: number): string => `pocket at (${x},0) width ${w} wall w`;

const warnings = (src: string) => {
  expect(compile(src).errors, src).toEqual([]);
  return lint(src).filter((d) => CODES.includes(d.code ?? ""));
};
/** The codes, and every millimetre figure but the door's own width. */
const verdict = (src: string): string[] =>
  warnings(src).map((d) => {
    const mm = [...d.message.matchAll(/(\d+) mm/g)].map((m) => m[1]);
    // "… N mm inside …, leaves S mm of its W mm width clear" or "… S mm clear of the W mm that opens".
    return `${d.code} ${mm.join(" ")}`;
  });

const DOORS: [name: string, door: string, opens: [number, number], reversed: boolean][] = [
  ["both", "glazed_sliding at (4500,0) width 5000 wall w slide both", [4500, 2500], false],
  ["both, narrower", "glazed_sliding at (4500,0) width 2700 wall w slide both", [4500, 1350], false],
  // The wall runs left to right, so a panel that slides left opens the right half.
  ["glazed, left unwritten", "glazed_sliding at (4500,0) width 3000 wall w", [5250, 1500], false],
  ["sliding left", "sliding at (4500,0) width 3000 wall w slide left", [5250, 1500], false],
  ["sliding right", "sliding at (4500,0) width 1800 wall w slide right", [4050, 900], false],
  ["sliding right, wall drawn the other way", "sliding at (4500,0) width 1800 wall w slide right", [4950, 900], true],
];

it.each(DOORS)("%s: as a pocket door where it opens, at each turn and mirrored", (_name, door, [x, w], reversed) => {
  let blocked = 0;
  let clear = 0;
  for (const [i, left] of [2050, 2700, 3300, 3850, 4350, 5000, 5750].entries()) {
    const frame = FRAMES[i % FRAMES.length]!;
    // In the landing, and past it: on the edges of both too.
    for (const y of [399, 400, 1013, 1014]) {
      const sofa = `furniture sofa at (${left},${y}) size ${i % 2 ? 1400 : 900}x800`;
      const got = verdict(hall(door, sofa, frame, reversed));
      expect(got, `${frame} ${sofa}`).toEqual(verdict(hall(pocket(x, w), sofa, frame, reversed)));
      if (got.length > 0) blocked++;
      else clear++;
    }
  }
  expect(blocked).toBeGreaterThan(3);
  expect(clear).toBeGreaterThan(8);
});

it("the card's three plans", () => {
  const both = (w: number) => `glazed_sliding at (4500,0) width ${w} wall w slide both`;
  // Before a fixed panel, 200 mm off the wall: the way through is clear.
  expect(warnings(hall(both(5000), "furniture sofa at (2000,300) size 1200x800"))).toEqual([]);
  // Across the middle, with both fixed panels clear.
  expect(warnings(hall(both(5000), "furniture sofa at (3250,500) size 2500x800"))[0]!.message).toContain(
    "leaves 0 mm clear of the 2500 mm that opens: a way out needs 914 mm of clear floor in front of it, 1200 mm wide.",
  );
  // Only the left 1000 mm of 2700 is clear.
  expect(warnings(hall(both(2700), "furniture sofa at (4150,500) size 2000x800"))[0]!.message).toContain(
    "leaves 325 mm clear of the 1350 mm that opens",
  );
});

it("moved as the hint says, the warning goes, and the doorway facts agree", () => {
  const door = "glazed_sliding at (4500,0) width 1800 wall w slide right";
  const at = (y: number, x = 3700) => hall(door, `furniture sofa at (${x},${y}) size 1400x800`);
  const [exit] = warnings(at(500));
  expect(exit!.code).toBe("W_EXIT_APPROACH_BLOCKED");
  expect(exit!.message).toContain("as wide as the part that opens");
  const by = Number(/Move "sofa" (\d+) mm/.exec(exit!.hints![0]!)![1]);
  expect(warnings(at(500 + by))).toEqual([]);
  expect(exit!.hints![0]).toContain("clear of the part of the door that opens");
  expect(warnings(at(500, 4500))).toEqual([]);
  const facts = (src: string) =>
    describe(src, { facts: ["clearances"] }).clearances!.doorways.find((d) => d.id === "u.d")!.approach!.blocked_by;
  expect(facts(at(200))).toMatchObject({ clear_mm: 100 });
  expect(facts(at(200, 4500))).toBeNull();
  // `repair` moves the sofa that is in the way and leaves the one before the fixed glass.
  const flat = (x: number) => `plan "P" {
    wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    room id=r at (0,0) size 9000x6000 label "Hall" uses entry
    door ${door}
    furniture sofa at (${x},200) size 1400x800
  }`;
  expect(warnings(flat(3700))).toHaveLength(1);
  expect(warnings(repair(flat(3700)).source)).toEqual([]);
  expect(repair(flat(4500)).changes).toEqual([]);
});

it("on both storeys, in feet, and inside the building", () => {
  const rooms = (door: string, sofa: string) => `
      wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,8000) (0,8000) close }
      wall id=m partition thickness 100 { (0,4000) (9000,4000) }
      room id=a at (0,0) size 9000x4000 label "Hall" uses entry
      room id=b at (0,4000) size 9000x4000 label "Study"
      ${door}
      ${sofa}`;
  // The inner door opens on its left half (x from 3000 to 4500), on both faces of the wall.
  const inner = "door id=d glazed_sliding at (4500,4000) width 3000 wall m slide right";
  const storeys = (x: number) => `plan "P" {
    level 1 "G" { ${rooms(inner, `furniture sofa at (${x},4150) size 1400x800`)} }
    level 2 "1" { ${rooms(inner, `furniture sofa at (${x},3050) size 1400x800`)} }
  }`;
  expect(warnings(storeys(3050)).map((d) => d.code)).toEqual([CODES[0], CODES[0]]);
  expect(warnings(storeys(4550))).toEqual([]);

  const feet = (x: string) => `plan "F" {
    wall id=w exterior thickness 8in { (0ft,0ft) (30ft,0ft) (30ft,20ft) (0ft,20ft) close }
    room id=r at (0ft,0ft) size 30ftx20ft label "Hall" uses entry
    door sliding at (15ft,0ft) width 10ft wall w slide right
    furniture sofa at (${x},1ft) size 4ftx3ft
  }`;
  expect(warnings(feet("10ft6in")).map((d) => d.code)).toEqual([CODES[0]]);
  expect(warnings(feet("15ft6in"))).toEqual([]);
});

it("a door whose opening half is covered has no way out, whatever is clear before its glass", () => {
  // The panel slides left, so x from 4500 to 5500 opens, and the sofa covers it. 1000 mm of glass stands clear.
  const [d] = warnings(hall("sliding at (4500,0) width 2000 wall w", "furniture sofa at (4500,600) size 2000x800"));
  expect(d!.message).toContain("leaves 0 mm clear of the 1000 mm that opens");
  expect(warnings(hall("sliding at (4500,0) width 2000 wall w", "furniture sofa at (2500,600) size 2000x800"))).toEqual(
    [],
  );
});

it("behind a column: the facts and the warning read the same half", () => {
  const read = (x: number) => {
    const src = hall("sliding at (4500,0) width 1800 wall w slide right", `column at (${x},101) size 900x300`);
    const row = describe(src, { facts: ["clearances"] }).clearances!.doorways.find((d) => d.id === "u.d")!;
    return [warnings(src).map((d) => d.code), row.clear_width_mm];
  };
  // The left half opens: x from 3600 to 4500.
  expect(read(3600)).toEqual([[CODES[0]], 0]);
  expect(read(4500)).toEqual([[], 840]);
  const [d] = warnings(hall("sliding at (4500,0) width 1800 wall w slide right", "column at (3600,101) size 900x300"));
  expect(d!.hints!.join(" ")).toContain("is 0 mm of the 900 mm that opens");
});

it("in a slanting wall it goes unmeasured as any door does, and a curved wall takes none", () => {
  const slanted = `plan "P" {
    wall id=w exterior thickness 200 { (0,0) (8000,3000) (8000,9000) (0,9000) close }
    room id=r polygon (0,0) (8000,3000) (8000,9000) (0,9000) label "Hall" uses entry
    door id=d sliding at (4000,1500) width 2000 wall w
    furniture sofa at (3900,2200) size 1400x800
  }`;
  expect(warnings(slanted)).toEqual([]);
  expect(describe(slanted, { facts: ["clearances"] }).clearances!.doorways[0]).toMatchObject({ unmeasured: "host" });

  // A curved wall takes no sliding door, so neither warning has one to read there.
  const curved = `plan "P" {
    wall id=w exterior thickness 200 { (0,0) arc (20000,0) radius 60000 (20000,9000) (0,9000) close }
    door id=d sliding on w at 10000 width 2000
  }`;
  expect(compile(curved).diagnostics.map((d) => d.code)).toContain("E_DOOR_KIND_CURVED");
});

const NOTE = "The door writes no `slide`, so the half that opens is the one drawn by default.";
const OFFER = `${NOTE} If it is the other half, write \`slide right\`.`;
const slides = (d: { hints?: string[] }) => d.hints!.filter((h) => h.includes("`slide"));

it.each(["sliding", "glazed_sliding"])(
  "a %s door that writes no `slide` is told so, and offered `slide right` only where that clears the warning",
  (kind) => {
    let offered = 0;
    let kept = 0;
    for (const [i, frame] of (kind === "sliding" ? FRAMES.slice(0, 4) : FRAMES.slice(4)).entries())
      for (const y of [200, 600])
        for (const [x, w] of [
          [4600, 1200],
          [4300, 1500],
          [3300, 2400],
        ]) {
          // biome-ignore format: a table
          const sofa = `furniture sofa at (${x},${y}) size ${w}x800`;
          const plan = (slide: string) => hall(`${kind} at (4500,0) width 3000 wall w${slide}`, sofa, frame, i % 2 > 0);
          const found = warnings(plan(""));
          const [left, right] = [" slide left", " slide right"].map((word) => warnings(plan(word)));
          // Written out, the default reads the same and the line goes: the word is then the author's.
          expect(left!.map((d) => d.message)).toEqual(found.map((d) => d.message));
          expect([...left!, ...right!].flatMap(slides)).toEqual([]);
          if (found.length === 0) continue;
          const clears = right!.length === 0;
          expect(slides(found[0]!), plan("")).toEqual([clears ? OFFER : NOTE]);
          if (clears) offered++;
          else kept++;
        }
    expect(offered).toBeGreaterThan(2);
    expect(kept).toBeGreaterThan(2);
  },
);

it("offers the word for every door of a statement or for none, and asks no exit's depth of a balcony door", () => {
  // One statement that draws two doors is offered the word only where it clears them both.
  const loop = (second: string) => `plan "P" {
    wall id=w exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }
    room id=r at (0,0) size 12000x6000 label "Hall" uses entry
    for i in 0..2 { door sliding at (3000 + i * 6000,0) width 3000 wall w }
    furniture sofa at (3100,200) size 1200x800
    ${second}
  }`;
  expect(warnings(loop("")).flatMap(slides)).toEqual([OFFER]);
  expect(warnings(loop("furniture sofa at (9100,200) size 1200x800")).flatMap(slides)).toEqual([OFFER, OFFER]);
  expect(warnings(loop("furniture sofa at (7600,200) size 1200x800")).flatMap(slides)).toEqual([NOTE]);
  // A door onto a balcony is no exit: the deeper floor of one is not asked of it.
  const sofas = "furniture sofa at (4600,200) size 1200x800\n    furniture sofa at (3050,600) size 1200x800";
  const balcony = (out: string) => `plan "P" {
    wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    room id=r at (0,0) size 9000x6000 label "Hall" uses entry
    door at (1500,6000) width 900 wall w
    door sliding at (4500,0) width 3000 wall w
    ${sofas}
    ${out}
  }`;
  expect(warnings(balcony("")).flatMap(slides)).toEqual([NOTE]);
  const onto = balcony("outdoor balcony at (2500,-1600) size 4000x1500 rail top left right");
  expect(warnings(onto).flatMap(slides)).toEqual([OFFER]);
  expect(warnings(onto.replace("door sliding at (4500,0) width 3000 wall w", "$& slide right"))).toEqual([]);
  // And behind a column.
  const [column] = warnings(hall("sliding at (4500,0) width 1800 wall w", "column at (4600,101) size 700x300"));
  expect(slides(column!)).toEqual([OFFER]);
});

it("counts what the offer reads: short of steps the line stays and the offer is left out", () => {
  const src = hall("sliding at (4500,0) width 3000 wall w", "furniture sofa at (4600,200) size 1200x800");
  const read = (left: number) => {
    const skips: string[] = [];
    const planSteps = { left };
    const base = buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, LINT_RULES);
    const ctx = { ...base, building: { ...base.building, planSteps }, skip: (r: string) => skips.push(r) };
    const door = ctx.doors.find((d) => d.doorKind === "sliding")!;
    const sofa = ctx.furniture[0]!;
    // The same sofa written many times over: more reads than a storey has free.
    const many = { ...ctx, furniture: Array.from({ length: 4000 }, () => sofa) };
    return { line: slideUnwritten(many, door), skips, spent: left - planSteps.left };
  };
  expect(read(0)).toEqual({ line: [NOTE], skips: ["hint-budget"], spent: 0 });
  const full = read(5000);
  expect(full).toMatchObject({ line: [OFFER], skips: [] });
  expect(full.spent).toBeGreaterThan(0);
});
