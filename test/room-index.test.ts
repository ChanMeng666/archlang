/** Indexed room and opening queries against full scans in source order (RM9.688). */
import { expect, it, vi } from "vitest";
import { countAnalysisSteps, countAnalysisWithin } from "../src/analysis-steps.js";
import { onPerimeter, openingContact } from "../src/analyze/connector-facts.js";
import { type AccessConnector, connectorConnection } from "../src/analyze/connectors.js";
import { computeRoomClearances } from "../src/analyze/occupancy.js";
import { nearby, roomsByConnector } from "../src/analyze/room-index.js";
import { type RoomBox, roomBox } from "../src/analyze/rooms.js";
import { currentSteps, MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { type GridBox, GridIndex } from "../src/geometry/grid-index.js";
import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";
import { lint } from "../src/lint.js";
import { buildLintContext } from "../src/lint/context.js";
import { boundaryNoWall } from "../src/lint/rules/enclosure.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { MODEL_RANGE_MM as limit } from "../src/num-format.js";
import { resolvePlan } from "../src/resolve-full.js";
import {
  boundaryEntries,
  firstSitesRed,
  firstUnpaid,
  Ledger,
  observeGridIndex,
  OVERLAP_BOXES,
} from "./helpers/charge-order.js";
import { rng } from "./helpers/order-shuffle.js";
import { sharedWall } from "./helpers/shared-wall.js";

it("matches the closed-box scan across scales, on boundaries and off the finite grid", () => {
  const random = rng(9688);
  const boxes: GridBox[] = [
    { minX: -limit, minY: -1.5, maxX: limit, maxY: -1.25 },
    { minX: -limit, minY: -limit, maxX: -limit + 0.125, maxY: -limit + 0.5 },
    { minX: -Infinity, minY: 0, maxX: -1, maxY: 0 },
    { minX: limit - 0.5, minY: limit - 0.125, maxX: limit, maxY: limit },
    { minX: 0, minY: Number.NaN, maxX: 100, maxY: 200 },
  ];
  for (let i = 0; i < 64; i++) {
    const minX = random() * 8000 - 4000;
    const minY = random() * 2 - 1.25;
    boxes.push({ minX, minY, maxX: minX + 2 ** ((i % 14) - 3), maxY: 0.75 });
  }
  boxes.push({ minX: -limit, minY: 0.75, maxX: limit, maxY: 1 });
  const near = nearby(boxes);
  const finite = (b: GridBox) => Object.values(b).every(Number.isFinite);
  for (const q of [...boxes, ...boxes.map((b) => ({ ...b, minX: b.maxX, minY: b.maxY }))]) {
    const scan = boxes.flatMap((b, i) => {
      if (!finite(b) || !finite(q)) return [i];
      return b.maxX < q.minX || b.minX > q.maxX || b.maxY < q.minY || b.minY > q.maxY ? [] : [i];
    });
    expect(near(q)).toEqual(scan);
  }
});

function compare(rooms: Map<string, RoomBox>, connectors: AccessConnector[], tol: number) {
  // A separate storey map makes the reference probe independent of openingFacePoint's cache.
  const reference = new Map(rooms);
  const links = connectors.map((el) => ({ el }));
  const contacts = onPerimeter(links, rooms, tol);
  const near = roomsByConnector(rooms, tol);
  for (const box of rooms.values()) {
    const scan = links.flatMap(({ el }) => {
      const at = openingContact(el, box, reference, tol);
      return at ? [[el.id, at]] : [];
    });
    expect(contacts(box).map(({ link, at }) => [link.el.id, at])).toEqual(scan);
  }
  for (const c of connectors) {
    const candidates = near(c);
    for (const policy of ["probe", "drop"] as const) {
      expect(connectorConnection(c, candidates, tol, policy)).toEqual(connectorConnection(c, reference, tol, policy));
    }
  }
}

it("keeps the same contacts and face ties at exact and fractional reaches", () => {
  const random = rng(691);
  const rooms = new Map<string, RoomBox>();
  const links: AccessConnector[] = [];
  rooms.set("north", { x: -limit, y: -1.25, w: 2 * limit, h: 1 });
  for (let i = 0; i < 24; i++) {
    const x = i === 0 ? -limit : i === 1 ? limit - 10 : random() * 10000 - 5000;
    const w = i < 2 ? 10 : random() * 1000 + 0.125;
    const y = 360.25;
    rooms.set(String(i), { x, y, w, h: 1.125 });
    for (const delta of [-0.125, 0, 0.125]) {
      const at = { x: x + w / 2, y: 0.25 + delta };
      links.push({
        kind: "door",
        id: String(links.length),
        at,
        width: w,
        host: { a: { x, y: at.y }, b: { x: x + w, y: at.y }, wallId: "wall", thickness: 720, category: "partition" },
      });
      links.push({
        kind: "opening",
        id: String(links.length),
        at: { x: x + w, y: y - 200 + delta },
        width: w,
        host: null,
      });
    }
  }
  rooms.set("south", { x: -limit, y: 361.375, w: 2 * limit, h: 1 });
  compare(rooms, links, 200);
});

it.each([
  sharedWall(4, 900, false, 720),
  `plan "Arc" {
  units mm
  wall id=w exterior thickness 720 { (6000,3000) arc (0,3000) radius 3000 }
  room id=r circle at (3000,3000) radius 2640
  room at (18000,1000) size 2000x2000
  door on w at 52% width 900
  opening on w at 78% width 800
}`,
])("retains the original room boxes and contact positions on a thick host %#", (src) => {
  const { ir } = resolvePlan(src);
  expect(ir).not.toBeNull();
  const rooms = ir!.elements.filter((e) => e.kind === "room");
  const doors = ir!.elements.filter((e) => e.kind === "door");
  const openings = ir!.elements.filter((e) => e.kind === "opening");
  expect(doors.length).toBeGreaterThan(0);
  compare(new Map(rooms.map((r) => [r.id, roomBox(r)])), [...doors, ...openings], 200);
  const floors = computeRoomClearances(rooms, [], doors, openings, ir!.walls, 200);
  expect(floors.map((f) => f.hasConnector)).toEqual(rooms.map((_, i) => i < doors.length));
  expect(floors[0]!.reachableClearAreaM2).toBeGreaterThan(0);
  expect(lint(src).filter((d) => d.code === "W_ROOM_DISCONNECTED")).toHaveLength(rooms.length - doors.length);
});

// Counts read from the full boundary scan on main plus RM9.691. The tolerance still
// applies to boxesNear, even when shrinking the query itself would invert it.
it.each([
  [1000, 521],
  [1500, 64],
  [1501, 22],
])("retains the negative-tolerance pair charge at x=%i", (x, expected) => {
  const src = `plan "Negative" {
  units mm
  room at (1000,1000) size 2000x2000
  room at (${x},1000) size 2000x2000
}`;
  const { steps, value } = countAnalysisSteps(() => lint(src, { ruleset: { tolMm: -1500 } }));
  expect(value.map((d) => d.code)).toEqual(["W_ROOM_DISCONNECTED", "W_ROOM_DISCONNECTED", "W_NO_ENTRANCE"]);
  expect(steps).toBe(expected);
});

it("moves both leaf seeds onto the face when a counter blocks the centre", () => {
  const { ir } = resolvePlan(`plan "Leaves" {
  units mm
  wall id=w exterior thickness 720 { (0,0) (4000,0) }
  room id=r polygon (0,360) (4000,360) (4000,4360) (0,4360)
  door double on w at 2000 width 2000
  furniture counter at (1600,360) size 800x4000
}`);
  expect(ir).not.toBeNull();
  const rooms = ir!.elements.filter((e) => e.kind === "room");
  const doors = ir!.elements.filter((e) => e.kind === "door");
  const furniture = ir!.elements.filter((e) => e.kind === "furniture");
  expect(rooms[0]!.poly).toBeDefined();
  expect(doors[0]!.doorKind).toBe("double");
  // Two disjoint 1.6 m by 4 m strips. The centre cannot seed either of them.
  expect(computeRoomClearances(rooms, furniture, doors, [], ir!.walls, 200)).toEqual([
    { roomId: "r", hasConnector: true, reachableClearAreaM2: 12.8, totalClearAreaM2: 12.8 },
  ]);
});

it("pays before insertion, dense walks and sparse key reads, with or without a caller's meter", () => {
  const dense = { minX: 0, minY: 0, maxX: 1150, maxY: 150 };
  const sparse = { ...dense, maxX: 100000 };
  for (const caller of [true, false]) {
    const ledger = new Ledger(currentSteps);
    const restore = observeGridIndex(ledger.work, 1 / RING_READS_PER_STEP);
    const visit = () => {
      const near = nearby([...OVERLAP_BOXES]);
      const narrow = near(dense);
      return [narrow, near(sparse)];
    };
    try {
      const result = caller ? withStepMeter(0, visit) : { value: visit() };
      expect(result).toMatchObject({
        value: [
          [0, 1, 2],
          [0, 1, 2],
        ],
      });
    } finally {
      restore();
    }
    expect(firstUnpaid(ledger.entries)).toBeUndefined();
    expect(firstSitesRed(ledger.entries, ["insert", "walk"])).toEqual({ insert: "red", walk: "red" });
    const seen = ledger.entries.flatMap((e) => ("work" in e ? [e.work] : []));
    expect(seen).toContain("column keys");
    expect(seen).toContain("column sort");
    expect(seen).toContain("column");
    expect(seen).toContain("rows");
  }
});

it("a refused fill or walk never starts and does not borrow a fresh meter", () => {
  const boxes = [...OVERLAP_BOXES];
  const near = nearby(boxes);
  const seen: string[] = [];
  const restore = observeGridIndex((kind) => seen.push(kind));
  try {
    // One step buys the extent pass or the grid count, not the insert or walk.
    expect(withStepMeter(MAX_EVAL_STEPS - 1, () => nearby(boxes))).toHaveProperty("signal");
    expect(withStepMeter(MAX_EVAL_STEPS - 1, () => near(boxes[0]!))).toHaveProperty("signal");
  } finally {
    restore();
  }
  expect(seen).toEqual([]);
});

it("revisits a rejected prefix on a return to the start of the row", () => {
  const { warnings, entries } = boundaryEntries(`plan "Return" {
  units mm
  for i in 0..4 { room at (2000*i,0) size 2000x2000 }
  room at (0,2000) size 4000x2000
}`);
  // Three contacts across the row, then two with the rooms at its start.
  expect(warnings).toBe(5);
  expect(firstUnpaid(entries)).toBeUndefined();
});

it("charges the fill, walk, bucket and ordered result of a single-cell query", () => {
  const point = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  // Extent, column + cell (36 + 16 reads), grid, walk (18), entry, result.
  const whole = withStepMeter(0, () => nearby([point])(point));
  expect(whole).toMatchObject({ value: [0], used: 1 + 4 + 1 + 2 + 1 + 1 });
  const oneShort = withStepMeter(MAX_EVAL_STEPS - whole.used + 1, () => nearby([point])(point));
  expect(oneShort).toHaveProperty("signal");
});

it("a refused standalone query discards partial hits and pays before scanning again", () => {
  const boxes = [...OVERLAP_BOXES];
  const near = nearby(boxes);
  // Plant a refusal at the walk without filling an enormous grid.
  const range = vi.spyOn(GridIndex.prototype, "rangeCells").mockReturnValueOnce(MAX_EVAL_STEPS * RING_READS_PER_STEP);
  try {
    expect(countAnalysisSteps(() => near(boxes[0]!))).toEqual({ steps: 1, value: [0, 1] });
    expect(countAnalysisWithin(0, () => near(boxes[2]!))).toEqual({ steps: 1, stopped: true });
    expect(near(boxes[2]!)).toEqual([2]);
    expect(range).toHaveBeenCalledTimes(1);
  } finally {
    range.mockRestore();
  }
});

it("the paid boundary scan skips a receding prefix", () => {
  let previous = 0;
  for (const n of [50, 100, 200, 400]) {
    const { ir, levels } = resolvePlan(sharedWall(n, 900, true));
    expect(ir).not.toBeNull();
    const storey = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
    const ctx = buildLintContext(storey.ir, DEFAULT_RULESET, LINT_RULES, storey.building);
    expect(ctx.rooms).toHaveLength(n);
    let reads = 0;
    for (const box of ctx.roomRects.values()) {
      const x = box.x;
      Object.defineProperty(box, "x", {
        get() {
          reads++;
          return x;
        },
      });
    }
    // Open-plan neighbours have no warning, so only the broad phase reads the boxes.
    expect(boundaryNoWall.check(ctx)).toEqual([]);
    expect(reads).toBeGreaterThan(n);
    if (previous) expect(reads).toBeLessThanOrEqual(2.3 * previous);
    previous = reads;
  }
});
