/** W_PATH_TOO_NARROW's door attribution spends a bounded COUNT of re-measures. */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * `W_PATH_TOO_NARROW` verifies every door it names by re-measuring the plan with that door
 * widened, and the playground lints on every keystroke, so how many re-measures one `lint()`
 * run may spend is a COUNT bounded by construction (`MAX_ATTRIBUTION_MEASURES`), never a time.
 * This counts the circulation builds a run actually makes — the one the rule always makes,
 * plus the re-measures (`roomBottlenecks`) — on the two plans that made round 2 of this rule
 * fourteen times slower: thirty rooms off one corridor, and thirty rooms in a row. Both are
 * tree-shaped, so the door graph proves every widened door off the other rooms' paths and the
 * single union re-measure settles all thirty attributions.
 */

const calls = { computeCirculation: 0, roomBottlenecks: 0 };
vi.mock("../src/analyze/circulation.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/analyze/circulation.js")>();
  return {
    ...real,
    computeCirculation: (...args: Parameters<typeof real.computeCirculation>) => {
      calls.computeCirculation++;
      return real.computeCirculation(...args);
    },
  };
});
vi.mock("../src/analyze/room-bottlenecks.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/analyze/room-bottlenecks.js")>();
  return {
    ...real,
    roomBottlenecks: (...args: Parameters<typeof real.roomBottlenecks>) => {
      calls.roomBottlenecks++;
      return real.roomBottlenecks(...args);
    },
  };
});

const { lint } = await import("../src/index.js");
const { MAX_ATTRIBUTION_MEASURES } = await import("../src/lint/work.js");

const fixture = (name: string) => readFileSync(join(__dirname, "fixtures", name), "utf8");

afterEach(() => {
  calls.computeCirculation = 0;
  calls.roomBottlenecks = 0;
});

describe("W_PATH_TOO_NARROW's door attribution spends a bounded COUNT of re-measures", () => {
  for (const name of ["star30.arch", "chain30.arch"]) {
    for (const profile of [undefined, "accessibility-advisory"] as const) {
      it(`${name} (${profile ?? "default"}): one model, one union re-measure, and every room still named`, () => {
        const ds = lint(fixture(name), profile ? { profile } : {}).filter((d) => d.code === "W_PATH_TOO_NARROW");
        // Behind the star's hall each door is its own room's. Down the chain each room has one
        // door more to name than the room before it (RM9.1003).
        expect(ds).toHaveLength(name === "star30.arch" ? 30 : 29);
        const named = ds.flatMap((d) => [...d.hints!.join(" ").matchAll(/Widen door "(\w+)"/g)].map((m) => m[1]));
        expect(new Set(named).size).toBe(name === "star30.arch" ? 30 : 29);
        // Every warned room names its door(s): the union re-measure, proved per room by the
        // door graph, did the work an exact re-measure per room used to do.
        for (const d of ds) expect(d.message, d.message).toMatch(/ — the bottlenecks? (is|are) /);
        expect(calls.computeCirculation).toBe(1);
        expect(calls.roomBottlenecks).toBe(1);
      }, 60_000);
    }
  }

  it("an unequal pair no furniture stands before costs no re-measure (RM9.541)", () => {
    // A shelf leaves the narrower leaf of the front pair; the pair into the dead-end room behind is
    // clear. One re-measure names the front pair. The other pair, which reads its full width, is no
    // candidate: it is not measured, alone or with the front pair.
    const pair = (id: string, x: number, y: number, wall: string): string =>
      `door id=${id} at (${x},${y}) width 1000 wall ${wall} hinge left\n  door id=${id}2 at (${x + 850},${y}) width 700 wall ${wall} hinge right`;
    const plan = (inner: string): string => `plan "P" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,8000) (0,8000) close }
  wall id=mid partition thickness 100 { (0,4000) (10000,4000) }
  room id=hall at (0,0) size 10000x4000 label "Hall" uses hall
  room id=back at (0,4000) size 10000x4000 label "Living" uses living
  ${pair("f", 7500, 0, "shell")}
  ${inner}
  furniture bookshelf at (6600,150) size 1300x600
}`;
    const ds = lint(plan(pair("n", 2500, 4000, "mid"))).filter((d) => d.code === "W_PATH_TOO_NARROW");
    expect(ds.map((d) => d.message).join("\n")).not.toContain("between");
    expect(ds).toHaveLength(1);
    expect(calls.roomBottlenecks).toBe(1);
    // As with one plain door in its place.
    calls.roomBottlenecks = 0;
    lint(plan("door id=n at (2500,4000) width 1000 wall mid"));
    expect(calls.roomBottlenecks).toBe(1);
  });

  it("a door that would meet the shelf once it is wider is measured alone too, and not widened (RM9.777)", () => {
    // The shelf runs 100 mm farther. One `double` door 1520 wide would be left 612 mm of its own.
    const lintIt = (x: number) =>
      lint(`plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,8000) (0,8000) close }
  wall id=mid partition thickness 100 { (0,4000) (10000,4000) }
  room id=hall at (0,0) size 10000x4000 label "Hall" uses hall
  room id=back at (0,4000) size 10000x4000 label "Living" uses living
  door id=f at (7500,0) width 1000 wall shell hinge left
  door id=f2 at (8350,0) width 700 wall shell hinge right
  door id=n at (2500,4000) width 1000 wall mid
  furniture bookshelf at (${x - 1300},150) size 1300x600
}`).filter((d) => d.code === "W_PATH_TOO_NARROW");
    expect(lintIt(7900)[0]!.hints!.join(" ")).toContain("lets the walk clear the 700 mm minimum");
    expect(calls.roomBottlenecks).toBe(1);
    calls.roomBottlenecks = 0;
    const [d, ...more] = lintIt(8000);
    expect(more).toEqual([]);
    expect(d!.hints!.join(" ")).not.toContain("lets the walk clear");
    expect(calls.roomBottlenecks).toBe(3);
  });

  it("the per-run cap is a small count, and no run exceeds it, storeys together", () => {
    expect(MAX_ATTRIBUTION_MEASURES).toBeGreaterThanOrEqual(0);
    expect(MAX_ATTRIBUTION_MEASURES).toBeLessThanOrEqual(2);
    for (const name of [
      "examples/hillside-villa.arch",
      "examples/library.arch",
      "examples/garden-house.arch",
      "examples/garden-loft.arch",
    ]) {
      for (const profile of [undefined, "accessibility-advisory"] as const) {
        calls.roomBottlenecks = 0;
        lint(readFileSync(join(__dirname, "..", name), "utf8"), profile ? { profile } : {});
        // At most the cap for the whole run, however many storeys.
        expect(calls.roomBottlenecks, `${name} ${profile ?? "default"}`).toBeLessThanOrEqual(MAX_ATTRIBUTION_MEASURES);
      }
    }
  }, 30_000);
});
