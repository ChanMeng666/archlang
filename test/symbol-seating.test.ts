/**
 * `symbolSeating` (card RM9.934): the top and the seats of every symbol that draws its own, as a public
 * fact. It is the drawer's own layout, and adding it moved no drawing: the digest below is the one the
 * sources before it gave. `packages/archlang-3d/test/seated.test.ts` holds it to the drawn marks.
 */
import { describe, expect, it } from "vitest";
import { seatDrawingFamilies } from "../src/elements/fixture-families.js";
import { FIXTURE_FAMILY_MATERIALS, compile, symbolSeating } from "../src/index.js";
import { sha256 } from "./helpers/digest.js";

const SEATED = [
  "dining_table",
  "meeting_table",
  "outdoor_table",
  "workstation",
  "reception_desk",
  "bar_counter",
  "vanity",
  "piano",
  "picnic_table",
];
const SIZES = [
  [2000, 1400],
  [1400, 2000],
  [1500, 1500],
  [3600, 1100],
  [363, 220],
  [1617.3, 912.7],
] as const;

describe("symbolSeating", () => {
  it("leaves every seated symbol's drawing as it was, byte for byte", () => {
    const drawn: string[] = [];
    for (const family of SEATED) {
      for (const [w, d] of SIZES) {
        for (const pose of ["", "rotate 90", "rotate 180", "rotate 270", "mirror"]) {
          const source = `plan "t" { units mm room id=r at (0,0) size 9000x9000 furniture ${family} at (1000.3,1500.7) size ${w}x${d} ${pose} }`;
          drawn.push(compile(source).svg);
        }
      }
    }
    // Taken on c3bf5f5b9, before the layouts were shared out of the drawers.
    expect(sha256(drawn.join(""))).toBe("784535caa2bea04fc707c19ed902ee6a1ad893452f2fd6167615251bff819423");
  });

  it("answers for the symbols that draw a seat, by any word of their family, and for no other", () => {
    const answers = Object.keys(FIXTURE_FAMILY_MATERIALS).filter((f) => symbolSeating(f, { w: 1500, h: 2100 }));
    expect(answers.sort()).toEqual([...SEATED].sort());
    for (const f of seatDrawingFamilies()) expect(SEATED).toContain(f);
    const size = { w: 1800, h: 900 };
    for (const [alias, family] of [
      ["patio_table", "outdoor_table"],
      ["desk_pod", "workstation"],
      ["dressing_table", "vanity"],
      ["grand_piano", "piano"],
    ] as const)
      expect(symbolSeating(alias, size), alias).toEqual(symbolSeating(family, size));
    for (const word of ["table", "chair", "lectern", "constructor", ""])
      expect(symbolSeating(word, size)).toBeUndefined();
  });

  it("gives a dining table 2000x1400 the top and the six chairs worked by hand", () => {
    // The chair band is 0.22 of 1400, 308 mm; a chair is as deep and 0.9 as wide, 0.3 of it under the top.
    const s = symbolSeating("dining_table", { w: 2000, h: 1400 });
    expect(s?.top).toEqual({ at: { x: 0, y: 0 }, w: 1384, h: 784 });
    expect(s?.seats.map((c) => [c.back, c.at.x, c.at.y, c.w, c.h, c.under])).toEqual([
      ["top", -346, -499.8, 277.2, 215.6, 92.4],
      ["bottom", -346, 499.8, 277.2, 215.6, 92.4],
      ["top", 346, -499.8, 277.2, 215.6, 92.4],
      ["bottom", 346, 499.8, 277.2, 215.6, 92.4],
      ["left", -799.8, 0, 215.6, 277.2, 92.4],
      ["right", 799.8, 0, 215.6, 277.2, 92.4],
    ]);
  });

  it("leaves a long patio table's chairs at their own rounding", () => {
    // At these sizes `tableChairs`, the same rule summed from the middle, moves the last printed digit. Taken on c3bf5f5b9.
    const drawn = [
      "(2015,1993) size 605x1695 mirror",
      "(2484,2986) size 515x1891 mirror",
      "(819,2782) size 4025x560 rotate 90",
      "(1858,1644) size 595x1465 rotate 270",
      "(2470,2363) size 2387x895 rotate 180",
      "(1424,3153) size 590x1319",
    ].map((at) => compile(`plan "t" { units mm furniture outdoor_table at ${at} }`).svg);
    expect(sha256(drawn.join(""))).toBe("7cd0fcd9b1248b597ba53c7d524cd7051ed92568252d10fd7b6897f5c2be9453");
  });

  it("gives nothing for a size that is not two positive finite numbers", () => {
    for (const family of SEATED) {
      for (const bad of [Number.NaN, 0, -0, -1, Number.POSITIVE_INFINITY]) {
        expect(symbolSeating(family, { w: bad, h: 1000 }), `${family} ${bad}x1000`).toBeUndefined();
        expect(symbolSeating(family, { w: 1000, h: bad }), `${family} 1000x${bad}`).toBeUndefined();
      }
    }
  });

  it("says a patio table is round at 1500x1500, and not at 2000x1400", () => {
    expect(symbolSeating("outdoor_table", { w: 1500, h: 1500 })?.round).toBe(true);
    expect(symbolSeating("outdoor_table", { w: 2000, h: 1400 })).not.toHaveProperty("round");
  });

  it("gives a reception desk 2000x1000 the inside corner of its L", () => {
    // The return is 0.3 of 2000 wide and the back run 0.42 of 1000 deep: (600, 420), from the centre (1000, 500).
    expect(symbolSeating("reception_desk", { w: 2000, h: 1000 })?.corner).toEqual({ x: -400, y: -80 });
  });

  it("says which seats are round: a bar's and a vanity's stools, no chair and no bench", () => {
    for (const family of SEATED) {
      const seats = symbolSeating(family, { w: 1000, h: 1500 })?.seats ?? [];
      expect(seats.length, family).toBeGreaterThan(0);
      const stools = family === "bar_counter" || family === "vanity";
      for (const s of seats) expect(s.round, family).toBe(stools ? true : undefined);
    }
  });

  it("gives mirror images equal and opposite places, so a consumer's rounding cannot part them", () => {
    const flip = { top: "top", bottom: "bottom", left: "right", right: "left" } as const;
    for (const family of SEATED) {
      if (family === "reception_desk") continue; // drawn handed: its chair is inside the L
      for (const [w, h] of SIZES) {
        const seats = symbolSeating(family, { w, h })?.seats ?? [];
        const key = (x: number, back: string, s: (typeof seats)[number]) => [x, s.at.y, s.w, s.h, s.under, back].join();
        expect(seats.map((s) => key(-s.at.x || 0, flip[s.back], s)).sort(), `${family} ${w}x${h}`).toEqual(
          seats.map((s) => key(s.at.x, s.back, s)).sort(),
        );
      }
    }
  });
});
