/** arch repair. */

import { resolvePlan } from "../src/resolve-full.js";
import { homesOf, leftHomeOf, swingQuery } from "../src/repair.js";
import { viewFrom } from "../src/repair-origin.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import * as allowances from "../src/analyze/column-parts.js";
import { describe, expect, it, vi } from "vitest";
import * as swing from "../src/geometry/swing-overlap.js";
import { compile, doorLeaves, repair, lint } from "../src/index.js";
import type { RFurniture } from "../src/ir.js";
import type { Diagnostic } from "../src/diagnostics.js";
import { finalBlockers, newRepairErrors } from "../src/repair-check.js";

/**
 * `arch repair` — the explicit source-to-source corrector (ADR 0006). It emits new
 * `.arch` source with furniture pushed out of walls; it never edits render behavior.
 * The output must lint clean of the collision it fixed, be idempotent, and refuse to
 * guess (ambiguous / wall-anchored / scripted pieces are left untouched).
 */

const split = (furn: string) =>
  `plan "P" {
    units mm
    grid 50
    wall exterior  thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
    wall partition thickness 100 { (4000,0) (4000,4000) }
    room id=a at (0,0)    size 4000x4000 label "A"
    room id=b at (4000,0) size 4000x4000 label "B"
    ${furn}
  }`;

const has = (src: string, code: string) => lint(src).some((d) => d.code === code);

describe("arch repair", () => {
  it("pushes furniture out of a wall and the result lints clean", () => {
    const src = split(`furniture sofa at (3200,1000) size 1000x900`);
    expect(has(src, "W_FURNITURE_WALL_COLLISION")).toBe(true);
    const r = repair(src);
    expect(r.changed).toBe(true);
    expect(r.changes[0]!.kind).toBe("moved");
    expect(r.changes[0]!.reason).toContain("wall");
    expect(has(r.source, "W_FURNITURE_WALL_COLLISION")).toBe(false);
  });

  it("clears furniture out of a door's landing", () => {
    // A door on the bottom exterior wall with a chest parked right in the approach.
    const src = `plan "P" {
      units mm grid 50
      wall exterior thickness 200 { (0,0) (5000,0) (5000,5000) (0,5000) close }
      room id=r at (0,0) size 5000x5000 label "R"
      door at (1000,5000) width 900 wall exterior hinge left swing in
      window at (3000,0) width 1200 wall exterior
      furniture chest at (700,4400) size 800x500
    }`;
    expect(has(src, "W_DOORWAY_BLOCKED")).toBe(true);
    const r = repair(src);
    expect(r.changed).toBe(true);
    expect(r.changes[0]!.reason).toContain("doorway");
    expect(has(r.source, "W_DOORWAY_BLOCKED")).toBe(false);
  });

  it("moves furniture out of a door's swing arc", () => {
    const src = `plan "P" {
      units mm grid 50
      wall exterior thickness 200 { (0,0) (5000,0) (5000,5000) (0,5000) close }
      room id=r at (0,0) size 5000x5000 label "R"
      door at (1000,5000) width 1000 wall exterior hinge left swing in
      window at (3000,0) width 1200 wall exterior
      furniture sofa at (600,3600) size 1600x900
    }`;
    expect(has(src, "W_SWING_OBSTRUCTED")).toBe(true);
    const r = repair(src);
    expect(r.changed).toBe(true);
    expect(r.changes[0]!.reason).toContain("swing");
    expect(has(r.source, "W_SWING_OBSTRUCTED")).toBe(false);
  });

  it("clears the leaf even without a grid, with bounded work on a fine grid (RM9.772)", () => {
    const plan = (grid: string, x: string) => `plan "P" {
      ${grid}
      wall exterior thickness 200 { (0,0) (4000,0) }
      door at (2000,0) width 1000 hinge left swing in
      furniture table at (${x},600) size 500x500
    }`;
    // The open leaf runs along x=1500. Contact at the table's right edge still counts.
    const spy = vi.spyOn(swing, "sectorIntersectsRect");
    try {
      for (const [grid, x] of [
        ["", 999],
        ["grid 50", 950],
        ["grid 0.001", 999.999],
      ] as const) {
        const src = plan(grid, "1100");
        expect(has(src, "W_SWING_OBSTRUCTED")).toBe(true);
        spy.mockClear();
        const r = repair(src);
        expect(spy.mock.calls.length).toBeGreaterThan(0);
        expect(spy.mock.calls.length).toBeLessThan(32);
        expect(r.changes.map((c) => c.to)).toEqual([{ x, y: 600 }]);
        expect(r.unresolved).toEqual([]);
        expect(compile(r.source).errors).toEqual([]);
        expect(lint(r.source)).toEqual([]);
        expect(repair(r.source)).toMatchObject({ changed: false, unresolved: [] });
      }
      spy.mockClear();
      const fine = plan("grid 0.000001", "1100");
      const refused = repair(fine);
      expect(refused.source).toBe(fine);
      expect(refused.unresolved[0]?.reason).toContain("swing");
      expect(refused.unresolved[0]?.reason).toContain("grid is too fine to write back");
      expect(spy.mock.calls.length).toBeLessThan(32);
    } finally {
      spy.mockRestore();
    }
    expect(repair(plan("", "1000")).changes[0]?.to.x).toBe(999);
    expect(repair(plan("", "999"))).toMatchObject({ changed: false, unresolved: [] });
    const scripted = repair(plan("", "1100 + 0"));
    expect(scripted.changed).toBe(false);
    expect(scripted.unresolved[0]?.reason).toContain("swing");
  });

  it("charges nearby leaves on a clear floor of 1000 doors and 2600 tables", () => {
    const src = `plan "Large" {
      wall exterior thickness 200 { (0,0) (4000000,0) }
      for i in 0..1000 { door at (2000+i*4000,0) width 1000 hinge left swing in }
      for i in 0..2600 { furniture table at (i*1000,5000) size 500x500 }
    }`;
    const { ir, diagnostics } = resolvePlan(src);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const leaves = ir!.elements.flatMap((e) => (e.kind === "door" ? doorLeaves(e) : []));
    const tables = ir!.elements.filter((e) => e.kind === "furniture");
    expect(leaves).toHaveLength(1000);
    expect(tables).toHaveLength(2600);
    // The old two scans charged 5,200,000 steps and reported the last 100 tables.
    let steps = 0;
    const hits = swingQuery(leaves, (n) => {
      steps += n;
      return steps <= MAX_EVAL_STEPS;
    });
    const view = viewFrom(undefined);
    const results = tables.map((f) => hits({ ...f.at, ...f.size }, view)?.length);
    expect(results.every((n) => n === 0)).toBe(true);
    expect(steps).toBeGreaterThan(0);
    expect(steps).toBeLessThan(100_000);
    expect(hits({ x: 1000, y: 600, w: 500, h: 500 }, view)).toEqual([leaves[0]]);
  });

  it("still snaps a fixture after running out of swing work", () => {
    const src = `plan "P" {
      wall exterior thickness 200 { (0,0) (6000,0) }
      door at (2000,0) width 1000 hinge left swing in
      furniture wc at (4000,400) size 400x700
    }`;
    expect(has(src, "W_FIXTURE_FLOATING")).toBe(true);
    const limited = vi.spyOn(allowances, "ownAllowance").mockReturnValue((n) => n === 0);
    try {
      const r = repair(src);
      expect(r.changes.map((c) => c.to)).toEqual([{ x: 4000, y: 100 }]);
      expect(has(r.source, "W_FIXTURE_FLOATING")).toBe(false);
    } finally {
      limited.mockRestore();
    }
  });

  it("reports a column on the first run, unless the author expects the obstruction", () => {
    const door = "door at (2000,0) width 1000 hinge left swing in";
    const src = `plan "P" {
      wall exterior thickness 200 { (0,0) (6000,0) }
      ${door}
      column at (1100,600) size 500x500
      furniture sofa at (3800,50) size 1200x700
    }`;
    const first = repair(src);
    expect(first.changes.map((c) => c.to)).toEqual([{ x: 3800, y: 100 }]);
    expect(lint(first.source).map((d) => d.code)).toEqual(["W_SWING_OBSTRUCTED"]);
    expect(first.unresolved).toHaveLength(1);
    expect(first.unresolved[0]?.reason).toContain("W_SWING_OBSTRUCTED");
    expect(first.unresolved[0]?.span).toBeUndefined();
    const second = repair(first.source);
    expect(second.changed).toBe(false);
    expect(second.unresolved[0]?.span).toEqual(lint(first.source)[0]?.span);
    const accepted = src.replace(door, `expect W_SWING_OBSTRUCTED reason "retained" ${door}`);
    const result = repair(accepted);
    expect(result.changed).toBe(true);
    expect(lint(result.source)).toMatchObject([
      { code: "W_SWING_OBSTRUCTED", expectation: { span: expect.anything() } },
    ]);
    expect(result.unresolved).toEqual([]);
    expect(repair(result.source)).toMatchObject({ changed: false, unresolved: [] });
  });

  it("checks both leaves of a double door, a curved host and a sliding door", () => {
    const wall = "wall exterior thickness 200 { (0,0) (6000,0) }";
    const pair = "door double at (2500,0) width 2000 swing in";
    const arc = "wall exterior thickness 200 { (1500,0) arc (-1500,0) radius 1500 cw }";
    for (const [host, door, x, y, to] of [
      [wall, pair, 1100, 600, 999],
      [wall, pair, 3400, 600, 3501],
      [arc, "door at (0,1500) width 1000 hinge left swing in", 400, 400, 500],
      [wall, "door sliding at (2000,0) width 1000", 1100, 600, null],
    ] as const) {
      const src = `plan "P" { ${host} ${door} furniture table at (${x},${y}) size 500x500 }`;
      expect(compile(src).errors).toEqual([]);
      expect(has(src, "W_SWING_OBSTRUCTED")).toBe(to !== null);
      const r = repair(src);
      expect(r.changes.map((c) => c.to)).toEqual(to === null ? [] : [{ x: to, y }]);
      expect(r.unresolved).toEqual([]);
      expect(compile(r.source).errors).toEqual([]);
      expect(lint(r.source)).toEqual([]);
    }
  });

  it("agrees with walking each grid tick up to the first clear position", () => {
    for (const [x, y, grid] of [
      [1100, 600, 50],
      [1200, 700, 25],
      [2100, 750, 10],
      [1900, 900, 5],
      [1150, 900, 50],
      [1800, 600, 1],
    ] as const) {
      const src = `plan "P" {
        grid ${grid}
        wall exterior thickness 200 { (0,0) (6000,0) }
        door at (2000,0) width 1000 hinge left swing in
        furniture table at (${x},${y}) size 500x500
      }`;
      expect(compile(src).errors).toEqual([]);
      expect(lint(src).map((d) => d.code)).toEqual(["W_SWING_OBSTRUCTED"]);
      const door = resolvePlan(src).ir!.elements.find((e) => e.kind === "door")!;
      const leaf = doorLeaves(door)[0]!;
      // No candidate closer than the winner can reach the wall in these cases.
      const first: Array<{ x: number; y: number }> = [];
      for (let d: number = grid; !first.length && d <= 1000; d += grid) {
        for (const [dx, dy] of [
          [d, 0],
          [-d, 0],
          [0, d],
          [0, -d],
        ] as const) {
          const at = { x: x + dx, y: y + dy };
          if (!swing.sectorIntersectsRect(leaf, { ...at, w: 500, h: 500 }, 0)) first.push(at);
        }
      }
      expect(first).toHaveLength(1);
      const r = repair(src);
      expect(r.changes.map((c) => c.to)).toEqual(first);
      expect(lint(r.source)).toEqual([]);
    }
  });

  it("snaps a floating wall-fixture onto the nearest wall", () => {
    const src = `plan "P" {
      units mm grid 50
      wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
      room id=r at (0,0) size 4000x4000 label "Bath" uses bath
      door at (2000,4000) width 900 wall exterior hinge left swing in
      furniture wc at (1700,400) size 400x700
    }`;
    expect(has(src, "W_FIXTURE_FLOATING")).toBe(true);
    const r = repair(src);
    expect(r.changed).toBe(true);
    expect(r.changes[0]!.reason).toContain("wall");
    expect(has(r.source, "W_FIXTURE_FLOATING")).toBe(false);
  });

  it("separates two overlapping pieces (the later one yields)", () => {
    const src = split(`furniture sofa at (300,300) size 1500x900\n    furniture table at (800,500) size 1000x900`);
    expect(has(src, "W_FURNITURE_OVERLAP")).toBe(true);
    const r = repair(src);
    expect(r.changed).toBe(true);
    // The earlier piece (sofa) is the anchor; the later (table) is the mover.
    expect(r.changes.map((c) => c.id.replace(/#.*/, ""))).toContain("table");
    expect(r.changes.every((c) => !c.id.startsWith("sofa"))).toBe(true);
    expect(has(r.source, "W_FURNITURE_OVERLAP")).toBe(false);
  });

  it("moves a fixture into its declared room", () => {
    // wc declared `in b` but placed in room a's area.
    const src = split(`furniture wc at (200,200) size 400x700 in b`);
    expect(has(src, "W_FIXTURE_WRONG_ROOM")).toBe(true);
    const r = repair(src);
    expect(r.changed).toBe(true);
    expect(r.changes[0]!.reason).toContain("declared room");
    expect(has(r.source, "W_FIXTURE_WRONG_ROOM")).toBe(false);
  });

  it("is idempotent — repairing a fixed plan makes no further change", () => {
    const r1 = repair(split(`furniture sofa at (3200,1000) size 1000x900`));
    const r2 = repair(r1.source);
    expect(r2.changed).toBe(false);
    expect(r2.source).toBe(r1.source);
  });

  it("leaves a sound plan untouched (verbatim source)", () => {
    const src = split(`furniture sofa at (300,1000) size 2000x900`);
    const r = repair(src);
    expect(r.changed).toBe(false);
    expect(r.source).toBe(src);
  });

  it("refuses to guess for a piece centred exactly on a wall", () => {
    // Centre x = 4000 sits on the partition centreline — no majority side.
    const r = repair(split(`furniture table at (3500,1000) size 1000x900`));
    expect(r.changed).toBe(false);
    expect(r.unresolved.some((u) => u.reason.includes("centred on a wall"))).toBe(true);
  });

  it("does not touch wall-anchored (`against wall`) furniture", () => {
    const r = repair(split(`furniture wc against wall partition side left in a size 400x700`));
    expect(r.changed).toBe(false);
  });

  // -------------------------------------------------------------------------
  // Idempotence: the two ping-pongs that used to make `arch repair`'s output
  // depend on how many times you had run it.
  // -------------------------------------------------------------------------

  /**
   * **Two walls, one piece, no seat on the grid.** The shell is 300 mm thick, so its
   * inner faces are at x = 150 and x = 1950 — an interior exactly 1800 mm wide, holding
   * a piece exactly 1800 mm wide. The one position that clears both walls is x = 150,
   * which `grid 100` does not have. So the wall push off the left wall snapped to 200
   * (50 mm into the right wall), the push off the right wall snapped to 100 (50 mm into
   * the left), and the pass banked whichever it had reached: `repair` returned 200,
   * `repair(repair(…))` returned 100, and it alternated for ever.
   */
  const SQUEEZE = `plan "Squeeze" {
    units mm
    grid 100
    wall id=w exterior thickness 300 { (0,0) (2100,0) (2100,3300) (0,3300) close }
    room id=r0 at (0,0) size 2100x3300
    furniture id=f0 widget at (90,1300) size 1800x1400 in r0
  }`;

  /**
   * **A wall push and an overlap separation with opposite objectives.** `b` overlaps
   * `a` by 100 mm along y, so the separation pushes it UP to y = 100 — which buries it
   * 50 mm in the top wall, so the (higher-priority) wall push sends it back DOWN to
   * y = 200, back onto `a`. Two remedies, each correct on its own, that undo each other.
   */
  const SANDWICH = `plan "Sandwich" {
    units mm
    grid 100
    wall id=w exterior thickness 300 { (0,0) (3000,0) (3000,3000) (0,3000) close }
    room id=r0 at (0,0) size 3000x3000
    furniture id=a widget at (600,700) size 900x600 in r0
    furniture id=b widget at (400,200) size 1100x600 in r0
  }`;
  /** SANDWICH with a piece in each of the clear places beyond `a`, so only the two that undo each other are left. */
  const PACKED = `plan "Sandwich" {
    units mm
    grid 100
    wall id=w exterior thickness 300 { (0,0) (3000,0) (3000,3000) (0,3000) close }
    room id=r0 at (0,0) size 3000x3000
    furniture id=a widget at (600,700) size 900x600 in r0
    furniture id=e widget at (400,700) size 200x600 in r0
    furniture id=b widget at (400,200) size 1100x600 in r0
    furniture id=c widget at (2000,200) size 500x400 in r0
    furniture id=d widget at (600,1500) size 500x500 in r0
  }`;

  it("does not choose between two clear positions that are equally far along the wall", () => {
    const plan = (x: number) => `plan "P" {
      wall partition thickness 200 { (0,0) (0,3000) }
      furniture box at (600,800) size 1000x800
      furniture id=b box at (${x},800) size 600x800
    }`;
    const stuck = repair(plan(0));
    expect(stuck.changed).toBe(false);
    expect(stuck.source).toBe(plan(0));
    expect(stuck.unresolved.find((u) => u.id === "b")?.reason).toBe(
      'at its final position it penetrates wall "partition_1" — moving it to (100,800) would overlap "box_1", which the plan does not have now, and two clear ways out are equally short — left in place; adjust manually',
    );
    expect(compile(plan(2000)).errors).toEqual([]);
    expect(lint(plan(2000))).toEqual([]);
    expect(repair(plan(2000)).unresolved).toEqual([]);
  });

  it("settles a piece with no on-grid seat between two walls instead of ping-ponging", () => {
    const r1 = repair(SQUEEZE);
    expect(repair(r1.source).source).toBe(r1.source);
    // …and it says so: a piece it could not seat is never left looking settled.
    const note = r1.unresolved.find((u) => u.id === "f0");
    expect(note?.reason).toContain("cycles between 2 positions");
    // The change log describes the source the caller got back — never a move that
    // source does not contain.
    for (const c of r1.changes) expect(c.from).not.toEqual(c.to);
  });

  it("does not settle a wall push and an overlap separation by trading one fault for another", () => {
    // The nearest way off `a` is y = 100, 50 mm inside the top wall. Right (x = 1500) and down (y = 1300)
    // are 1100 each: both clear in SANDWICH, so `b` goes to its own side.
    const free = repair(SANDWICH);
    expect(free.source).toBe(SANDWICH.replace("(400,200)", "(1500,200)"));
    expect(free.unresolved).toEqual([]);
    expect(lint(free.source).map((d) => d.code)).not.toContain("W_FURNITURE_OVERLAP");
    // With a piece in each of those, only the wall is left. The no-worse law refuses that trade, so `b` stays
    // where the author put it and the note says where repair would have put it and what that would have hit.
    const r1 = repair(PACKED);
    expect(repair(r1.source).source).toBe(r1.source);
    expect(r1.changed).toBe(false);
    expect(r1.source).toBe(PACKED);
    const note = r1.unresolved.find((u) => u.id === "b");
    expect(note?.reason).toBe(
      'at its final position it overlaps "a" and 1 more — moving it to (400,100) would push it into wall "w", which the plan does not have now — left in place; adjust manually',
    );
  });

  const seat = `plan "Seat" {
  units mm
  room id=hall at (0,0) size 6000x4000
  wall id=post partition thickness 100 { (2750,1200) (2750,1850) }
  wall id=front partition thickness 100 { (2400,2150) (4000,2150) }
  furniture armchair id=bench at (2600,1500) size 600x600
  furniture table id=late at (3100+0,1500) size 400x400
  furniture chair id=reader at (2500,3000) size 400x400 facing bench
}`;

  it("names the solids, seat front and later neighbour after a facing constraint vetoes a move", () => {
    const check = (source: string, faults: string[], codes: string[]) => {
      expect(compile(source).errors).toEqual([]);
      const r = repair(source);
      expect(r.source).toBe(source);
      expect(r.changes).toEqual([]);
      const notes = r.unresolved.filter((n) => n.id === "bench" && n.reason.includes("E_FACING_MISS"));
      expect(notes).toHaveLength(1);
      expect(notes[0]!.reason.split(" — ")[0]).toBe(`at its final position it ${faults.join(" and ")}`);
      expect(
        lint(r.source)
          .flatMap((d) =>
            d.code?.match(/^W_(FURNITURE_OVERLAP|FURNITURE_WALL_COLLISION|SEAT_FACING_WALL)$/) ? [d.code] : [],
          )
          .sort(),
      ).toEqual(codes.sort());
    };
    const post = 'penetrates wall "post"';
    const front = 'has its front against wall "front"';
    const later = 'overlaps "late"';
    const hit = "W_FURNITURE_WALL_COLLISION";
    const seatWall = "W_SEAT_FACING_WALL";
    const pair = "W_FURNITURE_OVERLAP";
    check(seat, [post, front, later], [hit, seatWall, pair]);
    check(seat.replace("3100+0", "3199+0"), [post, front], [hit, seatWall]);
    check(seat.replaceAll("2150", "2150.001"), [post, later], [hit, pair]);
    check(
      seat.replace("  furniture armchair", "  opening on front at 600 width 1000\n  furniture armchair"),
      [post, later],
      [hit, pair],
    );
    check(seat.replace("table id=late", "rug id=late"), [post, front], [hit, seatWall]);
    check(
      seat.replace("  furniture armchair", "  window on post at center width 650 sill 0\n  furniture armchair"),
      [front, later],
      [seatWall, pair],
    );
    const notched = seat.replace(
      "table id=late at (3100+0,1500) size 400x400",
      "counter id=late polygon (3100,1000) (3800,1000) (3800,1900) (3300,1900) (3300,1350) (3100,1350)",
    );
    check(notched, [post, front], [hit, seatWall]);
    check(notched.replaceAll("3300", "3150"), [post, front, later], [hit, seatWall, pair]);
  });

  it("withdraws the neighbour's trial-only overlap and keeps a real one", () => {
    const source = seat.replace("3100+0", "3350+0");
    expect(compile(source).errors).toEqual([]);
    const r = repair(source);
    expect(r.source).toBe(source);
    expect(has(r.source, "W_FURNITURE_OVERLAP")).toBe(false);
    expect(r.unresolved.some((n) => n.id === "late")).toBe(false);
    const left = repair(seat).unresolved.filter((n) => n.id === "late");
    expect(left).toMatchObject([
      { reason: expect.stringContaining('overlaps "bench" — its coordinates are expressions') },
    ]);
  });

  it("withdraws a neighbour's cycle when its first push belonged to a rejected move", () => {
    const src = seat
      .replace("3100+0", "3300")
      .replace(
        "  furniture armchair",
        "  wall id=side partition thickness 100 { (3750,1200) (3750,1950) }\n  furniture armchair",
      );
    expect(compile(src).errors).toEqual([]);
    const r = repair(src);
    expect(r.source).toBe(src);
    expect(r.unresolved.some((u) => u.id === "bench" && u.reason.includes("E_FACING_MISS"))).toBe(true);
    expect(has(r.source, "W_FURNITURE_OVERLAP")).toBe(false);
    expect(r.unresolved.filter((u) => u.id === "late")).toEqual([]);

    // A wall above `late` leaves it only the two sides.
    const standing = src
      .replace("2600,1500", "2800,1500")
      .replace(" facing bench", "")
      .replace(
        "  furniture armchair",
        "  wall id=cap partition thickness 100 { (2750,1100) (3850,1100) }\n  furniture armchair",
      );
    expect(has(standing, "W_FURNITURE_OVERLAP")).toBe(true);
    expect(repair(standing).unresolved.find((u) => u.id === "late")?.reason).toContain("cycles between 2 positions");
  });

  it("rechecks each unnamed neighbour from a loop without conflating its statement and instances", () => {
    const src = seat.replace(
      "furniture table id=late at (3100+0,1500) size 400x400",
      "for i in 0..2 { furniture table at (2900+i*1000,1500) size 400x600 }",
    );
    expect(compile(src).errors).toEqual([]);
    const r = repair(src);
    expect(r.source).toBe(src);
    expect(r.unresolved.filter((u) => u.id.startsWith("table"))).toMatchObject([
      {
        id: "table_2",
        reason: expect.stringContaining('at its final position it overlaps "bench" — its placement is scripted'),
      },
    ]);
    const both = src.replace("i*1000", "i*100");
    expect(compile(both).errors).toEqual([]);
    expect(lint(both).filter((d) => d.code === "W_FURNITURE_OVERLAP")).toHaveLength(3);
    const neighbours = repair(both).unresolved.filter((u) => u.id.startsWith("table"));
    expect(neighbours.map((u) => u.id)).toEqual(["table_2", "table_3"]);
    for (const u of neighbours) expect(u.reason).toContain('overlaps "bench" and 1 more — its placement is scripted');

    const clear = src.replace("2900+i", "3350+i");
    expect(compile(clear).errors).toEqual([]);
    expect(has(clear, "W_FURNITURE_OVERLAP")).toBe(false);
    expect(repair(clear).unresolved.filter((u) => u.id.startsWith("table"))).toEqual([]);
  });

  it("counts the other overlapping pieces without listing their names", () => {
    const src = seat.replace(
      "  furniture chair",
      "  furniture table id=also at (2550+0,1500) size 200x200\n  furniture table id=third at (3010+0,1900) size 300x200\n  furniture chair",
    );
    expect(compile(src).errors).toEqual([]);
    const r = repair(src);
    expect(r.source).toBe(src);
    const reason = r.unresolved.find((u) => u.id === "bench" && u.reason.includes("E_FACING_MISS"))?.reason;
    expect(reason?.split(" — ")[0]).toBe(
      'at its final position it penetrates wall "post" and has its front against wall "front" and overlaps "late" and 2 more',
    );
    const ir = resolvePlan(src).ir!;
    const pieces = ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
    const partial = Array.from({ length: 80 }, (_, left) =>
      finalBlockers(ir, pieces, (n) => {
        left -= n;
        return left >= 0;
      })(pieces[0]!),
    );
    expect(partial.some((s) => s?.includes('overlaps "late" and at least 1 more') && s.includes("work limit"))).toBe(
      true,
    );
  });

  it("keeps the statement name but finds the resolved blocker of an unnamed piece", () => {
    const src = PACKED.replace("id=b ", "");
    const r = repair(src);
    expect(compile(src).errors).toEqual([]);
    expect(r.source).toBe(src);
    expect(r.unresolved).toMatchObject([
      {
        id: "widget#1",
        reason: expect.stringContaining('at its final position it overlaps "a" and 1 more — moving it'),
      },
    ]);
  });

  const throughCall = (src: string) =>
    src
      .replace("  furniture armchair", "  component Unit() {\n  furniture armchair")
      .replace("\n}", "\n  }\n  Unit()\n}");
  for (const [where, draw] of [
    ["at the root", (s: string) => s],
    ["in a directly called component", throughCall],
  ] as const) {
    it(`keeps the real overlap of the unnamed table ${where}`, () => {
      const src = draw(
        seat
          .replace("table id=late at (3100+0,1500) size 400x400", "table at (2900,1500) size 400x600")
          // Walls on its right and above it: it has no way off the seat.
          .replace(
            "  furniture armchair",
            "  wall id=side partition thickness 100 { (3450,1000) (3450,2100) }\n  wall id=cap partition thickness 100 { (2750,1050) (3450,1050) }\n  furniture armchair",
          ),
      );
      expect(compile(src).errors).toEqual([]);
      const r = repair(src);
      expect(r.source).toBe(src);
      expect(has(r.source, "W_FURNITURE_OVERLAP")).toBe(true);
      const table = r.unresolved.filter((u) => u.id === "table#1");
      expect(table).toMatchObject([{ reason: 'at its final position it overlaps "bench" — adjust manually' }]);
      expect(src.slice(table[0]!.span!.start, table[0]!.span!.end)).toContain("table at (2900,1500)");
    });

    it(`withdraws the overlap from an unnamed seat's discarded move ${where}`, () => {
      const src = draw(
        seat
          .replace("armchair id=bench", "armchair")
          .replace("600x600", "600x600 facing reader")
          .replace("3100+0", "3350+0")
          .replace("(2500,3000) size 400x400 facing bench", "(2750,3000) size 300x300"),
      );
      expect(compile(src).errors).toEqual([]);
      const r = repair(src);
      expect(r.source).toBe(src);
      expect(has(r.source, "W_FURNITURE_OVERLAP")).toBe(false);
      expect(r.unresolved.some((u) => u.id === "late")).toBe(false);
      expect(r.unresolved.find((u) => u.id === "armchair#1" && u.reason.includes("E_FACING_MISS"))?.reason).toContain(
        'at its final position it penetrates wall "post"',
      );
    });
  }

  it.each([
    ["W_FIXTURE_FLOATING", "wc", "", "", "is not against a wall"],
    [
      "W_DOORWAY_BLOCKED",
      "table",
      "wall id=side partition thickness 100 { (3950,0) (3950,4000) }\n  door on side at 1500 width 850 swing out",
      "",
      "blocks the clear approach through a door",
    ],
    [
      "W_FURNITURE_ON_STAIR",
      "table",
      "stair id=flight at (3600,0) size 900x3100 dir up",
      "",
      "stands on a stair's flight or landing",
    ],
    [
      "W_FIXTURE_BACK_TO_ROOM",
      "wc",
      "wall id=back partition thickness 100 { (3250,1250) (3900,1250) }",
      " rotate 180",
      "has its back to the room (the wall is on its top side)",
    ],
  ] as const)("reports %s on the neighbour after replay", (code, kind, obstacle, turn, fault) => {
    const src = seat.replace(
      "furniture table id=late at (3100+0,1500) size 400x400",
      `${obstacle}\n  furniture ${kind} id=late at (3350+0,1300) size 400x400${turn}`,
    );
    expect(compile(src).errors).toEqual([]);
    const r = repair(src);
    expect(r.source).toBe(src);
    expect(r.unresolved.some((u) => u.id === "bench" && u.reason.includes("E_FACING_MISS"))).toBe(true);
    const codes = lint(r.source).map((d) => d.code);
    expect(codes).toContain(code);
    expect(codes).not.toContain("W_FURNITURE_OVERLAP");
    expect(r.unresolved.filter((u) => u.id === "late").map((u) => u.reason)).toEqual([
      `${fault} — its coordinates are expressions, so rewriting them would discard that arithmetic — adjust the source`,
    ]);
  });

  it("reads an island stool beside the worktop when checking the returned floor", () => {
    const src = `plan "Island" {
      units mm
      furniture island id=isl at (0,0) size 2400x1000 seating bottom stools 3 overhang 300
      furniture trash_bin at (300,1100) size 200x200
    }`;
    const check = (source: string, overlaps: boolean) => {
      expect(compile(source).errors).toEqual([]);
      expect(has(source, "W_FURNITURE_OVERLAP")).toBe(overlaps);
      const ir = resolvePlan(source).ir!;
      const pieces = ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
      const read = finalBlockers(ir, pieces, allowances.ownAllowance());
      expect(read(pieces[0]!)).toBeNull();
      return read(pieces[1]!);
    };
    expect(check(src, true)).toBe('at its final position it overlaps a stool of "isl"');
    expect(check(src.replace(" seating bottom stools 3 overhang 300", ""), false)).toBeNull();
  });

  it("keeps a measured wall when the rest of the check is incomplete", () => {
    const ir = resolvePlan(seat).ir!;
    const pieces = ir.elements.filter((f): f is RFurniture => f.kind === "furniture");
    const check = (left: number) =>
      finalBlockers(ir, pieces, (n) => {
        left -= n;
        return left >= 0;
      })(pieces[0]!);
    const partial = Array.from({ length: 80 }, (_, i) => check(i)).filter((s) => s?.includes("work limit"));
    expect(partial.some((s) => s?.includes('penetrates wall "post"'))).toBe(true);
    expect(partial.some((s) => s?.includes('has its front against wall "front"'))).toBe(true);
    expect(check(80)).toBe(
      'at its final position it penetrates wall "post" and has its front against wall "front" and overlaps "late"',
    );
  });

  it("charges only the openings on runs that reach the seat front", () => {
    const src = seat.replace(
      "  furniture armchair",
      "  wall id=remote partition thickness 100 { (0,9000) (24000,9000) }\n  for i in 0..20 { opening on remote at (i*1000+500) width 400 }\n  furniture armchair",
    );
    expect(compile(src).errors).toEqual([]);
    const ir = resolvePlan(src).ir!;
    const pieces = ir.elements.filter((f): f is RFurniture => f.kind === "furniture");
    let left = 512;
    const answer = finalBlockers(ir, pieces, (n) => {
      left -= n;
      return left >= 0;
    })(pieces[0]!);
    expect(answer).toBe(
      'at its final position it penetrates wall "post" and has its front against wall "front" and overlaps "late"',
    );
  });

  it("quotes each shortened wall and furniture name in the final and trial explanations", () => {
    const name = "w".repeat(250);
    const quoted = `wall "${"w".repeat(200)}…"`;
    const src = seat.replace("id=post", `id=${name}`).replace("id=late", `id=${name}t`);
    expect(compile(src).errors).toEqual([]);
    const notes = repair(src).unresolved.map((u) => u.reason);
    expect(notes).toContain(`proposed move: pushed clear of ${quoted}`);
    const refusal = notes.find((s) => s.includes("E_FACING_MISS"));
    expect(refusal).toContain(`penetrates ${quoted} and has its front`);
    expect(refusal).toContain(`overlaps "${"w".repeat(200)}…"`);
    const held = repair(PACKED.replace("id=w ", `id=${name} `));
    expect(held.unresolved[0]?.reason).toContain(`would push it into ${quoted},`);
  });

  it("charges the final check before reading the returned floor", () => {
    const ir = resolvePlan(seat).ir!;
    const pieces = ir.elements.filter((f): f is RFurniture => f.kind === "furniture");
    const checked = finalBlockers(ir, pieces, () => false);
    expect(checked(pieces[0]!)).toBe("the final placement check reached its work limit");
  });

  it("keeps the facing error that refused a clear seat", () => {
    const source = SANDWICH.replace(
      "\n  }",
      "\n    furniture chair id=reader at (2000,700) size 100x100 facing b\n  }",
    );
    const r = repair(source);
    expect(r.source).toBe(source);
    const reasons = r.unresolved.filter((u) => u.id === "b").map((u) => u.reason);
    expect(reasons).toContainEqual(expect.stringMatching(/left in place: moving b would produce E_FACING_MISS/));
  });

  it("keeps the cycle fault alongside the facing error that refused its proposed seat", () => {
    const source = PACKED.replace(
      /\n {2}}$/,
      "\n    furniture chair id=reader at (2000,700) size 100x100 facing b\n  }",
    );
    const r = repair(source);
    expect(r.source).toBe(source);
    const reasons = r.unresolved.filter((u) => u.id === "b").map((u) => u.reason);
    expect(reasons).toContainEqual(expect.stringMatching(/during the proposed edit: .*cycles between 2 positions/));
    expect(reasons).toContainEqual(expect.stringMatching(/left in place: moving b would produce E_FACING_MISS/));
  });

  it("leaves a cycle of equal seats at the one the author drew", () => {
    // Neither end is better, so a move between them would change the plan for nothing.
    for (const x of [90, 100, 200]) {
      const src = SQUEEZE.replace("at (90,1300)", `at (${x},1300)`);
      expect(repair(src).source).toBe(src);
    }
  });

  it("writes a position the plan resolves back to", () => {
    // A `in <room> centered` piece is resolver-derived and NOT grid-snapped, so it can
    // sit off the grid; an absolute `at` IS snapped. Re-pointing one as the other used
    // to report a `to` the output did not contain — 37 of 400 generated plans shipped a
    // change log that disagreed with their own source.
    const src = `plan "Off" {
      units mm
      grid 100
      wall id=w exterior thickness 200 { (0,0) (2500,0) (2500,2500) (0,2500) close }
      room id=r0 at (0,0) size 2500x2500
      furniture id=a widget at (100,100) size 900x900 in r0
      furniture id=b widget in r0 centered size 900x900
    }`;
    const r = repair(src);
    const moved = r.changes.filter((c) => c.kind === "moved");
    expect(moved.length).toBeGreaterThan(0);
    // Every reported destination is on the grid the resolver will snap to.
    for (const c of moved) {
      expect(c.to.x % 100).toBe(0);
      expect(c.to.y % 100).toBe(0);
    }
    expect(repair(r.source).source).toBe(r.source);
  });

  it("records a moved position as the printer will write it", () => {
    // Regression, found by `test/fuzz.test.ts`'s round-trip property ("never reports a
    // move its own output does not contain"), which failed on roughly one run in five
    // and reproduced byte-for-byte against an older released `src/` — so this shipped.
    //
    // `planWrite` promises that the source repair is about to write resolves back to
    // the position it reports. It computed that position in full float precision, but
    // `formatPlan` then printed every number through `fmt3`: the change log said the WC went
    // to y = 1117.9999999999982 while the source it handed back said `y 1118`. A
    // consumer diffing the log against the plan saw a 1.8e-12 mm disagreement, and the
    // fuzz property — which compares the log to the RE-RESOLVED output, which is the
    // only honest comparison — caught it. This is the exact counterexample it found
    // (fast-check seed -2029920382).
    //
    // No grid statement, deliberately: `snap` is the identity without one, so nothing
    // else rounds the coordinate on its way to the printer.
    const src = `plan "P" {
  units mm
  wall id=w_shell exterior thickness 100 { (0,0) (3200,0) (3200,5400) (0,5400) close }
  wall id=w_h1 partition thickness 80 { (0,3000) (3200,3000) }
  room id=r0 at (0,0) size 3200x3000
  room id=r1 at (0,3000) size 3200x2400
  door id=o0 hinged on w_shell at 81% width 700
  furniture id=f0 wc at (0,1152) size 300x1800
}
`;
    const r = repair(src);
    const moved = r.changes.find((c) => c.id === "f0" && c.kind === "moved");
    expect(moved, "the counterexample must still move its WC, or it proves nothing").toBeDefined();

    // The property this is here to hold: every reported destination equals the position
    // the emitted source actually resolves to. Asserted over EVERY change, not just the
    // one that failed — a `rotated` entry carries the same coordinates.
    const { ir } = resolvePlan(r.source);
    const where = new Map(
      (ir?.elements ?? []).filter((e) => e.kind === "furniture").map((e) => [e.id, (e as RFurniture).at] as const),
    );
    for (const c of r.changes) {
      const at = where.get(c.id);
      if (!at) continue;
      expect({ x: at.x, y: at.y }, `repair reported "${c.id}" at a place its own output does not`).toEqual(c.to);
    }

    // And the specific value, so a future rounding change has to argue with a number
    // rather than quietly satisfy a self-comparison.
    expect(moved!.to).toEqual({ x: 50, y: 1118 });
    expect(r.source).toContain("at (50,1118)");
  });

  it("is pure across repeated calls on the same source (parse memo untouched)", () => {
    // Regression: repair once mutated the shared parse-cache AST in place, so a second
    // repair() of the byte-identical source saw already-moved furniture and reported
    // zero changes — same input, history-dependent output (ADR 0006 violation).
    const src = split(`furniture sofa at (3200,1000) size 1000x900`);
    const r1 = repair(src);
    const r2 = repair(src);
    expect(r1.changes.length).toBeGreaterThan(0);
    expect(r2.changes).toEqual(r1.changes);
    expect(r2.source).toBe(r1.source);
  });
});

/**
 * RM9.11 (downstream request 3): the two choices repair used to decline are made by one stated
 * order, and the change log names the key that made each; and a piece standing on a stair is
 * moved off it, which on a multi-storey plan is what reconnects the storeys the stair joins.
 * Repair still adds no door or window.
 */
describe("arch repair — deterministic choices (RM9.11)", () => {
  const room = (walls: string, furn: string, extra = "") =>
    `plan "P" {
      units mm
      grid 50
      ${walls}
      room id=r at (0,0) size 4000x4000 label "Bath" uses bath
      ${extra}
      ${furn}
    }`;
  const ring = `wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }`;
  const door = `door at (3000,4000) width 900 wall exterior hinge left swing out`;
  const fixpoint = (src: string): void => {
    const once = repair(src).source;
    expect(repair(once).changed).toBe(false);
    expect(repair(once).source).toBe(once);
  };

  it("snaps a fixture equidistant from two walls onto the one it can back onto by its size", () => {
    // 500 mm to the top face and 500 mm to the left one; a 400×700 WC backs onto a horizontal edge.
    const src = room(ring, `furniture wc at (600,600) size 400x700`, door);
    const r = repair(src);
    expect(r.unresolved).toEqual([]);
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]!.to).toEqual({ x: 600, y: 100 });
    expect(r.changes[0]!.reason).toContain("the walls on its top/left side were equally near");
    expect(r.changes[0]!.reason).toContain("the only one it can back onto by its size");
    expect(has(r.source, "W_FIXTURE_FLOATING")).toBe(false);
    fixpoint(src);
  });

  it("breaks a tie between walls by the smallest wall id, not by direction", () => {
    const top = (id: string) => `wall id=${id} partition thickness 100 { (0,0) (4000,0) }`;
    const left = (id: string) => `wall id=${id} partition thickness 100 { (0,0) (0,4000) }`;
    const basin = `furniture basin at (600,600) size 500x500`; // square: either wall fits it
    // The same two walls, the ids swapped and declared in the other order.
    const a = repair(room(`${left("w_b")}\n${top("w_a")}`, basin));
    expect(a.changes[0]!.to).toEqual({ x: 600, y: 50 });
    expect(a.changes[0]!.reason).toContain('took wall "w_a", by the smallest wall id');
    const b = repair(room(`${top("w_b")}\n${left("w_a")}`, basin));
    expect(b.changes[0]!.to).toEqual({ x: 50, y: 600 });
    expect(b.changes[0]!.reason).toContain('took wall "w_a", by the smallest wall id');
  });

  it("orders unnamed walls by their number, so `partition_2` comes before `partition_10`", () => {
    const far = Array.from(
      { length: 7 },
      (_, k) => `wall partition thickness 100 { (10000,${k * 1000}) (11000,${k * 1000}) }`,
    ).join("\n");
    const walls = [
      `wall exterior thickness 100 { (4000,0) (4000,4000) (0,4000) }`, // exterior_1
      `wall partition thickness 100 { (0,0) (0,4000) }`, // partition_2, on the left
      far, // partition_3 … partition_9
      `wall partition thickness 100 { (0,0) (4000,0) }`, // partition_10, on the top
    ].join("\n");
    const r = repair(room(walls, `furniture basin at (600,600) size 500x500`));
    // Code-unit order would put "partition_10" first and snap the basin to the top.
    expect(r.changes[0]!.to).toEqual({ x: 50, y: 600 });
    expect(r.changes[0]!.reason).toContain('took wall "partition_2", by the smallest wall id');
  });

  it("turns a corner fixture onto the nearest wall face", () => {
    // The bottom edge stands 50 mm off the south face, the left edge on the west one.
    const src = room(ring, `furniture counter at (100,3250) size 600x600 rotate 0`, door);
    const r = repair(src);
    const turn = r.changes.find((c) => c.kind === "rotated");
    expect(turn?.toRotate).toBe(270);
    expect(turn?.reason).toContain("took the nearest wall face");
    expect(r.unresolved).toEqual([]);
    expect(has(r.source, "W_FIXTURE_BACK_TO_ROOM")).toBe(false);
    fixpoint(src);
  });

  it("leaves a piece standing side-on to a wall alone, as lint does", () => {
    // A bed lengthwise along the west wall: no edge it could back onto has a wall, its front is
    // off the wall, and `W_FIXTURE_BACK_TO_ROOM` declines it (PS2.50); repair used to report it.
    const src = room(ring, `furniture bed at (100,1500) size 1600x2000 rotate 0`, door);
    expect(has(src, "W_FIXTURE_BACK_TO_ROOM")).toBe(false);
    const r = repair(src);
    expect(r.changed).toBe(false);
    expect(r.unresolved).toEqual([]);
  });

  it("says a size the wrong way round needs W and H swapped, which no `rotate` can do", () => {
    const src = room(ring, `furniture wc at (100,1500) size 400x700 rotate 0`, door);
    const r = repair(src);
    expect(r.changed).toBe(false);
    expect(r.unresolved.map((u) => u.reason)).toEqual([expect.stringContaining("swap W and H in `size`")]);
  });

  it("moves furniture off a stair's landings, reconnecting the storey above, and adds no door", () => {
    const src = `plan "Stair" {
      units mm
      grid 50
      height 2700
      level 1 "Ground" {
        wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,7000) (0,7000) close }
        wall id=hall_w partition thickness 100 { (2200,0) (2200,7000) }
        room id=hall at (0,0) size 2200x7000 label "Hall" uses hall
        room id=living at (2200,0) size 5800x7000 label "Living" uses living
        door id=front on shell at 21900 width 1000 swing into hall
        door id=d_living on hall_w at 1800 width 900 swing into living
        window id=w1 on shell at 5000 width 1800
        stair id=stair at (100,1000) size 900x3250 dir up
        furniture cabinet at (100,4300) size 900x500
      }
      level 2 "First" {
        wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,7000) (0,7000) close }
        wall id=hall_w partition thickness 100 { (2200,0) (2200,7000) }
        room id=landing at (0,0) size 2200x7000 label "Landing" uses circulation
        room id=bed at (2200,0) size 5800x7000 label "Bed" uses bedroom
        door id=d_bed on hall_w at 1800 width 900 swing into bed
        window id=w2 on shell at 5000 width 1500
        stair id=stair at (100,1000) size 900x3250 dir down
        void id=well at (100,1000) size 900x3250
        furniture wardrobe at (100,450) size 900x500
      }
    }`;
    const onStair = (ds: Diagnostic[]) => ds.filter((d) => d.code === "W_FURNITURE_ON_STAIR");
    const blockedLanding = (ds: Diagnostic[]) =>
      ds.some((d) => d.code === "W_PATH_TOO_NARROW" && d.message.includes('"Landing"'));
    const before = lint(src);
    expect(onStair(before)).toHaveLength(2);
    expect(blockedLanding(before)).toBe(true);
    const r = repair(src);
    expect(r.changes.map((c) => [c.level, c.id, c.to])).toEqual([
      [1, "cabinet#1", { x: 100, y: 5150 }], // past the foot landing
      [2, "wardrobe#2", { x: 1000, y: 450 }], // off the head landing, beside it
    ]);
    for (const c of r.changes) expect(c.reason).toBe("moved off the stair's flight or landing");
    const after = lint(r.source);
    expect(onStair(after)).toEqual([]);
    expect(blockedLanding(after)).toBe(false);
    expect(r.source).toBe(src.replace("(100,4300)", "(100,5150)").replace("(100,450)", "(1000,450)"));
    const count = (s: string, word: string) => s.split("\n").filter((l) => l.trim().startsWith(word)).length;
    expect(count(r.source, "door")).toBe(count(src, "door"));
    expect(count(r.source, "window")).toBe(count(src, "window"));
    const again = repair(r.source);
    expect(again.changed).toBe(false);
    expect(again.source).toBe(r.source);
  });
});

/**
 * RM9.11 review round 1: the cases where a choice must NOT be made, or must not stand. Each plan is
 * a red-team probe (`rt988`), pinned by what repair now does with it.
 */
describe("arch repair — what a choice may not do (RM9.11)", () => {
  /** Two storeys; the upper stairwell is enclosed by the shell, `hall_w` and a guard wall. */
  const well = (furn: string, opts: { guard?: boolean; l1?: string } = {}) => `plan "Stair" {
  units mm
  grid 50
  height 2700
  level 1 "Ground" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,7000) (0,7000) close }
    wall id=hall_w partition thickness 100 { (1050,0) (1050,7000) }
    room id=hall at (0,0) size 1050x7000 label "Hall" uses hall
    room id=living at (1050,0) size 6950x7000 label "Living" uses living
    door id=front on shell at 22500 width 800 swing into hall
    door id=d_living on hall_w at 5800 width 900 swing into living
    window id=w1 on shell at 5000 width 1800
    stair id=stair at (100,1000) size 900x3250 dir up
    ${opts.l1 ?? ""}
  }
  level 2 "First" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,7000) (0,7000) close }
    wall id=hall_w partition thickness 100 { (1050,0) (1050,7000) }
    ${opts.guard === false ? "" : "wall id=guard partition thickness 100 { (0,4300) (1050,4300) }"}
    room id=landing at (0,0) size 1050x4300 label "Landing" uses circulation
    room id=store at (0,4300) size 1050x2700 label "Store" uses storage
    room id=bed at (1050,0) size 6950x7000 label "Bed" uses bedroom
    door id=d_bed on hall_w at 500 width 800 swing into bed
    door id=d_store on hall_w at 5800 width 800 swing into bed
    window id=w2 on shell at 5000 width 1500
    stair id=stair at (100,1000) size 900x3250 dir down
    void id=well at (100,1000) size 900x3250
    furniture bed at (5000,3000) size 1600x2000 rotate 90
    ${furn}
  }
}`;
  const bath = (furn: string) => `plan "P" {
  units mm
  grid 50
  wall id=ext exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
  room id=r at (0,0) size 4000x4000 label "Bath" uses bath
  door at (3000,4000) width 900 wall exterior hinge left swing out
  ${furn}
}`;
  const furnitureLines = (s: string) =>
    s
      .split("\n")
      .filter((l) => l.trim().startsWith("furniture"))
      .map((l) => l.trim().replace(/\s+/g, " ").replace(/, /g, ","));
  const errorsOf = (s: string) => compile(s, { noCache: true }).diagnostics.filter((d) => d.severity === "error");

  for (const [name, at] of [
    ["against the shell (E1)", "(150,2000)"],
    ["against `hall_w` (p2)", "(600,2000)"],
  ] as const) {
    it(`never carries a piece in an enclosed stairwell through a wall: ${name}`, () => {
      const src = well(`furniture cabinet at ${at} size 300x300`);
      const r = repair(src);
      expect(r.changes).toEqual([]);
      expect(r.unresolved.map((u) => u.reason)).toEqual([
        "stands on a stair, and every axis move off it runs into a wall — move it by hand",
      ]);
      expect(furnitureLines(r.source)).toEqual(furnitureLines(src));
    });
  }

  it("puts a piece back when a later fix undoes its move off a stair, and says so (E5)", () => {
    // Off the foot landing is the front door's approach, which pushes the cabinet back on.
    const src = well("", { l1: "furniture cabinet at (100,4300) size 900x500" });
    const r = repair(src);
    expect(r.changes).toEqual([]);
    expect(r.unresolved.map((u) => u.reason)).toEqual([
      "stands on a stair's flight or landing, and every way off it that repair found ran into another fault (a wall, a doorway, another piece) — left in place; move it by hand",
    ]);
    expect(r.unresolved.some((u) => u.reason.includes("parked"))).toBe(false);
  });

  it("never moves a piece onto floor no room covers, nor through a wall", () => {
    // The top wall is nearer by 50 mm, but the bathtub stands there: the overlap push takes the
    // basin into the shell and the wall push clears it to the far side, out of the building.
    // main shipped (900,-600) with lint silent; the no-worse check now holds it.
    // A second bathtub fills the rest of that wall, so the basin cannot go beside the first.
    const pair = "furniture bathtub at (300,100) size 1700x700\nfurniture basin at (900,850) size 500x500";
    const beside = repair(bath(pair));
    expect(beside.changes.map((c) => [c.id, c.to])).toEqual([["basin#2", { x: 2000, y: 100 }]]);
    expect(lint(beside.source)).toEqual([]);
    const src = bath(`${pair}\nfurniture bathtub at (2000,100) size 1700x700`);
    const r = repair(src);
    expect(r.changes).toEqual([]);
    expect(r.unresolved.map((u) => u.reason)).toEqual([
      "moving it to (900,-600) would put it on floor no room covers — left in place; adjust manually",
    ]);
    expect(r.source).toBe(src);
    // With no room drawn at all, the crossing of the shell is what holds it.
    const bare = src.replace(/\n\s*room id=r[^\n]*/, "");
    expect(repair(bare).unresolved.map((u) => u.reason)).toEqual([
      'moving it to (900,-600) would carry it through wall "ext" — left in place; adjust manually',
    ]);
  });

  it("lets a move cross into the next room where no wall stands between them", () => {
    // An open-plan kitchen and dining room: the chair is pushed 300 mm across the zone line, as
    // main pushed it; the room check fires only off every room's floor or through a wall.
    const src = `plan "Open" {
  units mm
  grid 50
  wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  room id=kitchen at (0,0) size 4000x4000 label "Kitchen" uses kitchen
  room id=dining at (4000,0) size 4000x4000 label "Dining" uses dining
  door at (6000,4000) width 900 wall exterior hinge left swing out
  furniture table at (2800,1000) size 800x800
  furniture chair at (3300,1100) size 600x600
}`;
    const r = repair(src);
    expect(r.changes.map((c) => [c.id, c.to, c.reason])).toEqual([
      ["chair#2", { x: 3600, y: 1100 }, "separated from an overlapping piece"],
    ]);
    expect(r.unresolved).toEqual([]);
  });

  it("returns every piece a failed move off a stair pushed, and parks none on the stair (q5b)", () => {
    for (const plant of ["(700,5150) size 300x150", "(100,5150) size 300x150"]) {
      const src = well("", {
        l1: `furniture id=cab cabinet at (100,4300) size 900x500\n    furniture id=nb plant at ${plant}`,
      });
      const onStair = (s: string) => lint(s).filter((d) => d.code === "W_FURNITURE_ON_STAIR").length;
      const r = repair(src);
      expect(r.changed, plant).toBe(false);
      expect(r.source, plant).toBe(src);
      expect(onStair(r.source), plant).toBe(onStair(src));
      expect(r.unresolved.find((u) => u.id === "cab")?.reason, plant).toBe(
        "stands on a stair's flight or landing, and every way off it that repair found ran into another fault (a wall, a doorway, another piece) — left in place; move it by hand",
      );
    }
  });

  it("names the key that decided against a different move, not a twin run behind the same edge (q3)", () => {
    // The top run is drawn as two collinear walls `t1`, `t2`; the left wall `a` (smallest id)
    // has a bathtub on it. The top wins because its side is free, not because `t1` < `t2`.
    const src = `plan "P" {
  units mm
  grid 50
  wall id=a partition thickness 200 { (0,0) (0,4000) }
  wall id=t1 partition thickness 200 { (0,0) (1150,0) }
  wall id=t2 partition thickness 200 { (1150,0) (4000,0) }
  wall id=rest partition thickness 200 { (4000,0) (4000,4000) (0,4000) }
  room id=r at (0,0) size 4000x4000 label "Bath" uses bath
  door id=d1 at (3000,4000) width 900 wall rest hinge left swing out
  furniture bathtub at (100,300) size 700x1700
  furniture basin at (900,900) size 500x500
}`;
    const moved = repair(src).changes.find((c) => c.kind === "moved")!;
    expect(moved.to).toEqual({ x: 900, y: 100 });
    expect(moved.reason).toContain('took wall "t1", the one whose side of the room is free');
  });

  it("breaks a tie toward the wall whose side of the room is free", () => {
    // 800 mm from the top face and from the left one; the bathtub stands on the top wall.
    const src = bath("furniture bathtub at (300,100) size 1700x700\nfurniture basin at (900,900) size 500x500");
    const r = repair(src);
    const moved = r.changes.find((c) => c.kind === "moved")!;
    expect(moved.to).toEqual({ x: 100, y: 900 });
    expect(moved.reason).toContain('took wall "ext", the one whose side of the room is free');
    expect(r.unresolved).toEqual([]);
  });

  it("never writes a `rotate` onto a piece whose turn `facing` states", () => {
    for (const [furn, win] of [
      [
        "furniture counter at (100,3300) size 600x600 facing win",
        "window id=win at (400,4000) width 500 wall exterior",
      ],
      [
        "furniture counter at (1500,3300) size 600x600 facing win",
        "window id=win at (1800,4000) width 500 wall exterior",
      ],
    ] as const) {
      const src = bath(`${win}\n  ${furn}`);
      const r = repair(src);
      expect(r.changes).toEqual([]);
      expect(r.unresolved.map((u) => u.reason)).toEqual([
        "has its back to the room, and its turn is stated by `facing` — point the `facing` at something on its bottom side, or replace it with `rotate 180`",
      ]);
      expect(errorsOf(r.source)).toEqual([]);
    }
  });

  it("lets the snap move a wall fixture that stands on a stair with no single way off", () => {
    const src = `plan "P" {
  units mm
  room id=hall at (0,0) size 6000x5000 label "Hall" uses hall
  walls from rooms exterior 200 partition 100
  door on hall.bottom at 4500 from start width 1000 swing into hall
  window on hall.top at 4500 from start width 1500
  stair id=s1 at (1000,500) size 1000x3000 dir up
  furniture wc at (1300,2400) size 400x700
}`;
    const r = repair(src);
    expect(r.changes.map((c) => [c.kind, c.to, c.reason])).toEqual([
      ["moved", { x: 100, y: 2400 }, "snapped against the nearest wall"],
    ]);
    expect(lint(r.source).some((d) => d.code === "W_FURNITURE_ON_STAIR")).toBe(false);
  });

  it("names the side it turned the piece to", () => {
    // Walls on its top and left; a 700×400 WC can back onto a vertical edge only, so the left.
    const r = repair(bath("furniture wc at (150,100) size 700x400 rotate 90"));
    expect(r.changes.map((c) => [c.toRotate, c.reason])).toEqual([
      [270, "turned to put its back against the wall on its left side"],
    ]);
  });

  it("does not turn a piece in a polygon room, which lint does not judge", () => {
    const src = `plan "P" {
  units mm
  grid 50
  wall id=ext exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
  room id=r polygon (0,0) (4000,0) (4000,4000) (0,4000) label "Kitchen" uses kitchen
  door at (3000,4000) width 900 wall exterior hinge left swing out
  furniture counter at (100,3300) size 600x600 rotate 0
}`;
    expect(lint(src).some((d) => d.code === "W_FIXTURE_BACK_TO_ROOM")).toBe(false);
    const r = repair(src);
    expect(r.changed).toBe(false);
    expect(r.unresolved).toEqual([]);
  });
});

/**
 * RM9.94 (3): a trial's errors are the input's own only when the trial resolves. The input to a
 * repair resolved, so its errors are the drawing estimate's: `E_DRAWING_LIMIT` (here the notes
 * table) and, past 500 warnings, the cap's `E_DIAGNOSTIC_LIMIT`, each at most once. Masking by code
 * alone, whatever the trial, hid a move whose `E_FACING_MISS` the cap dropped behind a marker of the
 * same code. A resolved trial is still masked by code (as a multiset), not by span: a shorter
 * coordinate can shift the marker.
 */
describe("arch repair — the input's own errors (RM9.94)", () => {
  const overBudget = (pieces: string, flooded = "set door(hinge: Left)") =>
    `plan "Workshop" {\n  units mm\n  notes "${"x".repeat(12600)}"\n  room id=main at (0,0) size 6000x4000\n${pieces}\n` +
    `${Array.from({ length: 600 }, () => `  ${flooded}`).join("\n")}\n}`;
  const errorsOf = (src: string) =>
    compile(src, { noCache: true })
      .diagnostics.filter((d) => d.severity === "error")
      .map((d) => d.code);

  it("reports a new error the diagnostics cap hid behind a marker the input already had", () => {
    const src = overBudget(`  furniture desk id=desk at (2000,1200) size 1000x1400
  furniture table id=bench at (2600,1500) size 600x600
  furniture chair id=reader at (2600,3000) size 400x400 facing bench`);
    expect(errorsOf(src)).toEqual(["E_DRAWING_LIMIT", "E_DIAGNOSTIC_LIMIT"]);
    const r = repair(src);
    expect(r.changed).toBe(false);
    expect(r.unresolved).toContainEqual(
      expect.objectContaining({ id: "bench", reason: expect.stringContaining("would produce E_DIAGNOSTIC_LIMIT") }),
    );
  });

  // The same flood line in three spellings. Shortening either coordinate shifts the marker.
  it.each(["set door(hinge: Left)", "set door(hinge:Left)", "set door( hinge: Left )"])(
    "keeps masking the input's errors when a move shifts the marker (`%s`)",
    (flooded) => {
      const src = overBudget(
        `  furniture desk id=desk at (2000,1200) size 1000x1400
  furniture stool id=spare at (2050.0000,1150.0000) size 300x300`,
        flooded,
      );
      const before = compile(src, { noCache: true }).diagnostics.find((d) => d.code === "E_DIAGNOSTIC_LIMIT")!;
      const r = repair(src);
      expect(r.unresolved).toEqual([]);
      expect(r.changes.map((c) => c.id)).toEqual(["spare"]);
      const after = compile(r.source, { noCache: true }).diagnostics.find((d) => d.code === "E_DIAGNOSTIC_LIMIT")!;
      expect(after.span!.start).not.toBe(before.span!.start);
      expect(errorsOf(r.source)).toEqual(["E_DRAWING_LIMIT", "E_DIAGNOSTIC_LIMIT"]);
      const plain = r.source.replaceAll(`\n  ${flooded}`, "").replace(/notes "x+"/, "");
      expect(errorsOf(plain)).toEqual([]);
    },
  );

  describe("newRepairErrors", () => {
    const limit = (message: string): Diagnostic => ({ severity: "error", code: "E_DRAWING_LIMIT", message });
    const marker: Diagnostic = { severity: "error", code: "E_DIAGNOSTIC_LIMIT", message: "cap" };
    const trial = (errors: Diagnostic[], resolved = true) => ({ errors, plan: undefined, resolved });

    it("masks each of the input's errors once, by code, wherever the trial raises it", () => {
      const baseline = [limit("crossed at a"), marker];
      expect(newRepairErrors(baseline, trial([limit("crossed at b"), marker]))).toEqual([]);
      // A second drawing-limit error is beyond the input's count, so it is new.
      expect(newRepairErrors(baseline, trial([limit("crossed at b"), limit("crossed at c")]))).toEqual([
        limit("crossed at c"),
      ]);
      expect(newRepairErrors([], trial([limit("crossed at b")]))).toEqual([limit("crossed at b")]);
    });

    it("reports every error of a trial that does not resolve", () => {
      expect(newRepairErrors([marker], trial([marker], false))).toEqual([marker]);
    });
  });
});

describe("repair respects the crossed run and the whole inset footprint (RM9.637)", () => {
  const across = (
    along: number,
    width: number,
    points = "(0,0) (5000,0) (5000,1000) (0,1000)",
    more = "",
  ) => `plan "P" {
wall id=w partition thickness 100 { ${points} }
opening on w at ${along} width ${width}
furniture id=a table at (1000,-1050) size 3000x1000
furniture id=b table at (2000,-500) size 1000x400${more}
}`;

  it.each([1999, 2000, 2001])("cannot use a %i mm opening in the return of the wall", (width) => {
    // `c`, `d` and `e` stand on the floor above `a` and at its two ends, the other ways off it.
    const src = across(
      8500,
      width,
      undefined,
      "\nfurniture id=c table at (1000,-2100) size 3000x1000\nfurniture id=d table at (0,-650) size 900x600\nfurniture id=e table at (4100,-650) size 900x600",
    );
    expect(lint(src).map((d) => d.code)).toEqual(["W_FURNITURE_OVERLAP"]);
    const r = repair(src);
    expect(r.source).toBe(src);
    expect(r.changes).toEqual([]);
    expect(r.unresolved).toMatchObject([{ id: "b", reason: expect.stringContaining('through wall "w"') }]);
  });

  it("takes the far way off a piece where the near one is through the wall", () => {
    // Above `a` (-1050) less the 400 mm of `b`.
    const r = repair(across(8500, 1999));
    expect(r.changes.map((c) => [c.id, c.to])).toEqual([["b", { x: 2000, y: -1450 }]]);
    expect(lint(r.source)).toEqual([]);
  });

  it("allows the crossing up to a real jamb, also across a collinear vertex", () => {
    // Ask about this exact move independently of the separate doorway landing rule.
    for (const points of ["(0,0) (5000,0)", "(0,0) (2200,0) (2500,0) (5000,0)"]) {
      for (const width of [1999, 2000, 2001]) {
        const src = across(1500, width, points);
        const after = homesOf(src.replace("(2000,-500)", "(2000,50)"));
        expect(after.pieces.size).toBe(2);
        expect([...leftHomeOf(homesOf(src), after).keys()]).toEqual(width < 2000 ? ["|b"] : []);
      }
    }
  });

  it("keeps a collinear run together across the closing seam", () => {
    const points = "(2000,0) (5000,0) (5000,1000) (0,1000) (0,0) close";
    const src = across(11950, 1200, points);
    const after = homesOf(src.replace("(2000,-500)", "(2000,50)"));
    expect(after.pieces.size).toBe(2);
    expect(leftHomeOf(homesOf(src), after).size).toBe(0);
  });

  const notch = "room polygon (0,0) (4000,0) (4000,4000) (1800,4000) (1800,2000) (1200,2000) (1200,4000) (0,4000)";
  const tables = (floor: string) => `plan "P" {
${floor}
furniture id=a table at (1000,500) size 2000x1000
furniture id=b table at (1000,1000) size 2000x1000
}`;

  it("leaves b in place over a notch, an enclosed courtyard or a one-millimetre gap on level 1", () => {
    for (const floor of [
      notch,
      notch.replace("(1800,4000)", "(1800,4000) (1800,3000)"),
      notch + "\nroom at (1200,2600) size 600x1400",
      notch + "\nroom at (1200,2000) size 599x2000",
    ]) {
      const src = tables(floor);
      const r = repair(src);
      expect(r.source).toBe(src);
      expect(r.unresolved).toMatchObject([{ id: "b", reason: expect.stringContaining("floor no room covers") }]);
    }
    const upstairs =
      tables(notch).replace(notch, `level 0 { room at (0,0) size 4000x4000 }\nlevel 1 {\n${notch}`) + "\n}";
    expect(compile(upstairs).diagnostics).toEqual([]);
    expect(repair(upstairs).unresolved[0]?.reason).toContain("floor no room covers");
  });

  it("checks lines and points left by a 100 mm inset, including the closed boundary", () => {
    for (const [size, x] of [
      ["2000x200", 1000],
      ["200x200", 1300],
    ] as const) {
      const src = tables(notch).replace("(1000,1000) size 2000x1000", `(1000,1000) size ${size}`);
      const before = homesOf(src);
      expect(before.pieces.size).toBe(2);
      for (const y of [1900, 1901]) {
        const after = homesOf(src.replace("(1000,1000)", `(${x},${y})`));
        expect(after.pieces.size).toBe(2);
        expect([...leftHomeOf(before, after).keys()]).toEqual(y === 1900 ? [] : ["|b"]);
      }
    }
  });

  it("checks both copies of a rotated and reflected component in their own frames", () => {
    const src = `plan "P" {
component c() { ${notch}
furniture id=b table at (1000,1000) size 2000x1000 }
place c() as a at (0,0) rotate 90
place c() as b at (5000,0) mirror y
}`;
    const after = homesOf(src.replace("(1000,1000)", "(1000,1500)"));
    expect([...leftHomeOf(homesOf(src), after).keys()]).toEqual(["|a.b", "|b.b"]);
  });

  it("does not count a floating point opening as a cut in the wall", () => {
    for (const y of [150, 151]) {
      // Wall reach = half-thickness + thickness. Both have a nearest host.
      const src = across(2500, 1400, "(0,0) (5000,0)").replace("on w at 2500", `at (2500,${y})`);
      const before = homesOf(src);
      const st = before.storeys.get("")!;
      expect(st.walls[0]!.openings).toHaveLength(1);
      expect(st.cuts.size).toBe(y === 150 ? 1 : 0);
      expect(compile(src).diagnostics.map((d) => d.code)).toEqual(y === 150 ? [] : ["W_OPENING_OFF_WALL"]);
      const after = homesOf(src.replace("(2000,-500)", "(2000,50)"));
      expect(after.pieces.size).toBe(2);
      expect([...leftHomeOf(before, after).keys()]).toEqual(y === 150 ? [] : ["|b"]);
    }
  });

  const shallow = "room polygon (0,0) (4000,0) (4000,2000) (1700,2000) (1700,1600) (1500,1600) (1500,2000) (0,2000)";
  const seam = "room at (0,0) size 1500x2000\nroom at (1505,0) size 2495x2000";
  const partial = (floor: string) =>
    tables(floor).replace("(1000,500)", "(1000,400)").replace("(1000,1000)", "(1000,900)");

  it.each([
    // 200 × 200 = 40000 before. After: 200 × 400 in the notch and 1800 × 300 outside.
    ["a partial notch", partial(shallow), "b"],
    // The 5 mm slot grows from 5 × 800 to 5 × 500 + 1800 × 300.
    ["a five-millimetre seam", partial(seam), "b"],
    [
      "the rotated notch",
      partial(shallow).replace('plan "P" {', 'plan "P" {\ncomponent c() {') +
        "\nplace c() as u at (7000,5000) rotate 90\n}",
      "u.b",
    ],
  ] as const)("rejects a larger uncovered footprint over %s", (_label, src, id) => {
    expect(compile(src).diagnostics).toEqual([]);
    expect(lint(src).some((d) => d.code === "W_FURNITURE_OVERLAP")).toBe(true);
    const r = repair(src);
    expect(r.source).toBe(src);
    expect(r.changes).toEqual([]);
    expect(r.unresolved).toMatchObject([{ id, reason: expect.stringContaining("floor no room covers") }]);
  });

  it("compares uncovered area even when both positions have a gap", () => {
    const src = partial(shallow);
    const start = homesOf(src);
    const move = (y: number) => homesOf(src.replace("(1000,900)", `(1000,${y})`));
    // Moving down by a millimetre adds 200 mm² without leaving the outer rectangle.
    expect([...leftHomeOf(start, move(901)).keys()]).toEqual(["|b"]);
    expect(leftHomeOf(start, move(899)).size).toBe(0);
    // A five-millimetre seam runs under the entire inset at both positions.
    const same = partial(seam.replaceAll("x2000", "x3000"));
    const r = repair(same);
    expect(r.changes).toMatchObject([{ id: "b", to: { x: 1000, y: 1400 } }]);
    expect(r.unresolved).toEqual([]);
    expect(repair(r.source).source).toBe(r.source);
  });

  it("compares missing lengths on a line inset already spanning a gap", () => {
    const src = partial(shallow).replace("(1000,900) size 2000x1000", "(1000,1600) size 2000x200");
    const move = (y: number) => homesOf(src.replace("(1000,1600)", `(1000,${y})`));
    const start = homesOf(src);
    expect(start.pieces.size).toBe(2);
    expect(leftHomeOf(start, move(1800)).size).toBe(0);
    expect([...leftHomeOf(start, move(1901)).keys()]).toEqual(["|b"]);
  });

  it("measures the curved room and the piece in the same frame", () => {
    const src = (y: number) => `plan "P" {
component c() {
room id=h polygon (0,0) (4000,0) (4000,4000) arc (0,4000) radius 2000 cw
furniture id=b table at (1500,${y}) size 1000x1000
}
place c() as i at (12000,30000)
}`;
    // The arc starts at y=4000 and reaches y=6000. The inset top
    // corners at x=1600 and 2400 have y limit 4000 + sqrt(2000² - 400²).
    const start = homesOf(src(4500));
    expect(start.storeys.get("")!.rooms[0]!.edges).toBeDefined();
    expect(leftHomeOf(start, homesOf(src(4800))).size).toBe(0);
    expect([...leftHomeOf(start, homesOf(src(5500))).keys()]).toEqual(["|i.b"]);
  });

  it("pins a move if the strip sweep cannot afford the room intersections", () => {
    const trial = (n: number, y: number) =>
      homesOf(`plan "P" {
for i in 0..${n} { room polygon (i*1000,0) (i*1000+700,0) (i*1000+800,2000) (i*1000,2000) }
furniture id=b table at (0,${y}) size ${n * 1000}x1000
}`);
    // The trapezoids widen toward the move. With 400 the first
    // preflight alone costs 4 × choose(1604, 2) > 5 million.
    expect(leftHomeOf(trial(200, 100), trial(200, 200)).size).toBe(0);
    // At 300 each sweep fits alone, but two exceed the same allowance.
    expect(leftHomeOf(trial(300, 100), trial(300, 200)).get("|b")).toContain("exceed the floor and wall check budget");
    const before = trial(400, 100);
    expect(before.storeys.get("")!.rooms).toHaveLength(400);
    expect(leftHomeOf(before, trial(400, 200)).get("|b")).toContain("exceed the floor and wall check budget");
  });

  it("does not treat an exhausted shared wall check as a clear path", { timeout: 30_000 }, () => {
    const points = Array.from({ length: 1251 }, (_, i) => `(${i * 1000},0)`).join(" ");
    const trial = (y: number) =>
      homesOf(`plan "P" {
wall id=w partition thickness 100 { ${points} }
for i in 0..1010 { furniture table at (i*1000,${y}) size 800x500 }
}`);
    // The wall stays clear of every move. 1010 × 1251 × 4
    // exceeds the shared step cap even before the other checks.
    const before = trial(500);
    expect(before.pieces.size).toBe(1010);
    const pinned = leftHomeOf(before, trial(600));
    expect(pinned.has("|table_1")).toBe(false);
    expect(pinned.get("|table_1010")).toContain("exceed the floor and wall check budget");
  });

  it("allows the same move on continuous floor, including several rooms and an exact inset boundary", () => {
    for (const floor of [
      'room at (0,0) size 4000x4000 label ""',
      notch + "\nroom at (1200,2000) size 600x2000",
      'room at (0,0) size 1400x4000 label "厅"\nroom at (1400,0) size 800x4000 label "厅"\nroom at (2200,0) size 1800x4000',
      notch.replaceAll(",2000)", ",2400)"),
    ]) {
      const r = repair(tables(floor));
      expect(r.changes).toMatchObject([{ id: "b", to: { x: 1000, y: 1500 } }]);
      expect(r.unresolved).toEqual([]);
      expect(compile(r.source).diagnostics).toEqual([]);
      expect(has(r.source, "W_FURNITURE_OVERLAP")).toBe(false);
      expect(repair(r.source).source).toBe(r.source);
    }
  });
});
