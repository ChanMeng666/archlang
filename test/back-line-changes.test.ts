/**
 * What `impact` and `diff` say of a worktop that turns a corner when its depth or its back line changes (RM9.1131).
 */
import { describe, expect, it } from "vitest";
import { impact } from "../src/index.js";

const plan = (piece: string): string => `plan "K" {
  units mm grid 0
  wall exterior thickness 200 { (0,0) (8000,0) (8000,7000) (0,7000) close }
  room id=k at (0,0) size 8000x7000 label "Kitchen"
  ${piece}
}`;
const L = "(100,2700) (100,100) (3700,100)";
const worktop = (line: string, rest: string): string => `furniture worktop id=t back ${line} ${rest}`;
/** The change and the words of the piece's row, or nothing. */
const row = (was: string, is: string): string => {
  const report = impact(plan(was), plan(is));
  expect(report.ok, JSON.stringify(report.diagnostics)).toBe(true);
  const rows = report.changed.filter((c) => c.kind === "furniture");
  expect(rows.length).toBeLessThan(2);
  return rows.map((r) => `${r.change}: ${r.detail}`).join();
};
const FACING = "facing down, right depth";

describe("a worktop round a corner, before and after an edit", () => {
  it.each([
    ["depth 600", "depth 650", `changed: back line ${FACING} 600 mm → ${FACING} 650 mm`],
    ["depth 600", "depth 600.5", `changed: back line ${FACING} 600 mm → ${FACING} 600.5 mm`],
    [
      'depth 600 label "a"',
      'depth 650 label "b"',
      `changed: back line ${FACING} 600 mm → ${FACING} 650 mm; its other fields changed`,
    ],
    [
      "depth 600 clear front 900",
      "depth 650 clear front 800",
      `changed: clear front 900 mm → 800 mm; back line ${FACING} 600 mm → ${FACING} 650 mm`,
    ],
  ])("%s → %s", (was, is, said) => {
    expect(row(worktop(L, was), worktop(L, is))).toBe(said);
  });

  it.each([
    [
      "an end that moved",
      "(100,2700) (100,100) (4100,100)",
      "resized: resized (3600 mm × 2600 mm → 4000 mm × 2600 mm); back line point (3700,100) → (4100,100)",
    ],
    [
      "both ends of one segment",
      "(100,2700) (100,300) (3700,300)",
      "resized: resized (3600 mm × 2600 mm → 3600 mm × 2400 mm); back line points (100,100) → (100,300), (3700,100) → (3700,300)",
    ],
    ["the whole line, which the row gives", "(300,2700) (300,100) (3900,100)", "moved: moved 200 mm right"],
    [
      "one segment more",
      "(100,2700) (100,100) (3700,100) (3700,2700)",
      `changed: back line ${FACING} 600 mm → facing down, left, right depth 600 mm, points (100,2700) (100,100) (3700,100) → (100,2700) (100,100) (3700,100) (3700,2700)`,
    ],
  ])("%s", (_, line, said) => {
    expect(row(worktop(L, "depth 600"), worktop(line, "depth 600"))).toBe(said);
  });

  it("gives the depth beside a move and a new size", () => {
    expect(row(worktop(L, "depth 600"), worktop("(300,2700) (300,100) (3900,100)", "depth 650"))).toBe(
      `moved: moved 200 mm right; back line ${FACING} 600 mm → ${FACING} 650 mm`,
    );
    expect(row(worktop(L, "depth 600"), worktop("(100,2700) (100,100) (4100,100)", "depth 650"))).toBe(
      `resized: resized (3600 mm × 2600 mm → 4000 mm × 2600 mm); back line ${FACING} 600 mm → ${FACING} 650 mm, point (3700,100) → (4100,100)`,
    );
  });

  it("names a bend that moved inside the same box", () => {
    const steps = (x: number): string => `(0,3000) (${x},3000) (${x},1000) (6000,1000)`;
    expect(row(worktop(steps(2000), "depth 600"), worktop(steps(2500), "depth 600"))).toBe(
      "changed: back line points (2000,3000) → (2500,3000), (2000,1000) → (2500,1000)",
    );
  });

  it("knows the line from either end, and says nothing of the same piece", () => {
    const back = (line: string): string => line.split(" ").reverse().join(" ");
    expect(row(worktop(L, "depth 600"), worktop(back(L), "depth 600 side right"))).toBe("");
    expect(row(worktop(L, "depth 600"), worktop(back("(100,2700) (100,100) (4100,100)"), "depth 600 side right"))).toBe(
      "resized: resized (3600 mm × 2600 mm → 4000 mm × 2600 mm); back line point (3700,100) → (4100,100)",
    );
  });

  it("reads the line where a turned and mirrored component puts it", () => {
    const placed = (depth: number): string =>
      `component run() { furniture worktop back ${L} depth ${depth} }\n  place run() as r at (5000,500) rotate 90 mirror x`;
    expect(row(placed(600), placed(650))).toMatch(
      /^changed: back line facing .+ depth 600 mm → facing .+ depth 650 mm$/,
    );
  });

  it("leaves a straight piece's row as it was", () => {
    expect(row(worktop("(100,100) (3700,100)", "depth 600"), worktop("(100,100) (4100,100)", "depth 650"))).toBe(
      "resized: resized (3600 mm × 600 mm → 4000 mm × 650 mm)",
    );
  });
});
