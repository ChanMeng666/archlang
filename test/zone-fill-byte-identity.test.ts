/**
 * A plan whose zones write no `fill` retains every byte from before the clause existed (RM9.80b),
 * plus the exact outdoor totals checked separately below (RM9.104).
 * Both pins were measured with `allStoreysDigestWithDiagnostics` (every page's SVG,
 * `compile().diagnostics`, `describe()`, `lint()`) against `main` at a0075b35c. The shipped examples are held
 * by the same digest in `test/schedule-outdoor-byte-identity.test.ts`, whose rows did not move.
 *
 * The second half colours the six zones of the author's own plan (#1383) in memory: six legend rows more,
 * and not one figure moved.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { REPO_ROOT } from "./helpers/corpus.js";

const SHEET = `plan "Existing sheet" {
  units mm
  theme blueprint
  legend
  schedule outdoor
  zone u8 "Unit 8" {
    outdoor paving id=s12 at (0,0) size 2500x5000
    zone garden { outdoor lawn at (0,5000) size 2500x1000 }
  }
}
`;
const PARKING = readFileSync(join(REPO_ROOT, "test/site-fixtures/parking-1383.arch"), "utf8");

/** Both fixtures opt in. Check the exact bytes and position of the one insertion before replaying
 * the original pins over all prior fields, the drawing and both sets of diagnostics. */
function digest(src: string, expected: NonNullable<ReturnType<typeof describe>["schedule_outdoor_totals"]>): string {
  const before: typeof describe = (source, opts) => {
    const summary = describe(source, opts);
    const { schedule_outdoor_totals, ...rest } = summary;
    const keys = Object.keys(summary);
    expect(keys[keys.indexOf("schedule_outdoor") + 1]).toBe("schedule_outdoor_totals");
    expect(JSON.stringify(schedule_outdoor_totals)).toBe(JSON.stringify(expected));
    return rest;
  };
  return allStoreysDigestWithDiagnostics({ compile, describe: before, lint }, src);
}

const PINS = {
  sheet: "22b42f63c056fed840b15b5849651037fa57a3a935dbd4f0b903ef993726a802",
  parking: "3e6bf630b9bc04a053c563223ba8db166d8fa6d53d4246cfee013a1b03624fa2",
};

it("a sheet with zones, a legend and an outdoor schedule keeps every byte", () => {
  expect(
    digest(SHEET, {
      groups: [{ path: "u8", name: "Unit 8", count: 1, subtotal_m2: 12.5 }],
      total_m2: 12.5,
    }),
  ).toBe(PINS.sheet);
  const scene = compile(SHEET).scene!;
  const paint = scene.nodes.flatMap((n) =>
    n.layer === "floor" && n.prim.t === "polygon" && n.paint?.fill !== "none" ? [n.paint?.fill] : [],
  );
  expect(paint).toEqual(["#0c4074", "#0d4270"]);
  expect(scene.chrome!.tables!.legend!.entries.map((e) => e.name)).toEqual(["grass", "paving"]);
});

it("the parking plan of #1383 keeps every byte", () => {
  // The author's six subtotals and total from #1383, in order of declaration.
  expect(
    digest(PARKING, {
      groups: [
        { path: "nr6b", name: "Flats 1-7 (house 6b)", count: 8, subtotal_m2: 100 },
        { path: "nr8", name: "Unit 8 (house 6a)", count: 8, subtotal_m2: 100 },
        { path: "nr9", name: "Unit 9 (house 6)", count: 9, subtotal_m2: 115.25 },
        { path: "nr10", name: "Unit 10 (free sale)", count: 9, subtotal_m2: 112.5 },
        { path: "nr11", name: "Unit 11 (garage, free sale)", count: 1, subtotal_m2: 9 },
        { path: "ge", name: "Common property", count: 1, subtotal_m2: 392.63 },
      ],
      total_m2: 829.38,
    }),
  ).toBe(PINS.parking);
});

it("the parking plan with its six zones coloured gains six legend rows and moves no figure", () => {
  let n = 0;
  const coloured = PARKING.replace(
    /^(\s*zone \w+(?: "[^"\n]*")?)(?= \{)/gm,
    (head) => `${head} fill "#aa00${10 + n++}"`,
  );
  expect(n).toBe(6);
  const rows = (src: string) => compile(src, { noCache: true }).scene!.chrome!.tables!.legend?.entries ?? [];
  const withLegend = (src: string): string =>
    /^\s*legend\b/m.test(src) ? src : src.replace(/^(\s*)schedule outdoor$/m, "$&\n$1legend");
  const [before, after] = [rows(withLegend(PARKING)), rows(withLegend(coloured))];
  expect(before.length).toBeGreaterThan(0);
  expect(after).toHaveLength(before.length + 6);
  expect(after.slice(-6).map((e) => [e.kind, e.key])).toEqual(
    ["nr6b", "nr8", "nr9", "nr10", "nr11", "ge"].map((z) => ["zone", z]),
  );
  const [was, now] = [describe(PARKING), describe(coloured)];
  expect(now.schedule_outdoor).toHaveLength(36);
  expect(now.schedule_outdoor).toEqual(was.schedule_outdoor);
  expect(now.schedule_outdoor_totals).toEqual(was.schedule_outdoor_totals);
  expect(now.totals).toEqual(was.totals);
  expect(now.totals.outdoor_area_m2).toBe(829.38);
});
