/**
 * A tall cabinet divided from the floor up into a drawer, an oven, a microwave and doors (card RM9.958,
 * issue #2782): first the parts themselves, then the same cabinet from `.arch` text (`sections`) through the scene and
 * the mesh. The sizes are the issue's: a 915 mm front, 650 mm deep, turned 90° so it faces left,
 * 300 + 600 + 450 + 1050 = 2400 mm high. The last part pins what the card must not move: every family's furniture
 * nodes as `main` built them.
 */
import { describe, expect, it } from "vitest";
import { checkGlb, checkShells } from "../src/check/verify.js";
import { writeGlb } from "../src/glb/write.js";
import {
  adaptPlan,
  buildMesh,
  type Furniture,
  partShell,
  type Scene3D,
  type Shell,
  T0_FAMILIES,
  validateScene3D,
} from "../src/index.js";
import { sectionedCabinetShells } from "../src/mesh/t0.js";
import { MAX_SECTIONS } from "../src/cabinet-limits.js";
import { sectionedCabinet } from "../src/mesh/t0-utility.js";
import type { CabinetSection, SectionKind } from "../src/scene3d/types.js";
import { openEdges, signedVolume } from "../src/node.js";
import { MAX_SECTIONS as CORE_MAX } from "../../../src/cabinet-limits.js";
import { sha256 } from "../../../test/helpers/digest.js";
import { STACK, STOREYS } from "../../../test/tables/cabinet-sections-plans.js";

const MM = 1000;
const FLOOR = 10 * MM;
const list = (...of: Array<[SectionKind, number]>): CabinetSection[] =>
  of.map(([kind, h]) => ({ kind, height: Math.round(h * MM) }));
const ISSUE = list(["drawer", 300], ["oven", 600], ["microwave", 450], ["cabinet", 1050]);

const plan = (furniture: string) => {
  const r = adaptPlan(
    `plan "t" { units mm
      wall id=w exterior thickness 200 { (0,0) (12000,0) (12000,9000) (0,9000) close }
      room id=k at (0,0) size 12000x9000 label "Kitchen"
      ${furniture} }`,
  );
  if (!r.ok) throw new Error(r.refusal.code);
  return r.scene;
};
/** The issue's piece as the plan gives it, its 915 mm front along the side the turn puts it on. */
const piece = (turn: 0 | 90 | 180 | 270): Furniture => {
  const size = turn % 180 ? "650x915" : "915x650";
  const f = plan(`furniture tall_cabinet id=t at (4000,3000) size ${size} rotate ${turn} in k`).levels[0]?.furniture[0];
  if (!f) throw new Error("no cabinet");
  return f;
};

type Box = [[number, number], [number, number], [number, number]];
const box = (s: Shell): Box =>
  [0, 1, 2].map((k) => {
    const v = s.positions.filter((_, i) => i % 3 === k);
    return [Math.min(...v), Math.max(...v)];
  }) as Box;
/** Heights over the floor finish, mm. */
const rise = (b: Box): [number, number] => [(b[1][0] - FLOOR) / MM, (b[1][1] - FLOOR) / MM];

function build(f: Furniture, sections = ISSUE, height = 2400 * MM) {
  const r = sectionedCabinetShells(f, FLOOR, height, sections);
  if (!r) throw new Error("not built");
  const shells = r.shells.map((s) => {
    if (!s) throw new Error("a degenerate part");
    return { slot: s.slot, s, box: box(s) };
  });
  return { ...r, shells };
}

/** What a level line down the middle of the case meets, lowest first. */
const upTheMiddle = (f: Furniture, shells: ReturnType<typeof build>["shells"]) =>
  shells
    .filter(({ box: [x, , z] }) => x[0] < f.centre[0] && f.centre[0] < x[1] && z[0] < f.centre[1] && f.centre[1] < z[1])
    .map((p) => rise(p.box))
    .sort((a, b) => a[0] - b[0]);

describe("RM9.958 the issue's tall cabinet", () => {
  const f = piece(90);
  const { shells } = build(f);

  it("meets exactly at 0, 300, 900, 1350 and 2400 mm, with no gap up the middle", () => {
    expect(upTheMiddle(f, shells)).toEqual([
      [0, 300],
      [300, 900],
      [900, 1350],
      [1350, 2382],
      [2382, 2400], // the case's top board, inside the top section's own height
    ]);
  });

  it("keeps one case: two unbroken sides and one top, filling the 650 × 915 mm the plan gives", () => {
    const [x0, x1] = [4000 * MM, 4650 * MM];
    const [z0, z1] = [3000 * MM, 3915 * MM];
    const full = shells.filter((p) => rise(p.box)[0] === 0 && rise(p.box)[1] === 2400);
    expect(full.map((p) => [p.slot, p.box[2]]).sort()).toEqual([
      ["paint", [z0, z0 + 18 * MM]],
      ["paint", [z1 - 18 * MM, z1]],
    ]);
    // From the wall behind to the face of the panels, 20 mm short of the handles.
    for (const p of full) expect(p.box[0]).toEqual([x0 + 20 * MM, x1]);
    const all = [0, 2].map((k) => [
      Math.min(...shells.map((p) => p.box[k as 0][0])),
      Math.max(...shells.map((p) => p.box[k as 0][1])),
    ]);
    expect(all).toEqual([
      [x0, x1],
      [z0, z1],
    ]);
  });

  it("gives each section its own front: a pull, a glazed door with a bar, a window with controls, two doors", () => {
    const at = (lo: number, hi: number, slot: string) =>
      shells.filter((p) => p.slot === slot && rise(p.box)[0] >= lo && rise(p.box)[1] <= hi);
    const wide = (p: (typeof shells)[number]) => (p.box[2][1] - p.box[2][0]) / MM;
    const tall = (p: (typeof shells)[number]) => (p.box[1][1] - p.box[1][0]) / MM;
    // Drawer: one level pull.
    expect(at(0, 300, "metal").map((p) => [wide(p), tall(p)])).toEqual([[520, 16]]);
    // Oven: one pane, one bar wider than the pane and above it, two round knobs.
    const [pane] = at(300, 900, "glass");
    const metal = at(300, 900, "metal").sort((a, b) => wide(a) - wide(b));
    expect(at(300, 900, "glass")).toHaveLength(1);
    expect(metal).toHaveLength(3);
    const bar = metal[2]!;
    expect(wide(bar)).toBeGreaterThan(wide(pane!));
    expect(rise(bar.box)[0]).toBeGreaterThan(rise(pane!.box)[1]);
    // Microwave: one pane, a display and six keys over it, no bar.
    expect(at(900, 1350, "glass")).toHaveLength(1);
    expect(at(900, 1350, "screen")).toHaveLength(2);
    const keys = at(900, 1350, "metal");
    expect(keys).toHaveLength(6);
    const top = rise(at(900, 1350, "glass")[0]!.box)[1];
    for (const k of keys) expect(rise(k.box)[0]).toBeGreaterThan(top);
    // Doors: two, each with an upright pull beside the gap between them.
    const doors = at(1350, 2400, "paint").filter((p) => p.box[0][1] === 4040 * MM);
    expect(doors).toHaveLength(2);
    const pulls = at(1350, 2400, "metal");
    expect(pulls.map((p) => [wide(p), tall(p)])).toEqual([
      [16, 300],
      [16, 300],
    ]);
    expect(at(1350, 2400, "glass")).toEqual([]);
  });

  it("turns as one piece: everything a hand or an eye needs is on the front, at every quarter turn", () => {
    for (const [turn, k, sign] of [
      [0, 2, 1],
      [90, 0, -1],
      [180, 2, -1],
      [270, 0, 1],
    ] as const) {
      const g = piece(turn);
      const built = build(g).shells;
      const half = (k === 0 ? g.size.w : g.size.d) / 2;
      const c = g.centre[k === 0 ? 0 : 1];
      const fittings = built.filter((p) => ["metal", "glass", "screen"].includes(p.slot ?? "body"));
      expect(fittings).toHaveLength(18);
      for (const p of fittings) {
        const out = p.box[k].map((v) => (v - c) * sign).sort((a, b) => a - b);
        expect(out[0], `${turn}°`).toBeGreaterThanOrEqual(half - 20 * MM);
        expect(out[1], `${turn}°`).toBeLessThanOrEqual(half);
      }
      expect(upTheMiddle(g, built).map((r) => r[0])).toEqual([0, 300, 900, 1350, 2382]);
    }
    expect(sectionedCabinetShells({ ...f, yawDeg: -45 }, FLOOR, 2400 * MM, ISSUE)).toBeNull();
  });

  it("records what it assumed, section by section, as the other furniture rows are", () => {
    const row = (field: string, value: unknown, rule: string) => ({
      kind: "furniture",
      id: "t",
      field,
      value,
      provenance: "default",
      rule,
    });
    const front = "furniture-section-front-default";
    expect(build(f).assumptions).toEqual([
      row("case_mm", { side: 18, top: 18, plinth: 0, gap_between_fronts: 4 }, "furniture-section-case-default"),
      row("front_mm(1:drawer)", { front: [875, 296], pull: [520, 16] }, front),
      row(
        "front_mm(2:oven)",
        {
          control_band: [875, 106],
          display: [140, 40],
          knobs: [36, 36],
          door: [875, 486],
          window: [665, 326],
          glass: [677, 338],
          bar_handle: [700, 18],
        },
        front,
      ),
      row(
        "front_mm(3:microwave)",
        {
          control_band: [875, 80],
          display: [175, 36],
          keys: [24, 24],
          door: [875, 362],
          window: [700, 282],
          glass: [712, 294],
        },
        front,
      ),
      row("front_mm(4:cabinet)", { doors: [435.5, 1028], pulls: [16, 300] }, front),
      row("material(sections)", ["metal", "glass", "appliance", "screen", "paint"], "furniture-material-default"),
    ]);
  });

  it("makes a mesh and a GLB that pass the package's own checks", async () => {
    const mesh = buildMesh(plan("furniture tall_cabinet id=t at (4000,3000) size 650x915 rotate 90 in k"));
    const node = mesh.nodes.find((n) => n.kind === "furniture");
    if (!node) throw new Error("no node");
    node.shells = shells.map((p) => p.s);
    expect([checkShells(mesh), ...(await checkGlb(await writeGlb(mesh), mesh))].filter((c) => !c.ok)).toEqual([]);
  });
});

type V3 = [number, number, number];
type Face = { shell: number; at: V3[] };

/** Every triangle by its plane and the side it faces, exact: the normal in lowest terms and its offset. */
function byPlane(shells: readonly Shell[]): Map<string, Face[]> {
  const gcd = (a: bigint, b: bigint): bigint => (b ? gcd(b, a % b) : a < 0n ? -a : a);
  const out = new Map<string, Face[]>();
  for (const [shell, s] of shells.entries()) {
    for (let t = 0; t < s.indices.length; t += 3) {
      const at = [0, 1, 2].map((k) => {
        const i = 3 * (s.indices[t + k] as number);
        return s.positions.slice(i, i + 3) as V3;
      });
      const [a, b, c] = at.map((p) => p.map(BigInt)) as [bigint[], bigint[], bigint[]];
      const e = (p: bigint[], k: number) => (p[k % 3] as bigint) - (a[k % 3] as bigint);
      const n = [0, 1, 2].map((k) => e(b, k + 1) * e(c, k + 2) - e(b, k + 2) * e(c, k + 1));
      const g = n.reduce(gcd, 0n);
      if (g === 0n) continue;
      const unit = n.map((v) => v / g);
      const key = [...unit, unit.reduce((sum, v, k) => sum + v * (a[k] as bigint), 0n)].join();
      const faces = out.get(key);
      if (faces) faces.push({ shell, at });
      else out.set(key, [{ shell, at }]);
    }
  }
  return out;
}

/** The area two triangles of one plane share, in µm² of the coordinate plane they lie flattest to. */
function shared(p: V3[], q: V3[]): number {
  let most = 0;
  for (const [u, v] of [
    [0, 1],
    [1, 2],
    [2, 0],
  ] as const) {
    type P2 = [number, number];
    const flat = (r: V3[]): P2[] => r.map((c) => [c[u], c[v]]);
    const area = (r: P2[]) =>
      r.reduce((sum, [x, y], i) => {
        const [x1, y1] = r[(i + 1) % r.length] as P2;
        const [ox, oy] = r[0] as P2;
        return sum + ((x - ox) * (y1 - oy) - (x1 - ox) * (y - oy)) / 2;
      }, 0);
    const wound = (r: P2[]) => (area(r) < 0 ? r.reverse() : r);
    const knife = wound(flat(q));
    if (area(knife) === 0) continue;
    let left = wound(flat(p));
    for (const [i, a] of knife.entries()) {
      const b = knife[(i + 1) % 3] as P2;
      const side = ([x, y]: P2) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
      left = left.flatMap((c, k) => {
        const d = left[(k + 1) % left.length] as P2;
        const [sc, sd] = [side(c), side(d)];
        const t = sc / (sc - sd);
        const cut: P2[] = sc * sd < 0 ? [[c[0] + t * (d[0] - c[0]), c[1] + t * (d[1] - c[1])]] : [];
        return sc >= 0 ? [c, ...cut] : cut;
      });
    }
    if (left.length > 2) most = Math.max(most, area(left));
  }
  return most;
}

/** The pairs of shells with a face in one plane, turned the same way, over the same place: they would flicker. */
function flickering(shells: readonly Shell[]): string[] {
  const out = new Set<string>();
  for (const [plane, faces] of byPlane(shells))
    for (const [i, a] of faces.entries())
      for (const b of faces.slice(i + 1))
        if (a.shell !== b.shell && shared(a.at, b.at) > 1) out.add(`${a.shell}/${b.shell} on ${plane}`);
  return [...out];
}

describe("RM9.958 faces that would flicker", () => {
  const LISTS = [
    ISSUE,
    list(["cabinet", 700], ["microwave", 400], ["oven", 600], ["drawer", 700]),
    list(["oven", 1200], ["oven", 600], ["microwave", 600]),
    list(["drawer", 2300], ["microwave", 60], ["oven", 40]),
  ];

  for (const turn of [0, 90, 180, 270] as const) {
    it(`has no two parts with a face in the same plane, the same way and the same place, turned ${turn}°`, () => {
      for (const [W, D] of [
        [915, 650],
        [600, 600],
        [500, 80],
        [64, 40],
      ] as const) {
        const [w, d] = turn % 180 ? [D, W] : [W, D];
        const f = { ...piece(turn), size: { w: w * MM, d: d * MM } };
        for (const [i, sections] of LISTS.entries())
          expect(flickering(build(f, sections).shells.map((p) => p.s)), `${W} × ${D}, list ${i}`).toEqual([]);
      }
    });
  }

  it("would see one: a second top board 1 mm to the side, but not one turned over or standing on it", () => {
    const at = (x: number, y: number): Shell => {
      const s = partShell({ x0: x, x1: x + 100, y0: y, y1: y + 18, z0: 0, z1: 100 });
      if (!s) throw new Error("no shell");
      return s;
    };
    // The tops, the undersides and the two long sides of one overlap the other's.
    expect(flickering([at(0, 0), at(1, 0)])).toHaveLength(4);
    expect(flickering([at(0, 0), at(100, 0)])).toEqual([]);
    expect(flickering([at(0, 0), at(20, 18)])).toEqual([]);
  });
});

describe("RM9.958 other lists", () => {
  it("draws a pane only over its dark inside: a cabinet under 100 mm deep has neither", () => {
    const appliances = list(["oven", 600], ["microwave", 450]);
    for (const D of [40, 60, 66, 67, 70, 75, 80, 90, 95, 99, 99.999, 100, 100.001, 101, 120, 650]) {
      const { parts, defaults } = sectionedCabinet(915, D, 1050 * MM, appliances);
      const panes = parts.filter((p) => p.mat === "glass");
      if (D < 100) expect(panes, `${D} deep`).toEqual([]);
      if (D > 100) expect(panes, `${D} deep`).toHaveLength(2);
      for (const g of panes)
        expect(
          parts.filter(
            (p) => p.mat === "screen" && p.z1 === g.z0 && p.x0 > g.x0 && p.x1 < g.x1 && p.y0 > g.y0 && p.y1 < g.y1,
          ),
          `${D} deep`,
        ).toHaveLength(1);
      for (const { field, value } of defaults.filter((r) => r.field.startsWith("front_mm")))
        expect("glass" in (value as object), `${D} deep, ${field}`).toBe("window" in (value as object));
    }
  });

  it("takes a kind twice: two ovens, each with its own pane, bar and knobs", () => {
    const f = piece(0);
    const { shells } = build(f, list(["drawer", 300], ["oven", 600], ["oven", 600], ["cabinet", 900]));
    expect(upTheMiddle(f, shells).map((r) => r[0])).toEqual([0, 300, 900, 1500, 2382]);
    const panes = shells.filter((p) => p.slot === "glass").map((p) => rise(p.box));
    expect(panes).toHaveLength(2);
    expect(panes[1]).toEqual(panes[0]?.map((v) => v + 600));
  });

  it("refuses a list that does not fill the cabinet, and says both figures", () => {
    const of =
      (s: CabinetSection[], h = 2400 * MM) =>
      () =>
        sectionedCabinet(915, 650, h, s);
    const upTo = (last: number) => list(["drawer", 300], ["oven", 600], ["microwave", 450], ["cabinet", last]);
    expect(of(upTo(1000))).toThrow(new RangeError("Sections total 2350 mm. Cabinet height is 2400 mm."));
    expect(of(upTo(1100))).toThrow(new RangeError("Sections total 2450 mm. Cabinet height is 2400 mm."));
    expect(of(upTo(1049.999))).toThrow("Sections total 2399.999 mm. Cabinet height is 2400 mm.");
    expect(of(upTo(1050))).not.toThrow();
    expect(of(upTo(1050), Number.NaN)).toThrow("Cabinet height is NaN mm.");
    expect(of([])).toThrow("A cabinet needs at least one section.");
    for (const height of [0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY])
      expect(of([{ kind: "oven", height }]), String(height)).toThrow("positive whole number of micrometres");
    for (const kind of ["warming_drawer", "toString"])
      expect(of([{ kind: kind as SectionKind, height: 2400 * MM }])).toThrow(`A cabinet has no "${kind}" section.`);
  });

  it("is bounded by the number of sections", () => {
    const many = (n: number) => list(...Array.from({ length: n }, (): [SectionKind, number] => ["microwave", 100]));
    const { parts } = sectionedCabinet(915, 650, MAX_SECTIONS * 100 * MM, many(MAX_SECTIONS));
    expect(parts).toHaveLength(292);
    expect(() => sectionedCabinet(915, 650, (MAX_SECTIONS + 1) * 100 * MM, many(MAX_SECTIONS + 1))).toThrow(
      "A cabinet takes at most 24 sections. This one has 25.",
    );
  });

  it("stays closed, inside its box and its own mirror image at any size, each section inside its own height", () => {
    const kinds = ["drawer", "oven", "microwave", "cabinet"] as const;
    let built = 0;
    for (const [W, D] of [
      [915, 650],
      [600, 600],
      [300, 120],
      [64, 40],
      [5, 5],
      [2400, 333.333],
    ] as const) {
      for (const h of [0.001, 1, 5, 17, 60, 200.001, 450, 3000]) {
        // Every kind in the middle of a list and at its top, where the case's top board is.
        for (const [i, kind] of kinds.entries()) {
          const sections = list([kind, h], [kinds[(i + 1) % 4] as SectionKind, h], [kind, h]);
          const height = sections.reduce((a, s) => a + s.height, 0);
          const { parts } = sectionedCabinet(W, D, height, sections);
          const what = `${W} × ${D}, 3 × ${h} ${kind}`;
          const points: string[] = [];
          const mirrored: string[] = [];
          const middle: Array<[number, number]> = [];
          for (const [n, p] of parts.entries()) {
            const s = partShell(p);
            if (!s) throw new Error(`${what}: a degenerate part`);
            if (openEdges(s) !== 0 || signedVolume(s) <= 0) throw new Error(`${what}: an open or inverted shell`);
            const b = box(s);
            const [hw, hd] = [Math.round(W * 500), Math.round(D * 500)];
            if (b[0][0] < -hw || b[0][1] > hw || b[2][0] < -hd || b[2][1] > hd || b[1][0] < 0 || b[1][1] > height)
              throw new Error(`${what}: outside the cabinet`);
            if (b[0][0] < 0 && b[0][1] > 0 && b[2][0] < 0 && b[2][1] > 0) middle.push(b[1]);
            // Only the case (the two sides, the back and the top board, first in the list) may pass the height
            // where two sections meet.
            if (n >= 4) {
              const k = Math.floor(b[1][0] / (sections[0] as CabinetSection).height);
              if (b[1][1] > (k + 1) * (sections[0] as CabinetSection).height)
                throw new Error(`${what}: over a section`);
            }
            for (let j = 0; j < s.positions.length; j += 3) {
              const [x, y, z] = s.positions.slice(j, j + 3) as [number, number, number];
              points.push(`${x},${y},${z}`);
              mirrored.push(`${-x || 0},${y},${z}`);
            }
          }
          expect(mirrored.sort(), what).toEqual(points.sort());
          // Solid from the floor to the top: each body starts where the last one ends.
          middle.sort((a, b) => a[0] - b[0]);
          expect(middle[0]?.[0], what).toBe(0);
          expect(middle.at(-1)?.[1], what).toBe(height);
          for (let j = 1; j < middle.length; j++) expect(middle[j]?.[0], what).toBe(middle[j - 1]?.[1]);
          built++;
        }
      }
    }
    expect(built).toBe(192);
  });
});

/**
 * Each family's furniture nodes in the Mesh3D, the first 16 hex digits of the SHA-256 of their JSON: one plan with
 * every word of the family at the four turns, two of them in a second size. Only the furniture is hashed, so a change to
 * walls, floors or the GLB writer moves no row. Taken by running this file's own plan and hash over `main` at
 * 25232920, before the card. A card that changes a family on purpose moves that family's row, with its reason here.
 * `mystery` is a word outside the catalogue (a grey box).
 */
const FAMILY_NODES: Readonly<Record<string, string>> = {
  bed: "5b49116e1d189cf0",
  sofa: "3cefaf57fc3347b0",
  table: "1bc523b507a7c3e0",
  rug: "c8ac34a3b9df8a8c",
  wardrobe: "46f8ab64019924f3",
  fridge: "5f86bd8aea818987",
  counter: "7a2fbdb4fed82bc5",
  kitchen_sink: "1ac8903ba42f7acf",
  stove: "5d66c9d2dc32f207",
  cooktop: "9543af9fcaf0d2b4",
  shower: "f61ad4f943ff9bc6",
  wc: "46b68f39217bd069",
  basin: "be6f8b9998b92005",
  nightstand: "a90ca0a8e3ec36ca",
  armchair: "c774b5b8e81678d7",
  loveseat: "6ebaf4460dc98192",
  dining_table: "5c3d389e900e778b",
  coffee_table: "f33ca6d498a2a5f0",
  tv_unit: "20bae48dd0e28b03",
  chair: "00f71aef07baeddb",
  stool: "a29ae3c537340a15",
  bench: "a72f9d04e62b6528",
  desk: "c5c44457e3cf6dd7",
  office_chair: "717bfee4389ae7fd",
  bookshelf: "2faca541cd5de225",
  sofa_l: "0dacfcba2a404ba6",
  chaise: "0e01f073f2949756",
  piano: "63fe26cf05688e13",
  bunk_bed: "73ed7d704b9849ad",
  crib: "829aacaceb22b96e",
  dresser: "40f7262c8f29b3fc",
  vanity: "b05f69517fd5c5a7",
  fireplace: "19657b25ffd5f935",
  radiator: "18b006c91bc322d4",
  sideboard: "1d69600a13c3d453",
  tv: "883fb138d366aa4b",
  coat_rack: "7973c15717903a47",
  shoe_cabinet: "9bae3a61f30f5587",
  mirror: "b2d9909508a56e42",
  floor_lamp: "5e333784312c33d1",
  side_table: "e39c67c0f42a7364",
  console_table: "a1b844da3c69fe89",
  ottoman: "069754a339cc1dde",
  bean_bag: "d33cf32df2a149ea",
  display_cabinet: "50ae54306218f3ce",
  folding_screen: "1d646e1ffec482fd",
  daybed: "f086583b24b328cd",
  wall_art: "78fb2420f096bac2",
  bathtub: "dfc319c60ebdab91",
  oven: "6e06e5904328d5f7",
  dishwasher: "78facf05a822d0cd",
  island: "4abe204d7eb2581a",
  upper_cabinet: "b4b3ae88235f362d",
  washer: "9a0e548c9110fbd3",
  dryer: "117921b176dff4b8",
  bidet: "d77573784ceae524",
  urinal: "ef3676a8b72f67cc",
  laundry_sink: "ec475a87eebcc7b4",
  water_heater: "a16205b1e17000e4",
  range_hood: "49457fef0890d819",
  microwave: "15ce5c54473e2263",
  bar_counter: "8be1b6f4b6e43d54",
  pantry: "0877daa18693e516",
  towel_rail: "92fd119e5dd278b7",
  wall_ac: "fe78e32c7fb53a13",
  condenser: "a2bce459a3744e49",
  chest_freezer: "c8eb08aa17859da9",
  wine_fridge: "c34f9bed54f927c4",
  plant: "ce9ce7204737403d",
  tree: "f887e8ec3de05e29",
  conifer: "03f9e0a75fa882ed",
  shrub: "195a7505261a4568",
  hedge: "caecfcf922c15af5",
  bbq: "01f33be10b580fb2",
  outdoor_table: "a7f2a6ee2353f792",
  outdoor_chair: "f28b568984fe470c",
  umbrella: "07bc8cd64dbe7a05",
  sun_lounger: "26a16decf5516f27",
  car: "159621d564fb5f93",
  bicycle: "66446b4ee90f1110",
  motorcycle: "905fb9bcda9664e2",
  hot_tub: "a5a28732c2272e98",
  swing: "543c6df0b77004dd",
  trampoline: "5c1653c67d5fc407",
  bin: "145c762b288e60d1",
  mailbox: "ae0a90e96d7eda79",
  ev_charger: "ca710a70e2d623bd",
  pergola: "97c20ffeed896dac",
  sandpit: "0851c40f7f33baa9",
  fire_pit: "d5d058cb768d3fa5",
  shed: "c0c1961cf0079b77",
  clothesline: "ef7e8a07a35dd996",
  palm: "d817b48d0f61b3aa",
  flower_bed: "8dce1ddd53f781a1",
  boulder: "5b847d1236171ea6",
  picnic_table: "2355c20313fb9d7f",
  slide: "5d05f9c90cd3be49",
  bollard: "1c3ba870f1426c12",
  bike_rack: "7be7fbcb99263d69",
  raised_bed: "5ae9efdf6ad1f819",
  pool: "e17ad6ae910f5104",
  garden_gate: "9e7108bc4ab28e7e",
  gazebo: "dabef80d5286e413",
  greenhouse: "fd8c6d775420ce01",
  climber: "62cd3b366b150259",
  bamboo: "a42b10539b008869",
  potted_tree: "8a9280a5e3dbe74d",
  stepping_stones: "5057b94594f2e35a",
  meeting_table: "572d3b724b6d588e",
  reception_desk: "f5dc894334274721",
  filing_cabinet: "3696a5df7cf22cd0",
  locker: "bd5241fca752d9bb",
  pool_table: "de10485dc1280f86",
  treadmill: "8b8f9113dba8d3eb",
  whiteboard: "4c06144439146854",
  printer: "a2b641904c175fa3",
  server_rack: "98ea372247c7ec42",
  hospital_bed: "07dee5c1d85a3909",
  workstation: "49bc48fe478f48b9",
  // RM9.1031, a family of its own: measured with the card.
  squat_wc: "16ec0f7ea76b39e4",
  mystery: "31568e1ef9bf32ed",
};

describe("RM9.958 from `sections` in a plan", () => {
  const written = (block = STACK, kind = "tall_cabinet") =>
    plan(`furniture ${kind} id=t at (4000,3000) size 650x915 rotate 90 clear front 900 in k ${block}`);
  const nodeOf = (scene: Scene3D) => {
    const mesh = buildMesh(scene);
    const node = mesh.nodes.find((n) => n.kind === "furniture" && n.id === "t");
    if (!node) throw new Error("no node");
    return { mesh, node, rows: mesh.assumptions.filter((a) => a.kind === "furniture") };
  };

  it("builds the very parts the list makes, and lists what it assumed and nothing of the family's", () => {
    for (const kind of ["tall_cabinet", "pantry", "larder"]) {
      const scene = written(STACK, kind);
      const f = scene.levels[0]?.furniture[0] as Furniture;
      expect(f.sections).toEqual({ height: 2400 * MM, items: ISSUE });
      const { node, rows } = nodeOf(scene);
      const want = build(piece(90));
      const floor = Math.min(...node.shells.flatMap((s) => (s ? [box(s)[1][0]] : [])));
      const down = (s: Shell | null) => s?.positions.map((v, i) => (i % 3 === 1 ? v - floor : v));
      expect(node.shells.map(down)).toEqual(
        want.shells.map((p) => p.s.positions.map((v, i) => (i % 3 === 1 ? v - FLOOR : v))),
      );
      expect(node.extras).toEqual({ category: kind, yaw_deg: -90, asset: "t0:pantry", room: "k" });
      expect(rows).toEqual(want.assumptions.map((a) => ({ ...a, field: `${a.field}(L${scene.levels[0]?.level})` })));
      expect(rows.some((a) => a.field.startsWith("height_mm"))).toBe(false);
    }
  });

  it("stands on its own floor on both storeys, turned and mirrored", () => {
    const r = adaptPlan(STOREYS);
    if (!r.ok) throw new Error(r.refusal.code);
    const nodes = buildMesh(r.scene).nodes.filter((n) => n.kind === "furniture");
    expect(nodes).toHaveLength(2);
    for (const [i, node] of nodes.entries()) {
      const level = r.scene.levels[i] as Scene3D["levels"][number];
      const f = level.furniture[0] as Furniture;
      const shells = node.shells.map((s) => ({ s: s as Shell, slot: s?.slot, box: box(s as Shell) }));
      const floor = Math.min(...shells.map((p) => p.box[1][0]));
      expect(floor - level.elevation).toBe(5 * MM);
      const rises = shells
        .filter(
          ({ box: [x, , z] }) => x[0] < f.centre[0] && f.centre[0] < x[1] && z[0] < f.centre[1] && f.centre[1] < z[1],
        )
        .map((p) => p.box[1].map((v) => (v - floor) / MM))
        .sort((a, b) => (a[0] as number) - (b[0] as number));
      expect(rises.map((v) => v[0])).toEqual([0, 300, 900, 1350, 2382]);
      // The panes are where the placed front faces: to the left downstairs, up the page upstairs.
      const [k, sign] = (
        [
          [0, -1],
          [1, -1],
        ] as const
      )[i] as readonly [0 | 1, 1 | -1];
      for (const p of shells.filter((q) => q.slot === "glass")) {
        const [lo, hi] = p.box[k === 0 ? 0 : 2];
        expect(((lo + hi) / 2 - f.centre[k]) * sign, `storey ${i}`).toBeGreaterThan(200 * MM);
      }
    }
  });

  it("names the storey in each row, so two storeys' cabinets of one id are told apart", () => {
    const r = adaptPlan(STOREYS.replace("as b at", "as a at"));
    if (!r.ok) throw new Error(r.refusal.code);
    expect(new Set(r.scene.levels.map((l) => l.furniture[0]?.id)).size).toBe(1);
    const fields = buildMesh(r.scene)
      .assumptions.filter((a) => a.rule.startsWith("furniture-section-"))
      .map((a) => a.field);
    const levels = r.scene.levels.map((l) => l.level);
    expect(levels).toHaveLength(2);
    const [down, up] = levels.map((n) =>
      fields.filter((f) => f.endsWith(`(L${n})`)).map((f) => f.slice(0, -`(L${n})`.length)),
    );
    expect(down).toContain("case_mm");
    expect(up).toEqual(down);
    expect(new Set(fields).size).toBe(fields.length);
    expect(fields).toHaveLength(2 * down!.length);
  });

  it("keeps the written height where it can only be a grey box, and over walls it rises above", () => {
    const scene = written();
    const f = scene.levels[0]?.furniture[0] as Furniture;
    f.yawDeg = -45;
    const { node } = nodeOf(scene);
    expect(node.shells).toHaveLength(1);
    const [lo, hi] = box(node.shells[0] as Shell)[1];
    expect((hi - lo) / MM).toBe(2400);

    const low = (top: number) => nodeOf(written(`sections height ${top} { cabinet height ${top} }`)).rows;
    const over = (top: number) => low(top).filter((a) => a.rule === "furniture-above-walls");
    expect(over(2400)).toEqual([]);
    expect(over(3200).map((a) => [a.id, a.value, a.provenance])).toEqual([["t", 3200, "authored"]]);
  });

  it("leaves the cabinet beside it, which writes no sections, at its family's height, ledgered as ever", () => {
    const beside = (first: string) =>
      plan(`${first}
      furniture tall_cabinet id=u at (8000,3000) size 600x600 in k`);
    const of = (scene: Scene3D) => {
      const mesh = buildMesh(scene);
      return {
        node: mesh.nodes.find((n) => n.id === "u"),
        rows: mesh.assumptions.filter((a) => a.field.endsWith("(tall_cabinet)")),
      };
    };
    const got = of(beside(`furniture tall_cabinet id=t at (4000,3000) size 600x600 in k ${STACK}`));
    const alone = of(beside(""));
    expect(got.rows).toEqual(alone.rows);
    expect(got.rows.map((a) => a.field)).toContain("height_mm(tall_cabinet)");
    expect(got.node?.shells).toEqual(alone.node?.shells);
  });

  it("takes as many sections as the core does, and one more is refused there", () => {
    expect(MAX_SECTIONS).toBe(CORE_MAX);
    const many = (n: number) =>
      adaptPlan(
        `plan "t" { wall exterior thickness 200 { (0,0) (9000,0) (9000,9000) (0,9000) close }
         furniture larder id=t at (4000,3000) size 600x600 sections height ${n * 100} { ${"microwave height 100 ".repeat(n)}} }`,
      );
    const most = many(CORE_MAX);
    if (!most.ok) throw new Error(most.refusal.code);
    expect(nodeOf(most.scene).node.shells.length).toBeGreaterThan(CORE_MAX);
    expect(many(CORE_MAX + 1).ok).toBe(false);
  });

  it("is refused by the validator when the sections do not make up the height", () => {
    const scene = written();
    expect(validateScene3D(scene)).toEqual([]);
    const s = scene.levels[0]?.furniture[0]?.sections;
    if (!s) throw new Error("no sections");
    s.height += 1;
    expect(validateScene3D(scene)).toEqual([
      { path: "/levels/0/furniture/0/sections/height", message: "must be the sum of the sections, 2400000" },
    ]);
  });
});

describe("RM9.958 a piece with no section list", () => {
  const families: Readonly<Record<string, readonly string[]>> = { ...T0_FAMILIES, mystery: ["mystery"] };

  it("has a pin for every family", () => {
    expect(Object.keys(FAMILY_NODES).sort()).toEqual(Object.keys(families).sort());
  });

  for (const [family, names] of Object.entries(families)) {
    it(`builds ${family} exactly as before`, () => {
      const pieces = names.flatMap((name, i) =>
        [0, 90, 180, 270].map((turn, j) => {
          const size = j < 2 ? "900x600" : "1500x700";
          return `furniture ${name} id=f${i}_${j} at (${200 + 1700 * j},${200 + 1700 * i}) size ${size} rotate ${turn}`;
        }),
      );
      const nodes = buildMesh(plan(pieces.join("\n"))).nodes.filter((n) => n.kind === "furniture");
      expect(nodes).toHaveLength(pieces.length);
      expect(sha256(JSON.stringify(nodes)).slice(0, 16)).toBe(FAMILY_NODES[family]);
    });
  }
});
