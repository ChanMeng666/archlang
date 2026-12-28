/**
 * `zone <id> ["Label"] fill "#rrggbb" { … }` (RM9.80b, issue #1383; design:
 * `docs/plans/product-roadmap/design/zone-fill.md`): which surfaces take the colour, the legend row each
 * colouring zone gets, the refusals, and the work the clause may cost. The paint and the legend are read
 * apart, each off the Scene: a hex string somewhere in the SVG could come from the swatch alone.
 * What a plan without the clause draws is held by `test/zone-fill-byte-identity.test.ts`.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, ERROR_CATALOG, finish, format, lint } from "../src/index.js";
import { drawBudgetDiagnostic, drawUnits, MAX_DRAW_UNITS, storeyPassUnits } from "../src/draw-budget.js";
import { withStepMeter } from "../src/expr.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { resolveAll } from "../src/resolve-full.js";
import type { SceneNode } from "../src/scene.js";
import { charsIn, LEGEND_NAME } from "../src/sheet-tables.js";

import { legendZoneName, zoneFills } from "../src/zone-fill.js";
import type { World } from "../src/world.js";

const BLUE = "#b9d9fa";
const SAND = "#ffd5a3";
const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;

type Compiled = NonNullable<ReturnType<typeof compile>["scene"]>;
function draw(src: string, opts: Parameters<typeof compile>[1] = {}): Compiled[] {
  const r = compile(src, { noCache: true, ...opts });
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.pages ? r.pages.map((p) => p.scene!) : [r.scene!];
}

const box = (pts: readonly { x: number; y: number }[]): string => {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return `${x},${y} ${Math.max(...xs) - x}x${Math.max(...ys) - y}`;
};
/** The flat paint under each ground surface, by the surface's box: the first polygon of its ring. */
function tints(scene: Compiled): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of scene.nodes)
    if (n.layer === "floor" && n.prim.t === "polygon" && n.paint?.fill !== "none" && n.paint?.fill !== undefined)
      out[box(n.prim.pts)] ??= n.paint.fill;
  return out;
}
const legendOf = (scene: Compiled) => scene.chrome?.tables?.legend;
const names = (scene: Compiled): string[] | undefined => legendOf(scene)?.entries.map((e) => e.name);
/** Each filled swatch as drawn beside the name as drawn on its line, read off the nodes. */
function swatches(scene: Compiled): [string, string][] {
  const t = legendOf(scene)!;
  const inTable = (x: number, y: number): boolean => x >= t.x0 && x <= t.x0 + t.w && y >= t.y0 && y <= t.y0 + t.h;
  const texts = scene.nodes.filter(
    (n): n is SceneNode & { prim: { t: "text"; at: { x: number; y: number }; value: string } } =>
      n.prim.t === "text" && inTable(n.prim.at.x, n.prim.at.y),
  );
  const out: [string, string][] = [];
  for (const n of scene.nodes) {
    if (n.layer !== "annotations" || n.prim.t !== "polygon" || !n.paint?.fill?.startsWith("#")) continue;
    const y = (n.prim.pts[0]!.y + n.prim.pts[2]!.y) / 2;
    if (!inTable(n.prim.pts[0]!.x, y)) continue;
    expect(n.paint.stroke).toBeDefined();
    out.push([texts.find((q) => Math.abs(q.prim.at.y - y) < 1e-6)!.prim.value, n.paint.fill]);
  }
  return out;
}

const COURTS = `plan "Courts" {
  units mm
  legend
  style outdoor { fill: "#ebebeb" }
  zone court "Court" fill "#ffd5a3" {
    outdoor paving id=apron at (0,0) size 2000x2000
    zone east "East" fill "#b9d9fa" {
      outdoor paving id=pad at (2000,0) size 2000x2000
    }
    zone shared {
      outdoor paving id=aisle at (4000,0) size 2000x2000
    }
    room id=office at (0,3000) size 4000x3000
  }
}
`;
const UNITS = `plan "Two units" {
  units mm
  legend
  zone u8 "Unit 8" fill "#b9d9fa" {
    outdoor paving id=s12 at (0,0) size 2500x5000
  }
  zone u9 "Unit 9" fill "#ffd5a3" {
    outdoor paving id=s13 at (2500,0) size 2500x5000
  }
}
`;
const ONE = `plan "One unit" {
  units mm
  legend all
  schedule outdoor
  zone u8 "Unit 8" fill "#b9d9fa" {
    outdoor paving id=s12 at (0,0) size 2500x5000
    outdoor driveway id=s13 polygon (5000,0) (7500,0) (7500,5000) (5000,5000)
    outdoor lawn at (0,6000) size 2000x1000
  }
}
`;

suite("the design's three plans", () => {
  it("1: the innermost written zone decides, and one with no fill keeps the usual tint", () => {
    const [s] = draw(COURTS);
    expect(tints(s!)).toMatchObject({
      "0,0 2000x2000": SAND,
      "2000,0 2000x2000": BLUE,
      "4000,0 2000x2000": "#ebebeb",
    });
    expect(names(s!)).toEqual(["paving", "Court", "East"]);
    expect(swatches(s!)).toEqual([
      ["Court", SAND],
      ["East", BLUE],
    ]);
    expect(describe(COURTS).rooms[0]!.area_m2).toBe(12);
    // The room keeps its own fill: the very one it has with the zones' colours taken out.
    expect(tints(s!)["0,3000 4000x3000"]).toBe(tints(draw(blank(COURTS))[0]!)["0,3000 4000x3000"]);

    const [without] = draw(COURTS.replace("    outdoor paving id=apron at (0,0) size 2000x2000\n", ""));
    expect(names(without!)).toEqual(["paving", "East"]);
    expect(tints(without!)).toMatchObject({ "2000,0 2000x2000": BLUE, "4000,0 2000x2000": "#ebebeb" });
  });

  it("2: two zones share a material row and pattern, each with its colour and row", () => {
    const [s] = draw(UNITS);
    expect(tints(s!)).toEqual({ "0,0 2500x5000": BLUE, "2500,0 2500x5000": SAND });
    expect(names(s!)).toEqual(["paving", "Unit 8", "Unit 9"]);
    expect(swatches(s!)).toEqual([
      ["Unit 8", BLUE],
      ["Unit 9", SAND],
    ]);
    expect(compile(UNITS).svg.split('id="hatch-paving"')).toHaveLength(2);

    const [same] = draw(UNITS.replaceAll(SAND, BLUE));
    expect(swatches(same!)).toEqual([
      ["Unit 8", BLUE],
      ["Unit 9", BLUE],
    ]);
    const [bare] = draw(UNITS.replaceAll("  legend\n", ""));
    expect(legendOf(bare!)).toBeUndefined();
    expect(tints(bare!)).toEqual(tints(s!));
    const [only] = draw(UNITS, { drawingOnly: true });
    expect(legendOf(only!) ?? null).toBeNull();
    expect(tints(only!)).toEqual(tints(s!));
  });

  it("3: every surface of the zone is coloured, the anonymous one too, for one row", () => {
    const [s] = draw(ONE);
    expect(Object.values(tints(s!))).toEqual([BLUE, BLUE, BLUE]);
    expect(names(s!)).toEqual(["grass", "paving", "tarmac", "Unit 8"]);
    const d = describe(ONE);
    expect(d.schedule_outdoor!.map((r) => [r.name, r.area_m2])).toEqual([
      ["s12", 12.5],
      ["s13", 12.5],
    ]);
    expect(d.totals.outdoor_area_m2).toBe(27);
    const labelled = ONE.replace("2000x1000", '2000x1000 label ""');
    expect(describe(labelled).schedule_outdoor).toHaveLength(3);
    expect(names(draw(labelled)[0]!)).toEqual(names(s!));
  });
});

/** The plan with every `fill "#rrggbb"` clause turned into as many spaces, so no span moves. */
function blank(src: string): string {
  return src.replace(/ fill "#[0-9a-fA-F]{6}"/g, (m) => " ".repeat(m.length));
}

suite("facts", () => {
  it("describe(), lint() and the diagnostics are the blanked twin's", () => {
    for (const src of [COURTS, UNITS, ONE]) {
      const twin = blank(src);
      expect(twin).not.toBe(src);
      expect(twin).toHaveLength(src.length);
      expect(JSON.stringify(describe(src))).toBe(JSON.stringify(describe(twin)));
      expect(JSON.stringify(lint(src))).toBe(JSON.stringify(lint(twin)));
      expect(compile(src).diagnostics).toEqual(compile(twin).diagnostics);
    }
  });

  it("on paper only the sheet fit counts the extra rows, and it reserves every row drawn", () => {
    const zones = Array.from(
      { length: 40 },
      (_, i) => `  zone z${i} fill "#0000${(16 + i).toString(16)}" { outdoor paving at (${i * 400},0) size 400x12000 }`,
    ).join("\n");
    const src = plan(`  paper A3 landscape\n  scale 1:100\n  legend\n${zones}`);
    expect(names(draw(src)[0]!)).toHaveLength(41);
    const verdict = (s: string) => describe(s).sheet!;
    // The room the drawing has beside its tables; `fits`, the drawing's own size, stays.
    expect([verdict(src).drawing_fits, verdict(blank(src)).drawing_fits]).toEqual([false, undefined]);
    const { drawing_fits: _d, ...rest } = verdict(src);
    expect(verdict(blank(src))).toEqual(rest);
    const codes = (s: string): (string | undefined)[] => compile(s, { noCache: true }).diagnostics.map((d) => d.code);
    expect(codes(src)).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(codes(blank(src))).toEqual([]);
  });

  it("wins over the theme, `style outdoor` and CompileOptions.theme, and leaves their other surfaces alone", () => {
    const src = plan(
      `  theme mono\n  legend\n  zone a fill "${BLUE}" { outdoor lawn at (0,0) size 1000x1000 }\n  outdoor paving at (1000,0) size 1000x1000`,
    );
    const [s] = draw(src, { theme: { paving: "#123456", lawn: "#654321" } });
    expect(tints(s!)).toEqual({ "0,0 1000x1000": BLUE, "1000,0 1000x1000": "#123456" });
    expect(swatches(s!)).toEqual([["a", BLUE]]);
  });
});

suite("paths", () => {
  const wing = (inner: string): string => `  component wing() { ${inner} }\n`;
  const BAY = "outdoor paving at (0,0) size 1000x2000";

  it("placed instances inside a filled zone share its row, turned and mirrored", () => {
    const [s] = draw(
      plan(
        `  legend\n${wing(BAY)}  zone u "Unit" fill "${BLUE}" {\n    place wing() as a at (3000,0) rotate 90\n    place wing() as b at (6000,0) mirror x\n  }`,
      ),
    );
    expect(tints(s!)).toEqual({ "1000,0 2000x1000": BLUE, "5000,0 1000x2000": BLUE });
    expect(names(s!)).toEqual(["paving", "Unit"]);
  });

  it("a filled zone inside a component is a path of its own per instance", () => {
    const [s] = draw(
      plan(
        `  legend\n${wing(`zone u fill "${BLUE}" { ${BAY} }`)}  place wing() as a at (0,0)\n  place wing() as b at (3000,0)`,
      ),
    );
    expect(legendOf(s!)!.entries.map((e) => [e.kind, e.key])).toEqual([
      ["material", "hatch-paving"],
      ["zone", "a.u"],
      ["zone", "b.u"],
    ]);
  });

  it("a component's unfilled zone stops the colour outside it, and an instance name is no written zone", () => {
    const [s] = draw(
      plan(
        `  legend\n${wing(`zone u { ${BAY} }`)}  zone o fill "${BLUE}" { place wing() as a at (0,0) }\n  place wing() as b at (3000,0)`,
      ),
    );
    expect(new Set(Object.values(tints(s!)))).not.toContain(BLUE);
    expect(names(s!)).toEqual(["paving"]);
  });

  it("each storey has its own colour and swatch for the same id", () => {
    const pages = draw(
      plan(
        `  legend\n  level 1 { zone u fill "${BLUE}" { ${BAY} } }\n  level 2 { zone u fill "${SAND}" { ${BAY} } }\n  level 3 { zone u { ${BAY} } }`,
      ),
    );
    expect(pages.map((p) => swatches(p))).toEqual([[["u", BLUE]], [["u", SAND]], []]);
  });

  it("a fill written on a later block colours the group, earlier members included, once however often repeated", () => {
    const [s] = draw(
      plan(
        `  legend\n  zone u "First" { ${BAY} }\n  for i in 1..3 { zone u "Later" fill "#B9D9FA" { outdoor lawn at (i*1000,0) size 1000x2000 } }`,
      ),
    );
    expect(Object.values(tints(s!))).toEqual([BLUE, BLUE, BLUE]);
    expect(swatches(s!)).toEqual([["First", BLUE]]);
  });

  it("a balcony has the colour and no hatch, and is enough to draw a legend, which `finish` adds", () => {
    const body = `  zone u "Flat" fill "${BLUE}" { outdoor balcony at (0,0) size 3000x1500 }`;
    const [s] = draw(plan(`  legend\n${body}`));
    expect(tints(s!)).toEqual({ "0,0 3000x1500": BLUE });
    expect(names(s!)).toEqual(["Flat"]);
    expect(s!.nodes.filter((n) => n.prim.t === "hatch")).toEqual([]);
    expect(finish(plan(body), { only: "sheet" }).source).toMatch(/^ {2}legend$/m);
    expect(finish(blank(plan(body)), { only: "sheet" }).source).not.toMatch(/^ {2}legend$/m);
  });

  it("filling a zone of rooms draws nothing", () => {
    const src = plan(`  legend\n  zone u fill "${BLUE}" { room id=r at (0,0) size 3000x3000 }`);
    expect(compile(src).svg).toBe(compile(blank(src)).svg);
  });
});

suite("the header", () => {
  const errors = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
  const at = (src: string, d: { span?: { start: number; end: number } }): string =>
    src.slice(d.span!.start, d.span!.end);

  it.each([BLUE, "#Ab03F0"])("keeps %s as a real label and offers a pasteable header", (colour) => {
    const head = `zone fill "${colour}"`;
    const src = plan(`  ${head} { outdoor paving at (0,0) size 1000x2000 }`);
    const result = compile(src);
    expect(result.errors).toEqual([]);
    expect(tints(result.scene!)).toEqual({ "0,0 1000x2000": "#f1efeb" });
    expect(describe(src).zones).toMatchObject([{ id: "fill", label: colour, path: "fill" }]);
    expect(describe(src).diagnostics).toEqual([]);
    expect(lint(src)).toEqual([]);
    expect(result.diagnostics.map((d) => d.code)).toEqual(["W_ZONE_FILL_LABEL"]);
    const warning = result.diagnostics[0]!;
    expect(warning.severity).toBe("warning");
    expect(at(src, warning)).toBe(head);
    const suggested = /`(zone [^`]+)`/.exec(warning.hints!.join())![1]!;
    expect(suggested).toBe(`zone west fill "${colour}"`);
    const fixed = compile(src.replace(head, suggested));
    expect(fixed.diagnostics).toEqual([]);
    expect(tints(fixed.scene!)).toEqual({ "0,0 1000x2000": colour.toLowerCase() });
  });

  it.each([false, true])("asks for unused ids when correcting two colours (west taken: %s)", (taken) => {
    const src = plan(`  zone ${taken ? "west fill" : "fill"} "${BLUE}" { outdoor paving at (0,0) size 1000x2000 }
  zone fill "#7bca10" { outdoor lawn at (2000,0) size 1000x2000 }`);
    const warnings = compile(src).diagnostics;
    expect(warnings.map((d) => d.code)).toEqual(
      taken ? ["W_ZONE_FILL_LABEL"] : ["W_ZONE_FILL_LABEL", "W_ZONE_FILL_LABEL"],
    );
    expect(ERROR_CATALOG.W_ZONE_FILL_LABEL!.fix).toContain("unused id");
    const repair = (reuse: boolean) =>
      warnings.reduce((text, d) => {
        const hint = d.hints!.join();
        expect(hint).toContain("different unused id for each colour");
        const example = /`(zone [^`]+)`/.exec(hint)![1]!;
        const header = at(src, d);
        const id = reuse || header.includes(BLUE) ? "west" : "east";
        return text.replace(header, example.replace("west", id));
      }, src);
    expect(compile(repair(true)).diagnostics.map((d) => d.code)).toContain("E_ZONE_FILL_CONFLICT");
    const fixed = compile(repair(false));
    expect(fixed.diagnostics).toEqual([]);
    expect(tints(fixed.scene!)).toEqual({ "0,0 1000x2000": BLUE, "2000,0 1000x2000": "#7bca10" });
  });

  it("only flags an executed colour label on the id fill without a fill clause", () => {
    const src = plan(`  zone garden "${BLUE}" { outdoor lawn at (0,0) size 1000x2000 }
  zone fill "${BLUE}" fill "${SAND}" {}
  zone fill "" {}
  zone fill "庭院" {}
  zone fill "#12345" {}
  zone fill "#1234567" {}
  zone fill "#12345g" {}
  if false { zone fill "${BLUE}" {} }`);
    expect(compile(src).diagnostics).toEqual([]);
  });

  it("explains an instance-first path, including added ground, and the enclosing zone fixes it", () => {
    const wing = `  component wing() {
    outdoor paving at (0,0) size 1000x2000
    zone garden { outdoor lawn at (1000,0) size 1000x2000 }
  }`;
    const placed = "place wing() as west at (0,0)";
    const extra = "outdoor paving at (3000,0) size 1000x2000";
    const src = plan(`${wing}\n  ${placed}\n  zone west fill "${BLUE}" { ${extra} }`);
    const got = compile(src);
    expect(got.diagnostics.map((d) => d.code)).toEqual(["W_ZONE_FILL_INSTANCE"]);
    const warning = got.diagnostics[0]!;
    expect(at(src, warning)).toBe(`"${BLUE}"`);
    expect(warning.message).toContain("placed instance");
    expect(warning.hints!.join()).toMatch(/place.*outdoor.*new filled zone/);
    expect(ERROR_CATALOG.W_ZONE_FILL_INSTANCE!.cause).toMatch(/outdoor.*innermost.*without a fill.*usual tint/);
    expect(tints(got.scene!)).toEqual({
      "0,0 1000x2000": "#f1efeb",
      "1000,0 1000x2000": "#eef3e7",
      "3000,0 1000x2000": "#f1efeb",
    });
    expect(describe(src).diagnostics).toEqual([]);
    expect(lint(src)).toEqual([]);
    for (const colour of [BLUE, SAND]) {
      const fixed = compile(plan(`${wing}\n  zone court fill "${colour}" { ${placed}\n    ${extra} }`));
      expect(fixed.diagnostics).toEqual([]);
      expect(tints(fixed.scene!)).toEqual({
        "0,0 1000x2000": colour,
        "1000,0 1000x2000": "#eef3e7",
        "3000,0 1000x2000": colour,
      });
    }
  });

  it("limits the warning to the placement where an instance took the name first", () => {
    const src = plan(`  component wing() { outdoor paving at (0,0) size 1000x2000 }
  component yard() { zone west fill "${BLUE}" { outdoor lawn at (2000,0) size 1000x2000 } }
  zone north { place wing() as west at (0,0) }
  place yard() as north at (0,0)
  place yard() as south at (5000,0)`);
    const got = compile(src);
    expect(got.diagnostics.map((d) => d.code)).toEqual(["W_ZONE_FILL_INSTANCE"]);
    expect(got.diagnostics[0]!.message).toContain("where a placed instance used the name first");
    expect(tints(got.scene!)).toEqual({
      "0,0 1000x2000": "#f1efeb",
      "2000,0 1000x2000": "#eef3e7",
      "7000,0 1000x2000": BLUE,
    });
  });

  it("uses the first declaration per storey and full path, once for a repeated header", () => {
    const src = plan(`  component wing() { outdoor paving at (0,0) size 1000x2000 }
  level 1 {
    zone west fill "${BLUE}" {}
    place wing() as west at (0,0)
  }
  level 2 {
    zone court fill "${SAND}" {
      place wing() as west at (3000,0) rotate 90
      for i in 0..4 { zone west fill "${BLUE}" {} }
    }
    zone west fill "${BLUE}" { place wing() as east at (6000,0) mirror x }
  }`);
    const got = compile(src);
    expect(got.diagnostics.map((d) => [d.code, d.level])).toEqual([["W_ZONE_FILL_INSTANCE", 2]]);
    expect(got.pages!.map((p) => Object.values(tints(p.scene!)))).toEqual([[BLUE], [SAND, BLUE]]);
  });

  it("points into an imported component once across two placements", () => {
    const lib = plan(`  component wing() { zone fill "${BLUE}" { outdoor paving at (0,0) size 1000x2000 } }`);
    const src = plan('  import "lib.arch": wing\n  place wing() as west at (0,0)\n  place wing() as east at (3000,0)');
    const got = compile(src, { world: { read: () => lib } as unknown as World });
    expect(got.diagnostics.map((d) => d.code)).toEqual(["W_ZONE_FILL_LABEL"]);
    expect(got.diagnostics[0]!.file).toMatch(/lib\.arch$/);
    expect(at(lib, got.diagnostics[0]!)).toBe(`zone fill "${BLUE}"`);
  });

  it("caps a flood at the ordinary warning limit and keeps the drawing", () => {
    const src = plan(`  outdoor paving at (0,0) size 1000x2000\n${'  zone fill "#b9d9fa" {}\n'.repeat(502)}`);
    const got = compile(src);
    expect(got.errors).toEqual([]);
    expect(got.diagnostics.filter((d) => d.code === "W_ZONE_FILL_LABEL")).toHaveLength(500);
    expect(got.diagnostics.at(-1)?.code).toBe("W_DIAGNOSTIC_LIMIT");
  });

  it("`fill` stays an ordinary name everywhere else", () => {
    const src = plan(
      `  let fill = 1000\n  legend\n  zone fill { outdoor paving id=x at (0,0) size fill x fill }\n  zone fill2 fill "${BLUE}" {\n    fill = 2000\n    outdoor paving at (3000,0) size fill x fill\n  }`,
    );
    expect(swatches(draw(src)[0]!)).toEqual([["fill2", BLUE]]);
    expect(tints(draw(src)[0]!)["3000,0 2000x2000"]).toBe(BLUE);
  });

  it("a value that is no six-digit colour is one E_PARSE at the value, and the zone still parses", () => {
    for (const bad of ["#abc", "#b9d9fa80", "url(#x)", "blue", "", "#b9d9f\u{ff41}", " #b9d9fa"]) {
      const src = plan(`  zone u fill "${bad}" { room id=r at (0,0) size 0x3000 }`);
      const got = errors(src);
      // The zone's own statements are still read and checked.
      expect(got.map((d) => d.code)).toEqual(["E_PARSE", "E_ROOM_SIZE"]);
      expect(at(src, got[0]!)).toBe(`"${bad}"`);
      expect(parse(src).plan!.body[0]).toMatchObject({ kind: "zone", id: "u", body: [{ kind: "room" }] });
    }
  });

  it("an unquoted colour, a comment to the lexer, is pointed at the `fill` and told to quote it", () => {
    const src = plan(`  zone u fill #b9d9fa {\n    outdoor paving at (0,0) size 1000x1000\n  }`);
    const first = errors(src)[0]!;
    expect([first.code, at(src, first)]).toEqual(["E_PARSE", "fill"]);
    // The hint, pasted over what was written, compiles and paints.
    const written = /`(fill "[^"]*")`/.exec(first.hints!.join())![1]!;
    const fixed = src.replace("fill #b9d9fa", written);
    expect(tints(draw(fixed)[0]!)).toEqual({ "0,0 1000x1000": BLUE });
  });

  it("a second `fill` in one header is E_DUP_CLAUSE, and the first is kept", () => {
    const src = plan(`  zone u fill "${BLUE}" fill "${SAND}" { outdoor paving at (0,0) size 1000x1000 }`);
    const got = errors(src);
    expect(got.map((d) => d.code)).toEqual(["E_DUP_CLAUSE"]);
    expect(at(src, got[0]!)).toBe(`fill "${SAND}"`);
    expect(at(src, got[0]!.relatedSpans![0]!)).toBe(`fill "${BLUE}"`);
    expect(parse(src).plan!.body[0]).toMatchObject({ fill: BLUE });
  });

  it("two colours on one path are E_ZONE_FILL_CONFLICT at the later value, once however often it runs", () => {
    const src = plan(
      `  zone u fill "${BLUE}" { }\n  for i in 0..20 { zone u fill "${SAND}" { outdoor paving at (i*1000,0) size 1000x1000 } }`,
    );
    const got = errors(src);
    expect(got.map((d) => d.code)).toEqual(["E_ZONE_FILL_CONFLICT"]);
    expect(at(src, got[0]!)).toBe(`"${SAND}"`);
    expect(at(src, got[0]!.relatedSpans![0]!)).toBe(`"${BLUE}"`);
    // Its hint, followed, leaves one colour.
    expect(got[0]!.hints!.join()).toContain("delete this `fill`");
    const [s] = draw(src.replace(` fill "${SAND}"`, ""));
    expect(swatches(plansLegend(s!))).toEqual([]);
    expect(new Set(Object.values(tints(s!)))).toEqual(new Set([BLUE]));
  });

  it("a conflict across files names the file of each colour", () => {
    const world: World = {
      read: (p: string) =>
        p.endsWith("lib.arch")
          ? `component bays() { zone u fill "${SAND}" { outdoor paving at (0,0) size 1000x1000 } }`
          : null,
    } as unknown as World;
    const src = `plan "P" {\n  units mm\n  import "lib.arch": bays\n  zone u fill "${BLUE}" { }\n  bays()\n}\n`;
    const got = compile(src, { noCache: true, world }).diagnostics.filter((d) => d.code === "E_ZONE_FILL_CONFLICT");
    expect(got).toHaveLength(1);
    expect(got[0]!.file).toMatch(/lib\.arch$/);
    const [first] = got[0]!.relatedSpans!;
    expect(first!.file).toBeUndefined();
    expect(src.slice(first!.span.start, first!.span.end)).toBe(`"${BLUE}"`);
  });

  it("fmt keeps the clause and its spelling, and is idempotent", () => {
    const once = format(plan(`  zone u "Unit"   fill   "#B9d9Fa"  { }`));
    expect(once).toContain('zone u "Unit" fill "#B9d9Fa" {');
    expect(format(once)).toBe(once);
  });
});

/** A scene with an empty legend stand-in, for a plan that asked for none. */
function plansLegend(s: Compiled): Compiled {
  expect(legendOf(s) ?? null).toBeNull();
  return { ...s, chrome: { tables: { legend: { x0: 0, y0: 0, w: 0, h: 0 } } } } as unknown as Compiled;
}

suite("names in the legend", () => {
  const CELLS = 17;
  const row = (label: string): string =>
    names(
      draw(plan(`  legend\n  zone u "${label}" fill "${BLUE}" { outdoor paving at (0,0) size 1000x1000 }`))[0]!,
    )![1]!;

  it("falls back to the path, keeps 17 cells whole and cuts one more", () => {
    expect(charsIn(LEGEND_NAME)).toBe(CELLS);
    expect(row("")).toBe("u");
    expect(row("a".repeat(CELLS))).toBe("a".repeat(CELLS));
    expect(row("a".repeat(CELLS + 1))).toBe(`${"a".repeat(CELLS - 3)}...`);
  });

  it("a wide name is cut to the same width and never holds half a character", () => {
    const cut = row("北京市朝阳区第八单元停车位");
    expect(cut.length).toBeLessThan(CELLS);
    expect(cut).toMatch(/^北京市.*\.\.\.$/);
    for (let lead = 0; lead < 4; lead++) {
      const name = row(`${"a".repeat(11 + lead)}${"😀".repeat(9)}`);
      expect(name).toMatch(/\.\.\.$/);
      expect(name).not.toMatch(/\p{Surrogate}/u);
      expect(name.length).toBeLessThanOrEqual(CELLS);
    }
    // One across the 64-character edge of what is read.
    expect(legendZoneName(`${"\u1160".repeat(63)}😀b`)).not.toMatch(/\p{Surrogate}/u);
  });

  it("a name going on past what is read is cut, even where what is read takes no width", () => {
    const marks = `a${"\u0301".repeat(500)}`;
    expect(legendZoneName(marks)).toMatch(/\.\.\.$/);
    expect(legendZoneName(marks).length).toBeLessThanOrEqual(CELLS);
    const run = withStepMeter(0, () => legendZoneName("w".repeat(60_000)));
    expect(run.used).toBe(64);
    expect("value" in run && run.value).toBe(`${"w".repeat(CELLS - 3)}...`);
  });

  it("a 60,000-character label adds a bounded line to the drawing and stays whole in describe()", () => {
    const label = "w".repeat(60_000);
    const src = (l: string): string =>
      plan(`  legend\n  zone u "${l}" fill "${BLUE}" { outdoor paving at (0,0) size 1000x1000 }`);
    expect(compile(src(label)).svg.length - compile(src("w")).svg.length).toBeLessThan(100);
    expect(describe(src(label)).zones![0]!.label).toBe(label);
  });

  it("a path spelled like a sheet word is not worded or widened by it, and equal names never merge", () => {
    const src = plan(
      `  legend\n  sheet text { paving "Betonsteinpflaster im Hof" }\n  zone paving fill "${BLUE}" { outdoor lawn at (0,0) size 1000x1000 }\n  zone b "paving" fill "${BLUE}" { outdoor lawn at (1000,0) size 1000x1000 }`,
    );
    const [s] = draw(src);
    expect(names(s!)).toEqual(["grass", "paving", "paving"]);
    expect(legendOf(s!)!.w).toBe(legendOf(draw(src.replace(/ {2}sheet text.*\n/, ""))[0]!)!.w);
  });
});

/** `n` zones, each colouring one plain paving rectangle; the first `plain` of them write no `fill`. */
const lot = (n: number, plain = 0): string =>
  Array.from({ length: n }, (_, i) => {
    const fill = i < plain ? "" : ` fill "#${i.toString(16).padStart(6, "0")}"`;
    return `zone z${i}${fill} { outdoor paving at (${(i % 100) * 1000},${Math.floor(i / 100) * 1000}) size 900x900 }`;
  }).join("\n");
const resolved = (src: string) => {
  const r = resolveAll(parse(src).plan!);
  return r.levels.length > 0 ? r.levels : [{ ir: r.ir, level: undefined }];
};

suite("work", () => {
  const N = 5000;

  it("5,000 surfaces in 5,000 coloured zones: visits, entries, steps and drawing units", () => {
    const { ir } = resolved(plan(`  legend\n${lot(N)}`))[0]!;
    // Every element handed out by an iteration, counted apart from the charge.
    let visits = 0;
    const counted = <T>(xs: readonly T[]): readonly T[] =>
      ({
        *[Symbol.iterator]() {
          for (const x of xs) {
            visits++;
            yield x;
          }
        },
      }) as unknown as readonly T[];
    const run = withStepMeter(0, () => zoneFills(counted(ir.zones!), counted(ir.elements)));
    expect(visits).toBe(3 * N);
    const got = "value" in run ? run.value : undefined;
    expect(got!.rows).toHaveLength(N);
    expect(got).toEqual(ir._zoneFills);
    // 2 per zone indexed, 3 and its path per surface, 2 and its name per row: 7N and each path twice.
    const paths = ir.zones!.reduce((n, z) => n + z.path.length, 0);
    expect(run.used).toBe(7 * N + 2 * paths);

    const units = ir.elements.reduce((n, e) => n + drawUnits(e, BUILTIN_REGISTRY), 0);
    expect(units + storeyPassUnits(ir, BUILTIN_REGISTRY)).toBe(70_009);
    expect(units).toBe(9 * N);
  });

  it("the whole resolution pays a small fixed number of steps per coloured zone", () => {
    const steps = (src: string): number => evaluationSteps(resolveAll(parse(src).plan!));
    const extra = (n: number): number => {
      const src = plan(`  paper A0\n  legend\n${lot(n)}`);
      return (steps(src) - steps(blank(src))) / n;
    };
    expect(extra(200)).toBeLessThan(60);
    expect(extra(1600)).toBeLessThan(extra(200) * 1.5);
  });

  it("5,000 coloured zones draw within the estimate", { timeout: 30_000 }, () => {
    const [s] = draw(plan(`  legend\n${lot(N)}`));
    expect(legendOf(s!)!.entries).toHaveLength(N + 1);
    const primitives = 70_009 - 4 * N;
    // Tint, hatch and edge per surface; a rule, a swatch and a name per row.
    expect(s!.nodes.length).toBeGreaterThanOrEqual(6 * N);
    expect(s!.nodes.length).toBeLessThanOrEqual(primitives);
  });

  it("the drawing budget admits 300,000 units and refuses 300,001", { timeout: 30_000 }, () => {
    // Four storeys of 70,009, then 9 for the fifth's legend, 14 a coloured surface and 9 a plain one.
    const building = (coloured: number, plain: number): string =>
      plan(
        `  legend\n${[N, N, N, N].map((n, k) => `level ${k} {\n${lot(n)}\n}`).join("\n")}\nlevel 4 {\n${lot(coloured + plain, plain)}\n}`,
      );
    const verdict = (src: string) => {
      const room = { units: Number.NaN };
      const d = drawBudgetDiagnostic(resolved(src), BUILTIN_REGISTRY, undefined, 0, room);
      return { code: d?.code, total: MAX_DRAW_UNITS - room.units };
    };
    expect(verdict(building(1417, 13))).toEqual({ code: undefined, total: 300_000 });
    const over = building(1419, 10);
    expect(verdict(over)).toEqual({ code: "E_DRAWING_LIMIT", total: 300_001 });
    for (const drawingOnly of [false, true])
      expect(compile(over, { drawingOnly }).diagnostics.map((d) => d.code)).toEqual(["E_DRAWING_LIMIT"]);
  });
});
