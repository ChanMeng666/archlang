/**
 * `site { … datum <mm> "<system>" }` (BW15.1, issue #1106): ±0's absolute elevation and its vertical
 * datum's name, a label. What each storey's `describe().heights` reports, that nothing else moves (law
 * 2 of the design, `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 5: SVG, `--view`,
 * `lint()`, `compile().diagnostics` and Plan JSON equal the same source with the clause blanked out,
 * but for `W_DATUM_LOWEST_STOREY` on a plan with a basement and no `datum level` (RM9.125);
 * `describe()` differs only in `heights`), the refusals (`E_SITE_DATUM`, at the bound and just over it),
 * the printer and Plan JSON's `dropped` row. The case is gerontec's measured house,
 * `test/stair-facts-fixtures/haus_winders.arch`, with the forms appended here, never in the fixture.
 * The byte-identity law for plans without the field is `test/site-datum-byte-identity.test.ts`.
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
/** A single-storey plan that authors no height, with `site` as its site block. */
const single = (site: string): string =>
  `plan "P" {\n  units mm\n  site { ${site} }\n  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n  room id=a at (0,0) size 4000x3000 label "Garage" uses garage\n  door id=d at (2000,3000) width 900 wall w\n}\n`;

const CLAUSE = 'datum 680960 "DHHN2016"';

type Heights = Record<string, unknown>;
type Summary = { heights?: Heights; levels?: { heights?: Heights }[] } & Record<string, unknown>;
/** Each storey's `heights` block without its walls, lowest storey first. */
const heightsOf = (src: string): (Heights | undefined)[] => {
  const d = describe(src) as unknown as Summary;
  const blocks = d.levels ? d.levels.map((l) => l.heights) : [d.heights];
  return blocks.map((h) => {
    if (h === undefined) return undefined;
    const { walls: _walls, ...rest } = h;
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
/** The source with every `datum <mm> "<system>"` clause of its site overwritten by spaces, so every
 *  UTF-16 offset and line after it is unchanged. */
const blanked = (src: string, clause = CLAUSE): string => src.split(clause).join(" ".repeat(clause.length));
/** A summary's `diagnostics` less `W_DATUM_LOWEST_STOREY` (RM9.125), which a `datum` on a plan with a
 *  basement and no `datum level` adds; where it is raised is pinned in the diagnostics law below. */
const lessLowest = (k: string, v: unknown): unknown =>
  k === "diagnostics" && Array.isArray(v) ? v.filter((d: { code?: string }) => d.code !== "W_DATUM_LOWEST_STOREY") : v;
/** `describe()`'s JSON with every `heights` block (top level and per storey) left out. */
const withoutHeights = (src: string): string =>
  JSON.stringify(describe(src), (k, v) => (k === "heights" ? undefined : lessLowest(k, v)));
/** `describe()`'s JSON with only the two keys this field adds left out. */
const withoutDatumKeys = (src: string): string =>
  JSON.stringify(describe(src), (k, v) =>
    k === "datum_absolute" || k === "datum_system" ? undefined : lessLowest(k, v),
  );

suite("site datum: what `describe().heights` reports", () => {
  it("every storey reports it, right after its elevation, the elevations and ground untouched", () => {
    const src = haus(`  datum level 0\n  site { street south ground -450 ${CLAUSE} }\n`);
    expect(codesOf(src)).toEqual([]);
    const datum = { datum_absolute: 680960, datum_system: "DHHN2016" };
    expect(heightsOf(src)).toEqual([
      { storey_height: 2510, elevation: -2510, ...datum, ground: -450 },
      { storey_height: 2660, elevation: 0, ...datum, ground: -450 },
      { storey_height: 2660, elevation: 2660, ...datum, ground: -450 },
    ]);
    const d = describe(src) as unknown as Summary;
    for (const l of d.levels!)
      expect(Object.keys(l.heights!).slice(0, 5)).toEqual([
        "storey_height",
        "elevation",
        "datum_absolute",
        "datum_system",
        "ground",
      ]);
  });

  it("opens the `heights` block on a plan that authors no height, the doors keeping no head", () => {
    const src = single(CLAUSE);
    expect(codesOf(src)).toEqual([]);
    const d = describe(src) as unknown as Summary & {
      doors: Record<string, unknown>[];
    };
    expect(Object.keys(d.heights!)).toEqual(["storey_height", "elevation", "datum_absolute", "datum_system", "walls"]);
    expect(heightsOf(src)).toEqual([
      {
        storey_height: 3000,
        elevation: 0,
        datum_absolute: 680960,
        datum_system: "DHHN2016",
      },
    ]);
    expect(d.doors.every((x) => !("head" in x))).toBe(true);
    // The heights gate of Plan JSON and the openings stays shut: no `storey_height`, no `head`.
    expect(JSON.stringify(planToJson(src))).not.toContain("storey_height");
    expect(heightsOf(blanked(src))).toEqual([undefined]);
  });

  it("a site with no street carries it too, and it alone makes the block a site", () => {
    const src = single(CLAUSE);
    expect(parse(src, BUILTIN_REGISTRY).plan?.siteWithoutStreet?.datum).toMatchObject({
      mm: 680960,
      system: "DHHN2016",
    });
    expect(codesOf(src)).not.toContain("E_SITE_NO_STREET");
  });

  it("is reported as written: negative, with three decimals, a unit suffix folded to mm", () => {
    expect(heightsOf(single('datum -412.125 "EPSG:5783"'))[0]).toMatchObject({
      datum_absolute: -412.125,
      datum_system: "EPSG:5783",
    });
    expect(heightsOf(single('datum 680.96m "DHHN2016"'))[0]).toMatchObject({
      datum_absolute: 680960,
    });
    expect(heightsOf(single('datum -0 "X"'))[0]).toMatchObject({
      datum_absolute: 0,
    });
  });
});

suite("site datum: draws nothing, lints nothing, adds to nothing (design § 5, law 2)", () => {
  const CASES: [string, string][] = [
    [
      "the three-storey house, with a datum storey and a ground",
      haus(`  datum level 0\n  site { street south ground -450 ${CLAUSE} }\n`),
    ],
    ["the house, the datum written first in a site without a street", haus(`  site { ${CLAUSE} hemisphere south }\n`)],
    ["a single storey that authors no height", single(`street east ${CLAUSE}`)],
    [
      "a single storey with a boundary and a ground",
      single(`boundary (-1000,-1000) (5000,-1000) (5000,4000) (-1000,4000) ground -130 ${CLAUSE}`),
    ],
  ];

  it.each(CASES)(
    "%s: SVG, `--view`, lint, diagnostics and Plan JSON equal the clause blanked out",
    (_name, src) => {
      const without = blanked(src);
      expect(without).not.toContain("datum 680960");
      expect(pagesOf(src)).toEqual(pagesOf(without));
      expect(pagesOf(src, { view: "iso" })).toEqual(pagesOf(without, { view: "iso" }));
      expect(JSON.stringify(lint(src))).toBe(JSON.stringify(lint(without)));
      // RM9.125: a `datum` on a plan with a storey below level 0 and no `datum level` is measured from
      // the basement's floor, and the compile says so (`W_DATUM_LOWEST_STOREY`, on the `datum` keyword):
      // the house written without `datum level 0` gains exactly that one warning, and nothing else moves.
      const all = diagnosticsOf(src);
      const lowest = all.filter((d) => d.code === "W_DATUM_LOWEST_STOREY");
      const basement = src.includes("level -1") && !src.includes("datum level");
      expect(lowest.map((d) => src.slice(d.span!.start, d.span!.end))).toEqual(basement ? ["datum"] : []);
      expect(JSON.stringify(all.filter((d) => d.code !== "W_DATUM_LOWEST_STOREY"))).toBe(
        JSON.stringify(diagnosticsOf(without)),
      );
      const doc = planToJson(src);
      expect(doc.dropped?.filter((r) => r.clause === "site datum")).toHaveLength(1);
      // Its diagnostics are compile()'s, which gain `W_DATUM_LOWEST_STOREY` (RM9.125), pinned above.
      const rest = {
        ...doc,
        diagnostics: doc.diagnostics.filter((d) => d.code !== "W_DATUM_LOWEST_STOREY"),
        dropped: doc.dropped?.filter((r) => r.clause !== "site datum"),
      };
      if (rest.dropped?.length === 0) delete rest.dropped;
      expect(JSON.stringify(rest)).toBe(JSON.stringify(planToJson(without)));
    },
    30_000,
  );

  it.each(CASES)("%s: `describe()` differs only in `heights`, and there only by the two keys", (_name, src) => {
    const without = blanked(src);
    expect(withoutHeights(src)).toBe(withoutHeights(without));
    expect(withoutHeights(src)).not.toBe(JSON.stringify(describe(src)));
    // Where the block was already open, it is the same block plus the two keys.
    if (heightsOf(without)[0] !== undefined) expect(withoutDatumKeys(src)).toBe(JSON.stringify(describe(without)));
  });
});

suite("site datum: the refusals", () => {
  /** The `E_SITE_DATUM` diagnostics of a single-storey plan, as the text each spans. */
  const refusals = (clause: string): string[] => {
    const src = single(`street south ${clause}`);
    return diagnosticsOf(src)
      .filter((d) => d.code === "E_SITE_DATUM")
      .map((d) => src.slice(d.span!.start, d.span!.end));
  };

  it("±10 000 000 mm itself is legal, one micrometre or one millimetre beyond is not", () => {
    expect(codesOf(single('datum 10000000 "X"'))).toEqual([]);
    expect(codesOf(single('datum -10000000 "X"'))).toEqual([]);
    expect(refusals('datum 10000000.001 "X"')).toEqual(['datum 10000000.001 "X"']);
    expect(refusals('datum -10000001 "X"')).toEqual(['datum -10000001 "X"']);
    const d = diagnosticsOf(single('datum 10000000.001 "X"')).find((x) => x.code === "E_SITE_DATUM")!;
    expect(d.severity).toBe("error");
    expect(d.message).toContain("outside ±10000000 mm (10 km)");
    expect(describe(single('datum 10000000.001 "X"')).ok).toBe(false);
  });

  it("a value without its vertical datum's name is refused, never accepted", () => {
    expect(refusals("datum 680960")).toEqual(["datum 680960"]);
    expect(refusals('datum 680960 ""')).toEqual(['datum 680960 ""']);
    expect(refusals('datum 680960 "   "')).toEqual(['datum 680960 "   "']);
    expect(diagnosticsOf(single("datum 680960"))[0]!.message).toContain("names no vertical datum");
    expect(diagnosticsOf(single('datum 680960 "  "'))[0]!.message).toContain("its name is blank");
    // A site with nothing else is still a site (no `E_SITE_NO_STREET` on top), and the field after
    // a nameless value is still read.
    expect(codesOf(single("datum 680960"))).toEqual(["E_SITE_DATUM"]);
    const next = single("datum 680960 street north");
    expect(codesOf(next)).toEqual(["E_SITE_DATUM"]);
    expect(parse(next, BUILTIN_REGISTRY).plan?.site?.street).toBe("north");
  });

  it("a refused value stops before the next field on its line, so that field is read or reported", () => {
    // A misspelt field after a nameless value is still reported as a field.
    const typo = single("datum 680960 strete north");
    const ds = diagnosticsOf(typo);
    expect(ds.map((d) => d.code)).toEqual(["E_SITE_DATUM", "E_PARSE"]);
    expect(typo.slice(ds[0]!.span!.start, ds[0]!.span!.end)).toBe("datum 680960");
    expect(ds[1]!.message).toContain('Unknown site field "strete"');
    // The `street` after a nameless value is read: what follows it is the street's own error, at
    // the `(` where its direction belongs, not more of the refused clause.
    const street = single("datum 5 street (0,0)->(1,0)");
    const ss = diagnosticsOf(street);
    expect(ss.map((d) => d.code)).toEqual(["E_SITE_DATUM", "E_PARSE"]);
    expect(street.slice(ss[0]!.span!.start, ss[0]!.span!.end)).toBe("datum 5");
    expect(ss[1]!.span!.start).toBe(street.indexOf("(0,0)->"));
    // A same-line boundary is read whole.
    const lot = single("datum 5 boundary (0,0) (1000,0) (1000,1000)");
    expect(codesOf(lot)).toEqual(["E_SITE_DATUM"]);
    expect(parse(lot, BUILTIN_REGISTRY).plan?.siteWithoutStreet?.boundary).toHaveLength(3);
  });

  it("a value that is not one literal number is refused, the binding never read", () => {
    const bound = (clause: string) =>
      single(`street south ${clause}`).replace("  units mm\n", "  units mm\n  let h = 5\n  let datum = 7\n");
    for (const clause of [
      'datum 1 + 2 "X"',
      'datum (5) "X"',
      'datum h "X"',
      'datum datum "X"',
      'datum "X"',
      'datum 5x3 "X"',
      // A number with a word glued to it is no literal.
      'datum 1_000 "X"',
    ]) {
      const src = bound(clause);
      const ds = diagnosticsOf(src).filter((d) => d.code === "E_SITE_DATUM");
      expect(ds.map((d) => src.slice(d.span!.start, d.span!.end))).toEqual([clause]);
      expect(ds[0]!.message).toContain("literal number");
      expect(codesOf(src)).toEqual(["E_SITE_DATUM"]);
    }
    // An exponent makes one literal, refused as itself and spanned on the number (RM1.5b).
    const exponent = bound('datum 1e3 "X"');
    const ds = diagnosticsOf(exponent);
    expect(ds.map((d) => d.code)).toEqual(["E_NUMBER_EXPONENT"]);
    expect(exponent.slice(ds[0]!.span!.start, ds[0]!.span!.end)).toBe("1e3");
  });

  it("at most three decimals of a millimetre, read off the literal (trailing zeros say nothing)", () => {
    expect(refusals('datum 1.2345 "X"')).toEqual(['datum 1.2345 "X"']);
    // The literal's text decides, not its parsed value (which rounds to a whole 1).
    expect(refusals('datum 1.00000000000000001 "X"')).toEqual(['datum 1.00000000000000001 "X"']);
    expect(diagnosticsOf(single('datum 1.2345 "X"'))[0]!.message).toContain("finer than 0.001 mm");
    expect(refusals('datum 680.9601234m "X"')).toEqual(['datum 680.9601234m "X"']);
    expect(codesOf(single('datum 1.2340 "X"'))).toEqual([]);
    expect(codesOf(single('datum 680.960123m "X"'))).toEqual([]);
  });

  it("a name of 1–64 code points", () => {
    expect(codesOf(single(`datum 1 "${"a".repeat(64)}"`))).toEqual([]);
    // Counted in code points: 64 astral characters are 128 UTF-16 units, and legal.
    expect(codesOf(single(`datum 1 "${"\u{1D538}".repeat(64)}"`))).toEqual([]);
    expect(refusals(`datum 1 "${"\u{1D538}".repeat(65)}"`)).toHaveLength(1);
    expect(refusals(`datum 1 "${"a".repeat(65)}"`)).toEqual([`datum 1 "${"a".repeat(65)}"`]);
    expect(diagnosticsOf(single(`datum 1 "${"a".repeat(65)}"`))[0]!.message).toContain("65 code points: at most 64");
  });

  it("a second `datum` is W_SETTING_REPEATED, the later wins; a refused one overrides nothing", () => {
    const src = single('datum 1 "A" datum 2 "B"');
    expect(codesOf(src)).toEqual(["W_SETTING_REPEATED"]);
    expect(heightsOf(src)[0]).toMatchObject({
      datum_absolute: 2,
      datum_system: "B",
    });
    const refused = single('datum 1 "A" datum 99999999999 "B"');
    const r = parse(refused, BUILTIN_REGISTRY);
    expect(r.diagnostics.map((d) => d.code)).toEqual(["E_SITE_DATUM"]);
    expect(r.plan?.siteWithoutStreet?.datum).toMatchObject({
      mm: 1,
      system: "A",
    });
  });
});

suite("site datum: the words", () => {
  it("`datum level <n>`, a binding and a room named `datum` keep their meaning beside it", () => {
    const src = haus(`  datum level 1\n  site { ${CLAUSE} }\n`).replace(
      "  north up\n",
      "  north up\n  let datum = 3\n  let up = datum + 1\n",
    );
    expect(codesOf(src)).toEqual([]);
    expect(heightsOf(src).map((h) => [h!.elevation, h!.datum_absolute])).toEqual([
      [-5170, 680960],
      [-2660, 680960],
      [0, 680960],
    ]);
    const room = single(CLAUSE).replace("room id=a", "room id=datum").replace("door id=d", "door id=datum_door");
    expect(codesOf(room)).toEqual([]);
  });
});

suite("site datum: the printer and Plan JSON", () => {
  it("`fmt` prints it back after `ground`, and the result is a fixed point that describes alike", () => {
    const src = haus(`  datum level 0\n  site { ${CLAUSE} street south ground -450 }\n`);
    const out = format(src);
    expect(out).toContain(`ground -450\n    ${CLAUSE}\n`);
    expect(format(out)).toBe(out);
    expect(heightsOf(out)).toEqual(heightsOf(src));
  });

  it("a name with quotes, braces and a backslash, and a negative fraction, read back as written", () => {
    const src = single('datum -680960.125 "a\\"b{c}\\\\d"');
    expect(heightsOf(src)[0]).toMatchObject({
      datum_absolute: -680960.125,
      datum_system: 'a"b{c}\\d',
    });
    const out = format(src);
    expect(format(out)).toBe(out);
    expect(heightsOf(out)).toEqual(heightsOf(src));
  });

  it("Plan JSON names it in its `dropped` rows", () => {
    const rows = planToJson(single(`street south ground -450 ${CLAUSE}`)).dropped ?? [];
    expect(rows.filter((r) => r.clause.startsWith("site "))).toEqual([
      { clause: "site ground", count: 1, text: "ground -450" },
      { clause: "site datum", count: 1, text: CLAUSE },
    ]);
  });
});
