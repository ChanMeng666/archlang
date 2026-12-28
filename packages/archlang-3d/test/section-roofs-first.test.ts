/**
 * RM9.687: a view keeps its pitched roofs where either way of counting has room for them. Before, the count near what
 * changes (`near.ts`) was tried only where the view without its roofs was over the limit too, so a lighter view lost
 * roofs a heavier one kept.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, drawView, MAX_VIEW_LOOKS, type ViewAsk } from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import type { Solid } from "../src/mesh/solids.js";
import { withDetails, withRoofs } from "../src/section/view.js";
import { roofedHouse } from "./roofed-house.js";

/** Each count of a view, in order; the first `over` of them are said to be over the limit. */
const counts = vi.hoisted(() => ({
  over: 0,
  seen: [] as Array<{ near: boolean; solids: number; looks: number; limit: number | undefined }>,
}));
vi.mock("../src/section/envelope.js", async (load) => {
  const real = await load<typeof import("../src/section/envelope.js")>();
  return {
    ...real,
    viewLooks: (...a: Parameters<typeof real.viewLooks>) => {
      const looks = counts.seen.length < counts.over ? Number.POSITIVE_INFINITY : real.viewLooks(...a);
      counts.seen.push({ near: a[4]?.near === true, solids: a[0].length, looks, limit: a[2] });
      return looks;
    },
  };
});
beforeEach(() => {
  counts.over = 0;
  counts.seen = [];
});

const NOTE = "This view has too many sloping parts for its pitched roofs to be drawn.";
const omissions = (rows: ReadonlyArray<{ rule: string }>): string[] =>
  rows.map((a) => a.rule).filter((r) => r.endsWith("-over-limit"));
const draw = (src: string, ask: ViewAsk) => {
  counts.seen = [];
  const r = drawView(src, ask);
  if (!r.ok) throw new Error(r.refusal.message);
  return r;
};

describe("a view whose roofs fit by the second count alone, and which fits by the first without them", () => {
  const HOUSE = roofedHouse({ fences: false }).replace(
    "  north up\n",
    "  north up\n  section A (6500,-3000)->(6500,12500) look east\n  section B (-1000,4300)->(18500,4300) look north\n",
  );
  // The drawing of main at 4045ddb1 with its limit raised a thousandfold. With the limit it left the roofs out of each.
  const PINS: ReadonlyArray<readonly [string, string, ViewAsk, string]> = [
    [
      "elevation top",
      roofedHouse({ fences: false }),
      { kind: "elevation", side: "top" },
      "3e9468359082ab7224ec5e9c4c05a8e31e71f2046154ba324a483ff65e0ed5d0",
    ],
    [
      "elevation left",
      roofedHouse({ fences: false }),
      { kind: "elevation", side: "left" },
      "d8a964a7906c5820f89a0db035298307c55d850f00a755bc7bdc1549ffae6fc1",
    ],
    [
      "section A",
      HOUSE,
      { kind: "section", at: "A" },
      "866aa80797f58f6a176b474856747ac0ee67b5117ae01cca9abef7451ec0491c",
    ],
    [
      "section B",
      HOUSE,
      { kind: "section", at: "B" },
      "3d8446e1b9ad9d08350378a60444b1da41ba9ce6cb00349c282ffce0d636981c",
    ],
  ];
  it.each(PINS)(
    "%s has its roofs, as with no limit",
    (_, src, ask, pin) => {
      const r = draw(src, ask);
      expect(omissions(r.assumptions)).toEqual([]);
      expect(r.notes.map((n) => n.en)).not.toContain(NOTE);
      expect(sha256(r.svg)).toBe(pin);
      expect(counts.seen.map((c) => [c.near, c.looks <= MAX_VIEW_LOOKS])).toEqual([
        [false, false],
        [true, true],
      ]);
      // Without its roofs it fits the first count, which is what left them out.
      const plan = adaptPlan(src);
      if (!plan.ok) throw new Error(plan.refusal.message);
      const bare = collectMesh(plan.scene).solids.length;
      counts.over = 2;
      const without = draw(src, ask);
      expect(counts.seen.at(-1)).toMatchObject({ near: false, solids: bare });
      expect(counts.seen.at(-1)!.looks).toBeLessThanOrEqual(MAX_VIEW_LOOKS);
      expect(omissions(without.assumptions)).toEqual(["section-roofs-over-limit"]);
      expect(without.notes[0]!.en).toBe(NOTE);
    },
    60_000,
  );
});

describe("the ways a view is counted", () => {
  const ROOFED = `plan "House" { units mm
  level 0 "G" height 2700 {
    wall id=h exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=r at (0,0) size 9000x7000
    roof overhang 400 wall h ridge x pitch 36 eaves 1700
    roof_window id=w at (4500,5500) width 800 length 900 roof roof_1
  }
}`;
  const FLAT = `plan "Flat" { units mm
  wall id=h exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  room id=r at (0,0) size 9000x7000
}`;
  const SIDE: ViewAsk = { kind: "elevation", side: "bottom" };

  it("are six at most, those with the roofs first, each held to the limit", () => {
    const plan = adaptPlan(ROOFED);
    if (!plan.ok) throw new Error(plan.refusal.message);
    const all = collectMesh(plan.scene);
    const size = (of: { solids: readonly Solid[] } | undefined): number => of!.solids.length;
    const [detailed, whole, bare] = [size(withDetails(all)), size(withRoofs(all)), size(all)];
    expect(new Set([detailed, whole, bare]).size).toBe(3);
    const ways = [
      [false, detailed],
      [false, whole],
      [true, detailed],
      [true, whole],
      [false, bare],
      [true, bare],
    ];
    const sheets: string[] = [];
    const left = ways.map((_, over) => {
      counts.over = over;
      const r = draw(ROOFED, SIDE);
      expect(counts.seen.map((c) => [c.near, c.solids])).toEqual(ways.slice(0, over + 1));
      expect(counts.seen.every((c) => c.limit === MAX_VIEW_LOOKS)).toBe(true);
      sheets.push(r.svg);
      expect(r.notes.some((n) => n.en === NOTE)).toBe(over >= 4);
      return omissions(r.assumptions);
    });
    expect(left).toEqual([
      [],
      ["section-roof-details-over-limit"],
      [],
      ["section-roof-details-over-limit"],
      ["section-roofs-over-limit"],
      ["section-roofs-over-limit"],
    ]);
    // The same sheet whichever way it was counted.
    expect([sheets[2], sheets[3], sheets[5]]).toEqual([sheets[0], sheets[1], sheets[4]]);

    counts.over = ways.length;
    counts.seen = [];
    expect(drawView(ROOFED, SIDE)).toMatchObject({ ok: false, refusal: { code: "E3D_VIEW_TOO_LARGE" } });
    expect(counts.seen).toHaveLength(6);
  });

  it("are two with no pitched roof", () => {
    counts.over = 9;
    expect(drawView(FLAT, SIDE)).toMatchObject({ ok: false, refusal: { code: "E3D_VIEW_TOO_LARGE" } });
    expect(counts.seen.map((c) => c.near)).toEqual([false, true]);
  });
});
