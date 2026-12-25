/**
 * Declared roof planes in 3D, one storey (card RM9.77, the 3D half of issue #1603; rulings RM-D197
 * and RM-D291): what the Scene3D carries over from the core, the slabs and boards, the wall and post
 * tops under them, the default flat roof beside a canopy, and that the viewer gets the roof apart
 * from everything a frame or a camera reads. Expected heights are worked out here from the plan's own
 * numbers (pitch, span, eaves), never read back from the mesh.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "@chanmeng666/archlang";
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D, type MeshNode, timeline, validateScene3D } from "../src/index.js";
import { checkNaming, openEdges, readGlbNodes, replayPayload, signedVolume, writeGlb } from "../src/node.js";
import { takesWallLines, wallOutline, withFaces } from "../src/replay/wall-lines.js";
import { MAX_UNION_EDGES, PARTIAL_ROOF } from "../src/mesh/build.js";
import { prism } from "../src/mesh/extrude.js";
import { BESIDE_PARTIAL_ROOF } from "../src/mesh/roof-beside.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { SolidSink } from "../src/mesh/solids.js";
import { WORLD } from "./corpus.js";
import { PIN_TOOL } from "./pins.js";
import { sha256 } from "../../../test/helpers/digest.js";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const COTTAGE = readFileSync(join(DIR, "gable-cottage.arch"), "utf8");
const VERANDA = readFileSync(join(DIR, "veranda.arch"), "utf8");
const CANOPY = readFileSync(join(DIR, "mono-canopy.arch"), "utf8");
const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);

function built(src: string) {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  return { scene: r.scene, warnings: r.warnings, mesh, svg: compile(src, { world: WORLD }).svg };
}
const nodeOf = (m: Mesh3D, key: string): MeshNode => {
  const n = m.nodes.find((x) => x.key === key);
  if (!n) throw new Error(`no node ${key}`);
  return n;
};
/** A node's points as [plan x, plan y, z] in mm. */
const pointsOf = (n: MeshNode): number[][] =>
  n.shells.flatMap((s) =>
    Array.from({ length: s.positions.length / 3 }, (_, i) =>
      [s.positions[3 * i], s.positions[3 * i + 2], s.positions[3 * i + 1]].map((v) => (v as number) / 1000),
    ),
  );
const span = (n: MeshNode): [number, number] => {
  const zs = pointsOf(n).map((p) => p[2] as number);
  return [Math.min(...zs), Math.max(...zs)];
};
/** The highest point of `n` over plan point (x, y), mm. */
const topAt = (n: MeshNode, x: number, y: number): number =>
  Math.max(
    ...pointsOf(n)
      .filter((p) => p[0] === x && p[1] === y)
      .map((p) => p[2] as number),
  );
const rules = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule);

describe("declared roof planes: every solid is closed (card RM9.77)", () => {
  for (const [name, src] of [
    ["gable cottage", COTTAGE],
    ["veranda", VERANDA],
    ["mono canopy", CANOPY],
  ] as const)
    it(`${name}: shells closed, outward and whole micrometres; the GLB names every node`, async () => {
      const { mesh } = built(src);
      for (const n of mesh.nodes)
        for (const s of n.shells) {
          expect(openEdges(s), n.key).toBe(0);
          expect(signedVolume(s), n.key).toBeGreaterThan(0);
          expect(s.positions.every(Number.isInteger), n.key).toBe(true);
        }
      const { levels, nodes } = await readGlbNodes(await writeGlb(mesh));
      expect(checkNaming(nodes, levels, mesh).failures).toEqual([]);
      expect(nodes.length).toBe(mesh.nodes.length);
    });
});

describe("a gable cottage: ridge along x, 37°, eaves left to the storey's 2600 mm", () => {
  const { scene, mesh, warnings } = built(COTTAGE);
  // The outline is 500 mm outside the shell's 300 mm wall: 650 from its centreline; the eaves height is
  // measured at the wall's outer face, 500 in from the outline.
  const foot = 2600 - 500 * tan(37);
  const ridge = foot + 3650 * tan(37);

  it("carries two planes over to the Scene3D, sharing the ridge to the micrometre", () => {
    const roof = scene.levels[0]?.roofs[0];
    expect(roof?.form).toBe("gable");
    expect(roof?.fields).toEqual({ form: "authored", eaves: "default", planes: "derived" });
    const planes = roof?.planes ?? [];
    expect(planes).toHaveLength(2);
    const ridgeOf = planes.map((p) =>
      p.ring
        .flatMap((q, i) => (p.z[i] === Math.max(...p.z) ? [`${q[0]},${q[1]},${p.z[i]}`] : []))
        .sort()
        .join(" "),
    );
    expect(ridgeOf[0]).toBe(ridgeOf[1]);
    for (const p of planes) {
      expect(Math.min(...p.z) / 1000).toBeCloseTo(foot, 2);
      expect(Math.max(...p.z) / 1000).toBeCloseTo(ridge, 2);
      expect([...p.edges].sort()).toEqual(["eave", "join", "verge", "verge"]);
    }
    expect(scene.meta.assumptions.some((a) => a.rule === "roof-eaves-storey-height")).toBe(true);
    expect(scene.meta.assumptions.some((a) => a.rule === "roof-default-flat")).toBe(false);
  });

  it("lays 150 mm slabs whose top is the plane, two fascias and four verges, all hidden", () => {
    const [, top] = span(nodeOf(mesh, "L1/roof:roof_1:plane-0"));
    expect(top).toBeCloseTo(ridge, 2);
    const at = pointsOf(nodeOf(mesh, "L1/roof:roof_1:plane-0")).filter((p) => p[1] === 3000 && p[0] === -625);
    expect(Math.max(...at.map((p) => p[2] as number)) - Math.min(...at.map((p) => p[2] as number))).toBeCloseTo(150, 2);
    expect(nodeOf(mesh, "L1/roof:roof_1:fascia").shells).toHaveLength(2);
    expect(nodeOf(mesh, "L1/roof:roof_1:verge").shells).toHaveLength(4);
    const roofs = mesh.nodes.filter((n) => n.kind === "roof");
    expect(roofs).toHaveLength(4); // and no flat roof beside the declared one
    expect(roofs.every((n) => n.hidden === true)).toBe(true);
    // The slabs and boards fill the outline when the chimney ends below them. Raising it
    // removes exactly its 600 mm square plus half the 120 mm wall on either side.
    const below = built(COTTAGE.replace("height 5600", "height 1800")).mesh;
    const volumeOf = (ns: MeshNode[]) => ns.flatMap((n) => n.shells).reduce((v, s) => v + signedVolume(s), 0) / 1e9;
    const volume = volumeOf(below.nodes.filter((n) => n.kind === "roof"));
    expect(Math.abs(volume / (9300 * 7300 * 150) - 1)).toBeLessThan(1e-6);
    expect(volume - volumeOf(roofs)).toBeCloseTo(720 * 720 * 150, 2);
    // Its own thickness row, never the flat slab's.
    expect(rules(mesh, "roof-pitched-buildup-default")).toHaveLength(1);
    expect(rules(mesh, "roof-flat-150")).toHaveLength(0);
  });

  it("takes the gable walls and the partition up to the peak, and the eaves walls to the slope", () => {
    const shell = nodeOf(mesh, "L1/wall:shell");
    const peak = ridge - 150;
    expect(topAt(shell, -150, 3000)).toBeCloseTo(peak, 2);
    expect(topAt(shell, 8150, 3000)).toBeCloseTo(peak, 2);
    // The outer face of an eaves wall: the eaves height less the slab.
    expect(topAt(shell, -150, -150)).toBeCloseTo(2450, 2);
    expect(topAt(shell, 8150, 6150)).toBeCloseTo(2450, 2);
    expect(span(nodeOf(mesh, "L1/wall:mid"))[1]).toBeCloseTo(peak, 2);
    expect(rules(mesh, "top-follows-roof").map((a) => a.id)).toEqual(["shell", "mid"]);
  });

  it("keeps an authored height whole through the roof, ledgered and with no warning (RM-D291)", () => {
    expect(span(nodeOf(mesh, "L1/wall:ch"))).toEqual([0, 5600]);
    const [row, ...more] = rules(mesh, "wall-through-roof");
    expect(more).toEqual([]);
    expect(row).toMatchObject({ kind: "wall", id: "ch", provenance: "authored" });
    expect(warnings).toEqual([]);
  });

  it("keeps an authored height that stops short of the roof, and ledgers the gap", () => {
    const low = built(
      COTTAGE.replace("wall id=mid partition thickness 100", "wall id=mid partition thickness 100 height 2400"),
    );
    expect(span(nodeOf(low.mesh, "L1/wall:mid"))).toEqual([0, 2400]);
    expect(rules(low.mesh, "wall-below-roof").map((a) => [a.id, a.provenance])).toEqual([["mid", "authored"]]);
  });

  it("an authored height equal to the storey's is still authored", () => {
    const same = built(
      COTTAGE.replace("wall id=mid partition thickness 100", "wall id=mid partition thickness 100 height 2600"),
    );
    expect(span(nodeOf(same.mesh, "L1/wall:mid"))).toEqual([0, 2600]);
  });
});

describe("the veranda of issue #1603: three faces, two hips, on the ground floor", () => {
  const { scene, mesh } = built(VERANDA);

  it("builds three faces that share their hips, boarded on eaves and verges and not on the wall", () => {
    const roof = scene.levels[0]?.roofs[0];
    expect(roof?.form).toBe("edges");
    expect(roof?.planes).toHaveLength(3);
    const seen = new Map<string, number>();
    for (const p of roof?.planes ?? [])
      p.ring.forEach((a, i) => {
        if (p.edges[i] !== "join") return;
        const j = (i + 1) % p.ring.length;
        const ends = [`${a},${p.z[i]}`, `${p.ring[j]},${p.z[j]}`].sort().join(" ");
        seen.set(ends, (seen.get(ends) ?? 0) + 1);
      });
    // Each shared edge is in exactly two faces, end for end. Two are the hips; the third is 0.35 mm long:
    // the issue's whole-millimetre corners leave the hips meeting that far off the wall's corner.
    expect([...seen.values()]).toEqual([2, 2, 2]);
    expect(nodeOf(mesh, "L0/roof:roof_1:fascia").shells).toHaveLength(3);
    expect(nodeOf(mesh, "L0/roof:roof_1:verge").shells).toHaveLength(2);
    expect(rules(mesh, "roof-plane-too-small-to-board")).toEqual([]);
    // No board within the wall edges' 25 mm (plan x = -140 above y = 12740, and y = 13140).
    const nearWall = ["fascia", "verge"].flatMap((p) => pointsOf(nodeOf(mesh, `L0/roof:roof_1:${p}`)));
    expect(nearWall.filter((p) => (p[0] as number) > -115 && (p[1] as number) < 13115)).toEqual([]);
  });

  it("stands its posts under the faces, not at the storey's height", () => {
    // vp2's outer edge is y = 17200, 60 past the eave (17140, at 2500); its inner one 60 inside.
    const [, top] = span(nodeOf(mesh, "L0/column:vp2"));
    expect(top).toBeCloseTo(2500 + 60 * tan(7) - 150, 2);
    expect(rules(mesh, "top-follows-roof").map((a) => a.id)).toEqual(["vp1", "vp2", "vp3", "vp4", "vp5"]);
  });

  it("leaves the house itself and its upper storey's flat roof as they are", () => {
    expect(nodeOf(mesh, "L1/roof:roof").extras.form).toBe("flat");
    expect(rules(mesh, "top-follows-roof").some((a) => a.id === "shell" || a.id === "up")).toBe(false);
    const [, top] = span(nodeOf(mesh, "L0/wall:shell"));
    expect(top).toBe(2460); // under the storey above's 200 mm slab
  });
});

describe("a mono-pitch canopy beside a house without a roof", () => {
  const { scene, mesh } = built(CANOPY);

  it("falls from the house to its eave, with no board on its high side", () => {
    const plane = scene.levels[0]?.roofs[0]?.planes?.[0];
    expect(scene.levels[0]?.roofs[0]?.form).toBe("mono");
    expect(Math.max(...(plane?.z ?? [])) / 1000).toBeCloseTo(2400 + 1500 * tan(10), 2);
    expect([...(plane?.edges ?? [])].sort()).toEqual(["eave", "high", "verge", "verge"]);
    expect(nodeOf(mesh, "L1/roof:roof_1:fascia").shells).toHaveLength(1);
  });

  it("does not stand in for the house's roof: the default flat one is still built", () => {
    expect(span(nodeOf(mesh, "L1/roof:roof"))).toEqual([3000, 3150]);
    expect(rules(mesh, "roof-default-footprint")).toHaveLength(1);
    expect(rules(mesh, "roof-flat-150")).toHaveLength(1);
    expect(span(nodeOf(mesh, "L1/wall:shell"))).toEqual([0, 3000]);
  });
});

describe("turned and mirrored plans build the same roof (no `place`: the core keeps `roof` out of a component)", () => {
  type Turn = (x: number, y: number) => [number, number];
  const TURNS: Array<[string, Turn]> = [
    ["a quarter turn", (x, y) => [-y, x]],
    ["a half turn", (x, y) => [-x, -y]],
    ["three quarters", (x, y) => [y, -x]],
    ["mirrored left to right", (x, y) => [-x, y]],
    ["mirrored top to bottom", (x, y) => [x, -y]],
  ];
  const AT = 20000;
  const plan = (f: Turn): string => {
    const p = (x: number, y: number): string => `(${f(x, y)[0] + AT},${f(x, y)[1] + AT})`;
    const post = (id: string, x: number, y: number): string => {
      const [a, b] = [f(x, y), f(x + 120, y + 120)];
      return `column id=${id} at (${Math.min(a[0], b[0]) + AT},${Math.min(a[1], b[1]) + AT}) size 120x120`;
    };
    return `plan "turned" { units mm height 2660
      wall id=shell exterior thickness 400 { ${p(60, 5200)} ${p(7800, 5200)} ${p(7800, 12940)} ${p(60, 12940)} close }
      room id=hall polygon ${p(60, 5200)} ${p(7800, 5200)} ${p(7800, 12940)} ${p(60, 12940)} label "Hall" uses living
      door id=front on shell at 3000 width 1000
      roof overhang 500 wall shell ridge ${f(1, 0)[0] !== 0 ? "x" : "y"} pitch 30
      roof polygon ${p(5020, 13640)} ${p(5020, 17640)} ${p(-2297, 17640)} ${p(-4640, 15297)} ${p(-4640, 12740)} ${p(-640, 12740)} ${p(-640, 13640)} edges verge eave eave eave verge wall wall pitch 7 eaves 2500
      ${post("a", 4900, 17580)} ${post("b", -4580, 15270)} }`;
  };
  /** Per element (a roof's planes as one): volume, and its points. */
  const solids = (src: string) => {
    const out = new Map<string, { volume: number; points: number[][] }>();
    for (const n of built(src).mesh.nodes) {
      const key = n.key.replace(/plane-\d+$/, "planes");
      const was = out.get(key) ?? { volume: 0, points: [] };
      was.volume += n.shells.reduce((v, s) => v + signedVolume(s), 0);
      was.points.push(...pointsOf(n));
      out.set(key, was);
    }
    return out;
  };
  const straight = solids(plan((x, y) => [x, y]));
  for (const [name, f] of TURNS)
    it(name, () => {
      const turned = solids(plan(f));
      expect([...turned.keys()].sort()).toEqual([...straight.keys()].sort());
      for (const [key, a] of straight) {
        const b = turned.get(key) as { volume: number; points: number[][] };
        expect(Math.abs(b.volume / a.volume - 1), `${key}: volume`).toBeLessThan(1e-6);
        if (!key.includes("/roof:")) continue;
        // Every corner of the roof lands where the turn puts it (2 µm: each side rounds its own).
        for (const [x, y, z] of a.points as Array<[number, number, number]>) {
          const [u, v] = f(x - AT, y - AT);
          const off = Math.min(
            ...b.points.map((q) =>
              Math.max(
                Math.abs((q[0] as number) - u - AT),
                Math.abs((q[1] as number) - v - AT),
                Math.abs((q[2] as number) - z),
              ),
            ),
          );
          expect(off, `${key}: corner ${x}, ${y}, ${z}`).toBeLessThanOrEqual(0.0021);
        }
      }
    });
});

describe("a point in the middle of a straight outline edge changes no plane and no board", () => {
  // The core joins outline edges that run on in one line, so one plane's eave lies over two of them.
  const turns = [
    ["as drawn", (x: number, y: number) => [x, y], "x"],
    ["mirrored", (x: number, y: number) => [-x, y], "x"],
    ["turned", (x: number, y: number) => [-y, x], "y"],
  ] as const;
  for (const [turn, at, ridge] of turns)
    for (const [form, middles, roof] of [
      ["ridge on a polygon", [[6000, 0]], `ridge ${ridge} pitch 40 eaves 2500`],
      [
        "ridge, two points",
        [
          [4000, 0],
          [9000, 0],
        ],
        `ridge ${ridge} pitch 40 eaves 2500`,
      ],
      ["hips round a wall", [[6000, 0]], "pitch 40 eaves 2500"],
    ] as const)
      it(`${form}, ${turn}`, () => {
        const house = (extra: readonly (readonly [number, number])[]) => {
          const pts = (inset: number): string =>
            [[0, 0], ...extra, [12000, 0], [12000, 8000], [0, 8000]]
              .map(([x, y]) => {
                const in1 = (v: number, max: number): number => (v === 0 ? inset : v === max ? max - inset : v);
                return `(${at(in1(x as number, 12000), in1(y as number, 8000)).join(",")})`;
              })
              .join(" ");
          const words = Array.from({ length: 4 + extra.length }, () => "eave").join(" ");
          const line =
            form === "hips round a wall"
              ? `roof overhang 400 wall shell edges ${words} ${roof}`
              : `roof polygon ${pts(0)} ${roof}`;
          return built(`plan "Split eave" {
  units mm
  wall id=shell exterior thickness 200 { ${pts(500)} close }
  ${line}
}`);
        };
        const [plain, split] = [house([]), house(middles)];
        const planes = split.scene.levels[0]?.roofs[0]?.planes ?? [];
        const eaves = planes.flatMap((q) => q.edges).filter((e) => e === "eave");
        expect(eaves).toHaveLength(form === "hips round a wall" ? 4 : 2);
        expect(planes).toEqual(plain.scene.levels[0]?.roofs[0]?.planes);
        const roofs = (m: Mesh3D) => m.nodes.filter((n) => n.kind === "roof").map((n) => [n.key, n.shells]);
        expect(roofs(split.mesh)).toEqual(roofs(plain.mesh));
      });
});

describe("the viewer's payload keeps the roof apart (RM-D197: hidden until asked for)", () => {
  const { mesh, svg } = built(COTTAGE);

  it("lists the roofs beside the nodes, never in them or with a visible event", () => {
    const p = replayPayload(mesh, { title: "t", svg });
    expect(p.nodes.some((n) => n.kind === "roof")).toBe(false);
    expect(p.roofs?.map((n) => n.key)).toEqual(mesh.nodes.filter((n) => n.hidden).map((n) => n.key));
    expect(p.roofShown).toBeUndefined();
    const roofs = timeline(mesh).filter((e) => e.key.includes("/roof:"));
    expect(roofs.every((e) => e.hidden)).toBe(true);
  });

  it("`roof: true` changes only the start, and the ledger says who chose it", () => {
    const off = replayPayload(mesh, { title: "t", svg });
    const on = replayPayload(mesh, { title: "t", svg, roof: true });
    expect(on).toEqual({ ...off, roofShown: true });
    const r = adaptPlan(COTTAGE, { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    const shown = buildMesh(r.scene, { roofShown: true });
    expect(shown.nodes).toEqual(mesh.nodes);
    expect(rules(shown, "roof-view-shown")).toMatchObject([{ kind: "roof", value: "shown", provenance: "user-param" }]);
    expect(rules(mesh, "roof-view-shown")).toEqual([]);
  });
});

describe("wall outlines under a sloping top", () => {
  const { mesh, svg } = built(COTTAGE);
  const nodes = replayPayload(mesh, { title: "t", svg }).nodes;
  const ranks = nodes.map((_, i) => i);
  const { faces, lines } = wallOutline(nodes, ranks);
  const of = (key: string): number[][] => {
    const flat = lines[nodes.findIndex((n) => n.key === key)] ?? [];
    return Array.from({ length: flat.length / 6 }, (_, i) => flat.slice(6 * i, 6 * i + 6).map((v) => v / 1000));
  };

  it("draws the rake of a gable wall and the ridge across its top, and no seam of its triangles", () => {
    const shell = of("L1/wall:shell");
    const slanted = shell.filter((s) => s[1] !== s[4] && (s[0] !== s[3] || s[2] !== s[5]));
    // Every slanting line runs along a wall face (one plan coordinate kept): a seam would cross the top.
    expect(slanted.length).toBeGreaterThanOrEqual(8);
    expect(slanted.filter((s) => s[0] !== s[3] && s[2] !== s[5])).toEqual([]);
    // The ridge lies across the left gable's 300 mm.
    const peak = Math.max(...shell.flatMap((s) => [s[1] as number, s[4] as number]));
    const ridge = shell.filter(
      (s) => s[1] === peak && s[4] === peak && Math.max(s[0] as number, s[3] as number) <= 150,
    );
    expect(ridge.reduce((sum, s) => sum + Math.abs((s[3] as number) - (s[0] as number)), 0)).toBeCloseTo(300, 2);
  });

  it("the walls less the faces they share are still whole: the same solid, joined or alone", () => {
    for (const mode of ["joined", "alone"] as const) {
      let [was, now] = [0, 0];
      nodes.forEach((n, i) => {
        const fix = faces[i];
        if (!takesWallLines(n)) return;
        was += signedVolume(n);
        const left = withFaces(n, fix, mode);
        now += signedVolume({ positions: [...left.positions], indices: [...left.indices] });
      });
      expect(Math.abs(now / was - 1), mode).toBeLessThan(1e-8);
    }
  });
});

describe("a gable whose sides differ, with a verge of its own (card RM9.207)", () => {
  // The design's room: 9000 × 7000 on the centreline of a 400 mm wall, faces at y -200 and 7200.
  const { scene, mesh } = built(`plan "Attic" {
  units mm
  wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  room id=attic at (0,0) size 9000x7000 label "Attic" uses bedroom
  door at (0,3300) width 900
  roof overhang 400 verge 500 wall main ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240 up pitch 25 eaves 2500 ceiling 2240
}
`);
  const ridgeY = (1250 - 2500 + tan(25) * -200 + tan(37) * 7200) / (tan(25) + tan(37));
  const ridgeZ = 1250 + tan(37) * (7200 - ridgeY);

  it("carries both planes over, each with its own foot, meeting at the ridge", () => {
    const planes = scene.levels[0]?.roofs[0]?.planes ?? [];
    expect(planes.map((p) => [...p.edges].sort())).toEqual([
      ["eave", "join", "verge", "verge"],
      ["eave", "join", "verge", "verge"],
    ]);
    const [north, south] = planes.map((p) => [Math.min(...p.z) / 1000, Math.max(...p.z) / 1000]);
    expect(north?.[0]).toBeCloseTo(2500 - 400 * tan(25), 2);
    expect(south?.[0]).toBeCloseTo(1250 - 400 * tan(37), 2);
    expect(north?.[1]).toBeCloseTo(ridgeZ, 2);
    expect(north?.[1]).toBe(south?.[1]);
  });

  it("stands the verge boards at the new edge and each fascia under its own eave", () => {
    const xs = pointsOf(nodeOf(mesh, "L1/roof:roof_1:verge")).map((p) => p[0] as number);
    expect([...new Set(xs)].sort((a, b) => a - b)).toEqual([-700, -675, 9675, 9700]);
    const fascia = pointsOf(nodeOf(mesh, "L1/roof:roof_1:fascia"));
    const top = (y: number) => Math.max(...fascia.filter((p) => p[1] === y).map((p) => p[2] as number));
    // A board is 25 mm thick, so its top at its inner edge is the plane's, 25 mm in from the outline.
    expect(top(-575)).toBeCloseTo(2500 - 375 * tan(25), 2);
    expect(top(7575)).toBeCloseTo(1250 - 375 * tan(37), 2);
  });

  it("runs the gable walls up to the ridge's underside", () => {
    const [, top] = span(nodeOf(mesh, "L1/wall:main"));
    expect(top).toBeCloseTo(ridgeZ - 150, 1);
  });
});

describe("two roofs of one storey, one over the other (card RM9.280)", () => {
  // The same outline to the left of x = 3000: `HIGH` over the whole house, `LOW` under it on the left.
  const HIGH = "roof polygon (-300,-300) (6300,-300) (6300,4300) (-300,4300) rise up pitch 20 eaves 2600";
  const LOW = "roof polygon (-300,-300) (3000,-300) (3000,4300) (-300,4300) rise up pitch 5 eaves 2300";
  const house = (...roofs: string[]) =>
    built(`plan "Two roofs" { units mm
      height 2600
      wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      wall id=mid partition thickness 100 { (4000,0) (4000,4000) }
      room id=r at (0,0) size 6000x4000
      column id=post at (1000,1000) size 200x200
      ${roofs.join("\n")}
    }`).mesh;
  const through = (m: Mesh3D) => rules(m, "top-through-lower-roof").map((a) => [a.kind, a.id, a.field, a.value]);

  it("a top follows the first written, and says where it goes up through a lower one", () => {
    const m = house(HIGH, LOW);
    expect(through(m)).toEqual([
      ["column", "post", "through(L1)", ["roof_2"]],
      ["wall", "shell", "through(L1)", ["roof_2"]],
    ]);
    // `mid` stands past the lower roof. The other way round every top stays under both.
    expect(through(house(LOW, HIGH))).toEqual([]);
  });

  it("says nothing of one roof, of two side by side, or of two at one height", () => {
    expect(through(house(HIGH))).toEqual([]);
    expect(through(house(HIGH, HIGH))).toEqual([]);
    const right = LOW.replaceAll("(3000,", "(6300,").replaceAll("(-300,", "(3000,").replace("2300", "2700");
    expect(through(house(LOW, right))).toEqual([]);
    expect(through(house(right, LOW))).toEqual([]);
  });
});

describe("a long outline beside a pitched roof (card RM9.280)", () => {
  /** A saw-tooth outline of `n` points over the lower part of the house. */
  const saw = (n: number): string =>
    `${Array.from({ length: n - 2 }, (_, i) => `(${Math.round((20000 * i) / (n - 3))},${i % 2 ? 200 + ((i * 89) % 97) : (i * 79) % 97})`).join(" ")} (20000,4500) (0,4500)`;
  const house = (n: number, depth: number) =>
    built(`plan "Saw" { units mm
      height 2600
      wall id=shell exterior thickness 200 { (0,0) (20000,0) (20000,10000) (0,10000) close }
      room id=r at (0,0) size 20000x10000
      roof polygon ${saw(n)}
      roof polygon (0,4000) (20000,4000) (20000,${4000 + depth}) (0,${4000 + depth}) rise up pitch 20 eaves 2600
    }`).mesh;
  /** What the assumed flat roof was laid on. The slab alone would not tell: a room mostly bare gets one of its own. */
  const laid = (m: Mesh3D) => rules(m, "roof-default-footprint").map((a) => a.value);

  it("reads the same cover on either side of the limit, and 2000 points well within the time", () => {
    // The saw covers some 43 % of the walls' outline. With a slope of 5000 mm the two cover nearly all of it; with one
    // of 900 mm, 500 mm of it over the saw's strip too, the sum is over half and the union is not.
    for (const n of [40, MAX_UNION_EDGES - 10, MAX_UNION_EDGES + 10, 2000]) {
      expect(laid(house(n, 5000)), String(n)).toEqual([]);
      expect(laid(house(n, 900)), String(n)).toEqual([PARTIAL_ROOF]);
    }
  }, 30_000);

  const SQUARE = `height 2600
    wall id=shell exterior thickness 200 { (0,0) (20000,0) (20000,20000) (0,20000) close }
    roof polygon (0,21000) (3000,21000) (3000,23000) (0,23000) rise up pitch 30 eaves 2600`;
  /** `k` strips `w` wide each way over the square, or over its first `l` mm each way. */
  const weave = (k: number, w: number, l = 20000): string =>
    Array.from({ length: k }, (_, i) => {
      const [a, b] = [Math.round((i * l) / k) + 20, Math.round((i * l) / k) + 20 + w];
      return `roof polygon (${a},0) (${b},0) (${b},${l}) (${a},${l})
        roof polygon (0,${a}) (${l},${a}) (${l},${b}) (0,${b})`;
    }).join("\n");

  it("a house with no room keeps its flat roof where outlines that cross or lie on one another add up to over half", () => {
    // 33 strips each way cover 45 % and add up to 52 %.
    const crossed = built(`plan "Weave" { units mm ${SQUARE}\n${weave(33, 160)} }`).mesh;
    expect(laid(crossed)).toEqual(["wall footprint"]);
    // One outline of 1500 points written twice: 30 %, and 60 % in the sum.
    const comb = Array.from({ length: 1497 }, (_, i) => `(${Math.round((20000 * (i + 1)) / 1498)},${i % 2 ? 90 : 0})`);
    const twice = `roof polygon (0,0) ${comb.join(" ")} (20000,6000) (0,6000)\n`.repeat(2);
    expect(laid(built(`plan "Twice" { units mm ${SQUARE}\n${twice} }`).mesh)).toEqual(["wall footprint"]);
  }, 30_000);

  const untold = (m: Mesh3D) => rules(m, "roof-cover-unresolved").map((a) => [a.id, a.field, a.value]);

  it("says so where the cut costs more than the allowance, and a bare room keeps its flat roof all the same", () => {
    const spent = [["L1", "footprint_beside", { reason: "exceeds the geometry budget" }]];
    const m = built(`plan "Weave" { units mm ${SQUARE}\n${weave(150, 36)} }`).mesh;
    expect(untold(m)).toEqual(spent);
    expect(laid(m)).toEqual([]);
    // The strips end at 16 m, short of the one room.
    const room = "room id=bare at (16500,16500) size 3400x3400";
    const beside = built(`plan "Weave" { units mm ${SQUARE}\n${room}\n${weave(150, 70, 16000)} }`).mesh;
    // With a room drawn the rooms settle it, each for itself, and the outline's share is not asked (card RM9.574).
    expect(untold(beside)).toEqual([]);
    expect(laid(beside)).toEqual([BESIDE_PARTIAL_ROOF]);
  }, 30_000);

  it("says so where a cut does not resolve", () => {
    const src = `plan "Weave" { units mm ${SQUARE}\n${weave(33, 160)} }`;
    expect(untold(built(src).mesh)).toEqual([]);
    const cut = vi.spyOn(SlabCuts.prototype, "cut").mockReturnValue(null);
    try {
      const m = built(src).mesh;
      expect(untold(m)).toEqual([["L1", "footprint_beside", { reason: "a cut does not resolve" }]]);
      expect(laid(m)).toEqual([]);
    } finally {
      cut.mockRestore();
    }
  });
});

it("an opening whose lintel told no cell stops under the roof all the same (card RM9.345)", () => {
  const { scene } = built(COTTAGE);
  const lv = scene.levels[0];
  const roof = lv?.roofs[0];
  const o = lv?.openings.find((x) => x.id === "south");
  const w = lv?.walls.find((x) => x.id === o?.host);
  if (!lv || !roof || !o || !w) throw new Error("no window in the cottage's wall");
  const at = (told: boolean) => {
    const sink = new SolidSink();
    sink.storey(lv, [{ ...roof, rooms: { outlined: [], other: [] } }]);
    const cut = { outer: o.cut };
    if (told) sink.wallParts(cut, o.id);
    const span = (high: number) => ({ low: 2_000_000, high, capped: false });
    const of = (kind: "wall" | "window", id: string, poly: (typeof w.body)[number], z1: number) => {
      const shell = prism(poly, 0, z1);
      if (!shell) throw new Error("no shell");
      if (kind === "wall") sink.follows([shell], poly, 0, span(z1), 2_600_000);
      else sink.prism(shell, poly, 0, z1);
      const extras = kind === "wall" ? { category: "exterior" } : {};
      sink.node({ key: `L1/${kind}:${id}`, level: 1, kind, id, stage: 1, order: 0, extras, shells: [shell] } as never);
    };
    for (const body of w.body) of("wall", w.id, body, 4_000_000);
    of("window", o.id, cut, 6_000_000);
    sink.endStorey(lv, lv.roofs);
    return sink.solids.find((s) => s.kind === "window")?.z1;
  };
  expect(at(false)).toBeLessThan(4_000_000);
  // `[[]]` used to answer for the opening: under no roof, so nothing stopped it.
  expect(at(true)).toBe(at(false));
});

it("the gable cottage: one digest of its mesh on every machine (design § 8; card RM9.280)", () => {
  const { scene } = built(COTTAGE);
  const mesh = buildMesh({ ...scene, meta: { ...scene.meta, tool: PIN_TOOL } });
  expect(sha256(JSON.stringify(mesh))).toBe("a90655a19191bbf660109849c76e3bd98777670947ee504fd85332e7230f0ae2");
});
