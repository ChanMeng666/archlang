/**
 * A stair's railing beside the slab of the storey above (card RM9.288): where a newel or a handrail would stand in
 * it, it stands at the edge of the stair's opening instead, and the railing still reaches the end of its flight.
 */
import { describe, expect, it, vi } from "vitest";
import { makeVirtualWorld } from "@chanmeng666/archlang";
import { adaptPlan, buildMesh, type Mesh3D, type MeshNode, type Pt, type Scene3D, type Shell } from "../src/index.js";
import { rect } from "../src/mesh/extrude.js";
import { trianglesOverlap } from "../src/scene3d/overlap.js";
import { stairDetail } from "../src/mesh/stair.js";
import { slabOver } from "../src/mesh/stair-rail-slab.js";
import { checkShells } from "../src/node.js";
import { EXAMPLE_FILES, WORLD } from "./corpus.js";
import { extentInBox } from "../src/mesh/outdoor.js";

/** While `refuse` is set, `buildMesh`'s allowance for reading the slab above pays for nothing. */
const allowance = vi.hoisted(() => ({ refuse: false }));
vi.mock("../src/mesh/stair-rail-slab.js", async (original) => {
  const real = await original<typeof import("../src/mesh/stair-rail-slab.js")>();
  const slabOver: typeof real.slabOver = (polys, z0, z1, pay) =>
    real.slabOver(polys, z0, z1, (n) => !allowance.refuse && pay(n));
  return { ...real, slabOver };
});

const MM = 1000;
const SHOWCASE = makeVirtualWorld(
  Object.fromEntries(
    Object.entries(EXAMPLE_FILES)
      .filter(([k]) => k.startsWith("showcase/"))
      .map(([k, v]) => [k.slice("showcase/".length), v]),
  ),
);
const sceneOf = (src: string, world = WORLD): Scene3D => {
  const r = adaptPlan(src, { world });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return r.scene;
};
const built = (src: string): Mesh3D => {
  const mesh = buildMesh(sceneOf(src));
  expect(checkShells(mesh).failures).toEqual([]);
  return mesh;
};
const boxOf3 = (s: Shell): { lo: number[]; hi: number[] } => {
  const of = (k: number) => s.positions.filter((_, i) => i % 3 === k);
  return { lo: [0, 1, 2].map((k) => Math.min(...of(k))), hi: [0, 1, 2].map((k) => Math.max(...of(k))) };
};
/** Whether two shells share volume. The slab's pieces here are level; each is read as the triangles of its top. */
function meets(rail: Shell, slab: Shell): boolean {
  const [a, b] = [boxOf3(rail), boxOf3(slab)];
  if ([0, 1, 2].some((k) => (a.lo[k] as number) >= (b.hi[k] as number) || (b.lo[k] as number) >= (a.hi[k] as number)))
    return false;
  const at = (i: number): Pt => [slab.positions[3 * i] as number, slab.positions[3 * i + 2] as number];
  const top = b.hi[1] as number;
  for (let t = 0; t < slab.indices.length; t += 3) {
    const tri = [0, 1, 2].map((k) => slab.indices[t + k] as number);
    if (tri.some((i) => slab.positions[3 * i + 1] !== top)) continue;
    // What of the triangle lies in the rail's box, read as thin strips along x (the pieces here are rectilinear).
    const [p, q, r] = tri.map(at) as [Pt, Pt, Pt];
    const n = 24;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x = (a.lo[0] as number) + (((a.hi[0] as number) - (a.lo[0] as number)) * (i + 0.5)) / n;
        const z = (a.lo[2] as number) + (((a.hi[2] as number) - (a.lo[2] as number)) * (j + 0.5)) / n;
        const s = [
          [p, q],
          [q, r],
          [r, p],
        ].map(([u, v]) => Math.sign((v![0] - u![0]) * (z - u![1]) - (v![1] - u![1]) * (x - u![0])));
        if (!(s.every((v) => v > 0) || s.every((v) => v < 0))) continue;
        // The rail itself there, between the slab's faces: a sloping handrail passes them only on part of its run.
        const d = 1;
        const lo: [number, number, number] = [x - d, (b.lo[1] as number) + d, z - d];
        const hi: [number, number, number] = [x + d, top - d, z + d];
        if (extentInBox(rail, lo, hi, 0)) return true;
      }
  }
  return false;
}
const railsOf = (m: Mesh3D): MeshNode[] => m.nodes.filter((n) => n.kind === "stair" && n.part === "rail");
/** The pieces of every stair's railing that stand in the slab or the finish of the storey above. */
const inSlab = (m: Mesh3D): string[] =>
  railsOf(m).flatMap((n) => {
    const over = m.nodes.filter((s) => (s.kind === "slab" || s.kind === "floor") && s.level === n.level + 1);
    return n.shells.flatMap((r, i) => (over.some((o) => o.shells.some((s) => meets(r, s))) ? [`${n.key} #${i}`] : []));
  });

const OVERLAPPED = [
  "garden-house.arch",
  "hillside-villa.arch",
  "townhouse.arch",
  "turning-stair.arch",
  "two-storey.arch",
  "showcase/ferry-terminal.arch",
  "showcase/library-pavilion.arch",
  "showcase/riverside-house.arch",
  "showcase/row-houses.arch",
];

describe("the shipped plans whose railing stood in the slab above", () => {
  it.each(OVERLAPPED)(
    "%s: none of it does",
    (name) => {
      const world = name.startsWith("showcase/") ? SHOWCASE : WORLD;
      const m = buildMesh(sceneOf(EXAMPLE_FILES[name] as string, world));
      expect(railsOf(m).length).toBeGreaterThan(0);
      expect(inSlab(m)).toEqual([]);
      expect(checkShells(m).failures).toEqual([]);
    },
    30_000,
  );
});

/** A straight stair, its opening above and the slab's thickness. */
const house = (stair: string, hole: string, slab = "") => `plan "S" {
  units mm
  level 1 "G" height 2800 {
    wall id=w1 exterior thickness 200 { (0,0) (7000,0) (7000,7000) (0,7000) close }
    room id=a at (0,0) size 7000x7000 label "Hall" uses hall
    door id=d on w1 at 3000 width 900
    stair id=t ${stair} dir up
  }
  level 2 "U" height 2600 ${slab} {
    wall id=w2 exterior thickness 200 { (0,0) (7000,0) (7000,7000) (0,7000) close }
    room id=b at (0,0) size 7000x7000 label "Attic" uses hall
    ${hole}
    stair id=t ${stair} dir down
  }
}`;
/** One going along each axis of the page. */
const RUNS = {
  up: { at: "at (3000,2000) size 900x3000" },
  across: { at: "at (2000,3000) size 3000x900" },
} as const;

describe("a straight stair in an opening of its own size", () => {
  it.each([
    ["up the page", RUNS.up.at],
    ["across the page", RUNS.across.at],
  ])("%s: on both sides, at every slab thickness", (_, at) => {
    for (const slab of ["", "slab 60", "slab 200", "slab 400"]) {
      const m = built(house(at, `void id=v ${at}`, slab));
      expect(railsOf(m), slab).toHaveLength(1);
      expect(inSlab(m), slab).toEqual([]);
    }
  });

  it("the railing built with no word of the slab does stand in it, on both sides (the control)", () => {
    const src = house(RUNS.up.at, `void id=v ${RUNS.up.at}`);
    const m = built(src);
    const s = sceneOf(src).levels[0]?.stairs[0];
    const rails = s && stairDetail(s, 5 * MM, 2_800 * MM, () => false)?.rails;
    (railsOf(m)[0] as MeshNode).shells = rails ?? [];
    // A handrail and a head newel a side.
    expect(inSlab(m)).toHaveLength(4);
  });

  it("the railing still reaches the head of the flight, over the floor above", () => {
    const m = built(house(RUNS.up.at, `void id=v ${RUNS.up.at}`));
    const boxes = (railsOf(m)[0] as MeshNode).shells.map(boxOf3);
    // The flight climbs up the page, from z = 5000 to its head at z = 2000; the floor above is at 2805.
    const newels = boxes.filter((b) => (b.hi[1] as number) > 3_700 * MM && (b.lo[1] as number) < 2_805 * MM);
    const heads = newels.filter((b) => (b.lo[2] as number) === 2_001 * MM);
    expect(heads).toHaveLength(2);
    for (const b of heads) expect(b.hi[1]).toBe((2_805 + 900 + 100) * MM);
    // One a millimetre inside each edge of the opening, clear of the stringer's faces, and a handrail that ends in each.
    expect(heads.map((b) => b.lo[0]).sort()).toEqual([3_001 * MM, 3_839 * MM]);
    const rails = boxes.filter((b) => (b.hi[2] as number) - (b.lo[2] as number) > 1_000 * MM);
    expect(rails).toHaveLength(2);
    for (const r of rails) expect(heads.some((b) => (r.lo[2] as number) < (b.hi[2] as number))).toBe(true);
  });

  it("an opening of several cells is one opening", () => {
    const halves = `void id=v1 at (3000,2000) size 900x1500
    void id=v2 at (3000,3500) size 900x1500`;
    expect(inSlab(built(house(RUNS.up.at, halves)))).toEqual([]);
  });

  it("a wider opening leaves the railing where it was, centred on the stringers and on the flight's ends", () => {
    const wide = built(house(RUNS.up.at, "void id=v at (2900,1900) size 1100x3200"));
    const alone = sceneOf(house(RUNS.up.at, "void id=v at (2900,1900) size 1100x3200"));
    const s = alone.levels[0]?.stairs[0];
    const none = s && stairDetail(s, 5 * MM, 2_800 * MM, () => false);
    expect(railsOf(wide)[0]?.shells).toEqual(none?.rails);
  });

  it("an opening smaller than the stair changes nothing: its treads pass through the slab too", () => {
    const m = built(house(RUNS.up.at, ""));
    const s = sceneOf(house(RUNS.up.at, "")).levels[0]?.stairs[0];
    expect(railsOf(m)[0]?.shells).toEqual((s && stairDetail(s, 5 * MM, 2_800 * MM, () => false))?.rails);
    expect(inSlab(m).length).toBeGreaterThan(0);
  });
});

describe("the slab as the railing reads it", () => {
  const free = () => true;
  const hole = { ...rect(0, 0, 100, 100), holes: [rect(40, 40, 60, 60).outer] };
  it("touching is not standing in it", () => {
    const s = slabOver([hole], 0, 10, free);
    expect(s.covers([40, 40, 60, 60])).toBe(false);
    expect(s.covers([39, 40, 60, 60])).toBe(true);
    expect(s.covers([45, 45, 50, 50])).toBe(false);
    expect(s.covers([100, 0, 120, 100])).toBe(false);
    expect(s.covers([10, 10, 20, 20])).toBe(true);
    expect(s.covers([-50, -50, 150, 150])).toBe(true);
  });
  it("a sloping edge counts from where it enters", () => {
    const tri: Pt[] = [
      [0, 0],
      [100, 0],
      [0, 100],
    ];
    const s = slabOver([{ outer: tri }], 0, 10, free);
    expect(s.covers([50, 50, 60, 60])).toBe(false);
    expect(s.covers([49, 49, 60, 60])).toBe(true);
  });
  it("nothing is read that is not paid for, and a refusal lasts", () => {
    let left = 40;
    const s = slabOver([hole], 0, 10, (n) => {
      if (n > left) return false;
      left -= n;
      return true;
    });
    expect(s.covers([10, 10, 20, 20])).toBeUndefined();
    left = 1_000_000;
    expect(s.covers([10, 10, 20, 20])).toBeUndefined();
  });

  it("a stair that met a refusal keeps its whole railing where it was, and so does the next one", () => {
    const at = "at (3000,2000) size 900x3000";
    const s = sceneOf(house(at, `void id=v ${at}`)).levels[0]?.stairs[0];
    if (!s) throw new Error("no stair");
    const opening = rect(3_000 * MM, 2_000 * MM, 3_900 * MM, 5_000 * MM).outer;
    const plan = { ...rect(0, 0, 7_000 * MM, 7_000 * MM), holes: [opening] };
    const make = (allowance: number) => {
      let [left, refused, asked] = [allowance, 0, 0];
      const over = slabOver([plan], 2_600 * MM, 2_805 * MM, (n) => {
        if (n > left) {
          refused++;
          return false;
        }
        left -= n;
        return true;
      });
      const solidAt = () => {
        asked++;
        return false;
      };
      const both = [0, 1].map(() => stairDetail(s, 5 * MM, 2_800 * MM, solidAt, [over]));
      return { both, refused, asked, spent: allowance - left };
    };
    const plain = stairDetail(s, 5 * MM, 2_800 * MM, () => false);
    const full = make(1_000_000);
    expect(full.both.map((d) => d?.slabUnread)).toEqual([undefined, undefined]);
    expect(full.both[0]?.rails).not.toEqual(plain?.rails);
    // Every smaller allowance: a stair is either built clear of the slab or as with none, and says which.
    let halfway = 0;
    for (let n = 0; n < full.spent; n++) {
      const { both, asked } = make(n);
      expect(asked, `${n}`).toBe(full.asked);
      for (const d of both) expect(d?.rails, `${n}`).toEqual(d?.slabUnread ? plain?.rails : full.both[0]?.rails);
      expect(both[1]?.slabUnread, `${n}`).toBe(true);
      if (!both[0]?.slabUnread) halfway++;
    }
    expect(halfway).toBeGreaterThan(0);
    expect(halfway).toBeLessThan(full.spent);
  }, 30_000);

  it("buildMesh writes the row of a stair whose slab it could not read, and of no other", () => {
    const at = RUNS.up.at;
    const src = house(at, `void id=v ${at}`);
    const rows = (m: Mesh3D) => m.assumptions.filter((a) => a.rule === "stair-rail-slab-unread");
    const read = built(src);
    expect(rows(read)).toEqual([]);
    allowance.refuse = true;
    try {
      const unread = built(src);
      expect(rows(unread)).toEqual([
        {
          kind: "stair",
          id: railsOf(unread)[0]?.id,
          field: "balustrade_at_slab",
          provenance: "default",
          value: "not moved clear of the slab above: exceeds the geometry budget",
          rule: "stair-rail-slab-unread",
        },
      ]);
      expect(inSlab(unread)).not.toEqual([]);
    } finally {
      allowance.refuse = false;
    }
  });
});

/** Two runs and the landing between them, mirrored or not: an L, a U with a well, and an L with winders. */
const turning = (kind: "L" | "U" | "winders", mirrored: boolean, open = [0, 1, 2]): string => {
  type R = readonly [number, number, number, number];
  const at = ([x, y, w, h]: R): string => `at (${mirrored ? 7000 - x - w : x},${y}) size ${w}x${h}`;
  const [first, landing, last]: [R, R, R] =
    kind === "U"
      ? [
          [2000, 3000, 900, 2500],
          [2000, 2100, 1900, 900],
          [3000, 3000, 900, 1000],
        ]
      : [
          [2000, 3000, 900, 2500],
          [2000, 2100, 900, 900],
          [2900, 2100, 1000, 900],
        ];
  const stair = (dir: string) => `stair id=t dir ${dir} width 900 {
      flight ${at(first)}
      landing ${at(landing)} ${kind === "winders" ? "winders 3" : ""}
      flight ${at(last)}
    }`;
  const level = (n: number, body: string) => `level ${n} "L${n}" height 2800 {
    wall id=w${n} exterior thickness 200 { (0,0) (7000,0) (7000,7000) (0,7000) close }
    room id=r${n} at (0,0) size 7000x7000 label "Hall" uses hall
    ${body}
  }`;
  const holes = [first, landing, last].map((r, i) => (open.includes(i) ? `void id=v${i} ${at(r)}` : "")).join("\n");
  return `plan "T" {
  units mm
  ${level(1, `door id=d on w1 at 3000 width 900\n${stair("up")}`)}
  ${level(2, `${holes}\n${stair("down")}`)}
}`;
};
type Box = ReturnType<typeof boxOf3>;
const size = (b: Box, k: number): number => (b.hi[k] as number) - (b.lo[k] as number);
/**
 * A newel is square on the plan and 60 mm or more; a level rail is 50 mm high; a handrail slopes. A post at a step of a
 * winder landing's rail (card RM9.559) is as wide as the rail, square on the plan (within a rounding) and upright.
 */
const isNewel = (b: Box): boolean => size(b, 0) === size(b, 2) && size(b, 0) >= 60 * MM;
const isLevel = (b: Box): boolean => size(b, 1) === 50 * MM;
const isPost = (b: Box): boolean => !isLevel(b) && [size(b, 0), size(b, 2)].every((w) => Math.abs(w - 50 * MM) <= 1);
const isHandrail = (b: Box): boolean =>
  !isNewel(b) && !isLevel(b) && !isPost(b) && Math.min(size(b, 0), size(b, 2)) === 50 * MM;
/** How far a level rail's end face (at `end` along axis `k`) is from a box on the plan, 0 where they touch. */
const away = (b: Box, r: Box, k: 0 | 2, end: number): number => {
  const o = 2 - k;
  return Math.hypot(
    Math.max((b.lo[k] as number) - end, 0, end - (b.hi[k] as number)),
    Math.max((b.lo[o] as number) - (r.hi[o] as number), 0, (r.lo[o] as number) - (b.hi[o] as number)),
  );
};
/** Every handrail's end strictly inside a newel, both across it and along it. */
function handrailsEndInNewels(boxes: readonly Box[]): number {
  const newels = boxes.filter(isNewel);
  const rails = boxes.filter(isHandrail);
  for (const r of rails) {
    const along = size(r, 0) > size(r, 2) ? 0 : 2;
    const across = 2 - along;
    for (const end of [r.lo[along] as number, r.hi[along] as number])
      expect(
        newels.some(
          (n) =>
            (n.lo[along] as number) < end &&
            end < (n.hi[along] as number) &&
            (n.lo[across] as number) < (r.lo[across] as number) &&
            (r.hi[across] as number) < (n.hi[across] as number),
        ),
      ).toBe(true);
  }
  return rails.length;
}

describe("the railing's joints beside the slab", () => {
  it.each([RUNS.up.at, RUNS.across.at])("a straight stair %s: each handrail ends inside its newels", (at) => {
    const m = built(house(at, `void id=v ${at}`));
    expect(handrailsEndInNewels((railsOf(m)[0] as MeshNode).shells.map(boxOf3))).toBe(2);
  });

  it.each((["L", "U", "winders"] as const).flatMap((k) => [[k, false] as const, [k, true] as const]))(
    "%s, mirrored %s: clear of the slab, the handrails in their newels, and no gap in the landing's railing",
    (kind, mirrored) => {
      const m = built(turning(kind, mirrored));
      expect(inSlab(m)).toEqual([]);
      const boxes = (railsOf(m)[0] as MeshNode).shells.map(boxOf3);
      expect(handrailsEndInNewels(boxes)).toBeGreaterThan(2);
      // Three winders: a step from each of the first two treads to the next.
      expect(boxes.filter(isPost)).toHaveLength(kind === "winders" ? 2 : 0);
      const levels = boxes.filter(isLevel);
      expect(levels.length).toBeGreaterThan(0);
      for (const r of levels) {
        const k = size(r, 0) > size(r, 2) ? 0 : 2;
        const others = boxes.filter((b) => b !== r && (isNewel(b) || isLevel(b) || isPost(b)));
        for (const end of [r.lo[k] as number, r.hi[k] as number])
          expect(Math.min(...others.map((b) => away(b, r, k, end)))).toBe(0);
      }
    },
  );

  it("a landing the opening above leaves out has its rail up to the newels, not 1 mm short of them (RM9.502)", () => {
    for (const mirrored of [false, true])
      for (const open of [[0], [2], [0, 2]]) {
        const boxes = (railsOf(built(turning("U", mirrored, open)))[0] as MeshNode).shells.map(boxOf3);
        const levels = boxes.filter(isLevel);
        expect(levels).toHaveLength(4);
        for (const r of levels) {
          const k = size(r, 0) > size(r, 2) ? 0 : 2;
          const others = boxes.filter((b) => b !== r && (isNewel(b) || isLevel(b)));
          for (const end of [r.lo[k] as number, r.hi[k] as number])
            expect(Math.min(...others.map((b) => away(b, r, k, end))), `${mirrored} ${open}`).toBe(0);
        }
      }
  });

  it("a mirrored stair is the mirror of the other", () => {
    for (const kind of ["L", "U", "winders"] as const) {
      const [a, b] = [false, true].map((x) => (railsOf(built(turning(kind, x)))[0] as MeshNode).shells.map(boxOf3));
      expect(b).toHaveLength(a?.length ?? -1);
      // To the micrometre: a landing's balusters are centred by rounding.
      const near = (x: Box, y: Box): boolean =>
        [0, 1, 2].every((k) => {
          const [lo, hi] =
            k === 0
              ? [7_000 * MM - (x.hi[0] as number), 7_000 * MM - (x.lo[0] as number)]
              : [x.lo[k] as number, x.hi[k] as number];
          return Math.abs(lo - (y.lo[k] as number)) <= 1 && Math.abs(hi - (y.hi[k] as number)) <= 1;
        });
      for (const x of a as Box[]) expect((b as Box[]).filter((y) => near(x, y))).toHaveLength(1);
    }
  });

  /** A shell's upright faces square to the plan, by the plane and the way they look. */
  const uprights = (s: Shell): Array<[string, [Pt, Pt, Pt]]> => {
    const out: Array<[string, [Pt, Pt, Pt]]> = [];
    for (let t = 0; t < s.indices.length; t += 3) {
      const p = [0, 1, 2].map((k) => {
        const i = 3 * (s.indices[t + k] as number);
        return s.positions.slice(i, i + 3) as [number, number, number];
      }) as [[number, number, number], [number, number, number], [number, number, number]];
      for (const a of [0, 2] as const) {
        if (p.some((q) => q[a] !== p[0][a])) continue;
        const tri = p.map((q): Pt => (a === 0 ? [q[1], q[2]] : [q[0], q[1]])) as [Pt, Pt, Pt];
        const way = Math.sign(
          (tri[1][0] - tri[0][0]) * (tri[2][1] - tri[0][1]) - (tri[1][1] - tri[0][1]) * (tri[2][0] - tri[0][0]),
        );
        out.push([`${a} ${p[0][a]} ${way}`, tri]);
      }
    }
    return out;
  };
  /** The area (mm²) the railing's faces and the stringers' share in one plane, looking the same way. */
  const flicker = (m: Mesh3D): number => {
    let area = 0;
    for (const n of railsOf(m)) {
      const strings = m.nodes.find(
        (x) => x.kind === "stair" && x.id === n.id && x.level === n.level && x.part === "stringer",
      );
      const planes = new Map<string, Array<[Pt, Pt, Pt]>>();
      for (const [k, t] of (strings?.shells ?? []).flatMap(uprights)) planes.set(k, [...(planes.get(k) ?? []), t]);
      for (const [k, t] of n.shells.flatMap(uprights)) area += trianglesOverlap([t], planes.get(k) ?? []);
    }
    return area / 1e6;
  };
  it("no face of a railing lies in a stringer's, on the shipped plans and with a thin slab", () => {
    for (const name of OVERLAPPED) {
      const m = buildMesh(sceneOf(EXAMPLE_FILES[name] as string, name.startsWith("showcase/") ? SHOWCASE : WORLD));
      expect(flicker(m), name).toBe(0);
    }
    for (const at of [RUNS.up.at, RUNS.across.at])
      expect(flicker(built(house(at, `void id=v ${at}`, "slab 40")))).toBe(0);
  }, 30_000);

  it("and the reading finds one where the newel is set flush (the control)", () => {
    const m = built(house(RUNS.up.at, `void id=v ${RUNS.up.at}`));
    const n = railsOf(m)[0] as MeshNode;
    // Every piece on the left edge a millimetre further out: into the stringer's own face.
    n.shells = n.shells.map((s) => ({ ...s, positions: s.positions.map((v, i) => (i % 3 === 0 ? v - MM : v)) }));
    expect(flicker(m)).toBeGreaterThan(1_000);
  });
});
