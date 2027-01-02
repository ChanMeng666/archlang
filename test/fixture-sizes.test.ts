/** `fixtureSizes()` / `manifest --fixtures` (RM9.1034): the catalogue's figures as data, held to what the compiler and `lint` do with each word. */

import { describe as suite, expect, it } from "vitest";
import { buildManifest, compile, describe, fixtureSizes, lint, planToJson } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

const sizes = fixtureSizes();
const sole = (clause: string) => `plan "F" { room id=r at (0,0) size 20000x20000 furniture id=f ${clause} }`;

suite("fixtureSizes", () => {
  it("has one row for each word the manifest names", () => {
    expect(sizes.fixtures.map((f) => f.category).sort()).toEqual([...buildManifest("0").fixtureCategories].sort());
  });

  it("the default size, its absence and the front are what a compiled plan shows, for every word", () => {
    const sized = { yes: 0, no: 0, front: 0 };
    for (const f of sizes.fixtures) {
      const src = sole(`${f.category} at (5000,5000)`);
      const s = describe(src, { facts: ["clearances"] });
      if (f.default_size === null) {
        sized.no++;
        expect(
          s.diagnostics.map((d) => d.code),
          f.category,
        ).toContain("E_FURN_SIZE");
        continue;
      }
      sized.yes++;
      expect(s.ok, f.category).toBe(true);
      const { width: w, height: h } = planToJson(src).json!.furniture[0]!;
      expect({ along: w, depth: h }, f.category).toEqual(f.default_size);
      const row = s.clearances!.furniture!.find((c) => c.id === "f")!;
      expect(row.catalogue_front_mm ?? null, f.category).toBe(f.front_clear);
      if (f.front_clear !== null) sized.front++;
    }
    expect(sized.yes).toBeGreaterThan(100);
    expect(sized.no).toBeGreaterThan(10);
    expect(sized.front).toBeGreaterThan(10);
  }, 30_000);

  it("`front_clear` is the depth at which `lint` starts to warn, for every word", () => {
    const asked = { some: 0, none: 0 };
    for (const f of sizes.fixtures) {
      const { along, depth } = f.default_size ?? { along: 1000, depth: 500 };
      // A plain box in front, `gap` mm from the edge opposite the back.
      const warns = (gap: number) =>
        lint(`plan "F" { room id=r at (0,0) size 30000x30000
          furniture id=f ${f.category} at (9000,9000) size ${along}x${depth}
          furniture id=g box at (9000,${9000 + depth + gap}) size ${along}x500 }`).some(
          (d) => d.code === "W_FURN_CLEARANCE",
        );
      if (f.front_clear === null) {
        asked.none++;
        expect(warns(1), f.category).toBe(false);
        continue;
      }
      asked.some++;
      expect(warns(f.front_clear), `${f.category} with its clearance`).toBe(false);
      // `lint` lets a front be 1 mm short, in every kind.
      expect(warns(f.front_clear - 2), `${f.category} 2 mm short`).toBe(true);
    }
    expect(asked.some).toBeGreaterThan(10);
    expect(asked.none).toBeGreaterThan(10);
  }, 30_000);

  it("the sizes are the ones before the plan's `grid` rounds them", () => {
    const on50 = (size: string) =>
      compile(`plan "F" { grid 50 furniture id=f desk at (0,0) size ${size} }`).diagnostics.map((d) => d.code);
    expect(on50("20x600")).toContain("E_FURN_SIZE");
    expect(on50("30x600")).not.toContain("E_FURN_SIZE");
    const odd = sizes.fixtures.find((f) => f.default_size !== null && f.default_size.depth === 80)!;
    const src = `plan "F" { grid 50 furniture id=f ${odd.category} at (0,0) }`;
    expect(planToJson(src).json!.furniture[0]!.height).toBe(100);
  });

  it("an alias has the figures of its family", () => {
    const by = new Map(sizes.fixtures.map((f) => [f.category, f]));
    const aliases = sizes.fixtures.filter((f) => f.alias_of !== undefined);
    expect(aliases.length).toBeGreaterThan(50);
    for (const { category, alias_of, ...figures } of aliases) {
      const { category: _c, ...family } = by.get(alias_of!)!;
      expect(figures, category).toEqual(family);
    }
  });

  it("`size_limits` are the sizes the compiler takes and refuses", () => {
    const { over, up_to } = sizes.size_limits;
    const codes = (w: number) =>
      compile(`plan "F" { furniture id=f desk at (0,0) size ${w}x600 }`).diagnostics.map((d) => d.code);
    expect(codes(up_to)).not.toContain("E_OUT_OF_RANGE");
    expect(codes(up_to + 1)).toContain("E_OUT_OF_RANGE");
    expect(codes(over)).toContain("E_FURN_SIZE");
    expect(codes(over + 1)).not.toContain("E_FURN_SIZE");
  });

  const codesOf = (clause: string) => lint(sole(clause)).map((d) => d.code);

  it("`long_side` and `smallest` are where `lint` warns, for every word", () => {
    const n = { long: 0, small: 0 };
    for (const f of sizes.fixtures) {
      if (f.long_side) n.long++;
      const [long, short] = [1250, 1000];
      const turned = f.long_side === "along" ? `${short}x${long}` : `${long}x${short}`;
      expect(
        codesOf(`${f.category} at (5000,5000) size ${turned}`).includes("W_FOOTPRINT_TRANSPOSED"),
        f.category,
      ).toBe(f.long_side !== undefined);
      const { length, width } = f.smallest ?? { length: 300, width: 200 };
      const under = (l: number, w: number) =>
        codesOf(`${f.category} at (5000,5000) size ${w}x${l}`).includes("W_BED_UNDERSIZED");
      if (f.smallest) n.small++;
      expect(under(length, width), `${f.category} at its smallest`).toBe(false);
      expect(under(length - 1, width), f.category).toBe(f.smallest !== undefined);
      expect(under(length, width - 1), f.category).toBe(f.smallest !== undefined);
    }
    expect(n.long).toBeGreaterThan(20);
    expect(n.small).toBeGreaterThan(0);
  }, 30_000);

  it("`sits` is how `lint` lets two pieces share a place, for every word", () => {
    // What is under or over a piece never collides with a `desk`; a hung one clears a `sideboard` and not a `desk`.
    const SITS = { floor: [true, true], hung: [true, false], underlay: [false, false], overhead: [false, false] };
    const n = { floor: 0, hung: 0, underlay: 0, overhead: 0 };
    const over = (category: string, other: string) =>
      codesOf(`${category} at (5000,5000) size 900x900 furniture id=o ${other} at (5000,5000) size 900x900`).includes(
        "W_FURNITURE_OVERLAP",
      );
    for (const { category, sits } of sizes.fixtures) {
      n[sits]++;
      expect([over(category, "desk"), over(category, "sideboard")], `${category} ${sits}`).toEqual(SITS[sits]);
      // Two in one layer meet, and a rug and a wall cabinet do not.
      expect(over(category, "rug"), category).toBe(sits === "underlay");
      expect(over(category, "wall_cabinet"), category).toBe(sits === "overhead");
    }
    expect(n.floor).toBeGreaterThan(100);
    expect(
      [n.hung, n.underlay, n.overhead].every((k) => k > 0),
      JSON.stringify(n),
    ).toBe(true);
    const of = (category: string) => sizes.fixtures.find((f) => f.category === category)!.sits;
    expect(["sofa", "rug", "wall_cabinet", "range_hood", "tv"].map(of)).toEqual([
      "floor",
      "underlay",
      "overhead",
      "overhead",
      "hung",
    ]);
    // Hung on a wall, but not marked so: the overlap check takes them as standing, and the docs say what `floor` means.
    expect(["urinal", "whiteboard", "towel_rail"].map(of)).toEqual(["floor", "floor", "floor"]);
  }, 30_000);

  it("hands out its own objects, so a caller cannot change the catalogue", () => {
    fixtureSizes().fixtures[0]!.default_size!.along = 1;
    expect(fixtureSizes()).toEqual(sizes);
  });
});

suite("manifest --fixtures", () => {
  it("prints the library's figures, and the plain manifest is the one it was", async () => {
    const json = await runArch(["manifest", "--fixtures", "--json"]);
    expect(json.status).toBe(0);
    expect(JSON.parse(json.stdout)).toEqual(sizes);
    const text = (await runArch(["manifest", "--fixtures"])).stdout.trimEnd().split("\n");
    expect(text).toHaveLength(sizes.fixtures.length + 1);
    expect(text.find((l) => l.startsWith("wc "))).toMatch(/400x700, 450 clear in front/);
    expect(text.find((l) => l.startsWith("rug "))).toMatch(/, lies under other pieces/);
    expect(text.find((l) => l.startsWith("range_hood "))).toMatch(/, hangs above/);
    expect(text.find((l) => l.startsWith("tv "))).toMatch(/, hangs clear of the floor/);
    expect(text.filter((l) => /, (lies|hangs) /.test(l))).toHaveLength(
      sizes.fixtures.filter((f) => f.sits !== "floor").length,
    );
    expect(JSON.parse((await runArch(["manifest", "--json"])).stdout)).not.toHaveProperty("fixtures");
  });
});
