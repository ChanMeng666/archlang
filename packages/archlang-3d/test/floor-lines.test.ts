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
import { featureEdges, flatLines, takesFlatLines } from "../src/replay/floor-lines.js";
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

  it("outlines only floors and site surfaces", () => {
    const p = payloadOf(sourceOf("garden-house.arch"));
    flatLines(p.nodes).forEach((fl, i) => {
      expect(fl !== undefined).toBe(
        takesFlatLines(p.nodes[i] as { kind: string }) && (p.nodes[i]?.positions.length ?? 0) > 0,
      );
    });
  });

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
        // Every edge's length is drawn by `own` and `shared` together, exactly once.
        const len = (s: Seg) => Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]);
        const total = featureEdges(n).reduce(
          (a, s) => a + Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]),
          0,
        );
        const drawn = [fl.own, ...fl.shared.map((s) => s.positions)].flatMap(segs).reduce((a, s) => a + len(s), 0);
        expect(Math.abs(drawn - total), `${name} ${n.key}`).toBeLessThan(1);
      }
    }
  });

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
