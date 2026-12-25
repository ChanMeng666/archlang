/**
 * The inventory's sort (`scripts/unit-seam-inventory.ts`): one literal per rule, read back by its
 * text, so a rule that stops matching, or starts matching its neighbour, fails by name.
 */

import { existsSync, readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import {
  type LiteralSite,
  literalSites,
  OUTSIDE,
  outsideReason,
  tally,
  UNIT_FREE,
} from "../scripts/unit-seam-inventory.js";

const SOURCE = `
type Quarter = 90;
enum Side { Left = 3 }
const WALL_MM = 200;
const tolMm = 0.5;
const GAPS_MM = { door: 900, window: [600, 1200] };
const MIN_AREA_M2 = 6.5;
const SWEEP_DEG = 135;
const ROOM_LIMIT = 5000;
const MAX_HEIGHT = 100_000;
export function f(xs: number[], w: number, at = 7): number {
  const first = xs[4] ?? 0;
  const label = w.toFixed(3);
  const flags = w | 8;
  const half = w * 0.5;
  const metres = w / 1000;
  const squareMetres = (w * w) / 1e6;
  const turned = rotate(w, 270);
  const next = xs.length + 1;
  const near = Math.abs(w - first) < 1e-9;
  const offset = w + 300;
  const wide = w >= 1500;
  const overlaps = w > 2;
  const several = xs.length > 2;
  const padded = pad(w, 40);
  const depth = 610;
  const table = [450, 550];
  const box = { depth: 380 };
  return -(w > 0 ? 75 : 0) + offset + (wide ? half : metres) + squareMetres + turned + next + padded + depth + (near && overlaps && several ? 0 : 0) + MAX_HEIGHT;
}
`;

const sites = literalSites("src/sample.ts", SOURCE);
const one = (text: string): LiteralSite => {
  const found = sites.filter((s) => s.text === text);
  expect(found, text).toHaveLength(1);
  return found[0]!;
};

suite("unit-seam inventory: each rule, by one literal", () => {
  it.each([
    ["90", "type"],
    ["3", "index"], // `toFixed(3)`; the enum member below reads the same text, so it is checked apart
    ["4", "index"],
    ["8", "bits"],
    ["200", "named-length"],
    ["0.5", "named-length"],
    ["900", "named-length"],
    ["1200", "named-length"],
    ["6.5", "named-area"],
    ["135", "named-other"],
    ["5000", "named-other"],
    ["1000", "conversion"],
    ["1e6", "conversion"],
    ["270", "angle"],
    ["1", "count"],
    ["1e-9", "epsilon"],
  ] as const)("%s is %s", (text, cls) => {
    const found = sites.filter((s) => s.text === text);
    expect(found.length).toBeGreaterThan(0);
    expect(found.map((s) => s.cls)).toContain(cls);
  });

  it("the enum member and the literal type have no run-time value", () => {
    expect(sites.filter((s) => s.cls === "type").map((s) => s.text)).toEqual(["90", "3"]);
  });

  it("a factor of a product is a ratio, and 0 is unit-free wherever it stands", () => {
    expect(sites.filter((s) => s.cls === "ratio").map((s) => s.text)).toEqual(["0.5"]);
    expect(sites.filter((s) => s.value === 0).every((s) => s.cls === "zero" || s.cls === "index")).toBe(true);
  });

  it.each([
    ["300", "additive"],
    ["1500", "comparison"],
    ["40", "argument"],
    ["610", "initializer"],
    ["7", "initializer"],
    ["100_000", "initializer"], // `MAX_` alone does not make a name unit-free

    ["450", "array"],
    ["380", "property"],
    ["75", "other"],
  ] as const)("the candidate %s stands in a %s position", (text, context) => {
    const s = one(text);
    expect(s.cls).toBe("candidate");
    expect(s.context).toBe(context);
  });

  it("a 1 or 2 is a count beside + or a .length, and a candidate when compared with anything else", () => {
    const twos = sites.filter((s) => s.text === "2");
    expect(twos.map((s) => [s.cls, s.context])).toEqual([
      ["candidate", "comparison"],
      ["count", undefined],
    ]);
  });

  it("names the declaration a named class was read from, through a table", () => {
    expect(one("900").name).toBe("GAPS_MM");
    expect(one("600").name).toBe("GAPS_MM");
    expect(one("6.5").name).toBe("MIN_AREA_M2");
  });

  it("reports the line, 1-based", () => {
    expect(one("200").line).toBe(4);
  });

  it("every literal of the sample has exactly one class, and the tally adds up", () => {
    const t = tally(sites);
    const classes = Object.entries(t).filter(([k]) => !k.startsWith("candidate:"));
    expect(classes.reduce((n, [, c]) => n + c, 0)).toBe(sites.length);
    const contexts = Object.entries(t).filter(([k]) => k.startsWith("candidate:"));
    expect(contexts.reduce((n, [, c]) => n + c, 0)).toBe(t.candidate);
    expect(UNIT_FREE).not.toContain("candidate");
  });
});

suite("unit-seam inventory: on the compiler's own source", () => {
  it("reads the seam module's constants as written: the lattice and the two factors", () => {
    const own = literalSites("src/plan-units.ts", readFileSync("src/plan-units.ts", "utf8"));
    expect(own.map((s) => s.text)).toEqual(expect.arrayContaining(["1024", "80", "127"]));
  });

  it("every path it sets aside exists, so a renamed file is not silently counted as geometry or left out", () => {
    for (const [prefix] of OUTSIDE) expect(existsSync(prefix) || existsSync(`${prefix}.ts`), prefix).toBe(true);
    expect(outsideReason("src/cli/io.ts")).toBeDefined();
    expect(outsideReason("src/geometry/polygon.ts")).toBeUndefined();
  });
});
