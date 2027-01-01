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
