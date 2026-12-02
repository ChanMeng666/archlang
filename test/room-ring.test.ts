// The room-ring seam (`src/geometry/room-ring.ts`, card ARC2-seam): over every room of the shipped examples, its exact
// boundary, area, extent and edge count agree with each other and with the discretised ring the grid layer reads.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { resolvePlan } from "../src/analyze.js";
import { edgeEnd, edgeStart, loopArea } from "../src/geometry/band.js";
import { rectRing } from "../src/geometry/polygon.js";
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
