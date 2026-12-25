/**
 * Stairs in the 3D preview (card X3; in their parts since product-roadmap card RM8.6): from the
 * core's own stair geometry, never from a bounding box. Checked against the core directly
 * (`resolvePlan`'s `RStair`, `entryEdges`, `treadCount`), not against the adapter that read them:
 * every stair of the corpus is closed and wound outward in whole micrometres; its treads, landings
 * and stringers cover exactly its flight bands and landings; it climbs `Σ (treads + 1)` equal risers
 * to the floor above, a tread board under each riser top; its treads stand on the drawing's tread
 * lines, less their nosing; its treads and stringers are their own mirror image across each
 * flight's centreline; it is built once per climb; and its balustrade stands on the edges the probe
 * finds open, mirrored with the plan.
 */
import { compile, entryEdges, lint, type RStair, resolvePlan, treadCount } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import {
  adaptPlan,
  buildMesh,
  type MeshNode,
  type Scene3D,
  STAIR_DETAIL,
  stairDetail,
  stairRisers,
  stairSolid,
  validateScene3D,
} from "../src/index.js";
import type { Pt, StairFlight, StairLanding } from "../src/scene3d/types.js";
import { stairParts } from "../src/mesh/stair.js";
import { openEdges, signedVolume } from "../src/node.js";
import { EXAMPLES_LIST, WORLD } from "./corpus.js";

const MM = 1000;
const FINISH = 5 * MM;

function adapted(source: string) {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r;
}

/** The examples that place a stair (outside comments), read from the corpus, never listed by hand. */
const STAIRED = EXAMPLES_LIST.filter(([, s]) => /^\s*stair\b/m.test(s));

/** The core's stairs per storey (lowest first), with each storey's elevation and height (mm). */
function coreStoreys(source: string) {
  const res = resolvePlan(source, { world: WORLD });
  const irs = res.levels.length > 0 ? res.levels.map((l) => l.ir) : res.ir ? [res.ir] : [];
  return irs.map((ir) => ({
    elevation: ir.elevation,
    storeyHeight: ir.storeyHeight,
    stairs: ir.elements.filter((e): e is RStair => e.kind === "stair"),
  }));
}

/** A straight run of the core: its rectangle (mm), the edge a climb starts from and its tread count. */
interface Run {
  x: number;
  y: number;
  w: number;
  h: number;
  foot: "top" | "bottom" | "left" | "right";
  n: number;
}
const opposite = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;
function runsOf(s: RStair): Run[] {
  // A turning stair's flights carry their tails; a straight stair's is the core's `entryEdges`.
  const tails: Array<{ at: { x: number; y: number }; size: { w: number; h: number }; tail: Run["foot"] }> =
    s.flights ?? [{ at: s.at, size: s.size, tail: entryEdges(s)[0] as Run["foot"] }];
  return tails.map((f) => {
    const foot = s.dir === "up" ? f.tail : opposite[f.tail];
    const alongY = f.tail === "top" || f.tail === "bottom";
    return { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h, foot, n: treadCount(alongY ? f.size.h : f.size.w) };
  });
}
const alongY = (r: Run): boolean => r.foot === "top" || r.foot === "bottom";

/** A run's flight band (µm), the stair's width centred across the run, as the drawing centres it. */
function band(r: Run, width: number): [number, number, number, number] {
  if (alongY(r)) {
    const x0 = r.x + (r.w - width) / 2;
    return [x0 * MM, r.y * MM, (x0 + width) * MM, (r.y + r.h) * MM];
  }
  const y0 = r.y + (r.h - width) / 2;
  return [r.x * MM, y0 * MM, (r.x + r.w) * MM, (y0 + width) * MM];
}

/** [minX, minY, minZ, maxX, maxY, maxZ] over shells (µm, glTF axes: X plan x, Y up, Z plan y). */
function extent(shells: MeshNode["shells"]): [number, number, number, number, number, number] {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const s of shells)
    s.positions.forEach((p, i) => {
      lo[i % 3] = Math.min(lo[i % 3] as number, p);
      hi[i % 3] = Math.max(hi[i % 3] as number, p);
    });
  return [lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]] as [number, number, number, number, number, number];
}

const corpus = STAIRED.map(([n, src]) => {
  const r = adapted(src);
  return { n, src, scene: r.scene, mesh: buildMesh(r.scene), core: coreStoreys(src) };
});
/** Each stair's own node (its treads and landings), one per climb. */
const stairNodes = (m: { nodes: MeshNode[] }): MeshNode[] =>
  m.nodes.filter((x) => x.kind === "stair" && x.part === undefined);
/** A stair's node and its parts (stringers, rail), by the stair's key. */
const partsOf = (m: { nodes: MeshNode[] }, key: string, part: string): MeshNode | undefined =>
  m.nodes.find((x) => x.key === `${key}:${part}`);

describe("stairs on the shipped corpus", () => {
  it("the corpus holds straight and turning stairs on one and several storeys", () => {
    expect(corpus.map((c) => c.n)).toEqual(
      expect.arrayContaining(["turning-stair.arch", "two-storey.arch", "library.arch"]),
    );
    expect(corpus.some((c) => c.core.some((l) => l.stairs.some((s) => s.flights)))).toBe(true);
  });

  it("builds each climb once: every `dir up` stair, never the `dir down` stop above it", () => {
    for (const c of corpus) {
      const expected = c.core.flatMap((l, i) =>
        l.stairs.filter((s) => s.dir === "up").map((s) => `L${c.scene.levels[i]?.level}/stair:${s.id}`),
      );
      expect(
        stairNodes(c.mesh).map((x) => x.key),
        c.n,
      ).toEqual(expected.sort());
    }
  });

  it("every stair shell is closed, wound outward, in whole micrometres, with no NaN", () => {
    for (const c of corpus)
      for (const node of c.mesh.nodes.filter((x) => x.kind === "stair")) {
        expect(node.shells.length, node.key).toBeGreaterThan(0);
        for (const s of node.shells) {
          expect(openEdges(s), node.key).toBe(0);
          expect(signedVolume(s), node.key).toBeGreaterThan(0);
          expect(
            s.positions.every((p) => Number.isInteger(p)),
            node.key,
          ).toBe(true);
        }
      }
  });

  it("covers exactly the core's flight bands and landings with its treads, landings and stringers, floor to floor", () => {
    for (const c of corpus) {
      c.core.forEach((l, i) => {
        const lv = c.scene.levels[i] as Scene3D["levels"][number];
        const above = c.core[i + 1];
        for (const s of l.stairs.filter((t) => t.dir === "up")) {
          const node = stairNodes(c.mesh).find((x) => x.key === `L${lv.level}/stair:${s.id}`) as MeshNode;
          const runs = runsOf(s);
          const rects = [
            ...runs.map((r) => band(r, s.width)),
            ...(s.landings ?? []).map((p) => [
              p.at.x * MM,
              p.at.y * MM,
              (p.at.x + p.size.w) * MM,
              (p.at.y + p.size.h) * MM,
            ]),
          ];
          const rise = ((above ? above.elevation : l.elevation + l.storeyHeight) - l.elevation) * MM;
          const R = runs.reduce((k, r) => k + r.n + 1, 0);
          const z0 = l.elevation * MM + FINISH;
          const stringers = partsOf(c.mesh, node.key, "stringer") as MeshNode;
          const [x0, y0, z0p, x1, y1, z1p] = extent([...node.shells, ...stringers.shells]);
          expect([x0, z0p, x1, z1p], `${c.n} ${s.id}`).toEqual([
            Math.min(...rects.map((r) => r[0] as number)),
            Math.min(...rects.map((r) => r[1] as number)),
            Math.max(...rects.map((r) => r[2] as number)),
            Math.max(...rects.map((r) => r[3] as number)),
          ]);
          // The stringers stand on the floor and reach the floor above; the top tread is a riser short.
          expect([y0, y1], `${c.n} ${s.id}`).toEqual([z0, z0 + rise]);
          expect(extent(node.shells)[4], `${c.n} ${s.id}`).toBe(z0 + Math.round((rise * (R - 1)) / R));
          expect(node.extras.risers, `${c.n} ${s.id}`).toBe(R);
          // A tread for each tread line and a box for each landing; two stringers a flight.
          expect(node.shells.length).toBe(runs.reduce((k, r) => k + r.n, 0) + (s.landings?.length ?? 0));
          expect(stringers.shells.length).toBe(2 * runs.length);
        }
      });
    }
  });

  it("climbs Σ (treads + 1) equal risers: every tread top a riser top, the floor above one more", () => {
    for (const c of corpus) {
      c.core.forEach((l, i) => {
        const lv = c.scene.levels[i] as Scene3D["levels"][number];
        const above = c.core[i + 1];
        for (const s of l.stairs.filter((t) => t.dir === "up")) {
          const node = stairNodes(c.mesh).find((x) => x.key === `L${lv.level}/stair:${s.id}`) as MeshNode;
          const R = runsOf(s).reduce((k, r) => k + r.n + 1, 0);
          const rise = ((above ? above.elevation : l.elevation + l.storeyHeight) - l.elevation) * MM;
          const z0 = l.elevation * MM + FINISH;
          // Each tread's top, and each landing's, is a riser top; a tread is a board under it.
          const T = STAIR_DETAIL.tread(rise / R / MM) * MM;
          const B = STAIR_DETAIL.below(rise / R / MM) * MM;
          const topsOf = node.shells.map((sh) => extent([sh])[4]);
          const tops = Array.from({ length: R - 1 }, (_, k) => z0 + Math.round((rise * (k + 1)) / R));
          expect(
            [...topsOf].sort((a, b) => a - b),
            `${c.n} ${s.id}`,
          ).toEqual(tops);
          // Each level landing is one slab, exactly `[max(z0, top - B), top]` under the riser top it
          // stands at (#1582). A winder slab spans at least one riser. Flight treads are boards.
          const runs = runsOf(s);
          const box = (p: { at: { x: number; y: number }; size: { w: number; h: number } }) =>
            [p.at.x * MM, p.at.y * MM, (p.at.x + p.size.w) * MM, (p.at.y + p.size.h) * MM] as const;
          const level: Array<{ box: readonly number[]; top: number }> = [];
          const winders: Array<readonly number[]> = [];
          let climbed = 0;
          runs.forEach((r, i) => {
            climbed += r.n + 1;
            const L = s.landings?.[i];
            if (!L || i >= runs.length - 1) return;
            if (L.winders) {
              winders.push(box(L));
              climbed += L.winders - 1;
            } else level.push({ box: box(L), top: z0 + Math.round((rise * climbed) / R) });
          });
          const inside = (sh: MeshNode["shells"][number], b: readonly number[]) => {
            const [x0, , y0, x1, , y1] = extent([sh]);
            return x0 >= (b[0] as number) && y0 >= (b[1] as number) && x1 <= (b[2] as number) && y1 <= (b[3] as number);
          };
          for (const L of level) {
            const on = node.shells.filter((sh) => {
              const [x0, , y0, x1, , y1] = extent([sh]);
              return [x0, y0, x1, y1].every((v, k) => v === L.box[k]);
            });
            expect(
              on.map((sh) => [extent([sh])[1], extent([sh])[4]]),
              `${c.n} ${s.id}: a level landing is a slab ${B / MM} mm deep, never below the floor`,
            ).toEqual([[Math.max(z0, L.top - B), L.top]]);
          }
          for (const sh of node.shells) {
            if (level.some((L) => inside(sh, L.box))) continue;
            const [, lo, , , hi] = extent([sh]);
            const winder = winders.some((b) => inside(sh, b));
            const bottom = winder ? Math.max(z0, hi - Math.max(B, Math.ceil(rise / R))) : hi - T;
            expect(lo, `${c.n} ${s.id}: ${winder ? "winder slab" : "tread board"}`).toBe(bottom);
          }
          // The riser that would come next is the floor above, exactly.
          expect(z0 + Math.round((rise * R) / R)).toBe(z0 + rise);
          if (above) expect(z0 + rise).toBe(above.elevation * MM + FINISH);
        }
      });
    }
  });

  it("stands its treads on the drawing's tread lines: each from its line (less the nosing) to the next", () => {
    for (const c of corpus) {
      c.core.forEach((l, i) => {
        const lv = c.scene.levels[i] as Scene3D["levels"][number];
        for (const s of l.stairs.filter((t) => t.dir === "up")) {
          const node = stairNodes(c.mesh).find((x) => x.key === `L${lv.level}/stair:${s.id}`) as MeshNode;
          // Shells in climbing order: flight 1's treads, its landing, flight 2's treads …
          let at = 0;
          runsOf(s).forEach((r, k) => {
            const axis = alongY(r) ? 2 : 0; // glTF Z is plan y
            const start = alongY(r) ? (r.foot === "top" ? r.y : r.y + r.h) : r.foot === "left" ? r.x : r.x + r.w;
            const sign = r.foot === "top" || r.foot === "left" ? 1 : -1;
            const run = (alongY(r) ? r.h : r.w) * MM;
            const line = (t: number): number => start * MM + sign * Math.round((run * t) / r.n);
            const nosing = STAIR_DETAIL.nosing(run / r.n / MM) * MM;
            for (let t = 0; t < r.n; t++) {
              const shell = node.shells[at + t] as MeshNode["shells"][number];
              const e = extent([shell]);
              const front = t === 0 ? line(0) : line(t) - sign * nosing;
              expect([e[axis], e[axis + 3]], `${c.n} ${s.id} flight ${k + 1} tread ${t + 1}`).toEqual(
                [front, line(t + 1)].sort((a, b) => a - b),
              );
            }
            at += r.n + 1;
          });
        }
      });
    }
  });

  it("its treads and landings are their own mirror image across each flight's centreline (no hand)", () => {
    for (const c of corpus)
      for (const node of stairNodes(c.mesh))
        for (const s of node.shells) {
          const [x0, , z0, x1, , z1] = extent([s]);
          // Mirror across the cross axis' centre; the run axis is the shell's other plan axis. A
          // landing box is symmetric both ways, so either reflection may be tested on it.
          const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
          const pts = new Set<string>();
          for (let k = 0; k < s.positions.length; k += 3)
            pts.add(key(s.positions[k] as number, s.positions[k + 1] as number, s.positions[k + 2] as number));
          const mirrorX = [...pts].every((p) => {
            const [x, y, z] = p.split(",").map(Number) as [number, number, number];
            return pts.has(key(x0 + x1 - x, y, z));
          });
          const mirrorZ = [...pts].every((p) => {
            const [x, y, z] = p.split(",").map(Number) as [number, number, number];
            return pts.has(key(x, y, z0 + z1 - z));
          });
          expect(mirrorX || mirrorZ, node.key).toBe(true);
        }
  });
});

describe("the turning stair (examples/turning-stair.arch)", () => {
  const c = corpus.find((x) => x.n === "turning-stair.arch") as (typeof corpus)[number];
  const node = stairNodes(c.mesh)[0] as MeshNode;

  it("climbs 2750 mm on 13 risers: 6 + 5 treads and a head riser per flight, the landing at the 7th", () => {
    // Hand-derived (RM1.2a redrew the first flight, 1530 to 1540 mm): the 1540 mm flight is drawn
    // with round(1540 / 280) = 6 treads, the 1530 mm one with round(1530 / 280) = 5; (6 + 1) + (5 + 1)
    // = 13 risers of 2750 / 13 mm; the landing is the 7th riser, 2750 × 7 / 13 mm over the 5 mm finish.
    expect(node.extras).toMatchObject({ dir: "up", flights: 2, risers: 13, rise_mm: 2750 });
    // Flight 1's six treads, then the landing, then flight 2's five.
    const landing = node.shells[6] as MeshNode["shells"][number];
    const [, , , , top] = extent([landing]);
    expect(top).toBe(5_000 + Math.round((2_750_000 * 7) / 13));
    // A slab as deep as the stringers hang under the nosing line, clamp(1.2 × 2750 / 13, 150, 250) =
    // 250 mm, not a box down to the floor: over it, the next storey's landing would stand in its headroom.
    expect(extent([landing])).toEqual([2_630_000, top - 250_000, 100_000, 3_630_000, top, 1_100_000]);
    // The second flight starts on it: its first tread is the 8th riser, 2750 × 8 / 13 mm up.
    const second = node.shells.slice(7).map((sh) => extent([sh])[4]);
    expect(second).toHaveLength(5);
    expect(second[0]).toBe(5_000 + Math.round((2_750_000 * 8) / 13));
    expect(second.at(-1)).toBe(5_000 + Math.round((2_750_000 * 12) / 13));
  });

  it("a section draws it closed on a 150 mm waist, on the drawn floor (card DS15)", () => {
    // Hand-derived from the plan's own numbers: flight 1 runs 1540 mm from y 2640 to 1100 (x 2630..3630) in 6
    // goings of 1540 / 6 mm, the landing is y 100..1100, flight 2 runs 1530 mm from x 2630 to 1100 in 5 goings; 13
    // risers of 2750 / 13 mm from the drawn floor at 0 (no 5 mm finish: the section draws none).
    const stair = c.scene.levels[0]?.stairs[0] as Scene3D["levels"][number]["stairs"][number];
    const r = (k: number) => Math.round((2_750_000 * k) / 13);
    const parts = stairParts(stair, 0, 2_750_000, "L1/stair:s");
    expect(parts).toHaveLength(6 + 1 + 1 + 5);
    expect(parts.every((p) => p.foot.stair === "L1/stair:s")).toBe(true);
    const box = (ring: readonly Pt[]) => {
      const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    };
    // Flight 1: tread t closed from the floor to the (t + 1)th riser top, over a soffit 150 mm under the inner
    // corners, measured upright: -150 mm at the flight's foot, the 6th riser top less 150 mm at its head.
    const soffit1 = { kind: "plane", from: [2_630_000, 2_640_000], to: [2_630_000, 1_100_000] };
    for (let t = 0; t < 6; t++) {
      const p = parts[t] as (typeof parts)[number];
      const [y0, y1] = [2_640_000 - Math.round((1_540_000 * (t + 1)) / 6), 2_640_000 - Math.round((1_540_000 * t) / 6)];
      expect([box(p.ring), p.z0, p.z1]).toEqual([[2_630_000, y0, 3_630_000, y1], 0, r(t + 1)]);
      expect(p.foot).toEqual({ ...soffit1, z0: -150_000, z1: r(6) - 150_000, stair: "L1/stair:s" });
    }
    // The landing: the 7th riser top, as thick as the waist, its underside level.
    const landing = parts[6] as (typeof parts)[number];
    expect([box(landing.ring), landing.z0, landing.z1]).toEqual([
      [2_630_000, 100_000, 3_630_000, 1_100_000],
      r(7) - 150_000,
      r(7),
    ]);
    expect([landing.foot.kind, landing.foot.z0, landing.foot.z1]).toEqual(["plane", r(7) - 150_000, r(7) - 150_000]);
    // The fold: flight 1's soffit goes on one going (1540 / 6 mm) under the landing, from the floor up to the
    // landing's underside, and there meets it: one more going climbs one more riser.
    const fold = parts[7] as (typeof parts)[number];
    const going = Math.round(1_540_000 / 6);
    expect([box(fold.ring), fold.z0, fold.z1]).toEqual([
      [2_630_000, 1_100_000 - going, 3_630_000, 1_100_000],
      0,
      r(7) - 150_000,
    ]);
    expect(fold.foot).toBe((parts[0] as (typeof parts)[number]).foot);
    const atFold = -150_000 + ((r(6) - 150_000 + 150_000) * (1_540_000 + going)) / 1_540_000;
    expect(Math.abs(atFold - (r(7) - 150_000))).toBeLessThan(2);
    // Flight 2: five treads, the 8th to the 12th riser tops; the 13th is the floor above.
    const second = parts.slice(8);
    expect(second.map((p) => p.z1)).toEqual([8, 9, 10, 11, 12].map(r));
    expect(second.map((p) => box(p.ring)[0])).toEqual(
      [0, 1, 2, 3, 4].map((t) => 2_630_000 - Math.round((1_530_000 * (t + 1)) / 5)),
    );
    expect(second[0]?.foot).toMatchObject({ kind: "plane", z0: r(7) - 150_000, z1: r(12) - 150_000 });
  });

  it("ledgers what it derived and what it assumed: risers, materials and every part; the old rules gone", () => {
    const rules = c.mesh.assumptions.map((a) => a.rule);
    expect(rules).toEqual(
      expect.arrayContaining([
        "stair-risers-from-treads",
        "stair-material-default",
        "stair-rail-material-default",
        "stair-tread-default",
        "stair-open-riser",
        "stair-stringer-default",
        "stair-landing-slab",
        "stair-balustrade-default",
        "stair-balustrade-side",
        "stair-void-guard-omitted",
      ]),
    );
    // Card RM8.6: the stair is no longer one solid.
    expect(rules).not.toContain("stair-solid-default");
    // What each edge met: the inner (well) side of each flight is open, the outer one a wall; the
    // landing is walled on two sides and meets a flight on the other two.
    expect(
      c.mesh.assumptions.filter((a) => a.rule === "stair-balustrade-side").map((a) => `${a.field}=${a.value}`),
    ).toEqual([
      "side(flight 1, left)=open",
      "side(flight 1, right)=wall",
      "side(flight 2, top)=wall",
      "side(flight 2, bottom)=open",
      "side(landing 1, top)=wall",
      "side(landing 1, right)=wall",
      "side(landing 1, bottom)=flight",
      "side(landing 1, left)=flight",
    ]);
    expect(rules).not.toContain("m1-omits-stairs-outdoor-fences");
    // Card RM8.3 builds outdoor surfaces and fences too, so the narrowed rule is gone as well.
    expect(rules).not.toContain("m1-omits-outdoor-fences");
  });
});

const SHELL = `wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }`;
const room = (id: string) => `room id=${id} at (0,0) size 6000x6000 label "R" uses hall`;
const plan = (l1: string, l2?: string) => `plan "p" { units mm
  level 1 "G" { ${SHELL} ${room("a")} door id=d at (3000,6000) width 900 wall shell swing in ${l1} }
  ${l2 === undefined ? "" : `level 2 "U" { ${SHELL} ${room("b")} void id=well at (1000,1000) size 1000x3000 ${l2} }`}
}`;
const STRAIGHT = (dir: string) => `stair id=st at (1000,1000) size 1000x3000 dir ${dir}`;

describe("which storey builds a stair", () => {
  it("a `dir down` stop with no `dir up` stair below is built from the storey below, once", () => {
    const m = buildMesh(adapted(plan("", STRAIGHT("down"))).scene);
    expect(stairNodes(m).map((x) => [x.key, x.extras.from_storey_above])).toEqual([["L1/stair:st", true]]);
  });

  it("a `dir down` stair on the lowest storey has nothing to climb from: not built, and ledgered", () => {
    const m = buildMesh(adapted(plan(STRAIGHT("down"))).scene);
    expect(stairNodes(m)).toEqual([]);
    expect(m.assumptions.filter((a) => a.kind === "stair").map((a) => [a.id, a.rule])).toEqual([
      ["st", "stair-down-no-storey-below"],
    ]);
  });

  it("a `dir up` stair on the top storey climbs that storey's height, ledgered", () => {
    const m = buildMesh(adapted(plan(STRAIGHT("up"))).scene);
    const node = stairNodes(m)[0] as MeshNode;
    expect(node.extras.rise_mm).toBe(3000);
    expect(m.assumptions.some((a) => a.rule === "stair-rise-storey-height" && a.id === "st")).toBe(true);
  });

  it("a stair narrower than its footprint stands centred in it, its band the stair's width", () => {
    const m = buildMesh(adapted(plan("stair id=st at (1000,1000) size 1600x3000 dir up width 1000", "")).scene);
    const [x0, , , x1] = extent((partsOf(m, "L1/stair:st", "stringer") as MeshNode).shells);
    expect([x0, x1]).toEqual([1_300_000, 2_300_000]);
  });
});

describe("a Scene3D without flights (a core without `treadCount`, or one written before 0.4.0)", () => {
  it("builds no stair and ledgers it, never a guess from the bounding box", () => {
    const scene = adapted(plan(STRAIGHT("up"), "")).scene;
    const old: Scene3D = {
      ...scene,
      levels: scene.levels.map((lv) => ({
        ...lv,
        stairs: lv.stairs.map(({ flights: _f, landings: _l, ...s }) => s),
      })),
    };
    const m = buildMesh(old);
    expect(stairNodes(m)).toEqual([]);
    expect(m.assumptions.some((a) => a.rule === "stair-no-flights" && a.id === "st")).toBe(true);
  });

  it("stairSolid and stairDetail refuse a stair without flights or a rise that is not positive", () => {
    const s = adapted(plan(STRAIGHT("up"))).scene.levels[0]?.stairs[0];
    expect(s && stairSolid({ ...s, flights: undefined }, 0, 3_000_000)).toBeNull();
    expect(s && stairSolid(s, 0, 0)).toBeNull();
    expect(s && stairDetail({ ...s, flights: undefined }, 0, 3_000_000, () => false)).toBeNull();
    expect(s && stairDetail(s, 0, 0, () => false)).toBeNull();
    expect(stairRisers([{ treads: 5 }, { treads: 5 }])).toBe(12);
  });
});

// Card RM8.6, design `visual-language.md` §2.3 and §2.5: the balustrade's edges come from the
// shape (a wall 100 mm past the band, or none), so a reflected plan builds the reflected stair.
describe("the balustrade (card RM8.6)", () => {
  const kit =
    "component k() { wall id=w partition thickness 200 { (0,0) (0,4000) } stair id=s at (100,500) size 1000x3000 dir up }";
  const plain = buildMesh(adapted(`plan "m" { units mm ${kit} place k() as a at (0,0) }`).scene);
  const mirrored = buildMesh(adapted(`plan "m" { units mm ${kit} place k() as a at (3000,0) mirror x }`).scene);
  const sides = (m: typeof plain) =>
    m.assumptions.filter((a) => a.rule === "stair-balustrade-side").map((a) => `${a.field}=${a.value}`);

  it("stands on the open edge only: the flight against the wall has none on that side", () => {
    expect(sides(plain)).toEqual(["side(flight 1, left)=wall", "side(flight 1, right)=open"]);
    const rail = partsOf(plain, "L1/stair:a.s", "rail") as MeshNode;
    // A handrail, a baluster a tread (11) and a newel at each end, all over the right stringer.
    expect(rail.shells.length).toBe(1 + 11 + 2);
    const [x0, , , x1] = extent(rail.shells);
    expect(x0).toBeGreaterThan(1_000_000);
    expect(x1).toBeLessThanOrEqual(1_100_000 + (STAIR_DETAIL.newel(1000) * MM) / 2);
    // The head newel, the highest piece: 100 mm over the handrail, whose top is 900 mm over the
    // nosing line, which reaches the floor above (the 5 mm finish + this storey's 3000 mm) at the head.
    expect(extent(rail.shells)[4]).toBe(5_000 + 3_000_000 + 900_000 + 100_000);
  });

  it("a mirrored plan builds the mirrored stair, part by part (`place … mirror x`)", () => {
    expect(sides(mirrored)).toEqual(["side(flight 1, left)=open", "side(flight 1, right)=wall"]);
    const points = (n: MeshNode | undefined, flip: boolean): string[] =>
      [
        ...new Set(
          (n?.shells ?? []).flatMap((s) =>
            Array.from({ length: s.positions.length / 3 }, (_, k) => {
              const x = s.positions[3 * k] as number;
              return `${flip ? 3_000_000 - x : x},${s.positions[3 * k + 1]},${s.positions[3 * k + 2]}`;
            }),
          ),
        ),
      ].sort();
    for (const key of ["L1/stair:a.s", "L1/stair:a.s:stringer", "L1/stair:a.s:rail"]) {
      const a = plain.nodes.find((n) => n.key === key);
      const b = mirrored.nodes.find((n) => n.key === key);
      expect(points(b, true), key).toEqual(points(a, false));
    }
  });

  // Review M1 on PR #729: a landing's level rail ran across the flights arriving on it, the edge
  // probed once at its middle. A dog-leg (two flights side by side, no well) and a half-turn (a
  // 200 mm well between them), as two storeys so the stair climbs to a floor.
  const turn = (x2: number, w: number) => {
    const s = (dir: string) => `stair id=s dir ${dir} width ${w} {
      flight at (500,1500) size ${w}x2000
      landing at (500,500) size ${x2 + w - 500}x1000
      flight at (${x2},1500) size ${w}x2000
    }`;
    return `plan "turn" { units mm
      level 1 "G" { room id=h at (0,0) size 4000x5000 label "Hall" uses hall walls from rooms exterior 200 partition 100 ${s("up")} }
      level 2 "F" { room id=g at (0,0) size 4000x5000 label "Landing" uses hall walls from rooms exterior 200 partition 100 ${s("down")} }
    }`;
  };
  const levelRailsOverFlights = (scene: Scene3D, m: typeof plain): number => {
    const st = m.nodes.find((n) => n.key === "L1/stair:s:rail") as MeshNode;
    const flights = scene.levels[0]?.stairs[0]?.flights ?? [];
    expect(flights.length).toBe(2);
    let n = 0;
    for (const sh of st.shells) {
      const [x0, y0, z0, x1, y1, z1] = extent([sh]);
      // A level rail: flat top and bottom, 50 mm apart (a sloping rail or a post is neither).
      const level = new Set(sh.positions.filter((_, k) => k % 3 === 1)).size === 2 && y1 - y0 === 50_000;
      if (!level) continue;
      // Inclusive across the edge (RM8.6b S2): a landing rail lies inside its landing, its outer face
      // ON the line a flight starts from, so a strict test there never counted one.
      for (const f of flights)
        if (x0 < f.at[0] + f.size.w && x1 > f.at[0] && z0 <= f.at[1] + f.size.h && z1 >= f.at[1]) n++;
    }
    return n;
  };

  it("a dog-leg's landing has no rail across its flights, and neither flight reads the other's edge as open", () => {
    const scene = adapted(turn(1500, 1000)).scene;
    const m = buildMesh(scene);
    expect(sides(m)).toEqual([
      "side(flight 1, left)=open",
      "side(flight 1, right)=flight",
      "side(flight 2, left)=flight",
      "side(flight 2, right)=open",
      "side(landing 1, top)=open",
      "side(landing 1, right)=open",
      "side(landing 1, bottom)=flight",
      "side(landing 1, left)=open",
    ]);
    expect(levelRailsOverFlights(scene, m)).toBe(0);
  });

  it("a half-turn's landing rails only the well between its flights, and each flight its well side", () => {
    const scene = adapted(turn(1600, 900)).scene;
    const m = buildMesh(scene);
    expect(sides(m)).toEqual([
      "side(flight 1, left)=open",
      "side(flight 1, right)=open",
      "side(flight 2, left)=open",
      "side(flight 2, right)=open",
      "side(landing 1, top)=open",
      "side(landing 1, right)=open",
      "side(landing 1, bottom)=open",
      "side(landing 1, left)=open",
    ]);
    expect(levelRailsOverFlights(scene, m)).toBe(0);
    // The bottom edge's rail is the well's 200 mm alone, less the two newels standing in it.
    const rails = (m.nodes.find((n) => n.key === "L1/stair:s:rail") as MeshNode).shells.map((sh) => extent([sh]));
    const wellRail = rails.filter(
      ([x0, , z0, x1, , z1]) => z0 >= 1_450_000 && z1 <= 1_500_000 && x0 >= 1_400_000 && x1 <= 1_600_000,
    );
    expect(wellRail.length).toBeGreaterThan(0);
    // RM8.6b S2: every level rail on the bottom edge (y 1450–1500) is within the 200 mm well.
    const bottom = rails.filter(([, y0, z0, , y1, z1]) => z0 === 1_450_000 && z1 === 1_500_000 && y1 - y0 === 50_000);
    expect(bottom.length).toBeGreaterThan(0);
    expect(Math.max(...bottom.map(([x0, , , x1]) => x1 - x0))).toBeLessThanOrEqual(200_000);
  });

  // RM8.6b n1: a flight's long edge is taken stretch by stretch, as a landing's: the stretch past
  // the stair's other flight (or a landing) gets no rail, the rest is probed on its own.
  const dogleg = (len2: number) =>
    turn(1500, 1000).replace(/flight at \(1500,1500\) size 1000x2000/g, `flight at (1500,1500) size 1000x${len2}`);
  it("rails the lower flight's edge only where no other flight lies past it, and the upper one's to its head (a dog-leg's flights of two lengths)", () => {
    const short = buildMesh(adapted(dogleg(1000)).scene);
    expect(sides(short).slice(0, 4)).toEqual([
      "side(flight 1, left)=open",
      "side(flight 1, right)=open",
      "side(flight 2, left)=flight",
      "side(flight 2, right)=open",
    ]);
    // The flights meet at x 1500: a solid centred before that line is flight 1's, one past it flight 2's.
    const lowers = ([x0, , , x1]: ReturnType<typeof extent>): boolean => x0 + x1 < 3_000_000;
    // Flight 1's right-hand rail runs only past the shorter flight's end (y 2500–3500).
    const rails = (short.nodes.find((n) => n.key === "L1/stair:s:rail") as MeshNode).shells.map((sh) => extent([sh]));
    // Between the two flights (x 1400–1600) and down past the landing (y > 1500): the flights' pieces.
    const between = rails.filter(([x0, , , x1, , z1]) => x0 >= 1_400_000 && x1 <= 1_600_000 && z1 > 1_500_000);
    expect(between.filter(lowers).length).toBeGreaterThan(0);
    for (const [, , z0] of between.filter(lowers)) expect(z0).toBeGreaterThanOrEqual(2_500_000 - 50_000);
    // The shorter flight's own stand beside it, none past its head.
    const above = between.filter((b) => !lowers(b));
    expect(above.length).toBeGreaterThan(0);
    for (const [, , , , , z1] of above) expect(z1).toBeLessThanOrEqual(2_500_000 + 30_000);
    // Review of PR #732, S1: second flights 1 mm shorter, 10 mm shorter and 1 mm longer than the
    // first leave a stretch shorter than a newel, which counts as covered: no stub of rail, no newel.
    for (const len2 of [1999, 1990, 2001]) {
      const m = buildMesh(adapted(dogleg(len2)).scene);
      expect(sides(m).slice(0, 4), String(len2)).toEqual([
        "side(flight 1, left)=open",
        "side(flight 1, right)=flight",
        "side(flight 2, left)=flight",
        "side(flight 2, right)=open",
      ]);
      const stubs = (m.nodes.find((n) => n.key === "L1/stair:s:rail") as MeshNode).shells
        .map((sh) => extent([sh]))
        .filter(([x0, , , x1, , z1]) => x0 >= 1_400_000 && x1 <= 1_600_000 && z1 > 1_500_000);
      expect(stubs.filter(lowers), String(len2)).toEqual([]);
      // Flight 2, high over flight 1, has its balustrade there from its second tread to its head, and nothing more
      // (card RM9.559): one handrail, a baluster a tread and the one newel, which holds the handrail's end.
      // No void is drawn here: a newel where the rail begins would stand in the slab above, so there is none (RM8.6c).
      const upper = stubs.filter((b) => !lowers(b));
      const plan = upper.map(([x0, , z0, x1, , z1]) => [x1 - x0, z1 - z0]);
      const handrail = upper.filter((_, k) => plan[k]?.[0] === 50_000 && (plan[k]?.[1] as number) > 1_000_000);
      const newel = upper.filter((_, k) => plan[k]?.[0] === 60_000 && plan[k]?.[1] === 60_000);
      const balusters = upper.filter((_, k) => plan[k]?.[0] === 30_000 && plan[k]?.[1] === 30_000);
      expect([handrail.length, balusters.length, newel.length, upper.length], String(len2)).toEqual([1, 6, 1, 8]);
      const [, , , , top, end] = handrail[0] as number[];
      const [, , n0, , post, n1] = newel[0] as number[];
      expect(end as number).toBeGreaterThan(n0 as number);
      expect(end as number).toBeLessThan(n1 as number);
      expect((n0 as number) <= (1_500 + len2) * MM && (n1 as number) >= (1_500 + len2 - 1) * MM, String(len2)).toBe(
        true,
      );
      expect(top as number).toBeLessThan(post as number);
    }
    const long = buildMesh(adapted(dogleg(2400)).scene);
    expect(sides(long).slice(0, 4)).toEqual([
      "side(flight 1, left)=open",
      "side(flight 1, right)=flight",
      "side(flight 2, left)=open",
      "side(flight 2, right)=open",
    ]);
  });

  it("ends a rail part of the way along a flight on a newel (card RM8.6c)", () => {
    const newels = (m: ReturnType<typeof buildMesh>, key: string) =>
      (m.nodes.find((n) => n.key === key) as MeshNode).shells
        .map((sh) => extent([sh]))
        // A newel is 60 mm square; a baluster 30, a handrail longer.
        .filter(([x0, , y0, x1, , y1]) => x1 - x0 === 60_000 && y1 - y0 === 60_000);
    // Past the shorter second flight (y 2500), and past a wall that ends there.
    const dog = newels(buildMesh(adapted(dogleg(1000)).scene), "L1/stair:s:rail");
    expect(dog.filter(([x0, , y0, x1]) => y0 === 2_500_000 && x0 >= 1_400_000 && x1 <= 1_600_000).length).toBe(1);
    // The card's own plan: the wall on the left ends at y 2500, so the rail there runs over the first three treads
    // of eleven, y 3500 down to 2681.818, its newel inside the flight's band (x 2050 on).
    const card = (mirror: string, wall = "thickness 100 { (2000,0) (2000,2500) }") =>
      buildMesh(
        adapted(`plan "m" { units mm component k() {
          wall id=p interior ${wall}
          stair id=s at (2050,500) size 1000x3000 dir up width 1000 }
          place k() as a at (0,0)${mirror} }`).scene,
      );
    const m = card("");
    expect(m.assumptions.find((a) => a.rule === "stair-balustrade-past-wall")?.value).toEqual([[0, 818.182]]);
    const left = newels(m, "L1/stair:a.s:rail").filter(([x0]) => x0 < 2_500_000);
    expect(left.map(([x0, , y0]) => [x0, y0])).toEqual([
      [2_045_000, 3_470_000],
      [2_051_000, 2_681_818],
    ]);
    // It stands on the third tread (three risers of 250 mm over the 5 mm finish) to 100 mm over the handrail.
    const [, foot, , , top] = left[1] as number[];
    expect(foot).toBe(755_000);
    expect(top).toBeGreaterThan(1_755_000);
    // Mirrored, the mirror image of it, a post for a post.
    const spots = (of: ReturnType<typeof buildMesh>, flip: boolean) => {
      const xs = newels(of, "L1/stair:a.s:rail").map(([x0, , y0, x1]) => [flip ? -x1 : x0, y0] as const);
      const x = Math.min(...xs.map(([v]) => v));
      return xs.map(([v, y]) => `${v - x},${y}`).sort();
    };
    const thick = "thickness 200 { (1950,0) (1950,2500) }";
    expect(spots(card("", thick), false)).toEqual(spots(m, false));
    expect(spots(card(" mirror x", thick), true)).toEqual(spots(m, false));
    // The other end of a flight: a wall that starts at y 1400 leaves the last three treads bare. Their first line,
    // 2181.8182 mm up the flight, is rounded down: the newel stands on the ninth tread all the same.
    const high = newels(card("", "thickness 100 { (2000,1400) (2000,3500) }"), "L1/stair:a.s:rail").filter(
      ([x0, , y0]) => x0 < 2_500_000 && y0 > 1_000_000,
    );
    expect(high.map(([, z0, , , z1]) => [z0, (z1 as number) > 3_255_000])).toEqual([[9 * 250_000 + 5000, true]]);
  });

  it("where a short stretch has room for one newel alone, no rail runs past it (card RM8.6c)", () => {
    // Flight 1's right-hand edge is bare past the shorter second flight, over 85 mm: the newel at the flight's
    // foot stands there, and 100 mm have a rail and a newel at either end. Flight 2's own, past x 1500, are not read.
    const between = (len2: number) =>
      (buildMesh(adapted(dogleg(len2)).scene).nodes.find((n) => n.key === "L1/stair:s:rail") as MeshNode).shells
        .map((sh) => extent([sh]))
        .filter(([x0, , y0, x1]) => x0 >= 1_400_000 && x0 + x1 < 3_000_000 && y0 > 3_000_000)
        .map(([, , y0, , , y1]) => [y0, y1]);
    expect(between(1915)).toEqual([[3_470_000, 3_530_000]]);
    expect(between(1900)).toEqual([
      [3_430_000, 3_500_000],
      [3_470_000, 3_530_000],
      [3_400_000, 3_460_000],
    ]);
  });

  // Review m5: a `dir down` stair with no `dir up` partner below is built on the storey below, from
  // its floor, and its edges are probed against that storey's walls, the ones it stands beside.
  it("probes a stair built from the storey above against the walls of the storey it stands in", () => {
    const m = buildMesh(
      adapted(`plan "p" { units mm
        level 1 "G" { ${SHELL} ${room("a")} wall id=side partition thickness 200 { (900,0) (900,6000) } }
        level 2 "U" { ${SHELL} ${room("b")} void id=well at (1000,1000) size 1000x3000 ${STRAIGHT("down")} }
      }`).scene,
    );
    expect(stairNodes(m).map((x) => [x.key, x.extras.from_storey_above])).toEqual([["L1/stair:st", true]]);
    expect(sides(m)).toEqual(["side(flight 1, left)=wall", "side(flight 1, right)=open"]);
  });
});

describe("determinism", () => {
  it("two builds of every staired example are byte-identical", () => {
    for (const [n, src] of STAIRED) {
      const all = (m: { nodes: MeshNode[] }) => m.nodes.filter((x) => x.kind === "stair");
      const a = JSON.stringify(all(buildMesh(adapted(src).scene)));
      const b = JSON.stringify(all(buildMesh(adapted(src).scene)));
      expect(a, n).toBe(b);
    }
  });
});

// Product-roadmap card RM1.2g (ruling RM-D36): a `winders <n>` landing is built as the n tapered
// treads the plan's drawing cuts it into, one riser each, so the 3D preview climbs the risers
// `W_STAIR_RISER_TOO_HIGH` reads (each line drawn across the landing is a riser, PR #736), not one
// level landing. The expectations are read off the core (its `lint()` message, its drawn lines),
// never off the adapter that read them.
describe("a winder landing (card RM1.2g)", () => {
  /** The quarter turn of PR #736's review: flights of 1100 and 880 mm, a 1000 × 1000 landing. */
  const winderPlan = (winders: string, height = 2750) => `plan "L" {
  units mm
  height ${height}
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  room id=hall at (0,0) size 6000x6000 label "Hall" uses hall
  door at (3000,6000) width 900 wall shell
  stair id=s dir up width 1000 {
    flight at (1500,1100) size 1000x1100
    landing at (1500,100) size 1000x1000${winders}
    flight at (620,100) size 880x1000
  }
}`;
  const RISER = "W_STAIR_RISER_TOO_HIGH";
  /**
   * The riser count and riser (mm) the 2D rule reads, from its own message: its limit lowered so it
   * speaks, and `W_STAIR_TOO_STEEP`'s raised so it never takes the stair first (a stair that rule
   * reports is not reported again). The count the message states depends on neither limit.
   */
  function ruleReads(src: string): { risers: number; riserMm: number } {
    const ruleset = { stairDrawnMaxRiseMm: 100, stairMaxRiseMm: 1000, stairMinGoingMm: 1 };
    const d = lint(src, { ruleset }).find((x) => x.code === RISER);
    const m = d?.message.match(/on (\d+) risers \([^)]*\) of (?:about )?(\d+(?:\.\d+)?) mm/);
    expect(m, d?.message).toBeTruthy();
    return { risers: Number(m?.[1]), riserMm: Number(m?.[2]) };
  }
  const src8 = winderPlan(" winders 8");
  const r8 = adapted(src8);
  const m8 = buildMesh(r8.scene);
  const node8 = stairNodes(m8)[0] as MeshNode;
  const landing8 = r8.scene.levels[0]?.stairs[0]?.landings?.[0];
  /** Each of a stair node's shells' top (µm), in climbing order. */
  const tops = (n: MeshNode): number[] => n.shells.map((sh) => extent([sh])[4]);

  it("`winders 8`: the 3D preview climbs on the risers the 2D rule reads, each step its riser", () => {
    // The default rule is silent on this stair (2750 / 16 = 171.875 mm is under 220): unchanged.
    expect(lint(src8).filter((x) => x.code === RISER)).toEqual([]);
    const { risers, riserMm } = ruleReads(src8);
    // 4 + 3 treads, a head riser per flight and 7 lines across the landing: the rule's own count.
    expect(risers).toBe(16);
    expect(node8.extras.risers).toBe(risers);
    expect(m8.assumptions.find((a) => a.rule === "stair-risers-from-treads")?.value).toBe(risers);
    const rise = 2750 * MM;
    // Every tread top (4 + 8 + 3 of them) one riser above the last, from the floor finish to a riser
    // under the floor above: the climb per step is the rule's riser, in whole micrometres.
    const t = tops(node8);
    expect(t).toEqual(Array.from({ length: risers - 1 }, (_, k) => FINISH + Math.round((rise * (k + 1)) / risers)));
    const climbs = t.map((x, k) => x - (k === 0 ? FINISH : (t[k - 1] as number)));
    for (const c of climbs) {
      expect(Number.isInteger(c)).toBe(true);
      expect(Math.abs(c - rise / risers)).toBeLessThanOrEqual(1);
      expect(Math.abs(c / MM - riserMm)).toBeLessThan(0.5);
    }
    // Before this card the landing was one level box: 9 risers of about 306 mm.
    expect(stairRisers(r8.scene.levels[0]?.stairs[0]?.flights ?? [])).toBe(9);
  });

  it("builds n tread solids over the landing, closed, outward and in whole micrometres", () => {
    expect(landing8?.winders).toHaveLength(8);
    // Shells in climbing order: flight 1's 4 treads, the 8 winders, flight 2's 3 treads.
    expect(node8.shells).toHaveLength(4 + 8 + 3);
    const [lx0, ly0] = landing8?.at ?? [0, 0];
    const [lx1, ly1] = [lx0 + (landing8?.size.w ?? 0), ly0 + (landing8?.size.h ?? 0)];
    for (const sh of node8.shells.slice(4, 12)) {
      const [x0, y0, z0, x1, y1, z1] = extent([sh]);
      // 1.2 × 2750 / 16 rounds to 206 mm. Each slab stays inside the landing in plan.
      expect(y0).toBe(y1 - 206 * MM);
      expect([x0 >= lx0, x1 <= lx1, z0 >= ly0, z1 <= ly1]).toEqual([true, true, true, true]);
    }
    for (const node of m8.nodes.filter((x) => x.kind === "stair"))
      for (const sh of node.shells) {
        expect(openEdges(sh), node.key).toBe(0);
        expect(signedVolume(sh), node.key).toBeGreaterThan(0);
        expect(
          sh.positions.every((p) => Number.isInteger(p)),
          node.key,
        ).toBe(true);
      }
    // The treads tile the landing: their plan areas add up to its area (µm², each vertex rounded once).
    const area = (ring: readonly Pt[]): number =>
      Math.abs(
        ring.reduce((a, p, i) => {
          const q = ring[(i + 1) % ring.length] as Pt;
          return a + p[0] * q[1] - q[0] * p[1];
        }, 0),
      ) / 2;
    const whole = (lx1 - lx0) * (ly1 - ly0);
    const total = (landing8?.winders ?? []).reduce((a, r) => a + area(r), 0);
    expect(Math.abs(total - whole) / whole).toBeLessThan(1e-6);
    expect(
      m8.assumptions.filter((a) => a.rule === "stair-winders-from-drawing").map((a) => [a.field, a.value]),
    ).toEqual([["winders(landing 1)", 8]]);
    expect(validateScene3D(JSON.parse(JSON.stringify(r8.scene)))).toEqual([]);
  });

  // SunboX's winder-door.arch (#2262). The upper turn meets the inside face of the open wall run.
  const winderDoor = `plan "Door under the upper winders" {
  units mm
  level 1 "Ground floor" height 3200 {
    wall id=w exterior thickness 300 { (0,0) (0,5000) (5000,5000) }
    room id=hall at (0,0) size 5000x5000 label "Hall" uses circulation
    door id=front at (3050,5000) width 900
    stair id=s dir up width 1000 {
      flight at (1000,1300) size 1000x2550
      landing at (1000,3850) size 1000x1000 winders 3
      flight at (2000,3850) size 550x1000
      landing at (2550,3850) size 1000x1000 winders 3
      flight at (2550,2900) size 1000x950
    }
  }
}`;

  it("leaves the full 2100 mm door clear under the two winders along its opening", () => {
    const { scene } = adapted(winderDoor);
    const front = scene.levels[0]?.openings.find((o) => o.id === "front");
    if (!front) throw new Error("missing front door");
    expect(front.head).toBe(2100 * MM);
    const wallFace = Math.min(...front.cut.map((p) => p[1]));
    const mesh = buildMesh(scene);
    const stair = stairNodes(mesh)[0] as MeshNode;
    expect(stair.extras.risers).toBe(21);
    // Use the wall face and jambs to select the treads, independently of their order in the climb.
    const across = stair.shells
      .map((sh) => extent([sh]))
      .filter(([x0, , , x1, , z1]) => z1 === wallFace && x0 < front.jambs[1][0] && x1 > front.jambs[0][0]);
    expect(across.map((b) => [b[1], b[4]])).toEqual([
      [2_107_714, 2_290_714],
      [2_260_095, 2_443_095],
    ]);
    expect(across.every((b) => b[1] > front.head)).toBe(true);
    for (const sh of stair.shells) {
      expect(openEdges(sh)).toBe(0);
      expect(signedVolume(sh)).toBeGreaterThan(0);
    }
    expect(mesh.assumptions.filter((a) => a.rule === "stair-winders-slab").map((a) => [a.field, a.value])).toEqual([
      ["risers_form(landing 1)", { form: "slab", thickness_mm: 183 }],
      ["risers_form(landing 2)", { form: "slab", thickness_mm: 183 }],
    ]);
  });

  it.each([
    [4000, 250_000],
    [4001, 250_063], // 250062.5 µm per riser, so some adjacent tops differ by the extra micrometre.
    [4800, 300_000],
  ])("leaves no gap between neighbouring winders on a %i mm climb of 16 risers", (height, depth) => {
    const mesh = buildMesh(adapted(winderPlan(" winders 8", height)).scene);
    const slabs = (stairNodes(mesh)[0] as MeshNode).shells.slice(4, 12);
    expect(slabs).toHaveLength(8);
    let previous = FINISH + (height * MM) / 4;
    for (const sh of slabs) {
      const [, bottom, , , top] = extent([sh]);
      expect(top - bottom).toBe(depth);
      expect(bottom).toBeLessThanOrEqual(previous);
      expect(openEdges(sh)).toBe(0);
      expect(signedVolume(sh)).toBeGreaterThan(0);
      previous = top;
    }
    expect(mesh.assumptions.find((a) => a.rule === "stair-winders-slab")?.value).toEqual({
      form: "slab",
      thickness_mm: depth / MM,
    });
  });

  it("clips the first low winders to their own storey's finish", () => {
    const stair = r8.scene.levels[0]?.stairs[0];
    if (!stair) throw new Error("missing stair");
    const floor = 3000 * MM + FINISH;
    const detail = stairDetail(stair, floor, 320 * MM, () => false);
    // Tops 100, 120, 140, 160 mm above the finish, nominal slab 150 mm.
    expect(detail?.treads.slice(4, 8).map((sh) => extent([sh])[1] - floor)).toEqual([0, 0, 0, 10 * MM]);
  });

  it("cuts the treads on the lines the drawing draws across the landing, never on a re-derived fan", () => {
    // The plan's own lines on the stair layer from the landing's inner corner, (1500, 1100).
    const corner = { x: (landing8?.at[0] ?? 0) / MM, y: ((landing8?.at[1] ?? 0) + (landing8?.size.h ?? 0)) / MM };
    const drawn = (compile(src8, { noCache: true }).scene?.nodes ?? [])
      .filter((n) => n.layerName === "A-FLOR-STRS")
      .flatMap((n) => (n.prim.t === "line" ? [[n.prim.a, n.prim.b] as const] : []))
      .filter(([a]) => a.x === corner.x && a.y === corner.y)
      .map(([, b]) => `${Math.round(b.x * MM)},${Math.round(b.y * MM)}`);
    expect(drawn).toHaveLength(7);
    // Each pair of neighbouring treads shares one edge from the inner corner: one drawn line.
    const rings = landing8?.winders ?? [];
    const c = `${corner.x * MM},${corner.y * MM}`;
    const shared = rings.slice(1).map((r, k) => {
      const prev = new Set((rings[k] ?? []).map((p) => `${p[0]},${p[1]}`));
      return r.map((p) => `${p[0]},${p[1]}`).filter((p) => prev.has(p) && p !== c);
    });
    expect(shared.map((s) => s.length)).toEqual(Array(7).fill(1));
    expect(shared.flat().sort()).toEqual([...drawn].sort());
  });

  it("every count of winders climbs the rule's risers; a level landing is one step, as before", () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8]) {
      const src = winderPlan(` winders ${n}`, 4000);
      const node = stairNodes(buildMesh(adapted(src).scene))[0] as MeshNode;
      expect(node.extras.risers, `winders ${n}`).toBe(ruleReads(src).risers);
      expect(node.shells, `winders ${n}`).toHaveLength(4 + n + 3);
    }
    const level = winderPlan("", 4000);
    const node = stairNodes(buildMesh(adapted(level).scene))[0] as MeshNode;
    expect([node.extras.risers, ruleReads(level).risers, node.shells.length]).toEqual([9, 9, 4 + 1 + 3]);
    expect(adapted(level).scene.levels[0]?.stairs[0]?.landings?.[0]).not.toHaveProperty("winders");
    // `stairRisers` counts n - 1 more on each winder landing, and none on a level one.
    const ring: Pt[] = [
      [0, 0],
      [1, 0],
      [1, 1],
    ];
    const flights = [{ treads: 4 }, { treads: 3 }];
    expect(stairRisers(flights, [{ winders: Array.from({ length: 8 }, () => ring) }])).toBe(16);
    expect(stairRisers(flights, [{}])).toBe(9);
  });

  it("a mirrored plan builds the mirrored winders (`place … mirror x`): no hand is gained", () => {
    const kit = (place: string) => `plan "m" { units mm height 2750
      wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
      room id=hall at (0,0) size 6000x6000 label "Hall" uses hall
      door at (3000,6000) width 900 wall shell
      component k() { stair id=s dir up width 1000 {
        flight at (1500,1100) size 1000x1100
        landing at (1500,100) size 1000x1000 winders 5
        flight at (620,100) size 880x1000
      } }
      ${place} }`;
    const a = buildMesh(adapted(kit("place k() as a at (0,0)")).scene);
    const b = buildMesh(adapted(kit("place k() as a at (6000,0) mirror x")).scene);
    const points = (m: typeof a, flip: boolean): string[] =>
      [
        ...new Set(
          (m.nodes.find((n) => n.key === "L1/stair:a.s")?.shells ?? []).flatMap((s) =>
            Array.from({ length: s.positions.length / 3 }, (_, k) => {
              const x = s.positions[3 * k] as number;
              return `${flip ? 6_000_000 - x : x},${s.positions[3 * k + 1]},${s.positions[3 * k + 2]}`;
            }),
          ),
        ),
      ].sort();
    expect(points(a, false).length).toBeGreaterThan(0);
    expect(points(b, true)).toEqual(points(a, false));
  });

  /** The same quarter turn placed by a component, `place k() as a <place>`, its landing `winders <n>`. */
  const placed = (place: string, n: number) => `plan "p" { units mm height 2750
      wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
      room id=hall at (0,0) size 6000x6000 label "Hall" uses hall
      door at (3000,6000) width 900 wall shell
      component k() { stair id=s dir up width 1000 {
        flight at (1500,1100) size 1000x1100
        landing at (1500,100) size 1000x1000 winders ${n}
        flight at (620,100) size 880x1000
      } }
      place k() as a ${place} }`;
  /** Within a micrometre: a ring's vertices and the landing's corners are each rounded once. */
  const near = (p: Pt, q: Pt): boolean => Math.abs(p[0] - q[0]) <= 1 && Math.abs(p[1] - q[1]) <= 1;
  const holds = (ring: readonly Pt[], pts: readonly Pt[]): boolean => pts.every((q) => ring.some((p) => near(p, q)));
  /** The side of landing `l` that flight `f` stands against, as its two end points (µm). */
  function sideOf(l: StairLanding, f: StairFlight): Pt[] {
    const [x0, y0, x1, y1] = [l.at[0], l.at[1], l.at[0] + l.size.w, l.at[1] + l.size.h];
    const [a0, b0, a1, b1] = [f.at[0], f.at[1], f.at[0] + f.size.w, f.at[1] + f.size.h];
    const on = (u: number, v: number): boolean => Math.abs(u - v) <= 1;
    if (on(b0, y1))
      return [
        [x0, y1],
        [x1, y1],
      ];
    if (on(b1, y0))
      return [
        [x0, y0],
        [x1, y0],
      ];
    if (on(a1, x0))
      return [
        [x0, y0],
        [x0, y1],
      ];
    if (on(a0, x1))
      return [
        [x1, y0],
        [x1, y1],
      ];
    return [];
  }

  // Review M1 (PR #751): the treads run from the side the climb enters by to the side it leaves by,
  // whichever way the plan turns the stair. Under `rotate 90` the entry side runs along plan y, the
  // reading the plain plan and `mirror y` never take.
  it.each([
    ["at (0,0)", "x"],
    ["at (0,6000) mirror y", "x"],
    ["at (6000,0) rotate 90", "y"],
  ] as const)(
    "winder 1 holds the whole entry side and winder n the whole exit side (`place k() %s`)",
    (place, along) => {
      for (const n of [2, 5, 8]) {
        const what = `${place}, winders ${n}`;
        const src = placed(place, n);
        const scene = adapted(src).scene;
        const st = scene.levels[0]?.stairs[0];
        const [f1, f2] = st?.flights ?? [];
        const l = st?.landings?.[0];
        if (!f1 || !f2 || !l) throw new Error(`${what}: no turning stair`);
        const rings = l.winders ?? [];
        expect(rings, what).toHaveLength(n);
        const [entry, exit] = [sideOf(l, f1), sideOf(l, f2)];
        expect([entry.length, exit.length], what).toEqual([2, 2]);
        // The entry side runs along the axis this case expects.
        const [e0, e1] = entry as [Pt, Pt];
        expect(along === "x" ? Math.abs(e0[1] - e1[1]) <= 1 : Math.abs(e0[0] - e1[0]) <= 1, what).toBe(true);
        const corner = entry.find((p) => exit.some((q) => near(p, q)));
        if (!corner) throw new Error(`${what}: the entry and exit sides share no corner`);
        const entryFar = entry.find((p) => !near(p, corner)) as Pt;
        const exitFar = exit.find((p) => !near(p, corner)) as Pt;
        // Winder 1 holds the whole entry side and none of the exit side past the corner; winder n the
        // reverse. Swapping entry and exit turns both red.
        expect([holds(rings[0] ?? [], entry), holds(rings[0] ?? [], [exitFar])], what).toEqual([true, false]);
        expect([holds(rings[n - 1] ?? [], exit), holds(rings[n - 1] ?? [], [entryFar])], what).toEqual([true, false]);
        // Every tread fans from that corner, and neighbours share one edge from it: a line the drawing draws.
        for (const r of rings) expect(near(r[0] as Pt, corner), what).toBe(true);
        const drawn = (compile(src, { noCache: true }).scene?.nodes ?? [])
          .filter((x) => x.layerName === "A-FLOR-STRS")
          .flatMap((x) => (x.prim.t === "line" ? [[x.prim.a, x.prim.b] as const] : []))
          .filter(([a]) => near([a.x * MM, a.y * MM], corner))
          .map(([, b]): Pt => [b.x * MM, b.y * MM]);
        expect(drawn, what).toHaveLength(n - 1);
        rings.slice(1).forEach((r, k) => {
          const shared = r.filter((p) => !near(p, corner) && (rings[k] ?? []).some((q) => near(p, q)));
          expect(shared, `${what}: treads ${k + 1} and ${k + 2}`).toHaveLength(1);
          expect(near(shared[0] as Pt, drawn[k] as Pt), `${what}: line ${k + 1}`).toBe(true);
        });
        // And the stair climbs the risers the 2D rule reads.
        const node = stairNodes(buildMesh(scene))[0] as MeshNode;
        expect(node.extras.risers, what).toBe(ruleReads(src).risers);
        expect(node.shells, what).toHaveLength(4 + n + 3);
        // The same slab depths after rotation or reflection, including the steep two-winder turn.
        const depth = n === 2 ? 275 : n === 5 ? 250 : 206;
        const first = extent(node.shells.slice(4, 5));
        expect(first[4] - first[1], what).toBe(depth * MM);
      }
    },
  );

  // Review m2: an empty `winders` is a level landing everywhere it is read, as `stairRisers` counts it.
  it("an empty `winders` builds a level landing, in `stairSolid` and `stairDetail` alike", () => {
    const level = adapted(winderPlan("")).scene;
    const empty: Scene3D = JSON.parse(JSON.stringify(level));
    const landing = empty.levels[0]?.stairs[0]?.landings?.[0];
    if (!landing) throw new Error("no landing");
    landing.winders = [];
    const [a, b] = [level.levels[0]?.stairs[0], empty.levels[0]?.stairs[0]];
    if (!a || !b) throw new Error("no stair");
    expect(stairRisers(b.flights ?? [], b.landings)).toBe(stairRisers(a.flights ?? [], a.landings));
    expect(stairSolid(b, FINISH, 2750 * MM)).toEqual(stairSolid(a, FINISH, 2750 * MM));
    // The mesh (built through `stairDetail`) and its ledger: byte for byte the level landing's.
    expect(JSON.stringify(buildMesh(empty))).toBe(JSON.stringify(buildMesh(level)));
  });

  // Review m3: the landing's open edge takes a rail that steps up with the treads meeting it.
  it("the open edge of a winder landing takes a rail stepped one riser a tread", () => {
    const sides = m8.assumptions.filter((a) => a.id === "s" && a.rule === "stair-balustrade-side");
    // Right of the landing (x = 2500 mm) is the open hall; the wall stands past its top.
    expect(sides.find((a) => a.field === "side(landing 1, right)")?.value).toBe("open");
    const x1 = (landing8?.at[0] ?? 0) + (landing8?.size.w ?? 0);
    const railW = STAIR_DETAIL.rail * MM;
    // The rail's bars along that edge: inside it, `railW` wide and `railW` deep.
    const bars = (partsOf(m8, node8.key, "rail")?.shells ?? [])
      .map((sh) => extent([sh]))
      .filter(([bx0, by0, , bx1, by1]) => bx0 === x1 - railW && bx1 === x1 && by1 - by0 === railW);
    const barTops = [...new Set(bars.map((b) => b[4]))].sort((p, q) => p - q);
    // n = 8 from the corner (1500, 1100): treads 1 to 4 meet the right edge, 5 to 8 the top.
    expect(barTops).toHaveLength(4);
    const winderTops = tops(node8).slice(4, 12);
    for (const t of barTops) expect(winderTops).toContain(t - STAIR_DETAIL.landingRailHeight * MM);
    const riser = (2750 * MM) / 16;
    const steps = barTops.slice(1).map((t, k) => Math.abs(t - (barTops[k] as number) - riser));
    for (const d of steps) expect(d).toBeLessThanOrEqual(1);
  });

  it("records each winder slab separately from level landings and open flight risers", () => {
    const rows = m8.assumptions.filter((a) => a.id === "s" && a.field.startsWith("risers_form"));
    expect(rows.map((a) => [a.field, a.value, a.rule])).toEqual([
      ["risers_form(landing 1)", { form: "slab", thickness_mm: 206 }, "stair-winders-slab"],
      ["risers_form", "open", "stair-open-riser"],
    ]);
    const levelRows = buildMesh(adapted(winderPlan("")).scene).assumptions;
    expect(levelRows.filter((a) => a.rule.startsWith("stair-winders-"))).toEqual([]);
    const landingRows = (rows: typeof levelRows) =>
      rows.filter((a) => a.id === "s" && a.field.startsWith("landing")).map((a) => [a.field, a.value, a.rule]);
    expect(landingRows(m8.assumptions)).toEqual([]);
    const stringer = levelRows.find((a) => a.id === "s" && a.rule === "stair-stringer-default")?.value as {
      below: number;
    };
    expect(landingRows(levelRows)).toEqual([["landing_mm", stringer.below, "stair-landing-slab"]]);

    // A steep mixed stair still has an ordinary level slab. Only its second landing needs thicker slabs.
    const mixed = winderDoor.replace(" winders 3", "").replace("3200", "5700");
    const mesh = buildMesh(adapted(mixed).scene);
    expect(landingRows(mesh.assumptions)).toEqual([["landing_mm", 250, "stair-landing-slab"]]);
    expect(mesh.assumptions.filter((a) => a.rule === "stair-winders-slab").map((a) => [a.field, a.value])).toEqual([
      ["risers_form(landing 2)", { form: "slab", thickness_mm: 300 }],
    ]);
  });
});
