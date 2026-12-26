/**
 * The facts a storey's walks and privacy rules read are worked out once (RM1.3f): the pairs of
 * balconies are compared once per storey, whoever walks it, and the privacy rules share one access
 * walk. Counted through the functions that do the work, never timed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ balconyPairs: 0, walks: 0 }));

vi.mock("../src/geometry/rings-adjacent.js", async (load) => {
  const real = await load<typeof import("../src/geometry/rings-adjacent.js")>();
  return {
    ...real,
    ringsAdjacent: (...a: Parameters<typeof real.ringsAdjacent>) => {
      // The balcony test alone asks within 1 mm (`BALCONY_TOUCH_MM`).
      if (a[2] === 1) calls.balconyPairs++;
      return real.ringsAdjacent(...a);
    },
  };
});
vi.mock("../src/analyze/storey-walk.js", async (load) => {
  const real = await load<typeof import("../src/analyze/storey-walk.js")>();
  return {
    ...real,
    // Counted where a rule asks for it: calls inside `analyze/storey-walk.ts` itself are not seen here.
    storeyWalkDigraph: (...a: Parameters<typeof real.storeyWalkDigraph>) => {
      calls.walks++;
      return real.storeyWalkDigraph(...a);
    },
  };
});

const { clearCache, describe: describePlan, lint } = await import("../src/index.js");

const N = 6;
/** A stair-reached storey of `N` bedrooms in a row off one landing, each with its own balcony. */
const plan = (): string => {
  const w = N * 4000;
  const stair = "stair id=st at (200,4200) size 1000x3000";
  const upper = Array.from({ length: N }, (_, i) => {
    const x = i * 4000;
    return [
      i > 0 ? `wall id=p${i} partition thickness 100 { (${x},0) (${x},4000) }` : "",
      `room id=b${i} at (${x},0) size 4000x4000 label "Bedroom ${i + 1}" uses bedroom`,
      `door id=d${i} at (${x + 2000},4000) width 900 wall mid`,
      `door id=o${i} at (${x + 2000},0) width 900 wall shell`,
      `outdoor id=out${i} balcony at (${x + 500},-1500) size 3000x1500`,
    ].join("\n");
  }).join("\n");
  const shell = `wall id=shell exterior thickness 200 { (0,0) (${w},0) (${w},8000) (0,8000) close }`;
  return `plan "Row" {
  units mm
  level 1 {
    ${shell}
    room id=hall at (0,0) size ${w}x8000 label "Hall" uses hall
    door id=front at (3000,8000) width 1000 wall shell
    ${stair} dir up
  }
  level 2 {
    ${shell}
    wall id=mid partition thickness 100 { (0,4000) (${w},4000) }
    room id=landing at (0,4000) size ${w}x4000 label "Landing" uses hall
    ${upper}
    ${stair} dir down
  }
}`;
};

describe("one storey's walk facts are worked out once (RM1.3f)", () => {
  beforeEach(() => {
    clearCache(); // a cached resolution would carry its balconies in from the test before
    calls.balconyPairs = 0;
    calls.walks = 0;
  });

  it("lint() compares each pair of a storey's balconies once, whichever rules walk it", () => {
    const ds = lint(plan());
    expect(ds.filter((d) => d.severity === "error")).toEqual([]);
    expect(calls.balconyPairs).toBe((N * (N - 1)) / 2);
  });

  it("so does describe(), for its access and its walk", () => {
    const s = describePlan(plan());
    expect(s.levels![1]!.access.rooms.every((r) => r.reachable)).toBe(true);
    expect(calls.balconyPairs).toBe((N * (N - 1)) / 2);
  });

  it("the three privacy rules share one access walk per storey", () => {
    lint(plan());
    // Per storey the privacy rules' one; upstairs also the reachability rule's (the ground floor's
    // reads the access graph as it is). Three per storey for the privacy rules before.
    expect(calls.walks).toBe(3);
  });
});
