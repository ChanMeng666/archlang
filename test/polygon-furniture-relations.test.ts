/** Furniture outlines and their rectangular controls (ADR 0029 §§4–6). */
import { expect, it } from "vitest";
import { compile, describe, lint, resolvePlan } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { seatFacingAway } from "../src/lint/rules/furniture-relations.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";

function plan(body: string, frame?: number): string {
  const placed =
    frame === undefined
      ? body
      : `component kit() {
${body}
}
place kit() as u at (5000,5000) rotate ${90 * (frame % 4)}${frame >= 4 ? " mirror x" : ""}`;
  const src = `plan "Kitchen" {\n${placed}\n}`;
  expect(compile(src).errors).toEqual([]);
  return src;
}

function footprints(points: string, tiles: string): string[] {
  return [tiles, `polygon ${points}`, `polygon ${points.split(" ").reverse().join(" ")}`];
}

const sides = (src: string) => lint(src).filter((d) => d.code === "W_FURN_CLEAR_SIDES");
const frames = [0, 1, 2, 3, 4, 5, 6, 7];

const bench = "furniture bench id=b at (0,0) size 1000x1800 clear right 700 allow island within 500";
const islands = footprints(
  "(1100,0) (2300,0) (2300,1500) (1800,1500) (1800,400) (1100,400)",
  "at (1100,0) size 1200x400\nfurniture island id=j at (1800,400) size 500x1100",
);

it.each(frames)("counts only the return inside the side strip in frame %i", (frame) => {
  for (const shape of islands) {
    const src = plan(`${bench}\nfurniture island id=i ${shape}`, frame);
    expect(describe(src)!.furniture[0]!.clear!.right).toEqual({ declared: 700, measured: 700, allowed: ["u.i"] });
    expect(sides(src)).toEqual([]);
  }
});

it("gives a within edit for the clipped reach, including a return just touching the strip", () => {
  for (const shape of islands) {
    const body = `${bench}\nfurniture island id=i ${shape}`
      .replaceAll("1800,", "1700,")
      .replace("500x1100", "600x1100");
    const short = body.replace("within 500", "within 399.5");
    const src = plan(short);
    expect(describe(src)!.furniture[0]!.clear!.right!.measured).toBe(100);
    const [move, edit] = sides(src)[0]!.hints!;
    expect(move).toBe('Move "i" back 0.5 mm toward the back of "b".');
    expect(edit).toBe('On "b", change `allow island within 399.5` to `allow island within 400`.');
    const [, from, , to] = edit!.split("`");
    const fixed = plan(short.replace(from!, to!));
    expect(sides(fixed)).toEqual([]);
    const moved = short.replace(/\((1\d{3}|2300),(\d+)\)/g, (_, x, y) => `(${x},${Number(y) - 0.5})`);
    expect(sides(plan(moved))).toEqual([]);
  }
});

it("moves only as far as the part across the side strip requires, even past the foot", () => {
  for (const frame of [undefined, 1, 7]) {
    const id = frame === undefined ? "" : "u.";
    for (const edge of [1800, 1700]) {
      const piece = (y: number) =>
        footprints(
          `(1100,${y}) (2300,${y}) (2300,${y + 2000}) (${edge},${y + 2000}) (${edge},${y + 600}) (1100,${y + 600})`,
          `at (1100,${y}) size 1200x600\nfurniture island id=j at (${edge},600) size ${2300 - edge}x1400`,
        );
      const scene = (shape: string) => plan(`${bench}\nfurniture island id=i ${shape}`, frame);
      for (const [index, shape] of piece(0).entries()) {
        const hint = sides(scene(shape))[0]!.hints![0];
        expect(hint).toBe(`Move "${id}i" back 100 mm toward the back of "${id}b".`);
        expect(sides(scene(piece(-100)[index]!))).toEqual([]);
      }
    }
  }
});

it("brings the part beyond the foot back too when the strip cuts through it", () => {
  const src = (y: number) =>
    plan(`${bench}
furniture island id=i polygon (1100,${y}) (2300,${y}) (2300,${y + 2000})
  (1600,${y + 2000}) (1600,${y + 600}) (1100,${y + 600})`);
  expect(sides(src(0))[0]!.hints![0]).toBe('Move "i" back 1500 mm toward the back of "b".');
  expect(sides(src(-1499))).toHaveLength(1);
  expect(sides(src(-1500))).toEqual([]);
});

it("keeps both reaches of an outline that wraps around the back", () => {
  const body = `${bench.replace("right", "sides")}
furniture island id=i polygon (-100,-200) (1100,-200) (1100,800) (1050,800)
  (1050,-100) (-50,-100) (-50,600) (-100,600)`;
  const src = plan(body);
  expect(describe(src)!.furniture[0]!.clear!.sides!.measured).toBe(50);
  expect(sides(src)[0]!.hints).toContain('On "b", change `allow island within 500` to `allow island within 800`.');
  expect(sides(plan(body.replace("within 500", "within 800")))).toEqual([]);
});

const corner = (
  y: number,
  next: number,
) => `furniture bench id=a at (0,${y}) size 1000x1000 clear front 800 clear right 800 clear corners
furniture bench id=b at (1500,${next}) size 300x400 rotate 180 clear front 700`;
const square = (y: number) =>
  footprints(`(1500,${y}) (1800,${y}) (1800,${y + 300}) (1500,${y + 300})`, `at (1500,${y}) size 300x300`);

it.each(frames)("checks the moved outline against the next bench in frame %i", (frame) => {
  for (const shape of square(1500)) {
    const furniture = (y: number, next: number) => plan(`${corner(y, next)}\nfurniture island id=i ${shape}`, frame);
    const hint = sides(furniture(0, 2500))[0]!.hints![0]!;
    expect(hint).toMatch(/^Move "u\.a" 300 mm up (the page|in component "kit"), away from "u\.i"/);
    const moved = furniture(-300, 2500);
    expect(lint(moved).filter((d) => d.code?.startsWith("W_FURN_CLEAR"))).toEqual([]);
    expect(describe(moved)!.furniture[1]!.clear!.front!.measured).toBe(700);
    expect(sides(furniture(0, 2800))[0]!.hints![0]).toMatch(/^Move "u\.i" 300 mm down /);
  }
});

it("distinguishes a blocked move from one ending at the limit", () => {
  for (const shape of square(1800)) {
    for (const next of [2500, 2800]) {
      const src = plan(`${corner(0, next)}\nfurniture island id=i ${shape}`);
      expect(describe(src)!.furniture[1]!.clear!.front!.measured).toBe(next - 2100);
      expect(lint(src).filter((d) => d.code === "W_FURN_CLEAR_FRONT")).toHaveLength(next === 2500 ? 1 : 0);
      expect(sides(src)).toEqual([]);
    }
  }
});

it("leaves a safe move available when only the empty notch would enter the next strip", () => {
  const benches = corner(0, 2600).replace("(1500,2600)", "(1600,2600)");
  const src = (y: number) =>
    plan(`${benches}
furniture island id=i polygon (1500,${y}) (1800,${y}) (1800,${y + 100})
  (1600,${y + 100}) (1600,${y + 300}) (1500,${y + 300})`);
  expect(sides(src(1500))[0]!.hints![0]).toContain('Move "i" 300 mm down the page');
  expect(lint(src(1800)).filter((d) => d.code?.startsWith("W_FURN_CLEAR"))).toEqual([]);
});

const tables = footprints("(0,0) (1000,0) (1000,600) (0,600)", "at (0,0) size 1000x600");
const chairAt = (x: number, y: number, turn = 180) => `furniture chair at (${x},${y}) size 400x400 rotate ${turn}`;
const away = (src: string) => lint(src).filter((d) => d.code === "W_SEAT_FACING_AWAY");

it.each(frames)("excludes the edge but includes the reach in frame %i", (frame) => {
  for (const table of tables) {
    const seated = (x: number, y: number, turn: number) =>
      plan(`furniture table id=i ${table}\n${chairAt(x, y, turn)}`, frame);
    expect(away(seated(-200, 700, 180))).toHaveLength(1);
    expect(away(seated(-199.75, 700, 180))).toEqual([]);
    expect(away(seated(300, 1200, 0))).toHaveLength(1);
    expect(away(seated(300, 1200, 180))).toEqual([]);
    expect(away(seated(300, 1200.25, 0))).toEqual([]);
  }
});

it.each([
  ["(500,0) (1600.12,0) (1600.12,600) (500,600)", "at (500,0) size 1100.12x600", "(800,1200)"],
  ["(20in,0) (282in/5,0) (282in/5,24in) (20in,24in)", "at (20in,0) size 924.6x610", "(32in,47.625in)"],
])("keeps the exact ray distance at the reach for %s", (points, rectangle, seat) => {
  for (const shape of footprints(points, rectangle)) {
    const src = (turn: number) =>
      plan(`furniture table id=i ${shape}\nfurniture chair at ${seat} size 400x400 rotate ${turn}`);
    expect(away(src(180))).toEqual([]);
    expect(away(src(0))[0]!.hints![0]).toContain("add `facing i` (it turns to `rotate 180`)");
  }
});

it("retains earlier warnings and reports a skip when the turn cannot be checked", () => {
  const src = plan(`furniture table id=i ${tables[1]}
for j in 0..9 { ${chairAt(300, 1200, 0)} }`);
  const ctx = buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, [seatFacingAway]);
  const run = (left: number) => {
    const skips: string[] = [];
    const planSteps = { left };
    const warnings = seatFacingAway.check({
      ...ctx,
      building: { ...ctx.building, planSteps },
      skip: (reason) => skips.push(reason),
    });
    return { count: warnings.length, skips, left: planSteps.left };
  };
  expect(run(61)).toEqual({ count: 8, skips: ["plan-budget"], left: 31 });
  expect(run(62)).toEqual({ count: 9, skips: [], left: 0 });
});

it("includes corner contact at the reach and accepts the suggested turn", () => {
  for (const shape of tables) {
    const table = `furniture table id=i ${shape}\n`;
    expect(away(plan(table + chairAt(1600, 1200)))).toHaveLength(1);
    const src = plan(table + chairAt(300, 1200, 0));
    const hint = away(src)[0]!.hints![0]!;
    expect(hint).toContain("add `facing i` (it turns to `rotate 180`)");
    for (const clause of ["facing i", "rotate 180"]) {
      expect(away(plan(table + chairAt(300, 1200, 0).replace("rotate 0", clause)))).toEqual([]);
    }
  }
});

it("follows a notch edge until the ray enters the other arm", () => {
  for (const table of footprints(
    "(0,0) (1000,0) (1000,400) (400,400) (400,1000) (0,1000)",
    "at (0,0) size 1000x400\nfurniture table id=j at (0,400) size 400x600",
  )) {
    const seated = (y: number) => plan(`furniture table id=i ${table}\n${chairAt(200, y)}`);
    expect(away(seated(1000))).toEqual([]);
    const missed = away(seated(1000.25));
    expect(missed).toHaveLength(1);
    expect(missed[0]!.hints![0]).toMatch(/^Move /);
  }
});

it("distinguishes entering a vertex from grazing one on an oblique edge", () => {
  for (const points of ["(0,300) (500,0) (1000,300) (500,600)", "(500,600) (1000,300) (500,0) (0,300)"]) {
    const seated = (x: number, y: number) => plan(`furniture table polygon ${points}\n${chairAt(x, y)}`);
    expect(away(seated(-200, 700))).toHaveLength(1);
    expect(away(seated(300, 1200))).toEqual([]);
    expect(away(seated(100, 1080))).toEqual([]);
    expect(away(seated(100, 1080.25))).toHaveLength(1);
  }
});

it("uses the configured reach for both distance and entry", () => {
  for (const table of tables) {
    const seat = (turn: number, reach: number | null) =>
      lint(plan(`furniture table id=i ${table}\n${chairAt(300, 850.5, turn)}`), {
        ruleset: { seatTableReachMm: reach },
      }).filter((d) => d.code === "W_SEAT_FACING_AWAY");
    expect(seat(0, 250.5)).toHaveLength(1);
    expect(seat(180, 250.5)).toEqual([]);
    expect(seat(0, 250)).toEqual([]);
    expect(seat(0, null)).toEqual([]);
  }
});
