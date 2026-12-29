/**
 * The counts `docs/furniture.md` writes out in prose equal what the code holds: the families and names of the
 * symbol catalogue, the outdoor families, the handed families, and the families the furnished example uses.
 */

import { resolve } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describe as describeSource } from "../src/index.js";
import { FIXTURE_CATEGORIES, fixtureGlyph } from "../src/elements/fixtures-glyphs.js";
import { CANONICAL_FIXTURES } from "../src/elements/fixture-families.js";
import { canonicalFixture } from "../src/elements/fixture-families.js";
import * as outdoorModule from "../src/elements/glyphs-outdoor.js";
import { marksEqual, mirrorNode } from "../src/elements/glyph-chirality.js";
import { defaultFootprint } from "../src/fixtures-catalog.js";
import { parse } from "../src/parser.js";
import { toScene } from "../src/scene-plain.js";
import type { RenderSizes } from "../src/scene.js";
import { DEFAULT_THEME } from "../src/theme.js";

const PAGE = "docs/furniture.md";
const GLYPHS = "src/elements/fixtures-glyphs.ts";
const FURNISHED = "examples/furnished-flat.arch";
/** The page with every run of whitespace collapsed to one space, so a sentence may wrap anywhere. */
const page = readFileSync(PAGE, "utf8").replace(/\s+/g, " ");

const UNITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const TEENS = [
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** `n` (0 < n < 1000) in British English words: 202 → "two hundred and two", 36 → "thirty-six". */
function words(n: number): string {
  if (!Number.isInteger(n) || n <= 0 || n >= 1000) throw new Error(`words: ${n} is out of range`);
  const below100 = (m: number): string => {
    if (m < 10) return UNITS[m] as string;
    if (m < 20) return TEENS[m - 10] as string;
    return `${TENS[Math.floor(m / 10)]}${m % 10 ? `-${UNITS[m % 10]}` : ""}`;
  };
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h === 0) return below100(rest);
  return `${UNITS[h]} hundred${rest ? ` and ${below100(rest)}` : ""}`;
}

/** Inside a sentence, a whole hundred reads "the hundred and nineteen", not "the one hundred and nineteen". */
const inline = (n: number): string => words(n).replace(/^one hundred/, "hundred");

/** The same, opening a sentence: "A hundred and nineteen", "Thirty-six". */
const opening = (n: number): string => {
  const w = words(n).replace(/^one hundred/, "a hundred");
  return w.charAt(0).toUpperCase() + w.slice(1);
};

/**
 * The outdoor families: the `DRAW_BY_FAMILY` rows of `fixtures-glyphs.ts` (the one place a family meets its
 * drawer) whose drawer is a function `glyphs-outdoor.ts` exports.
 */
function outdoorFamilies(): string[] {
  const exported = new Set(
    Object.keys(outdoorModule).filter((k) => typeof (outdoorModule as Record<string, unknown>)[k] === "function"),
  );
  const src = readFileSync(GLYPHS, "utf8").replace(/\r\n/g, "\n");
  const table = src.indexOf("const DRAW_BY_FAMILY");
  expect(table, "DRAW_BY_FAMILY in fixtures-glyphs.ts").toBeGreaterThan(0);
  const end = src.indexOf("\n} as const satisfies", table);
  expect(end).toBeGreaterThan(table);
  const body = src.slice(src.indexOf("{", table) + 1, end);
  const rows = [...body.matchAll(/^\s*([a-z0-9_]+): \[([A-Za-z0-9_]+), M\(/gm)];
  // Non-vacuity: the scan read one row per family.
  expect(rows.length).toBe(CANONICAL_FIXTURES.length);
  expect(rows.map((m) => m[1])).toEqual(CANONICAL_FIXTURES);
  return rows.filter((m) => exported.has(m[2] as string)).map((m) => m[1] as string);
}

const SIZES: RenderSizes = toScene(
  resolve(parse(`plan "G" { units mm room id=r at (0,0) size 6000x5000 label "R" }`).plan!).ir,
).sizes;

/** The families whose symbol has no vertical mirror axis at its catalogued footprint (as `glyph-chirality.test.ts` surveys). */
function handedFamilies(): string[] {
  return CANONICAL_FIXTURES.filter((c) => {
    const fp = defaultFootprint(c);
    const w = fp?.along ?? 1000;
    const nodes = fixtureGlyph(c, { x: 0, y: 0, w, h: fp?.depth ?? 600 }, DEFAULT_THEME, SIZES);
    if (!nodes) throw new Error(`no glyph for ${c}`);
    return !marksEqual(
      nodes,
      nodes.map((n) => mirrorNode(n, w / 2)),
    );
  });
}

describe("docs/furniture.md counts", () => {
  it("spells numbers the way the page does", () => {
    expect(words(202)).toBe("two hundred and two");
    expect(words(36)).toBe("thirty-six");
    expect(words(40)).toBe("forty");
    expect(opening(119)).toBe("A hundred and nineteen");
    expect(inline(119)).toBe("hundred and nineteen");
    expect(opening(300)).toBe("Three hundred");
  });

  it("§ The symbol catalogue: as many families and names as FIXTURE_FAMILIES holds", () => {
    const sentence = `${opening(CANONICAL_FIXTURES.length)} families, ${words(FIXTURE_CATEGORIES.length)} names with the aliases`;
    expect(page.includes(sentence), `${PAGE} should read: "${sentence}"`).toBe(true);
  });

  it("§ Outdoor: as many families as the outdoor glyph module draws", () => {
    const families = outdoorFamilies();
    expect(families.length).toBeGreaterThan(0);
    const sentence = `${opening(families.length)} families for what a site plan draws`;
    expect(page.includes(sentence), `${PAGE} should read: "${sentence}"`).toBe(true);
  });

  it("the handed families: their count, the catalogue's size and the list", () => {
    const handed = handedFamilies();
    const lead = `${opening(handed.length)} of the ${CANONICAL_FIXTURES.length} shipped families have no vertical mirror axis (`;
    const at = page.indexOf(lead);
    expect(at, `${PAGE} should read: "${lead}…)"`).toBeGreaterThanOrEqual(0);
    const list = page.slice(at + lead.length, page.indexOf(")", at + lead.length));
    const named = [...list.matchAll(/`([a-z0-9_]+)`/g)].map((m) => m[1] as string);
    expect([...named].sort()).toEqual([...handed].sort());
  });

  it("the furnished example: the families it uses, of the catalogue", () => {
    const used = new Set(
      describeSource(readFileSync(FURNISHED, "utf8")).furniture.map((f) => canonicalFixture(f.category) ?? f.category),
    );
    expect(used.size).toBeGreaterThan(0);
    const sentence = `furnished with ${words(used.size)} of the ${inline(CANONICAL_FIXTURES.length)} families`;
    expect(page.includes(sentence), `${PAGE} should read: "${sentence}"`).toBe(true);
  });
});
