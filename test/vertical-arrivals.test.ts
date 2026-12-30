/** RM9.780: the floor and the room where a person steps off a flight or car. */
import { expect, it } from "vitest";
import { describe, lint } from "../src/index.js";
import { D4_ELEMENTS, type GroupElement } from "./helpers/d4-oracle.js";

function place(g: GroupElement, name: string): string {
  return `place ${name}() as u at (0,0)${g.rotate ? ` rotate ${g.rotate}` : ""}${g.mirror ? " mirror x" : ""}`;
}

it("a cut below a turn leaves the wall across the departing flight", () => {
  // 12 of 18 risers at 3600 / 18 = 200 mm put the floor at 2400, in the wall from head to top.
  for (const g of D4_ELEMENTS) {
    const plan = (head: string, wall = "") => `plan "Turn" {
  height 3600
  component turn() {
    stair id=s dir up width 1000 {
      flight at (1000,2000) size 1000x3080 risers 12
      landing at (1000,1000) size 1000x1000
      flight at (2000,1000) size 1400x1000 risers 6
    }
    wall id=w interior thickness 100 ${wall} { (0,1500) (3000,1500) }
    opening at (1500,1500) width 1400 wall w ${head}
  }
  ${place(g, "turn")}
}`;
    for (const [src, blocked] of [
      [plan("head 2100"), true],
      [plan("head 2400"), true],
      [plan("head 2401"), false],
      [plan(""), false],
      [plan("head 2100", "height 2400"), false],
    ] as const) {
      const d = describe(src, { facts: ["stairs", "clearances"] });
      expect(d.diagnostics.filter((x) => x.severity === "error"), src).toEqual([]);
      expect(d.stairs![0]!.landings![0]!.level_mm).toBe(2400);
      expect(d.clearances!.stairs![0]!.landings.find((l) => l.end === "turn")).toEqual({
        end: "turn",
        need_mm: 1000,
        clear_mm: blocked ? 0 : 1000,
        by: blocked ? { kind: "wall", id: "u.w" } : null,
      });
      expect(lint(src).filter((x) => x.code === "W_STAIR_NO_LANDING")).toHaveLength(blocked ? 1 : 0);
    }
  }
});
