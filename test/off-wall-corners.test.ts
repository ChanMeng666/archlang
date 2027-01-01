/** RM9.682: compare against hand-measured runs, and put every proposed statement back. */
import { describe, expect, it } from "vitest";
import { applyFixes, compile, describe as describePlan, lint, resolvePlan } from "../src/index.js";
import { stepsOf } from "../src/ir/side-tables.js";
import { named } from "./helpers/off-wall.js";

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

/** `review` false: applied unasked once the statement names its wall, and for review until then (RM9.915). */
function paste(from: string, kind: string, where: string, review: boolean) {
  const src = review ? from : named(from, warning(from, kind));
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

const reduce = "Too little clear wall. Reduce the width or move it.";

it("only suggests moving along a run that has room for the opening", () => {
  const square = "wall id=w exterior thickness 100 { (0,0) (800,0) (800,800) (0,800) close }";
  for (const wall of [square, square.replace("close", "(0,0)")]) {
    const d = warning(plan(wall, "opening at (400,400) width W"), "opening");
    expect(d.fixes).toBeUndefined();
    expect(d.hints).toEqual([reduce]);
    clean(plan(wall, "opening at (400,0) width W / 2"));
  }
});

it("ignores demolished junctions at both tied midpoints and a demolished corner leg", () => {
  const demolished = (x: number, y: number, end: number) =>
    `wall partition thickness 100 status demolish { (${x},${y}) (${x},${end}) }`;
  const walls = [sides[0]!, sides[2]!, demolished(3000, 0, 1500), demolished(3000, 4000, 2500)];
  for (const order of [walls, [...walls].reverse()]) {
    const src = plan(...order, "door at (3000,2000) width W");
    const ds = compile(src, { noCache: true }).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["W_DOOR_OFF_WALL", "E_OPENING_ON_DEMOLISHED_WALL"]);
    expect(ds[0]!.hints).toBeUndefined();
    const { output, applied } = applyFixes(src, ds[0]!.fixes!, { maxApplicability: "maybe-incorrect" });
    expect(applied).toHaveLength(1);
    expect(output).toContain("door on north at 50% width W");
    clean(output);
  }
  const leg = plan(sides[0]!, demolished(0, 0, 1500), "door at (-500,-500) width W");
  expect(warning(leg, "door").hints).toEqual([reduce]);
  clean(leg.replace("(-500,-500)", "(3000,0)"));
});

it("uses decimal distance for both the note and the edit across translations and reorderings", () => {
  for (const [top, mid, bottom] of [
    [100, 600, 1100],
    [100.1, 600.1, 1100.1],
    [-100.1, -600.1, -1100.1],
  ] as const) {
    const a = `wall id=a exterior thickness 100 { (0,${top}) (6000,${top}) }`;
    const b = `wall exterior thickness 100 { (0,${bottom}) (6000,${bottom}) }`;
    for (const walls of [
      [a, b],
      [b, a],
    ]) {
      for (const ref of ["", " wall a"]) {
        const src = plan(...walls, `window at (3000,${mid}) width W${ref}`);
        expect(warning(src, "window").relatedSpans![0]!.message).toBe('nearest wall "a" is here');
        paste(src, "window", "a at 50%", !ref);
      }
    }
  }
  // A real difference smaller than a millionth still wins, even over the reference in the note.
  for (const ref of ["", " wall a"]) {
    const src = plan(
      "wall id=a exterior thickness 100 { (0,100.1) (6000,100.1) }",
      "wall exterior thickness 100 { (0,1100.1) (6000,1100.1) }",
      `window at (3000,600.10000001) width W${ref}`,
    );
    expect(warning(src, "window").relatedSpans![0]!.message).toBe('nearest wall "exterior_2" is here');
    paste(src, "window", ref ? "a at 50%" : "exterior_2 at 50%", !!ref);
  }
});

it("orders oblique walls by millionths of a millimetre for the note and the edit", () => {
  const a = "wall id=a exterior thickness 100 { (0,0) (6000,6000) }";
  const b = "wall id=b exterior thickness 100 { (0,2000) (6000,8000) }";
  // The distances are (1000 ± offset) / sqrt(2). At the first offset both round to 707.106781.
  for (const walls of [
    [a, b],
    [b, a],
  ]) {
    for (const [y, id, pct] of [
      ["4000.00000001", "a", "58.333"],
      ["4000.000001", "b", "41.667"],
    ] as const) {
      const src = plan(...walls, `window at (3000,${y}) width W`);
      expect(warning(src, "window").relatedSpans![0]!.message).toBe(`nearest wall "${id}" is here`);
      paste(src, "window", `${id} at ${pct}%`, id === "a");
    }
  }
});

it("compares oblique millionths and exact axis distances in the same units", () => {
  // The sloping wall's midpoint (3300,1900) is 500 mm away by the 3-4-5 triangle.
  const a = "wall id=a exterior thickness 100 { (0,1000) (6000,1000) }";
  const b = "wall id=b exterior thickness 100 { (1300,3400) (5300,400) }";
  for (const walls of [
    [a, b],
    [b, a],
  ]) {
    for (const [y, id] of [
      ["1500", "a"],
      ["1500.000001", "b"],
    ] as const) {
      const src = plan(...walls, `window at (3000,${y}) width W`);
      expect(warning(src, "window").relatedSpans![0]!.message).toBe(`nearest wall "${id}" is here`);
      paste(src, "window", `${id} at 50%`, id === "a");
    }
  }
});

it("recognises a decimal oblique turn from either direction at either end of the segment", () => {
  const points = ["(2000,1100.1)", "(3000,2100.1)", "(2000,3100.1)", "(1000,2100.1)"];
  for (const path of [points, [...points].reverse()]) {
    for (const close of ["close", path[0]!]) {
      const wall = `wall id=w exterior thickness 100 { ${path.join(" ")} ${close} }`;
      const src = plan(wall, "door at (2500,600.1) width W");
      const d = warning(src, "door");
      expect(d.hints).toEqual([corner]);
      expect(d.fixes).toBeUndefined();
      clean(src.replace("(2500,600.1)", "(2500,1600.1)"));
    }
  }
});

it("prefers a writable wall to a derived wall for a computed position", () => {
  const derive = "walls from rooms exterior 200 partition 100";
  const explicit = "wall partition thickness 200 { (0,1000) (6000,1000) }";
  for (const walls of [
    [derive, explicit],
    [explicit, derive],
  ]) {
    const src = plan(
      "room id=a at (0,0) size 6000x4000",
      ...walls,
      "door at (3000,4000) width 900",
      "window at (W+2100,500) width W",
    );
    const d = warning(src, "window");
    expect(d.relatedSpans![0]!.message).toBe('nearest wall "partition_1" is here');
    expect(d.hints).toEqual([expect.stringContaining("position of this window is computed")]);
    expect(d.fixes).toBeUndefined();
    clean(src.replace("at (W+2100,500)", "on partition_1 at 50%"));
    paste(src.replace("W+2100", "3000"), "window", "partition_1 at 50%", true);
  }
});

const rows = (length: number) =>
  Array.from({ length }, (_, i) => `wall id=w${i} exterior thickness 100 { (0,${i * 2000}) (6000,${i * 2000}) }`);

it("keeps shared notes and hints without spending the later edit's allowance", () => {
  const src = plan(...rows(300), "for i in 0..60 { window at (3000,-500) width W }", "window at (3000,598500) width W");
  const ds = compile(src, { noCache: true }).diagnostics;
  expect(ds.map((d) => d.code)).toEqual(Array(61).fill("W_WINDOW_OFF_WALL"));
  for (const d of ds.slice(0, 60)) {
    expect(d.relatedSpans![0]!.message).toBe('nearest wall "w0" is here');
    expect(d.hints).toEqual([expect.stringContaining("more than one window")]);
    expect(d.fixes).toBeUndefined();
  }
  expect(ds[60]!.fixes?.[0]?.edits[0]?.newText).toContain("window on w299 at 50% width W");
});

it("keeps nearest spans and shared and computed hints on a later storey after exhausting advice", () => {
  // With 300 walls, 600 vertices and 360 elements the first 47 edits cost 5306 each (86 of it to scan the wall ends, listed once for 86).
  // The 13 remaining attempts each spend 300 on the wall scan. Under 1000 steps remain.
  const windows = Array.from({ length: 60 }, (_, i) => `window at (3000,${2000 * i - 500}) width W`);
  const src = plan(
    "level 1 {",
    ...rows(300),
    ...windows,
    "}",
    "level 2 {",
    ...rows(1000),
    "window at (W+2100,-500) width W",
    "for i in 0..2 { window at (3000,-500) width W }",
    "window at (3000,1998500) width W",
    "}",
  );
  const ds = compile(src, { noCache: true }).diagnostics;
  expect(ds.map((d) => d.code)).toEqual(Array(64).fill("W_WINDOW_OFF_WALL"));
  expect(ds.filter((d) => d.fixes)).toHaveLength(47);
  expect(ds[59]!.fixes).toBeUndefined();
  expect(ds[63]!.fixes).toBeUndefined();
  for (const [i, d] of ds.entries()) {
    const row = i < 60 ? i : i === 63 ? 999 : 0;
    expect(d.relatedSpans![0]!.message).toBe(`nearest wall "w${row}" is here`);
  }
  expect(ds[60]!.hints).toEqual([expect.stringContaining("position of this window is computed")]);
  for (const d of ds.slice(61, 63)) expect(d.hints).toEqual([expect.stringContaining("more than one window")]);
});

// No attempt to edit a rejected coordinate may pre-empt the range error.
it("reports out-of-range coordinates even when two oblique distances would overflow in millionths", () => {
  const far = "1" + "0".repeat(304);
  const a = "wall id=a exterior thickness 100 { (0,0) (6000,6000) }";
  const b = "wall id=b exterior thickness 100 { (0,2000) (6000,8000) }";
  for (const walls of [
    [a, b],
    [b, a],
  ]) {
    for (const at of [`(${far},0)`, `(0,${far})`, `(-${far},0)`]) {
      const src = plan(...walls, `door at ${at} width W`);
      expect(compile(src, { noCache: true }).diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
    }
  }
});

it("keeps the named leg of a common axial and oblique corner across frames and orders", () => {
  for (const [x, y, xx, xy, yx, yy] of [
    [0, 0, 1, 0, 0, 1],
    [123.1, 456.1, 1, 0, 0, 1],
    [123.1, 456.1, 0, 1, -1, 0],
    [123.1, 456.1, -1, 0, 0, 1],
  ] as const) {
    const pt = (u: number, v: number) => `(${x + xx * u + yx * v},${y + xy * u + yy * v})`;
    const wall = (id: string, end: string) => `wall id=${id} exterior thickness 200 { ${pt(0, 0)} ${end} }`;
    const a = wall("a", pt(6000, 0));
    const b = wall("b", pt(1000, 4000));
    for (const walls of [
      [a, b],
      [b, a],
    ]) {
      for (const id of ["a", "b"]) {
        const src = plan(...walls, `door at ${pt(-500, -300)} width W wall ${id}`);
        const d = warning(src, "door");
        expect(d.relatedSpans![0]!.message).toBe(`nearest wall "${id}" is here`);
        expect(d.hints).toEqual([corner]);
        expect(d.fixes).toBeUndefined();
        clean(src.replace(pt(-500, -300), id === "a" ? pt(3000, 0) : pt(500, 2000)));
      }
    }
  }
});

it("anchors an oblique chain to its true minimum in every order", () => {
  // Consecutive distances differ by 1e-6/sqrt(2) mm. Only b and c tie with c.
  const a = "wall id=a exterior thickness 100 { (0,2000.000002) (6000,8000.000002) }";
  const b = "wall id=b exterior thickness 100 { (0,2000.000001) (6000,8000.000001) }";
  const c = "wall id=c exterior thickness 100 { (0,2000) (6000,8000) }";
  for (const walls of [
    [a, b, c],
    [a, c, b],
    [b, a, c],
    [b, c, a],
    [c, a, b],
    [c, b, a],
  ]) {
    const d = warning(plan(...walls, "window at (W+2100,4000) width W"), "window");
    expect(d.relatedSpans![0]!.message).toBe('nearest wall "b" is here');
  }
});

it("ranks a polyline by the closest of two near-equal feet", () => {
  // The last leg and b are 500 mm away. The first leg is 0.0000002 mm farther.
  const a = "wall id=a exterior thickness 100 { (0,0) (6000,0) (6000,1000.0000002) (0,1000.0000002) }";
  const b = "wall id=b exterior thickness 100 { (0,1000.0000002) (6000,1000.0000002) }";
  for (const walls of [
    [a, b],
    [b, a],
  ]) {
    const d = warning(plan(...walls, "window at (W+2100,500.0000002) width W"), "window");
    expect(d.relatedSpans![0]!.message).toBe('nearest wall "a" is here');
  }
});

it("prepays one tie scan for 2499 repeated windows facing 2499 axial walls with a common end", () => {
  const r = resolvePlan(
    plan(
      "for i in 0..1250 { wall exterior thickness 100 { (0,0) (3000+i,0) } }",
      "for i in 0..1249 { wall exterior thickness 100 { (0,0) (0,3000+i) } }",
      "for i in 0..2499 { window at (-500,-300) width W }",
    ),
  );
  expect(r.ir?.elements).toHaveLength(4998);
  expect(r.diagnostics[0]?.code).toBe("W_WINDOW_OFF_WALL");
  // One list entry, two vertices, category, id prefix and digits of 1 through 2499.
  const digits = 9 + 90 * 2 + 900 * 3 + 1500 * 4;
  const paid = 2499 * (1 + 2 + "exterior".length + "exterior_".length) + digits;
  const steps = stepsOf(r.ir!);
  expect(steps.advice).toBe(paid);
  expect(steps.exhausted).toBe(false);
});

it("retains the nearest note and shared hint when distinct ties exhaust advice", () => {
  // At y=1000 rows 0 and 1 are equally near. Row 1 comes first, row 0 wins a paid comparison.
  const r = resolvePlan(plan(...rows(100).reverse(), "for i in 0..200 { window at (3000+i,1000) width W }"));
  expect(r.diagnostics).toHaveLength(200);
  const cost = 100 * (1 + 2 + "exterior".length + "w".length) + 10 + 90 * 2;
  const funded = Math.floor(250000 / cost);
  expect(stepsOf(r.ir!).advice).toBe(funded * cost);
  for (const [i, d] of r.diagnostics.entries()) {
    expect(d.code).toBe("W_WINDOW_OFF_WALL");
    expect(d.relatedSpans![0]!.message).toBe(`nearest wall "w${i < funded ? 0 : 1}" is here`);
    expect(d.hints).toEqual([expect.stringContaining("more than one window")]);
    expect(d.fixes).toBeUndefined();
  }
});
