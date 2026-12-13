/**
 * A shown route's label placed clear of the walls and the names (card RM9.114 item 3, gerontec's
 * #1382): where it stands today (centred beside its longest segment) when that is clear; otherwise
 * the first clear one of a fixed list of places (`routeLabelPlaces`), or, with none, where it was.
 * The fixture is gerontec's published site plan (`test/site-fixtures/parking-1383.arch`, north up),
 * whose label is clear and must not move, and the author's first, north-down version of it (`y = t`,
 * the site mirrored), whose label stood across the garage's north wall. The corpus law (a plan with
 * no route, or one shown or hidden, keeps its bytes, `describe()` and `lint()`) is
 * `test/route-byte-identity.test.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, resolvePlan } from "../src/index.js";
import { LABEL_CLEAR, routeLabelPlaces, routeLabelPrim } from "../src/elements/route.js";
import { wallBands } from "../src/label-placement.js";
import type { RRoute } from "../src/ir.js";
import type { SceneNode } from "../src/scene.js";
import { type Box, boxesMeet, inkExtent, textBox } from "../src/text-layout.js";
import { REPO_ROOT } from "./helpers/corpus.js";

type TextPrim = Extract<SceneNode["prim"], { t: "text" }>;

const PUBLISHED = readFileSync(join(REPO_ROOT, "test/site-fixtures/parking-1383.arch"), "utf8");

/**
 * The author's north-down version: every point's y negated (a room's `at` is its top-left corner,
 * so it takes the mirrored rectangle's), and `north down`.
 */
const northDown = (src: string): string =>
  src
    .replace(/at \((-?\d+),(-?\d+)\) size (\d+)x(\d+)|\((-?\d+),(-?\d+)\)/g, (_m, x, y, w, h, px, py) =>
      x !== undefined ? `at (${x},${-(Number(y) + Number(h))}) size ${w}x${h}` : `(${px},${-Number(py)})`,
    )
    .replace("north up", "north down");
const labelled = (src: string, label: string): string => src.replace('label "Services"', `label "${label}"`);
const hidden = (src: string): string => src.replace("show route service", " ".repeat("show route service".length));

const ink = (p: TextPrim): Box => textBox(p, inkExtent(p).w).box;
const sceneOf = (src: string) => compile(src, { noCache: true }).scene!;
const routeLabel = (src: string): TextPrim =>
  sceneOf(src).nodes.find((n) => n.layerName === "L-SITE-SERV" && n.prim.t === "text")!.prim as TextPrim;
const routeOf = (src: string) => {
  const ir = resolvePlan(src).ir!;
  return { ir, route: ir.elements.find((e) => e.kind === "route") as RRoute };
};

/** What the label keeps clear of: each wall band and each room's or surface's name and area figure. */
function blocks(src: string): Box[] {
  const { ir } = routeOf(src);
  const walls = wallBands(ir, 0).map((b) => ({ minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h }));
  const names = sceneOf(src).nodes.flatMap((n) => (n.layer === "labels" && n.prim.t === "text" ? [ink(n.prim)] : []));
  return [...walls, ...names];
}
const grown = (b: Box, g: number): Box => ({ minX: b.minX - g, minY: b.minY - g, maxX: b.maxX + g, maxY: b.maxY + g });

suite("a route label clear where it stands is not moved", () => {
  for (const label of ["Services", "Leitungen"]) {
    it(`the published (north-up) plan keeps "${label}" beside the middle of its longest segment`, () => {
      const src = labelled(PUBLISHED, label);
      const { route } = routeOf(src);
      const today = routeLabelPrim(route, sceneOf(src).sizes)!;
      expect(routeLabel(src)).toEqual(today);
      expect(today).toMatchObject({ at: { x: 59400, y: -11250 }, rotate: -90 });
      expect(compile(src, { noCache: true }).svg).toContain('transform="rotate(-90 59400 -11250)"');
    });
  }
});

suite("a route label over a wall moves to the first clear place", () => {
  const src = labelled(northDown(PUBLISHED), "Leitungen");

  it("today's place, beside the trench's first segment, stands across the garage's north wall", () => {
    const { route } = routeOf(src);
    const sizes = sceneOf(src).sizes;
    const today = routeLabelPrim(route, sizes)!;
    expect(today).toMatchObject({ at: { x: 62400, y: 11250 }, rotate: 90 });
    expect(blocks(src).some((b) => boxesMeet(ink(today), b))).toBe(true);
  });

  it("the drawn label is the first place of the list that keeps LABEL_CLEAR off every wall and name", () => {
    const { route } = routeOf(src);
    const scene = sceneOf(src);
    const places = routeLabelPlaces(route, scene.sizes);
    const drawn = routeLabel(src);
    const k = places.findIndex((p) => JSON.stringify(p) === JSON.stringify(drawn));
    expect(k).toBeGreaterThan(0);
    const g = LABEL_CLEAR * scene.sizes.dimFont;
    for (const b of blocks(src)) expect(boxesMeet(grown(ink(drawn), g), b)).toBe(false);
    // Same segment, same side, slid to start just past the garage's wall face at y = 9000.
    expect(drawn).toMatchObject({ at: { x: 62400 }, rotate: 90 });
    expect(ink(drawn).minY).toBeCloseTo(9000 + g, 6);
  });

  it("a move changes only the label: describe() and lint() are those of the plan with the route hidden", () => {
    expect(describe(src)).toEqual(describe(hidden(src)));
    expect(lint(src)).toEqual(lint(hidden(src)));
  });

  it("is deterministic", () => {
    expect(compile(src, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
  });
});

suite("the list of places is fixed and bounded", () => {
  it("both sides × at most four segments, longest first × centred, from the start, to the end", () => {
    const src = labelled(northDown(PUBLISHED), "Leitungen");
    const { route } = routeOf(src);
    const sizes = sceneOf(src).sizes;
    const places = routeLabelPlaces(route, sizes);
    // The trench has three segments.
    expect(places).toHaveLength(2 * 3 * 3);
    expect(places[0]).toEqual(routeLabelPrim(route, sizes));
    const many = { ...route, points: Array.from({ length: 40 }, (_, i) => ({ x: i * 1000, y: (i % 2) * 500 })) };
    expect(routeLabelPlaces(many, sizes)).toHaveLength(2 * 4 * 3);
    expect(routeLabelPlaces({ ...route, _shown: undefined }, sizes)).toEqual([]);
    expect(routeLabelPlaces({ ...route, label: "" }, sizes)).toEqual([]);
  });
});

suite("with no clear place the label stays where it was", () => {
  it("a label longer than the drawing, across both walls of a closed room, is left beside its segment", () => {
    const src = `plan "P" {
  units mm
  paper A4 landscape
  scale 1:100
  wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }
  room id=r at (0,0) size 3000x3000 label "Store"
  route id=t service (500,1500) (2500,1500) label "A very long label for a short utility run inside"
  show route service
}
`;
    const { route } = routeOf(src);
    const today = routeLabelPrim(route, sceneOf(src).sizes)!;
    expect(blocks(src).some((b) => boxesMeet(ink(today), b))).toBe(true);
    expect(routeLabel(src)).toEqual(today);
  });
});
