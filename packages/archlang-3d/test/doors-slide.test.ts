/**
 * `--doors plan` on a door that slides (card RM9.145, issue #1605): its leaves stand at the door's
 * `open`, where the plan draws them. The oracle is the core's own drawing: every leaf the core draws
 * (`toScene`'s stroked door polygons) is matched with one built leaf, end for end along the wall and
 * on the same side of it, for each kind, side, face and opening, on straight, turned and mirrored
 * walls. Then what the card asks for: an open leaf stands clear of the doorway, on the wall's face
 * (`barn`) or in it (`pocket`), and nothing else moves.
 */
import { toScene } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D, type Opening, type Pt, type Scene3D } from "../src/index.js";
import { mirroredDoors } from "../src/adapter/adapt.js";
import { slidLeaves } from "../src/mesh/door-slide.js";
import { checkScene, checkShells } from "../src/node.js";
import { EXAMPLE_FILES, EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";

const SLIDING = new Set(["sliding", "glazed_sliding", "barn", "pocket"]);

function adapted(source: string) {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${JSON.stringify(r.refusal.diagnostics)}`);
  return r;
}

/** One 200 mm wall ring with door `d` on its first side, which runs along `(dx, dy)`. */
const ring = (kind: string, clauses: string, [dx, dy]: readonly [number, number] = [1, 0]): string => {
  const p = (u: number, v: number): string => `(${u * dx - v * dy},${u * dy + v * dx})`;
  return `plan "S" {
  units mm
  wall id=w exterior thickness 200 { ${p(0, 0)} ${p(10000, 0)} ${p(10000, 6000)} ${p(0, 6000)} close }
  door id=d ${kind} at ${p(5000, 0)} width 2000 wall w ${clauses}
}
`;
};

/** A leaf's two ends along `u` and its mid-line across, from plan points in µm, in door `o`'s frame. */
function inFrame(o: Opening, pts: readonly Pt[]): { u0: number; u1: number; v: number } {
  const [a, b] = o.jambs;
  const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [ux, uy] = [(b[0] - a[0]) / w, (b[1] - a[1]) / w];
  const us = pts.map(([x, y]) => (x - a[0]) * ux + (y - a[1]) * uy);
  const vs = pts.map(([x, y]) => -(x - a[0]) * uy + (y - a[1]) * ux);
  return { u0: Math.min(...us), u1: Math.max(...us), v: (Math.min(...vs) + Math.max(...vs)) / 2 };
}

/** The leaves the core draws: the stroked four-cornered polygons of its door layer (the opening's cover has no stroke). */
const drawnLeaves = (r: ReturnType<typeof adapted>, o: Opening) =>
  toScene(r.storeys[0]!.ir)
    .nodes.flatMap((n) =>
      n.layer === "doors" && n.prim.t === "polygon" && n.prim.pts.length === 4 && n.paint.stroke ? [n.prim.pts] : [],
    )
    .map((pts) =>
      inFrame(
        o,
        pts.map((p): Pt => [p.x * 1000, p.y * 1000]),
      ),
    );

const leafNodes = (m: Mesh3D, id: string) =>
  m.nodes.filter((n) => n.kind === "door" && n.id === id && n.part !== "lining" && n.part !== "casing");

/** A shell's corners in plan. */
const planPts = (ps: readonly number[]): Pt[] =>
  ps.flatMap((x, k) => (k % 3 === 0 ? [[x, ps[k + 2] as number] as Pt] : []));

/** The foot and head of door `d`'s leaf, its lite apart. */
const heights = (m: Mesh3D) => {
  const ys = leafNodes(m, "d")
    .filter((n) => n.part !== "glass")
    .flatMap((n) => n.shells.flatMap((s) => s.positions.filter((_, k) => k % 3 === 1)));
  return [Math.min(...ys), Math.max(...ys)];
};

/** The built leaves: a shell each, or a glazed panel's four frame members together. */
function builtLeaves(m: Mesh3D, o: Opening) {
  const nodes = leafNodes(m, o.id);
  const frame = nodes.find((n) => n.part === "frame");
  if (!frame) return nodes.flatMap((n) => n.shells.map((s) => inFrame(o, planPts(s.positions))));
  return [0, 4].map((i) =>
    inFrame(
      o,
      frame.shells.slice(i, i + 4).flatMap((s) => planPts(s.positions)),
    ),
  );
}

const doorOf = (scene: Scene3D, id = "d"): Opening =>
  scene.levels.flatMap((l) => l.openings).find((o) => o.id === id) as Opening;

/** Every built leaf of door `id` is a drawn one: the same two ends (within 2 µm) on the same side. */
function expectAsDrawn(r: ReturnType<typeof adapted>, id: string, name: string) {
  const o = doorOf(r.scene, id);
  const built = builtLeaves(buildMesh(r.scene, { doors: "plan" }), o);
  const want = drawnLeaves(r, o);
  expect(built.length, name).toBe(want.length);
  expect(want.length, name).toBeGreaterThan(0);
  const side = (v: number): number => (Math.abs(v) < 2 ? 0 : Math.sign(v));
  const key = (l: { u0: number; v: number }): number => l.u0 * 10 + side(l.v);
  const sorted = (ls: typeof want) => [...ls].sort((p, q) => key(p) - key(q));
  sorted(want).forEach((w, k) => {
    const b = sorted(built)[k]!;
    expect(Math.abs(b.u0 - w.u0), `${name} leaf ${k} start`).toBeLessThanOrEqual(2);
    expect(Math.abs(b.u1 - w.u1), `${name} leaf ${k} end`).toBeLessThanOrEqual(2);
    expect(side(b.v), `${name} leaf ${k} side`).toBe(side(w.v));
  });
}

describe("--doors plan stands a sliding door's leaves where the core draws them", () => {
  const clauses = [
    ...["sliding", "glazed_sliding", "pocket"].flatMap((k) => ["left", "right"].map((s) => [k, `slide ${s}`] as const)),
    ["pocket", "slide both"] as const,
    ...["left", "right", "both"].flatMap((s) => ["in", "out"].map((f) => ["barn", `swing ${f} slide ${s}`] as const)),
  ];
  const ways = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0.6, 0.8],
  ] as const;

  it.each(clauses)("%s %s", (kind, clause) => {
    for (const way of ways)
      for (const open of [undefined, 0, 0.3, 1]) {
        const r = adapted(ring(kind, `${clause}${open === undefined ? "" : ` open ${open}`}`, way));
        const name = `${kind} ${clause} open ${open} along ${way}`;
        expect(doorOf(r.scene).open, name).toBe(open ?? 0.5);
        expect(checkScene(r.scene).ok, name).toBe(true);
        expectAsDrawn(r, "d", name);
        const m = buildMesh(r.scene, { doors: "plan" });
        expect(checkShells(m).failures, name).toEqual([]);
        for (const n of leafNodes(m, "d")) expect(n.extras, name).toMatchObject({ pose: "plan", open: open ?? 0.5 });
        // As tall as the closed leaf, and a lite on its own frame's mid-line.
        expect(heights(m), name).toEqual(heights(buildMesh(r.scene)));
        const lites = leafNodes(m, "d").filter((n) => n.part === "glass");
        const vs = lites.flatMap((n) => n.shells.map((s) => inFrame(doorOf(r.scene), planPts(s.positions)).v));
        if (kind === "glazed_sliding") expect(vs, name).toEqual(builtLeaves(m, doorOf(r.scene)).map((l) => l.v));
      }
  });

  it("a mirrored place swaps a bypass door's tracks, as the drawing does", () => {
    const src = (frame: string, kind: string): string => `plan "M" {
  units mm
  component unit() {
    wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    door id=d ${kind} at (3000,0) width 2000 wall w slide right open 0.25
  }
  place unit() as a at (0,0)${frame}
}
`;
    for (const kind of ["sliding", "glazed_sliding", "pocket", "barn"]) {
      for (const frame of ["", " mirror x", " mirror y", " rotate 90 mirror x"]) {
        const r = adapted(src(frame, kind));
        const o = r.scene.levels[0]!.openings[0]!;
        expect(o.mirror, `${kind}${frame}`).toBe(
          frame.includes("mirror") && kind.endsWith("sliding") ? true : undefined,
        );
        expectAsDrawn(r, o.id, `${kind}${frame}`);
      }
    }
  });

  it("a sliding door on no wall leaves the other doors of its storey open", () => {
    const r = adapted(`plan "P" {
  units mm
  component unit() {
    wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    door id=d sliding at (3000,0) width 2000 wall w slide right open 0.25
  }
  component loose() { door sliding at (0,0) width 900 }
  place unit() as a at (0,0) mirror x
  place loose() as b at (20000,0)
}
`);
    expect(r.scene.levels[0]!.openings.map((o) => [o.id, o.open, o.mirror])).toEqual([["a.d", 0.25, true]]);
  });

  it("reads the tracks of a mirrored storey that Plan JSON refuses to carry", () => {
    const name = "showcase/row-houses.arch";
    const r = adapted(EXAMPLE_FILES[name] as string);
    const doors = r.scene.levels[0]!.openings.filter((o) => o.doorKind === "glazed_sliding");
    expect(doors.map((o) => [o.id, o.open, o.mirror])).toEqual(
      [1, 2, 3, 4, 5].map((k) => [`h${k}.d_garden`, 0.5, k % 2 === 0 ? true : undefined]),
    );
  });

  it("never opens more of the doorway than the half the core's estimate starts from (RM9.949)", () => {
    for (const kind of ["sliding", "glazed_sliding"]) {
      for (const open of [0, 0.5, 1]) {
        const r = adapted(ring(kind, `slide right open ${open}`));
        const o = doorOf(r.scene);
        const spans = (slidLeaves(o, 200_000) ?? []).map(({ a, b }) => inFrame(o, [a, b]));
        expect(spans).toHaveLength(2);
        const covered = Math.max(...spans.map((l) => l.u1)) - Math.min(...spans.map((l) => l.u0));
        expect(2_000_000 - covered, `${kind} ${open}`).toBe(open * 900_000);
        expect(2_000_000 - covered).toBeLessThanOrEqual(1_000_000);
      }
    }
  });

  it("without the reflection a bypass door carries no `open` and stays closed, ledgered", () => {
    const r = adapted(ring("sliding", "slide left"));
    const old = structuredClone(r.scene);
    delete doorOf(old).open;
    const m = buildMesh(old, { doors: "plan" });
    expect(leafNodes(m, "d")).toEqual(leafNodes(buildMesh(r.scene), "d"));
    expect(m.assumptions.filter((a) => a.rule === "door-pose-plan-no-swing").map((a) => a.id)).toEqual(["d"]);
  });
});

describe("the four panels of `glazed_sliding … slide both` (card RM9.1063)", () => {
  it.each([0, 0.5, 1])("are not opened yet: closed under `--doors plan` at `open %s`, and ledgered", (open) => {
    const { scene } = adapted(ring("glazed_sliding", `slide both open ${open}`));
    const [plan, closed] = [buildMesh(scene, { doors: "plan" }), buildMesh(scene)];
    expect(slidLeaves(doorOf(scene), 200_000)).toBeNull();
    expect(leafNodes(plan, "d").length).toBeGreaterThan(0);
    expect(leafNodes(plan, "d")).toEqual(leafNodes(closed, "d"));
    const rule = "door-pose-plan-no-swing";
    expect(plan.assumptions.filter((a) => a.rule === rule)).toMatchObject([{ id: "d", value: "closed" }]);
    // Four panels of glass stand in the closed door.
    expect(leafNodes(closed, "d").find((n) => n.part === "glass")!.shells).toHaveLength(4);
    for (const m of [plan, closed])
      expect(m.assumptions.find((a) => a.field === "glazed_mm")).toMatchObject({ id: "d", value: { panels: 4 } });
    const one = buildMesh(adapted(ring("glazed_sliding", "slide left")).scene);
    expect(one.assumptions.find((a) => a.field === "glazed_mm")).toMatchObject({ value: { panels: 2 } });
  });
});

describe("an open leaf clears the doorway (issue #1605)", () => {
  const WIDTH = 2_000_000;
  const HALF_WALL = 100_000;
  const at = (kind: string, clauses: string) => {
    const r = adapted(ring(kind, clauses));
    const o = doorOf(r.scene);
    return builtLeaves(buildMesh(r.scene, { doors: "plan" }), o);
  };

  it("two leaves, `barn slide both open 1`: one parked on the wall face past each jamb", () => {
    const [a, b, ...rest] = at("barn", "slide both open 1");
    expect(rest).toEqual([]);
    // Each leaf is half the doorway and a tenth, wholly past its own jamb, on one face of the wall.
    expect(a!.u1).toBeLessThanOrEqual(0);
    expect(b!.u0).toBeGreaterThanOrEqual(WIDTH);
    expect([a!.u1 - a!.u0, b!.u1 - b!.u0]).toEqual([1_100_000, 1_100_000]);
    for (const l of [a!, b!]) expect(Math.abs(l.v)).toBe(HALF_WALL + 20_000 + 20_000);
    expect(a!.v).toBe(b!.v);
  });

  it("one leaf, `barn slide right open 1`: parked past the end jamb", () => {
    const [a, ...rest] = at("barn", "slide right open 1");
    expect(rest).toEqual([]);
    // The leaf laps both jambs by a twentieth of its doorway, so an open one still laps this one.
    expect([a!.u0, a!.u1]).toEqual([1_900_000, 4_100_000]);
    expect(Math.abs(a!.v)).toBeGreaterThan(HALF_WALL);
  });

  it("a pocket's leaves are in the wall: one, and two", () => {
    const one = at("pocket", "slide left open 1");
    expect(one).toHaveLength(1);
    expect(one[0]!.u1).toBeLessThanOrEqual(0);
    const two = at("pocket", "slide both open 1");
    expect(two).toHaveLength(2);
    expect(two[0]!.u1).toBeLessThanOrEqual(0);
    expect(two[1]!.u0).toBeGreaterThanOrEqual(WIDTH);
    for (const l of [...one, ...two]) expect(l.v).toBe(0);
  });

  it("a barn leaf that crosses a wall in its way is built as drawn and ledgered", () => {
    // The parked leaf spans x 5900 to 8100. Wherever along it the partition stands it is found, a
    // thin one too; a partition past the leaf is not.
    const at = (x: number, thickness: number) => {
      const src = ring("barn", "swing in slide right open 1").replace(
        "door id=d",
        `wall id=x partition thickness ${thickness} { (${x},0) (${x},6000) }\n  door id=d`,
      );
      const m = buildMesh(adapted(src).scene, { doors: "plan" });
      const rows = m.assumptions.filter((a) => a.rule === "door-leaf-through-wall").map((a) => a.id);
      expect(leafNodes(m, "d")[0]!.extras.through_wall === true, `x ${x}`).toBe(rows.length > 0);
      return rows;
    };
    for (const x of [6300, 7000, 7055, 7110, 8000])
      for (const t of [100, 20]) expect(at(x, t), `x ${x} t ${t}`).toEqual(["d"]);
    expect(at(8300, 100)).toEqual([]);
  });

  it("the assumptions give the thickness of a leaf thinner than 40 mm, one row a door", () => {
    const rows = (kind: string, wall = 200, doors: "plan" | "closed" = "plan") => {
      const src = ring(kind, "slide right open 1").replace("exterior thickness 200", `exterior thickness ${wall}`);
      const m = buildMesh(adapted(src).scene, { doors });
      const own = leafNodes(m, "d").filter((n) => n.part !== "glass");
      // What the row says is what is built: the leaf's extent across its wall, which runs along x.
      const across = own.flatMap((n) =>
        n.shells.map((s) => {
          const zs = s.positions.filter((_, k) => k % 3 === 2);
          return (Math.max(...zs) - Math.min(...zs)) / 1000;
        }),
      );
      const said = m.assumptions.filter((a) => a.rule === "door-leaf-thinner").map((a) => [a.id, a.field, a.value]);
      expect(new Set(across), `${kind} ${wall} ${doors}`).toEqual(new Set([said[0]?.[2] ?? 40]));
      return said;
    };
    expect(rows("sliding")).toEqual([["d", "leaf_mm", 18]]);
    expect(rows("glazed_sliding")).toEqual([["d", "leaf_mm", 18]]);
    expect(rows("pocket", 60)).toEqual([["d", "leaf_mm", 30]]);
    for (const same of [rows("pocket"), rows("barn"), rows("sliding", 200, "closed"), rows("pocket", 60, "closed")])
      expect(same).toEqual([]);
  });
});

describe("a closed `slide both` door is two leaves (card RM9.431)", () => {
  const WAYS = [
    [1, 0],
    [0, 1],
    [0.6, 0.8],
  ] as const;

  it.each(["barn", "pocket"])("%s: each half the doorway, meeting at its middle", (kind) => {
    for (const way of WAYS) {
      const name = `${kind} along ${way}`;
      const pair = adapted(ring(kind, "slide both", way)).scene;
      const one = buildMesh(adapted(ring(kind, "slide right", way)).scene);
      const m = buildMesh(pair);
      expect(checkShells(m).failures, name).toEqual([]);
      const [node, ...rest] = leafNodes(m, "d");
      expect(rest, name).toEqual([]);
      expect(node!.extras, name).toMatchObject({ door_kind: kind, pose: "closed" });
      const [a, b, ...more] = builtLeaves(m, doorOf(pair));
      expect(more, name).toEqual([]);
      for (const [got, want] of [
        [a!.u0, 0],
        [a!.u1, 1_000_000],
        [b!.u0, 1_000_000],
        [b!.u1, 2_000_000],
        [a!.v, 0],
        [b!.v, 0],
      ] as const)
        expect(Math.abs(got - want), name).toBeLessThanOrEqual(2);
      // Together they stand exactly where the one panel of a one-leaf door does.
      const box = (ps: readonly number[]) =>
        [0, 1, 2].map((d) => {
          const xs = ps.filter((_, k) => k % 3 === d);
          return [Math.min(...xs), Math.max(...xs)];
        });
      const all = (mesh: Mesh3D) => leafNodes(mesh, "d").flatMap((n) => n.shells.flatMap((s) => [...s.positions]));
      const want = box(all(one)).flat();
      for (const [k, x] of box(all(m)).flat().entries()) expect(Math.abs(x - want[k]!), name).toBeLessThanOrEqual(2);
    }
  });

  it("in a mirrored place too", () => {
    const r = adapted(`plan "M" {
  units mm
  component unit() {
    wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    door id=d barn at (3000,0) width 2000 wall w slide both
  }
  place unit() as a at (0,0) mirror x
}
`);
    const o = r.scene.levels[0]!.openings[0]!;
    // `+ 0`: a jamb at the frame's origin can read −0 on a reflected wall.
    const ends = builtLeaves(buildMesh(r.scene), o).map((l) => [l.u0 + 0, l.u1 + 0]);
    expect(ends).toEqual([
      [0, 1_000_000],
      [1_000_000, 2_000_000],
    ]);
  });

  it("every other door that slides is still one closed panel", () => {
    for (const kind of ["barn", "pocket", "sliding"])
      for (const side of ["left", "right"]) {
        const { scene } = adapted(ring(kind, `slide ${side}`));
        const ends = builtLeaves(buildMesh(scene), doorOf(scene)).map((l) => [l.u0, l.u1]);
        expect(ends, `${kind} ${side}`).toEqual([[0, 2_000_000]]);
      }
  });
});

it("`mirroredDoors` draws the bypass doors and nothing else of the storey", () => {
  const r = adapted(`plan "P" {
  units mm
  component unit() {
    wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    door id=d sliding at (3000,0) width 2000 wall w slide right
    door id=h at (6000,0) width 900 wall w
    door id=b barn at (3000,6000) width 1000 wall w slide left
    window id=v at (0,3000) width 1200 wall w
  }
  place unit() as a at (0,0) mirror x
}
`);
  // Any other element that is read past what tells its kind, or the storey's walls, throws.
  const sealed = <T extends object>(what: T, open: readonly PropertyKey[]): T =>
    new Proxy(what, {
      get(t, key) {
        if (!open.includes(key)) throw new Error(`read ${String(key)}`);
        return Reflect.get(t, key);
      },
    });
  let others = 0;
  const storeys = r.storeys.map((s) => ({
    ...s,
    ir: {
      ...s.ir,
      walls: sealed(s.ir.walls, []),
      elements: s.ir.elements.map((e) => {
        if (e.kind === "door" && e.doorKind === "sliding") return e;
        others++;
        return sealed(e, ["kind", "doorKind"]);
      }),
    },
  }));
  expect(others).toBeGreaterThanOrEqual(3);
  expect(mirroredDoors(storeys)).toEqual([new Set(["a.d"])]);
});

describe("on the corpus", () => {
  const corpus = [...EXAMPLES_LIST, ...Object.entries(STRESS_PLANS)].map(([n, s]) => ({ n, r: adapted(s) }));
  const doors = (scene: Scene3D) => scene.levels.flatMap((l) => l.openings.filter((o) => o.kind === "door"));

  it("only a door that slides carries `open`, and the closed build never reads it", () => {
    let slid = 0;
    for (const { n, r } of corpus) {
      const bare = structuredClone(r.scene);
      for (const lv of [...r.scene.levels].flatMap((l) => l.openings)) {
        const slides = lv.kind === "door" && SLIDING.has(lv.doorKind ?? "hinged");
        expect(lv.open !== undefined, `${n} ${lv.id}`).toBe(slides);
        if (slides) slid++;
      }
      for (const o of bare.levels.flatMap((l) => l.openings)) {
        delete o.open;
        delete o.mirror;
      }
      expect(JSON.stringify(buildMesh(r.scene)), n).toBe(JSON.stringify(buildMesh(bare)));
      // A plan with no such door has the Scene3D, and so every model, it had before.
      if (!doors(r.scene).some((o) => SLIDING.has(o.doorKind ?? "hinged")))
        expect(JSON.stringify(r.scene), n).toBe(JSON.stringify(bare));
    }
    expect(slid).toBeGreaterThan(20);
  }, 30_000);
});
