/**
 * `W_ROOM_NO_CLEAR_PATH` reads only the cells round each entrance of a polygon room (card RM9.541), a number
 * of reads that does not grow with the room. What it answers over a family of halls is pinned.
 */
import { describe, expect, it } from "vitest";
import { computeRoomClearances } from "../src/analyze/occupancy.js";
import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";
import { lint, lintReport } from "../src/index.js";
import { resolve } from "../src/resolve-full.js";
import type { RDoor, RFurniture, ROpening, RRoom } from "../src/ir.js";
import { parse } from "../src/parser.js";
import { sha256 } from "./helpers/digest.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";

/** Polygon rooms entered by doors, double doors and openings on every side, with pieces by the doorways. */
function family(): string[] {
  const plans: string[] = [];
  // An L-shaped hall at several sizes (the cell grows with the room), turned and mirrored.
  for (const L of [6000, 21000, 90000])
    for (const turn of [0, 1, 2, 3])
      for (const flip of [false, true]) {
        const u = L / 6;
        const map = ([x, y]: [number, number]): [number, number] => {
          let p: [number, number] = flip ? [L - x, y] : [x, y];
          for (let i = 0; i < turn; i++) p = [L - p[1], p[0]];
          return p;
        };
        const pt = (x: number, y: number): string => `(${map([x, y]).join(",")})`;
        const box = (x: number, y: number, w: number, h: number): string => {
          const [a, b] = [map([x, y]), map([x + w, y + h])];
          return `at (${Math.min(a[0], b[0])},${Math.min(a[1], b[1])}) size ${Math.abs(a[0] - b[0])}x${Math.abs(a[1] - b[1])}`;
        };
        const ring = `${pt(0, 0)} ${pt(L, 0)} ${pt(L, 3 * u)} ${pt(3 * u, 3 * u)} ${pt(3 * u, L)} ${pt(0, L)}`;
        const t = Math.max(700, L / 40);
        const before = {
          a: `furniture bookshelf ${box(u - 900, 0, 1800, t)}`,
          b: `furniture bookshelf ${box(0, 4 * u - 800, t, 1600)}`,
          c: `furniture bookshelf ${box(3 * u - t, 5 * u - 800, t, 1600)}`,
          d: `furniture bookshelf ${box(2 * u - 1100, L - t, 2200, t)}`,
          e: `furniture bookshelf ${box(L - t, 2 * u - 800, t, 1600)}`,
        };
        for (const piece of [
          "",
          // One leaf of `a` and the middle; every entrance; all but `a`, with the arm below shut off.
          `furniture bookshelf ${box(u - 300, 0, 1600, t)}`,
          Object.values(before).join("\n  "),
          `${before.b}\n  ${before.c}\n  ${before.d}\n  furniture bookshelf ${box(0, 3.5 * u, 3 * u, t)}`,
        ])
          plans.push(`plan "L" {
  units mm
  wall id=shell exterior thickness 200 { ${ring} close }
  room id=hall polygon ${ring} label "Hall" uses hall
  door double id=a at ${pt(u, 0)} width 1200 wall shell
  door id=b at ${pt(0, 4 * u)} width 900 wall shell
  opening id=c at ${pt(3 * u, 5 * u)} width 1000 wall shell
  door double id=d at ${pt(2 * u, L)} width 1600 wall shell
  door id=e at ${pt(L, 2 * u)} width 800 wall shell
  ${piece}
}`);
      }
  return plans;
}

const parts = (src: string) => {
  const ir = resolve(parse(src).plan!).ir;
  const of = <T>(kind: string): T[] => ir.elements.filter((e) => e.kind === kind) as T[];
  return {
    rooms: of<RRoom>("room"),
    furniture: of<RFurniture>("furniture"),
    doors: of<RDoor>("door"),
    openings: of<ROpening>("opening"),
    walls: ir.walls,
  };
};

describe("the entrances of a polygon room", () => {
  it("give the readings pinned here, and every hall shut at all its entrances is reported", async () => {
    await settleWorkerRpc();
    const plans = family();
    const out: unknown[] = [];
    const reported: number[] = [];
    let sealed = 0;
    let partial = 0;
    for (const src of plans) {
      await yieldToEventLoop();
      const p = parts(src);
      const rc = computeRoomClearances(p.rooms, p.furniture, p.doors, p.openings, p.walls, 1);
      const warned = lint(src).filter((d) => d.code === "W_ROOM_NO_CLEAR_PATH");
      out.push(rc, warned);
      if (warned.length > 0) reported.push(out.length / 2 - 1);
      if (rc[0]!.reachableClearAreaM2 === 0) sealed++;
      else if (rc[0]!.reachableClearAreaM2 < rc[0]!.totalClearAreaM2) partial++;
    }
    // The family holds the cases the seeds decide: rooms shut at every entrance and rooms part reached.
    expect(plans).toHaveLength(96);
    expect([sealed > 0, partial > 0]).toEqual([true, true]);
    // The third of each four plans has a piece across every entrance. RM9.923 (F5) moved eight of the 96: that plan of
    // the 90 m hall (66, 70, 74, … 94) gained its warning in all eight frames. No floor area moved in any of them, and
    // the other 88 are byte for byte what a scan of the whole grid gave (was 315e56ad).
    expect(reported).toEqual(plans.map((_, i) => i).filter((i) => i % 4 === 2));
    expect(sha256(JSON.stringify(out))).toBe("80a8729552507de00ad87bb9f65f0ca30143670e1b41ba7d6fa03b02f587f4ec");
    // 36 s under coverage on the nightly runner (2026-12-25); the reads themselves are the subject.
  }, 120_000);

  it("read a number of cells that does not grow with the room, each charged before it is read", () => {
    // Five doors in the slanted side of a wedge, and a shelf that shuts the far corner off, so no door is left
    // unread for want of floor to reach. Each floor cell a door looks at reads its wall's thickness once.
    const reads = (L: number, take?: (steps: number) => boolean) => {
      const p = parts(`plan "Wedge" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (${L},${L / 2}) (${L},${L}) (0,${L}) close }
  room id=hall polygon (0,0) (${L},${L / 2}) (${L},${L}) (0,${L}) label "Hall" uses hall
  ${[2, 3, 4, 5, 6].map((i) => `door id=d${i} at (${(L * i) / 8},${(L * i) / 16}) width 1200 wall shell`).join("\n  ")}
  furniture bookshelf at (0,${0.8 * L}) size ${L}x${0.05 * L}
}`);
      let cells = 0;
      const doors = p.doors.map((d) => {
        const host = { ...d.host! };
        const { thickness } = host;
        Object.defineProperty(host, "thickness", { enumerable: true, get: () => (cells++, thickness) });
        return { ...d, host };
      });
      let steps = 0;
      let short = 0;
      const pay = (n: number): boolean => {
        if (take && !take(n)) return false;
        steps += n;
        return true;
      };
      const budget = { verticals: [], minAreaM2: 1, take: pay, short: () => short++ };
      const [rc] = computeRoomClearances(p.rooms, p.furniture, doors, p.openings, p.walls, 1, budget);
      return { cells, steps, short, rc: rc! };
    };
    // 27 m² at the finest cell and 10,800 m² at the cell cap.
    for (const L of [6000, 120000]) {
      const { cells, steps, short, rc } = reads(L);
      expect(rc.reachableClearAreaM2).toBeGreaterThan(0.5 * rc.totalClearAreaM2);
      expect(rc.reachableClearAreaM2).toBeLessThan(rc.totalClearAreaM2);
      // Two reads a door for its own facts; the cells of five windows of about ten by ten, a few times each.
      expect(cells).toBeGreaterThan(50);
      expect(cells).toBeLessThanOrEqual(3000);
      expect(cells).toBeLessThanOrEqual(steps * RING_READS_PER_STEP);
      expect(short).toBe(0);
    }
    // Where the steps are refused nothing is read, the skip is filed and nothing is said of the room.
    const none = reads(6000, () => false);
    expect(none.cells).toBeLessThanOrEqual(20); // the doors' own facts, no cell
    expect(none.short).toBe(1);
    expect(none.rc.reachableClearAreaM2).toBe(none.rc.totalClearAreaM2);
  });

  it("are skipped, and the skip filed, where there are too many of them in a thick slanted wall", () => {
    const plan = (n: number): string => `plan "Thick" {
  units mm
  wall id=s exterior thickness 6000 { (0,0) (50000,5000) }
  room id=a polygon (0,0) (50000,5000) (0,5000) label "Hall" uses hall
  furniture bookshelf at (0,3000) size 30000x1900
  ${Array.from({ length: n }, (_, i) => `opening id=o${i} at (25000,2500) width 48000 wall s`).join("\n  ")}
}`;
    const skips = (n: number): string[] =>
      lintReport(plan(n))
        .coverage!.families.find((f) => f.family === "circulation")!
        .skipped?.map((s) => s.reason) ?? [];
    expect(skips(1)).not.toContain("stair-budget");
    expect(skips(400)).toContain("stair-budget");
  }, 30_000);
});
