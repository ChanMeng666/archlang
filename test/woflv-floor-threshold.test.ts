/**
 * `describe --facts woflv` (card RM9.158): one floor threshold. The deduction test calls floor what the
 * uncovered test and the headroom fact's `uncovered_m2` call floor (`isFloorMm2`, `src/analyze/headroom.ts`):
 * 0.005 m² or more, summed over an object's pieces (a stair's flights and landings). A column reaching
 * 50 mm past the gable room's east wall face, onto the floor the bands hold, stands on 50 mm times its depth
 * of it: under 0.005 m² it withholds nothing, from 0.005 m² on it withholds the room as `deduction`.
 *
 * Before the card the deduction test called floor anything above a millionth of the piece's floor, so the
 * 90 mm column (0.0045 m²) withheld the room.
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { isFloorMm2 } from "../src/analyze/headroom.js";
import { describe } from "../src/index.js";

const GABLE = readFileSync("test/fixtures/roof-planes/gable-room.arch", "utf8").replace(/\r\n/g, "\n");
/** The gable room with a 100 mm column of depth `h` straddling the east wall's inner face (x = 6000). */
const withColumn = (h: number) =>
  describe(GABLE.replace("  roof", `  column id=c1 at (5950,1000) size 100x${h}\n  roof`), { facts: ["woflv"] }).woflv!;

suite("woflv — one floor threshold, 0.005 m²", () => {
  it("the threshold is what prints as floor: 0.005 m² and over", () => {
    expect([4500, 4999, 5000, 5500].map(isFloorMm2)).toEqual([false, false, true, true]);
  });

  it("a column on 0.0045 m² of floor withholds nothing; the room keeps the gable's counted area", () => {
    expect(withColumn(90).rooms[0]).toMatchObject({ id: "attic", counted_m2: 16 });
    expect(withColumn(90).rooms[0]!.withheld).toBeUndefined();
  });

  it("a column on 0.005 m² or 0.0055 m² of floor withholds the room as `deduction`", () => {
    for (const h of [100, 110])
      expect(withColumn(h).rooms[0]).toMatchObject({ id: "attic", withheld: "deduction", withheld_by: ["c1"] });
  });

  it("an object's floor is summed over its pieces: a stair whose flight and landing each reach under 0.005 m² withholds", () => {
    // The flight reaches 2 mm past the east wall's inner face (x = 6000) along 2,400 mm, the landing along
    // 1,000 mm: 0.0048 + 0.002 = 0.0068 m² of floor, though neither piece alone holds 0.005 m².
    const stair =
      "  stair id=s dir up width 1000 {\n    flight at (5998,0) size 1000x2400\n    landing at (5998,2400) size 1000x1000\n    flight at (6998,2400) size 2000x1000\n  }\n  roof";
    const f = describe(GABLE.replace("  roof", stair), { facts: ["woflv"] }).woflv!;
    expect(f.rooms[0]).toMatchObject({ id: "attic", withheld: "deduction", withheld_by: ["s"] });
  });

  it("uncovered floor keeps the same line: the headroom fact's sliver is not floor", () => {
    // 0.5 mm past the lining (test/describe-woflv.test.ts): under 0.005 m², counted as before.
    const sliver = GABLE.replace("size 6200x4200", "size 6200x4300.5");
    const d = describe(sliver, { facts: ["headroom", "woflv"] });
    expect("uncovered_m2" in d.headroom!.rooms[0]!).toBe(false);
    expect(d.woflv!.rooms[0]!.counted_m2).toBe(16);
  });
});
