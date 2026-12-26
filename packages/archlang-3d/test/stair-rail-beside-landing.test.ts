/**
 * A flight beside a lower landing of its own stair carries a balustrade (card RM9.577).
 *
 * RM9.559 guards a flight's edge beside a lower flight. Where three flights run side by side and are not all
 * of one length, the third also passes the landing between the first two, a storey's worth lower, and that
 * stretch stood open. Each tread is now asked for the landing past it as it is for the flight past it.
 *
 * The check below does not read the ledger: for every tread of every flight edge it finds the flight or
 * landing of the stair lying past it from the Scene3D alone, and asks the mesh for a handrail along it.
 * `UNCHANGED` holds the stairs whose flights lie only beside flights: their meshes are byte for byte those
 * of the code before the card (digests taken on it, with this file's own `digest`).
 */
import { describe, expect, it } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, buildMesh, type Mesh3D, type Scene3D, STAIR_DETAIL } from "../src/index.js";
import type { Stair, StairFlight } from "../src/scene3d/types.js";
import { WORLD } from "./corpus.js";

const MM = 1000;
type Box = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];

const F = (x: number, y: number, h = 2000): string => `flight at (${x},${y}) size 1000x${h}`;
const L = (x: number, y: number, w = 2000): string => `landing at (${x},${y}) size ${w}x1500`;
/** Each a stair's pieces in climbing order; flights 1000 wide run along y, side by side. */
const CASES: Readonly<Record<string, readonly string[]>> = {
  dogleg: [F(0, 1500), L(0, 0), F(1000, 1500)],
  three: [F(0, 1500), L(0, 0), F(1000, 1500), L(1000, 3500), F(2000, 1500)],
  four: [F(0, 1500), L(0, 0), F(1000, 1500), L(1000, 3500), F(2000, 1500), L(2000, 0), F(3000, 1500)],
  "from the right": [F(2000, 1500), L(1000, 0), F(1000, 1500), L(0, 3500), F(0, 1500)],
  "from the far end": [F(0, 1500), L(0, 3500), F(1000, 1500), L(1000, 0), F(2000, 1500)],
  "round a middle flight": [F(0, 1500), L(0, 0, 3000), F(2000, 1500), L(1000, 3500), F(1000, 1500)],
  "round a middle flight, from the right": [F(2000, 1500), L(0, 0, 3000), F(0, 1500), L(0, 3500), F(1000, 1500)],
  "a longer middle flight": [F(0, 1500, 1000), L(0, 0), F(1000, 1500, 3000), L(1000, 4500), F(2000, 2500)],
  "a third flight past the first landing": [
    F(0, 1500, 3000),
    L(0, 0),
    F(1000, 1500, 1000),
    L(1000, 2500),
    F(2000, 500),
  ],
  "a longer third flight": [F(0, 1500), L(0, 0), F(1000, 1500), L(1000, 3500), F(2000, 500, 3000)],
  "four, the last two past a landing": [
    F(0, 1500),
    L(0, 0),
    F(1000, 1500),
    L(1000, 3500),
    F(2000, 500, 3000),
    L(2000, -1000),
    F(3000, 500, 3500),
  ],
};
/** The stairs with a flight beside a lower landing: the ones this card changes. */
const BESIDE_LANDING = [
  "a third flight past the first landing",
  "a longer third flight",
  "four, the last two past a landing",
];

const stair = (pieces: readonly string[], clause = ""): string =>
  `stair id=s dir up width 1000 ${clause}{\n${pieces.join("\n")}\n}`;
const WALLS =
  "wall id=w exterior thickness 200 { (-9000,-9000) (19000,-9000) (19000,19000) (-9000,19000) (-9000,-9000) }";
const plan = (body: string, height = 4200, placed = ""): string =>
  placed
    ? `plan "T" { units mm\n height ${height}\n ${WALLS}\n component k() {\n${body}\n}\n place k() as a at (5000,5000) ${placed}\n}`
    : `plan "T" { units mm\n height ${height}\n ${WALLS}\n ${body}\n}`;

const sceneOf = (src: string): Scene3D => {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return r.scene;
};
const digest = (m: Mesh3D): string => sha256(JSON.stringify(m));
const boxOf = (positions: ArrayLike<number>): Box => {
  const b: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const k = i % 3;
    b[k] = Math.min(b[k] as number, positions[i] as number);
    b[k + 3] = Math.max(b[(k + 3) as 3 | 4 | 5], positions[i] as number);
  }
  return b;
};
const shellsOf = (m: Mesh3D, part: string | undefined): Box[] =>
  m.nodes.filter((n) => n.kind === "stair" && n.part === part).flatMap((n) => n.shells.map((s) => boxOf(s.positions)));
const row = (m: Mesh3D, rule: string) =>
  m.assumptions.filter((a) => a.rule === rule).map((a) => [a.field, a.value] as const);
const OVER = "stair-balustrade-over-flight";

const alongY = (f: StairFlight): boolean => f.foot === "top" || f.foot === "bottom";
/** The run coordinate of a flight's foot. */
const footOf = (f: StairFlight): number =>
  f.foot === "top"
    ? f.at[1]
    : f.foot === "bottom"
      ? f.at[1] + f.size.h
      : f.foot === "left"
        ? f.at[0]
        : f.at[0] + f.size.w;

/**
 * Every tread of `s` with a flight or a landing of the stair `drop` risers or more lower past one of its
 * edges, and no handrail of `mesh` along that edge there. Level landings only.
 */
function unguarded(s: Stair, mesh: Mesh3D): string[] {
  const flights = s.flights ?? [];
  const landings = s.landings ?? [];
  const before: number[] = [];
  flights.reduce((k, f) => {
    before.push(k);
    return k + f.treads + 1;
  }, 0);
  const inside = (b: { at: readonly number[]; size: { w: number; h: number } }, p: readonly number[]): boolean =>
    (p[0] as number) > (b.at[0] as number) &&
    (p[0] as number) < (b.at[0] as number) + b.size.w &&
    (p[1] as number) > (b.at[1] as number) &&
    (p[1] as number) < (b.at[1] as number) + b.size.h;
  const riserAt = (j: number, p: readonly number[]): number => {
    const f = flights[j] as StairFlight;
    const y = alongY(f);
    const d = Math.abs((p[y ? 1 : 0] as number) - footOf(f));
    return (before[j] as number) + Math.min(f.treads - 1, Math.floor((d * f.treads) / (y ? f.size.h : f.size.w))) + 1;
  };
  // A handrail: longer than a newel or a baluster is wide.
  const handrails = shellsOf(mesh, "rail").filter((b) => Math.max(b[3] - b[0], b[5] - b[2]) > 100 * MM);
  const out: string[] = [];
  flights.forEach((f, i) => {
    const y = alongY(f);
    const run = y ? f.size.h : f.size.w;
    const sign = f.foot === "top" || f.foot === "left" ? 1 : -1;
    for (const far of [false, true])
      for (let t = 0; t < f.treads; t++) {
        const along = footOf(f) + (sign * (t + 0.5) * run) / f.treads;
        const edge = y ? f.at[0] + (far ? f.size.w : 0) : f.at[1] + (far ? f.size.h : 0);
        const off = edge + (far ? 50 : -50) * MM;
        const p = y ? [off, along] : [along, off];
        const own = (before[i] as number) + t + 1;
        const j = flights.findIndex((g, k) => k !== i && inside(g, p));
        const l = landings.findIndex((g, k) => k < flights.length - 1 && inside(g, p));
        const lower = j >= 0 ? riserAt(j, p) : l >= 0 ? (before[l + 1] as number) : undefined;
        if (lower === undefined || own - lower < STAIR_DETAIL.drop) continue;
        const railed = handrails.some((b) => {
          const [a0, a1, c0, c1] = y ? [b[2], b[5], b[0], b[3]] : [b[0], b[3], b[2], b[5]];
          return a0 <= along && a1 >= along && c0 >= edge - 110 * MM && c1 <= edge + 110 * MM;
        });
        if (!railed)
          out.push(
            `flight ${i + 1}, ${far ? "far" : "near"} edge, tread ${t + 1} over ${j >= 0 ? "a flight" : "a landing"}`,
          );
      }
  });
  return out;
}

/** Digests of `JSON.stringify(mesh)` at 4200 mm, taken on the code before the card. */
const UNCHANGED: Readonly<Record<string, string>> = {
  dogleg: "729c8a687880c727c12a721a0c0a41693ee58dd45dfe1bc122466ca3f15cdb1d",
  three: "db9fdaf77a196c5c8f0d04e5f55ecbf2f1b36974492700ee564188dc7c5b6e65",
  four: "6fee8ca05708878da846bd47292792b555f99db4f5fedba5e9c1737bc96f1b97",
  "from the right": "0feb67424cd1380db4a999fbd7bc8c21f094b8e8b3cf9fbd6f6c1272438fce11",
  "from the far end": "9f664eed75ec32363a2094da38fed88d50b37df34aea738b7e9052160330f699",
  "round a middle flight": "e27cf08b49770541f29d7e92b1ea665d03c80fe793314d5d339c09a269f73d64",
  "round a middle flight, from the right": "c37cd64911c39e413ee21164aa01b6573b774dcfa91788ad54319da1c813637e",
  "a longer middle flight": "e73e729a95c952a640612cb6533eac5b71855dcf3b1815e6d73e94abb9e70887",
};

describe("a flight beside a lower landing of its own stair (card RM9.577)", () => {
  const NAMES = Object.keys(CASES);

  it.each(
    NAMES.flatMap((name) =>
      [4200, 2800, 6000].flatMap((h) => ["", "mirror x", "mirror y", "rotate 90"].map((p) => [name, h, p] as const)),
    ),
  )(
    "%s, %i mm, placed `%s`: no tread stands open over a flight or a landing three risers lower",
    (name, height, placed) => {
      const scene = sceneOf(plan(stair(CASES[name] as readonly string[]), height, placed));
      const s = scene.levels[0]?.stairs[0] as Stair;
      expect(s.flights?.length).toBe(Math.ceil((CASES[name] as readonly string[]).length / 2));
      expect(unguarded(s, buildMesh(scene))).toEqual([]);
    },
  );

  it("the check sees the fault: without the landing's stretch the third flight stands open", () => {
    const scene = sceneOf(plan(stair(CASES["a third flight past the first landing"] as readonly string[])));
    const mesh = buildMesh(scene);
    const cut: Mesh3D = {
      ...mesh,
      nodes: mesh.nodes.map((n) =>
        n.part === "rail"
          ? {
              ...n,
              shells: n.shells.filter(
                (sh) => !(boxOf(sh.positions)[0] === 2_000 * MM && boxOf(sh.positions)[2] < 1_500 * MM),
              ),
            }
          : n,
      ),
    };
    expect(unguarded(scene.levels[0]?.stairs[0] as Stair, cut).length).toBeGreaterThan(0);
  });

  it("the ledger gives the stretch, and the rail runs from the newel it begins on to the head", () => {
    const m = buildMesh(sceneOf(plan(stair(CASES["a third flight past the first landing"] as readonly string[]))));
    // Flight 3 runs 2000 mm from y 2500 to y 500: beside flight 2 to y 1500, beside landing 1 from there on.
    expect(row(m, OVER)).toEqual([
      ["balustrade_over_flight_mm(flight 2, left)", [[250, 1000]]],
      ["balustrade_over_flight_mm(flight 3, left)", [[285.714, 2000]]],
    ]);
    const sloped = shellsOf(m, "rail").filter((b) => b[0] === 2_000 * MM && b[5] - b[2] > 1_000 * MM);
    expect(sloped.map((b) => [b[2], b[5]])).toEqual([[500 * MM, 2_184_286]]);
  });

  it.each(BESIDE_LANDING)("%s: every newel stands on a tread or a landing, and in none", (name) => {
    for (const placed of ["", "mirror x", "rotate 90"]) {
      const m = buildMesh(sceneOf(plan(stair(CASES[name] as readonly string[]), 4200, placed)));
      // Treads and landing slabs are upright boxes, so their own boxes are their bodies.
      const boards = shellsOf(m, undefined);
      const newels = shellsOf(m, "rail").filter((b) => b[3] - b[0] === 60 * MM && b[5] - b[2] === 60 * MM);
      expect(newels.length).toBeGreaterThan(0);
      for (const b of newels)
        for (const s of boards) {
          // A newel is centred on the end of its flight, so half of it may lie over the next board's edge.
          const half = 31 * MM;
          const shared =
            Math.min(b[3], s[3]) - Math.max(b[0], s[0]) > half && Math.min(b[5], s[5]) - Math.max(b[2], s[2]) > half;
          // Over it, or wholly under it: never through it.
          if (shared) expect(b[1] >= s[4] - MM || b[4] <= s[1] + MM, `${name} ${placed}`).toBe(true);
        }
    }
  });

  it("a wall between the flight and the landing closes the stretch, and a doorway in it opens its treads", () => {
    const pieces = CASES["a third flight past the first landing"] as readonly string[];
    // Both ends stand free, so the wall is as long as it is written (RM9.510): y 450 to 1550.
    const wall = "wall id=sp interior thickness 100 { (2000,450) (2000,1550) }";
    const walled = buildMesh(sceneOf(plan(`${wall}\n${stair(pieces)}`)));
    expect(row(walled, OVER).filter(([f]) => String(f).includes("flight 3"))).toEqual([
      ["balustrade_over_flight_mm(flight 3, left)", [[285.714, 857.143]]],
    ]);
    const door = buildMesh(sceneOf(plan(`${wall}\nopening id=gap at (2000,900) width 600 wall sp\n${stair(pieces)}`)));
    // The doorway is beside treads 6 and 7 of flight 3; tread 4 and 5 keep the wall.
    expect(row(door, OVER).filter(([f]) => String(f).includes("flight 3"))).toEqual([
      [
        "balustrade_over_flight_mm(flight 3, left)",
        [
          [285.714, 857.143],
          [1428.571, 2000],
        ],
      ],
    ]);
  });

  it("a `rail` clause that does not name the side leaves it bare, and says so", () => {
    const pieces = CASES["a third flight past the first landing"] as readonly string[];
    const m = buildMesh(sceneOf(plan(stair(pieces, "rail right "))));
    expect(row(m, "stair-rail-omitted-by-plan").filter(([f]) => f === "side(flight 3, left)")).toEqual([
      ["side(flight 3, left)", "omitted"],
    ]);
    expect(row(m, OVER)).toEqual([]);
  });

  it("a tread whose middle is where the landing ends and the flight below it begins is guarded (review m3)", () => {
    // Flight 4 climbs down the page beside landing 1 (its first 1500) and then beside flight 1, which leaves
    // that landing. Its second tread, 1000 to 2000, has its middle on the line between the two.
    const pieces = [
      F(1000, 1500),
      L(1000, 0),
      F(2000, 1500),
      L(2000, 3500),
      F(3000, 0, 3500),
      L(0, -1500, 4000),
      `${F(0, 0, 4000)} risers 5`,
    ];
    const m = buildMesh(sceneOf(plan(stair(pieces))));
    expect(row(m, OVER).filter(([f]) => String(f).includes("flight 4"))).toEqual([
      ["balustrade_over_flight_mm(flight 4, right)", [[0, 3000]]],
    ]);
  });

  it.each(Object.keys(UNCHANGED))("%s: flights beside flights alone build what they built", (name) => {
    expect(digest(buildMesh(sceneOf(plan(stair(CASES[name] as readonly string[])))))).toBe(UNCHANGED[name]);
  });

  it("every stair of the table is pinned, or is one the card changes", () => {
    expect([...Object.keys(UNCHANGED), ...BESIDE_LANDING].sort()).toEqual([...NAMES].sort());
  });
});
