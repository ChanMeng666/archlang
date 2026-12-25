/**
 * A shown route's label placed clear of the walls and the names (card RM9.114 item 3, gerontec's
 * #1382): where it stands today (centred beside its longest segment) when that is clear; otherwise
 * the first clear one of a fixed list of places (`routeLabelPlaces`), or, with none, where it was.
 * The fixture is gerontec's published site plan (`test/site-fixtures/parking-1383.arch`, north up),
 * whose label is clear and must not move, and the author's first, north-down version of it (`y = t`,
 * the site mirrored), whose label stood across the garage's north wall. The tests are read on turned
 * rectangles, as the drawing reads them, so an angled wall blocks only its own band. The corpus law
 * (a plan with no route, or one shown or hidden, keeps its bytes, `describe()` and `lint()`) is
 * `test/route-byte-identity.test.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it, vi } from "vitest";
import { clearCache, compile, describe, lint, resolvePlan } from "../src/index.js";
import { LABEL_CLEAR, routeLabelPlaces, routeLabelPrim, routeWings } from "../src/elements/route.js";
import { MAX_ROUTE_LABEL_WORK, placeRouteLabels, wallQuads } from "../src/label-placement.js";
import { convexMeet } from "../src/geometry/polygon.js";
import type { ResolvedPlan, RRoute } from "../src/ir.js";
import type { Point } from "../src/ast.js";
import type { RenderSizes, SceneNode } from "../src/scene.js";
import { type Box, inkExtent, textBox } from "../src/text-layout.js";
import { REPO_ROOT } from "./helpers/corpus.js";

type TextPrim = Extract<SceneNode["prim"], { t: "text" }>;

/** How many ink extents are measured, and rectangles tested, counted at the module boundary. */
const measured = vi.hoisted(() => ({ ink: 0, meet: 0 }));
vi.mock("../src/geometry/polygon.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/geometry/polygon.js")>();
  return {
    ...real,
    convexMeet: (...args: Parameters<typeof real.convexMeet>) => {
      measured.meet++;
      return real.convexMeet(...args);
    },
  };
});
vi.mock("../src/text-layout.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/text-layout.js")>();
  return {
    ...real,
    inkExtent: (...args: Parameters<typeof real.inkExtent>) => {
      measured.ink++;
      return real.inkExtent(...args);
    },
  };
});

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
/** A text's ink rectangle, turned with it, grown by `d` all round. */
function quad(p: TextPrim, d = 0): Point[] {
  const w = inkExtent(p).w + 2 * d;
  const h = p.size + 2 * d;
  const th = ((p.rotate ?? 0) * Math.PI) / 180;
  const u = { x: Math.cos(th), y: Math.sin(th) };
  const v = { x: -u.y, y: u.x };
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, b]) => ({ x: p.at.x + (u.x * a! * w + v.x * b! * h) / 2, y: p.at.y + (u.y * a! * w + v.y * b! * h) / 2 }));
}
const sceneOf = (src: string) => compile(src, { noCache: true }).scene!;
const labelsOn = (src: string, layer: string): TextPrim[] =>
  sceneOf(src).nodes.flatMap((n) => (n.layerName === layer && n.prim.t === "text" ? [n.prim] : []));
const routeLabel = (src: string): TextPrim => labelsOn(src, "L-SITE-SERV")[0]!;
const routeOf = (src: string, id?: string) => {
  const ir = resolvePlan(src).ir!;
  return { ir, route: ir.elements.find((e) => e.kind === "route" && (id === undefined || e.id === id)) as RRoute };
};

/** What the label keeps clear of: each wall band and each room's or surface's name and area figure. */
function blocks(src: string): Point[][] {
  const names = sceneOf(src).nodes.flatMap((n) => (n.layer === "labels" && n.prim.t === "text" ? [quad(n.prim)] : []));
  return [...wallQuads(routeOf(src).ir), ...names];
}
const over = (p: TextPrim, src: string, d = 0): boolean => blocks(src).some((b) => convexMeet(quad(p, d), b));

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

  it("an angled wall blocks its own band, not its bounding box: a label 3 m off the slope stays", () => {
    const src = `plan "P" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (0,8000) close }
  route id=r service (5000,5000) (9000,5000) label "Service"
  show route service
}
`;
    const { route } = routeOf(src);
    const today = routeLabelPrim(route, sceneOf(src).sizes)!;
    // Inside the hypotenuse's bounding box, but far off its band.
    expect(today.at.x).toBeLessThan(8000);
    expect(today.at.y).toBeLessThan(8000);
    expect(over(today, src, LABEL_CLEAR * sceneOf(src).sizes.dimFont)).toBe(false);
    expect(routeLabel(src)).toEqual(today);
    expect(today).toMatchObject({ at: { x: 7000 } });
  });
});

suite("a route label over a wall moves to the first clear place", () => {
  const src = labelled(northDown(PUBLISHED), "Leitungen");

  it("today's place, beside the trench's first segment, stands across the garage's north wall", () => {
    const { route } = routeOf(src);
    const today = routeLabelPrim(route, sceneOf(src).sizes)!;
    expect(today).toMatchObject({ at: { x: 62400, y: 11250 }, rotate: 90 });
    expect(over(today, src)).toBe(true);
  });

  it("the drawn label is the first place of the list that keeps LABEL_CLEAR off every wall and name", () => {
    const { route } = routeOf(src);
    const scene = sceneOf(src);
    const places = [...routeLabelPlaces(route, scene.sizes)];
    const drawn = routeLabel(src);
    const k = places.findIndex((p) => JSON.stringify(p) === JSON.stringify(drawn));
    expect(k).toBeGreaterThan(0);
    const g = LABEL_CLEAR * scene.sizes.dimFont;
    expect(over(drawn, src, g)).toBe(false);
    // Same segment, same side, slid to start just past the garage's wall face at y = 9000.
    expect(drawn).toMatchObject({ at: { x: 62400 }, rotate: 90 });
    expect(ink(drawn).minY).toBeCloseTo(9000 + g, 6);
  });

  it("a move changes only the label: describe() and lint() are those of the plan with the route hidden", () => {
    expect(describe(src)).toEqual(describe(hidden(src)));
    expect(lint(src)).toEqual(lint(hidden(src)));
  });

  it("draws the same bytes from cold memos", () => {
    clearCache();
    const first = compile(src).svg;
    clearCache();
    expect(compile(src).svg).toBe(first);
  });
});

/** A 3 × 3 m room at 1:50 (dimension font 125 mm), its top wall 100 mm above a route at y = 250. */
const ROOM = `plan "P" {
  units mm
  paper A4 landscape
  scale 1:50
  wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }
  room id=hall at (0,0) size 3000x3000 label "Hall"
`;

suite("a moved label keeps off the routes", () => {
  it("ped: its own arrowhead does not block the centred place on the other side of the line", () => {
    const src = `${ROOM}  route id=r ped (1000,250) (2000,250) label "Pedestrian path"\n  show route ped\n}\n`;
    const { route } = routeOf(src);
    const places = [...routeLabelPlaces(route, sceneOf(src).sizes)];
    // One segment: places 0–2 are above the line (in the wall), 3 is centred below it.
    expect(over(places[0]!, src)).toBe(true);
    expect(labelsOn(src, "L-SITE-PEDS")[0]).toEqual(places[3]);
    expect(places[3]).toMatchObject({ at: { x: 1500, y: 400 } });
  });

  it("a label never lands on another route's label", () => {
    const src = `${ROOM}  route id=ra service (500,250) (2500,250) label "Route A"
  route id=rb service (500,640) (2500,640) label "Route B"
  show route service
}
`;
    const sizes = sceneOf(src).sizes;
    const [a, b] = labelsOn(src, "L-SITE-SERV") as [TextPrim, TextPrim];
    const placesA = [...routeLabelPlaces(routeOf(src, "ra").route, sizes)];
    // A's centred place below its line would print over B's label; it takes the next clear one.
    expect(convexMeet(quad(placesA[3]!, LABEL_CLEAR * sizes.dimFont), quad(b))).toBe(true);
    expect(b).toEqual(routeLabelPrim(routeOf(src, "rb").route, sizes));
    expect(a).toEqual(placesA[4]);
    expect(convexMeet(quad(a, LABEL_CLEAR * sizes.dimFont), quad(b))).toBe(false);
  });
});

suite("the list of places is fixed, bounded and lazy", () => {
  it("both sides × at most four segments, longest first × centred, from the start, to the end", () => {
    const src = labelled(northDown(PUBLISHED), "Leitungen");
    const { route } = routeOf(src);
    const sizes = sceneOf(src).sizes;
    const places = [...routeLabelPlaces(route, sizes)];
    // The trench has three segments.
    expect(places).toHaveLength(2 * 3 * 3);
    expect(places[0]).toEqual(routeLabelPrim(route, sizes));
    const many = { ...route, points: Array.from({ length: 40 }, (_, i) => ({ x: i * 1000, y: (i % 2) * 500 })) };
    expect([...routeLabelPlaces(many, sizes)]).toHaveLength(2 * 4 * 3);
    expect([...routeLabelPlaces({ ...route, _shown: undefined }, sizes)]).toEqual([]);
    expect([...routeLabelPlaces({ ...route, label: "" }, sizes)]).toEqual([]);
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
    expect(over(today, src)).toBe(true);
    expect(routeLabel(src)).toEqual(today);
  });
});

/**
 * The pass on its own, on a drawing made by hand: a 1000 mm route along y = 0 labelled "Lbl" at a
 * 100 mm dimension font, its label above the line (y = -120) under a wide name that covers every
 * place above it. Below the line (y = 120) is clear of the name.
 */
suite("placeRouteLabels: the hull, the routes' lines and the count", () => {
  const sizes = { dimFont: 100 } as RenderSizes;
  const route = (id: string, points: Point[], label?: string): RRoute => ({
    kind: "route",
    id,
    routeKind: "service",
    points,
    _shown: true,
    ...(label ? { label } : {}),
  });
  const a = route(
    "a",
    [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
    ],
    "Lbl",
  );
  const name: TextPrim = {
    t: "text",
    at: { x: 500, y: -120 },
    value: "WWWWWWWWWWWWWWWWWWWW",
    size: 200,
    anchor: "middle",
    baseline: "central",
  };
  const paint = { fill: "#000" };
  /** Where the pass leaves the label, given the drawing's extent, the other routes and the storeys. */
  function placed(maxY: number, others: RRoute[] = [], storeys = 1): TextPrim {
    const nodes: SceneNode[] = [
      { layer: "annotations", prim: routeLabelPrim(a, sizes)!, paint },
      { layer: "labels", prim: name, paint },
    ];
    const ir = {
      walls: [],
      elements: [],
      ...(storeys > 1 ? { _storeyCount: storeys } : {}),
    } as unknown as ResolvedPlan;
    const drawn = [{ el: a, to: 1 }, ...others.map((el) => ({ el, to: 2 }))];
    placeRouteLabels(nodes, drawn, ir, sizes, { minX: 0, minY: -50, maxX: 1000, maxY });
    return nodes[0]!.prim as TextPrim;
  }
  const below = [...routeLabelPlaces(a, sizes)][3]!;

  it("with room below the line, the label moves there (the control for the three below)", () => {
    expect(below).toMatchObject({ at: { x: 500, y: 120 } });
    expect(placed(500)).toEqual(below);
  });

  it("a move never grows the page: below the line is past the drawing's extent, so the label stays", () => {
    expect(placed(0)).toEqual(routeLabelPrim(a, sizes));
  });

  it("a moved label keeps off every shown route's line: one running below blocks every place there", () => {
    const pipe = route("b", [
      { x: -500, y: 120 },
      { x: 1500, y: 120 },
    ]);
    expect(placed(500, [pipe])).toEqual(routeLabelPrim(a, sizes));
  });

  it("once the count runs out no label moves", () => {
    // A million storeys leave this one a single test, spent on the label where it stands.
    expect(placed(500, [], 1_000_000)).toEqual(routeLabelPrim(a, sizes));
  });
});

/**
 * Many labels at once (round-2 review B1): N short routes in a row, each labelled "A", every label
 * under one wide name, and a drawing extent that leaves room only beside the label. Each label
 * looks for a place; none is clear. Building every other label's rectangle for each of them is N²
 * ink measures (250,000 here), uncounted; built once, the pass measures a fixed few per label.
 */
suite("placeRouteLabels: many blocked labels cost a fixed amount each beyond the count", () => {
  const N = 500;
  const sizes = { dimFont: 100 } as RenderSizes;
  const paint = { fill: "#000" };
  const routes: RRoute[] = Array.from({ length: N }, (_, i) => ({
    kind: "route",
    id: `r${i}`,
    routeKind: "service",
    points: [
      { x: i * 1000, y: 0 },
      { x: i * 1000 + 800, y: 0 },
    ],
    _shown: true,
    label: "A",
  }));
  const name: TextPrim = {
    t: "text",
    at: { x: (N * 1000) / 2, y: -120 },
    value: "W".repeat(N),
    size: 2000,
    anchor: "middle",
    baseline: "central",
  };
  const today = routes.map((r) => routeLabelPrim(r, sizes)!);
  const nodes: SceneNode[] = [
    ...today.map((prim): SceneNode => ({ layer: "annotations", prim, paint })),
    { layer: "labels", prim: name, paint },
  ];
  const ir = { walls: [], elements: [] } as unknown as ResolvedPlan;

  it("every label stands under the name, and none moves", () => {
    for (const p of today) expect(convexMeet(quad(p), quad(name))).toBe(true);
    measured.ink = 0;
    placeRouteLabels(
      nodes,
      routes.map((el, i) => ({ el, to: i + 1 })),
      ir,
      sizes,
      { minX: 0, minY: -200, maxX: N * 1000, maxY: -100 },
    );
    expect(nodes.slice(0, N).map((n) => n.prim)).toEqual(today);
    expect(measured.ink).toBeLessThanOrEqual(20 * N);
  });
});

/**
 * Card RM9.122 (3): an arrowhead's wings reach half a text height off its line (`ARROW`, its half-width
 * half an arrowhead), past the quarter a moved label keeps from a line, so a label clear of another
 * route's line could still print over its arrowhead. The pass reads the other routes' wings as well.
 * The hand-made drawing of the suite above: "Lbl" along y = 0, the places above it under the name,
 * and a second route `b` along y = 215 below it, its arrowhead at x = 500.
 */
suite("placeRouteLabels: a moved label keeps off the other routes' arrowheads", () => {
  const sizes = { dimFont: 100 } as RenderSizes;
  const paint = { fill: "#000" };
  const route = (id: string, routeKind: RRoute["routeKind"], points: Point[], label?: string): RRoute => ({
    kind: "route",
    id,
    routeKind,
    points,
    _shown: true,
    ...(label ? { label } : {}),
  });
  const a = route(
    "a",
    "service",
    [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
    ],
    "Lbl",
  );
  const name: TextPrim = {
    t: "text",
    at: { x: 500, y: -120 },
    value: "WWWWWWWWWWWWWWWWWWWW",
    size: 200,
    anchor: "middle",
    baseline: "central",
  };
  const b = (kind: RRoute["routeKind"]) =>
    route("b", kind, [
      { x: 0, y: 215 },
      { x: 1000, y: 215 },
    ]);
  function placed(other: RRoute): TextPrim {
    const nodes: SceneNode[] = [
      { layer: "annotations", prim: routeLabelPrim(a, sizes)!, paint },
      { layer: "labels", prim: name, paint },
    ];
    const ir = { walls: [], elements: [] } as unknown as ResolvedPlan;
    placeRouteLabels(
      nodes,
      [
        { el: a, to: 1 },
        { el: other, to: 2 },
      ],
      ir,
      sizes,
      { minX: 0, minY: -50, maxX: 1000, maxY: 500 },
    );
    return nodes[0]!.prim as TextPrim;
  }
  const places = [...routeLabelPlaces(a, sizes)];
  const clear = LABEL_CLEAR * sizes.dimFont;

  it("centred below the line is clear of b's line but over its arrowhead, so the label takes the next place", () => {
    const wings = routeWings(b("ped"), sizes);
    expect(wings).toHaveLength(2);
    // The wing ends half an arrowhead (50) off b's line, up to y = 165.
    expect(Math.min(...wings.flat().map((p) => p.y))).toBe(165);
    const centred = quad(places[3]!, clear);
    expect(
      convexMeet(centred, [
        { x: 0, y: 215 },
        { x: 1000, y: 215 },
      ]),
      "clear of the line",
    ).toBe(false);
    expect(
      wings.some((w) => convexMeet(centred, w)),
      "over a wing",
    ).toBe(true);
    const got = placed(b("ped"));
    expect(got).toEqual(places[4]);
    for (const w of wings) expect(convexMeet(quad(got, clear), w)).toBe(false);
  });

  it("the control: a `service` route there draws no arrowhead, and the label takes the centred place", () => {
    expect(routeWings(b("service"), sizes)).toEqual([]);
    expect(placed(b("service"))).toEqual(places[3]);
  });

  it("a route's own arrowhead is not read: its wings stand where its label's places do", () => {
    const own = { ...a, routeKind: "ped" as const };
    expect(routeWings(own, sizes)).toHaveLength(2);
    expect(routeWings({ ...own, _shown: undefined }, sizes)).toEqual([]);
    const nodes: SceneNode[] = [
      { layer: "annotations", prim: routeLabelPrim(own, sizes)!, paint },
      { layer: "labels", prim: name, paint },
    ];
    const ir = { walls: [], elements: [] } as unknown as ResolvedPlan;
    placeRouteLabels(nodes, [{ el: own, to: 1 }], ir, sizes, { minX: 0, minY: -50, maxX: 1000, maxY: 500 });
    expect(nodes[0]!.prim).toEqual(places[3]);
  });
});

/**
 * The wing reads are counted like every other test (round-2 review B1 of #1549 brought uncounted
 * N² work). N `ped` routes in a row, each labelled "A" under its own name, which blocks its places
 * above the line; below the line each label is clear, so it reads every name, line, other route's wing
 * and other label there before it moves: about 5N tests a label, 5N² in all, past the count. The
 * rectangle tests the pass makes, counted where `convexMeet` is called, stay within the count (read
 * without counting, the wings alone took it to about 1.49 million here).
 */
suite("placeRouteLabels: the wing reads stay within the count", () => {
  const N = 600;
  const sizes = { dimFont: 100 } as RenderSizes;
  const paint = { fill: "#000" };
  const routes: RRoute[] = Array.from({ length: N }, (_, i) => ({
    kind: "route",
    id: `r${i}`,
    routeKind: "ped",
    points: [
      { x: i * 1000, y: 0 },
      { x: i * 1000 + 800, y: 0 },
    ],
    _shown: true,
    label: "A",
  }));
  /** Each route's name, over every place above its line. */
  const names: TextPrim[] = routes.map((_, i) => ({
    t: "text",
    at: { x: i * 1000 + 400, y: -120 },
    value: "W".repeat(10),
    size: 100,
    anchor: "middle",
    baseline: "central",
  }));

  it("about 5N² reads asked for, at most the count made; the first labels move, the last stay", {
    timeout: 60_000,
  }, () => {
    const today = routes.map((r) => routeLabelPrim(r, sizes)!);
    const nodes: SceneNode[] = [
      ...today.map((prim): SceneNode => ({ layer: "annotations", prim, paint })),
      ...names.map((prim): SceneNode => ({ layer: "labels", prim, paint })),
    ];
    const ir = { walls: [], elements: [] } as unknown as ResolvedPlan;
    expect(routes.flatMap((r) => routeWings(r, sizes))).toHaveLength(2 * N);
    measured.meet = 0;
    placeRouteLabels(
      nodes,
      routes.map((el, i) => ({ el, to: i + 1 })),
      ir,
      sizes,
      { minX: 0, minY: -200, maxX: N * 1000, maxY: 1000 },
    );
    expect(measured.meet).toBeGreaterThan(MAX_ROUTE_LABEL_WORK / 2);
    expect(measured.meet).toBeLessThanOrEqual(MAX_ROUTE_LABEL_WORK);
    // The count, not the drawing, ran out: the first label moved below its line, the last did not.
    const first = [...routeLabelPlaces(routes[0]!, sizes)][3]!;
    expect(nodes[0]!.prim).toEqual(first);
    expect(nodes[N - 1]!.prim).toEqual(today[N - 1]);
  });
});
