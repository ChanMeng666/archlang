/**
 * Where the headroom overlay's labels stand (card RM9.201, reported on #1370): `src/overlays/headroom-labels.ts` and
 * what `src/overlays/headroom.ts` draws from it.
 *
 * Held here:
 *   - the reporter's upper floor, bare and furnished two ways: every line has a label, read by a second reading of the
 *     page (this file's own boxes, not the placer's) to stand clear of walls, symbols, door leaves and swings, texts,
 *     lines and ridges; no headroom line runs through a text; under every D4 placement too, and over the headroom law's rows;
 *   - the same reading goes red on a label moved onto a door, and the count on one taken away;
 *   - the order: beside the line, a straight leader, a bent one, a neighbour moved; two labels after one place;
 *   - each way to have no label apart: `invalid`, `no-space`, `budget`, `strokes`, `recheck`, and its warning;
 *   - a line broken at a text (RM9.588): at least half of a label beside it has drawn line next to it, a leader starts on
 *     a drawn piece, and a place that a slow walk along the line finds is found; a line drawn whole keeps its places;
 *   - every read charged: under any allowance the reads stay within it, and what is placed still stands clear.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe,
  lint,
  makeVirtualWorld,
  resolvePlan,
  type ResolvedPlan,
  type Scene,
  type ScenePrim,
} from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { headroomLayer, HEADROOM_LAYER, MAX_HEADROOM_LABEL_WORK } from "../src/overlays/headroom.js";
import { type LabelPage, type LabelledLine, placeHeadroomLabels } from "../src/overlays/headroom-labels.js";
import { wallQuads } from "../src/label-placement.js";
import { symbolExtent, textBox, type Box } from "../src/text-layout.js";
import { inkWidth } from "../src/text-metrics.js";
import { headroomLawRows } from "./helpers/headroom-law.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ON = { overlays: ["headroom"], noCache: true } as const;

/** The reporter's upper floor (#1370, 2026-12-16), as one storey. */
const upper = (furniture = "") => `plan "Upper floor under a gable roof" {
  units mm
  north up
  level 1 "Ground floor" height 2750 {
    wall id=g exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=g1 at (0,0) size 9000x7000 label "Living" uses living
    door id=front on g at 2000 width 1000
    window at (4500,7000) width 1800
  }
  level 2 "Upper floor" height 2750 clear 2400 {
    wall id=ring exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    wall id=knee_s partition thickness 100 height 1250 { (0,5600) (9000,5600) }
    wall id=knee_n partition thickness 100 height 1250 { (0,1400) (9000,1400) }
    wall id=mid partition thickness 100 { (5000,1400) (5000,5600) }
    room id=bed at (0,1400) size 5000x4200 label "Bedroom" uses bedroom
    room id=study at (5000,1400) size 4000x4200 label "Study" uses office
    room id=abs_s at (0,5600) size 9000x1400 label "Abseite S" uses storage
    room id=abs_n at (0,0) size 9000x1400 label "Abseite N" uses storage
    door id=d1 on mid at 2100 width 800
    door id=h1 on knee_s at 1000 width 600 head 1000
    door id=h2 on knee_n at 1000 width 600 head 1000
    window id=w1 at (0,3500) width 1200
    window id=w2 at (9000,3500) width 1200
${furniture}    roof overhang 450 wall ring ridge x pitch 37 eaves 900 ceiling 308 flat 2400
  }
}
`;
const BEDROOM = `    furniture bed at (300,2600) size 2000x1600 in bed
    furniture wardrobe at (2600,1500) size 2200x600 in bed
`;
const FURNISHED = upper(`${BEDROOM}    furniture desk at (5100,1500) size 1800x800 in study
    furniture chair at (5700,2300) size 500x500 in study
    furniture bookcase at (7000,1500) size 1700x400 in study
    furniture sofa at (5400,4600) size 2000x900 in study
    furniture armchair at (7700,4500) size 900x900 in study
`);
/** Both sides of the study's upper 2.00 m line are taken from wall to wall. */
const PACKED = upper(`${BEDROOM}    furniture desk at (5100,1500) size 1500x1100 in study
    furniture bookcase at (6700,1500) size 2000x1100 in study
    furniture chair at (5400,2650) size 500x500 in study
    furniture armchair at (6300,2650) size 800x800 in study
    furniture armchair at (7600,2650) size 800x800 in study
    furniture sofa at (5400,4600) size 2000x900 in study
    furniture armchair at (7700,4500) size 900x900 in study
`);

type Text = Extract<ScenePrim, { t: "text" }>;
interface Page {
  scene: Scene;
  ir: ResolvedPlan;
}
const pagesOf = (src: string, opts: object = {}, world = {}): Page[] => {
  const r = compile(src, { ...ON, ...world, ...opts });
  if (r.errors.length > 0) return [];
  const { levels, ir } = resolvePlan(src, world);
  return r.pages ? r.pages.map((p, i) => ({ scene: p.scene, ir: levels[i]!.ir })) : [{ scene: r.scene!, ir: ir! }];
};
const own = (s: Scene) => s.nodes.filter((n) => n.layerName === HEADROOM_LAYER);
const labels = (s: Scene): Text[] => own(s).flatMap((n) => (n.prim.t === "text" ? [n.prim] : []));
const strokes = (s: Scene, weight: "extraThin" | "thin") =>
  own(s).flatMap((n) => (n.prim.t === "line" && n.lineWeight === weight ? [n.prim] : []));
const extent = (pts: readonly { x: number; y: number }[]): Box => ({
  minX: Math.min(...pts.map((p) => p.x)),
  minY: Math.min(...pts.map((p) => p.y)),
  maxX: Math.max(...pts.map((p) => p.x)),
  maxY: Math.max(...pts.map((p) => p.y)),
});
const EPS = 1e-6;
const overlap = (a: Box, b: Box): boolean =>
  a.minX < b.maxX - EPS && b.minX < a.maxX - EPS && a.minY < b.maxY - EPS && b.minY < a.maxY - EPS;

type P = { x: number; y: number };
/** The rectangle a text's ink fills, worked out here from where it is set, how high and how far turned. */
const inkRect = (t: Text): P[] => {
  const w = mineInk(t);
  const from = t.anchor === "start" ? 0 : t.anchor === "end" ? -w : -w / 2;
  const th = ((t.rotate ?? 0) * Math.PI) / 180;
  const at = (s: number, v: number): P => ({
    x: t.at.x + s * Math.cos(th) - v * Math.sin(th),
    y: t.at.y + s * Math.sin(th) + v * Math.cos(th),
  });
  return [at(from, -t.size / 2), at(from + w, -t.size / 2), at(from + w, t.size / 2), at(from, t.size / 2)];
};
const mineInk = (t: Text): number => (/^\d+[.,]\d+ m$/.test(t.value) ? inkWidth(t.value, t.size) : symbolExtent(t).w);
/** Do two convex shapes overlap by more than {@link EPS}, along every direction square to one of their sides? */
const share = (a: readonly P[], b: readonly P[]): boolean =>
  [a, b].every((ring) =>
    ring.every((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      const run = Math.hypot(q.x - p.x, q.y - p.y);
      if (run < EPS) return true;
      const off = (s: P) => ((s.x - p.x) * (q.y - p.y) - (s.y - p.y) * (q.x - p.x)) / run;
      const [u, v] = [a.map(off), b.map(off)];
      return Math.max(...u) > Math.min(...v) + EPS && Math.max(...v) > Math.min(...u) + EPS;
    }),
  );
/** Points a quarter of a degree apart or closer along the shorter arc from `from` to `to`. */
const alongArc = (c: P, r: number, from: P, to: P): P[] => {
  const a = Math.atan2(from.y - c.y, from.x - c.x);
  const turn = Math.atan2(to.y - c.y, to.x - c.x) - a;
  const sweep = Math.atan2(Math.sin(turn), Math.cos(turn));
  return Array.from({ length: 721 }, (_, k) => ({
    x: c.x + r * Math.cos(a + (sweep * k) / 720),
    y: c.y + r * Math.sin(a + (sweep * k) / 720),
  }));
};
const inRing = (p: P, ring: readonly P[]): boolean => {
  let odd = false;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y)) odd = !odd;
  });
  return odd;
};

/** What the overlay's labels stand on and its lines run through, by this file's own reading of the finished page. */
function collisions({ scene, ir }: Page): string[] {
  const out: string[] = [];
  const texts = scene.nodes.flatMap((n) => (n.prim.t === "text" ? [n.prim] : []));
  const quads = wallQuads(ir);
  for (const label of labels(scene)) {
    const rect = inkRect(label);
    const name = `${label.value} at ${label.at.x.toFixed(0)},${label.at.y.toFixed(0)}`;
    for (const quad of quads) if (share(rect, quad)) out.push(`${name} on a wall`);
    for (const t of texts) if (t !== label && share(rect, inkRect(t))) out.push(`${name} on "${t.value}"`);
    for (const { layer, layerName, prim, overlay } of scene.nodes) {
      const pts =
        prim.t === "polygon"
          ? prim.pts
          : prim.t === "line"
            ? [prim.a, prim.b]
            : prim.t === "arc"
              ? alongArc(prim.center, prim.r, prim.start, prim.end)
              : prim.t === "path"
                ? prim.loops.flatMap((l) => [l.start, ...l.edges.map((e) => e.to)])
                : [];
      if (pts.length === 0) continue;
      const b = extent(pts);
      const boxed = rect2(b);
      if (layer === "doors" && (prim.t === "arc" ? pts.some((p) => inRing(p, rect)) : share(rect, boxed)))
        out.push(`${name} on a door`);
      if (layer === "furniture" && share(rect, boxed)) out.push(`${name} on a symbol`);
      if ((layerName === HEADROOM_LAYER || overlay) && prim.t === "line" && share(rect, [prim.a, prim.b]))
        out.push(`${name} on a line`);
    }
  }
  const inner = (r: P[]) => {
    const c = { x: (r[0]!.x + r[2]!.x) / 2, y: (r[0]!.y + r[2]!.y) / 2 };
    return r.map((p) => ({ x: c.x + (p.x - c.x) * 0.999, y: c.y + (p.y - c.y) * 0.999 }));
  };
  for (const { a, b } of [...strokes(scene, "extraThin"), ...strokes(scene, "thin")])
    for (const t of texts) if (share([a, b], inner(inkRect(t)))) out.push(`a line through "${t.value}"`);
  return out;
}
const rect2 = (b: Box): P[] => [
  { x: b.minX, y: b.minY },
  { x: b.maxX, y: b.minY },
  { x: b.maxX, y: b.maxY },
  { x: b.minX, y: b.maxY },
];

const facts = (src: string, world: object = {}) => {
  const d = describe(src, { facts: ["headroom"], ...world });
  return (d.levels ?? [d]).map((l) => (l.headroom?.rooms ?? []).flatMap((r) => r.lines ?? []));
};
/** On one storey: the lines without a label, those the warnings count, and those that may go unnamed: too short for a
 *  label, with an end on an end of another line of the room at the same height. */
function tally(src: string, i: number, world: object = {}) {
  const page = pagesOf(src, {}, world)[i]!;
  const d = describe(src, { facts: ["headroom"], ...world });
  const level = (d.levels ?? [d])[i]!;
  const rooms = (level.headroom?.rooms ?? []).map((r) => r.lines ?? []);
  const said = compile(src, { ...ON, ...world }).diagnostics.filter(
    (w) => /drawn without/.test(w.message) && (!d.levels || w.level === (level as { level?: number }).level),
  );
  const named = said.reduce((n, w) => {
    const past = /; (\d+) of \d+ lines are drawn without a label/.exec(w.message);
    return n + Number(past?.[1] ?? /^(\d+) headroom lines/.exec(w.message)?.[1] ?? 1);
  }, 0);
  const size = page.scene.sizes.dimFont;
  const leaning = rooms.reduce((n, lines) => {
    const short = lines.filter(
      (l) =>
        Math.hypot(l.to.x - l.from.x, l.to.y - l.from.y) < inkWidth("2.00 m", size) + size &&
        lines.some(
          (o) =>
            o !== l &&
            o.threshold_mm === l.threshold_mm &&
            [o.from, o.to].some((p) => [l.from, l.to].some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 1.5)),
        ),
    );
    return n + short.length;
  }, 0);
  return { missing: rooms.flat().length - labels(page.scene).length, named, leaning };
}
const bare = (src: string) =>
  compile(src, ON).diagnostics.filter((d) => /drawn without/.test(d.message) && d.code === "W_HEADROOM_NOT_DRAWN");

suite("the reporter's upper floor (#1370)", () => {
  it.each([
    ["bare", upper()],
    ["furnished", FURNISHED],
    ["packed", PACKED],
  ])("%s: every line has its label, clear of everything on the page, and runs through no text", (_, src) => {
    const upstairs = pagesOf(src)[1]!;
    const lines = facts(src)[1]!;
    expect(lines).toHaveLength(6);
    expect(
      labels(upstairs.scene)
        .map((l) => l.value)
        .sort(),
    ).toEqual(["1.00 m", "1.00 m", "2.00 m", "2.00 m", "2.00 m", "2.00 m"]);
    expect(collisions(upstairs)).toEqual([]);
    expect(bare(src)).toEqual([]);
  });

  it("the reading is not blind: a label set on the hatch's door, and one on the room's name, are both seen", () => {
    const page = pagesOf(FURNISHED)[1]!;
    const move = (at: { x: number; y: number }) => {
      const hit = labels(page.scene).find((l) => l.value === "1.00 m")!;
      const nodes = page.scene.nodes.map((n) => (n.prim === hit ? { ...n, prim: { ...hit, at } } : n));
      return collisions({ ...page, scene: { ...page.scene, nodes } }).join("; ");
    };
    expect(move({ x: 1000, y: 5950 })).toContain("on a door");
    const name = page.scene.nodes.find((n) => n.prim.t === "text" && n.prim.value === "Study")!.prim as Text;
    expect(move(name.at)).toContain('on "Study"');
  });

  it("packed: the study's upper line takes a leader that starts on it with a dot and ends at the text", () => {
    const { scene } = pagesOf(PACKED)[1]!;
    const [leader, ...more] = strokes(scene, "thin");
    expect(more).toEqual([]);
    const y = facts(PACKED)[1]!.find((l) => l.from.x > 5000)!.from.y;
    expect(leader!.a.y).toBeCloseTo(y, 1);
    expect(leader!.a.x).toBe(leader!.b.x);
    const dots = own(scene).flatMap((n) => (n.prim.t === "circle" ? [n.prim.center] : []));
    expect(dots).toEqual([leader!.a]);
    const near = labels(scene).filter((l) => Math.abs(l.at.x - leader!.b.x) < 1);
    expect(near).toHaveLength(1);
    expect(Math.abs(near[0]!.at.y - leader!.b.y)).toBeLessThan(near[0]!.size);
  });

  it("the line is broken where it would run through a name, and only there", () => {
    const pinned = upper().replace('label "Study"', 'label "Study" at (7000,2400)');
    const page = pagesOf(pinned)[1]!;
    const y = facts(pinned)[1]!.find((l) => l.from.x > 5000)!.from.y;
    const name = page.scene.nodes.find((n) => n.prim.t === "text" && n.prim.value === "Study")!.prim as Text;
    const { box } = textBox(name, symbolExtent(name).w);
    expect(box.minY < y && y < box.maxY).toBe(true);
    const pieces = strokes(page.scene, "extraThin").filter((l) => l.a.y === l.b.y && Math.abs(l.a.y - y) < 1);
    const right = pieces.filter((l) => l.a.x > 5000).map((l) => [l.a.x, l.b.x].map(Math.round));
    expect(right).toEqual([
      [5050, Math.round(box.minX)],
      [Math.round(box.maxX), 8800],
    ]);
    expect(collisions(page)).toEqual([]);
  });

  it("turned and mirrored in place: as many labels, as clear", () => {
    const storey = PACKED.slice(PACKED.indexOf("    wall id=ring"), PACKED.lastIndexOf("  }\n}"));
    const world = { world: makeVirtualWorld({ "m.arch": `plan "M" {\n  units mm\n${storey}}\n` }) };
    for (const rotate of ["", " rotate 90", " rotate 180", " rotate 270"])
      for (const mirror of ["", " mirror x", " mirror y"]) {
        const src = `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300,-700)${rotate}${mirror}\n}\n`;
        const [page] = pagesOf(src, {}, world);
        expect(labels(page!.scene), rotate + mirror).toHaveLength(6);
        expect(collisions(page!), rotate + mirror).toEqual([]);
      }
  }, 30_000);

  it("changes nothing without the option, nor what describe() and lint() say", () => {
    const before = JSON.stringify([describe(PACKED), lint(PACKED)]);
    const off = compile(PACKED, { noCache: true });
    const on = compile(PACKED, ON);
    expect(JSON.stringify([describe(PACKED), lint(PACKED)])).toBe(before);
    off.pages!.forEach((p, i) => {
      expect(on.pages![i]!.scene.nodes.slice(0, p.scene.nodes.length)).toEqual(p.scene.nodes);
      expect(p.scene.nodes.some((n) => n.layerName === HEADROOM_LAYER)).toBe(false);
    });
  });
});

suite("the gable room, changed (review of #2384)", () => {
  const GABLE = readFileSync(join(ROOT, "test/fixtures/roof-planes/gable-room.arch"), "utf8");
  const ROOM = '  room id=attic at (-100,-100) size 6200x4200 label "Attic" uses bedroom\n';
  const inRoom = (body: string): string => {
    expect(GABLE.split(ROOM)).toHaveLength(2);
    return GABLE.replace(ROOM, body);
  };

  it("a slanted wall: every line on the floor beside it has its label", () => {
    const src = inRoom(`  wall id=cut partition thickness 100 { (0,3200) (3200,0) }
  room id=tri polygon (0,0) (3200,0) (0,3200) label "Nook"
  room id=rest polygon (3200,0) (6000,0) (6000,4000) (0,4000) (0,3200) label "Rest"
`);
    const [only] = pagesOf(src);
    expect(facts(src)[0]!.length).toBeGreaterThanOrEqual(4);
    expect(bare(src)).toEqual([]);
    expect(labels(only!.scene)).toHaveLength(facts(src)[0]!.length);
    expect(collisions(only!)).toEqual([]);
  });

  it("two stretches of a line with another room between them: each has a label, or is named", () => {
    const src =
      inRoom(`  room id=attic polygon (0,0) (6000,0) (6000,300) (1000,300) (1000,1800) (6000,1800) (6000,4000) (0,4000) label "Attic"
  room id=closet at (1000,300) size 5000x1500 label "Closet"
`);
    const { missing, named, leaning } = tally(src, 0);
    expect(leaning).toBe(0);
    expect(missing).toBe(named);
    expect(collisions(pagesOf(src)[0]!)).toEqual([]);
  });

  it("a rug is no obstacle: the overlay is what it is without the rug", () => {
    // The name is pinned: the default drawing moves it off a rug, and the line breaks where the name is.
    const pinned = GABLE.replace('label "Attic"', 'label "Attic" at (3000,2000)');
    const room = ROOM.replace('label "Attic"', 'label "Attic" at (3000,2000)');
    const drawn = (src: string) => own(pagesOf(src)[0]!.scene);
    const rug = pinned.replace(room, `${room}  furniture rug at (50,50) size 5900x3900 in attic\n`);
    expect(rug).not.toBe(pinned);
    expect(drawn(rug)).toEqual(drawn(pinned));
    expect(labels(pagesOf(rug)[0]!.scene)).toHaveLength(4);
    // A desk of that size is one.
    expect(drawn(rug.replace("furniture rug", "furniture desk"))).not.toEqual(drawn(pinned));
  });

  it("a door's swing is read as far out as it goes, whichever way it hangs", () => {
    const base = compile(GABLE, { noCache: true }).scene!;
    const { ir } = resolvePlan(GABLE);
    const r = 700;
    const at = (c: P, deg: number): P => ({
      x: c.x + r * Math.cos((deg * Math.PI) / 180),
      y: c.y + r * Math.sin((deg * Math.PI) / 180),
    });
    // From 30 to 120 degrees the swing reaches furthest at 90, off its middle; slid in small steps past a label's place.
    const label = labels(pagesOf(GABLE)[0]!.scene)[0]!;
    for (const turn of [30, 60, 120, 150, 210, 240, 300, 330])
      for (let k = 0; k <= 12; k++) {
        const ray = Math.ceil(turn / 90) * 90;
        const reach = at({ x: 0, y: 0 }, ray);
        const c = { x: label.at.x - reach.x * (1 + k / 50), y: label.at.y - reach.y * (1 + k / 50) };
        const arc = { t: "arc" as const, center: c, r, start: at(c, turn), end: at(c, turn + 90), sweep: 1 as const };
        const scene = {
          ...base,
          nodes: [...base.nodes, { layer: "doors" as const, prim: arc, paint: {} } as Scene["nodes"][number]],
        };
        headroomLayer([{ ir: ir! }], undefined).draw!(0, scene, undefined, { units: 1000 });
        expect(
          collisions({ scene, ir: ir! }).filter((s) => s.endsWith("on a door")),
          `${turn} ${k}`,
        ).toEqual([]);
      }
  }, 30_000);
});

suite("over the headroom law's rows", () => {
  it("each label stands clear, no line runs through a text, and each line without a label is named", () => {
    let drawn = 0;
    for (const row of headroomLawRows(ROOT)) {
      const world = row.dir ? { world: makeNodeWorld(row.dir) } : {};
      const pages = pagesOf(row.src, {}, world);
      // Storey by storey: a line without a label is counted by a warning, or goes on from its end as another.
      pages.forEach((_, i) => {
        const { missing, named, leaning } = tally(row.src, i, world);
        expect(missing - named, `${row.name} ${i}`).toBeGreaterThanOrEqual(0);
        expect(missing - named, `${row.name} ${i}`).toBeLessThanOrEqual(leaning);
      });
      for (const page of pages) {
        drawn += labels(page.scene).length;
        expect(collisions(page), row.name).toEqual([]);
      }
    }
    expect(drawn).toBeGreaterThan(20);
  }, 60_000);
});

// ---- the placer alone -----------------------------------------------------------------------------------------------

const SIZES = resolveSizes();
function resolveSizes() {
  return compile(upper(), ON).pages![1]!.scene.sizes;
}
const T = SIZES.dimFont;
const INK = inkWidth("2.00 m", T);
const rect = (x: number, y: number, w: number, h: number) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const box = (x: number, y: number, w: number, h: number): Box => ({ minX: x, minY: y, maxX: x + w, maxY: y + h });
/** A room `w` × `h` text heights about a line along x through its middle, `run` wide. */
const line = (y: number, run: number, room = 0): LabelledLine => ({
  a: { x: 0, y },
  b: { x: run, y },
  value: "2.00 m",
  room,
});
const page = (rings: LabelPage["rings"], boxes: LabelPage["boxes"] = []): LabelPage => ({
  sizes: SIZES,
  rings,
  boxes,
  lines: [],
});
const PLENTY = 1_000_000;

suite("the order of the places", () => {
  const ROOM = rect(0, -10 * T, 40 * T, 20 * T);
  const RUN = 40 * T;
  const only = (boxes: LabelPage["boxes"], reads = PLENTY) =>
    placeHeadroomLabels([line(0, RUN)], page([ROOM], boxes), reads).answers[0]!;

  it("free: beside the middle, no leader", () => {
    const got = only([]);
    expect(got).toMatchObject({ prim: { at: { x: RUN / 2 } } });
    expect(got).not.toHaveProperty("leader");
  });

  it("the middle and both ends taken on both sides: the gap nearest the middle", () => {
    // Free on the upper side only between 6 and 13 text heights from the start.
    const taken: LabelPage["boxes"] = [
      { box: box(0, -9 * T, 6 * T, 18 * T), kind: "symbol" },
      { box: box(13 * T, -9 * T, 27 * T, 18 * T), kind: "symbol" },
    ];
    const got = only(taken);
    if (!("prim" in got)) throw new Error(JSON.stringify(got));
    expect(got.leader).toBeUndefined();
    expect(got.prim.at.x - INK / 2).toBeGreaterThanOrEqual(6 * T);
    expect(got.prim.at.x + INK / 2).toBeLessThanOrEqual(13 * T);
  });

  it("taken along the whole line on both sides: a straight leader, across the symbol", () => {
    const got = only([{ box: box(0, -3 * T, RUN, 6 * T), kind: "symbol" }]);
    if (!("prim" in got)) throw new Error(JSON.stringify(got));
    expect(got.leader).toHaveLength(2);
    expect(got.leader![0]!.y).toBeCloseTo(0, 9);
    expect(Math.abs(got.prim.at.y)).toBeGreaterThan(3.5 * T - 1e-6);
  });

  it("a leader with a clear way beats one across a symbol, bent where a straight one has none", () => {
    // One slit two text heights wide leads out of the block on either side, too narrow for the text; past the block
    // a second pair of symbols leaves room only off to the slit's right.
    const slit = (y: number, h: number): LabelPage["boxes"] => [
      { box: box(0, y, RUN / 2 - T, h), kind: "symbol" },
      { box: box(RUN / 2 + T, y, RUN / 2 - T, h), kind: "symbol" },
    ];
    const got = only([
      ...slit(-3 * T, 6 * T),
      { box: box(0, -10 * T, RUN / 2 - T, 20 * T), kind: "text" },
      { box: box(0, 3 * T, RUN, 7 * T), kind: "text" },
    ]);
    if (!("prim" in got)) throw new Error(JSON.stringify(got));
    expect(got.leader).toHaveLength(3);
    expect(got.leader!.slice(0, 2).map((p) => p.x / T)).toEqual([RUN / 2 / T, RUN / 2 / T]);
    expect(got.prim.at.x).toBeGreaterThan(RUN / 2);
  });

  it("no leader crosses a door or a text: closed in by them, there is no place", () => {
    for (const kind of ["door", "text"] as const) {
      const got = only([{ box: box(0, -3 * T, RUN, 6 * T), kind }]);
      expect(got, kind).toEqual({ miss: "no-space" });
    }
  });

  it("a room with no floor left for it: its label stands in the next room, on a leader through their wall only", () => {
    const [low, next] = [rect(0, -T, RUN, 2 * T), rect(0, T, RUN, 9 * T)];
    const wall = { box: box(0, 0.8 * T, RUN, 0.4 * T), kind: "wall" } as const;
    const at = (rings: LabelPage["rings"]) =>
      placeHeadroomLabels([line(0, RUN)], page(rings, [wall]), PLENTY).answers[0]!;
    const got = at([low, next]);
    if (!("prim" in got)) throw new Error(JSON.stringify(got));
    expect(got.prim.at.y).toBeGreaterThan(1.7 * T);
    expect(got.leader).toHaveLength(2);
    // Outside the building there is no floor to stand on, and an open gap between two rooms is not a wall.
    expect(at([low])).toEqual({ miss: "no-space" });
    expect(at([low, rect(0, 3 * T, RUN, 7 * T)])).toEqual({ miss: "no-space" });
  });

  it("two lines after one place: the one with fewer places has it, whichever is written first", () => {
    // The upper line's one free place beside it lies below it; the lower line's above side is the same strip.
    const gap = 1.8 * T;
    const lines = [line(0, 5 * T), line(gap, 5 * T)];
    const ring = rect(0, -4 * T, 5 * T, 8 * T + gap);
    const above: LabelPage["boxes"] = [{ box: box(0, -4 * T, 5 * T, 3.8 * T), kind: "text" }];
    for (const order of [lines, [...lines].reverse()]) {
      const { answers } = placeHeadroomLabels(order, page([ring], above), PLENTY);
      const upperAt = answers[order.indexOf(lines[0]!)]!;
      const lowerAt = answers[order.indexOf(lines[1]!)]!;
      if (!("prim" in upperAt && "prim" in lowerAt)) throw new Error(JSON.stringify(answers));
      expect(lowerAt.leader).toBeUndefined();
      expect(lowerAt.prim.at.y).toBeGreaterThan(gap);
      expect(overlap(textBox(upperAt.prim, INK).box, textBox(lowerAt.prim, INK).box)).toBe(false);
    }
  });

  it("a label placed first moves over for one that has no other place", () => {
    // Four strips one label deep, over, between and under three lines; the topmost is taken. The top line has the
    // second strip alone. The bottom line, written first, takes the third; the middle one then has neither.
    const gap = 1.8 * T;
    const [top, middle, bottom] = [0, gap, 2 * gap].map((y) => line(y, 5 * T));
    const ring = rect(0, -1.8 * T, 5 * T, 4 * gap);
    const taken: LabelPage["boxes"] = [{ box: box(0, -1.8 * T, 5 * T, 1.6 * T), kind: "text" }];
    const { answers } = placeHeadroomLabels([bottom!, middle!, top!], page([ring], taken), PLENTY);
    const ys = answers.map((a) => ("prim" in a && !a.leader ? Math.floor(a.prim.at.y / gap) : "none"));
    expect(ys).toEqual([2, 1, 0]);
    // Two lines alone show the bottom one's own choice: the strip it gave up.
    const two = placeHeadroomLabels([bottom!, top!], page([ring], taken), PLENTY).answers[0]!;
    expect("prim" in two && Math.floor(two.prim.at.y / gap)).toBe(1);
  });

  it("a line too short for its label leans on the one it goes on as, end to end, and on no other", () => {
    const ring = rect(0, -10 * T, 40 * T, 20 * T);
    const stub = (from: number): LabelledLine => ({
      a: { x: from, y: 0 },
      b: { x: from + T, y: 0 },
      value: "2.00 m",
      room: 0,
    });
    const long = line(0, 29 * T);
    const first = (...lines: LabelledLine[]) => placeHeadroomLabels(lines, page([ring]), PLENTY).answers[0]!;
    expect(first(stub(29 * T), long)).toEqual({ with: 1 });
    // Over another short one between them, whichever is written first.
    expect(first(stub(30 * T), stub(29 * T), long)).toEqual({ with: 2 });
    expect(first(stub(30 * T), long, stub(29 * T))).toEqual({ with: 1 });
    // In line with it but apart, or end to end at another height: a label of its own.
    for (const alone of [first(stub(30 * T), long), first(stub(29 * T), { ...long, value: "1.00 m" })])
      expect("prim" in alone && alone.leader).toBeTruthy();
  });

  it("a slanted wall in the label's place moves it, a corner of the wall written twice or not (RM9.510)", () => {
    const [x, y] = [RUN / 2, -T];
    const ring = [
      { x: x - T, y: y - T },
      { x: x + T, y: y + 0.6 * T },
      { x: x + 0.8 * T, y: y + 0.8 * T },
      { x: x - 1.2 * T, y: y - 0.8 * T },
    ];
    const at = (more: LabelPage["boxes"]) =>
      placeHeadroomLabels([{ ...line(0, RUN), up: -1 }], page([ROOM], more), PLENTY).answers[0]!;
    const wall = (r: typeof ring) => [
      { box: box(x - 1.2 * T, y - T, 2.2 * T, 1.8 * T), kind: "wall" as const, ring: r },
    ];
    const free = at([]);
    if (!("prim" in free)) throw new Error(JSON.stringify(free));
    expect(share(inkRect(free.prim), ring)).toBe(true);
    const got = at(wall(ring));
    if (!("prim" in got)) throw new Error(JSON.stringify(got));
    expect(share(inkRect(got.prim), ring)).toBe(false);
    for (const k of ring.keys())
      expect(at(wall([...ring.slice(0, k + 1), ...ring.slice(k)])), `corner ${k}`).toEqual(got);
  });

  it("its own room's floor across a symbol before the next room's, on a straight leader or a bent one", () => {
    const rings = [rect(0, -10 * T, RUN, 12 * T), rect(0, 2 * T, RUN, 8 * T)];
    const boxes: LabelPage["boxes"] = [
      { box: box(0, -3 * T, RUN, 4.7 * T), kind: "symbol" },
      { box: box(0, 1.8 * T, RUN, 0.4 * T), kind: "wall" },
    ];
    const at = (more: LabelPage["boxes"]) =>
      placeHeadroomLabels([line(0, RUN)], page(rings, [...boxes, ...more]), PLENTY);
    const own = at([]).answers[0]!;
    expect("prim" in own && own.prim.at.y / T).toBeCloseTo(-4.2, 6);
    // Nothing left in its own room: the next one's, still.
    const next = at([{ box: box(0, -10 * T, RUN, 7 * T), kind: "text" }]).answers[0]!;
    expect("prim" in next && next.prim.at.y).toBeGreaterThan(2 * T);
  });

  it("a slanted wall takes the floor it stands on, not its box's: beside it, and under a leader", () => {
    // A wall from corner to corner of the strip over the line: its box is the whole strip.
    const [p, q] = [
      { x: 0, y: -10 * T },
      { x: RUN, y: -0.5 * T },
    ];
    const ring = [p, q, { x: q.x, y: q.y + 0.2 * T }, { x: p.x, y: p.y + 0.2 * T }];
    const wall = { box: box(0, -10 * T, RUN, 9.7 * T), kind: "wall" as const, ring };
    const got = placeHeadroomLabels([{ ...line(0, RUN), up: -1 }], page([ROOM], [wall]), PLENTY).answers[0]!;
    if (!("prim" in got)) throw new Error(JSON.stringify(got));
    expect(got.leader).toBeUndefined();
    expect(share(inkRect(got.prim), ring)).toBe(false);
    // Over the wall's box but beside the wall there is no floor: a leader may not go there for the next room.
    const [low, high] = [rect(0, -T, RUN, 2 * T), rect(0, -10 * T, RUN, 7 * T)];
    const thin = { x: 0.95 * RUN, y: -3 * T };
    const post = [thin, { x: RUN, y: -T }, { x: RUN, y: -0.8 * T }, { x: thin.x, y: thin.y + 0.2 * T }];
    const between = { box: box(0, -3 * T, RUN, 2.2 * T), kind: "wall" as const, ring: post };
    const shut = placeHeadroomLabels([line(0, RUN)], page([low, high], [between]), PLENTY).answers[0]!;
    if ("prim" in shut) expect(shut.leader![0]!.x).toBeGreaterThan(0.95 * RUN);
    else expect(shut).toEqual({ miss: "no-space" });
  });

  it("the side with headroom is kept, on a leader too", () => {
    for (const up of [1, -1] as const)
      for (const boxes of [[], [{ box: box(0, -3 * T, RUN, 6 * T), kind: "symbol" as const }]]) {
        const got = placeHeadroomLabels([{ ...line(0, RUN), up }], page([ROOM], boxes), PLENTY).answers[0]!;
        if (!("prim" in got)) throw new Error(JSON.stringify(got));
        expect(Math.sign(got.prim.at.y)).toBe(up);
      }
  });
});

/** The length of the overlap of `p` and `q`. */
const common = (p: readonly number[], q: readonly number[]): number =>
  Math.max(0, Math.min(p[1]!, q[1]!) - Math.max(p[0]!, q[0]!));

suite("a line broken at a text (RM9.588, reported by SunboX on #1370)", () => {
  const guest = (body = "") => `plan "Label over the gap" {
  units mm
  north up
  level 1 "Attic room" height 2750 clear 2400 {
    wall id=ring exterior thickness 400 { (0,0) (5000,0) (5000,2900) (0,2900) close }
    room id=guest at (0,0) size 5000x2900 label "Guest room" uses bedroom
    window id=w at (0,1400) width 1000
    door id=d at (4100,0) width 900
${body}    roof overhang 400 wall ring rise up pitch 37 eaves 1250 ceiling 1000 flat 2400
  }
}
`;
  const ENDS = `    furniture bed at (300,1200) size 1400x1500 in guest
    furniture desk at (3300,1200) size 1400x1200 in guest
`;
  const HIP = `plan "Hip" {
  units mm
  wall id=ring exterior thickness 400 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=guest at (0,0) size 6000x5000 label "Guest room" at (1400,2500) uses bedroom
  roof overhang 400 wall ring edges eave eave eave eave pitch 37 eaves 1000 ceiling 900
}
`;
  /** Points along each label beside its line, each looked for on a drawn stroke; and where each leader starts. */
  function standing(scene: Scene): { beside: number[]; led: number[] } {
    const drawn = strokes(scene, "extraThin");
    const off = (p: P): number =>
      Math.min(
        ...drawn.map(({ a, b }) => {
          const d = { x: b.x - a.x, y: b.y - a.y };
          const t = ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / (d.x * d.x + d.y * d.y);
          const k = Math.min(1, Math.max(0, t));
          return Math.hypot(p.x - a.x - d.x * k, p.y - a.y - d.y * k);
        }),
      );
    const dots = own(scene).flatMap((n) => (n.prim.t === "circle" ? [n.prim.center] : []));
    const nodes = own(scene);
    const beside = nodes.flatMap(({ prim: t }, i) => {
      if (t.t !== "text" || nodes[i + 1]?.lineWeight === "thin") return [];
      const [p, q, r, s] = inkRect(t);
      const [from, to] = [mid(p!, s!), mid(q!, r!)];
      const at = (k: number): P => ({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k });
      return [
        Array.from({ length: 200 }, (_, k) => off(at((k + 0.5) / 200))).filter((d) => d < 1.25 * t.size).length / 200,
      ];
    });
    return { beside, led: dots.map(off) };
  }
  const mid = (p: P, q: P): P => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });

  it("the reporter's room: the label stands at the end of the line, not over its room's name", () => {
    const [only] = pagesOf(guest());
    const pieces = strokes(only!.scene, "extraThin");
    expect(pieces).toHaveLength(2);
    const [label, ...more] = labels(only!.scene);
    expect(more).toEqual([]);
    expect(standing(only!.scene)).toEqual({ beside: [1], led: [] });
    expect(label!.at.x).toBeLessThan(pieces[0]!.b.x);
    expect(collisions(only!)).toEqual([]);
    expect(bare(guest())).toEqual([]);
  });

  it.each([
    ["a name narrower than the label", 'label "1"'],
    ["a one-character name", 'label "厅"'],
    ["a name off the middle, where half of a label would still fit", 'label "Guest room" at (3100,1450)'],
  ])("%s: the label has its whole length beside drawn line", (_, name) => {
    const src = guest().replace('label "Guest room"', name);
    expect(src).not.toBe(guest());
    const [only] = pagesOf(src);
    expect(strokes(only!.scene, "extraThin").length).toBeGreaterThan(1);
    expect(standing(only!.scene)).toEqual({ beside: [1], led: [] });
    expect(collisions(only!)).toEqual([]);
  });

  it("furniture at both ends: a leader, from a drawn piece", () => {
    const [only] = pagesOf(guest(ENDS));
    const { beside, led } = standing(only!.scene);
    expect(beside).toEqual([]);
    expect(led).toHaveLength(1);
    expect(led[0]).toBeLessThan(0.01);
    expect(collisions(only!)).toEqual([]);
  });

  it("turned and mirrored, under one plane and under a hip: half of every label has its line", () => {
    let broken = 0;
    for (const src of [guest(), guest(ENDS), HIP]) {
      const body = src.includes("  level 1")
        ? src.slice(src.indexOf("    wall id=ring"), src.lastIndexOf("  }\n}"))
        : src.slice(src.indexOf("  wall id=ring"), src.lastIndexOf("}"));
      const world = { world: makeVirtualWorld({ "m.arch": `plan "M" {\n  units mm\n${body}}\n` }) };
      for (const rotate of ["", " rotate 90", " rotate 180", " rotate 270"])
        for (const mirror of ["", " mirror x"]) {
          const placed = `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300,-700)${rotate}${mirror}\n}\n`;
          const [only] = pagesOf(placed, {}, world);
          const lines = facts(placed, world)[0]!;
          const { beside, led } = standing(only!.scene);
          expect(beside.length + led.length, rotate + mirror).toBe(lines.length);
          if (strokes(only!.scene, "extraThin").length > lines.length) broken++;
          for (const part of beside) expect(part, rotate + mirror).toBeGreaterThanOrEqual(0.49);
          for (const d of led) expect(d, rotate + mirror).toBeLessThan(0.01);
          expect(collisions(only!), rotate + mirror).toEqual([]);
        }
    }
    expect(broken).toBeGreaterThanOrEqual(16);
  }, 30_000);

  it("a line drawn whole keeps its places, to the coordinate", () => {
    // Read off the drawing of the version before this rule.
    const gable = readFileSync(join(ROOT, "test/fixtures/roof-planes/gable-room.arch"), "utf8");
    expect(labels(pagesOf(gable)[0]!.scene).map((l) => [l.value, l.at.x, l.at.y])).toEqual([
      ["1.00 m", 677.6, 2000],
      ["1.00 m", 5677.6, 2000],
      ["2.00 m", 1677.6, 2000],
      ["2.00 m", 4677.6, 2000],
    ]);
  });

  // ---- the placer alone, on pieces of a line at any angle
  const RUN = 40 * T;
  const CLEAR = 0.5 * T;
  /** A line `RUN` long at `deg` degrees, drawn in `pieces` alone, with symbols on one side or both. */
  function slanted(deg: number, pieces: [number, number][], taken: [number, number, -1 | 0 | 1][], reads = PLENTY) {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    const at = (u: number, v: number): P => ({ x: u * c - v * s, y: u * s + v * c });
    const quad = (u0: number, u1: number, v0: number, v1: number): P[] => [
      at(u0, v0),
      at(u1, v0),
      at(u1, v1),
      at(u0, v1),
    ];
    const drawn = pieces.map(([u, v]): [P, P] => [at(u, 0), at(v, 0)]);
    const l: LabelledLine = { a: at(0, 0), b: at(RUN, 0), value: "2.00 m", room: 0, drawn };
    const boxes: LabelPage["boxes"] = taken.map(([u, v, side]) => {
      const ring = quad(u, v, side > 0 ? 0.1 * T : -3 * T, side < 0 ? -0.1 * T : 3 * T);
      return { box: extent(ring), kind: "symbol", ...(deg % 90 ? { ring } : {}) };
    });
    const run = placeHeadroomLabels([l], page([quad(-T, RUN + T, -12 * T, 12 * T)], boxes), reads);
    const back = (p: P): [number, number] => [p.x * c + p.y * s, p.y * c - p.x * s];
    return { answer: run.answers[0]!, spent: run.spent, back };
  }

  it("against a slow walk along the line, at any angle: never over a gap, and no place missed", () => {
    let seed = 588;
    const next = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return (seed / 2147483648) * n;
    };
    const seen = { beside: 0, led: 0, half: 0, partial: 0, whole: 0 };
    for (let n = 0; n < 400; n++) {
      const cuts = Array.from({ length: 2 * (1 + Math.floor(next(4))) }, () => next(RUN)).sort((p, q) => p - q);
      // In every other plan no piece is as long as the label: half of it is the most some have.
      const most = n % 2 ? 0.9 * INK : RUN;
      const pieces = cuts.flatMap((p, k): [number, number][] => (k % 2 ? [] : [[p, Math.min(cuts[k + 1]!, p + most)]]));
      const taken = Array.from({ length: Math.floor(next(5)) }, (): [number, number, -1 | 0 | 1] => {
        const from = next(RUN);
        return [from, from + next(14 * T), n % 3 ? 0 : next(2) < 1 ? -1 : 1];
      });
      const deg = [0, 90, 180, 270, 33, 125, -71][n % 7]!;
      const { answer, back } = slanted(deg, pieces, taken);
      if (!("prim" in answer)) throw new Error(`${n} ${JSON.stringify(answer)}`);
      const drawn = (u: number): number => pieces.reduce((sum, p) => sum + common(p, [u - INK / 2, u + INK / 2]), 0);
      const free = (u: number, side: 1 | -1): boolean =>
        taken.every(([p, q, s]) => s === -side || u + INK / 2 + CLEAR < p || u - INK / 2 - CLEAR > q);
      if (answer.leader) {
        seen.led++;
        const [u, v] = back(answer.leader[0]!);
        expect(Math.abs(v)).toBeLessThan(1e-6);
        expect(
          pieces.some(([p, q]) => u >= p - 1e-6 && u <= q + 1e-6),
          `${n} at ${u}`,
        ).toBe(true);
        for (let u = CLEAR + INK / 2; u <= RUN - CLEAR - INK / 2; u += T / 20)
          for (const side of [1, -1] as const)
            expect(drawn(u) > INK / 2 + 0.01 && free(u, side), `${n}: free at ${u}`).toBe(false);
      } else {
        seen.beside++;
        const part = drawn(back(answer.prim.at)[0]);
        if (part < 0.51 * INK) seen.half++;
        // Less than the whole length only where no place has the whole of it.
        if (part < INK - 0.01) {
          seen.partial++;
          for (let u = CLEAR + INK / 2; u <= RUN - CLEAR - INK / 2; u += T / 20)
            for (const side of [1, -1] as const)
              expect(drawn(u) > INK - 1e-6 && free(u, side), `${n}: whole at ${u}`).toBe(false);
        } else seen.whole++;
        expect(part, `${n}`).toBeGreaterThanOrEqual(INK / 2 - 0.01);
      }
    }
    // Both kinds, and labels that stand at the very limit.
    expect(seen.beside).toBeGreaterThan(150);
    expect(seen.led).toBeGreaterThan(20);
    expect(seen.half).toBeGreaterThan(10);
    expect(seen.partial).toBeGreaterThan(20);
    expect(seen.whole).toBeGreaterThan(100);
  }, 60_000);

  it("drawn only between the points a leader may start from: it starts at the middle of the longest piece", () => {
    const step = (0.95 * RUN) / 12;
    const from = RUN / 2 + 0.3 * step;
    const pieces: [number, number][] = [
      [from, from + 0.2 * step],
      [from + step, from + 1.4 * step],
    ];
    const { answer, back } = slanted(33, pieces, []);
    if (!("prim" in answer) || !answer.leader) throw new Error(JSON.stringify(answer));
    expect(back(answer.leader[0]!)[0]).toBeCloseTo(from + 1.2 * step, 6);
  });

  it("one piece that is all of the line answers as the line without pieces does", () => {
    for (const taken of [[], [[10 * T, 30 * T, 0]], [[0, RUN, 0]]] as [number, number, 0][][]) {
      const { answer } = slanted(0, [[0, RUN]], taken);
      const boxes: LabelPage["boxes"] = taken.map(([u, v]) => ({ box: box(u, -3 * T, v - u, 6 * T), kind: "symbol" }));
      const whole = placeHeadroomLabels([line(0, RUN)], page([rect(-T, -12 * T, RUN + 2 * T, 24 * T)], boxes), PLENTY)
        .answers[0]!;
      if (!("prim" in answer && "prim" in whole)) throw new Error("no place");
      expect(answer.prim).toEqual(whole.prim);
      expect(answer.leader).toEqual(whole.leader);
    }
  });

  it("a name that leaves its line no label: moved as the hint says, the line has one", () => {
    const named = (label: string) => `plan "Wide" {
  units mm
  wall id=ring exterior thickness 400 { (0,0) (1800,0) (1800,2900) (0,2900) close }
  room id=guest at (0,0) size 1800x2900 ${label} uses bedroom
  furniture bed at (210,210) size 1380x990 in guest
  furniture desk at (210,1450) size 1380x1240 in guest
  roof overhang 400 wall ring rise up pitch 37 eaves 1250 ceiling 1000 flat 2400
}
`;
    const name = 'label "Guest bedroom two"';
    expect(bare(named(`${name} at (900,1373)`))).toHaveLength(1);
    const moved = named(`${name} at (900,2300)`);
    expect(bare(moved)).toEqual([]);
    expect(labels(pagesOf(moved)[0]!.scene)).toHaveLength(1);
  });

  it("nowhere to stand: the reason is given as for any line", () => {
    const boxes: LabelPage["boxes"] = [{ box: box(0, -10 * T, RUN, 20 * T), kind: "text" }];
    const l = {
      ...line(0, RUN),
      drawn: [
        [
          { x: 0, y: 0 },
          { x: T, y: 0 },
        ],
      ] as [P, P][],
    };
    const got = placeHeadroomLabels([l], page([rect(0, -10 * T, RUN, 20 * T)], boxes), PLENTY).answers[0];
    expect(got).toEqual({ miss: "no-space" });
  });

  it("the pieces are paid for before they are read", () => {
    const many = Array.from({ length: 1000 }, (_, k): [number, number] => [
      (k * RUN) / 1000,
      ((k + 0.25) * RUN) / 1000,
    ]);
    // Read without paying, so few reads would place it.
    expect(slanted(0, many, [], 20_000).answer).toEqual({ miss: "budget" });
    for (const reads of [100, 10_000, 100_000, PLENTY]) {
      const { spent, answer } = slanted(0, many, [], reads);
      expect(spent).toBeLessThanOrEqual(reads);
      expect(answer).toHaveProperty(reads === PLENTY ? "leader" : "miss");
    }
    expect(slanted(0, many, [], PLENTY).spent).toBeGreaterThan(many.length * 4);
  });
});

suite("why there is no label", () => {
  const RING = rect(0, -10 * T, 40 * T, 20 * T);
  it("tells a line without a length, a full page, spent reads and a spent drawing budget apart", () => {
    const at = (l: LabelledLine, boxes: LabelPage["boxes"], reads: number, ink = true) =>
      placeHeadroomLabels([l], page([RING], boxes), reads, () => ink).answers[0];
    const flat = line(0, 40 * T);
    expect(at({ ...flat, b: flat.a }, [], PLENTY)).toEqual({ miss: "invalid" });
    expect(at({ ...flat, b: { x: Number.NaN, y: 0 } }, [], PLENTY)).toEqual({ miss: "invalid" });
    expect(at(flat, [{ box: box(0, -10 * T, 40 * T, 20 * T), kind: "text" }], PLENTY)).toEqual({ miss: "no-space" });
    expect(at(flat, [], 10)).toEqual({ miss: "budget" });
    const across = [{ box: box(0, -3 * T, 40 * T, 6 * T), kind: "symbol" as const }];
    expect(at(flat, across, PLENTY, false)).toEqual({ miss: "strokes" });
    expect(at(flat, across, PLENTY)).toHaveProperty("leader");
  });

  it("the last test reads the page again: a place no longer free is refused, and says so", () => {
    // The obstacle's box covers the page while it is filed (three reads), stands aside at every test, and covers the
    // page again at the very last read, which is the last test's.
    const answerWhen = (last: number) => {
      let reads = 0;
      const shy: Box = {
        get minX() {
          reads++;
          return reads <= 3 || reads >= last ? 0 : 39.9 * T;
        },
        minY: -9 * T,
        maxX: 40 * T,
        maxY: 9 * T,
      };
      const run = placeHeadroomLabels([line(0, 40 * T)], page([RING], [{ box: shy, kind: "text" }]), PLENTY);
      return { answer: run.answers[0], reads };
    };
    const calm = answerWhen(Infinity);
    expect(calm.answer).toHaveProperty("prim");
    expect(calm.reads).toBeGreaterThan(4);
    expect(answerWhen(calm.reads).answer).toEqual({ miss: "recheck" });
  });

  it("under any allowance the reads stay within it, and each label is placed or given its reason", () => {
    const lines = Array.from({ length: 12 }, (_, k) => line((k - 6) * 1.5 * T, 40 * T));
    const boxes: LabelPage["boxes"] = [{ box: box(5 * T, -9 * T, 20 * T, 18 * T), kind: "symbol" }];
    let some = 0;
    for (const reads of [0, ...Array.from({ length: 36 }, (_, k) => Math.round(100 * 1.3 ** k)), PLENTY]) {
      const { answers, spent } = placeHeadroomLabels(lines, page([RING], boxes), reads);
      expect(spent).toBeLessThanOrEqual(reads);
      expect(answers).toHaveLength(12);
      const placed = answers.flatMap((a) => ("prim" in a ? [textBox(a.prim, INK).box] : []));
      if (placed.length > 0 && answers.some((a) => "miss" in a && a.miss === "budget")) some++;
      placed.forEach((p, i) => {
        for (const q of placed.slice(i + 1)) expect(overlap(p, q)).toBe(false);
      });
    }
    expect(some).toBeGreaterThan(0);
  });
});

suite("the warning", () => {
  /** A steep gable: each 1.00 m line has the wall on one side and the 2.00 m line on the other, and no room beyond. */
  const STEEP = `plan "Steep" {
  units mm
  level 1 "Attic floor" {
    wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
    room id=attic at (-100,-100) size 6200x4200 label "Attic" uses bedroom
    roof overhang 500 ridge y pitch 80 eaves 600 ceiling 500
  }
  level 2 "Loft" { }
}
`;

  it("names the room, the heights and the reason once, points at the room, and only with the option", () => {
    const got = bare(STEEP);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ severity: "warning", level: 1 });
    expect(got[0]!.message).toBe(
      '2 headroom lines (1.00 m) in room "Attic" on level 1 are drawn without their labels: no clear place was found beside them or on a leader',
    );
    expect(STEEP.slice(got[0]!.span!.start, got[0]!.span!.end)).toContain("room id=attic");
    expect(got[0]!.hints![0]).toBe("The room is `attic`.");
    expect(got[0]!.hints![1]).toContain('move the room\'s name off it with `label "…" at (x,y)`');
    expect(compile(STEEP, { noCache: true }).diagnostics.some((d) => d.code === "W_HEADROOM_NOT_DRAWN")).toBe(false);
    // Each line without a label is counted by it: none is left out in silence.
    const { scene } = pagesOf(STEEP)[0]!;
    expect(labels(scene).length + 2).toBe(facts(STEEP)[0]!.length);
  });

  /** The overlay on the storey `src` ends with, beside `others` more storeys, and what it says. */
  const beside = (src: string, others: number, bareStoreys: boolean, units = 100, pad = 0) => {
    const { ir } = resolvePlan(src).levels[1]!;
    const scene = compile(src, { noCache: true }).pages![1]!.scene;
    const said: { message: string; code?: string }[] = [];
    const more = Array.from({ length: others }, () => ({ ir: bareStoreys ? { ...ir, elements: [] } : ir, level: 2 }));
    const copy = { ...scene, nodes: [...scene.nodes, ...Array<Scene["nodes"][number]>(pad).fill(scene.nodes[0]!)] };
    headroomLayer([{ ir, level: 2 }, ...more], undefined).draw!(0, copy, undefined, { units }, (d) => said.push(d));
    return { copy, said };
  };

  it("names every room with such a line, not the first alone", () => {
    const two = STEEP.replace(
      'room id=attic at (-100,-100) size 6200x4200 label "Attic" uses bedroom',
      'room id=attic at (-100,-100) size 6200x2100 label "Attic"\n    room id=store at (-100,2000) size 6200x2100 label "Store"',
    );
    expect(bare(two).map((d) => /in room "(\w+)"/.exec(d.message)?.[1])).toEqual(["Attic", "Store"]);
    const { missing, named } = tally(two, 0);
    expect(missing).toBeGreaterThan(0);
    expect(named).toBe(missing);
  });

  it("the reads are shared by the storeys that have lines: any number without one takes none", () => {
    const [alone, many] = [beside(PACKED, 0, true), beside(PACKED, 1999, true)];
    expect(labels(many.copy)).toHaveLength(6);
    expect(own(many.copy)).toEqual(own(alone.copy));
    expect(many.said).toEqual([]);
  });

  it("no primitive left for a leader: named so", () => {
    const { copy, said } = beside(PACKED, 0, true, 0);
    expect(labels(copy)).toHaveLength(5);
    expect(said.map((d) => d.message)).toEqual([
      'The 2.00 m headroom line in room "Study" is drawn without its label: a label off its line needs a leader, and the plan is at the most primitives a drawing may hold',
    ]);
  });

  it("past the reads it names the storey once, in the words of W_LABEL_LIMIT", () => {
    // A quarter of the reads each, and more on the page than that.
    const { copy, said } = beside(FURNISHED, 3, false, 100, MAX_HEADROOM_LABEL_WORK / 4);
    expect(labels(copy)).toEqual([]);
    expect(strokes(copy, "extraThin").length).toBeGreaterThanOrEqual(6);
    expect(said.map((d) => [d.code, d.message])).toEqual([
      [
        "W_HEADROOM_NOT_DRAWN",
        `Labelling the headroom lines of level 2 clear of what is drawn takes more than ${MAX_HEADROOM_LABEL_WORK / 4} reads, the most one storey of this plan may take; 6 of 6 lines are drawn without a label. Draw fewer rooms on the storey, or split it`,
      ],
    ]);
  });
});
