/**
 * RM9.668: a view over the limit band by band is worked out near what changes (`near.ts`), the same cells for fewer
 * looks. The house is of the size of the one in issue #2545: main counts 25,959,886, 17,336,856, 23,647,519 and
 * 17,348,660 looks for its four sides, roofs and all (top, right, bottom, left), and refused each.
 */
import { describe, expect, it } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, drawView, MAX_VIEW_LOOKS, type Side } from "../src/index.js";
import { type CollectedMesh, collectMesh } from "../src/mesh/build.js";
import type { Solid } from "../src/mesh/solids.js";
import { type PreparedView, rawEnvelope, type RawEnvelope, type View, viewLooks } from "../src/section/envelope.js";
import { sectionView, withDetails, withRoofs } from "../src/section/view.js";
import { randomHouse } from "./random-house.js";
import { roofedHouse } from "./roofed-house.js";

function built(src: string, roofs = true): CollectedMesh | undefined {
  const p = adaptPlan(src);
  if (!p.ok) return undefined;
  const all = collectMesh(p.scene);
  if (!roofs) return all;
  return withDetails(all) ?? withRoofs(all) ?? all;
}

/** The count near what changes, and what it draws. */
function near(of: CollectedMesh, view: View, limit = Number.POSITIVE_INFINITY): { looks: number; raw?: RawEnvelope } {
  const prepared: PreparedView = { near: true };
  const looks = viewLooks(of.solids, view, limit, undefined, prepared);
  return { looks, raw: prepared.draw?.() };
}

/** What a sheet is made of. */
const drawn = (of: CollectedMesh, view: View, raw?: RawEnvelope): string => {
  const { bands, lines } = sectionView(of, view, undefined, raw);
  return JSON.stringify([bands, lines]);
};

describe("a house of two storeys with pitched roofs, slanted fences and stairs", () => {
  // The drawing of main at 9ad0570 with its limit raised a thousandfold.
  const PINS: ReadonlyArray<readonly [Side, string]> = [
    ["top", "372f4e27ea919a662af5814388fa44b143d15c411d725760f82c1b5ebc2dabdc"],
    ["right", "3b329fb860bdce319c9c8b050db2ad7ab6d24503c8dc4cab4a69ae6234443320"],
    ["bottom", "9f12e6a61c7c5aaeeef2aff0bcc9974ee486ac513bdca87eb071703b73318358"],
    ["left", "a0ad91793f4051fb37397c37b85751dad4b75268c0543d87137e344911a97683"],
  ];
  it.each(PINS)(
    "is drawn from the %s, roofs and all, as with no limit",
    (side, pin) => {
      const r = drawView(roofedHouse(), { kind: "elevation", side });
      if (!r.ok) throw new Error(r.refusal.message);
      expect(r.assumptions.filter((a) => a.rule.endsWith("-over-limit"))).toEqual([]);
      expect(sha256(r.svg)).toBe(pin);
    },
    30_000,
  );

  it("takes no more looks than it is given, and says what it took", () => {
    const of = built(roofedHouse({ fences: false })) as CollectedMesh;
    const view: View = { kind: "elevation", look: "left" };
    expect(viewLooks(of.solids, view, MAX_VIEW_LOOKS)).toBeGreaterThan(MAX_VIEW_LOOKS);
    const { looks, raw } = near(of, view, MAX_VIEW_LOOKS);
    expect(raw).toBeDefined();
    expect(looks).toBeLessThanOrEqual(MAX_VIEW_LOOKS);
    expect(near(of, view, looks).looks).toBe(looks);
    for (const limit of [looks - 1, 1000, 0])
      expect(near(of, view, limit)).toEqual({ looks: Number.POSITIVE_INFINITY, raw: undefined });
  }, 30_000);
});

it("a row of 80,000 posts of two heights is counted, and one of 2,000 drawn as it was", () => {
  const VIEW: View = { kind: "elevation", look: "up" };
  const posts = (n: number): Solid[] =>
    Array.from({ length: n }, (_, i) => {
      const [x0, x1] = [i * 30, i * 30 + 20];
      const ring: Array<[number, number]> = [
        [x0, 0],
        [x1, 0],
        [x1, 50],
        [x0, 50],
      ];
      return { key: `p${i}`, id: `p${i}`, level: 0, kind: "wall", rings: [ring], z0: 0, z1: 10 + (i % 2) };
    });
  const prepared: PreparedView = { near: true };
  expect(viewLooks(posts(80_000), VIEW, MAX_VIEW_LOOKS, undefined, prepared)).toBeLessThan(MAX_VIEW_LOOKS);
  expect(prepared.draw?.().bands).toHaveLength(2);
  const few = posts(2000);
  const cells = (raw: RawEnvelope | undefined) =>
    raw?.bands.map((b) => [b.z0, b.z1, b.pieces.map((p) => [p.u0, p.u1, p.solid])]);
  viewLooks(few, VIEW, MAX_VIEW_LOOKS, undefined, prepared);
  expect(cells(prepared.draw?.())).toEqual(cells(rawEnvelope(few, VIEW)));
}, 30_000);

const block = (id: string, z1: number, ring: Array<[number, number]>, foot?: Solid["foot"]): Solid => {
  return { key: id, id, level: 0, kind: "wall", rings: [ring], z0: 0, z1, ...(foot ? { foot } : {}) };
};
const slab = (x0: number, x1: number, y0: number, y1: number, deep: number): Array<[number, number]> => [
  [x0, y0],
  [x1, y1],
  [x1, y1 + deep],
  [x0, y0 + deep],
];
/** Worked out near what changes, `solids` have the bands of the envelope worked out band by band. */
const sameCells = (solids: Solid[], look: "up" | "down"): void => {
  const view: View = { kind: "elevation", look };
  const prepared: PreparedView = { near: true };
  viewLooks(solids, view, MAX_VIEW_LOOKS, undefined, prepared);
  expect(prepared.draw?.().bands).toEqual(rawEnvelope(solids, view).bands);
};

it("a face read at a breakpoint before a sweep, and ending inside it, is asked about for a split height", () => {
  // Marks 2 µm apart are read at the first of their run. `b4` starts at 8 µm among such a run and the sloping foot's
  // sides move by a few µm along the view while they go 180 mm away from it, past the faces of the others.
  const solids = [
    block(
      "f0",
      2_000_000,
      [
        [11, -100_000],
        [29_992, -100_000],
        [30_010, 100_000],
        [-9, 100_000],
      ],
      { kind: "plane", from: [0, -90_000], to: [2000, 90_000], z0: 0, z1: 1_300_000 },
    ),
    block("b4", 1_000_000, slab(8, 31, -51_000, -48_000, 4000)),
    block("b3", 500_000, slab(40_010, 40_044, -34_000, -25_000, 4000)),
    block("b2", 1_500_000, slab(-11, -5, 34_000, 28_000, 10_000)),
    block("b1", 1_500_000, slab(30_008, 30_046, -51_000, -48_000, 8000)),
  ];
  sameCells(solids, "down");
});

it("a breakpoint nothing uses any more leaves the row of what stands still", () => {
  // `b5` ends at 500 mm. Its two ends, 4 µm either side of 0, are then no breakpoints of the others.
  const solids = [
    block(
      "f0",
      2_000_000,
      [
        [-11, -100_000],
        [30_012, -100_000],
        [29_990, 100_000],
        [-12, 100_000],
      ],
      { kind: "plane", from: [0, -90_000], to: [-2000, 90_000], z0: 0, z1: 1_100_000 },
    ),
    block("b7", 1_000_000, slab(-26_993, 7, 17_000, 14_000, 4000)),
    block("b5", 500_000, slab(-4, 4, 85_000, 79_000, 2000)),
  ];
  sameCells(solids, "up");
});

const SEEDS = 14;

describe("small houses made from a seed", () => {
  it("have the cells and lines of the envelope worked out band by band", () => {
    // The run in the pull request has over a thousand; every fourth here is without its roofs, as a view may draw it.
    const count = { plans: 0, views: 0, leaning: 0, refused: 0 };
    for (let seed = 0; seed < SEEDS; seed++) {
      const of = built(randomHouse(seed), seed % 4 !== 3);
      if (!of) {
        count.refused++;
        continue;
      }
      count.plans++;
      const look = (["up", "left", "down", "right"] as const)[(seed >> 1) % 4] as View["look"];
      const views: View[] = [
        { kind: "elevation", look },
        { kind: "section", look: seed % 2 ? "up" : "right", at: 1_700_000 + 137_000 * (seed % 17) },
      ];
      for (const view of views) {
        count.views++;
        if (of.solids.some((s) => s.foot || s.head)) count.leaning++;
        const { raw } = near(of, view);
        expect(drawn(of, view, raw) === drawn(of, view, rawEnvelope(of.solids, view)), `${seed} ${view.kind}`).toBe(
          true,
        );
      }
    }
    expect(count.refused).toBeLessThanOrEqual(SEEDS / 10);
    expect(count.leaning).toBeGreaterThan(count.views / 3);
  }, 30_000);
});
