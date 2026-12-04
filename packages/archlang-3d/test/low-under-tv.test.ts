/**
 * The core's `low` families (showcase-redesign SR7.4) stand under a wall-hung TV in this
 * package's model too.
 *
 * The core lets a wall-hung `tv` overlap a piece of a `low` family in plan (`collidesInPlan`,
 * `W_FURNITURE_OVERLAP`): a sideboard under the screen is the arrangement, not a collision. The
 * core holds no heights, so that list is stated family by family; the heights live here, in the T0
 * ledger. This test holds the list to them: every `low` family is built lower than the lowest
 * underside a TV's panel can have, which is read off the TV's own generator over a sweep of widths
 * (its panel is 16:9 from its width, clamped, and hung from its top), never retyped.
 *
 * The list is read from the core's catalogue SOURCE, as `t0.test.ts` reads the family table: the
 * flag is not a public export, and this package reads the core only through its public exports.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { T0_FAMILIES, T0_HEIGHT_MM, t0LocalParts } from "../src/mesh/t0.js";

/** The catalogue words carrying `low: true`, from `src/fixtures-catalog.ts`'s `CATALOG` object. */
function lowWords(): string[] {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../src/fixtures-catalog.ts"), "utf8");
  const start = src.indexOf("const CATALOG: Readonly<Record<string, FixtureSpec>> = Object.freeze({");
  const end = src.indexOf("\n});", start);
  if (start < 0 || end < 0) throw new Error("cannot find the CATALOG object in the core source");
  const out: string[] = [];
  let key: string | undefined;
  for (const line of src.slice(start, end).split("\n")) {
    if (/^\s*\/\//.test(line)) continue;
    const entry = /^ {2}([a-z0-9_]+): \{/.exec(line);
    if (entry) key = entry[1];
    if (key !== undefined && /\blow: true\b/.test(line) && !out.includes(key)) out.push(key);
  }
  return out;
}

/** The T0 family a catalogue word is built by. */
const familyOf = (word: string): string | undefined =>
  Object.entries(T0_FAMILIES).find(([, names]) => names.includes(word))?.[0];

/** The lowest underside a `tv` is built with, at any width: the bottom of its widest panel. */
function lowestTvUnderside(): number {
  let low = Number.POSITIVE_INFINITY;
  for (let w = 200; w <= 8000; w += 50) {
    const parts = t0LocalParts("tv", w, 80);
    if (!parts) throw new Error("the tv has no generator");
    low = Math.min(low, ...parts.map((p) => p.y0));
  }
  return low;
}

describe("the core's `low` families fit under a wall-hung TV", () => {
  const words = lowWords();
  const underside = lowestTvUnderside();

  it("reads a non-empty list, and a TV that hangs clear of the floor", () => {
    expect(words.length).toBeGreaterThan(0);
    expect(underside).toBeGreaterThan(0);
    expect(underside).toBeLessThan(T0_HEIGHT_MM.tv ?? 0);
  });

  it("every `low` word is built by a family whose height is below the TV's lowest underside", () => {
    for (const word of words) {
      const family = familyOf(word);
      expect(family, `${word} has a T0 family`).toBeDefined();
      const h = T0_HEIGHT_MM[family as string];
      expect(h, `${word}'s ledgered height`).toBeDefined();
      expect(h as number, `${word} (${family}, ${h} mm) under a TV at ${underside} mm`).toBeLessThan(underside);
    }
  });
});
