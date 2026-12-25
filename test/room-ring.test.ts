// The room-ring seam (`src/geometry/room-ring.ts`, card ARC2-seam): over every room of the shipped examples, its exact
// boundary, area, extent and edge count agree with each other and with the discretised ring the grid layer reads.
import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { edgeEnd, edgeStart, loopArea } from "../src/geometry/band.js";
import { polygonsOverlap, rectRing } from "../src/geometry/polygon.js";
import {
  roomAreaMm2,
  roomCorners,
  roomCurveCount,
  roomEdges,
  roomExtent,
  roomRing,
} from "../src/geometry/room-ring.js";
import type { RRoom } from "../src/ir.js";
import { corpusFiles } from "./helpers/corpus.js";
import { worldFor } from "./helpers/world.js";

/** Every resolved room of every storey of the shipped examples (`examples/`, `lib` included). */
function corpusRooms(): RRoom[] {
  const out: RRoom[] = [];
  for (const f of corpusFiles({ dirs: ["examples"] })) {
    const res = resolvePlan(readFileSync(f, "utf8"), { world: worldFor(dirname(f)) });
    const irs = res.levels.length > 0 ? res.levels.map((l) => l.ir) : res.ir ? [res.ir] : [];
    for (const ir of irs) for (const e of ir.elements) if (e.kind === "room") out.push(e as RRoom);
  }
  return out;
}

describe("the room-ring seam", () => {
  const rooms = corpusRooms();

  it("reads a corpus with all four floor shapes", () => {
    expect(rooms.some((r) => r.circle)).toBe(true);
    expect(rooms.some((r) => r.poly && !r.circle && !r.edges)).toBe(true);
    expect(rooms.some((r) => !r.poly)).toBe(true);
    // An arc-edged ring (card ARC2): the showcase set's (card SR2) are the corpus's first.
    expect(rooms.some((r) => r.edges)).toBe(true);
  });

  it("gives the discretised ring the grid layer always read: `poly`, else the rectangle's corners", () => {
    for (const r of rooms) {
      const want = r.poly ?? rectRing({ x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h });
      if (r.poly) expect(roomRing(r)).toBe(r.poly);
      else expect(roomRing(r)).toEqual(want);
    }
  });

  it("closes its exact boundary, and counts its edges without building them", () => {
    for (const r of rooms) {
      const loop = roomEdges(r);
      expect(loop.length).toBe(roomCurveCount(r));
      for (const [i, e] of loop.entries()) expect(edgeStart(loop[(i + 1) % loop.length]!)).toEqual(edgeEnd(e));
      if (r.circle)
        expect(loop).toEqual([{ t: "arc", arc: expect.objectContaining({ center: r.circle.c, r: r.circle.r }) }]);
      // An arc-edged ring is its authored edges, lines and arcs, an arc among them.
      else if (r.edges) {
        expect(loop).toBe(r.edges);
        expect(loop.some((e) => e.t === "arc")).toBe(true);
      } else expect(loop.every((e) => e.t === "line")).toBe(true);
    }
  });

  it("measures the boundary's closed-form area as `roomAreaMm2` does: exactly for a ring, πR² for a circle", () => {
    for (const r of rooms) {
      const exact = Math.abs(loopArea(roomEdges(r)));
      if (r.circle) expect(Math.abs(exact - roomAreaMm2(r))).toBeLessThanOrEqual(1e-9 * roomAreaMm2(r));
      else expect(exact).toBe(roomAreaMm2(r));
    }
  });

  it("bounds every vertex of the ring, and a circle by its centre and radius", () => {
    for (const r of rooms) {
      const e = roomExtent(r);
      // An arc-edged ring's arc vertices stand about its centre read on a 2^-20 mm lattice
      // (`RING_ARC_CENTRE_QUANTUM`, room-ring.ts), so one may lie past the arc's exact extreme by
      // that much (3.6e-8 mm measured on library-pavilion, card SR2); every other ring is exact.
      const tol = r.edges ? 2 ** -20 : 1e-9;
      for (const p of roomRing(r)) {
        expect(p.x).toBeGreaterThanOrEqual(e.minX - tol);
        expect(p.x).toBeLessThanOrEqual(e.maxX + tol);
        expect(p.y).toBeGreaterThanOrEqual(e.minY - tol);
        expect(p.y).toBeLessThanOrEqual(e.maxY + tol);
      }
      if (r.circle)
        expect(e).toEqual({
          minX: r.circle.c.x - r.circle.r,
          minY: r.circle.c.y - r.circle.r,
          maxX: r.circle.c.x + r.circle.r,
          maxY: r.circle.c.y + r.circle.r,
        });
    }
  });

  it("shows a reader no corner of a circle, and every corner of a ring", () => {
    for (const r of rooms) {
      if (r.circle) expect(roomCorners(r)).toEqual([]);
      // An arc-edged ring's corners are its edges' starts, never the vertices its arcs were cut
      // into; each is a vertex of the ring too, which keeps every arc's exact endpoints.
      else if (r.edges) {
        const corners = roomCorners(r);
        expect(corners).toEqual(r.edges.map(edgeStart));
        const ring = roomRing(r).map((p) => `${p.x},${p.y}`);
        for (const c of corners) expect(ring).toContain(`${c.x},${c.y}`);
      } else expect(roomCorners(r)).toEqual(roomRing(r));
    }
  });
});

describe("a circle room and an arc-edged room along the same circle (card SR8.1, finding SR7.27)", () => {
  // The library pavilion's reading room and the hall wrapped round its south half, alone: centre
  // (9500, 6500), R4500. `Math.sin(Math.PI) · 4500` is about 5.5e-13, which put the circle's 180°
  // vertex at y = 6500.000000000001, one ulp off the hall's authored end (5000, 6500): the two rings
  // crossed there, and the grid oracle (`polygonsOverlap` with no shared-curve allowance) read an
  // overlap the exact pass did not.
  const SRC = `plan "p" {
  units mm
  grid 50
  room id=read circle at (9500,6500) radius 4500
  room id=hall polygon (5000,6500) arc (9500,11000) radius 4500 arc (14000,6500) radius 4500 (14000,15000) (5000,15000)
}`;
  const rooms = (resolvePlan(SRC).ir?.elements ?? []).filter((e): e is RRoom => e.kind === "room");
  const read = rooms.find((r) => r.id === "read")!;
  const hall = rooms.find((r) => r.id === "hall")!;

  it("stands the circle's quarter points exactly on its centre ± radius", () => {
    const ring = roomRing(read);
    expect(ring).toHaveLength(48);
    expect([ring[0], ring[12], ring[24], ring[36]]).toEqual([
      { x: 14000, y: 6500 },
      { x: 9500, y: 11000 },
      { x: 5000, y: 6500 },
      { x: 9500, y: 2000 },
    ]);
  });

  it("gives the arc room every vertex of its arcs from the circle's ring, bit for bit", () => {
    const circle = new Set(roomRing(read).map((p) => `${p.x},${p.y}`));
    // Two quarter arcs: 11 interior points each and their three ends; the two corners at y 15000 are not on it.
    const onArc = roomRing(hall).filter((p) => p.y !== 15000);
    expect(onArc).toHaveLength(25);
    for (const p of onArc) expect(circle.has(`${p.x},${p.y}`), `${p.x},${p.y}`).toBe(true);
  });

  it("leaves the two rings no overlap, even with no allowance for a shared curve", () => {
    expect(polygonsOverlap(roomRing(read), roomRing(hall))).toBe(false);
  });
});
