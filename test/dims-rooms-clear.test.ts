/** U.9. Use known wall thicknesses and read the actual typeset lines. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { room } from "../src/elements/room.js";
import { format } from "../src/format.js";
import { compile, describe, planFromJson, planToJson } from "../src/index.js";
import { completion } from "../src/lsp.js";
import { resolvePlan } from "../src/resolve-full.js";
import type { Scene } from "../src/scene.js";

const bedroom = `plan "Bay" {
  dims auto rooms clear
  wall id=w exterior thickness 200 { (0,0) (3650,0) (3650,3550) (0,3550) close }
  room id=r at (0,0) size 3650x3550 label "Bedroom 1"
}`;
const pair = `room id=a at (0,0) size 3650x3550 label "卧室"
room id=b at (3650,0) size 4000x3550 label "卧室"
walls from rooms exterior 200 partition 100`;
const plan = (body: string) => `plan "Home" {
  dims auto rooms clear
  ${body}
}`;
const axis = (src: string) => src.replace("rooms clear", "rooms");
function draw(src: string) {
  const result = compile(src);
  expect(result.errors).toEqual([]);
  return result;
}
function sizes(scene: Scene) {
  return scene.nodes.flatMap(({ layer, prim }) =>
    layer === "labels" && prim.t === "text" && prim.block ? prim.block.lines.filter((s) => s.endsWith(" mm")) : [],
  );
}

it("keeps the two axes, the area and the report, and draws the size below the area", () => {
  const c = draw(bedroom);
  expect(c.diagnostics).toEqual([]);
  expect(
    c.scene!.nodes.flatMap(({ layer, prim }) => (layer === "dims" && prim.t === "text" ? [prim.value] : [])),
  ).toEqual(["3650", "3550"]);
  const lines = Array.from(c.svg!.matchAll(/<tspan [^>]*y="([\d.]+)"[^>]*>([^<]*)<\/tspan>/g));
  expect(lines.map((m) => m[2])).toEqual(["11.6 m²", "3450 × 3350 mm"]);
  expect(Number(lines[1]![1])).toBeGreaterThan(Number(lines[0]![1]));
  expect(describe(bedroom)).toEqual(describe(axis(bedroom)));
  for (const mode of ["rooms", "overall", "walls", "all", ""]) {
    const off = draw(bedroom.replace("rooms clear", mode));
    expect(off.svg).not.toContain("3450 × 3350");
    expect(off.warnings).toEqual([]);
  }
  expect(sizes(draw(bedroom.replace("200", "300")).scene!)).toEqual(["3350 × 3250 mm"]);
});

it("charges one extra unit and covers the off-centre stamp in bounds and margin ink", () => {
  const pinned = bedroom.replace('"Bedroom 1"', '"Bedroom 1" at (5100,1800)');
  const getRoom = (s: string) => resolvePlan(s).ir!.elements.find((e) => e.kind === "room")!;
  const r = getRoom(pinned);
  expect(room.drawCost!(r)).toBe(room.drawCost!(getRoom(axis(pinned))) + 1);
  expect(room.bounds(r)).toContainEqual({ x: 5100, y: 1800 });
  const { scene } = draw(pinned);
  const stamp = scene!.nodes.find((n) => n.prim.t === "text" && n.prim.block);
  expect(stamp).toMatchObject({
    marginInk: true,
    prim: { at: { x: 5100 }, block: { lines: ["11.6 m²", "3450 × 3350 mm"] } },
  });
});

it("uses the ink at the last fitting millimetre and reports the very next one", () => {
  const at = (x: number) =>
    bedroom
      .replace("dims auto", "paper A4 landscape scale 1:50 dims auto")
      .replace('"Bedroom 1"', `"Bedroom 1" at (${x},1800)`);
  const codes = (s: string) => draw(s).diagnostics.map((d) => d.code);
  expect(codes(at(13112))).toEqual(["W_ROOM_LABEL_OUTSIDE"]);
  expect(codes(at(13113))).toEqual(["W_ROOM_LABEL_OUTSIDE", "W_DRAWING_OVERFLOW"]);
  expect(codes(axis(at(13113)))).toEqual(["W_ROOM_LABEL_OUTSIDE"]);
});

it("subtracts the two independent half thicknesses on each axis and omits a collapsed span", () => {
  const mixed = plan(`room at (0,0) size 3650x3550
    wall exterior thickness 181 { (0,0) (3650,0) }
    wall exterior thickness 220 { (3650,0) (3650,3550) }
    wall partition thickness 100 { (3650,3550) (0,3550) }
    wall partition thickness 101 { (0,3550) (0,0) }`);
  expect(sizes(draw(mixed).scene!)).toEqual(["3489.5 × 3409.5 mm"]);
  const narrow = bedroom.replaceAll("3650", "201");
  expect(sizes(draw(narrow).scene!)).toEqual(["1 × 3350 mm"]);
  const collapsed = draw(narrow.replace("thickness 200", "thickness 201"));
  expect(sizes(collapsed.scene!)).toEqual([]);
  expect(collapsed.diagnostics.map((d) => d.code)).toEqual(["W_DIM_ROOM_CLEAR"]);
});

it("counts only standing walls and refuses a partial or oblique divider", () => {
  const insert = (end: string, status = "") =>
    bedroom.replace("room id=r", `wall partition thickness 90 ${status} { (900,0) ${end} } room id=r`);
  expect(sizes(draw(insert("(900,3550)", "status demolish")).scene!)).toEqual(["3450 × 3350 mm"]);
  for (const src of [
    insert("(900,1500)"),
    insert("(1700,2550)"),
    bedroom.replace("thickness 200", "thickness 200 status demolish"),
  ]) {
    const c = draw(src);
    expect(c.diagnostics.map((d) => d.code)).toEqual(["W_DIM_ROOM_CLEAR"]);
    expect(sizes(c.scene!)).toEqual([]);
  }
});

// A 600 mm lining over opposite ends gives 3250 at each end and 3450 in
// between. Only when both reach the whole clear height does 3050 exist.
const lined = `wall exterior thickness 200 { (0,0) (3650,0) (3650,3550) (0,3550) close }
wall partition thickness 600 { (0,0) (0,1000) }
wall partition thickness 600 { (3650,2550) (3650,3550) }
room at (0,0) size 3650x3550`;
const shared = (
  holes: string,
  depth = "3550",
) => `wall exterior thickness 200 { (0,0) (7650,0) (7650,${depth}) (0,${depth}) close }
wall id=p partition thickness 100 { (3650,0) (3650,${depth}) }
${holes}
room at (0,0) size 3650 x ${depth}
room at (3650,0) size 4000 x ${depth}`;
const joined = "opening on p at 900 width 1600\nopening on p at 2575 width 1750";

it("speaks the two printed clear lengths once on the room button that owns them", () => {
  const buttons = (svg: string) =>
    Array.from(svg.matchAll(/data-arch-kind="room"[^>]*role="button"[^>]*aria-label="([^"]*)"/g), (m) => m[1]);
  const read = (src: string) => {
    const c = compile(src, { accessible: true, annotate: true });
    expect(c.errors).toEqual([]);
    return c;
  };
  const hall = plan('room id=r at (0,0) size 4000x2000 label "Hall" walls from rooms exterior 200 partition 100');
  const { svg } = read(hall);
  expect(buttons(svg)).toEqual(["Room Hall, clear size 3800 millimetres by 1800 millimetres"]);
  expect(svg.match(/3800 millimetres/g)).toHaveLength(1);
  expect(svg.split("\n").find((line) => line.includes("3800 × 1800 mm"))).toContain('aria-hidden="true"');
  expect(svg).toContain('aria-label="Dimension 4000 millimetres"');
  expect(svg).toContain('aria-label="Dimension 2000 millimetres"');
  expect(buttons(read(axis(hall)).svg)).toEqual(["Room Hall"]);
  expect(buttons(read(bedroom.replace("close", "")).svg)).toEqual(["Room Bedroom 1"]);
  expect(buttons(read(plan(shared(joined))).svg)).toEqual(["Room 1", "Room 2"]);
  for (const opts of [{}, { annotate: true }, { accessible: true }]) {
    const plain = compile(hall, opts);
    expect(plain.errors).toEqual([]);
    expect(plain.svg).toContain("3800 × 1800 mm");
    expect(plain.svg).not.toContain("3800 millimetres");
    // An annotated Scene carries the words before the SVG renderer decides whether to expose them.
    const spoken = plain.scene!.nodes.filter((n) => n.clearSizeSpoken !== undefined);
    expect(spoken).toMatchObject(
      opts.annotate
        ? [{ elementId: "r", elementPrimary: true, clearSizeSpoken: "clear size 3800 millimetres by 1800 millimetres" }]
        : [],
    );
  }
  const decimal = hall
    .replace("Hall", "")
    .replace("200 partition", "199.5 partition")
    .replace("dims auto", 'grid 0 sheet text { decimal "," } dims auto');
  const empty = read(decimal).svg;
  expect(empty).toContain("3800,5 × 1800,5 mm");
  expect(buttons(empty)).toEqual(["Room 1, clear size 3800.5 millimetres by 1800.5 millimetres"]);
  const levels = read(
    plan(`component wing() { ${pair} }
    level 1 { place wing() as e at (0,0) rotate 90 }
    level 2 { place wing() as w at (13000,0) mirror x }`),
  );
  expect(levels.pages!.map((p) => buttons(p.svg))).toEqual([
    [
      "Room 卧室, clear size 3350 millimetres by 3500 millimetres",
      "Room 卧室, clear size 3350 millimetres by 3850 millimetres",
    ],
    [
      "Room 卧室, clear size 3500 millimetres by 3350 millimetres",
      "Room 卧室, clear size 3850 millimetres by 3350 millimetres",
    ],
  ]);
});

function unavailable(src: string, count: number) {
  const c = draw(src);
  expect(c.diagnostics.map((d) => d.code)).toEqual(["W_DIM_ROOM_CLEAR"]);
  expect(c.warnings[0]!.message).toContain(`${count} rectangular room`);
  expect(sizes(c.scene!)).toEqual([]);
  return c.warnings[0]!.message;
}

for (const turn of [0, 90, 180, 270]) {
  for (const mirror of ["", " mirror x"]) {
    const transform = `rotate ${turn}${mirror}`;
    const place = (body: string) =>
      plan(`component bay() { ${body} }
      place bay() as b at (12000,12000) ${transform}`);
    const quarter = turn === 90 || turn === 270;

    it(`requires each inner face to span the clear height under ${transform}`, () => {
      unavailable(place(lined), 1);
      const full = lined.replace("(0,1000)", "(0,3450)").replace("(3650,2550)", "(3650,100)");
      const c = draw(place(full));
      expect(c.diagnostics).toEqual([]);
      expect(sizes(c.scene!)).toEqual([quarter ? "3350 × 3050 mm" : "3050 × 3350 mm"]);
      unavailable(place(full.replace("(0,3450)", "(0,3449)")), 1);
    });

    it(`rounds each pier once after subtracting fractional ends under ${transform}`, () => {
      const thirds = (d: string, gap = "") =>
        place(`let d = ${d}\n${shared(`opening on p at 50% width d-200${gap}`, "d")}`);
      const expectPier = (src: string, depth: string) => {
        const c = draw(src);
        expect(c.diagnostics).toEqual([]);
        expect(sizes(c.scene!)).toEqual(
          quarter ? [`${depth} × 3500 mm`, `${depth} × 3850 mm`] : [`3500 × ${depth} mm`, `3850 × ${depth} mm`],
        );
      };
      // The jambs are at 100 and d-100. Shrink symmetrically to
      // leave 0.0004 (no pier) or 0.0006 mm (one micron) at each end.
      for (const [d, depth] of [
        ["10000/3", "3133.333"],
        ["5000/3", "1466.667"],
      ] as const) {
        expect(unavailable(thirds(d), 2)).toContain("Openings");
        unavailable(thirds(d, "-2*0.0004"), 2);
        expectPier(thirds(d, "-2*0.0006"), depth);
      }
      unavailable(
        place(shared("opening on p at 100+3350/6 width 3350/3\nopening on p at 100+3350*2/3 width 3350*2/3")),
        2,
      );
      const joint = (a: number, b: number) =>
        place(
          shared(
            `opening on p at (100+${a})/2 width ${a}-100
        opening on p at (${b}+3450)/2 width 3450-${b}`,
          ),
        );
      // Rounding each end first would reverse both answers.
      unavailable(joint(1700.0003, 1700.0007), 2);
      expectPier(joint(1699.9997, 1700.0003), "3350");
    });

    it(`reads the union of written openings on both faces under ${transform}`, () => {
      unavailable(place(shared("opening on p at 50% width 3350")), 2);
      // [100,1700] and [1700,3450] meet exactly. Leaving a 2 mm
      // pier at the joint preserves the two original partition faces.
      unavailable(place(shared(joined)), 2);
      const c = draw(place(shared(joined.replace("2575 width 1750", "2576 width 1748"))));
      expect(c.diagnostics).toEqual([]);
      expect(sizes(c.scene!)).toEqual(
        quarter ? ["3350 × 3500 mm", "3350 × 3850 mm"] : ["3500 × 3350 mm", "3850 × 3350 mm"],
      );
    });
  }
}

it("applies the same residual rule to a gap between two wall runs", () => {
  const split = (a: number, b: number) =>
    plan(`wall exterior thickness 200 { (0,0) (3650,0) (3650,3550) (0,3550) }
    wall partition thickness 200 { (0,0) (0,${a}) }
    wall partition thickness 200 { (0,${b}) (0,3550) }
    room at (0,0) size 3650x3550`);
  const flush = draw(split(1700.0003, 1700.0007));
  expect(flush.diagnostics).toEqual([]);
  expect(sizes(flush.scene!)).toEqual(["3450 × 3350 mm"]);
  unavailable(split(1699.9997, 1700.0003), 1);
});

it("reads the host axis on the wall lattice and keeps a door beside an opening", () => {
  const near = shared("opening on p at 50% width 3350").replace("(3650,3550) }", "(3650.0004,3550) }");
  unavailable(plan(near), 2);
  const door = draw(plan(shared("door on p at 600 width 1000\nopening on p at 2275 width 2350")));
  expect(door.diagnostics).toEqual([]);
  expect(sizes(door.scene!)).toEqual(["3500 × 3350 mm", "3850 × 3350 mm"]);
});

it("accepts adjacent runs with one inner face, even if their outside edges step", () => {
  const flush = lined.replace("(3650,2550) (3650,3550)", "(50,1000) (50,3550)").replace("600 { (50,", "500 { (50,");
  const c = draw(plan(flush));
  expect(c.diagnostics).toEqual([]);
  expect(sizes(c.scene!)).toEqual(["3250 × 3350 mm"]);
});

it("keeps the minimum of a partly lined room even though its drawing has no single width", () => {
  const src = readFileSync("test/keep-corpus/min-clear-lining300.arch", "utf8");
  const c = draw(src.replace("units mm", "units mm\n  dims auto rooms clear"));
  expect(sizes(c.scene!)).toEqual([]);
  expect(c.diagnostics.map((d) => d.code)).toEqual(["W_DIM_ROOM_CLEAR", "W_KEEP_VIOLATED"]);
  expect(c.warnings[1]!.message).toContain("4700 mm");
  expect(c.warnings[1]!.message).toBe(draw(src).warnings[0]!.message);
});

it("only warns about no rectangles when the entire plan lacks them", () => {
  const poly = "room polygon (0,0) (1000,0) (1000,3000) (0,3000)";
  const sized = "room at (0,0) size 4000x3000 walls from rooms exterior 200 partition 100";
  const levels = (one: string, two: string) => draw(plan(`paper A3 landscape level 1 { ${one} } level 2 { ${two} }`));
  for (const c of [levels(poly, sized), levels(sized, poly)]) {
    expect(c.diagnostics).toEqual([]);
    expect(c.pages!.flatMap((p) => sizes(p.scene))).toEqual(["3800 × 2800 mm"]);
  }
  const empty = levels(poly, poly);
  expect(empty.diagnostics.map((d) => [d.code, d.level])).toEqual([["W_DIM_ROOM_CLEAR", undefined]]);
  const open = levels(sized, "room at (0,0) size 4000x3000");
  expect(open.diagnostics.map((d) => [d.code, d.level])).toEqual([["W_DIM_ROOM_CLEAR", 2]]);
});

it("explains a wall touching the outline and leaves a refused tiling to its own error", () => {
  const inside = bedroom.replace("at (0,0) size 3650x3550", "at (100,100) size 3450x3350");
  unavailable(inside, 1);
  expect(draw(inside).warnings[0]!.message).toContain("only touch");
  expect(draw(axis(inside)).warnings).toEqual([]);
  const refused = plan(
    "room at (0,0) size 2000x2000 room at (4000,0) size 2000x2000 walls from rooms exterior 200 partition 100",
  );
  expect(compile(refused).diagnostics.map((d) => d.code)).toEqual(["E_ROOMS_NOT_TILING"]);
});

it("precharges room-by-wall work before it can cross the step limit", () => {
  const n = 2500;
  const row = plan(`for i in 0..${n} { room at (i*3000,0) size 3000x3000 }
    wall exterior thickness 200 { (0,0) (${n * 3000},0) (${n * 3000},3000) (0,3000) close }
    for j in 1..${n} { wall partition thickness 100 { (j*3000,0) (j*3000,3000) } }`);
  expect(resolvePlan(axis(row)).ir!.elements.length).toBe(5000);
  const c = compile(row);
  expect(c.diagnostics.map((d) => d.code)).toEqual(["E_STEP_LIMIT"]);
  expect(c.svg).toBe("");
}, 30_000);

it("formats small fractions on the sheet and keeps sizes on unnamed and empty labels", () => {
  const src = bedroom.replace("dims auto", 'sheet text { decimal "," } grid 0 dims auto').replace("200", "199.001");
  for (const label of ["", 'label ""']) {
    const c = draw(src.replace('label "Bedroom 1"', label));
    expect(sizes(c.scene!)).toEqual(["3450,999 × 3350,999 mm"]);
  }
});

it("reads a derived clear room, a split straight run and both sides of a partial opening", () => {
  expect(sizes(draw(plan("room at (0,0) clear 3450x3350 walls from rooms exterior 200 partition 100")).scene!)).toEqual(
    ["3450 × 3350 mm"],
  );
  expect(sizes(draw(bedroom.replace("(3650,0)", "(2000,0) (3650,0)")).scene!)).toEqual(["3450 × 3350 mm"]);
  const c = draw(plan(pair + " { open between a and b width 1200 }"));
  expect(c.diagnostics).toEqual([]);
  expect(sizes(c.scene!)).toEqual(["3500 × 3350 mm", "3850 × 3350 mm"]);
  const row = draw(
    plan("for i in 0..3 { room at (i*3000,0) size 3000x3000 } walls from rooms exterior 200 partition 100"),
  );
  expect(sizes(row.scene!)).toEqual(["2850 × 2800 mm", "2900 × 2800 mm", "2850 × 2800 mm"]);
});

it("measures each placement on its own storey and in page axes, independently of names", () => {
  const c = draw(
    plan(`component wing() { ${pair} }
level 1 {
  place wing() as e at (0,0) rotate 90
  place wing() as w at (13000,0) mirror x
}
level 2 { ${pair} }`),
  );
  expect(c.diagnostics).toEqual([]);
  expect(c.pages!.map((p) => sizes(p.scene))).toEqual([
    ["3350 × 3500 mm", "3350 × 3850 mm", "3500 × 3350 mm", "3850 × 3350 mm"],
    ["3500 × 3350 mm", "3850 × 3350 mm"],
  ]);
});

it("never substitutes a bounding box for missing, divided or nonrectangular floor", () => {
  for (const src of [
    bedroom.replace("close", ""),
    bedroom.replace("room id=r", "wall partition thickness 90 { (900,0) (900,3550) } room id=r"),
    bedroom.replace("at (0,0) size 3650x3550", "polygon (0,0) (100,0) (3650,0) (3650,3550) (0,3550)"),
    plan(pair + " { open between a and b }"),
    plan("room at (0,0) size 3650x3550"),
  ]) {
    const c = draw(src);
    expect(sizes(c.scene!)).toEqual([]);
    expect(c.diagnostics.map((w) => w.code)).toEqual(["W_DIM_ROOM_CLEAR"]);
    expect(c.warnings[0]!.message).toContain("dims auto rooms");
    if (src.includes("between")) expect(c.warnings[0]!.message).toContain("2 rectangular rooms");
    expect(draw(axis(src)).warnings).toEqual([]);
  }
});

it("round-trips both settings in fmt and Plan JSON and rejects orphan arguments", () => {
  for (const src of [bedroom, axis(bedroom)]) {
    const mode = src === bedroom ? "rooms clear" : "rooms";
    expect(format(src)).toContain("dims auto " + mode + "\n");
    const { json } = planToJson(src);
    expect(json?.dims_auto).toBe(mode);
    const back = planFromJson(json);
    expect(back.diagnostics).toEqual([]);
    expect(draw(back.source!).ast!.autoDims).toBe(mode);
    expect(sizes(draw(back.source!).scene!)).toEqual(src === bedroom ? ["3450 × 3350 mm"] : []);
  }
  const bad = planFromJson({ ...planToJson(bedroom).json, dims_auto: "all clear" });
  expect(bad.diagnostics[0]!.code).toBe("E_JSON_SCHEMA");
  for (const m of ["all clear", "walls clear", "rooms\nclear", "rooms clear clear"]) {
    expect(compile(bedroom.replace("rooms clear", m)).diagnostics[0]!.code).toBe("E_PARSE");
  }
  const repeated = draw(bedroom.replace("rooms clear", "rooms clear\n  dims auto rooms"));
  expect(repeated.diagnostics[0]!.code).toBe("W_SETTING_REPEATED");
  expect(sizes(repeated.scene!)).toEqual([]);
});

it("does not take a call or assignment named clear and only completes the suffix on rooms", () => {
  for (const src of [
    'plan "P" { component clear() { room at (0,0) size 3000x2500 } dims auto rooms clear() }',
    'plan "P" { let clear = 3000 dims auto rooms clear = 5000 room at (0,0) size clear x 2000 }',
  ])
    expect(draw(src).ast!.autoDims).toBe("rooms");
  const labels = (s: string) => completion(s, s.length).map((i) => i.label);
  expect(labels("dims auto ")).toContain("rooms clear");
  expect(labels("dims auto rooms cl")[0]).toBe("clear");
  for (const s of ["dims auto rooms\ncl", "room id=rooms cl", "dims auto walls cl"])
    expect(labels(s)).not.toContain("clear");
});
