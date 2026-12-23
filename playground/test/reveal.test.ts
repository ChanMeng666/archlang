/**
 * Card RM9.357: where the drawing goes when a Checks finding is chosen. The arithmetic only
 * (src/reveal.ts, src/checks-overlay.ts `findingArea`); that a chosen finding is really seen, on a
 * desktop and a phone, is `e2e/checks.spec.ts`.
 */
import { describe, expect, it } from "vitest";
import { compile } from "archlang";
import { reviewSheetAndWarnings } from "../../src/cli/review.js";
import { findingArea, ringsOverlay } from "../src/checks-overlay.js";
import type { ContentRect, ViewTransform } from "../src/pan-zoom.js";
import { clearArea, REVEAL_GAP, revealTransform } from "../src/reveal.js";

const VW = 800;
const VH = 600;
const at = (v: ViewTransform, r: ContentRect): ContentRect => ({
  x: v.tx + r.x * v.scale,
  y: v.ty + r.y * v.scale,
  w: r.w * v.scale,
  h: r.h * v.scale,
});
const meets = (a: ContentRect, b: ContentRect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
/** The desktop's list on the right and toolbar at the top. */
const COVERS: ContentRect[] = [
  { x: 450, y: 52, w: 340, h: 300 },
  { x: 500, y: 8, w: 292, h: 36 },
];

describe("revealTransform", () => {
  const view: ViewTransform = { scale: 0.5, tx: 100, ty: 50 };

  it("keeps the view when the part is on screen and nothing covers it", () => {
    expect(revealTransform(view, VW, VH, { x: 0, y: 0, w: 300, h: 300 }, COVERS)).toBeNull();
  });

  it.each([
    ["under the list", { x: 900, y: 200, w: 300, h: 300 }],
    ["off the left edge", { x: -900, y: 200, w: 300, h: 300 }],
    ["off the bottom right", { x: 3000, y: 3000, w: 300, h: 300 }],
    ["partly under the toolbar", { x: 900, y: -80, w: 100, h: 100 }],
  ])("%s: pans clear of every cover, at the same scale", (_, r) => {
    const next = revealTransform(view, VW, VH, r, COVERS)!;
    expect(next.scale).toBe(view.scale);
    const s = at(next, r);
    expect(s.x).toBeGreaterThanOrEqual(REVEAL_GAP - 1e-9);
    expect(s.y).toBeGreaterThanOrEqual(REVEAL_GAP - 1e-9);
    expect(s.x + s.w).toBeLessThanOrEqual(VW - REVEAL_GAP + 1e-9);
    expect(s.y + s.h).toBeLessThanOrEqual(VH - REVEAL_GAP + 1e-9);
    for (const c of COVERS) expect(meets(s, c)).toBe(false);
    // There, it stays.
    expect(revealTransform(next, VW, VH, r, COVERS)).toBeNull();
  });

  it("draws a part too large for the clear part smaller, whole, and never larger", () => {
    const r = { x: 0, y: 0, w: 4000, h: 1000 };
    const next = revealTransform(view, VW, VH, r, COVERS)!;
    expect(next.scale).toBeLessThan(view.scale);
    const s = at(next, r);
    expect(s.x).toBeGreaterThanOrEqual(0);
    expect(s.x + s.w).toBeLessThanOrEqual(VW);
    for (const c of COVERS) expect(meets(s, c)).toBe(false);
  });

  it("moves nothing when there is nowhere clear, no size, or nothing to show", () => {
    const r = { x: 900, y: 200, w: 300, h: 300 };
    expect(revealTransform(view, VW, VH, r, [{ x: 0, y: 0, w: VW, h: VH }])).toBeNull();
    expect(revealTransform(view, 0, 0, r, [])).toBeNull();
    expect(revealTransform(view, VW, VH, { ...r, w: 0 }, [])).toBeNull();
  });

  it("the clear part is the whole viewport when nothing covers it", () => {
    expect(clearArea(VW, VH, [], { x: 0, y: 0, w: 5, h: 5 })).toEqual({ x: 0, y: 0, w: VW, h: VH });
  });

  it("goes to the nearest clear part that shows it as large, not to the largest one", () => {
    // A bar down the stage: 288 px clear on its left, 392 px on its right.
    const bar = { x: 288, y: 0, w: 120, h: VH };
    // Drawn at 270..330: under the bar, by its left edge.
    const next = revealTransform({ scale: 1, tx: 0, ty: 0 }, VW, VH, { x: 270, y: 200, w: 60, h: 60 }, [bar])!;
    expect(next).toEqual({ scale: 1, tx: 288 - REVEAL_GAP - 330, ty: 0 });
    // One that fits only on the right goes there.
    const wide = revealTransform({ scale: 1, tx: 0, ty: 0 }, VW, VH, { x: 100, y: 200, w: 300, h: 60 }, [bar])!;
    expect(wide).toEqual({ scale: 1, tx: 408 + REVEAL_GAP - 100, ty: 0 });
  });
});

describe("findingArea", () => {
  const review = (src: string) => {
    const r = reviewSheetAndWarnings(src);
    if ("kind" in r) throw new Error(r.kind);
    return { marks: r.sheet.marks, overlay: ringsOverlay(r.sheet.svg) };
  };
  const contains = (a: ContentRect, b: ContentRect) =>
    a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;

  /** A small part placed as drawn, mirrored and turned: one narrow door in each. */
  const placed = (how: string) => `plan "Placed" {
  units mm
  component flat() {
    wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=main at (0,0) size 6000x4000 label "Living" uses living
    door id=d at (2000,4000) width 600 wall exterior
    window at (0,2000) width 1500 wall exterior
  }
  place flat() as a at (0,0) ${how}
}`;

  // The door is drawn at (2000,4000) in the part, whose own origin is placed at (0,0). Where each turn
  // puts it, worked out by hand: a mirror negates one coordinate, a quarter turn takes (x,y) to (-y,x).
  it.each([
    ["", 2000, 4000],
    ["mirror x", -2000, 4000],
    ["mirror y", 2000, -4000],
    ["rotate 90", -4000, 2000],
  ])("holds the finding's own ring and badge on a part placed %s", (how, doorX, doorY) => {
    const src = placed(how);
    expect(compile(src, { noCache: true }).errors, how).toEqual([]);
    const { marks, overlay } = review(src);
    const m = marks.find((x) => x.code === "W_DOOR_CLEARANCE")!;
    expect(m, how).toBeDefined();
    expect(m.ringed).toHaveLength(1);
    const area = findingArea(
      m.ringed.map((x) => x.box),
      overlay,
      m.n,
    )!;
    for (const x of m.ringed) expect(contains(area, x.box)).toBe(true);
    // The whole 600 mm door is in it, and it is the door's own place: the room's middle is not.
    expect(contains(area, { x: doorX - 300, y: doorY - 300, w: 600, h: 600 })).toBe(true);
    const middle = {
      x: doorX === 2000 ? 3000 : doorX === -2000 ? -3000 : -2000,
      y: doorX === -4000 ? 3000 : doorY / 2,
    };
    expect(contains(area, { ...middle, w: 0, h: 0 })).toBe(false);
    const badge = new RegExp(`<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"[^>]*/><text [^>]*>${m.n}</text>`).exec(
      overlay,
    )!;
    const [cx, cy, r] = badge.slice(1).map(Number) as [number, number, number];
    expect(contains(area, { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r })).toBe(true);
  });

  it("a finding that rings nothing has no place: it is never guessed", () => {
    expect(findingArea([], "", 1)).toBeNull();
  });

  it("holds every ring of a finding with several", () => {
    const boxes = [
      { x: 0, y: 0, w: 100, h: 100 },
      { x: 5000, y: 3000, w: 200, h: 100 },
    ];
    const area = findingArea(boxes, "", 1)!;
    for (const b of boxes) expect(contains(area, b)).toBe(true);
  });
});
