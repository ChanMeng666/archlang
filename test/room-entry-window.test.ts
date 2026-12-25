/**
 * `W_ROOM_NO_CLEAR_PATH` reads only the cells round each entrance of a polygon room (card RM9.541):
 * the same answers as a scan of the whole room's grid, for a number of reads that does not grow
 * with the room.
 */
import { describe, expect, it } from "vitest";
import { computeRoomClearances } from "../src/analyze/occupancy.js";
import { lint } from "../src/index.js";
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
  it("give byte for byte what a scan of the whole grid gave", async () => {
    await settleWorkerRpc();
    const plans = family();
    const out: unknown[] = [];
    let sealed = 0;
    let partial = 0;
    for (const src of plans) {
      await yieldToEventLoop();
      const p = parts(src);
      const rc = computeRoomClearances(p.rooms, p.furniture, p.doors, p.openings, p.walls, 1);
      const warned = lint(src).filter((d) => d.code === "W_ROOM_NO_CLEAR_PATH");
      out.push(rc, warned);
      if (rc[0]!.reachableClearAreaM2 === 0) sealed++;
      else if (rc[0]!.reachableClearAreaM2 < rc[0]!.totalClearAreaM2) partial++;
    }
    // The family holds the cases the seeds decide: rooms shut at every entrance and rooms part reached.
    expect(plans).toHaveLength(96);
    expect([sealed > 0, partial > 0]).toEqual([true, true]);
    // Taken with this digest on the tree before the change, where every entrance read every cell twice.
    expect(sha256(JSON.stringify(out))).toBe("315e56adb6dd95cc1361a1c974ead5035e8120b49bfe0c7e7a07f351d75d371f");
    // 36 s under coverage on the nightly runner (2026-12-25); the reads themselves are the subject.
  }, 120_000);

  it("read a number of cells that does not grow with the room", () => {
    // A double door asks of each cell it reads whether that lies between its jambs, by its width:
    // the reads of `width` count the cells read for its two leaves.
    const reads = (L: number): number => {
      const p = parts(`plan "Sq" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (${L},0) (${L},${L}) (0,${L}) close }
  room id=hall polygon (0,0) (${L},0) (${L},${L}) (0,${L}) label "Hall" uses hall
  door double id=a at (${L / 2},0) width 1200 wall shell
}`);
      let n = 0;
      const doors = p.doors.map((d) => {
        const counted = { ...d };
        Object.defineProperty(counted, "width", {
          enumerable: true,
          get: () => {
            n++;
            return d.width;
          },
        });
        return counted as RDoor;
      });
      const rc = computeRoomClearances(p.rooms, p.furniture, doors, p.openings, p.walls, 1);
      expect(rc[0]!.reachableClearAreaM2).toBe(rc[0]!.totalClearAreaM2);
      return n;
    };
    // 36 m² at the finest cell and 14,400 m² at the cell cap (25,000 cells): a whole-grid scan read
    // every free cell four times for the two leaves.
    const [small, large] = [reads(6000), reads(120000)];
    expect(small).toBeGreaterThan(0);
    expect(large).toBeLessThanOrEqual(200);
    expect(small).toBeLessThanOrEqual(200);
  });
});
