/** The family and word counts `docs/furniture.md` writes out in prose equal the fixture table's. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CANONICAL_FIXTURES, FIXTURE_CATEGORIES } from "../src/elements/fixtures-glyphs.js";

const PAGE = "docs/furniture.md";
const GLYPHS = "src/elements/fixtures-glyphs.ts";
const page = readFileSync(PAGE, "utf8").replace(/\r\n/g, "\n");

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
  const below100 = (m: number): string =>
    m < 10
      ? (UNITS[m] as string)
      : m < 20
        ? (TEENS[m - 10] as string)
        : `${TENS[Math.floor(m / 10)]}${m % 10 ? `-${UNITS[m % 10]}` : ""}`;
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h === 0) return below100(rest);
  return `${UNITS[h]} hundred${rest ? ` and ${below100(rest)}` : ""}`;
}

/** The same, opening a sentence: "A hundred and nineteen", "Thirty-six". */
const opening = (n: number): string => {
  const w = words(n).replace(/^one hundred/, "a hundred");
  return w.charAt(0).toUpperCase() + w.slice(1);
};

/**
 * The outdoor families: those whose drawer `fixtures-glyphs.ts` imports from `./glyphs-outdoor.js`
 * (read from its `DRAW_BY_FAMILY` table, the one place a family meets its drawer).
 */
function outdoorFamilies(): string[] {
  const src = readFileSync(GLYPHS, "utf8").replace(/\r\n/g, "\n");
  const end = src.indexOf('} from "./glyphs-outdoor.js"');
  const start = src.lastIndexOf("import {", end);
  expect(end, "the glyphs-outdoor import").toBeGreaterThan(0);
  const drawers = new Set(
    src
      .slice(start + "import {".length, end)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  const table = src.indexOf("const DRAW_BY_FAMILY");
  const body = src.slice(src.indexOf("{", table) + 1, src.indexOf("\n};", table));
  const families: string[] = [];
  const used = new Set<string>();
  for (const line of body.split("\n")) {
    const m = /^\s*([a-z0-9_]+): ([A-Za-z0-9_]+),/.exec(line);
    if (m && drawers.has(m[2] as string)) {
      families.push(m[1] as string);
      used.add(m[2] as string);
    }
  }
  // Non-vacuity: every outdoor drawer is some family's, so the scan read the table.
  expect([...drawers].filter((d) => !used.has(d))).toEqual([]);
  return families;
}

describe("docs/furniture.md counts", () => {
  it("spells numbers the way the page does", () => {
    expect(words(202)).toBe("two hundred and two");
    expect(words(36)).toBe("thirty-six");
    expect(words(40)).toBe("forty");
    expect(opening(119)).toBe("A hundred and nineteen");
    expect(opening(300)).toBe("Three hundred");
  });

  it("names as many families and words as FIXTURE_FAMILIES holds", () => {
    const sentence = `${opening(CANONICAL_FIXTURES.length)} families, ${words(FIXTURE_CATEGORIES.length)} names with the aliases`;
    expect(page, `${PAGE} § The symbol catalogue should read: "${sentence}"`).toContain(sentence);
  });

  it("names as many outdoor families as the outdoor glyph module draws", () => {
    const families = outdoorFamilies();
    expect(families.length).toBeGreaterThan(0);
    const sentence = `${opening(families.length)} families for what a site plan draws`;
    expect(page, `${PAGE} § Outdoor should read: "${sentence}"`).toContain(sentence);
  });
});
