/** W_GRID_SNAPPED on door and window widths, window coordinates, room vertices and radii (RM1.4c). */
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint, parse, planToJson, resolve } from "../src/index.js";
import { makeVirtualWorld } from "../src/world.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { astDigest } from "./helpers/clause-order-law.js";
import { worldFor } from "./helpers/world.js";
import { nextDiagnostic } from "../src/next.js";
import { MAX_DIAGNOSTICS } from "../src/diagnostics.js";

const wall = "wall id=w exterior thickness 200 { (0,0) (5100,0) }\n";
const pair = `room id=a at (0,0) size 5100x4100
room id=b right-of a size 3100x4100
walls from rooms exterior 200 partition 100
`;
const plan = (body: string, grid = "grid 100") => `plan "T" {\n${grid}\n${body}\n}\n`;
const read = (src: string) => {
  const out = compile(src, { noCache: true });
  expect(out.errors).toEqual([]);
  expect(out.svg.startsWith("<svg")).toBe(true);
  return out;
};

describe("W_GRID_SNAPPED reports only what the grid moved", () => {
  it.each([
    [wall + "door at (1200,0) width 950 wall w", "950", "1000", 'Door "door_1" width 950 was snapped to 1000'],
    [
      wall + "let base = 900\nwindow on w at 1200 width base + 40",
      "base + 40",
      "base",
      'Window "window_1" width 940 was snapped to 900',
    ],
    [
      wall + "window at (1030, 0) width 900 wall w",
      "(1030, 0)",
      "(1000, 0)",
      'Window "window_1" at (1030, 0) was snapped to (1000, 0)',
    ],
    [
      'room id=r polygon (-1050,-150) (3000,0) (3000,3000) label "书房"',
      "(-1050,-150)",
      "(-1100,-200)",
      'Room "r" vertex (-1050, -150) was snapped to (-1100, -200)',
    ],
    ['room id=r circle at (3000,3000) radius 940 label ""', "940", "900", 'Room "r" radius 940 was snapped to 900'],
  ])("%s", (body, written, replacement, message) => {
    const src = plan(body);
    const out = read(src);
    expect(out.diagnostics).toMatchObject([
      { code: "W_GRID_SNAPPED", severity: "warning", message: message + " by `grid 100`" },
    ]);
    expect(nextDiagnostic({ diagnostics: out.diagnostics, lint: [] })?.tier).toBe("info");
    const { start, end } = out.diagnostics[0]!.span!;
    expect(src.slice(start, end)).toBe(written);
    const twin = read(src.slice(0, start) + replacement + src.slice(end));
    expect(twin.diagnostics).toEqual([]);
    expect(twin.svg).toBe(out.svg);
    expect(read(plan(body, "")).diagnostics).toEqual([]);
  });

  it.each([
    wall + "door on w at 1230 width 900",
    wall + "door on w at center width 900",
    wall + "window on w at 50% width 900",
    pair + "door between a and b at center width 900",
    pair + "window on a.top width 900",
  ])("does not report a computed centre: %s", (body) => {
    expect(read(plan(body)).diagnostics).toEqual([]);
  });

  it("keeps the parse, drawing, facts, lint and diagnostics byte-identical without a grid", () => {
    const src = plan(
      wall +
        `door on w at center width 950
window at (1030,0) width 940 wall w
room polygon (0,0) (5100,0) (5100,3030) (0,3000)
room circle at (7200,2000) radius 940`,
      "",
    );
    const api = { compile, describe: describePlan, lint, parse, worldAt: worldFor };
    // Measured with these two helpers on main c46b0d14, before the new reports.
    expect(astDigest(api, src)).toBe("d4d05062fa438bd5f3f0c0a1aff1ea9eec0bce43ef6c4e53f6d547a3ecdadeea");
    expect(allStoreysDigestWithDiagnostics(api, src)).toBe(
      "b30b27a0dd62a6afec1e1e03566004992b7418749f6758c5828fb339d58810ba",
    );
  });

  it("marks the source pair in a gridless component imported into a plan with a grid", () => {
    const lib = plan(`component Bay() { ${wall}window at (1030,0) width 940 wall w }`, "");
    const world = makeVirtualWorld({ "lib.arch": lib });
    const src = plan('import "lib.arch": Bay\nplace Bay() as k at (0,0)');
    const { diagnostics } = compile(src, { world, noCache: true });
    expect(diagnostics.map((d) => [d.code, d.file, lib.slice(d.span!.start, d.span!.end)])).toEqual([
      ["W_GRID_SNAPPED", "lib.arch", "940"],
      ["W_GRID_SNAPPED", "lib.arch", "(1030,0)"],
    ]);
  });

  it("still marks only the written pair when the grid comes after the window", () => {
    const src = plan(wall + "window at (1030,0) width 900 wall w\ngrid 100", "");
    const { diagnostics } = read(src);
    expect(diagnostics.map((d) => d.code)).toEqual(["W_GRID_SNAPPED"]);
    const { start, end } = diagnostics[0]!.span!;
    expect(src.slice(start, end)).toBe("(1030,0)");
  });

  it("keeps a positive length that would round to zero and leaves refusals to their errors", () => {
    const src = plan(
      wall +
        `door on w at 1200 width 40
window on w at 2400 width 40
room circle at (3000,3000) radius 40`,
    );
    expect(read(src).diagnostics).toEqual([]);
    const { ir } = resolve(parse(src).plan!);
    expect(ir.elements.find((e) => e.kind === "door")).toMatchObject({ width: 40 });
    expect(ir.elements.find((e) => e.kind === "window")).toMatchObject({ width: 40 });
    expect(ir.elements.find((e) => e.kind === "room")).toMatchObject({ circle: { r: 40 } });
    const refused = compile(plan(pair + "door on a.top at 25 from start width 900"));
    expect(refused.diagnostics.map((d) => d.code)).toEqual(["E_OPENING_NIB"]);
  });

  it("reports each written vertex once, including an arc endpoint, and no tessellated point", () => {
    const body = "room polygon (0,0) (2020,0) arc (3990,2000) radius 2000 (0,2000)";
    const src = plan(body);
    expect(read(src).diagnostics.map((d) => d.message)).toEqual([
      'Room "room_1" vertex (2020, 0) was snapped to (2000, 0) by `grid 100`',
      'Room "room_1" vertex (3990, 2000) was snapped to (4000, 2000) by `grid 100`',
    ]);
    expect(planToJson(src).dropped).toContainEqual({ clause: "snap warnings", count: 2 });
    expect(read(plan(body.replace("2020", "2000").replace("3990", "4000"))).diagnostics).toEqual([]);
  });

  it("reports only the written width in each instance on the upper storey", () => {
    const src = plan(`component Bay() {
  ${wall}  for i in 0..2 { window on w at 1030 + i * 2000 width 940 }
}
level 1 { room at (0,0) size 3000x3000 }
level 2 {
  place Bay() as one at (0,0) rotate 90
  place Bay() as two at (8000,0) mirror x
}`);
    const { diagnostics } = read(src);
    const row = [
      [2, "940", 'Window "window_1" width 940 was snapped to 900 by `grid 100`'],
      [2, "940", 'Window "window_2" width 940 was snapped to 900 by `grid 100`'],
    ];
    expect(diagnostics.map((d) => [d.level, src.slice(d.span!.start, d.span!.end), d.message])).toEqual([
      ...row,
      ...row,
    ]);
  });

  it("bounds the quoted id and the reports from a long collinear chain", () => {
    const top = Array.from({ length: MAX_DIAGNOSTICS + 1 }, (_, i) => `(${i * 100 + 10},0)`).join(" ");
    const src = plan(`room id=${"r".repeat(60_000)} polygon ${top} (50000,2000) (0,2000)`);
    const { diagnostics } = read(src);
    expect(diagnostics.slice(0, -1).map((d) => d.code)).toEqual(Array(MAX_DIAGNOSTICS).fill("W_GRID_SNAPPED"));
    expect(diagnostics.at(-1)?.code).toBe("W_DIAGNOSTIC_LIMIT");
    expect(diagnostics[0]!.message).toContain('…" vertex');
    expect(JSON.stringify(diagnostics).length).toBeLessThan(500 * (MAX_DIAGNOSTICS + 1));
  });
});
