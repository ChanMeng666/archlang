/**
 * An attic over a main roof and its wing (card RM9.475, #2067): the clear height is the higher of the two roofs where
 * the wing's runs on into the main one, in `headroom`, `woflv` and the stair check alike.
 */
import { describe as suite, expect, it } from "vitest";
import { describe as facts } from "../src/index.js";

/** SunboX's plan of #2067: both roofs at 45 degrees, so every figure can be worked out by hand. */
const attic = (roofs: string, more = ""): string => `plan "Attic over a main roof and its wing" {
  units mm
  level 1 "Upper floor" height 2600 {
    wall id=main exterior thickness 300 { (0,3000) (10000,3000) (10000,11000) (0,11000) close }
    wall id=wing exterior thickness 300 { (3000,3000) (3000,-2000) (8000,-2000) (8000,3000) close }
    room id=big at (0,3000) size 10000x8000 label "Main house" uses living
    room id=bed at (3000,-2000) size 5000x5000 label "Wing" uses bedroom
    ${roofs}
  }
  level 2 "Attic" height 3200 {
    wall id=gw exterior thickness 300 { (0,3000) (0,11000) }
    wall id=ge exterior thickness 300 { (10000,3000) (10000,11000) }
    wall id=gn interior thickness 300 { (0,3000) (10000,3000) }
    wall id=gs interior thickness 300 { (0,11000) (10000,11000) }
    room id=attic at (0,3000) size 10000x8000 label "Attic" uses storage
    ${more}
  }
}`;
const BOTH = `roof overhang 400 wall main ridge x pitch 45 eaves 1500
    roof overhang 400 wall wing ridge y pitch 45 eaves 2600`;

const measured = (src: string) => {
  const got = facts(src, { facts: ["headroom"] }) as unknown as {
    levels: { headroom: { rooms: Record<string, unknown>[] } }[];
  };
  return got.levels[1]!.headroom.rooms[0]!;
};

suite("an attic over a main roof and its wing", () => {
  it("reads the higher of the two roofs over the plan of #2067", () => {
    const room = measured(attic(BOTH));
    expect(room.uncovered_m2).toBeUndefined();
    const { from_2_m2, from_1_to_2_m2, under_1_m2 } = room.bands as Record<string, number>;
    expect(Math.abs(from_2_m2! - 24.01)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(from_1_to_2_m2! - 21.7)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(under_1_m2! - 17.7)).toBeLessThanOrEqual(0.02);
  });
});
