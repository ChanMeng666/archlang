/**
 * Where the plan stands a window's or a door's frame in the thickness of its wall, with `reveal` and `frame`
 * (RM9.1114, design `docs/plans/product-roadmap/design/opening-depth.md`): the preview's frame, glass, leaf, lining,
 * sill and board, and a section through them. Every expected number is worked out by hand from the plan beside it; the
 * plans that write neither clause keep their own pins (`test/pins.ts`).
 */
import { describe, expect, it } from "vitest";
import {
  buildMesh,
  drawView,
  type Mesh3D,
  type MeshNode,
  type Opening,
  type Scene3D,
  adaptPlan,
} from "../src/index.js";
import { leafMotion } from "../src/replay/leaves.js";

const plan = (body: string): string => `plan "F" {\n  units mm\n${body}\n}\n`;
/** The design's house: the north wall's faces at y -720 and 0, the south wall's at 4000 and 4720. */
const house = (body: string): string =>
  plan(`  room id=stube at (0,0) size 5000x4000 label "Stube" uses living
  room id=kammer at (5000,0) size 4000x4000 label "Kammer" uses bedroom
  wall id=w_n exterior thickness 720 { (-360,-360) (9360,-360) }
  wall id=w_e exterior thickness 660 { (9330,-360) (9330,4360) }
  wall id=w_s exterior thickness 720 { (9360,4360) (-360,4360) }
  wall id=w_w exterior thickness 720 { (-360,4360) (-360,-360) }
  wall id=p partition thickness 400 { (5000,0) (5000,4000) }
${body}`);
const SET_BACK = "reveal outside 100 frame 70";
const w1 = (clauses: string): string => house(`  window id=w1 on w_n at 2500 width 1200 ${clauses}`);
const front = (clauses: string, kind = "", swing = "swing inward"): string =>
  house(`  door id=front ${kind} on w_s at 7000 width 1000 ${swing} ${clauses}`);

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r.scene;
}
const openingOf = (source: string): Opening => sceneOf(source).levels[0]!.openings[0]!;
const meshOf = (source: string, opts: Parameters<typeof buildMesh>[1] = {}): Mesh3D => buildMesh(sceneOf(source), opts);
type Box = [x: [number, number], z: [number, number], y: [number, number]];
/** Each shell of a part as its box in mm: along plan x, up, and along plan y. */
function boxes(m: Mesh3D, key: string): Box[] {
  const n = m.nodes.find((x: MeshNode) => x.key === key);
  return (n?.shells ?? []).flatMap((s) =>
    s
      ? [
          [0, 1, 2].map((k) => {
            const v = s.positions.filter((_, i) => i % 3 === k);
            return [Math.min(...v) / 1000, Math.max(...v) / 1000];
          }) as unknown as Box,
        ]
      : [],
  );
}
/** From the least to the most a part reaches across an east-west wall. */
const across = (m: Mesh3D, key: string): [number, number] | undefined => {
  const y = boxes(m, key).map((b) => b[2]);
  return y.length ? [Math.min(...y.map((v) => v[0])), Math.max(...y.map((v) => v[1]))] : undefined;
};
const window = (m: Mesh3D, part: string) => across(m, `L1/window:w1:${part}`);

describe("a window", () => {
  it.each([
    // The outer face is at -720 and the inner at 0; a sill 144 proud of the one and a board 30 past the other.
    ["reveal outside 100 frame 70", [-620, -550], [-864, -620], [-550, 30], [-550, 0]],
    ["reveal outside 0 frame 70", [-720, -650], [-864, -720], [-650, 30], [-650, 0]],
    ["reveal inside 0 frame 70", [-70, 0], [-864, -70], [0, 30], undefined],
    ["frame 90", [-405, -315], [-864, -405], [-315, 30], [-315, 0]],
    ["reveal stube 200", [-260, -200], [-864, -260], [-200, 30], [-200, 0]],
    ["frame 720", [-720, 0], [-864, -720], [0, 30], undefined],
  ] as const)("%s: the frame, the sill and the board meet", (clauses, frame, sill, board, reveal) => {
    const m = meshOf(w1(clauses));
    expect(window(m, "frame")).toEqual(frame);
    expect(window(m, "sill")).toEqual(sill);
    expect(window(m, "board")).toEqual(board);
    expect(window(m, "reveal")).toEqual(reveal);
    const middle = (frame[0] + frame[1]) / 2;
    expect(window(m, "glass")).toEqual([middle - 8, middle + 8]);
    // No two parts stand in one another, and none lies in the plane of another's face over the same area.
    const parts = ["frame", "sill", "board", "reveal"].map((p) => boxes(m, `L1/window:w1:${p}`));
    for (const [i, a] of parts.entries())
      for (const b of parts.slice(i + 1))
        for (const p of a)
          for (const q of b) {
            const shared = [0, 1, 2].map((k) => Math.min(p[k]![1], q[k]![1]) - Math.max(p[k]![0], q[k]![0]));
            expect(
              shared.some((v) => v <= 0),
              JSON.stringify([p, q]),
            ).toBe(true);
          }
  });

  it("the cut, the jambs and the centre stay, and nothing else of the scene changes", () => {
    const bare = (src: string) =>
      JSON.stringify(sceneOf(src), (k, v) => (k === "span" || k === "frame" || k === "sourceHash" ? undefined : v));
    expect(openingOf(w1(SET_BACK)).frame).toEqual({ offset: -225_000, depth: 70_000 });
    expect(openingOf(w1("")).frame).toBeUndefined();
    const levels = (src: string) => JSON.parse(bare(src)).levels;
    expect(levels(w1(SET_BACK))).toEqual(levels(w1("")));
    const rules = (src: string) => sceneOf(src).meta.assumptions.map((a) => a.rule);
    expect(rules(w1(SET_BACK))).toEqual(rules(w1("")));
  });

  it("in a curved wall the frame follows the arc at its own radius", () => {
    // Faces at radius 3000 and 3720.
    const round = (clauses: string): string =>
      plan(`  room id=a circle at (0,0) radius 3000 uses living
  wall id=c exterior thickness 720 { (3360,0) arc (-3360,0) radius 3360 arc (3360,0) radius 3360 }
  window id=w1 on c at 25% width 1200 ${clauses}`);
    const radii = (src: string, part: string): [number, number] | undefined => {
      const n = meshOf(src).nodes.find((x) => x.key === `L1/window:w1:${part}`);
      const r = (n?.shells ?? []).flatMap((s) =>
        s
          ? s.positions.flatMap((_, i) =>
              i % 3 === 0 ? [Math.hypot(s.positions[i]!, s.positions[i + 2]!) / 1000] : [],
            )
          : [],
      );
      return r.length ? [Math.round(Math.min(...r)), Math.round(Math.max(...r))] : undefined;
    };
    expect(radii(round(""), "frame")).toEqual([3330, 3390]);
    expect(radii(round(SET_BACK), "frame")).toEqual([3550, 3620]);
    expect(radii(round(SET_BACK), "glass")).toEqual([3577, 3593]);
    expect(radii(round(SET_BACK), "sill")).toEqual([3620, 3720]);
    expect(radii(round(SET_BACK), "board")).toEqual([3000, 3550]);
    expect(radii(round("reveal inside 0 frame 70"), "frame")).toEqual([3000, 3070]);
    expect(radii(round("reveal inside 0 frame 70"), "reveal")).toBeUndefined();
    // Flush with a face: the sill and the board still meet it, and reach past the wall.
    expect(radii(round("reveal outside 0 frame 70"), "sill")![0]).toBe(3720);
    expect(radii(round("reveal outside 0 frame 70"), "board")![1]).toBe(3650);
  });

  it("two windows at a corner meet at the frame's own corner", () => {
    const src = plan(`  room id=r at (0,0) size 4000x3000 uses living
  walls from rooms exterior 480 partition 100
  window id=w1 on r.top at corner r.right width 1500 ${SET_BACK}
  window id=e on r.right at corner r.top width 1500 ${SET_BACK}`);
    const m = meshOf(src);
    // The faces are at y -240 and x 4240; 100 in and 70 deep.
    const top = boxes(m, "L1/window:w1:frame");
    const side = boxes(m, "L1/window:e:frame");
    expect(Math.min(...top.map((b) => b[2][0]))).toBe(-140);
    expect(Math.max(...top.map((b) => b[2][1]))).toBe(-70);
    expect(Math.max(...top.map((b) => b[0][1]))).toBe(4140);
    expect(Math.max(...side.map((b) => b[0][1]))).toBe(4140);
    expect(Math.min(...side.map((b) => b[2][0]))).toBe(-140);
  });

  it("each instance of a component placed twice, turned and mirrored", () => {
    for (const how of ["", " rotate 90", " rotate 180", " mirror x", " mirror y"]) {
      const src = plan(`  component c() {
    room id=a at (0,0) size 4000x4000 uses living
    walls from rooms exterior 480 partition 100
    window id=w1 on a.top at center width 1200 ${SET_BACK}
  }
  place c() as p at (1000,1000)${how}`);
      const s = sceneOf(src);
      const o = s.levels[0]!.openings[0]!;
      const room = s.levels[0]!.floors[0]!.polygon.outer;
      const mid = [0, 1].map((k) => (Math.min(...room.map((p) => p[k]!)) + Math.max(...room.map((p) => p[k]!))) / 2);
      const [j0, j1] = o.jambs;
      const len = Math.hypot(j1[0] - j0[0], j1[1] - j0[1]);
      const n = [-(j1[1] - j0[1]) / len, (j1[0] - j0[0]) / len];
      // Whichever way the wall runs, the frame is off the centreline away from the room.
      const away = Math.sign(n[0]! * (o.centre[0] - mid[0]!) + n[1]! * (o.centre[1] - mid[1]!));
      expect(o.frame, how).toEqual({ offset: away * 105_000, depth: 70_000 });
    }
  });
});

describe("a door", () => {
  const leaf = "L1/door:front";
  const lining = "L1/door:front:lining";

  it("closed, its leaf stands at the frame and closes on the lining behind it", () => {
    const m = meshOf(front(SET_BACK));
    // The middle at 4720 - 135, 40 of leaf; the frame ends at 4620.
    expect(across(m, leaf)).toEqual([4565, 4605]);
    expect(across(m, lining)).toEqual([4605, 4620]);
    const out = meshOf(front(SET_BACK, "", "swing outward"));
    expect(across(out, lining)).toEqual([4550, 4565]);
    // Set back from both faces it has no casing.
    expect(m.nodes.some((n) => n.key === "L1/door:front:casing")).toBe(false);
  });

  it("a casing only on a face the frame is flush with", () => {
    for (const [clauses, want] of [
      ["reveal inside 0 frame 70", [3980, 4000]],
      ["reveal outside 0 frame 70", [4720, 4740]],
      ["frame 720", [3980, 4740]],
    ] as const)
      expect(across(meshOf(front(clauses)), "L1/door:front:casing"), clauses).toEqual(want);
  });

  it("opens without crossing its lining, as the plan draws it and in the preview", () => {
    for (const kind of ["", "double"])
      for (const swing of ["swing inward", "swing outward"])
        for (const clauses of [SET_BACK, "reveal inside 0 frame 70", "reveal outside 0 frame 200", "frame 720"]) {
          const src = front(clauses, kind, swing);
          const lined = boxes(meshOf(src), lining);
          expect(lined.length).toBeGreaterThan(0);
          const open = boxes(meshOf(src, { doors: "plan" }), leaf);
          expect(open).toHaveLength(kind ? 2 : 1);
          const meets = (b: readonly (readonly number[])[], l: Box): boolean =>
            [0, 2].every((k) => Math.min(b[k]![1]!, l[k]![1]) - Math.max(b[k]![0]!, l[k]![0]) > 0.5);
          for (const b of open) for (const l of lined) expect(meets(b, l), `${kind} ${swing} ${clauses}`).toBe(false);
          // The preview turns the closed slab about its hinge: points of it, at every tenth of the way.
          const o = openingOf(src);
          for (const [i, [h, f]] of (o.leaves as [[number, number], [number, number]][]).entries()) {
            const motion = leafMotion(o, i);
            const [dx, dy] = [f[0] - h[0], f[1] - h[1]];
            const len = Math.hypot(dx, dy);
            for (let t = 0; t <= 10; t++) {
              const { pivot, angle } = motion(t / 10);
              for (let u = 0; u <= 20; u++)
                for (const side of [-19, 0, 19]) {
                  const x = h[0] / 1000 + (dx / 1000) * (u / 20) - (dy / len) * side - pivot.x * 1000;
                  const y = h[1] / 1000 + (dy / 1000) * (u / 20) + (dx / len) * side - pivot.z * 1000;
                  const px = pivot.x * 1000 + x * Math.cos(angle) + y * Math.sin(angle);
                  const py = pivot.z * 1000 - x * Math.sin(angle) + y * Math.cos(angle);
                  for (const l of lined) {
                    const inside = px > l[0][0] + 0.5 && px < l[0][1] - 0.5 && py > l[2][0] + 0.5 && py < l[2][1] - 0.5;
                    expect(inside, `${kind} ${swing} ${clauses} at ${t}: ${px} ${py}`).toBe(false);
                  }
                }
            }
          }
        }
  });

  it.each(["sliding", "glazed_sliding", "pocket", "bifold"])("a %s door's panels stand in its frame", (kind) => {
    for (const doors of ["closed", "plan"] as const)
      for (const [clauses, lo, hi] of [
        [SET_BACK, 4550, 4620],
        ["reveal inside 0 frame 20", 4000, 4020],
      ] as const) {
        const m = meshOf(front(clauses, kind, ""), { doors });
        const keys = m.nodes
          .filter((n) => n.id === "front" && !["lining", "casing"].includes(n.part ?? ""))
          .map((n) => n.key);
        expect(keys.length).toBeGreaterThan(0);
        for (const key of keys) {
          const [a, b] = across(m, key)!;
          expect([a >= lo, b <= hi], `${doors} ${clauses} ${key}: ${a} ${b}`).toEqual([true, true]);
        }
      }
  });

  it("a frame shallower than a leaf has one as deep as it, and the ledger says so", () => {
    const m = meshOf(front("reveal inside 0 frame 30"));
    expect(across(m, leaf)).toEqual([4000, 4030]);
    expect(m.assumptions.find((a) => a.rule === "door-leaf-thinner")).toMatchObject({ id: "front", value: 30 });
  });
});

describe("the drawings", () => {
  /** The heights a section's cut joinery lines stand at, in mm from the wall's outer face. */
  const joinery = (clauses: string): number[] => {
    const src = `${w1(clauses).trimEnd().slice(0, -1)}  section A (2140,-1500)->(2140,5500) look west\n}\n`;
    const d = drawView(src, { kind: "section" });
    if (!d.ok) throw new Error(d.refusal.message);
    const by = Number(d.sheet.scale.slice(2));
    const path = (name: string) => new RegExp(`class="${name}" d="([^"]*)"`).exec(d.svg)?.[1] ?? "";
    const verticals = (name: string) => [...path(name).matchAll(/M(-?[\d.]+) -?[\d.]+V/g)].map((m) => Number(m[1]));
    const face = Math.max(...verticals("cut"));
    return [...new Set(verticals("cut-secondary").map((x) => Math.round((face - x) * by)))].sort((a, b) => a - b);
  };
  it("a section through the window has its frame where the plan says", () => {
    // 100 to the frame and 70 of it, the glass 16 about its middle; then 550 to the inner face.
    expect(joinery(SET_BACK)).toEqual(expect.arrayContaining([100, 127, 143, 170]));
    expect(joinery("")).toEqual(expect.arrayContaining([330, 352, 368, 390]));
    expect(joinery(SET_BACK)).not.toContain(330);
  });
  it("an elevation looks along the depth, and shows no new line", () => {
    const elevation = (clauses: string): string => {
      const d = drawView(w1(clauses), { kind: "elevation", side: "north" });
      if (!d.ok) throw new Error(d.refusal.message);
      return d.svg.replace(/<metadata>.*?<\/metadata>/gs, "");
    };
    expect(elevation(SET_BACK).match(/[MLHV]/g)!.length).toBe(elevation("").match(/[MLHV]/g)!.length);
  });
});
