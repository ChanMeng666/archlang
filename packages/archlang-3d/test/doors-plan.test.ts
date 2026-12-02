/**
 * `--doors plan` (card A7; plan Q11): each swinging leaf stands at the pose the plan draws instead
 * of closed. On the whole corpus: every vertex of every swung leaf lies inside the quarter-disc the
 * core's `doorLeaves` gives that leaf (a probe on each corpus door), at the door's own heights; every
 * shell stays closed; a kind that sweeps no leaf keeps its closed panel and is ledgered; only door
 * nodes move; the replay's event table (its timing) is the closed build's; and the default build is
 * the closed one, byte for byte (the laneway pins in `mesh.test.ts`, `glb.test.ts` and
 * `replay.test.ts` hold it to the bytes). glTF-Validator on the swung GLBs is in `e2e/glb.e2e.ts`.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, KIND_PALETTE, type Mesh3D, type Pt, type Scene3D, timeline } from "../src/index.js";
import { bodyMaterialName, checkScene, checkShells } from "../src/node.js";
import { EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";

const plans: Array<readonly [string, string]> = [...EXAMPLES_LIST, ...Object.entries(STRESS_PLANS)];

const corpus = plans.map(([n, s]) => {
  const r = adaptPlan(s, { world: WORLD });
  if (!r.ok) throw new Error(`${n} refused: ${r.refusal.code}`);
  return { n, scene: r.scene, closed: buildMesh(r.scene), plan: buildMesh(r.scene, { doors: "plan" }) };
});

/** One micrometre: what rounding a corner to whole micrometres can move it. */
const SLACK = 1;

/** Is plan point `p` inside the closed quarter-disc swept about `h` from `f` (closed) to `e` (open)? */
function inSector(p: Pt, h: Pt, f: Pt, e: Pt): boolean {
  const v = [p[0] - h[0], p[1] - h[1]] as const;
  const c = [f[0] - h[0], f[1] - h[1]] as const;
  const o = [e[0] - h[0], e[1] - h[1]] as const;
  const r = Math.hypot(o[0], o[1]);
  if (Math.hypot(v[0], v[1]) > r + SLACK) return false;
  const cross = (a: readonly number[], b: readonly number[]): number =>
    (a[0] as number) * (b[1] as number) - (a[1] as number) * (b[0] as number);
  // On the open radius's side of the closed one and on the closed radius's side of the open one,
  // within a micrometre of either bounding radius.
  const sideC = Math.sign(cross(c, o));
  const sideO = Math.sign(cross(o, c));
  const offC = cross(c, v) / Math.hypot(c[0], c[1]);
  const offO = cross(o, v) / r;
  return (
    (Math.sign(offC) === sideC || Math.abs(offC) <= SLACK) && (Math.sign(offO) === sideO || Math.abs(offO) <= SLACK)
  );
}

const doorsOf = (scene: Scene3D) =>
  scene.levels.flatMap((lv) => lv.openings.filter((o) => o.kind === "door").map((o) => ({ lv, o })));
const nodeOf = (mesh: Mesh3D, level: number, id: string) =>
  mesh.nodes.find((x) => x.kind === "door" && x.level === level && x.id === id);

describe("--doors plan on the corpus", () => {
  it("Scene3D carries each leaf's open tip: as long as the leaf, square to it", () => {
    let leaves = 0;
    for (const { n, scene } of corpus) {
      for (const { o } of doorsOf(scene)) {
        for (const leaf of o.leaves ?? []) {
          // The writer always gives the open tip.
          expect(leaf, `${n} ${o.id}`).toHaveLength(3);
          const [h, f, e] = leaf as [Pt, Pt, Pt];
          leaves++;
          const c = [f[0] - h[0], f[1] - h[1]];
          const v = [e[0] - h[0], e[1] - h[1]];
          const lc = Math.hypot(c[0] as number, c[1] as number);
          expect(Math.abs(Math.hypot(v[0] as number, v[1] as number) - lc), `${n} ${o.id}`).toBeLessThanOrEqual(2);
          expect(
            Math.abs((c[0] as number) * (v[0] as number) + (c[1] as number) * (v[1] as number)) / lc,
          ).toBeLessThanOrEqual(2);
        }
      }
    }
    expect(leaves).toBeGreaterThan(100);
  });

  it("every swung leaf lies inside its swing sector, at its door's heights (a probe on each door)", () => {
    const outside: string[] = [];
    let probes = 0;
    for (const { n, scene, plan } of corpus) {
      for (const { lv, o } of doorsOf(scene)) {
        const leaves = o.leaves;
        if (!leaves) continue;
        const node = nodeOf(plan, lv.level, o.id);
        expect(node?.extras.pose, `${n} ${o.id}`).toBe("plan");
        expect(node?.shells.length, `${n} ${o.id}`).toBe(leaves.length);
        const head = Math.min(o.head, lv.walls.find((w) => w.id === o.host)?.height ?? o.head);
        node?.shells.forEach((s, i) => {
          const [h, f, e] = leaves[i] as [Pt, Pt, Pt];
          probes++;
          let reachesTip = false;
          for (let k = 0; k < s.positions.length; k += 3) {
            const p: Pt = [s.positions[k] as number, s.positions[k + 2] as number];
            const y = s.positions[k + 1] as number;
            if (!inSector(p, h, f, e)) outside.push(`${n} ${o.id} leaf ${i} (${p})`);
            if (y < lv.elevation + o.sill || y > lv.elevation + head) outside.push(`${n} ${o.id} leaf ${i} y ${y}`);
            if (p[0] === e[0] && p[1] === e[1]) reachesTip = true;
          }
          // Swung, not closed: the leaf reaches its open tip.
          if (!reachesTip) outside.push(`${n} ${o.id} leaf ${i} never reaches its open tip`);
        });
      }
    }
    expect(outside).toEqual([]);
    expect(probes).toBeGreaterThan(100);
  });

  it("every shell stays closed, with positive volume (V-GEO-02)", () => {
    for (const { n, plan } of corpus) expect(checkShells(plan).failures, n).toEqual([]);
  });

  it("a leaf the plan swings through a wall is built as drawn and ledgered (card A9)", () => {
    const through = corpus.flatMap(({ n, plan }) =>
      plan.assumptions.filter((a) => a.rule === "door-leaf-through-wall").map((a) => `${n} ${a.id}`),
    );
    // Two plans in the corpus do it. s5's door swings its leaf into its own curved host. aquarium's
    // `d_rot_n` sits on the rotunda's north point, where the straight partition along y = 6000 runs
    // tangent to the curve: the doorway's annular cut leaves that partition's body standing between
    // the cut's outer arc and the partition's north face, a sliver about 21 mm deep at the leaf's
    // mid-thickness line (y 5900 to 5920.8 at x 30580), and the leaf swung north crosses it. It always
    // did; the samples, 60 mm apart along the 1200 mm leaf, stepped over it until core card ARC1b
    // hung the leaf on the cut's jamb, 22.5 mm south of the tangent's, and one sample landed in it.
    expect(through).toEqual(["aquarium.arch d_rot_n", "s5-door-on-arc d1"]);
    // The node says so too: a GLB carries node extras, not the ledger.
    const flagged = corpus.flatMap(({ n, plan }) =>
      plan.nodes.filter((x) => x.extras.through_wall === true).map((x) => `${n} ${x.key}`),
    );
    expect(flagged).toEqual(["aquarium.arch L1/door:d_rot_n", "s5-door-on-arc L1/door:d1"]);
    for (const { closed } of corpus)
      expect(closed.assumptions.some((a) => a.rule === "door-leaf-through-wall")).toBe(false);
  });

  it("a kind that sweeps no leaf keeps its closed panel, ledgered; the pose is a user parameter", () => {
    const kinds = new Map<string, number>();
    for (const { n, scene, closed, plan } of corpus) {
      for (const { lv, o } of doorsOf(scene)) {
        const kind = o.doorKind ?? "hinged";
        kinds.set(
          `${kind}:${o.leaves ? "swung" : "closed"}`,
          (kinds.get(`${kind}:${o.leaves ? "swung" : "closed"}`) ?? 0) + 1,
        );
        if (o.leaves) continue;
        expect(nodeOf(plan, lv.level, o.id), `${n} ${o.id}`).toEqual(nodeOf(closed, lv.level, o.id));
        expect(
          plan.assumptions.some((a) => a.rule === "door-pose-plan-no-swing" && a.id === o.id),
          `${n} ${o.id}`,
        ).toBe(true);
      }
      expect(plan.assumptions.find((a) => a.kind === "door" && a.field === "pose" && a.id === undefined)).toEqual({
        kind: "door",
        field: "pose",
        value: "plan",
        provenance: "user-param",
        rule: "door-pose-plan",
      });
    }
    // Only hinged and double doors swing; sliding, barn, bifold, pocket and garage stay closed.
    for (const k of kinds.keys()) {
      const [kind, pose] = k.split(":");
      expect(pose, k).toBe(kind === "hinged" || kind === "double" ? "swung" : "closed");
    }
    expect([...kinds.keys()].filter((k) => k.endsWith(":closed")).length).toBeGreaterThan(0);
    expect(kinds.get("double:swung") ?? 0).toBeGreaterThan(0);
  });

  it("moves door nodes only, and leaves the replay's timing as it is", () => {
    for (const { n, closed, plan } of corpus) {
      expect(
        plan.nodes.map((x) => x.key),
        n,
      ).toEqual(closed.nodes.map((x) => x.key));
      plan.nodes.forEach((x, i) => {
        if (x.kind !== "door") expect(x, `${n} ${x.key}`).toEqual(closed.nodes[i]);
      });
      expect(timeline(plan), n).toEqual(timeline(closed));
    }
  });

  it("a pre-A7 Scene3D (leaves without their open tip) builds its doors closed under plan, ledgered", () => {
    const lane = corpus.find((c) => c.n === "laneway-house.arch");
    const old = structuredClone(lane?.scene) as Scene3D;
    for (const lv of old.levels)
      for (const o of lv.openings) if (o.leaves) o.leaves = o.leaves.map((l) => [l[0], l[1]]);
    const m = buildMesh(old, { doors: "plan" });
    expect(m.nodes.filter((x) => x.kind === "door")).toEqual(lane?.closed.nodes.filter((x) => x.kind === "door"));
    const ledgered = m.assumptions.filter((a) => a.rule === "door-pose-plan-no-swing").map((a) => a.id);
    expect(ledgered.sort()).toEqual(["d_bath", "d_bed", "d_front", "d_garden"]);
  });

  it("the default is the closed build, byte for byte", () => {
    for (const { n, scene, closed } of corpus) {
      expect(JSON.stringify(buildMesh(scene, { doors: "closed" })), n).toBe(JSON.stringify(closed));
      expect(closed.assumptions.some((a) => a.rule === "door-pose-closed")).toBe(true);
      // The leaf is the door's own node; its lining and casing (card RM8.6) are parts with no pose.
      expect(
        closed.nodes.filter((x) => x.kind === "door" && x.part === undefined).every((x) => x.extras.pose === "closed"),
        n,
      ).toBe(true);
    }
  });
});

/**
 * The core's `glazed_sliding` kind (issue #369). The list the validator holds is pinned here: a core
 * kind missing from it fails `V-SCH-01`. Card SR0b: the core draws its panels in glass, so the
 * package builds each as a glass pane in a slim frame where `sliding` builds an opaque panel (it
 * once built the same opaque panel, which read as a garage door). Only the door's own nodes and its
 * one ledger row differ from `sliding`'s build.
 */
describe("a `door glazed_sliding`", () => {
  const plan = (kind: string): string => `plan "G" {
  units mm
  room id=r at (0,0) size 6000x4000 uses living
  walls from rooms exterior 300 partition 100
  door on r.left at center width 1000 swing inward
  door id=t ${kind} on r.bottom at center width 2400 slide right open 0.25
}
`;
  const built = (kind: string) => {
    const r = adaptPlan(plan(kind));
    if (!r.ok) throw new Error(r.refusal.code);
    return { scene: r.scene, mesh: buildMesh(r.scene, { doors: "plan" }) };
  };

  /** Door `t`'s leaf nodes: every node of it but its trim (`lining`, `casing`), in key order. */
  const doorNodes = (m: Mesh3D) =>
    m.nodes.filter((n) => n.kind === "door" && n.id === "t" && n.part !== "lining" && n.part !== "casing");
  const glassy = (m: Mesh3D) => m.nodes.filter((n) => bodyMaterialName(n).endsWith(":glass"));

  it("passes the scene check, and builds a glass pane in a frame where `sliding` builds a panel", () => {
    const glazed = built("glazed_sliding");
    const sliding = built("sliding");
    expect(checkScene(glazed.scene).ok).toBe(true);
    // The pane and the frame, each carrying the kind and the closed pose (no swing to pose).
    const own = doorNodes(glazed.mesh);
    expect(own.map((n) => n.part)).toEqual(["frame", "glass"]);
    for (const n of own) expect(n.extras).toMatchObject({ door_kind: "glazed_sliding", pose: "closed" });
    // The glass is written in the windows' glass, translucent; the frame in their bronze.
    expect(own.map(bodyMaterialName)).toEqual(["door:frame", "door:glass"]);
    expect(KIND_PALETTE["door:glass"]).toBe(KIND_PALETTE["window:glass"]);
    expect(KIND_PALETTE["door:glass"].alpha).toBeLessThan(1);
    expect(KIND_PALETTE["door:frame"]).toBe(KIND_PALETTE["window:frame"]);
    // A plain sliding door has one opaque panel and no glass of its own.
    expect(doorNodes(sliding.mesh).map((n) => n.part)).toEqual([undefined]);
    expect(doorNodes(sliding.mesh).map(bodyMaterialName)).toEqual(["door"]);
    expect(glassy(sliding.mesh).filter((n) => n.kind === "door")).toEqual([]);
    expect(
      glassy(glazed.mesh)
        .filter((n) => n.kind === "door")
        .map((n) => n.key),
    ).toEqual([`L${glazed.scene.levels[0]!.level}/door:t:glass`]);
    // Closed, whole-micrometre shells: one pane; two stiles, the meeting stile and two rails.
    const [frame, pane] = own;
    expect(pane!.shells).toHaveLength(1);
    expect(frame!.shells).toHaveLength(5);
    expect(checkShells({ ...glazed.mesh, nodes: own }).failures).toEqual([]);
    for (const n of own) for (const s of n.shells) expect(s.positions.every(Number.isInteger), n.key).toBe(true);
    // The frame's depth is the leaf's (40 mm), the pane's 16 mm, both centred on the leaf's line.
    const across = (s: { positions: number[] }) => {
      const ys = s.positions.filter((_, k) => k % 3 === 2);
      return Math.max(...ys) - Math.min(...ys);
    };
    const leaf = doorNodes(sliding.mesh)[0]!.shells[0]!;
    expect(across(pane!.shells[0]!)).toBe(16_000);
    expect(frame!.shells.map(across)).toEqual(Array(5).fill(across(leaf)));
    // Nothing else moves: every other node (the door's trim too) is `sliding`'s, and the ledger
    // gains the one row.
    const rest = (m: Mesh3D): string => {
      const leaves = new Set(doorNodes(m));
      return JSON.stringify(m.nodes.filter((n) => !leaves.has(n)));
    };
    expect(rest(glazed.mesh)).toBe(rest(sliding.mesh));
    const extra = glazed.mesh.assumptions.filter(
      (a) => !sliding.mesh.assumptions.some((b) => JSON.stringify(a) === JSON.stringify(b)),
    );
    expect(extra).toEqual([
      {
        kind: "door",
        id: "t",
        field: "glazed_mm",
        value: { frame: [40, 40], glass: 16, panels: 2 },
        provenance: "default",
        rule: "door-glazed-frame-default",
      },
    ]);
  });
});
