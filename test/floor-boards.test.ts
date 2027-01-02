/**
 * `floor boards <width>x<length> [joint <gap>] [along x|y|<degrees>] [origin (x,y)]` (
 * `docs/plans/product-roadmap/design/floor-boards.md`): reading, printing, the measures' domains and
 * the seams the SVG draws. The byte-identity law for plans without the form is
 * `test/floor-boards-byte-identity.test.ts`.
 *
 * The set-out the issue asks for: boards 240 wide with a 1 mm joint, so a 241 mm pitch, along y,
 * a board centred on the archway's axis x = 1845. The seams either side of the axis then lie at
 * x = 1724.5 and 1965.5, in both rooms, so the field runs on through the 1800 mm opening.
 */

import { resolveAll } from "../src/resolve-full.js";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, diagnosticToJson, format, lint, planFromJson, planToJson } from "../src/index.js";
import { toDxf } from "../src/export/dxf.js";
import { PLAN_JSON_SCHEMA } from "../src/plan-json/schema.js";
import { TWO_ROOMS } from "./tables/floor-boards-plans.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD } from "../src/world.js";

const BOARDS = "floor boards 240x7000 joint 1 along y origin (1845,0)";

/** The issue's two-room plan with both rooms boarded by `clause`, at `scale`. */
function boarded(clause = BOARDS, scale = "1:50"): string {
  return TWO_ROOMS.replace('label "Stube" uses living', `label "Stube" uses living ${clause}`)
    .replace('label "Wohnzimmer" uses living', `label "Wohnzimmer" uses living ${clause}`)
    .replace("scale 1:50", `scale ${scale}`);
}

/** A one-room plan whose room line ends in `tail`. */
const oneRoom = (tail: string): string =>
  `plan "p" {\n  units mm\n  room id=a at (0,0) size 4000x3000 label "A" uses living ${tail}\n}\n`;

const codes = (src: string): (string | undefined)[] => compile(src, { noCache: true }).diagnostics.map((d) => d.code);

/** The `<pattern>` elements a board field draws with, by id. */
function boardPatterns(svg: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of svg.matchAll(/<pattern id="(boards-[^"]*)"[^>]*>.*?<\/pattern>/g)) out.set(m[1]!, m[0]);
  return out;
}

/** The seams a board pattern draws across the boards, from its tile and its transform. */
function seamsOf(pattern: string): { pitch: number; first: number; turn: number } {
  const pitch = Number(/ width="([^"]+)"/.exec(pattern)![1]);
  const tx = Number(/translate\(([^ )]+)/.exec(pattern)![1]);
  const x1 = Number(/<line x1="([^"]+)"/.exec(pattern)![1]);
  const turn = Number(/rotate\(([^)]+)\)/.exec(pattern)?.[1] ?? 0);
  return { pitch, first: tx + x1, turn };
}

suite("floor boards — reading and printing", () => {
  it("compiles the issue's plan with no diagnostic", () => {
    expect(codes(boarded())).toEqual([]);
  });

  it("takes the clauses after the size in any order, and prints them in one order", () => {
    const a = format(oneRoom("floor boards 240x7000 origin (1845, 0) along y joint 1"));
    const b = format(oneRoom("floor boards 240x7000 joint 1 along y origin (1845,0)"));
    expect(a).toBe(b);
    expect(a).toContain("floor boards 240x7000 joint 1 along y origin (1845, 0)");
    expect(format(a)).toBe(a);
  });

  it("keeps a size written as expressions and an angle", () => {
    const src = `plan "p" {\n  units mm\n  let BW = 240\n  room id=a at (0,0) size 4000x3000 floor boards BW x 7000 along 30\n}\n`;
    expect(codes(src)).toEqual([]);
    expect(format(src)).toContain("floor boards (BW) x 7000 along 30");
  });

  it("leaves a bare `floor boards` the unknown floor word it always was", () => {
    expect(codes(oneRoom("floor boards"))).toEqual(["W_UNKNOWN_MATERIAL"]);
  });

  it("leaves `floor boards` before the next statement on the same line the unknown floor word", () => {
    const src = `plan "p" {\n  units mm\n  room id=a at (0,0) size 4000x3000 floor boards room id=b at (4000,0) size 3000x3000\n}\n`;
    expect(codes(src)).toEqual(["W_UNKNOWN_MATERIAL"]);
    expect(describe(src).rooms.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("leaves `floor boards` before an assignment on the same line the unknown floor word", () => {
    const src = `plan "p" {\n  units mm\n  room id=a at (0,0) size 4000x3000 floor boards BW = 240\n}\n`;
    expect(codes(src)).toEqual(["W_REASSIGN_DEPRECATED", "E_ASSIGN_UNDEF", "W_UNKNOWN_MATERIAL"]);
  });

  it("keeps the parentheses around a width named like a clause word", () => {
    const src = `plan "p" {\n  units mm\n  let joint = 240\n  room id=a at (0,0) size 4000x3000 floor boards (joint) x 7000\n}\n`;
    expect(codes(src)).toEqual([]);
    const out = format(src);
    expect(out).toContain("floor boards (joint) x 7000");
    expect(codes(out)).toEqual([]);
    expect(compile(out, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
  });

  // fmt round trip (#1381 review 2): a width named like a statement keyword, and an angle held in a
  // variable named like an axis, each print in a form that reads back with the same meaning.
  it.each(["door", "wall", "room", "BW"])("keeps the parentheses around a width named `%s`", (name) => {
    const src = `plan "p" {\n  units mm\n  let ${name} = 240\n  room id=a at (0,0) size 4000x3000 floor boards (${name}) x 7000\n}\n`;
    expect(codes(src)).toEqual([]);
    const out = format(src);
    expect(out).toContain(`floor boards (${name}) x 7000`);
    expect(codes(out)).toEqual([]);
    expect(compile(out, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
    expect(format(out)).toBe(out);
  });

  // Each row: the `let`s, the board clause as written, and the clause `arch fmt` must print.
  it.each([
    ["let x = 45", "240x7000 along (x)", "240x7000 along (x)"],
    ["let y = 45", "240x7000 along (y)", "240x7000 along (y)"],
    ["let y = 45", "240x7000 along (y + 0)", "240x7000 along (y + 0)"],
    ["let x = 30", "240x7000 along (x * 1)", "240x7000 along (x * 1)"],
    ["let y = 45", "240x7000 along (y - 15)", "240x7000 along (y - 15)"],
    ["let x = [30]", "240x7000 along (x[0])", "240x7000 along (x[0])"],
    ["let y = 30", "240x7000 along (y * 1) origin (0,0)", "240x7000 along (y * 1) origin (0, 0)"],
    ["let a = 30", "240x7000 along a", "240x7000 along (a)"],
  ])("keeps an angle expression in parentheses (%s, along %s)", (lets, clause, printed) => {
    const src = `plan "p" {\n  units mm\n  ${lets}\n  room id=a at (0,0) size 4000x3000 floor boards ${clause}\n}\n`;
    expect(codes(src)).toEqual([]);
    const out = format(src);
    expect(out).toContain(`floor boards ${printed}`);
    expect(codes(out)).toEqual([]);
    expect(compile(out, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
    expect(format(out)).toBe(out);
  });

  it("keeps an angle held in `y` at its angle, not the axis", () => {
    const src = `plan "p" {\n  units mm\n  let y = 45\n  room id=a at (0,0) size 4000x3000 floor boards 240x7000 along (y)\n}\n`;
    expect(compile(format(src), { noCache: true }).svg).toContain("boards-w240-j0-a45-");
  });

  it.each([
    ["let BW = 240", "(+240) x 7000"],
    ["let BW = 240", "(+BW) x 7000"],
    ["let BW = 240", "([240, 300][0]) x 7000"],
    ["let BW = 240", "(max(200, BW)) x 7000"],
  ])("keeps a width that is not a plain number in parentheses (%s, %s)", (lets, size) => {
    const src = `plan "p" {\n  units mm\n  ${lets}\n  room id=a at (0,0) size 4000x3000 floor boards ${size}\n}\n`;
    expect(codes(src)).toEqual([]);
    const out = format(src);
    expect(out).toMatch(/floor boards \(.+\) x 7000/);
    expect(codes(out)).toEqual([]);
    expect(compile(out, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
    expect(format(out)).toBe(out);
  });

  it("still prints the axis words bare", () => {
    expect(format(oneRoom("floor boards 240x7000 along y"))).toContain("floor boards 240x7000 along y");
  });

  it("refuses a clause written twice", () => {
    expect(codes(oneRoom("floor boards 240x7000 joint 1 joint 2"))).toContain("E_DUP_CLAUSE");
  });
});

suite("floor boards — the measures' domains", () => {
  it.each([
    ["a zero width", "floor boards 0x7000"],
    ["a negative length", "floor boards 240 x -1"],
    ["a negative joint", "floor boards 240x7000 joint -1"],
  ])("%s is E_FLOOR_BOARDS and draws no boards", (_what, tail) => {
    const out = compile(oneRoom(tail), { noCache: true });
    expect(out.diagnostics.map((d) => d.code)).toEqual(["E_FLOOR_BOARDS"]);
    expect(boardPatterns(out.svg).size).toBe(0);
  });

  it.each([
    ["board width", "33554433x7000 joint 0"],
    ["board length", "240x33554433 joint 1"],
    ["joint", "240x7000 joint 33554433"],
  ])("reports the upper limit for the %s in both the diagnostic and remedy", (measure, clause) => {
    const src = oneRoom(`floor boards ${clause}`);
    const ds = compile(src, { noCache: true }).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["E_FLOOR_BOARDS"]);
    const d = diagnosticToJson(src, ds[0]!);
    expect(d.message).toContain(`the ${measure}, which must be at most 33554432 mm, is 33554433`);
    expect(d.fix).toContain("at most 33,554,432 mm");
    const edge = src.replace("33554433", "33554432");
    if (measure === "joint") {
      // The joint itself is legal, but the pitch also includes the 240 mm board.
      const pitch = compile(edge, { noCache: true }).diagnostics;
      expect(pitch.map((x) => x.code)).toEqual(["E_OUT_OF_RANGE"]);
      expect(pitch[0]!.message).toContain("33554672 mm");
      expect(codes(src.replace("33554433", "33554192"))).toEqual([]);
    } else {
      expect(codes(edge)).toEqual([]);
    }
  });

  it("holds the origin to the modelling range", () => {
    expect(codes(oneRoom("floor boards 240x7000 origin (100000000, 0)"))).toContain("E_OUT_OF_RANGE");
  });

  it("holds the seam half a pitch beside the origin to the modelling range, at the origin", () => {
    // Along y the seam the DXF lays its lines from is 120 mm left of x = -33554432.
    const src = oneRoom("floor boards 240x7000 along y origin (-33554432, 0)");
    const out = compile(src, { noCache: true });
    expect(out.diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
    const d = out.diagnostics[0]!;
    expect(src.slice(d.span!.start, d.span!.end)).toBe("(-33554432, 0)");
  });

  it.each(["0.0001", "0.009"])("refuses a pitch of %s mm, which the SVG prints as 0", (w) => {
    // 5 mm across: few enough seams for the density bound, so only the printed pitch refuses it.
    const src = `plan "p" {\n  units mm\n  room id=a at (0,0) size 2000x5 floor boards ${w}x7000\n}\n`;
    const out = compile(src, { noCache: true });
    expect(out.diagnostics.map((d) => d.code)).toEqual(["E_FLOOR_BOARDS"]);
    const d = out.diagnostics[0]!;
    expect(src.slice(d.span!.start, d.span!.end)).toBe(`${w}x7000`);
    expect(boardPatterns(out.svg).size).toBe(0);
  });

  it("draws the finest pitch every backend prints", () => {
    const src = `plan "p" {\n  units mm\n  room id=a at (0,0) size 2000x5 floor boards 0.01x7000\n}\n`;
    const out = compile(src, { noCache: true });
    expect(out.diagnostics).toEqual([]);
    const [pattern] = [...boardPatterns(out.svg).values()];
    expect(pattern).toContain(' width="0.01"');
    const [h] = boardsHatches(toDxf(out.scene!));
    expect(Number(group(h!, "41")[0])).toBeGreaterThan(0);
  });

  it("puts the diagnostic on the measure that is out of its domain", () => {
    const src = oneRoom("floor boards 240x7000 joint -1");
    const d = compile(src, { noCache: true }).diagnostics[0]!;
    expect(src.slice(d.span!.start, d.span!.end)).toBe("-1");
  });
});

suite("floor boards — the seams in the SVG", () => {
  it.each(["1:50", "1:100"])("at %s: one pattern for both rooms, a board centred on x = 1845", (scale) => {
    const svg = compile(boarded(BOARDS, scale), { noCache: true }).svg;
    const patterns = boardPatterns(svg);
    expect(patterns.size).toBe(1);
    const [id, pattern] = [...patterns][0]!;
    // Both rooms fill with the one pattern, so the seams run on through the opening.
    expect(svg.split(`url(#${id})`).length - 1).toBe(2);
    expect(pattern).toContain('patternUnits="userSpaceOnUse"');
    const { pitch, first, turn } = seamsOf(pattern);
    expect(pitch).toBe(241);
    expect(turn).toBe(0);
    // Seams at first + k * pitch: the two either side of the axis.
    expect(first).toBe(1965.5);
    expect(first - pitch).toBe(1724.5);
  });

  it("keeps the pitch in plan millimetres whatever the paper scale", () => {
    const at = (scale: string) =>
      [...boardPatterns(compile(boarded(BOARDS, scale), { noCache: true }).svg).values()][0]!;
    expect(seamsOf(at("1:20"))).toEqual(seamsOf(at("1:100")));
  });

  it("turns the tile to the board direction", () => {
    const turn = (along: string) =>
      seamsOf(
        [
          ...boardPatterns(compile(oneRoom(`floor boards 240x7000 along ${along}`), { noCache: true }).svg).values(),
        ][0]!,
      ).turn;
    expect(turn("x")).toBe(-90);
    expect(turn("y")).toBe(0);
    expect(turn("30")).toBe(-60);
    // A half-turn draws the same lines.
    expect(turn("210")).toBe(-60);
    expect(turn("-90")).toBe(0);
  });

  it("gives rooms with different origins their own patterns", () => {
    const src = boarded().replace(
      /(label "Wohnzimmer" uses living floor boards 240x7000 joint 1 along y origin )\(1845,0\)/,
      "$1(1900,0)",
    );
    expect(boardPatterns(compile(src, { noCache: true }).svg).size).toBe(2);
  });
});

suite("floor boards — drawing only", () => {
  it("moves neither describe() nor lint()", () => {
    expect(describe(boarded())).toEqual(describe(TWO_ROOMS));
    expect(lint(boarded())).toEqual(lint(TWO_ROOMS));
  });
});

/** The `floor boards` HATCH entities of a DXF, each as its group codes in order. */
function boardsHatches(dxf: string): [string, string][][] {
  const lines = dxf.split("\n").map((l) => l.trim());
  const out: [string, string][][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    if (lines[i] !== "0" || lines[i + 1] !== "HATCH") continue;
    const groups: [string, string][] = [];
    for (let j = i + 2; j + 1 < lines.length && lines[j] !== "0"; j += 2) groups.push([lines[j]!, lines[j + 1]!]);
    if (groups.some(([c, v]) => c === "2" && v === "LINE") && groups.some(([c]) => c === "53")) out.push(groups);
  }
  return out;
}
const group = (h: [string, string][], code: string): string[] => h.filter(([c]) => c === code).map(([, v]) => v);

suite("floor boards — the DXF HATCH", () => {
  it("writes each boarded room as a LINE hatch at the board pitch, laid from a seam", () => {
    const hatches = boardsHatches(toDxf(compile(boarded(), { noCache: true }).scene!));
    expect(hatches).toHaveLength(2);
    for (const h of hatches) {
      // Seams along y: 270 degrees in the file's y-up frame.
      expect(group(h, "52")).toEqual(["270"]);
      expect(group(h, "53")).toEqual(["270"]);
      // One family 241 apart, through x = 1724.5 (y is the file's, flipped).
      expect(group(h, "43")).toEqual(["1724.5"]);
      expect(group(h, "45").map(Number)).toEqual([241]);
      expect(group(h, "46").map(Number)).toEqual([0]);
      // The scale makes the LINE definition's 3.175 mm spacing the pitch.
      expect(Number(group(h, "41")[0]) * 3.175).toBeCloseTo(241, 3);
    }
  });

  it("lays boards along x from a seam half a pitch off the origin across y", () => {
    const [h] = boardsHatches(
      toDxf(compile(oneRoom("floor boards 240x7000 joint 1 along x origin (0,1000)"), { noCache: true }).scene!),
    );
    expect(group(h!, "53")).toEqual(["0"]);
    // y down 1000 + 120.5, in the file's y-up frame.
    expect(group(h!, "44").map(Number)).toEqual([-1120.5]);
  });
});

suite("floor boards — a field too dense for one hatch", () => {
  it("is refused with E_FLOOR_BOARDS at the size, never thinned", () => {
    // 3000 mm across at a 0.05 mm pitch: 60,000 seams, past the 50,000 one hatch may hold.
    const src = oneRoom("floor boards 0.05x7000");
    const out = compile(src, { noCache: true });
    expect(out.diagnostics.map((x) => x.code)).toEqual(["E_FLOOR_BOARDS"]);
    const d = out.diagnostics[0]!;
    expect(src.slice(d.span!.start, d.span!.end)).toBe("0.05x7000");
    expect(d.message).toContain("50000");
    expect(boardPatterns(out.svg).size).toBe(0);
  });

  it("charges the seam count's scan of the ring to the step meter", () => {
    // A staircase of 24 vertices: the boards' scan reads each one, so it spends at least 24 steps
    // more than the same room with no floor (2 without the charge, 26 with it).
    const pts: string[] = [];
    for (let i = 0; i < 6; i++) pts.push(`(${i * 1000},${i * 500})`, `(${(i + 1) * 1000},${i * 500})`);
    for (let i = 5; i >= 0; i--)
      pts.push(`(${(i + 1) * 1000},${(i + 1) * 500 + 3000})`, `(${i * 1000},${(i + 1) * 500 + 3000})`);
    const plan = (floor: string): string =>
      `plan "p" {\n  units mm\n  room id=a polygon ${pts.join(" ")} ${floor}\n}\n`;
    const steps = (src: string): number => {
      clearResolveCache();
      const { plan: ast } = parse(src, BUILTIN_REGISTRY);
      return evaluationSteps(resolveAll(link(ast!, NULL_WORLD, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, NULL_WORLD));
    };
    expect(codes(plan("floor boards 240x7000"))).toEqual([]);
    expect(steps(plan("floor boards 240x7000")) - steps(plan(""))).toBeGreaterThanOrEqual(24);
  });

  it("keeps a fine field that stays within the bound", () => {
    // 3000 mm across at a 0.1 mm pitch: 30,000 seams.
    expect(codes(oneRoom("floor boards 0.1x7000"))).toEqual([]);
  });
});

suite("floor boards — inside a placed component", () => {
  const placed = `plan "placed" {
  units mm
  component bay() {
    room id=r at (0,0) size 3000x2000 label "Bay" uses office floor boards 240x4000 joint 1 along 30 origin (500,700)
  }
  place bay() as p1 at (0,5000)
  place bay() as p2 at (7000,5000) mirror x
  place bay() as p3 at (10000,5000) rotate 90
}
`;

  it("holds a component's origin to the range in its own frame, wherever it is placed", () => {
    // (33554532, 0) is past the range; placed at (-1000, 0) it would land back inside it.
    const src = `plan "far" {
  units mm
  component bay() {
    room id=r at (0,0) size 3000x2000 floor boards 240x4000 origin (33554532,0)
  }
  place bay() as p1 at (-1000,0)
}
`;
    const out = compile(src, { noCache: true });
    expect(out.diagnostics.map((d) => d.code)).toContain("E_OUT_OF_RANGE");
    expect(boardPatterns(out.svg).size).toBe(0);
  });

  it("moves the origin and turns and mirrors the direction with the frame", () => {
    const ids = [...boardPatterns(compile(placed, { noCache: true }).svg).keys()].sort();
    expect(ids).toEqual([
      // rotate 90: (500,700) to (10000 - 700, 5000 + 500), 30 degrees to 120.
      "boards-w240-j1-a120-x9300-y5500",
      // mirror x: x to 7000 - 500, 30 degrees to 150.
      "boards-w240-j1-a150-x6500-y5700",
      // plain: moved only.
      "boards-w240-j1-a30-x500-y5700",
    ]);
  });
});

suite("floor boards — Plan JSON", () => {
  /** The issue's plan without its storey, which Plan JSON does not carry. */
  const flat = boarded().replace('  level 0 "EG" {\n', "").replace("\n  }\n}\n", "\n}\n");

  it("carries the field, reports nothing dropped, and compiles back to the same SVG", () => {
    const out = planToJson(flat);
    // Nothing of the boards; the ids the windows and the door did not write are named in their rows
    // (`defaults`, RM9.1024) and no longer reported.
    expect(out.dropped).toBeUndefined();
    expect(out.json?.rooms.map((r) => r.floor_boards)).toEqual([
      { width: 240, length: 7000, joint: 1, along: 90, origin: { x: 1845, y: 0 } },
      { width: 240, length: 7000, joint: 1, along: 90, origin: { x: 1845, y: 0 } },
    ]);
    const back = planFromJson(out.json);
    expect(back.source).toContain("floor boards 240x7000 joint 1 along 90 origin (1845,0)");
    expect(compile(back.source!).svg).toBe(compile(flat).svg);
  });

  it("refuses a field out of its domain with its path, and one beside `floor`", () => {
    const json = planToJson(flat).json!;
    const bad = structuredClone(json);
    bad.rooms[0]!.floor_boards = { width: 0, length: 7000, joint: -1, along: 90, origin: { x: 0, y: 0 } };
    bad.rooms[1]!.floor = "timber";
    const msgs = planFromJson(bad).diagnostics.map((d) => d.message);
    expect(msgs.some((m) => m.includes("/rooms/0/floor_boards/width"))).toBe(true);
    expect(msgs.some((m) => m.includes("/rooms/0/floor_boards/joint"))).toBe(true);
    expect(msgs.some((m) => m.includes("/rooms/1/floor_boards") && m.includes("not both"))).toBe(true);
  });

  it("publishes `floor` and `floor_boards` as exclusive in the schema, as `--from-json` holds them", () => {
    type RoomItems = { properties: { rooms: { items: { not?: { required: string[] } } } } };
    const not = (PLAN_JSON_SCHEMA as unknown as RoomItems).properties.rooms.items.not;
    expect(not).toEqual({ required: ["floor", "floor_boards"] });
    const refused = (room: object): boolean => not!.required.every((k) => k in room);
    const json = planToJson(flat).json!;
    // What planToJson writes the schema takes; a boarded room given `floor` too it refuses, as the reader does.
    expect(json.rooms.some(refused)).toBe(false);
    const both = structuredClone(json);
    both.rooms[0]!.floor = "timber";
    expect(refused(both.rooms[0]!)).toBe(true);
    expect(planFromJson(both).diagnostics.some((d) => d.code === "E_JSON_SCHEMA")).toBe(true);
  });
});

suite("floor boards — the legend", () => {
  const withLegend = (src: string): string => src.replace("  north up\n", "  north up\n  legend\n");
  const rows = (svg: string): string[] => [...svg.matchAll(/>(boards [^<]*)</g)].map((m) => m[1]!);

  it("gives boards of one size, joint and direction one row, whatever their origins", () => {
    const src = withLegend(boarded()).replace(
      /(label "Wohnzimmer" uses living floor boards 240x7000 joint 1 along y origin )\(1845,0\)/,
      "$1(1900,0)",
    );
    expect(rows(compile(src, { noCache: true }).svg)).toEqual(["boards 240x7000, joint 1, along y"]);
  });

  it("puts a seam through the DXF swatch, re-framed as the SVG's is", () => {
    // Boards 2000 wide from x = 1845: in the plan the seams fall at 845 + 2000 k, none of them
    // inside a swatch some 140 mm wide, so the swatch must carry its own frame and zoom.
    const src = withLegend(boarded("floor boards 2000x7000 along y origin (1845,0)"));
    const hatches = boardsHatches(toDxf(compile(src, { noCache: true }).scene!));
    expect(hatches).toHaveLength(3);
    for (const h of hatches) {
      // Seams along y: vertical lines x = x0 + k * pitch over the hatch's loop.
      const xs = group(h, "10").slice(1).map(Number);
      const [x0, pitch] = [Number(group(h, "43")[0]), Number(group(h, "45")[0])];
      const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
      const k = Math.ceil((lo - x0) / pitch);
      expect(x0 + k * pitch).toBeLessThan(hi);
    }
  });

  it("gives a different joint its own row, and leaves a zero joint out of the name", () => {
    const src = withLegend(boarded()).replace(
      'label "Wohnzimmer" uses living floor boards 240x7000 joint 1 along y origin (1845,0)',
      'label "Wohnzimmer" uses living floor boards 240x7000 along 30',
    );
    expect(rows(compile(src, { noCache: true }).svg)).toEqual([
      "boards 240x7000, joint 1, along y",
      "boards 240x7000, along 30°",
    ]);
  });
});
