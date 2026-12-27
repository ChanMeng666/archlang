/** RM1.4c. Each fixture's twin names the result independently, including half steps away from zero. */
import { describe, expect, it } from "vitest";
import { compile, parse, planToJson, resolve } from "../src/index.js";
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
      wall + "door on w at 1230 width 900",
      "at 1230",
      "at 1200",
      'Door "door_1" derived centre (1230, 0) was snapped to (1200, 0)',
    ],
    [
      wall + "door on w at center width 900",
      "at center",
      "at 2600",
      'Door "door_1" derived centre (2550, 0) was snapped to (2600, 0)',
    ],
    [
      pair + "door between a and b at center width 900",
      "at center",
      "at 2100 from start",
      'Door "door_1" derived centre (5100, 2050) was snapped to (5100, 2100)',
    ],
    [
      pair + "window on a.top width 900",
      "on a.top",
      "on a.top at 2600 from start",
      'Window "window_1" derived centre (2550, 0) was snapped to (2600, 0)',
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

  it("uses the local centre of each instance and the written width on the upper storey", () => {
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
      [2, "at 1030 + i * 2000", 'Window "window_1" derived centre (1030, 0) was snapped to (1000, 0) by `grid 100`'],
      [2, "940", 'Window "window_2" width 940 was snapped to 900 by `grid 100`'],
      [2, "at 1030 + i * 2000", 'Window "window_2" derived centre (3030, 0) was snapped to (3000, 0) by `grid 100`'],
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
