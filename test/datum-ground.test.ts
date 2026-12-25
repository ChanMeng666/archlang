/**
 * `datum level <n>` and `site { … ground <mm> }` (borrow plan BW11, issue #1106): what each storey's
 * `describe().heights` reports, that nothing else moves (the drawing, the 3D-feeding `--view`, `lint()`),
 * the refusals, the printer, and Plan JSON's `dropped` rows. The case is gerontec's measured house,
 * `test/stair-facts-fixtures/haus_winders.arch` (basement `level -1`, ground floor `level 0`, upper
 * floor `level 1`), with the forms appended in this file, never in the fixture. The byte-identity law is
 * `test/datum-ground-byte-identity.test.ts`.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, format, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { planToJson } from "../src/plan-json.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

const HAUS = readFileSync(join(ROOT, "test/stair-facts-fixtures/haus_winders.arch"), "utf8");
/** The house with `lines` written last in its plan body, so every span before them is unchanged. */
const haus = (lines: string): string => {
  const end = HAUS.lastIndexOf("}");
  return HAUS.slice(0, end) + lines + HAUS.slice(end);
};

type Heights = Record<string, unknown>;
/** Each storey's `heights` block without its walls, lowest storey first. */
const heightsOf = (src: string): Heights[] => {
  const d = describe(src) as unknown as { heights?: Heights; levels?: { heights?: Heights }[] };
  const blocks = d.levels ? d.levels.map((l) => l.heights) : [d.heights];
  return blocks.map((h) => {
    const { walls: _walls, ...rest } = h ?? {};
    return rest;
  });
};
const diagnosticsOf = (src: string) => compile(src, { noCache: true }).diagnostics;
const codesOf = (src: string): string[] => diagnosticsOf(src).map((d) => d.code ?? "");
/** Every storey's SVG, in page order. */
const pagesOf = (src: string, opts: { view?: "iso" } = {}): string[] => {
  const o = compile(src, { noCache: true, ...opts });
  return o.pages ? o.pages.map((p) => p.svg) : [o.svg];
};

suite("datum: the storey whose floor is ±0", () => {
  it("without a datum the house reports elevations from its lowest floor (the basement)", () => {
    expect(codesOf(HAUS)).toEqual([]);
    expect(heightsOf(HAUS)).toEqual([
      { storey_height: 2510, elevation: 0 },
      { storey_height: 2660, elevation: 2510 },
      { storey_height: 2660, elevation: 5170 },
    ]);
  });

  it("a datum on the lowest storey changes nothing: the whole summary is the one without it", () => {
    const src = haus("  datum level -1\n");
    expect(codesOf(src)).toEqual([]);
    expect(JSON.stringify(describe(src))).toBe(JSON.stringify(describe(HAUS)));
  });

  it("a datum on the ground floor puts it at 0, the basement below it and the upper floor above", () => {
    const src = haus("  datum level 0\n");
    expect(codesOf(src)).toEqual([]);
    expect(heightsOf(src)).toEqual([
      { storey_height: 2510, elevation: -2510 },
      { storey_height: 2660, elevation: 0 },
      { storey_height: 2660, elevation: 2660 },
    ]);
  });

  it("a datum on the top storey makes every storey below it negative, summed from the datum down", () => {
    expect(heightsOf(haus("  datum level 1\n")).map((h) => h.elevation)).toEqual([-5170, -2660, 0]);
  });

  it("draws nothing, moves no `--view`, lints nothing: only `describe()` reads it", () => {
    const src = haus("  datum level 0\n");
    expect(pagesOf(src)).toEqual(pagesOf(HAUS));
    expect(pagesOf(src, { view: "iso" })).toEqual(pagesOf(HAUS, { view: "iso" }));
    expect(JSON.stringify(lint(src))).toBe(JSON.stringify(lint(HAUS)));
  }, 30_000);

  it("opens the `heights` block on a plan that authors no height, the doors keeping no head", () => {
    const src = `plan "P" {
  units mm
  datum level 1
  level 0 { room id=a at (0,0) size 4000x3000 }
  level 1 { room id=b at (0,0) size 4000x3000 }
}
`;
    expect(codesOf(src)).toEqual([]);
    expect(heightsOf(src)).toEqual([
      { storey_height: 3000, elevation: -3000 },
      { storey_height: 3000, elevation: 0 },
    ]);
  });

  it("the last `datum` written wins, as for `height`", () => {
    expect(heightsOf(haus("  datum level 1\n  datum level 0\n")).map((h) => h.elevation)).toEqual([-2510, 0, 2660]);
  });

  it("is read whatever the source order: before the levels it names", () => {
    const src = HAUS.replace("  north up\n", "  north up\n  datum level 0\n");
    expect(codesOf(src)).toEqual([]);
    expect(heightsOf(src).map((h) => h.elevation)).toEqual([-2510, 0, 2660]);
  });
});

suite("datum: the refusals", () => {
  it("E_DATUM_LEVEL on a storey the plan does not declare, spanned on the line, never thrown", () => {
    const src = haus("  datum level 5\n");
    const d = diagnosticsOf(src).filter((x) => x.code === "E_DATUM_LEVEL");
    expect(d).toHaveLength(1);
    expect(d[0]!.severity).toBe("error");
    expect(src.slice(d[0]!.span!.start, d[0]!.span!.end)).toBe("datum level 5");
    expect(d[0]!.message).toContain("its levels: -1, 0, 1");
    expect(describe(src).ok).toBe(false);
  });

  it("E_DATUM_LEVEL on a single-storey plan, whose one storey is already its datum", () => {
    const src = `plan "P" {\n  units mm\n  datum level 0\n  room id=a at (0,0) size 4000x3000\n}\n`;
    const d = diagnosticsOf(src).filter((x) => x.code === "E_DATUM_LEVEL");
    expect(d).toHaveLength(1);
    expect(d[0]!.message).toContain("single-storey");
  });

  it("inside a `level` it is a plan-level statement, refused where it stands", () => {
    const src = `plan "P" {\n  units mm\n  level 0 {\n    datum level 0\n    room id=a at (0,0) size 4000x3000\n  }\n}\n`;
    const d = diagnosticsOf(src).find((x) => x.message.includes("plan-level statement"));
    expect(d?.code).toBe("E_PARSE");
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe("datum level 0");
  });

  it("is read on one line: a stray `datum` never swallows the `level` block on the next line", () => {
    const src = `plan "P" {\n  units mm\n  datum\n  level 0 "G" { room id=a at (0,0) size 4000x3000 }\n  level 1 { room id=b at (0,0) size 4000x3000 }\n}\n`;
    const { plan } = parse(src, BUILTIN_REGISTRY);
    expect(plan?.datum).toBe(undefined);
    expect(plan?.body.filter((s) => s.kind === "level").length).toBe(2);
    expect(codesOf(src)).not.toContain("E_DATUM_LEVEL");
    // …and `datum level` with its number on the next line is no `datum` either.
    const split = `plan "P" {\n  units mm\n  datum level\n  0\n  level 0 { room id=a at (0,0) size 4000x3000 }\n}\n`;
    expect(parse(split, BUILTIN_REGISTRY).plan?.datum).toBe(undefined);
  });

  it("prints a huge storey number in plain digits, through `num-format`", () => {
    const d = diagnosticsOf(haus("  datum level 1000000000000000000000\n")).find((x) => x.code === "E_DATUM_LEVEL");
    expect(d?.message).toContain("`datum level 1000000000000000000000`");
  });

  it("a fractional storey number is a parse error, as in a `level` header", () => {
    const src = haus("  datum level 0.5\n");
    expect(diagnosticsOf(src).some((x) => x.message.includes("whole number"))).toBe(true);
  });
});

suite("site ground: one constant outdoor ground level", () => {
  it("every storey reports it, relative to the datum, after its elevation", () => {
    const src = haus("  datum level 0\n  site { street south ground -450 }\n");
    expect(codesOf(src)).toEqual([]);
    expect(heightsOf(src)).toEqual([
      { storey_height: 2510, elevation: -2510, ground: -450 },
      { storey_height: 2660, elevation: 0, ground: -450 },
      { storey_height: 2660, elevation: 2660, ground: -450 },
    ]);
    const d = describe(src) as unknown as { heights: Record<string, unknown> };
    expect(Object.keys(d.heights)).toEqual(["storey_height", "elevation", "ground", "walls"]);
  });

  it("draws nothing and lints nothing a `site` without it does not", () => {
    const withGround = haus("  site { street south ground -450 }\n");
    const without = haus("  site { street south }\n");
    expect(pagesOf(withGround)).toEqual(pagesOf(without));
    expect(JSON.stringify(lint(withGround))).toBe(JSON.stringify(lint(without)));
  }, 60_000);

  it("opens the `heights` block on a single-storey plan that authors no height", () => {
    const src = `plan "P" {\n  units mm\n  site { street north ground 1200.5 }\n  room id=a at (0,0) size 4000x3000\n}\n`;
    expect(codesOf(src)).toEqual([]);
    expect(heightsOf(src)).toEqual([{ storey_height: 3000, elevation: 0, ground: 1200.5 }]);
  });

  it("E_GROUND_RANGE beyond ±100 m, spanned on the clause; ±100 m itself is legal", () => {
    const src = `plan "P" {\n  units mm\n  site { street south ground -100001 }\n  room id=a at (0,0) size 4000x3000\n}\n`;
    const d = diagnosticsOf(src).filter((x) => x.code === "E_GROUND_RANGE");
    expect(d).toHaveLength(1);
    expect(src.slice(d[0]!.span!.start, d[0]!.span!.end)).toBe("ground -100001");
    expect(codesOf(src.replace("-100001", "-100000"))).toEqual([]);
  });
});

suite("the printer and Plan JSON", () => {
  it("`fmt` prints both forms back, and the result is a fixed point that describes alike", () => {
    const src = haus("  datum level 0\n  site { street south ground -450 }\n");
    const out = format(src);
    expect(out).toContain("datum level 0");
    expect(out).toContain("ground -450");
    expect(format(out)).toBe(out);
    expect(heightsOf(out)).toEqual(heightsOf(src));
  });

  it("Plan JSON names both in its `dropped` rows", () => {
    const rows = planToJson(haus("  datum level 0\n  site { street south ground -450 }\n")).dropped ?? [];
    expect(rows.filter((r) => r.clause === "datum" || r.clause === "site ground")).toEqual([
      { clause: "datum", count: 1, text: "datum level 0" },
      { clause: "site ground", count: 1, text: "ground -450" },
    ]);
  });
});
