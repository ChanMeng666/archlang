/** Furniture outlines and their rectangular controls (ADR 0029 §§4–6). */
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";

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
