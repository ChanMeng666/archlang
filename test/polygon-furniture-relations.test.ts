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
