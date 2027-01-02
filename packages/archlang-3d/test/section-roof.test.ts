/**
 * The pitched roof in sections and elevations (card RM9.452): the roof planes, and the walls and posts that end at
 * them, drawn as solids with a sloping top (`Solid.head`). The figures are worked out by hand from the pitch and the
 * eaves each plan writes (`docs/plans/product-roadmap/design/sloped-roof-in-sections.md`); the ray check
 * (`section-oracle.ts`) then asks the 3D preview's own triangles about every roof fixture.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adaptPlan, drawView, type DrawnView, MAX_VIEW_LOOKS, type ViewAsk } from "../src/index.js";
import { type CollectedMesh, collectMesh } from "../src/mesh/build.js";
import type { Solid } from "../src/mesh/solids.js";
import { type Band, type Look, type View, viewLooks } from "../src/section/envelope.js";
import type { ViewLine } from "../src/section/lines.js";
import { footedLooks, type Meter } from "../src/section/sloped.js";
import { sectionView, withRoofs } from "../src/section/view.js";
import type { Scene3D } from "../src/scene3d/types.js";
import { EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";
import { check, unlikeItsShell } from "./section-oracle.js";

/**
 * A dormer's sides, a slab's sloping edge and roof windows are drawn (card RM9.453), and a view with too many sloping
 * parts for that is drawn without them and says so. `plain.on` takes that path for a small plan.
 */
const plain = vi.hoisted(() => ({ on: false }));
vi.mock("../src/section/view.js", async (original) => {
  const real = await original<typeof import("../src/section/view.js")>();
  return {
    ...real,
    withDetails: (of: Parameters<typeof real.withDetails>[0]) => (plain.on ? undefined : real.withDetails(of)),
  };
});
afterEach(() => {
  plain.on = false;
});

const MM = 1000;
const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const fixture = (name: string): string => readFileSync(join(FIXTURES, `${name}.arch`), "utf8");
const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);

function roofed(src: string): { scene: Scene3D; of: CollectedMesh } {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  const of = withRoofs(collectMesh(r.scene));
  if (!of) throw new Error("no pitched roof");
  return { scene: r.scene, of };
}
function draw(src: string, ask: ViewAsk): DrawnView {
  const d = drawView(src, ask, { world: WORLD });
  if (!d.ok) throw new Error(`${d.refusal.code}: ${d.refusal.message}`);
  return d;
}
const english = (d: DrawnView): string[] => d.notes.map((n) => n.en);

/** A view in millimetres, and where a sheet's `u` runs: `up` looks up the sheet (u is x), `left` to its left (u is −y). */
const elevation = (look: Look): View => ({ kind: "elevation", look });
const section = (look: Look, at: number): View => ({ kind: "section", look, at: Math.round(at * MM) });

/** How far (mm) the nearest line is from (u, z): straight above or below it, or the end of an upright one. */
function off(lines: readonly ViewLine[], u: number, z: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (const l of lines) {
    if (l.u0 === l.u1) {
      if (Math.abs(l.u0 / MM - u) <= 0.02) best = Math.min(best, Math.abs(l.z0 / MM - z), Math.abs(l.z1 / MM - z));
      continue;
    }
    const [a, b] = l.u0 < l.u1 ? [l.u0, l.u1] : [l.u1, l.u0];
    if (u * MM < a - 20 || u * MM > b + 20) continue;
    const at = l.z0 + ((l.z1 - l.z0) * (u * MM - l.u0)) / (l.u1 - l.u0);
    best = Math.min(best, Math.abs(at / MM - z));
  }
  return best;
}

/** The highest `z` (mm) at `u` that the solids of nodes `of` (`Cell.key`) are seen at, whatever else is drawn there. */
function topOf(bands: readonly Band[], u: number, of: RegExp): number {
  let best = Number.NEGATIVE_INFINITY;
  for (const { z0, z1, cells } of bands)
    for (const c of cells) {
      if (!of.test(c.key)) continue;
      const top = c.top ?? c;
      // Where its two sides, straight from z0 to z1, still have `u` between them, to 2 µm.
      let [from, to] = [0, 1];
      for (const [a, b] of [
        [u * MM - c.u0 + 2, u * MM - top.u0 + 2],
        [c.u1 - u * MM + 2, top.u1 - u * MM + 2],
      ] as const) {
        if (a < 0 && b < 0) to = -1;
        else if (b < 0) to = Math.min(to, a / (a - b));
        else if (a < 0) from = Math.max(from, a / (a - b));
      }
      if (from <= to) best = Math.max(best, (z0 + (z1 - z0) * to) / MM);
    }
  return best;
}

/** Every roof fixture but `window-refused`, whose roof the core refuses. */
const ROOFS = readdirSync(FIXTURES)
  .filter((f) => f.endsWith(".arch") && f !== "window-refused.arch")
  .map((f) => f.slice(0, -5))
  .sort();
/** The views asked for: four sides, and two sections each way at 0.3 and 0.55 of the building. */
function viewsOf(of: CollectedMesh): View[] {
  const pts = of.solids.filter((s) => s.kind === "wall" || s.kind === "roof").flatMap((s) => s.rings.flat());
  const at = (k: 0 | 1, share: number): number => {
    const v = pts.map((p) => p[k]);
    const lo = v.reduce((a, b) => Math.min(a, b));
    return Math.round((lo + (v.reduce((a, b) => Math.max(a, b)) - lo) * share) / MM) * MM;
  };
  return [
    ...(["up", "down", "left", "right"] as const).map(elevation),
    ...[0.3, 0.55].flatMap((s): View[] => [
      { kind: "section", look: "up", at: at(1, s) },
      { kind: "section", look: "left", at: at(0, s) },
    ]),
  ];
}

/** A plan turned a quarter, and one mirrored left to right: its words, a view of it and a view's `u`. */
interface Moved {
  source: (src: string) => string;
  view: (v: View) => View;
  u: (u: number, look: Look) => number;
}
const POINT = /\((-?[\d.]+),(-?[\d.]+)\)/g;
const ROOM = /at \((-?[\d.]+),(-?[\d.]+)\) size ([\d.]+)x([\d.]+)/g;
const NEXT: Record<Look, Look> = { up: "right", right: "down", down: "left", left: "up" };
const MOVES: Record<string, Moved> = {
  "as it is": { source: (s) => s, view: (v) => v, u: (u) => u },
  // (x, y) goes to (−y, x): what was the top is the right.
  "turned a quarter": {
    source: (s) =>
      s
        .replace(/ridge ([xy])/g, (_, a) => `ridge ${a === "x" ? "Y" : "X"}`)
        .replace(/ridge [XY]/g, (r) => r.toLowerCase())
        .replace("dormer up", "dormer right")
        .replace(ROOM, (_, x, y, w, h) => `at [${-y - h},${x}] size ${h}x${w}`)
        .replace(POINT, (_, x, y) => `(${-y},${x})`)
        .replace(/at \[(.*?)\]/g, "at ($1)"),
    view: (v) =>
      v.kind === "elevation"
        ? { ...v, look: NEXT[v.look] }
        : { ...v, look: NEXT[v.look], at: v.look === "up" || v.look === "down" ? -v.at : v.at },
    u: (u) => u,
  },
  // (x, y) goes to (12000 − x, y): a dormer's stretch of a wall is written with no sign.
  mirrored: {
    source: (s) =>
      s
        .replace(/dormer up ([\d.]+) ([\d.]+)/, (_, a, b) => `dormer up ${12000 - b} ${12000 - a}`)
        .replace(ROOM, (_, x, y, w, h) => `at [${12000 - x - w},${y}] size ${w}x${h}`)
        .replace(POINT, (_, x, y) => `(${12000 - x},${y})`)
        .replace(/at \[(.*?)\]/g, "at ($1)"),
    view: (v) => {
      const side = v.look === "left" || v.look === "right";
      const look: Look = v.look === "left" ? "right" : v.look === "right" ? "left" : v.look;
      return v.kind === "elevation" ? { ...v, look } : { ...v, look, at: side ? 12000 * MM - v.at : v.at };
    },
    u: (u, look) => (look === "up" ? 12000 - u : look === "down" ? -12000 - u : -u),
  },
};

// ── the design's tables ──────────────────────────────────────────────────────────────────────────────────────────
/** The house and attic of issue #1731: outer faces y −200 and 7200, eaves 1250 there, pitch 37, overhang 400. */
const H = fixture("gable-attic");
/** Its roof's top at `y`, on the slope that faces up the sheet or down it. */
const hTop = (y: number): number => 1250 + Math.min(y + 200, 7200 - y) * tan(37);
/** The attic of issue #2067: outer faces y −150 and 7150, eaves 1720, pitch 40; the dormer's 2600 and 10. */
const D = fixture("dormer-attic").replace("eaves 2800 pitch 5", "eaves 2600 pitch 10");
const dTop = (y: number): number => 1720 + Math.min(y + 150, 7150 - y) * tan(40);
const dormerTop = (y: number): number => 2600 + (y + 150) * tan(10);
/** The house and wing of issue #1734: `main` y 4190 to 12150, eaves 1250, pitch 37; `wing` x 5690 to 11710, 2550, 20. */
const W = fixture("main-and-wing");
const wMain = (y: number): number => 1250 + Math.min(y - 4190, 12150 - y) * tan(37);
const wWing = (x: number): number => 2550 + Math.min(x - 5690, 11710 - x) * tan(20);
/** Where the wing's ridge runs into the main roof. */
const VALLEYS_TOP = 4190 + (wWing(8700) - 1250) / tan(37);

/** `of`: the nodes whose own top is at `z`, where the roof's underside runs through the same point. */
type Row = readonly [what: string, u: number, z: number, of?: RegExp];
const TABLES: ReadonlyArray<readonly [name: string, plan: string, view: View, rows: readonly Row[]]> = [
  [
    "H across the ridge",
    H,
    section("left", 2000),
    [
      ["roof top at the eave's end", 600, 948.58],
      ["roof top at the outer wall face", 200, 1250],
      ["roof top at the ridge", -3500, 4038.15],
      ["roof underside at the ridge", -3500, 3888.15],
      ["south wall's top at its outer face", 200, 1100, /^L2\/wall:main/],
      ["south wall's top at its inner face", -200, 1401.42, /^L2\/wall:main/],
      ["attic floor", -3500, 2570],
      ["attic slab's underside", -3500, 2350],
    ],
  ],
  [
    "H through one slope",
    H,
    section("up", 1000),
    [
      ["roof top at its left end", -600, 2154.26],
      ["roof top in the middle", 4500, 2154.26],
      ["roof top at its right end", 9600, 2154.26],
      ["roof underside, and the left gable's top", 200, 2004.26, /^L2\/wall:main/],
      ["roof underside, and the right gable's top", 8800, 2004.26, /^L2\/wall:main/],
    ],
  ],
  [
    "H from the west, the attic's gable window",
    H,
    elevation("right"),
    [
      ["the window's sill", 3500, 2870],
      ["the window's head", 3500, 3470],
      ["roof underside over the window's corner", 3200, 3662.08],
      ["roof underside at the ridge", 3500, 3888.15],
      ["roof top at the ridge", 3500, 4038.15],
    ],
  ],
  [
    "H through the chimney",
    H,
    section("left", 4500),
    [
      ["the chimney's top", -4300, 4670],
      ["its upper-floor part's top", -4240, 2350],
      ["roof top at its near face", -4240, 3480.51],
      ["roof top at its far face", -4860, 3013.32],
    ],
  ],
  ["H from the south, the chimney's foot", H, elevation("up"), [["it shows from the roof up", 4140, 3013.32]]],
  ["H from the north, the chimney's foot", H, elevation("down"), [["it shows from the ridge up", -4140, 4038.15]]],
  [
    "D across the dormer",
    D,
    section("left", 4000),
    [
      ["dormer roof's top at its eave", 650, 2511.84],
      ["where it meets the main roof", -1177.75, 2834.12],
      ["ridge", -3500, 4782.71],
      ["dormer front's top at its outer face", 150, 2450, /^L1\/wall:shell/],
      ["dormer front's top at its inner face", -150, 2502.9, /^L1\/wall:shell/],
      ["opposite wall's top at its outer face", -7150, 1570, /^L1\/wall:shell/],
      ["opposite wall's top at its inner face", -6850, 1821.73, /^L1\/wall:shell/],
    ],
  ],
  [
    "W along the wing's ridge",
    W,
    section("left", 8700),
    [
      ["wing's ridge", 0, 3645.55],
      ["its end at the valleys' top", -7369, 3645.55],
      ["main ridge", -8170, 4249.15],
      ["wing's gable, its top at its inner face", -210, 3495.55, /^L[23]\/wall:/],
    ],
  ],
  [
    "W across the wing",
    W,
    section("up", 5000),
    [
      ["wing's eave end", 5340, 2422.61],
      ["main roof beside it", 3000, 1860.38],
      ["main partition's top", 4320, 1710.38, /^L2\/wall:mid/],
      ["outer wall's top at its outer face", 11710, 2400, /^L2\/wall:main/],
    ],
  ],
];

describe("the design's tables, to 0.02 mm", () => {
  it("their figures are the plans' own, by hand", () => {
    const near = (a: number, b: number): void => expect(Math.abs(a - b)).toBeLessThan(0.0101);
    near(hTop(-600), 948.58);
    near(hTop(3500), 4038.15);
    near(hTop(200) - 150, 1401.42);
    near(hTop(1000), 2154.26);
    near(hTop(3200) - 150, 3662.08);
    near(hTop(4240), 3480.51);
    near(hTop(4860), 3013.32);
    near(dormerTop(-650), 2511.84);
    near(dTop(1177.75), dormerTop(1177.75));
    near(dTop(3500), 4782.71);
    near(dormerTop(150) - 150, 2502.9);
    near(dTop(6850) - 150, 1821.73);
    near(wWing(8700), 3645.55);
    near(VALLEYS_TOP, 7369);
    near(wMain(8170), 4249.15);
    near(wWing(5340), 2422.61);
    near(wMain(5000), 1860.38);
  });

  for (const [how, move] of Object.entries(MOVES))
    it.each(TABLES)(`${how}: %s`, (_, plan, view, rows) => {
      const { lines, bands } = sectionView(roofed(move.source(plan)).of, move.view(view));
      for (const [what, u, z, of] of rows) {
        expect(off(lines, move.u(u, view.look), z), what).toBeLessThanOrEqual(0.02);
        if (of) expect(Math.abs(topOf(bands, move.u(u, view.look), of) - z), what).toBeLessThanOrEqual(0.02);
      }
    });

  it("the attic slab's edge draws no line on the gable, and no line is broken along a slope", () => {
    const west = sectionView(roofed(H).of, elevation("right")).lines;
    expect(off(west, 3500, 2570)).toBeGreaterThan(100);
    expect(off(west, 3500, 2350)).toBeGreaterThan(100);
    // W's wing across: each slope's cut top is one line from its eave to the ridge, past the wall it lies on.
    const { lines } = sectionView(roofed(W).of, section("up", 5000));
    const top = lines.filter((l) => l.kind === "cut" && l.u0 !== l.u1 && l.z0 !== l.z1 && l.z1 / MM > 3600);
    expect(top.map((l) => [l.u0, l.z0, l.u1, l.z1].map((v) => Math.round(v / 10) / 100))).toEqual([
      [5340, 2422.61, 8700, 3645.55],
      [12060, 2422.61, 8700, 3645.55],
    ]);
  });

  it("no roof fixture's sloping line stops where one of its kind goes straight on", () => {
    let lines = 0;
    for (const name of ROOFS) {
      const { of } = roofed(fixture(name));
      for (const v of viewsOf(of)) {
        const sloping = sectionView(of, v).lines.filter((l) => l.u0 !== l.u1 && l.z0 !== l.z1);
        lines += sloping.length;
        for (const a of sloping)
          for (const b of sloping) {
            if (a === b || a.kind !== b.kind || a.cls !== b.cls || Math.abs(a.d1 - b.d0) > 100) continue;
            if (Math.hypot(a.u1 - b.u0, a.z1 - b.z0) > 20) continue;
            const turn = Math.atan2(a.z1 - a.z0, a.u1 - a.u0) - Math.atan2(b.z1 - b.z0, b.u1 - b.u0);
            expect(Math.abs(turn), `${name} ${v.kind} ${v.look} at ${a.u1}, ${a.z1}`).toBeGreaterThan(1e-4);
          }
      }
    }
    expect(lines).toBeGreaterThan(500);
  }, 30_000);
});

// ── the ray check ────────────────────────────────────────────────────────────────────────────────────────────────
/** Two roofs of one storey that run through each other. */
const CROSSED: Record<string, string[]> = {
  courtyard: ["roof_2", "roof_3", "roof_4", "roof_5"],
  "polygon-wing": ["roof_1", "roof_2"],
};

const gone = (rows: DrawnView["assumptions"]): Set<string> =>
  new Set(
    rows.flatMap((a) =>
      a.rule === "section-omits-sloped-roof" ? [`${a.field.slice(a.field.indexOf("(") + 1, -1)}/roof:${a.id}`] : [],
    ),
  );

describe("RM9.295: the roof and the walls under it are where the 3D preview's triangles are", () => {
  it.each(ROOFS)(
    "%s",
    (name) => {
      const { scene, of } = roofed(fixture(name));
      let asked = 0;
      for (const v of viewsOf(of)) {
        const { bands, assumptions } = sectionView(of, v);
        const left = gone(assumptions);
        expect([...left].map((k) => k.slice(k.indexOf(":") + 1)).sort()).toEqual(CROSSED[name] ?? []);
        const r = check(of, v, bands, 60, 1, scene, left);
        expect([...r.uniform.wrong, ...r.aimed.wrong].slice(0, 3), `${v.kind} ${v.look}`).toEqual([]);
        asked += r.uniform.samples + r.aimed.samples;
      }
      expect(asked).toBeGreaterThan(400);
    },
    30_000,
  );

  it("two roofs on one storey are among them, and a carried one", () => {
    const roofs = (name: string): string[] => [
      ...new Set(roofed(fixture(name)).of.solids.flatMap((s) => (s.kind === "roof" ? [s.key] : []))),
    ];
    expect(roofs("main-and-wing")).toEqual(["L2/roof:roof_1", "L2/roof:roof_2"]);
    expect(ROOFS).toContain("main-and-wing");
  });

  // The ray check asks nothing of a wall above the height the view leaves it out from (`Body.stop`), which it
  // takes from the build. T1 (`unlikeItsShell`) is what holds that height to the mesh's own triangles, and it knew
  // one sloped roof a storey: under two, each with its own eaves, it asked every wall to stop at the lower one.
  /** The storeys with two sloped roofs or more, by fixture. */
  const TWO: ReadonlyArray<readonly [name: string, level: number]> = ROOFS.flatMap((name) =>
    roofed(fixture(name)).scene.levels.flatMap((l) =>
      l.roofs.filter((r) => r.form !== "flat").length > 1 ? [[name, l.level] as const] : [],
    ),
  );
  const onStorey = (rows: readonly string[], level: number): string[] => rows.filter((r) => r.startsWith(`L${level}/`));

  it("every storey under two sloped roofs or more stops where the mesh's own triangles say, a roof at a time", () => {
    expect(TWO.map(([name]) => name)).toEqual([
      "courtyard",
      "crowded",
      "flush-pair",
      "hip-covered",
      "hip-shared",
      "main-and-wing",
      "polygon-wing",
      "window-covered",
    ]);
    let rows = 0;
    for (const [name, level] of TWO) {
      const c = collectMesh(roofed(fixture(name)).scene);
      expect(onStorey(unlikeItsShell(c), level), name).toEqual([]);
      rows += c.leftOut.filter((l) => l.why === "under-slope" && l.level === level).length;
    }
    // RM9.969: 18 before. polygon-wing's front door, its lining and its casing are no longer left out from 1150.45 mm up:
    // the wing's walls followed the main roof down to there beside the house, and now go up to the wing's own roof.
    expect(rows).toBe(15);
  });

  it("main-and-wing: the wing stops at its own eaves, 1172.61 mm above the main roof's", () => {
    const c = collectMesh(roofed(W).scene);
    const from = (key: string): number | undefined =>
      c.leftOut.find((l) => l.key === key && l.why === "under-slope")?.from;
    // The main roof's underside meets its walls' outer face 1100 mm up, the wing's 2272.61: the main wall under the
    // wing's roof is the lowest top there, below the wing's own walls (2400).
    expect([from("L2/wall:main"), from("L2/wall:wing"), from("L2/wall:mid")]).toEqual([
      1_100_000, 2_272_610, 1_100_000,
    ]);
    // The main wall is cut where the wing's roof takes over: a piece to each roof's stop, none above the higher.
    const tops = (key: string): number[] => c.solids.filter((s) => s.key === key).map((s) => s.z1);
    expect(tops("L2/wall:main")).toEqual(expect.arrayContaining([1_100_000, 2_272_610]));
    expect(Math.max(...tops("L2/wall:main"))).toBe(2_272_610);
    expect(Math.max(...tops("L2/wall:wing"))).toBe(2_272_610);
  });

  /** Ways the height goes wrong under the second roof, as the build that would give them: T1 has to name each. */
  const STOPS: Record<string, (c: CollectedMesh) => CollectedMesh> = {
    "the wing is left out from the main roof's eaves": (c) => ({
      ...c,
      leftOut: c.leftOut.map((l) =>
        l.key === "L2/wall:wing" && l.why === "under-slope" ? { ...l, from: 1_100_000 } : l,
      ),
    }),
    "the wing is kept up to its own lowest top, over the main wall beside it": (c) => ({
      ...c,
      leftOut: c.leftOut.map((l) =>
        l.key === "L2/wall:wing" && l.why === "under-slope" ? { ...l, from: 2_400_000 } : l,
      ),
      solids: c.solids.map((s) => (s.key === "L2/wall:wing" ? { ...s, z1: 2_400_000 } : s)),
    }),
    "the main wall stands to the wing's eaves under its own roof": (c) => ({
      ...c,
      solids: c.solids.map((s) => (s.key === "L2/wall:main" ? { ...s, z1: 2_272_610 } : s)),
    }),
    "a door under the main roof stops with the wing": (c) => ({
      ...c,
      leftOut: c.leftOut.map((l) =>
        l.key === "L2/door:d1" && l.why === "under-slope" ? { ...l, from: 2_049_478 } : l,
      ),
    }),
  };
  it.each(Object.keys(STOPS))("T1 names it when %s", (fault) => {
    const c = collectMesh(roofed(W).scene);
    expect(onStorey(unlikeItsShell(c), 2)).toEqual([]);
    expect(
      onStorey(unlikeItsShell((STOPS[fault] as (c: CollectedMesh) => CollectedMesh)(c)), 2).length,
    ).toBeGreaterThan(0);
  });

  /** Ways a sloping top goes wrong, as the solids that would give them: the check has to find each. */
  const FAULTS: Record<string, (solids: readonly Solid[]) => Solid[]> = {
    "a plane is missing": (solids) => {
      const first = solids.find((s) => s.kind === "roof")?.head?.stair;
      return solids.filter((s) => s.kind !== "roof" || s.head?.stair !== first);
    },
    "the slopes run the wrong way": (solids) =>
      solids.map((s) =>
        s.kind === "roof" && s.head && s.foot?.kind === "plane"
          ? {
              ...s,
              head: { ...s.head, z0: s.head.z1, z1: s.head.z0 },
              foot: { ...s.foot, z0: s.foot.z1, z1: s.foot.z0 },
            }
          : s,
      ),
    "the walls stop level": (solids) =>
      solids.map(({ head, ...s }) =>
        s.kind === "wall" && head ? { ...s, z1: Math.min(head.z0, head.z1) } : { ...s, ...(head ? { head } : {}) },
      ),
    "the roof is 30 mm low": (solids) =>
      solids.map((s) =>
        s.kind === "roof" && s.head && s.foot?.kind === "plane"
          ? {
              ...s,
              z0: s.z0 - 30_000,
              z1: s.z1 - 30_000,
              head: { ...s.head, z0: s.head.z0 - 30_000, z1: s.head.z1 - 30_000 },
              foot: { ...s.foot, z0: s.foot.z0 - 30_000, z1: s.foot.z1 - 30_000 },
            }
          : s,
      ),
    "the second roof of a storey is missing": (solids) => solids.filter((s) => s.key !== "L2/roof:roof_2"),
  };
  it.each(Object.keys(FAULTS))(
    "finds it when %s",
    (fault) => {
      const { scene, of } = roofed(W);
      const wrong = (view: View): number => {
        const solids = (FAULTS[fault] as (s: readonly Solid[]) => Solid[])(of.solids);
        const r = check(of, view, sectionView({ ...of, solids }, view).bands, 60, 1, scene, new Set());
        return r.uniform.wrong.length + r.aimed.wrong.length;
      };
      expect(wrong(section("up", 5000)) + wrong(section("left", 8700))).toBeGreaterThan(5);
    },
    30_000,
  );

  it("finds it when the roof runs through the chimney", () => {
    // H's chimney stands through the slope: the preview opens the roof for it.
    const { scene, of } = roofed(H);
    const closed = roofed(H.replace(/ {4}wall id=ch3 .*\n/, "").replace(/ {4}wall id=ch2 .*\n/, "")).of;
    const solids = [...of.solids.filter((s) => s.kind !== "roof"), ...closed.solids.filter((s) => s.kind === "roof")];
    // Inside the flue: open to the sky, and with the roof across it where the fault is.
    const v = section("left", 4500);
    const wrong = (s: Solid[]): number => {
      const r = check(of, v, sectionView({ ...of, solids: s }, v).bands, 200, 1, scene, new Set());
      return r.uniform.wrong.length + r.aimed.wrong.length;
    };
    expect(wrong([...of.solids])).toBe(0);
    expect(wrong(solids)).toBeGreaterThan(0);
  });
});

describe("a cut exactly on the ridge, the eave and the wall's face", () => {
  for (const [how, move] of Object.entries(MOVES))
    it(how, () => {
      const { of } = roofed(move.source(H));
      const at = (y: number): ViewLine[] => sectionView(of, move.view(section("up", y))).lines;
      // On the ridge: the roof is cut at its full height, level from verge to verge.
      for (const u of [-600, 4000, 9600])
        expect(off(at(3500), move.u(u, "up"), hTop(3500)), `ridge ${u}`).toBeLessThanOrEqual(0.02);
      // On each eave's edge, looking at the house (`up` looks to lower y): the board at the eave, 150 high.
      const down = sectionView(of, move.view(section("down", -600))).lines;
      for (const z of [hTop(-600), hTop(-600) - 150]) {
        expect(off(down, move.u(-4000, "down"), z), `eave ${z}`).toBeLessThanOrEqual(0.02);
        expect(off(at(7600), move.u(4000, "up"), z), `far eave ${z}`).toBeLessThanOrEqual(0.02);
      }
      // The house stands behind it: its ridge is seen over the eave.
      expect(off(down, move.u(-4000, "down"), hTop(3500)), "the ridge, behind").toBeLessThanOrEqual(0.02);
      expect(off(at(7600), move.u(4000, "up"), hTop(3500)), "the ridge, behind").toBeLessThanOrEqual(0.02);
      // On the outer face of the wall.
      expect(off(at(-200), move.u(4000, "up"), 1250)).toBeLessThanOrEqual(0.02);
      // A micrometre-scale step to either side is the same drawing to 0.02 mm.
      for (const d of [-0.01, 0.01])
        expect(off(at(3500 + d), move.u(4000, "up"), hTop(3500)), `ridge ${d}`).toBeLessThanOrEqual(0.02);
    });
});

// ── past a turned eave ───────────────────────────────────────────────────────────────────────────────────────────
const TURNED_ROOF = (pitch: number, eaves: number): string =>
  `roof polygon (0,0) (10876,5071) (7495,12322) (-3381,7250) edges eave eave eave eave pitch ${pitch} eaves ${eaves}`;
/** `hip-25`'s roof over a storey 2600 high, and a wall `w` with no height of its own. */
const TURNED = (pitch: number, eaves: number, w: string): string => `plan "Turned" { units mm
  level 0 "G" height 2600 {
    wall id=shell exterior thickness 200 { (2000,4000) (5000,4000) (5000,7000) (2000,7000) close }
    wall id=w partition thickness 200 { ${w} }
    ${TURNED_ROOF(pitch, eaves)}
  }
}`;
describe("a wall that runs out past a turned eave whose underside is at the storey's top", () => {
  const RING = [
    [0, 0],
    [10876, 5071],
    [7495, 12322],
    [-3381, 7250],
  ] as const;
  // A corner past the eave takes the height the roof has there, a few µm off the storey's: the piece is level all the same.
  it.each([45, 60])("pitch %d: it is drawn, level past the eave, whichever way it is written", (pitch) => {
    let walls = 0;
    RING.forEach((a, k) => {
      const b = RING[(k + 1) % 4] as readonly [number, number];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [x, y] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
      for (const share of [0.2, 0.35, 0.5, 0.65]) {
        const at = (s: number): string =>
          `(${Math.round(a[0] + (b[0] - a[0]) * share + y * s)},${Math.round(a[1] + (b[1] - a[1]) * share - x * s)})`;
        for (const w of [`${at(500)} ${at(-1500)}`, `${at(-1500)} ${at(500)}`]) {
          const { of } = roofed(TURNED(pitch, 2750, w));
          const own = of.solids.filter((s) => s.key === "L0/wall:w");
          expect(own.length).toBeGreaterThan(1);
          // What is past the eave: level, at the storey's top.
          const past = own.filter((s) =>
            s.rings.flat().every((p) => (p[0] / MM - a[0]) * y - (p[1] / MM - a[1]) * x > -0.01),
          );
          expect(past.length, w).toBeGreaterThan(0);
          for (const s of past) {
            expect(s.head, w).toBeUndefined();
            expect(Math.abs(s.z1 / MM - 2600), w).toBeLessThanOrEqual(0.01);
          }
          walls++;
        }
      }
    });
    expect(walls).toBe(32);
  });
  it("and its section is drawn", () => {
    const src = TURNED(60, 2750, "(2260,833) (1541,2374)");
    expect(draw(src, { kind: "elevation", side: "bottom" }).svg).toContain("<svg");
  });
});

// ── what shares the roof's heights ───────────────────────────────────────────────────────────────────────────────
describe("sloping parts that meet", () => {
  /** H without its chimney, and a stair up to the attic. */
  const STAIRS = H.replace(/ {4}wall id=ch[23] .*\n/g, "").replace(
    "    door id=d on main",
    "    stair id=s at (3000,2600) size 3600x900 dir up\n    door id=d on main",
  );
  it("a stair to the attic and the roof over it are both drawn", () => {
    const { scene, of } = roofed(STAIRS);
    expect(of.solids.some((s) => s.kind === "stair" && s.foot)).toBe(true);
    for (const v of [section("up", 3000), section("left", 4500), section("up", 3300)]) {
      const { bands, assumptions } = sectionView(of, v);
      const keys = new Set(bands.flatMap((b) => b.cells.map((c) => c.key)));
      expect(
        [...keys].some((k) => k.includes("/stair:")),
        `${v.kind} ${v.look}`,
      ).toBe(true);
      expect([...keys].some((k) => k.includes("/roof:"))).toBe(true);
      expect(assumptions.filter((a) => (a.value as { omitted?: string } | null)?.omitted?.includes("cross"))).toEqual(
        [],
      );
      const r = check(of, v, bands, 100, 1, scene, new Set());
      expect([...r.uniform.wrong, ...r.aimed.wrong].slice(0, 3)).toEqual([]);
    }
  });

  it("two roofs that cross with no valley are named, and neither is drawn", () => {
    for (const side of ["top", "right", "bottom", "left"] as const) {
      const d = draw(fixture("polygon-wing"), { kind: "elevation", side });
      for (const id of ["roof_1", "roof_2"])
        expect(english(d)).toContain(
          `Pitched roof ${id} is not drawn: it crosses another pitched roof with no valley between them.`,
        );
      expect(d.svg).toContain("Highest drawn");
    }
    const { of } = roofed(fixture("polygon-wing"));
    const { bands } = sectionView(of, elevation("up"));
    expect(bands.flatMap((b) => b.cells).filter((c) => c.key.includes("/roof:roof_"))).toEqual([]);
  });

  it("a roof not drawn for crossing another is not also said to miss its dormer's sides", () => {
    const said = english(
      draw(
        `plan "Dormer on a crossed roof" { units mm
  level 0 "G" height 2600 {
    wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=main at (0,0) size 9000x7000
    roof overhang 500 wall shell ridge x pitch 40 eaves 1720 dormer up 1500 3000 eaves 2600 pitch 10
    roof polygon (5000,3900) (8000,3900) (8000,11650) (5000,11650) ridge y pitch 45 eaves 1500
  }
}`,
        { kind: "elevation", side: "left" },
      ),
    );
    for (const id of ["roof_1", "roof_2"])
      expect(said.filter((n) => n.startsWith(`Pitched roof ${id} is not drawn: it crosses`))).toHaveLength(1);
    expect(said.filter((n) => n.includes("sides of a dormer"))).toEqual([]);
    expect(said.filter((n) => n.includes("pitched roofs ("))).toEqual([]);
  });

  it("a wall's top that folds under a hip keeps its line where the roof is not drawn", () => {
    // The hip from (0,0) runs at 25 + 45 degrees. The wall's faces are at y 2500 and 2700.
    const { of } = roofed(
      TURNED(45, 2500, "(600,2600) (6500,2600)").replace(
        "roof polygon",
        `roof polygon (2500,3000) (6500,3000) (6500,9000) (2500,9000) edges eave eave eave eave pitch 30 eaves 3300
    roof polygon`,
      ),
    );
    const { bands, lines } = sectionView(of, elevation("down"));
    expect(bands.flatMap((b) => b.cells).filter((c) => c.key.includes("/roof:"))).toEqual([]);
    const at = (y: number): [number, number] => {
      const x = y / tan(70);
      const a = (25 * Math.PI) / 180;
      return [-x, 2350 + y * Math.cos(a) - x * Math.sin(a)];
    };
    const [[u0, z0], [u1, z1]] = [at(2500), at(2700)];
    const fold = lines.filter(
      (l) =>
        l.kind === "edge" &&
        Math.hypot(l.u0 / MM - u0, l.z0 / MM - z0) < 0.2 &&
        Math.hypot(l.u1 / MM - u1, l.z1 / MM - z1) < 0.2,
    );
    expect(fold).toHaveLength(1);
  });

  it("a cut through a stair that comes out through a turned roof is split at nothing the two do not do", () => {
    // Where an edge of the stair crosses one of the roof is on both all the way: looking for the point on its own two
    // edges finds only the rounding, a band more here.
    const { of } = roofed(`plan "Stair through a roof" { units mm
  level 0 "G" height 2600 {
    wall id=shell exterior thickness 200 { (0,3000) (6000,3000) (6000,8000) (0,8000) close }
    room id=r at (0,3000) size 6000x5000
    door id=d on shell at 800 width 900
    stair id=s at (4500,4300) size 900x3600 dir up
    ${TURNED_ROOF(30, 900)}
  }
  level 1 "A" height 2400 { room id=q at (1000,4000) size 3000x3000 }
}`);
    const cut = section("up", 3000);
    expect(sectionView(of, cut).bands).toHaveLength(420);
    // RM9.291: only the casing tops add splits. With their previous common height
    // the original count still holds for the same stair, roof and all other solids.
    const solids = of.solids.map((s) => (s.key === "L0/door:d:casing" ? { ...s, z1: s.z0 + 1578770 } : s));
    expect(sectionView({ ...of, solids }, cut).bands).toHaveLength(409);
  });

  it("a dormer's cheeks, the slab's wedge and the roof window are said not drawn where they are not; the thickness is said assumed", () => {
    const assumed = "Pitched roofs are drawn solid at an assumed thickness of 150 mm, measured upright.";
    const cheeks = "Not drawn: the boards that close the sides of a dormer or of a wing's eaves (roofs: 1).";
    const wedge = "Not drawn: the sloping edge of the floor slab where it ends under a pitched roof (storeys: 1).";
    const at = (src: string): string[] => english(draw(src, { kind: "elevation", side: "left" }));
    // Drawn (card RM9.453), and none is said missing.
    for (const src of [D, H, fixture("window-gable")]) {
      expect(at(src)).toContain(assumed);
      expect(at(src).filter((n) => /boards|sloping edge|roof window/i.test(n))).toEqual([]);
    }
    plain.on = true;
    expect(at(D)).toEqual(expect.arrayContaining([assumed, cheeks]));
    expect(at(H)).toEqual(expect.arrayContaining([assumed, wedge]));
    expect(at(H)).not.toContain(cheeks);
    expect(at(fixture("window-gable")).filter((n) => /roof window/i.test(n))).toHaveLength(1);
    // A roof drawn is not also said missing, and the height given is the top.
    for (const src of [D, H, W]) {
      expect(at(src).filter((n) => n.includes("pitched roofs ("))).toEqual([]);
      expect(draw(src, { kind: "elevation", side: "left" }).svg).not.toContain("Highest drawn");
    }
  }, 60_000);
});

// ── cost ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** `n` gabled houses in a row, every pitch and eaves of its own, ridges by turns along the row and across it. */
const row = (n: number): string => `plan "Row" { units mm
  level 0 "G" height 2700 {
${Array.from({ length: n }, (_, i) => {
  const x = i * 8000;
  return `    wall id=h${i} exterior thickness 300 { (${x},0) (${x + 6000},0) (${x + 6000},5000) (${x},5000) close }
    room id=r${i} at (${x},0) size 6000x5000
    door id=d${i} on h${i} at 1500 width 900
    roof overhang 400 wall h${i} ridge ${i % 2 ? "x" : "y"} pitch ${25 + i * 2.5} eaves ${2400 + i * 30}`;
}).join("\n")}
  }
}`;

describe("the most a view may take", () => {
  const TOO_MANY = "This view has too many sloping parts for its pitched roofs to be drawn.";
  it("a row of 4 draws its roofs", () => {
    for (const side of ["top", "right"] as const) {
      const d = draw(row(4), { kind: "elevation", side });
      expect(english(d)).not.toContain(TOO_MANY);
      expect(d.assumptions.map((a) => a.rule)).toContain("section-roof-buildup-default");
    }
  }, 30_000);

  // Over the limit band by band, and within it near what changes (card RM9.687).
  it("a row of 8 draws its roofs too", () => {
    const { of } = roofed(row(8));
    expect(viewLooks(of.solids, elevation("left"), MAX_VIEW_LOOKS)).toBeGreaterThan(MAX_VIEW_LOOKS);
    const d = draw(row(8), { kind: "elevation", side: "right" });
    expect(english(d)).not.toContain(TOO_MANY);
    expect(d.assumptions.map((a) => a.rule)).toContain("section-roof-buildup-default");
  }, 30_000);

  it("a row of 20 seen along it is drawn without them and says so, and is not refused", () => {
    const d = draw(row(20), { kind: "elevation", side: "right" });
    const { of } = roofed(row(20));
    for (const near of [false, true])
      expect(viewLooks(of.solids, elevation("left"), MAX_VIEW_LOOKS, undefined, { near })).toBeGreaterThan(
        MAX_VIEW_LOOKS,
      );
    expect(english(d)[0]).toBe(TOO_MANY);
    expect(english(d)[1]).toMatch(/^Not drawn: pitched roofs \(20\)\./);
    expect(d.assumptions.filter((a) => a.rule === "section-roofs-over-limit")).toHaveLength(1);
    expect(d.assumptions.map((a) => a.rule)).not.toContain("section-roof-buildup-default");
  }, 30_000);

  it("the count is never below the work done, band by band", () => {
    for (const src of [H, D, W, row(2), fixture("hip-25"), fixture("polygon-wing")]) {
      const { of } = roofed(src);
      for (const v of [elevation("up"), elevation("left"), ...viewsOf(of).slice(4, 6)]) {
        const meter: Required<Meter> = { work: 0, bands: [] };
        const counted = footedLooks(of.solids, v, Number.POSITIVE_INFINITY, meter);
        expect(meter.bands.length).toBeGreaterThan(5);
        for (const b of meter.bands) {
          expect(b.events).toBeLessThanOrEqual(b.pairs);
          expect(b.work).toBeLessThanOrEqual(b.counted);
        }
        expect(meter.work).toBeLessThanOrEqual(counted);
      }
    }
  }, 30_000);
});

describe("a plan without a pitched roof", () => {
  it("has nothing of this: its views are worked out from the solids it always had", () => {
    let flat = 0;
    for (const [name, src] of [...EXAMPLES_LIST, ...Object.entries(STRESS_PLANS)]) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) continue;
      if (r.scene.levels.some((l) => l.roofs.some((x) => x.planes))) continue;
      flat++;
      const c = collectMesh(r.scene);
      expect(withRoofs(c), name).toBeUndefined();
      expect(
        c.solids.some((s) => s.head || s.whole),
        name,
      ).toBe(false);
    }
    expect(flat).toBeGreaterThan(40);
  }, 30_000);
});
