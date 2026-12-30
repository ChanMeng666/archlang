/** Bounded work on one wall with a door into each room (RM9.688). */
import { expect, it, vi } from "vitest";
import type { GridBox } from "../src/geometry/grid-index.js";
import { sharedWall } from "./helpers/shared-wall.js";

// Count the rooms supplied to the real connector predicate, the perimeter tests,
// label box tests, access edge reads, swing pairs and cells supplied to widest-path searches.
const reads = { room: 0, perimeter: 0, floor: 0, label: 0, edge: 0, leaf: 0, cells: 0, grid: 0, hits: 0, boxes: 0 };

// Follow queryBox and bucket visits. Count the cell range (or the sparse walk's
// own read count) and every bucket entry, including repeats before de-duplication.
vi.mock("../src/geometry/grid-index.js", async (original) => {
  const real = await original<typeof import("../src/geometry/grid-index.js")>();
  return {
    ...real,
    boxesMeet: (a: GridBox, b: GridBox) => {
      reads.boxes++;
      return real.boxesMeet(a, b);
    },
    GridIndex: class<T> extends real.GridIndex<T> {
      private counting = false;
      override queryBox(box: GridBox): T[] {
        this.counting = true;
        try {
          return super.queryBox(box);
        } finally {
          this.counting = false;
        }
      }
      override forEachBucket(box: GridBox, visit: (bucket: readonly T[]) => void, pay?: (n: number) => void) {
        if (!this.takesFallback(box)) reads.grid += this.rangeCells(box);
        super.forEachBucket(
          box,
          (bucket) => {
            reads.hits += bucket.length;
            visit(bucket);
          },
          (n) => {
            reads.grid += n;
            pay?.(n);
          },
        );
      }
      override forEach(box: GridBox, visit: (item: T) => void, pay?: (n: number) => void) {
        if (!this.counting) return super.forEach(box, visit, pay);
        if (!this.takesFallback(box)) reads.grid += this.rangeCells(box);
        super.forEach(
          box,
          (item) => {
            reads.hits++;
            visit(item);
          },
          (n) => {
            reads.grid += n;
            pay?.(n);
          },
        );
      }
    },
  };
});
vi.mock("../src/analyze/connectors.js", async (original) => {
  const real = await original<typeof import("../src/analyze/connectors.js")>();
  return {
    ...real,
    openingFloors: (...args: Parameters<typeof real.openingFloors>) => {
      reads.floor += args[1].size;
      return real.openingFloors(...args);
    },
    connectorConnection: (...args: Parameters<typeof real.connectorConnection>) => {
      reads.room += args[1].size;
      return real.connectorConnection(...args);
    },
  };
});
vi.mock("../src/analyze/rooms.js", async (original) => {
  const real = await original<typeof import("../src/analyze/rooms.js")>();
  return {
    ...real,
    pointOnRoomEdge: (...args: Parameters<typeof real.pointOnRoomEdge>) => {
      reads.perimeter++;
      return real.pointOnRoomEdge(...args);
    },
  };
});
vi.mock("../src/text-layout.js", async (original) => {
  const real = await original<typeof import("../src/text-layout.js")>();
  return {
    ...real,
    boxesMeet: (...args: Parameters<typeof real.boxesMeet>) => {
      reads.label++;
      return real.boxesMeet(...args);
    },
  };
});
vi.mock("../src/analyze/access-graph.js", async (original) => {
  const real = await original<typeof import("../src/analyze/access-graph.js")>();
  return {
    ...real,
    buildDoorAccessGraph: (...args: Parameters<typeof real.buildDoorAccessGraph>) => {
      const graph = real.buildDoorAccessGraph(...args);
      const edges = graph.edges.map((e) => ({
        ...e,
        get between() {
          reads.edge++;
          return e.between;
        },
        get doorId() {
          reads.edge++;
          return e.doorId;
        },
      }));
      return { ...graph, edges };
    },
  };
});
vi.mock("../src/geometry/swing-overlap.js", async (original) => {
  const real = await original<typeof import("../src/geometry/swing-overlap.js")>();
  return {
    ...real,
    swingsCollide: (...args: Parameters<typeof real.swingsCollide>) => {
      reads.leaf++;
      return real.swingsCollide(...args);
    },
  };
});
vi.mock("../src/analyze/nav-grid.js", async (original) => {
  const real = await original<typeof import("../src/analyze/nav-grid.js")>();
  return {
    ...real,
    widestBottleneck: (...args: Parameters<typeof real.widestBottleneck>) => {
      reads.cells += args[0].nx * args[0].ny;
      return real.widestBottleneck(...args);
    },
  };
});

const { countAnalysisSteps } = await import("../src/analysis-steps.js");
const { lint } = await import("../src/lint.js");

function resetReads() {
  for (const k of Object.keys(reads) as (keyof typeof reads)[]) reads[k] = 0;
}

it("counts both kinds of contact when leaves and a label actually overlap", () => {
  resetReads();
  const findings = lint(`plan "Overlap" {
  units mm
  wall exterior thickness 200 { (0,0) (6000,0) }
  room at (0,0) size 6000x4000 label "Desk" at (3100,300)
  door at (3000,0) width 900
  door at (3200,0) width 900
}`);
  const codes = findings.map((d) => d.code);
  expect(codes).toContain("W_SWING_OBSTRUCTED");
  expect(codes).toContain("W_ANNOTATION_OVERLAP");
  expect(reads.leaf).toBeGreaterThan(0);
  expect(reads.label).toBeGreaterThan(0);
});

function measure(n: number, thickness: number) {
  resetReads();
  const { steps, value } = countAnalysisSteps(() => lint(sharedWall(n, 650, false, thickness)));
  const paths = value.filter((d) => d.code === "W_PATH_TOO_NARROW");
  expect(paths).toHaveLength(n);
  expect(paths.every((d) => d.message.includes("the bottleneck is the door from outside"))).toBe(true);
  expect(value.filter((d) => d.code === "W_BOUNDARY_NO_WALL")).toHaveLength(n - 1);
  expect(value.filter((d) => d.code === "W_DOOR_CLEARANCE")).toHaveLength(n);
  expect(value).toHaveLength(3 * n - 1);
  expect(reads.room).toBeGreaterThanOrEqual(n);
  expect(reads.perimeter).toBeGreaterThanOrEqual(n);
  expect(reads.grid).toBeGreaterThanOrEqual(n);
  expect(reads.hits).toBeGreaterThanOrEqual(n);
  expect(reads.boxes).toBeGreaterThanOrEqual(n);
  if (thickness === 720) expect(reads.floor).toBeGreaterThanOrEqual(n);
  expect(reads.edge).toBeGreaterThanOrEqual(n);
  expect(reads.cells).toBeGreaterThan(n);
  expect(reads.leaf).toBe(0);
  expect(reads.label).toBe(0);
  return { steps, counts: { ...reads } };
}

// Costs for each distinct input are collected once, also when a single pair runs alone.
const readings = new Map<string, ReturnType<typeof measure>>();
function reading(n: number, thickness: number) {
  const key = `${thickness}/${n}`;
  let r = readings.get(key);
  if (!r) {
    r = measure(n, thickness);
    readings.set(key, r);
  }
  return r;
}

// The full-scan precharges for naming both sides of a missing boundary and testing
// earlier rooms still determine where a budget cuts off. Pin those separately.
// Each case adds just one row when the whole table runs.
it.each([
  [50, 200, 8392],
  [100, 200, 18967],
  [200, 200, 46657],
  [400, 200, 130816],
  [50, 720, 8113],
  [100, 720, 18401],
  [200, 720, 45514],
  [400, 720, 128558],
] as const)("%i rooms on a %i mm wall keep the charge and bound each read count", (n, thickness, expected) => {
  const current = reading(n, thickness);
  expect(current.steps).toBe(expected);
  if (n === 50) return;
  const previous = reading(n / 2, thickness);
  for (const k of Object.keys(reads) as (keyof typeof reads)[]) {
    expect(current.counts[k], k).toBeLessThanOrEqual(2.3 * previous.counts[k]);
  }
});

// Open-plan neighbours do not incur the missing-wall finding's conservative naming
// charge. Here we can check the complete analysis tally against the same bound.
const tallies = new Map<number, number>();
function steps(n: number): number {
  const memo = tallies.get(n);
  if (memo !== undefined) return memo;
  const run = countAnalysisSteps(() => lint(sharedWall(n, 900, true)));
  expect(run.value.map((d) => d.code)).toEqual(Array(n).fill("W_HABITABLE_NO_WINDOW"));
  expect(run.steps).toBeGreaterThan(0);
  tallies.set(n, run.steps);
  return run.steps;
}

it.each([50, 100, 200, 400])("%i living rooms also bound the full analysis tally", (n) => {
  const current = steps(n);
  if (n > 50) expect(current).toBeLessThanOrEqual(2.3 * steps(n / 2));
});
