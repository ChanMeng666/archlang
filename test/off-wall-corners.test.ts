/** RM9.682: compare against hand-measured runs, and put every proposed statement back. */
import { describe, expect, it } from "vitest";
import { applyFixes, compile, describe as describePlan, lint, resolvePlan } from "../src/index.js";

const corner = "The nearest point is a wall corner. Move along one wall segment.";
const ring = "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
const sides = [
  "wall id=north exterior thickness 200 { (0,0) (6000,0) }",
  "wall id=east exterior thickness 200 { (6000,0) (6000,4000) }",
  "wall id=south exterior thickness 200 { (6000,4000) (0,4000) }",
  "wall id=west exterior thickness 200 { (0,4000) (0,0) }",
];
const plan = (...lines: string[]) => ['plan "P" {', "let W = 900", ...lines, "}"].join("\n");

function warning(src: string, kind: string) {
  const ds = compile(src, { noCache: true }).diagnostics;
  expect(
    ds.map((d) => d.code),
    src,
  ).toEqual([`W_${kind.toUpperCase()}_OFF_WALL`]);
  expect(describePlan(src).diagnostics).toEqual(ds);
  return ds[0]!;
}

function clean(src: string) {
  for (const text of [src, src.replace("W = 900", "W = 800")]) {
    expect(compile(text, { noCache: true }).diagnostics, text).toEqual([]);
    expect(lint(text), text).toEqual([]);
  }
}

function paste(src: string, kind: string, where: string, review: boolean) {
  const d = warning(src, kind);
  expect(d.hints).toBeUndefined();
  expect(d.fixes).toHaveLength(1);
  expect(d.fixes![0]!.applicability).toBe(review ? "maybe-incorrect" : "machine-applicable");
  const { output, applied } = applyFixes(src, d.fixes!, { maxApplicability: "maybe-incorrect" });
  expect(applied).toHaveLength(1);
  expect(output).toContain(`${kind} on ${where} width W`);
  clean(output);
  return output;
}

describe.each(["door", "window", "opening"])("off-wall %s", (kind) => {
  for (const frame of ["", "rotate 90", "mirror x"]) {
    const point = (x: number, y: number) => (frame === "rotate 90" ? `(${-y},${x})` : `(${frame ? -x : x},${y})`);
    const placed = (walls: string[], reverse: boolean, x: number, y: number, ref = "") =>
      plan(
        "component shell() {",
        ...(reverse ? [...walls].reverse() : walls),
        "}",
        `place shell() as s at (0,0) ${frame}`,
        `${kind} at ${point(x, y)} width W${ref}`,
      );

    it(`prefers the named turn at equal distance in either order (${frame || "original"})`, () => {
      // Both distances are 500 mm. The other wall has a clear midpoint and sorts first by id.
      const other = "wall id=a exterior thickness 200 { (-3000,-1000) (3000,-1000) }";
      for (const reverse of [false, true]) {
        for (const path of [ring, ring.replace("(6000,4000)", "arc (6000,4000) radius 2500 cw")]) {
          for (const wall of [path, path.replace("close", "(0,0)")]) {
            const src = placed([wall, other], reverse, 0, -500, " wall s.w");
            const d = warning(src, kind);
            expect(d.hints).toEqual([corner]);
            expect(d.fixes).toBeUndefined();
            const note = d.relatedSpans![0]!;
            expect(note.message).toBe('nearest wall "s.w" is here');
            expect(src.slice(note.span.start, note.span.end)).toContain("wall id=w");
            clean(src.replace(`at ${point(0, -500)}`, `at ${point(3000, 0)}`));
          }
        }
      }
    });

    it(`checks both sides of a corner made of separate walls (${frame || "original"})`, () => {
      for (const reverse of [false, true]) {
        const at = (x: number, y: number, ref = "") => placed(sides, reverse, x, y, ref);
        const outside = warning(at(-500, -500), kind);
        expect(outside.hints).toEqual([corner]);
        expect(outside.fixes).toBeUndefined();
        // A 450 mm half-width plus 100 mm to the face and 100 mm of clear wall.
        const blocked = warning(at(649, 649), kind);
        expect(blocked.fixes).toBeUndefined();
        expect(blocked.hints).toEqual([expect.stringContaining("at the projected position")]);
        // 650/6000 rounds down to 10.833%, so the proposal must use millimetres.
        paste(at(650, 650), kind, "s.north at 650", true);
        paste(at(3000, 2000), kind, "s.north at 50%", true);
        paste(at(3000, 2000, " wall s.south"), kind, "s.south at 50%", false);
      }
    });
  }

  it("measures a percentage over the perimeter and keeps a collinear seam continuous", () => {
    const seam = ring.replace("(0,0)", "(3000,0)").replace("close", "(0,0) close");
    for (const close of ["close", "(0,0)"]) {
      const src = plan(ring.replace("close", close), `${kind} at (3000,-500) width W wall exterior`);
      // 3000 mm along the first side of a 20000 mm ring. Naming the category alone did not move it.
      paste(src, kind, "w at 15%", false);
      paste(
        plan(seam.replace("close", close === "close" ? close : "(3000,0)"), `${kind} at (3000,-500) width W`),
        kind,
        "w at 0%",
        false,
      );
    }
    const open = warning(plan(ring.replace("close", "(0,1)"), `${kind} at (-500,-500) width W`), kind);
    expect(open.hints).toEqual(["Too little clear wall. Reduce the width or move it."]);
    expect(open.fixes).toBeUndefined();
  });
});

it("breaks a tie by geometry before positional wall ids", () => {
  const top = sides[0]!.replace("id=north ", "");
  const bottom = sides[2]!.replace("id=south ", "");
  for (const reverse of [false, true]) {
    const src = plan(...(reverse ? [bottom, top] : [top, bottom]), "window at (3000,2000) width W");
    const output = paste(src, "window", `exterior_${reverse ? 2 : 1} at 50%`, true);
    const win = resolvePlan(output).ir!.elements.find((e) => e.kind === "window");
    expect(win?.at).toEqual({ x: 3000, y: 0 });
  }
});
