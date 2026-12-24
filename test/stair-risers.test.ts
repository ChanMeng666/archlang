/** `flight … risers <n>` (card RM9.501, #2262, #2261): the risers of one flight, written down. */
import { describe as group, expect, it } from "vitest";
import { compile, describe } from "../src/index.js";

/** 11 + 2 + 2 risers over 2745 mm (#2262): two level corner landings, a single tread after each. */
export const CORNERS = `plan "Corners" {
  units mm
  level 0 "Ground floor" height 2745 {
    room id=hall at (0,0) size 5000x6000 label "Hall" uses circulation
    stair id=st dir up width 1000 {
      flight at (1000,2000) size 1000x2600 risers 11
      landing at (1000,1000) size 1000x1000
      flight at (2000,1000) size 260x1000 risers 2
      landing at (2260,1000) size 1000x1000
      flight at (2260,2000) size 1000x260 risers 2
    }
  }
}`;

group("flight … risers <n>", () => {
  it("compiles 11 + 2 + 2, the last two flights of a single tread", () => {
    expect(compile(CORNERS).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(describe(CORNERS).ok).toBe(true);
  });
});
