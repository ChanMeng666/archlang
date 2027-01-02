/**
 * RM9.1039: the hob or the sink an `island` draws stands on its cabinets. With `seating` the worktop passes the
 * cabinets on one side, over the sitters' knees, and nothing is let into that part. The cabinets are read from
 * `describe()`, which works them out from the island's outline and never from its symbol; the marks are read from the
 * scene. Found by HUNT-63 (finding 2), with finding 6: a warning about the stools names their island.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, type Point, resolvePlan } from "../src/index.js";
import type { RFurniture } from "../src/ir.js";
import { drawnHobPlate } from "../src/elements/furniture-frame.js";
import { servedByPiece } from "../src/furnish-table.js";
import type { SceneNode } from "../src/scene.js";
import { pathExtentPoints } from "./helpers/glyph-extent.js";

const plan = (body: string) => `plan "I" {\n  ${body}\n}\n`;
const placed = (body: string, turn: string) =>
  plan(`component kit() { ${body} }\n  place kit() as a at (20000,20000) ${turn}`);

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const boxOf = (ps: readonly Point[]): Box => ({
  x0: Math.min(...ps.map((p) => p.x)),
  y0: Math.min(...ps.map((p) => p.y)),
  x1: Math.max(...ps.map((p) => p.x)),
  y1: Math.max(...ps.map((p) => p.y)),
});
const reach = ({ prim }: SceneNode): Point[] => {
  if (prim.t === "circle") return [-prim.r, prim.r].map((d) => ({ x: prim.center.x + d, y: prim.center.y + d }));
  if (prim.t === "line") return [prim.a, prim.b];
  if (prim.t === "path") return pathExtentPoints(prim);
  if (prim.t === "polygon") return [...prim.pts];
  throw new Error(`no extent for a ${prim.t}`);
};
const marks = (src: string) => {
  const out = compile(src);
  expect(out.errors).toEqual([]);
  return out.scene!.nodes.filter((n) => n.layer === "furniture");
};
const row = (src: string) => describePlan(src).furniture.find((f) => f.category === "island")!;

/** The box of what is let into the worktop, or `null`. The worktop comes first; the cabinets' dashed face and two
 *  circles a stool come last. */
function fitting(src: string): Box | null {
  const f = row(src);
  const tail = f.seating ? 2 * f.seating[0]!.stools.length + (f.seating[0]!.overhang > 0 ? 1 : 0) : 0;
  const all = marks(src);
  // With no `seating` the symbol's own overhang line is its second mark.
  const let_in = all.slice(f.seating ? 1 : 2, all.length - tail);
  return let_in.length === 0 ? null : boxOf(let_in.flatMap(reach));
}
const sides = ["top", "right", "bottom", "left"] as const;
const size = (b: Box) => [b.x1 - b.x0, b.y1 - b.y0].map((v) => Math.round(v * 1e3) / 1e3).sort((a, b) => a - b);
const isInside = (b: Box, c: Box) =>
  b.x0 >= c.x0 - 1e-6 && b.y0 >= c.y0 - 1e-6 && b.x1 <= c.x1 + 1e-6 && b.y1 <= c.y1 + 1e-6;

suite("the hob or sink of a seated island stands on its cabinets", () => {
  const H = "room id=k at (0,0) size 6000x5000\n  furniture island id=i at (2000,1500) size 1800x1000";

  it("the reported island: 600 mm of hob inside the 700 mm of cabinet, at the end it was at", () => {
    const b = fitting(plan(`${H} seating top stools 3 overhang 300`))!;
    // 1500 + 300 is the cabinets' face and 2500 their back: 100 mm to spare, half of it on each side.
    expect([b.y0, b.y1]).toEqual([expect.closeTo(1850, 6), expect.closeTo(2450, 6)]);
    expect(b.x0).toBeCloseTo(2305, 6);
    // The other side of the report: the cabinets end 500 mm down, and 600 mm of hob has no place there.
    expect(fitting(plan(`${H} seating bottom stools 3 overhang 500`))).toBeNull();
  });

  it("stays where it was when the cabinets reach under all of it, and goes with the first millimetre short", () => {
    const at = (rest: string) => fitting(plan(`${H} ${rest}`));
    const was = at("");
    for (const seat of ["bottom stools 3 overhang 0", "bottom stools 3 overhang 320", "left stools 2 overhang 305"])
      expect(at(`seating ${seat}`), seat).toEqual(was);
    expect(at("seating bottom stools 3 overhang 400")!.y1).toBeCloseTo(2100, 6);
    expect(at("seating bottom stools 3 overhang 401")).toBeNull();
    expect(at("seating top stools 3 overhang 400")!.y0).toBeCloseTo(1900, 6);
    expect(at("seating top stools 3 overhang 401")).toBeNull();
  });

  const TURNS = ["", "rotate 90", "rotate 180", "rotate 270"].flatMap((r) => [r, `${r} mirror x`, `${r} mirror y`]);
  const SIZES = ["1800x1000", "2400x900", "1400x1000", "1000x2400", "1300x1250", "4000x1237.5"];

  it.each(sides)(
    "seated at the %s: every size, turn, mirror and `place` keeps it whole and on the cabinets",
    (side) => {
      let [drawn, moved, dropped] = [0, 0, 0];
      for (const wh of SIZES)
        for (const overhang of [137.5, 300, 450, 700])
          for (const own of ["", "mirror", "rotate 90", "mirror rotate 270", "rotate 180"])
            for (const turn of own === "mirror rotate 270" ? TURNS : [""]) {
              const isl = (seat: string) => placed(`furniture island id=i at (0,0) size ${wh} ${own} ${seat}`, turn);
              const src = isl(`seating ${side} stools 1 overhang ${overhang}`);
              const [now, was, cabinet] = [fitting(src), fitting(isl(""))!, boxOf(row(src).cabinet!)];
              const [sx, sy] = size(was) as [number, number];
              const what = `${wh} ${own} ${side} ${overhang} ${turn}`;
              const ir = resolvePlan(src).ir!.elements.find(
                (e): e is RFurniture => e.kind === "furniture" && e.category === "island",
              )!;
              const plate = drawnHobPlate(ir);
              if (now === null) {
                // Only where the cabinets are too small for it as it lies. A seated island never turns its fitting.
                const wide = was.x1 - was.x0 > cabinet.x1 - cabinet.x0 + 1e-6;
                const deep = was.y1 - was.y0 > cabinet.y1 - cabinet.y0 + 1e-6;
                expect(wide || deep, what).toBe(true);
                expect(plate, what).toBeNull();
                expect(servedByPiece(ir), what).toEqual(["island"]);
                dropped++;
                continue;
              }
              expect(isInside(now, cabinet), what).toBe(true);
              expect(size(now), what).toEqual([sx, sy]);
              const family = servedByPiece(ir)[1];
              expect(family, what).toBe(plate ? "stove" : "kitchen_sink");
              if (plate) {
                // The kitchen rules measure the plate that is drawn.
                expect(plate.x, what).toBeCloseTo(now.x0, 6);
                expect(plate.y, what).toBeCloseTo(now.y0, 6);
              }
              if (isInside(was, cabinet)) expect(now, what).toEqual(was);
              else moved++;
              drawn++;
            }
      expect(drawn).toBeGreaterThan(100);
      expect(moved).toBeGreaterThan(20);
      expect(dropped).toBeGreaterThan(20);
    },
  );

  it("an outline draws no hob or sink, seated or not", () => {
    const src = plan(
      "furniture island polygon (0,0) (2400,0) (2400,1000) (0,1000) seating edge from (0,0) to (2400,0) stools 3 overhang 300",
    );
    expect(fitting(src)).toBeNull();
  });

  it("a hob that is not drawn is not the kitchen's hob", () => {
    const kitchen = (overhang: number) =>
      lint(
        plan(`room id=k at (0,0) size 6000x5000 uses kitchen label "Kitchen"
  walls from rooms exterior 200 partition 100
  door on k.bottom at 2500 from start width 900 swing in
  window on k.right width 1400
  furniture kitchen_sink against k.top offset 1000 size 800x600
  furniture counter against k.top offset 1800 size 600x600
  furniture island id=i at (2000,2000) size 1800x1000 seating bottom stools 3 overhang ${overhang}`),
      )
        .filter((d) => d.code === "W_ROOM_MISSING_DEFINING")
        .map((d) => d.message);
    expect(kitchen(300)).toEqual([]);
    expect(kitchen(500)).toEqual([expect.stringContaining("no stove")]);
  });
});

suite("what reads the symbol reads the hob where it is drawn", () => {
  it("the plan's symmetry: a hob at one end makes the island one-sided, and with none drawn it mirrors", () => {
    // The island is centred on x = 3000 in a 6000 wide room, and so are its three stools.
    const full = (overhang: number) =>
      describePlan(
        plan(
          `room id=k at (0,0) size 6000x5000\n  furniture island at (2100,2000) size 1800x1000 seating bottom stools 3 overhang ${overhang}`,
        ),
        { facts: ["symmetry"] },
      ).symmetry!.layers.full;
    expect(full(300)).toMatchObject({ group: "C1" });
    expect(full(500)).toMatchObject({ group: "D1", axis: "x", centre: { x: 3000 } });
  });

  /** Kitchen windows 700 mm wide in the wall the island stands against: the hob warning's figure and hint. */
  const under = (seat: string, ...from: number[]) => {
    const ds = lint(
      plan(`room id=k at (0,0) size 8000x5000 uses kitchen
  walls from rooms exterior 200 partition 100
  ${from.map((x, i) => `window id=w${i} on k.top at ${x} from start width 700`).join("\n  ")}
  furniture island id=i at (1000,100) size 2400x1000 ${seat}`),
    ).filter((d) => d.code === "W_HOB_UNDER_WINDOW");
    return ds.map((d) => ({ mm: Number(/stands under (\d+) mm/.exec(d.message)![1]), hint: d.hints![0]! }));
  };

  it("the window over a hob: the one over where it was, and then the one over where it is", () => {
    // 690 mm of plate, 305 mm in: x 1305-1995. Cabinets from 1700 put it 80 mm past their face: 1780-2470.
    const LEFT = "seating left stools 1 overhang 700";
    const mm = (seat: string, x: number) => under(seat, x).map((h) => h.mm);
    // The windows, by their middles: x 1050-1750 and 2050-2750.
    expect([mm("", 1400), mm("", 2400)]).toEqual([[445], []]);
    expect([mm(LEFT, 1400), mm(LEFT, 2400)]).toEqual([[], [420]]);
    expect(mm("seating bottom stools 3 overhang 500", 1400)).toEqual([]);
  });

  it("the slide it offers is checked with the hob on the cabinets", () => {
    // By the plate's old place the island could not slide: that place would come under the window.
    const [d] = under("seating left stools 1 overhang 500", 1300);
    const by = Number(/slide it (\d+) mm along the wall/.exec(d!.hint)?.[1]);
    expect(by).toBeGreaterThan(0);
  });
});

suite("a warning about the stools names their island", () => {
  const two = (
    a: string,
    b: string,
  ) => `furniture island ${a} at (1000,1000) size 2400x1000 seating bottom stools 5 overhang 300 clear behind 1600
  furniture island ${b} at (5000,1000) size 2400x1000 seating bottom stools 5 overhang 300 clear behind 1600
  wall id=w interior thickness 100 { (500,3350) (8000,3350) }`;
  const says = (src: string) =>
    lint(src)
      .filter((d) => d.code === "W_SEAT_SPACING" || d.code === "W_FURN_CLEAR_FRONT")
      .map((d) => d.message)
      .sort();
  const want = (...named: string[]) => {
    // An id the compiler made up stays out of a message (PS2.22).
    const ids = named.map((id) => (id.startsWith("island_") ? "the island" : `island "${id}"`));
    return [
      ...ids.map(
        (id) =>
          `5 stools on this 2400 mm edge of ${id} leave 480 mm per person. Allowing 600 mm each would take 3000 mm.`,
      ),
      ...ids.map((id) => `The wall leaves 900 mm behind the stools. You asked for 1600 mm at ${id}.`),
    ].sort();
  };

  it.each([
    ["ids", "id=north", "id=south", ["north", "south"]],
    ["no ids", "", "", ["island_1", "island_2"]],
    ["labels that are the same or empty", "", "id=b", ["island_1", "b"]],
  ])("%s", (_, a, b, ids) => {
    expect(says(plan(two(a, b)))).toEqual(want(...ids));
  });

  it("two copies of one component, by the id each has on the plan", () => {
    const one = "furniture island id=i at (0,0) size 2400x1000 seating bottom stools 5 overhang 300";
    const src = plan(`component kit() { ${one} }\n  place kit() as a at (0,0)\n  place kit() as b at (5000,0)`);
    expect(says(src)).toEqual(want("a.i", "b.i").filter((m) => m.startsWith("5")));
  });
});
