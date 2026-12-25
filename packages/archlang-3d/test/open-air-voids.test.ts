/** The assumed flat roof is open over a `void` that ends on a face open to the sky, storeys below (card RM9.578). */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Scene3D } from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import { voidsToSky } from "../src/mesh/open-air.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { checkShells } from "../src/node.js";
import { drawView } from "../src/section/draw.js";
import { orientations } from "./attic-plans.js";
import { measureRoof } from "./roof-opening-probe.js";

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(r.refusal.message);
  return r.scene;
}
function roofOf(source: string) {
  const mesh = buildMesh(sceneOf(source));
  expect(checkShells(mesh).failures).toEqual([]);
  const { hit, area } = measureRoof(mesh);
  const said = mesh.assumptions.filter((a) => a.rule.startsWith("roof-open-to-sky"));
  const ring = mesh.assumptions.find((a) => a.rule === "roof-default-footprint")?.value;
  const noRoom = mesh.assumptions.filter((a) => a.rule === "roof-over-no-room").map((a) => a.value);
  const untold = mesh.assumptions.filter((a) => a.rule === "roof-over-void-not-told-open").map((a) => a.value);
  return { hit, area: Math.round(area), said, ring, noRoom, untold };
}

/** A house 9 m square round a court 3 m square (2.8 m between its walls), `yard` what lies in the court. */
const ring = `room id=ring polygon (0,0) (9000,0) (9000,3000) (3000,3000) (3000,6000) (9000,6000) (9000,9000) (0,9000) label "Living" uses living
  room id=east polygon (6000,3000) (9000,3000) (9000,6000) (6000,6000) label "Study" uses office`;
const out = (n: number) => `wall id=out${n} exterior thickness 300 { (0,0) (9000,0) (9000,9000) (0,9000) close }`;
const inner = (n: number) =>
  `wall id=in${n} exterior thickness 200 { (3000,3000) (6000,3000) (6000,6000) (3000,6000) close }`;
const paving = "outdoor paving id=yard polygon (3100,3100) (5900,3100) (5900,5900) (3100,5900)";
const hall = `room id=hall at (3000,3000) size 3000x3000 label "Hall" uses living`;
const well = (id = "well", at = "(3000,3000)", size = "3000x3000") => `void id=${id} at ${at} size ${size}`;
const storey = (n: number, ...body: string[]) => `level ${n} "L${n}" height 2800 {\n  ${body.join("\n  ")}\n }`;
const plan = (...storeys: string[]) => `plan "T" {\n units mm\n ${storeys.join("\n ")}\n}`;
/** A storey round the court: its walls, its rooms and what stands in the court. */
const round = (n: number, ...court: string[]) =>
  storey(n, out(n), inner(n), ring.replaceAll("id=", `id=s${n}`), ...court);
const HOUSE = 9300 * 9300;
const COURT = 2800 * 2800;
const OPEN = "wall footprint but what is open to the sky";
const WHOLE = "wall footprint";

describe("the assumed roof over a void that ends on a courtyard (RM9.578)", () => {
  it.each([
    ...orientations,
    ["turned the other way", (x: number, y: number) => [y, -x]],
    ["upside down", (x: number, y: number) => [x, -y]],
  ] as const)("is open over the court of the storey below, %s", (_, turn) => {
    const at = (x: number, y: number) => turn(x, y) as [number, number];
    // A void is written by its top-left corner: the turned plan gives it as a polygon.
    const source = plan(
      round(1, paving),
      round(2, "void id=well polygon (3000,3000) (6000,3000) (6000,6000) (3000,6000)"),
    ).replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => `(${at(Number(x), Number(y)).join(",")})`);
    const { hit, area, said, ring: value } = roofOf(source);
    expect(area).toBe(HOUSE - COURT);
    expect(hit(...at(4500, 4500))).toBeUndefined();
    expect(hit(...at(4500, 3050))).toBeGreaterThan(5000);
    expect(hit(...at(1500, 1500))).toBeGreaterThan(5000);
    expect(value).toBe(OPEN);
    expect(said).toMatchObject([{ id: "L2", value: { voids: ["well"], under_voids_mm2: COURT } }]);
  });

  it("stays whole over a void above a room two storeys high", () => {
    const { area, said, ring: value } = roofOf(plan(round(1, hall), round(2, well())));
    expect(area).toBe(HOUSE);
    expect(value).toBe(WHOLE);
    expect(said).toEqual([]);
  });

  it("stays whole over a void above a court that nothing says is one", () => {
    // RM9.547's reading of the storey below: an area with no room and no surface keeps its roof.
    expect(roofOf(plan(round(1), round(2, well()))).area).toBe(HOUSE);
  });

  it("goes down through the voids of three storeys to the court", () => {
    const { hit, area, said } = roofOf(plan(round(1, paving), round(2, well("mid")), round(3, well())));
    expect(area).toBe(HOUSE - COURT);
    expect(hit(4500, 4500)).toBeUndefined();
    expect(said).toMatchObject([{ id: "L3", value: { voids: ["well"], under_voids_mm2: COURT } }]);
  });

  it("stays whole where the storey between has a floor over the court", () => {
    expect(roofOf(plan(round(1, paving), round(2, hall), round(3, well()))).area).toBe(HOUSE);
    // A void of the storey between that lies elsewhere lets nothing through.
    const aside = well("aside", "(500,500)", "1500x1500");
    expect(roofOf(plan(round(1, paving), round(2, hall, aside), round(3, well()))).area).toBe(HOUSE);
  });

  it("is open over the part of the court a void lies over, and no more", () => {
    const half = well("half", "(3000,3000)", "3000x1500");
    const { hit, area, said } = roofOf(plan(round(1, paving), round(2, half)));
    expect(area).toBe(HOUSE - 2800 * 1400);
    expect(hit(4500, 3800)).toBeUndefined();
    expect(hit(4500, 5200)).toBeGreaterThan(5000);
    expect(said).toMatchObject([{ value: { voids: ["half"], under_voids_mm2: 2800 * 1400 } }]);
    // Through a storey between, it is what both voids lie over.
    const narrow = well("narrow", "(3000,3000)", "1500x3000");
    const three = roofOf(plan(round(1, paving), round(2, narrow), round(3, half)));
    expect(three.area).toBe(HOUSE - 1400 * 1400);
    expect(three.hit(3800, 3800)).toBeUndefined();
    expect(three.hit(5200, 3800)).toBeGreaterThan(8000);
  });

  it("opens over the court and not over the hall two storeys high beside it", () => {
    const atrium = well("atrium", "(500,500)", "2000x2000");
    const { hit, area, said } = roofOf(plan(round(1, paving), round(2, well(), atrium)));
    expect(area).toBe(HOUSE - COURT);
    expect(hit(4500, 4500)).toBeUndefined();
    expect(hit(1500, 1500)).toBeGreaterThan(5000);
    expect(said).toMatchObject([{ value: { voids: ["well"] } }]);
  });

  it("opens over a terrace of the storey between", () => {
    // The ground floor is whole; the storey over it leaves the court as a terrace behind its walls.
    const ground = storey(1, out(1), `room id=low at (0,0) size 9000x9000 label "Shop" uses living`);
    const { hit, area, said } = roofOf(
      plan(ground, round(2, "outdoor deck id=terrace at (3100,3100) size 2800x2800"), round(3, well())),
    );
    expect(area).toBe(HOUSE - COURT);
    expect(hit(4500, 4500)).toBeUndefined();
    expect(said).toMatchObject([{ id: "L3", value: { voids: ["well"], under_voids_mm2: COURT } }]);
  });

  it("opens over a terrace beside a narrower storey between", () => {
    const ground = storey(1, out(1), `room id=low at (0,0) size 9000x9000 label "Shop" uses living`);
    const mid = storey(
      2,
      "wall id=u exterior thickness 300 { (0,0) (9000,0) (9000,5000) (0,5000) close }",
      "wall id=p exterior thickness 200 height 1000 { (0,5000) (0,9000) (9000,9000) (9000,5000) }",
      `room id=bed at (0,0) size 9000x5000 label "Bedroom" uses bedroom`,
      "outdoor deck id=t at (100,5150) size 8800x3750",
    );
    const top = storey(
      3,
      out(3),
      `room id=loft at (0,0) size 9000x9000 label "Loft" uses living`,
      well("sky", "(1000,5500)", "7000x3000"),
    );
    const { hit, area, said } = roofOf(plan(ground, mid, top));
    expect(area).toBe(HOUSE - 7000 * 3000);
    expect(hit(4500, 7000)).toBeUndefined();
    expect(hit(4500, 2500)).toBeGreaterThan(8000);
    expect(said).toMatchObject([{ id: "L3", value: { voids: ["sky"], under_voids_mm2: 7000 * 3000 } }]);
    // With the storey between as wide as the others, the same void is over its room.
    const full = storey(2, out(2), `room id=bed at (0,0) size 9000x9000 label "Bedroom" uses bedroom`);
    expect(roofOf(plan(ground, full, top)).area).toBe(HOUSE);
  });

  /** A ground storey `w` mm wide under an upper one 9 m wide with a void over the upper one's east edge. */
  const stepped = (w: number, ...site: string[]) => {
    const low = storey(
      1,
      `wall id=a exterior thickness 300 { (0,0) (${w},0) (${w},9000) (0,9000) close }`,
      `room id=low at (0,0) size ${w}x9000 label "Living" uses living`,
      ...site,
    );
    const up = storey(
      2,
      out(2),
      `room id=up at (0,0) size 9000x9000 label "Bedroom" uses bedroom`,
      well("edge", "(6000,3000)", "2850x3000"),
    );
    return roofOf(plan(low, up));
  };
  const lawn = "outdoor lawn id=lawn at (-3000,-3000) size 15000x15000";

  it("opens nothing for the step between two storeys' walls, and says nothing of it", () => {
    // The storey below is 100 mm narrower: past its wall the void is over a strip 250 mm wide.
    for (const site of [[], [lawn]]) {
      const { area, said, untold } = stepped(8600, ...site);
      expect(area).toBe(HOUSE);
      expect(said).toEqual([]);
      expect(untold).toEqual([]);
    }
  });

  it("keeps the roof over the ground beside a narrower storey where no surface is drawn there, and tells", () => {
    // The storey below ends at x = 7150: 1700 mm of the void are past it.
    const bare = stepped(7000);
    expect(bare.area).toBe(HOUSE);
    expect(bare.said).toEqual([]);
    expect(bare.untold).toEqual([{ voids: ["edge"], area_mm2: 1700 * 3000 }]);
    const drawn = stepped(7000, lawn);
    expect(drawn.area).toBe(HOUSE - 1700 * 3000);
    expect(drawn.hit(8000, 4500)).toBeUndefined();
    expect(drawn.hit(6500, 4500)).toBeGreaterThan(5000);
    expect(drawn.untold).toEqual([]);
    expect(drawn.said).toMatchObject([{ value: { voids: ["edge"], under_voids_mm2: 1700 * 3000 } }]);
  });

  it("keeps the roof over a room two storeys high whose walls do not close", () => {
    const low = storey(
      1,
      "wall id=a exterior thickness 300 { (0,0) (0,9000) (9000,9000) (9000,0) }",
      `room id=liv at (0,0) size 9000x9000 label "Living" uses living`,
    );
    const up = storey(2, out(2), `room id=up at (0,0) size 9000x9000 label "Hall" uses living`, well("v"));
    const { area, said, untold } = roofOf(plan(low, up));
    expect(area).toBe(HOUSE);
    expect(said).toEqual([]);
    expect(untold).toEqual([]);
  });

  it("keeps the roof over a stair well that stands on an open ground storey", () => {
    const core = (n: number, ...body: string[]) =>
      storey(
        n,
        `wall id=w${n} exterior thickness 200 { (6000,6000) (9000,6000) (9000,9000) (6000,9000) close }`,
        `room id=st${n} at (6000,6000) size 3000x3000 label "Store" uses storage`,
        ...body,
      );
    const stair = "stair id=s at (2000,2000) size 1000x3000 dir up";
    const hole = "void id=v at (2000,2000) size 1000x3000";
    const upper = (n: number, ...body: string[]) =>
      storey(n, out(n), `room id=up${n} at (0,0) size 9000x9000 label "Hall" uses living`, ...body);
    for (const source of [
      plan(core(1, stair), upper(2, hole)),
      // Three storeys: the well of the upper flight is over the stair that climbs from the storey between.
      plan(
        core(1, stair),
        upper(2, hole, "stair id=t at (4000,2000) size 1000x3000 dir up"),
        upper(3, "void id=u at (4000,2000) size 1000x3000"),
      ),
      // And one well over the other, through the storey between.
      plan(core(1, stair), upper(2, hole), upper(3, "void id=u at (2000,2000) size 1000x3000")),
    ]) {
      const { area, said, untold } = roofOf(source);
      expect(area).toBe(HOUSE);
      expect(said).toEqual([]);
      expect(untold).toEqual([]);
    }
    // Without the stair the same void ends on nothing drawn: the roof stays, and that is told.
    const bare = roofOf(plan(core(1), upper(2, hole)));
    expect(bare.area).toBe(HOUSE);
    expect(bare.untold).toEqual([{ voids: ["v"], area_mm2: 1000 * 3000 }]);
  });

  it("joins the cells of a polygon's void before it measures them", () => {
    const notched = "void id=well polygon (3000,3000) (6000,3000) (6000,5500) (5500,5500) (5500,6000) (3000,6000)";
    const { area, said } = roofOf(plan(round(1, paving), round(2, notched)));
    // The court less the notch's 400 x 400 mm within the walls.
    expect(area).toBe(HOUSE - (COURT - 400 * 400));
    expect(said).toMatchObject([{ value: { voids: ["well"], under_voids_mm2: COURT - 400 * 400 } }]);
  });

  it("opens over a court 700 mm square, as on one storey", () => {
    const small = (n: number, ...court: string[]) =>
      storey(
        n,
        out(n),
        `wall id=in${n} exterior thickness 200 { (4000,4000) (4900,4000) (4900,4900) (4000,4900) close }`,
        `room id=r${n} polygon (0,0) (9000,0) (9000,4000) (4000,4000) (4000,4900) (9000,4900) (9000,9000) (0,9000) label "Living" uses living`,
        `room id=e${n} at (4900,4000) size 4100x900 label "Study" uses office`,
        ...court,
      );
    const pave = "outdoor paving id=yard at (4100,4100) size 700x700";
    expect(roofOf(plan(small(1, pave))).hit(4450, 4450)).toBeUndefined();
    const { hit, said } = roofOf(plan(small(1, pave), small(2, well("w", "(4000,4000)", "900x900"))));
    expect(hit(4450, 4450)).toBeUndefined();
    expect(said).toMatchObject([{ value: { voids: ["w"], under_voids_mm2: 700 * 700 } }]);
  });

  it("leaves the roof on the top storey's own walls where they stand inside the court below", () => {
    // The upper ring of walls is 2 m square on centre lines, inside the 3 m court; the void goes to those lines.
    const up = storey(
      2,
      out(2),
      "wall id=in2 exterior thickness 200 { (3500,3500) (5500,3500) (5500,5500) (3500,5500) close }",
      `room id=r2 polygon (0,0) (9000,0) (9000,3500) (3500,3500) (3500,5500) (9000,5500) (9000,9000) (0,9000) label "Hall" uses living`,
      `room id=e2 at (5500,3500) size 3500x2000 label "Study" uses office`,
      well("well", "(3500,3500)", "2000x2000"),
    );
    const { hit } = roofOf(plan(round(1, paving), up));
    expect(hit(4500, 4500)).toBeUndefined();
    // Over the wall's whole thickness, the half inside its centre line too.
    expect(hit(3550, 4500)).toBeGreaterThan(5000);
    expect(hit(3450, 4500)).toBeGreaterThan(5000);
    expect(hit(3650, 4500)).toBeUndefined();
  });

  it("is open over a court though the lower storey writes a roof beside it (RM9.574)", () => {
    const porch = "roof polygon (1000,-1500) (3000,-1500) (3000,-150) (1000,-150) ridge x pitch 20 eaves 2200";
    const { hit, area, said } = roofOf(plan(round(1, paving, porch), round(2, well())));
    expect(hit(4500, 4500)).toBeUndefined();
    expect(hit(1500, 1500)).toBeGreaterThan(5000);
    expect(area).toBeGreaterThanOrEqual(HOUSE - COURT);
    expect(said).toMatchObject([{ id: "L2", value: { voids: ["well"] } }]);
  });

  it.each(["", "site { ground -600 }"])("is open over a walled garden below, `%s` (RM9.557)", (site) => {
    // The garden has no surface: its walls alone say that it is one, wherever they stand.
    const low = storey(
      1,
      "wall id=house exterior thickness 300 { (0,0) (5000,0) (5000,9000) (0,9000) close }",
      "wall garden id=gw thickness 200 height 1800 { (5000,0) (9000,0) (9000,9000) (5000,9000) }",
      `room id=r1 at (0,0) size 5000x9000 label "Living" uses living`,
    );
    const up = storey(
      2,
      out(2),
      `room id=r2 at (0,0) size 5000x9000 label "Bed" uses bedroom`,
      well("w", "(6000,3000)"),
    );
    const { hit, said, untold } = roofOf(plan(site, low, up));
    expect(hit(7500, 4500)).toBeUndefined();
    expect(hit(2500, 4500)).toBeGreaterThan(5000);
    expect(said).toMatchObject([{ value: { voids: ["w"], under_voids_mm2: 2850 * 3000 } }]);
    expect(untold).toEqual([]);
  });

  it("leaves the roof as it was where the plan writes one", () => {
    const canopy = "roof polygon (1000,-1500) (3000,-1500) (3000,-150) (1000,-150) ridge x pitch 20";
    const { hit, said } = roofOf(plan(round(1, paving), round(2, well(), canopy)));
    expect(hit(4500, 4500)).toBeGreaterThan(5000);
    expect(said).toEqual([]);
    const flat = roofOf(
      plan(round(1, paving), round(2, well(), "roof polygon (-500,-500) (9500,-500) (9500,9500) (-500,9500)")),
    );
    expect(flat.hit(4500, 4500)).toBeGreaterThan(5000);
  });

  it("no longer tells of the opened area as one the roof covers", () => {
    // The top storey draws no room in the court: RM9.547 told it as an area with no room under the roof.
    expect(roofOf(plan(round(1, paving), round(2))).noRoom).toEqual([{ areas: 1, area_mm2: COURT }]);
    expect(roofOf(plan(round(1, paving), round(2, well()))).noRoom).toEqual([]);
  });
});

describe("the drawings of a plan with a void over a court (RM9.578)", () => {
  const scene = () => sceneOf(plan(round(1, paving), round(2, well())));
  it("cut the roof the preview has", () => {
    const { mesh, solids } = collectMesh(scene());
    expect(mesh).toEqual(buildMesh(scene()));
    const roofs = solids.filter((s) => s.kind === "roof");
    const area = roofs.reduce(
      (n, s) => n + s.rings.reduce((m, r, i) => m + (i ? -1 : 1) * Math.abs(ringArea(r)), 0),
      0,
    );
    expect(Math.round(area / 1e6)).toBe(HOUSE - COURT);
  });
  it("show no roof across the court in a section through it", () => {
    /** The stretches (mm along x) of the roof that the line y = 4500 cuts, and the section drawn there. */
    const cut = (...court: string[]) => {
      const source = plan(round(1, paving), round(2, ...court)).replace(
        /\n}$/,
        "\n section A (-1000,4500)->(10000,4500) look north\n}",
      );
      const r = drawView(source, { kind: "section", at: "A" });
      if (!r.ok) throw new Error(r.refusal.message);
      const roofs = collectMesh(sceneOf(source)).solids.filter((s) => s.kind === "roof");
      // A slab with the court cut out of it has the court's ring as a hole: the cut goes in and out of it in turn.
      const spans = roofs.flatMap((s) => {
        const xs = s.rings
          .flatMap((ring) =>
            ring.flatMap((a, i) => {
              const b = ring[(i + 1) % ring.length] as (typeof ring)[number];
              return a[1] < 4.5e6 !== b[1] < 4.5e6
                ? [(a[0] + ((b[0] - a[0]) * (4.5e6 - a[1])) / (b[1] - a[1])) / 1000]
                : [];
            }),
          )
          .sort((p, q) => p - q);
        return xs.flatMap((x, i) => (i % 2 ? [] : [[x, xs[i + 1] as number]]));
      });
      // The roof's cut faces are the hatched rectangles at its height on the sheet: one per stretch.
      return { spans: spans.sort((p, q) => (p[0] as number) - (q[0] as number)), svg: r.svg };
    };
    const open = cut(well());
    const closed = cut(hall);
    // Between the faces of the court's walls (3100 to 5900) no roof is cut; the inner ring's own roof ends there.
    expect(open.spans.some(([a, b]) => (a as number) < 5900 && (b as number) > 3100)).toBe(false);
    expect(open.spans.length).toBeGreaterThan(0);
    expect(closed.spans.some(([a, b]) => (a as number) <= 3100 && (b as number) >= 5900)).toBe(true);
    expect(open.svg).not.toBe(closed.svg);
  });
});

function ringArea(ring: ReadonlyArray<readonly [number, number]>): number {
  return ring.reduce((s, a, i) => {
    const b = ring[(i + 1) % ring.length] as readonly [number, number];
    return s + (a[0] * b[1] - b[0] * a[1]) / 2;
  }, 0);
}

describe("where the allowance does not reach (RM9.578)", () => {
  it("tells nothing rather than half", { timeout: 30_000 }, () => {
    const { levels } = sceneOf(plan(round(1, paving), round(2, well("mid")), round(3, well())));
    const read = (cuts: SlabCuts) => voidsToSky(levels, () => () => (cuts.charge(1) ? "none" : undefined), cuts);
    expect(read(new SlabCuts())?.voids).toEqual(["well"]);
    let asked = 0;
    for (let stop = 0; ; stop++) {
      const cuts = new SlabCuts();
      const charge = cuts.charge.bind(cuts);
      asked = 0;
      cuts.charge = (n) => charge(asked++ < stop ? n : Number.POSITIVE_INFINITY);
      const said = read(cuts);
      if (asked <= stop) break;
      expect(said, `${stop}`).toBeUndefined();
    }
    expect(asked).toBeGreaterThan(50);
  });
});
