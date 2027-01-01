/**
 * A tall cabinet divided from the floor up into a drawer, an oven, a microwave and doors (card RM9.958,
 * issue #2782), built inside the package: no `.arch` text asks for it yet. The sizes are the issue's: a
 * 915 mm front, 650 mm deep, turned 90° so it faces left, 300 + 600 + 450 + 1050 = 2400 mm high. The
 * second half pins what the card must not move: every family's GLB as `main` built it.
 */
import { describe, expect, it } from "vitest";
import { checkGlb, checkShells } from "../src/check/verify.js";
import { writeGlb } from "../src/glb/write.js";
import { adaptPlan, buildMesh, type Furniture, partShell, type Shell, T0_FAMILIES } from "../src/index.js";
import { sectionedCabinetShells } from "../src/mesh/t0.js";
import { type CabinetSection, MAX_SECTIONS, type SectionKind, sectionedCabinet } from "../src/mesh/t0-utility.js";
import { openEdges, signedVolume } from "../src/node.js";
import { sha256 } from "../../../test/helpers/digest.js";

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

describe("RM9.958 other lists", () => {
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

/** The `asset.generator` the pins are taken with, so a version bump moves none. */
const GENERATOR = "archlang-3d 0.0.0";

/**
 * Each family's GLB, the first 16 hex digits of its SHA-256 written with a fixed `GENERATOR`: one plan with every
 * word of the family at the four turns, two of them in a second size. Taken from `main` at 25232920, before the card. A
 * card that changes a family on purpose moves that family's row, with its reason here. `mystery` is a word
 * outside the catalogue (a grey box).
 */
const FAMILY_GLBS: Readonly<Record<string, string>> = {
  bed: "4dc46e1d5bc7b0be",
  sofa: "963b820abe291038",
  table: "c660d8b3b6804d55",
  rug: "a57d2387ac63cb34",
  wardrobe: "de3e92161ff55174",
  fridge: "47eccdd2d7e8ff92",
  counter: "54ee68ae729a9426",
  kitchen_sink: "ab569b8be32fde6d",
  stove: "bf4414ec3ded267c",
  cooktop: "c7afd7126658e18c",
  shower: "786ec05e78044179",
  wc: "7bc38d5b0f4232a2",
  basin: "15e1ddd40d5bd24c",
  nightstand: "86ba1d2cb224dbcd",
  armchair: "9b054b8a1c0135ae",
  loveseat: "4f7e41a0f2d1a4c1",
  dining_table: "fe51669eecd842bd",
  coffee_table: "8c81a03b95f95be5",
  tv_unit: "11f2f4bf1bbd382c",
  chair: "de712dd5a757c193",
  stool: "a53a4f457025c05c",
  bench: "543678cc4a48335a",
  desk: "43910a2bb2d10e70",
  office_chair: "20a84faba91fb822",
  bookshelf: "313ab9978773564a",
  sofa_l: "34e190a8e173da7f",
  chaise: "8e16c3c8412d4c88",
  piano: "60bd405ba1b406f6",
  bunk_bed: "3789bece5df0f855",
  crib: "9c524fb900144ab8",
  dresser: "e302d0247029959c",
  vanity: "d349e820fcbbc032",
  fireplace: "da50b5aa4d6c5041",
  radiator: "073cfb59872bf5d1",
  sideboard: "48a79d43d26b390e",
  tv: "8d3062990210725f",
  coat_rack: "246d6aa4fd9e319e",
  shoe_cabinet: "15b84957225b0548",
  mirror: "3b8c08e46c721250",
  floor_lamp: "5f64ab8d00606bc7",
  side_table: "83f1d0d178c92fb6",
  console_table: "355e9ed38b0021a7",
  ottoman: "71ba4a7694ac2976",
  bean_bag: "a21f4d5165896077",
  display_cabinet: "d2ffec1aa6d0d16c",
  folding_screen: "63e92c090bacb484",
  daybed: "41bbc489a02b73b7",
  wall_art: "0685a79f7a6dfd40",
  bathtub: "ddd8f043edd9ff10",
  oven: "a7d2a3a9144c39b1",
  dishwasher: "3cfad50e7d948a04",
  island: "3424b07fd995ffe5",
  upper_cabinet: "916f122a80855356",
  washer: "1e10ac7b25ba648a",
  dryer: "321a330ac51d399d",
  bidet: "8dfcd7aa1105d2b4",
  urinal: "841492deeb2ae2ee",
  laundry_sink: "8b40a992a17b8f7b",
  water_heater: "9cb0c65f99c262f8",
  range_hood: "336523bc4f59d824",
  microwave: "df4eb65e016e2a42",
  bar_counter: "d85594e5cc4742ee",
  pantry: "7f1ef8500c02c0ad",
  towel_rail: "75f7542335775088",
  wall_ac: "f94e840439336d5a",
  condenser: "ec6ebbdcb8a462ea",
  chest_freezer: "d9cdea7b4c04a137",
  wine_fridge: "c05965d6a20b1cf0",
  plant: "4fe2a52b7a53a08b",
  tree: "90095a0cc186d6e8",
  conifer: "1e9696a15f861975",
  shrub: "889b4322d2b14792",
  hedge: "c4190c5170d45a50",
  bbq: "5f70f9f937204aaf",
  outdoor_table: "a45d4eeeebfca099",
  outdoor_chair: "659738711587e86b",
  umbrella: "82b80ce5d4053df1",
  sun_lounger: "eecf21e7410d3e70",
  car: "6003f44001ba7683",
  bicycle: "1671f41f3fbccc5d",
  motorcycle: "8c5a6814d256dc2f",
  hot_tub: "df8f0d0dd4468613",
  swing: "e1698939342efd35",
  trampoline: "1448bbe12dca5d49",
  bin: "5abc9a850dbdabb8",
  mailbox: "8533c3191fb7e5e1",
  ev_charger: "3148c81169914363",
  pergola: "296f299d6f96baaa",
  sandpit: "88c2dbf1ec806b3e",
  fire_pit: "8994d7cc94a77b10",
  shed: "886fbcae609f5848",
  clothesline: "ad8f99724f4c0869",
  palm: "2921f16c9f2d6617",
  flower_bed: "f268e06301caba8d",
  boulder: "e6a0ac7f800a5942",
  picnic_table: "b65408cf7d37bc47",
  slide: "64cf75e0e657fc9a",
  bollard: "45e08c69ea9cfa00",
  bike_rack: "f33342e724dbc09a",
  raised_bed: "41d9223702274813",
  pool: "31836febfb518c6b",
  garden_gate: "ef80cf74b54e6384",
  gazebo: "ebf5e1865c40ea6f",
  greenhouse: "1d542a7ad0a5391d",
  climber: "3f44c8950203a891",
  bamboo: "a541cfc501662028",
  potted_tree: "ed031a7797276349",
  stepping_stones: "725a03d013d86984",
  meeting_table: "6e8ce06dfbea8c22",
  reception_desk: "3587586317f32458",
  filing_cabinet: "fd20890042defda2",
  locker: "4826942426bdd7cd",
  pool_table: "4f4548b37e05cdc1",
  treadmill: "ffbc419b720afa8c",
  whiteboard: "52b695eb355c689b",
  printer: "f0ff831edbceb008",
  server_rack: "8aa854d8f2ef64d6",
  hospital_bed: "03d15ee042ff2e70",
  workstation: "f463140000c38a42",
  mystery: "2b1e6a036fe66895",
};

describe("RM9.958 a piece with no section list", () => {
  const families: Readonly<Record<string, readonly string[]>> = { ...T0_FAMILIES, mystery: ["mystery"] };

  it("has a pin for every family", () => {
    expect(Object.keys(FAMILY_GLBS).sort()).toEqual(Object.keys(families).sort());
  });

  for (const [family, names] of Object.entries(families)) {
    it(`builds ${family} byte for byte as before`, async () => {
      const pieces = names.flatMap((name, i) =>
        [0, 90, 180, 270].map((turn, j) => {
          const size = j < 2 ? "900x600" : "1500x700";
          return `furniture ${name} id=f${i}_${j} at (${200 + 1700 * j},${200 + 1700 * i}) size ${size} rotate ${turn}`;
        }),
      );
      const glb = await writeGlb(buildMesh(plan(pieces.join("\n"))), { generator: GENERATOR });
      expect(sha256(glb).slice(0, 16)).toBe(FAMILY_GLBS[family]);
    });
  }
});
