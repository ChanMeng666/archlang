/**
 * The floors' and site surfaces' outlines in the 3D preview (`src/replay/floor-lines.ts`): no line on
 * the seam where two floors of one finish meet with no wall over it (relational's `open between
 * living and kitchen` drew one across the open-plan floor, in line with the bedroom/bath partition).
 * Light: no browser; the outlines are read straight off the payload the replay mounts.
 */
import { compile } from "@chanmeng666/archlang";
import { BufferAttribute, BufferGeometry, EdgesGeometry } from "three";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";
import { replayPayload } from "../src/node.js";
import { type FlatSource, featureEdges, flatLines, seamShown, takesFlatLines } from "../src/replay/floor-lines.js";
import { wallFaces, withFaces } from "../src/replay/wall-lines.js";
import { EXAMPLES_LIST, WORLD } from "./corpus.js";

const MM = 1000;

function payloadOf(src: string) {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(r.refusal.code);
  return replayPayload(buildMesh(r.scene), { title: "t", svg: compile(src, { world: WORLD }).svg });
}

const sourceOf = (name: string): string => EXAMPLES_LIST.find(([n]) => n === name)?.[1] ?? "";

type Seg = [number, number, number, number, number, number];
const segs = (flat: readonly number[]): Seg[] => {
  const out: Seg[] = [];
  for (let i = 0; i < flat.length; i += 6) out.push(flat.slice(i, i + 6) as Seg);
  return out;
};

/** A horizontal segment along plan line x = `x` (µm) that reaches into plan y ∈ (`y0`, `y1`). */
const alongX = (s: Seg, x: number, y0: number, y1: number) =>
  s[0] === x && s[3] === x && s[1] === s[4] && Math.max(s[2], s[5]) > y0 && Math.min(s[2], s[5]) < y1;
/** A horizontal segment along plan line y = `y` (µm) that reaches into plan x ∈ (`x0`, `x1`). */
const alongY = (s: Seg, y: number, x0: number, x1: number) =>
  s[2] === y && s[5] === y && s[1] === s[4] && Math.max(s[0], s[3]) > x0 && Math.min(s[0], s[3]) < x1;

const M = 1_000_000;
/** A plan rectangle in metres: [x0, x1] × [z0, z1]. */
const rect = (x0: number, x1: number, z0: number, z1: number): Array<[number, number]> => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];
/** A 5 mm floor node over convex plan pieces (metres), each a closed, consistently wound prism. */
function floor(id: string, pieces: Array<Array<[number, number]>>): FlatSource {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const poly of pieces) {
    const at = positions.length / 3;
    const n = poly.length;
    for (const y of [0, 5 * MM]) for (const [x, z] of poly) positions.push(x * M, y, z * M);
    for (let k = 1; k + 1 < n; k++) indices.push(at, at + k + 1, at + k, at + n, at + n + k, at + n + k + 1);
    for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n;
      indices.push(at + k, at + k1, at + n + k1, at + k, at + n + k1, at + n + k);
    }
  }
  return { key: `L1/floor:${id}`, kind: "floor", finish: "timber", positions, indices };
}
/** How many vertical segments stand over plan point (x, z) (metres). */
const verticalsAt = (flat: readonly number[], x: number, z: number) =>
  segs(flat).filter((s) => s[0] === x * M && s[3] === x * M && s[2] === z * M && s[5] === z * M && s[1] !== s[4])
    .length;
/** Whether plan point (x, z) lies in the triangle (inclusive). */
function inTri(t: ReadonlyArray<readonly [number, number]>, x: number, z: number): boolean {
  const [a, b, c] = t as [[number, number], [number, number], [number, number]];
  const d = (p: readonly [number, number], q: readonly [number, number]) =>
    (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
  const s = [d(a, b), d(b, c), d(c, a)];
  return s.every((v) => v >= 0) || s.every((v) => v <= 0);
}

/** Each flat node's top faces, by kind (kind, finish or colour, lift, height): what covers a plan point. */
function surfaces(nodes: readonly FlatSource[], lines: ReturnType<typeof flatLines>) {
  const keyOf = (i: number) => {
    const n = nodes[i] as FlatSource;
    let hi = -Infinity;
    for (let k = 1; k < n.positions.length; k += 3) hi = Math.max(hi, n.positions[k] as number);
    return { hi, key: `${n.kind}|${n.finish ?? ""}|${n.colour ?? ""}|${n.lift ?? 0}|${hi}` };
  };
  const tops = new Map<string, Array<[number, number][]>>();
  nodes.forEach((n, i) => {
    if (!lines[i]) return;
    const { hi, key } = keyOf(i);
    const list = tops.get(key) ?? [];
    for (let t = 0; t < n.indices.length; t += 3) {
      const v = [0, 1, 2].map((k) => (n.indices[t + k] as number) * 3);
      if (v.every((o) => n.positions[o + 1] === hi))
        list.push(v.map((o) => [n.positions[o] as number, n.positions[o + 2] as number]));
    }
    tops.set(key, list);
  });
  const covered = (key: string, x: number, z: number) => (tops.get(key) ?? []).some((tri) => inTri(tri, x, z));
  return { covered, keyOf };
}

describe("flatLines", () => {
  it("draws no line across relational's open-plan floor, and keeps it until both floors stand", () => {
    const p = payloadOf(sourceOf("relational.arch"));
    const lines = flatLines(p.nodes);
    const idx = (key: string) => p.nodes.findIndex((n) => n.key === key);
    const living = idx("L1/floor:living");
    const kitchen = idx("L1/floor:kitchen");
    expect(p.nodes[living]?.finish).toBe(p.nodes[kitchen]?.finish);
    for (const [me, other] of [
      [living, kitchen],
      [kitchen, living],
    ] as const) {
      const fl = lines[me];
      if (!fl) throw new Error("no outline");
      // The seam x = 5000 between y = 0 and 4000 is never drawn for good …
      expect(segs(fl.own).filter((s) => alongX(s, 5000 * MM, 0, 4000 * MM))).toEqual([]);
      // … but stays drawn while the other floor is not up.
      const seam = fl.shared.find((s) => s.partners.includes(other));
      expect(seam && segs(seam.positions).some((s) => alongX(s, 5000 * MM, 0, 4000 * MM))).toBe(true);
    }
  });

  it("keeps the line where the finish changes (relational's hall opening off the living room)", () => {
    const p = payloadOf(sourceOf("relational.arch"));
    const lines = flatLines(p.nodes);
    const hall = p.nodes.findIndex((n) => n.key === "L1/floor:hall");
    const living = p.nodes.findIndex((n) => n.key === "L1/floor:living");
    expect(p.nodes[hall]?.finish).not.toBe(p.nodes[living]?.finish);
    const own = segs(lines[hall]?.own ?? []);
    expect(own.some((s) => alongY(s, 4000 * MM, 0, 5000 * MM))).toBe(true);
  });

  it("a vertical corner edge goes with the seam only where no corner is left", () => {
    // A = [0,4]×[0,4] m and B = [4,8]×[0,2] m, one finish: an L. At (4,0) the rim runs straight on
    // along z = 0, so neither floor's corner edge there is drawn once both stand; at (4,2) B's corner
    // is a real corner of the L and stays; A's corner at (4,4) is no seam's and stays.
    const nodes = [floor("a", [rect(0, 4, 0, 4)]), floor("b", [rect(4, 8, 0, 2)])];
    const [a, b] = flatLines(nodes);
    expect(verticalsAt(a?.own ?? [], 4, 0)).toBe(0);
    expect(verticalsAt(a?.shared.flatMap((x) => x.positions) ?? [], 4, 0)).toBe(1);
    expect(verticalsAt(a?.own ?? [], 4, 4)).toBe(1);
    expect(verticalsAt(b?.own ?? [], 4, 0)).toBe(0);
    expect(verticalsAt(b?.own ?? [], 4, 2)).toBe(1);
    // The seam x = 4 over z ∈ (0, 2) is shared, never own; above it A's rim stays.
    expect(segs(a?.own ?? []).some((x) => alongX(x, 4 * M, 0, 2 * M))).toBe(false);
    expect(segs(a?.own ?? []).some((x) => alongX(x, 4 * M, 2 * M, 4 * M))).toBe(true);
  });

  it("a bend flatter than 30° where a seam ends leaves no corner edge, as EdgesGeometry would not", () => {
    // B's south side runs from (4,0) up to (8,1): about 14° off A's south side z = 0.
    const nodes = [
      floor("a", [rect(0, 4, 0, 4)]),
      floor("b", [
        [
          [4, 0],
          [8, 1],
          [8, 4],
          [4, 4],
        ],
      ]),
    ];
    const [a, b] = flatLines(nodes);
    expect(verticalsAt(a?.own ?? [], 4, 0)).toBe(0);
    expect(verticalsAt(b?.own ?? [], 4, 0)).toBe(0);
  });

  it("a bend of 30° or more where a seam ends keeps both corner edges", () => {
    // B's side runs from (4,0) to (8,4): 45° off A's south side z = 0, a corner of the outline.
    const nodes = [
      floor("a", [rect(0, 4, 0, 4)]),
      floor("b", [
        [
          [4, 0],
          [8, 4],
          [4, 4],
        ],
      ]),
    ];
    const [a, b] = flatLines(nodes);
    expect(verticalsAt(a?.own ?? [], 4, 0)).toBe(1);
    expect(verticalsAt(b?.own ?? [], 4, 0)).toBe(1);
  });

  it("one room's floor cut into pieces (round a void) draws no line between its own pieces", () => {
    const [a] = flatLines([floor("a", [rect(0, 4, 0, 4), rect(4, 8, 0, 2)])]);
    expect(segs(a?.own ?? []).some((x) => alongX(x, 4 * M, 0, 2 * M))).toBe(false);
    expect(verticalsAt(a?.own ?? [], 4, 0)).toBe(0);
    expect(verticalsAt(a?.own ?? [], 4, 2)).toBe(1);
    expect(a?.shared).toEqual([]);
  });

  it("a seam is drawn until every partner it meets stands", () => {
    const standing = new Set([1, 3]);
    expect(seamShown([1], (j) => standing.has(j))).toBe(false);
    expect(seamShown([1, 2], (j) => standing.has(j))).toBe(true);
    expect(seamShown([2], (j) => standing.has(j))).toBe(true);
    expect(seamShown([1, 3], (j) => standing.has(j))).toBe(false);
  });

  it("over the corpus: every rim edge with floor of its kind on one side only is still drawn", () => {
    for (const [name, src] of EXAMPLES_LIST) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) continue;
      const nodes = replayPayload(buildMesh(r.scene), { title: name, svg: '<svg viewBox="0 0 1 1"/>' }).nodes;
      const lines = flatLines(nodes);
      const { covered, keyOf } = surfaces(nodes, lines);
      nodes.forEach((n, i) => {
        const fl = lines[i];
        if (!fl) return;
        const { hi, key } = keyOf(i);
        const drawn = [fl.own, ...fl.shared.map((x) => x.positions)].flatMap(segs);
        for (const e of featureEdges(n)) {
          if (e.a[1] !== hi || e.b[1] !== hi) continue;
          const len = Math.hypot(e.b[0] - e.a[0], e.b[2] - e.a[2]);
          if (len < 2 * MM) continue;
          const [nx, nz] = [(-(e.b[2] - e.a[2]) / len) * MM, ((e.b[0] - e.a[0]) / len) * MM];
          const rim = [0.1, 0.3, 0.5, 0.7, 0.9].every((f) => {
            const [mx, mz] = [e.a[0] + (e.b[0] - e.a[0]) * f, e.a[2] + (e.b[2] - e.a[2]) * f];
            return covered(key, mx + nx, mz + nz) !== covered(key, mx - nx, mz - nz);
          });
          if (!rim) continue;
          // The length drawn along this edge, inside it.
          const along = drawn
            .filter((s) => s[1] === hi && s[4] === hi)
            .filter((s) =>
              [0, 3].every((o) => {
                const c =
                  (e.b[0] - e.a[0]) * ((s[o + 2] as number) - e.a[2]) - (e.b[2] - e.a[2]) * ((s[o] as number) - e.a[0]);
                const t =
                  (e.b[0] - e.a[0]) * ((s[o] as number) - e.a[0]) + (e.b[2] - e.a[2]) * ((s[o + 2] as number) - e.a[2]);
                return Math.abs(c) <= len && t >= -len && t <= len * len + len;
              }),
            )
            .reduce((acc, s) => acc + Math.hypot(s[3] - s[0], s[5] - s[2]), 0);
          expect(along, `${name} ${n.key} ${[...e.a, ...e.b].join(",")}`).toBeGreaterThan(len - 1);
        }
      });
    }
  }, 30_000);

  it("over the corpus: every top line left bounds its surface (one side floor of its kind, the other not)", () => {
    for (const [name, src] of EXAMPLES_LIST) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) continue;
      const nodes = replayPayload(buildMesh(r.scene), { title: name, svg: '<svg viewBox="0 0 1 1"/>' }).nodes;
      const lines = flatLines(nodes);
      const { covered, keyOf } = surfaces(nodes, lines);
      nodes.forEach((_, i) => {
        const fl = lines[i];
        if (!fl) return;
        const { hi, key } = keyOf(i);
        for (const s of segs(fl.own)) {
          if (s[1] !== hi || s[4] !== hi) continue;
          const len = Math.hypot(s[3] - s[0], s[5] - s[2]);
          if (len < 2 * MM) continue;
          const [nx, nz] = [(-(s[5] - s[2]) / len) * MM, ((s[3] - s[0]) / len) * MM];
          // Five places along it: a seam has floor of its kind on both sides at every one (a single
          // place can be a tangent point, as library's round reading room on the east aisle).
          const both = [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => {
            const [mx, mz] = [s[0] + (s[3] - s[0]) * f, s[2] + (s[5] - s[2]) * f];
            return covered(key, mx + nx, mz + nz) && covered(key, mx - nx, mz - nz);
          });
          expect(both.every(Boolean), `${name} ${nodes[i]?.key} ${s.join(",")}`).toBe(false);
        }
      });
    }
  }, 30_000);

  it("over the corpus: a node's edges are EdgesGeometry's at 30°, and none is lost or doubled", () => {
    for (const [name, src] of EXAMPLES_LIST) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) continue;
      const nodes = replayPayload(buildMesh(r.scene), { title: name, svg: '<svg viewBox="0 0 1 1"/>' }).nodes;
      const lines = flatLines(nodes);
      for (const [i, n] of nodes.entries()) {
        const fl = lines[i];
        if (!fl) continue;
        const geo = new BufferGeometry();
        geo.setAttribute("position", new BufferAttribute(new Float32Array(n.positions), 3));
        geo.setIndex([...n.indices]);
        const three = new EdgesGeometry(geo, 30).getAttribute("position").count / 2;
        expect(featureEdges(n).length, `${name} ${n.key}`).toBe(three);
        // Every edge's length is drawn by `own` and `shared` together at most once.
        const len = (s: Seg) => Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]);
        const total = featureEdges(n).reduce(
          (a, s) => a + Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]),
          0,
        );
        const drawn = [fl.own, ...fl.shared.map((s) => s.positions)].flatMap(segs).reduce((a, s) => a + len(s), 0);
        // A seam inside one node (a floor cut round a void) is dropped, never drawn twice.
        expect(drawn, `${name} ${n.key}`).toBeLessThan(total + 1);
      }
    }
  }, 30_000);

  it("leaves out the sides two floors share once both stand, and keeps them before", () => {
    // Drawn, the side faces under a seam leak through the floor seen at a grazing angle: a dotted
    // line along the very seam the outline no longer draws (museum-wings' galleries and corridor).
    const p = payloadOf(sourceOf("relational.arch"));
    const fixes = wallFaces(p.nodes, takesFlatLines);
    for (const key of ["L1/floor:living", "L1/floor:kitchen"]) {
      const i = p.nodes.findIndex((n) => n.key === key);
      const n = p.nodes[i];
      if (!n) throw new Error(key);
      expect(fixes[i]?.group, key).toBeGreaterThanOrEqual(0);
      /** Triangles standing in the plane x = 5000 mm, over plan y in (0, 4000) mm. */
      const onSeam = (mode: "joined" | "alone") => {
        const { positions, indices } = withFaces(n, fixes[i], mode);
        let count = 0;
        for (let t = 0; t < indices.length; t += 3) {
          const v = [0, 1, 2].map((k) => (indices[t + k] as number) * 3);
          const xs = v.map((o) => positions[o] as number);
          const ys = v.map((o) => positions[o + 1] as number);
          const zs = v.map((o) => positions[o + 2] as number);
          if (
            xs.every((x) => x === 5000 * MM) &&
            new Set(ys).size > 1 &&
            Math.max(...zs) > 0 &&
            Math.min(...zs) < 4000 * MM
          )
            count++;
        }
        return count;
      };
      expect(onSeam("joined"), key).toBe(0);
      expect(onSeam("alone"), key).toBeGreaterThan(0);
    }
  });
});
