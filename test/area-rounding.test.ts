/** Printed floor areas round directly from measured mm² at each output's precision (RM9.651). */
import { expect, it } from "vitest";
import { compile, describe, diffPlans, impact, lint, planToJson, validateIntent } from "../src/index.js";
import { lineBox, regionBoundary } from "../src/analyze/net-area.js";
import { lotArea } from "../src/analyze/site-metrics.js";
import { footprint } from "../src/cli/transform.js";
import { loopArea } from "../src/geometry/band.js";
import { roomAreaMm2 } from "../src/geometry/room-ring.js";
import { rng } from "./helpers/order-shuffle.js";
import { FRAMES } from "./helpers/shaft-equivariance-models.js";
import { room as renderer } from "../src/elements/room.js";
import { renderSizes } from "../src/sheet.js";
import { DEFAULT_THEME } from "../src/theme.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { ROUND } from "./helpers/net-area-stamp-fixtures.js";

const room = "room id=a at (0,0) size 2500x3630 uses living";
const plan = (body: string) => `plan "Area" { ${body} }`;

it("prints 2500 × 3630 = 9,075,000 mm² as 9.08 everywhere that reports hundredths", () => {
  const src = plan(`schedule rooms net ${room}`);
  const d = describe(src, { facts: ["quantities"] });
  expect(d.ok).toBe(true);
  expect(d.rooms[0]).toMatchObject({ area_m2: 9.08, net_area_m2: 9.08 });
  expect(d.schedule?.[0]).toMatchObject({ area_m2: 9.08, net_area_m2: 9.08 });
  expect(d.totals).toMatchObject({ floor_area_m2: 9.08, net_floor_area_m2: 9.08 });
  expect(d.quantities?.rooms[0]?.area_net_m2).toBe(9.08);
  expect(d.quantities?.floor_area_net_m2).toBe(9.08);
  const json = planToJson(src).json!;
  expect(json.rooms[0]?.area).toBe(9.08);
  expect(json.total_area).toBe(9.08);
  expect(compile(src).svg).toContain(">9.08</text>");
  expect(lint(src).find((x) => x.code === "W_HABITABLE_NO_WINDOW")?.message).toContain("9.08 m²");

  // Printing 9.08 must neither erase the shortfall nor say "9.08 under 9.08".
  const small = (minRoomAreaM2: number) =>
    lint(src, { ruleset: { minRoomAreaM2 } }).find((x) => x.code === "W_ROOM_TOO_SMALL");
  expect(small(9.08)?.message).toContain("9.075 m²");
  expect(small(9.07)).toBeUndefined();
});

it("reports a WC below its minimum even when the schedule prints 1.1 m²", () => {
  const wc = (size: string) => plan(`grid 0 room at (0,0) size ${size} uses wc`);
  const small = (size: string) => lint(wc(size)).filter((d) => d.code === "W_ROOM_TOO_SMALL");
  expect(describe(wc("900x1220")).rooms[0]?.area_m2).toBe(1.1);
  expect(small("900x1220").map((d) => d.message)).toEqual([
    "The WC is only 1.098 m² (under 1.1 m², the floor for a WC).",
  ]);
  expect(small("1000x1100")).toEqual([]);
});

it("checks the same measured minimum for a size, a ring and a floor found from walls", () => {
  const ring = "(0,0) (6250,0) (6250,4458.4) (0,4458.4)";
  for (const body of [
    "room at (0,0) size 6250x4458.4",
    `room polygon ${ring}`,
    `wall exterior thickness 100 { ${ring} close } room from walls at (500,500)`,
  ]) {
    const src = plan(`grid 0 ${body}`);
    expect(describe(src).rooms[0]?.area_m2).toBe(27.87);
    const small = (minRoomAreaM2: number) =>
      lint(src, { ruleset: { minRoomAreaM2 } }).filter((d) => d.code === "W_ROOM_TOO_SMALL");
    expect(small(27.865)).toEqual([]);
    expect(small(27.86)).toEqual([]);
    expect(small(27.87).map((d) => d.message)).toEqual(["The room is only 27.865 m² (under 27.87 m²)."]);
  }
});

it("quotes a circular floor to whole mm² when hundredths would hide the shortfall", () => {
  const src = plan("grid 0 room circle at (2000,2000) radius 1000");
  const small = lint(src, { ruleset: { minRoomAreaM2: 3.143 } }).filter((d) => d.code === "W_ROOM_TOO_SMALL");
  expect(small.map((d) => d.message)).toEqual(["The room is only 3.141593 m² (under 3.143 m²)."]);
});

it("shows the difference from a total-area limit even when the brief is met", () => {
  const src = plan("grid 0 room at (0,0) size 1000x40001");
  const totalAreaM2 = { min: 40, max: 60, source: "brief" };
  expect(describe(src).totals.floor_area_m2).toBe(40);
  expect(validateIntent(src, { totalAreaM2 }).assertions[0]).toMatchObject({
    pass: true,
    detail: "area: total 40.001 m² within [40, 60]",
  });
});

it("uses the measured inside faces in the schedule, gross area, quantities and height bands", () => {
  const src = plan(`schedule rooms
    wall exterior thickness 300 { (0,0) (2800,0) (2800,3930) (0,3930) close }
    room id=a at (0,0) size 2800x3930 uses bedroom
    roof overhang 500 ridge y pitch 45 eaves 2650 ceiling 2500`);
  const d = describe(src, { facts: ["quantities", "headroom", "woflv"] });
  expect(d.ok).toBe(true);
  // Deduct 150 mm at each edge. The whole 2500 × 3630 floor is above 2 m.
  expect(d.schedule?.[0]?.net_area_m2).toBe(9.08);
  expect(d.totals.gross_internal_area_m2).toBe(9.08);
  expect(d.quantities?.rooms[0]?.area_net_m2).toBe(9.08);
  expect(d.headroom?.rooms[0]).toMatchObject({ floor_m2: 9.08, bands: { from_2_m2: 9.08 } });
  expect(d.woflv?.rooms[0]?.counted_m2).toBe(9.08);
  expect(d.woflv?.totals?.counted_m2).toBe(9.08);
});

it("names a net stamp when its two columns differ even if its tenths agree", () => {
  // Half the 80 mm wall covers 100 mm along the room, leaving 9.071 m².
  const src = plan(`schedule rooms net wall partition thickness 80 { (0,0) (0,100) } ${room}`);
  expect(describe(src).schedule?.[0]).toMatchObject({ area_m2: 9.08, net_area_m2: 9.07 });
  expect(compile(src).svg).toContain(">9.1 m² net</text>");
});

it("reads the unrounded ring for a lot, a void, a labelled surface and its schedule", () => {
  const ring = "(0,0) (2500,0) (2500,3630) (1000,3630) (0,3630)";
  const src = plan(`schedule outdoor
    site { street south boundary ${ring} }
    void polygon ${ring}
    outdoor patio at (0,0) size 2500x3630 label "庭院"`);
  const d = describe(src);
  expect(d.ok).toBe(true);
  expect(d.site?.lot_area_m2).toBe(9.08);
  expect(d.voids?.[0]?.area_m2).toBe(9.08);
  expect(d.outdoor?.[0]?.area_m2).toBe(9.08);
  expect(d.schedule_outdoor?.[0]?.area_m2).toBe(9.08);
  expect(compile(src.replace("2500x3630", "2500x3780")).svg).toContain(">9.5 m²</text>");
});

it("counts an overlap once and checks its exact area, even on another storey", () => {
  const src = plan(`level 1 "A" { ${room} } level 2 "B" { ${room} room id=b at (0,0) size 2500x3630 }`);
  const d = describe(src);
  expect(d.ok).toBe(true);
  expect(d.levels?.[1]?.totals).toMatchObject({ floor_area_m2: 9.08, net_floor_area_m2: 9.08 });
  expect(d.totals.floor_area_all_levels_m2).toBe(18.16);
  const limit = { min: 18.15, max: 18.15, source: "two floors" };
  expect(validateIntent(src, { totalAreaM2: limit }).violations).toEqual([]);
});

it("checks an overlap total against a rectangular polygon's own published area", () => {
  const src = plan(`grid 0
    room id=p polygon (0,0) (1024.32,0) (1024.32,15625) (0,15625)
    room id=a at (3000,0) size 4000x4000
    room id=b at (6000,0) size 4000x4000`);
  const d = describe(src);
  expect(d.ok).toBe(true);
  expect(d.rooms[0]?.area_m2).toBe(16.01);
  expect(d.totals.floor_area_m2).toBe(44.01);
  // 16.005 + 16 + 16 - 4 = 44.005 m², before the schedule rounds.
  const check = (max: number) => validateIntent(src, { totalAreaM2: { min: 0, max, source: "brief" } });
  expect(check(44.005).violations).toEqual([]);
  expect(check(44.004999).violations.map((v) => v.code)).toEqual(["E_INTENT_TOTAL_AREA"]);
});

it("checks the row before rounding the measurement to whole mm²", () => {
  // The measured 9,004,999.7 mm² prints as 9.00 but rounds to 9,005,000 mm² for limits.
  const src = plan("grid 0 room at (0,0) size 1000x9004.9997 uses bedroom");
  expect(describe(src).rooms[0]?.area_m2).toBe(9);
  const check = (max: number) => {
    const band = { min: 9, max, source: "brief" };
    return validateIntent(src, { roomsInclude: [{ concept: "bedroom", areaM2: band }], totalAreaM2: band });
  };
  expect(check(9).violations.map((v) => v.code)).toEqual(["E_INTENT_ROOM_AREA", "E_INTENT_TOTAL_AREA"]);
  expect(check(9).violations.map((v) => v.message)).toEqual([
    expect.stringContaining("9.005 m²"),
    expect.stringContaining("total 9.005 m² outside [9, 9]"),
  ]);
  expect(check(9.004999).ok).toBe(false);
  const band = { min: 9.005, max: 9.005, source: "brief" };
  const intent = { roomsInclude: [{ concept: "bedroom", areaM2: band }], totalAreaM2: band };
  expect(validateIntent(src, intent).violations).toEqual([]);
  expect(validateIntent(src.replace("9004.9997", "9005"), intent).violations).toEqual([]);
});

it("rounds equal measured areas alike with and without a wall deduction", () => {
  // 4850 × 1700 = 8,245,000 mm², exactly halfway between two hundredths.
  const inset = ROUND.replaceAll("3000", "5150").replaceAll("3800", "2000");
  const bare = plan("room at (0,0) size 4850x1700");
  expect(describe(inset).schedule?.[0]?.net_area_m2).toBe(8.25);
  expect(describe(bare).rooms[0]?.net_area_m2).toBe(8.25);
  expect(compile(inset).svg).toContain(">8.2 m² net</text>");
  expect(compile(inset.replace("schedule rooms net", "")).svg).toContain(">8.2 m²</text>");
  expect(compile(bare).svg).toContain(">8.2 m²</text>");
  const below = ROUND.replaceAll("3800", "3799");
  // 2700 × 3499 = 9,447,300 mm². Only the stamp distinguishes this from 9.45.
  const d = describe(below, { facts: ["quantities"] });
  expect(d.rooms[0]?.net_area_m2).toBe(9.45);
  expect(d.schedule?.[0]?.net_area_m2).toBe(9.45);
  expect(d.quantities?.rooms[0]?.area_net_m2).toBe(9.45);
  expect(planToJson(below).json?.rooms[0]?.area).toBe(11.4);
  const svg = compile(below).svg;
  expect(svg).toContain(">9.45</text>");
  expect(svg).toContain(">9.4 m² net</text>");
  expect(compile(below.replace("schedule rooms net", "")).svg).toContain(">9.4 m²</text>");
});

it("checks sheet fit with the area note only when the printed deduction is visible", () => {
  // This short wall removes 0.002 m². Only the deeper room crosses a tenth.
  const sheet = (depth: number) =>
    plan(`grid 0 paper A3 landscape scale 1:50
      wall partition thickness 100 { (0,0) (0,40) }
      room at (0,0) size 1000x${depth} label "Study" at (500,15000)`);
  const same = compile(sheet(9449));
  const different = compile(sheet(9450));
  expect(same.errors).toEqual([]);
  expect(different.errors).toEqual([]);
  for (const page of [same, different]) expect(page.svg).toContain(">9.4 m²</text>");
  expect(same.svg).not.toContain("Room areas net of walls");
  expect(different.svg).toContain("Room areas net of walls");
  expect(same.diagnostics.map((d) => d.code)).not.toContain("W_DRAWING_OVERFLOW");
  expect(different.diagnostics.map((d) => d.code)).toContain("W_DRAWING_OVERFLOW");
  const fits = describe(sheet(9449));
  const overflows = describe(sheet(9450));
  expect(fits.sheet).toBeDefined();
  expect(fits.sheet).not.toHaveProperty("drawing_fits");
  expect(overflows.sheet?.drawing_fits).toBe(false);
  expect(fits.diagnostics.map((d) => d.code)).not.toContain("W_DRAWING_OVERFLOW");
  expect(overflows.diagnostics.map((d) => d.code)).toContain("W_DRAWING_OVERFLOW");
  for (const depth of [9449, 9450])
    expect(lint(sheet(depth)).map((d) => d.code)).toEqual(["W_ROOM_DISCONNECTED", "W_NO_ENTRANCE"]);
});

it("rounds each storey's deduction separately for English and Chinese stamps", () => {
  const floor = (level: number, depth: number, name: string) => `level ${level} {
    wall exterior thickness 300 { (0,0) (3000,0) (3000,${depth}) (0,${depth}) close }
    room id=a at (0,0) size 3000x${depth} label "${name}"
  }`;
  const floors = floor(1, 3799, "Study") + floor(2, 3800, "书房");
  for (const word of ["net", "净"]) {
    const src = plan(`schedule rooms net sheet text { net "${word}" } ${floors}`);
    const result = compile(src);
    expect(result.diagnostics).toEqual([]);
    expect(result.pages).toHaveLength(2);
    expect(result.pages![0]!.svg).toContain(">Study</text>");
    expect(result.pages![0]!.svg).toContain(`>9.4 m² ${word}</text>`);
    expect(result.pages![1]!.svg).toContain(">书房</text>");
    expect(result.pages![1]!.svg).toContain(`>9.5 m² ${word}</text>`);
    expect(describe(src).levels?.map((l) => l.rooms[0]?.net_area_m2)).toEqual([9.45, 9.45]);
  }
});

it("keeps a custom renderer's net m² callback on the same side of the half", () => {
  const element = { kind: "room" as const, id: "a", at: { x: 0, y: 0 }, size: { w: 3000, h: 4000 } };
  const label = (m2: number) =>
    renderer
      .render(element, {
        theme: DEFAULT_THEME,
        sizes: renderSizes(undefined, 6000, 4000, 1),
        bounds: { minX: 0, minY: 0, maxX: 6000, maxY: 4000 },
        fmt: String,
        netAreaOf: () => m2,
      })
      .flatMap((n) => (n.prim.t === "text" ? [n.prim.value] : []));
  expect(label(8.244999)).toEqual(["8.2 m² net"]);
  expect(label(8.245)).toEqual(["8.2 m² net"]);
  expect(label(8.245001)).toEqual(["8.2 m² net"]);
  expect(label(9.449999)).toEqual(["9.4 m² net"]);
  expect(label(9.45)).toEqual(["9.5 m² net"]);
  expect(label(9.450001)).toEqual(["9.5 m² net"]);
  expect(label(9.499999)).toEqual(["9.5 m² net"]);
  expect(label(9.5)).toEqual(["9.5 m² net"]);
  expect(label(9.500001)).toEqual(["9.5 m² net"]);
  expect(label(9.549999)).toEqual(["9.5 m² net"]);
  expect(label(9.55)).toEqual(["9.6 m² net"]);
});

it("rounds exact tenths ties identically across shapes, turns and reflections", () => {
  const src = plan(`component cell() { room at (0,0) size 2500x3780 label "卧室" }
    place cell() as first at (0,0) rotate 90
    place cell() as second at (5000,0) mirror x
    room polygon (8000,0) (10700,0) (10700,3500) (8000,3500) label ""`);
  const c = compile(src);
  expect(c.diagnostics).toEqual([]);
  expect(c.svg.match(/>9\.5 m²<\/text>/g)).toHaveLength(3);
});

it("recovers the starting digest by restoring only the former outline rounding", () => {
  const src = plan("room at (0,0) size 2500x3780");
  const old = "964038924be2b9e9feb1813ece9aacd890251847411cc6b4ff67426d73865cdb";
  const api = { compile, describe, lint };
  expect(allStoreysDigestWithDiagnostics(api, src)).not.toBe(old);
  const restore: typeof compile = (source, opts) => {
    const out = compile(source, opts);
    expect(out.svg).toContain(">9.5 m²</text>");
    const former = ((2500 / 1000) * (3780 / 1000)).toFixed(1);
    return { ...out, svg: out.svg.replace(">9.5 m²<", `>${former} m²<`) };
  };
  expect(allStoreysDigestWithDiagnostics({ ...api, compile: restore }, src)).toBe(old);
});

it("recovers the starting digest by putting the old hundredths back in the summary alone", () => {
  const src = plan("room at (0,0) size 2500x3630");
  const old = "c12e4fbced8d3e4411f7316b55c377232a665fd7e06a69283705faf6bae7a9af";
  const api = { compile, describe, lint };
  expect(allStoreysDigestWithDiagnostics(api, src)).not.toBe(old);
  const restore: typeof describe = (source, opts) => {
    const d = describe(source, opts);
    expect(d.rooms).toHaveLength(1);
    expect(d.rooms[0]).toMatchObject({ area_m2: 9.08, net_area_m2: 9.08 });
    expect(d.totals).toMatchObject({ floor_area_m2: 9.08, net_floor_area_m2: 9.08 });
    const former = Math.round(((2500 * 3630) / 1_000_000) * 100) / 100;
    return {
      ...d,
      caption: d.caption.replaceAll("9.08 m²", `${former} m²`),
      rooms: [{ ...d.rooms[0]!, area_m2: former, net_area_m2: former }],
      totals: { ...d.totals, floor_area_m2: former, net_floor_area_m2: former },
    };
  };
  expect(allStoreysDigestWithDiagnostics({ ...api, describe: restore }, src)).toBe(old);
});

it("prints measured outline tenths in room changes and keeps hundredths in the data", () => {
  const empty = plan("");
  const a = plan("room id=a at (0,0) size 4850x1700");
  const b = plan("room id=a at (0,0) size 2500x3780");
  for (const [src, stamp] of [
    [a, "8.2"],
    [b, "9.5"],
  ] as const) {
    expect(compile(src).svg).toContain(`>${stamp} m²</text>`);
    expect(diffPlans(empty, src).summary).toEqual([`Added a (${stamp} m²)`]);
    expect(diffPlans(src, empty).summary).toEqual([`Removed a (${stamp} m²)`]);
  }
  expect(impact(a, b).changed[0]).toMatchObject({
    detail: "resized (8.2 m² → 9.5 m²; bottom edge +2080 mm, right edge -2350 mm)",
    area_m2: { before: 8.25, after: 9.45, delta: 1.2 },
  });
  // Subtract measurements before rounding the delta, in either direction.
  const one = plan("room id=a at (0,0) size 1000x1000");
  const larger = plan("room id=a at (0,0) size 2500x4180");
  expect(diffPlans(one, larger).summary[0]).toContain("+9.5 m²");
  expect(diffPlans(larger, one).summary[0]).toContain("-9.5 m²");
});

it("uses each paired room's own outline after an auto-id shift and on another level", () => {
  const side = (extra: string, size: string) =>
    plan(`level 1 { room at (0,0) size 2000x2000 }
      level 2 { ${extra} room at (0,0) size ${size} label "客厅" }`);
  const result = impact(side("", "4850x1700"), side('room at (6000,0) size 1000x1000 label "Hall"', "2500x3780"));
  expect(result.ok).toBe(true);
  const resized = result.other_storeys?.[0]?.changed.find((r) => r.change === "resized");
  expect(resized?.detail).toContain("8.2 m² → 9.5 m²");
});

it("reports roof outlines from mm² at both precisions in diff and impact", () => {
  const side = (w: number, h: number) =>
    plan(`room id=a at (0,0) size 5000x5000
      roof polygon (0,0) (${w},0) (${w},${h}) (0,${h}) ridge x pitch 30 eaves 2500`);
  const a = side(4850, 1700);
  const b = side(5000, 1890);
  const d = diffPlans(a, b);
  expect(d.roofs).toMatchObject([{ change: "resized", areaBeforeM2: 8.25, areaAfterM2: 9.45 }]);
  expect(d.summary[0]).toContain("resized (8.2 m² → 9.5 m²;");
  expect(impact(a, b).changed[0]?.detail).toContain("resized (8.2 m² → 9.5 m²;");
  const bare = plan("room id=a at (0,0) size 5000x5000");
  expect(diffPlans(bare, b).summary[0]).toContain("added (9.5 m²,");
  expect(diffPlans(a, bare).summary[0]).toContain("removed (8.2 m²,");
  expect(diffPlans(bare, side(2500, 3630)).roofs[0]?.areaAfterM2).toBe(9.08);
});

it("measures a tenth-mm rectangle exactly at a tie, without pulling its neighbours up", () => {
  const side = (h: string) => plan(`grid 0 schedule rooms net room at (0,0) size 6250x${h}`);
  const src = side("4458.4");
  const d = describe(src, { facts: ["quantities"] });
  expect(d.rooms[0]).toMatchObject({ area_m2: 27.87, net_area_m2: 27.87 });
  expect(d.schedule?.[0]).toMatchObject({ area_m2: 27.87, net_area_m2: 27.87 });
  expect(d.quantities?.floor_area_net_m2).toBe(27.87);
  expect(planToJson(src).json?.rooms[0]?.area).toBe(27.87);
  expect(compile(src).svg).toContain(">27.87</text>");
  expect(describe(side("4458.3999")).rooms[0]?.area_m2).toBe(27.86);
  expect(describe(side("4458.4001")).rooms[0]?.area_m2).toBe(27.87);
  expect(lint(src, { ruleset: { minRoomAreaM2: 27.87 } }).some((d) => d.code === "W_ROOM_TOO_SMALL")).toBe(true);
});

it("uses the same tenth-mm product for the identical outdoor rectangle", () => {
  const src = plan('grid 0 schedule outdoor outdoor patio at (0,0) size 6250x4458.4 label "Yard"');
  expect(describe(src).outdoor?.[0]?.area_m2).toBe(27.87);
  expect(compile(src).svg).toContain(">27.87</text>");
});

it("rounds a half mm² up for the net floor with no wall deduction", () => {
  // The exact product is 1,315,968.5 mm².
  const src = plan("grid 0 room at (0,0) size 1024.1x1285 uses bedroom");
  const warning = (bedroom: number) =>
    lint(src, { ruleset: { roomAreaMeasure: "net", minRoomAreaByUseM2: { bedroom } } }).find(
      (d) => d.code === "W_ROOM_TOO_SMALL",
    );
  expect(warning(1.31597)?.message).toContain("1.315969 m² of net floor");
  expect(warning(1.315969)).toBeUndefined();
  expect(warning(1.315968)).toBeUndefined();
});

const rowRing = "(0,0) (3125,0) (3125,1025.6) (0,1025.6)";

it("rounds a decimal polygon at the outdoor row and stamp ties in every frame", () => {
  // 3,205,000 mm² rounds up in the schedule. 1,950,000 rounds up on the stamp.
  for (const [ring, row, stamp] of [
    [rowRing, 3.21, "3.2"],
    ["(0,100.2) (1000,100.2) (1000,2050.2) (0,2050.2)", 1.95, "2.0"],
  ] as const) {
    for (const frame of FRAMES) {
      const src = plan(`schedule outdoor
        component part() { outdoor paving polygon ${ring} label "A" }
        place part() as wing at (0,0)${frame}`);
      const d = describe(src);
      expect(d.ok).toBe(true);
      expect(d.outdoor?.[0]?.area_m2).toBe(row);
      expect(d.totals.outdoor_area_m2).toBe(row);
      expect(d.schedule_outdoor?.[0]?.area_m2).toBe(row);
      const svg = compile(src).svg;
      expect(svg.split(`>${row.toFixed(2)}</text>`)).toHaveLength(3);
      expect(svg).toContain(`>${stamp} m²</text>`);
    }
  }
});

it("measures the same decimal boundary for site facts, site ratios and polygon voids", () => {
  const src = plan(`site { boundary ${rowRing} } void polygon ${rowRing}`);
  const d = describe(src);
  expect(d.ok).toBe(true);
  expect(d.lot?.lot_area_m2).toBe(3.21);
  expect(d.voids?.[0]?.area_m2).toBe(3.21);
  expect(describe(src.replaceAll("boundary", "street south boundary")).site?.lot_area_m2).toBe(3.21);
  expect(lotArea(d.voids![0]!.polygon!)).toBe(3_205_000);
  // Converting twice the scaled area to Number before division loses this tie.
  const wide = plan("site { boundary (0,0) (14757402,0) (14757402,12500) (0,12500) }");
  expect(describe(wide).lot?.lot_area_m2).toBe(184467.53);
});

it("keeps 2000.8 × 6250 at 12.51 in each row and total after translation, turns and reflections", () => {
  for (const frame of FRAMES) {
    for (const rooms of [false, true]) {
      const src = plan(`schedule ${rooms ? "rooms" : "outdoor"}
        component part() {
          ${rooms ? "room" : "outdoor paving"} id=a polygon (0,0) (2000.8,0) (2000.8,6250) (0,6250) label "A"
        }
        place part() as wing at (10000,0)${frame}`);
      const d = describe(src);
      expect(d.ok).toBe(true);
      if (rooms) {
        expect(d.schedule?.[0]).toMatchObject({ area_m2: 12.51, net_area_m2: 12.51 });
        expect(d.totals).toMatchObject({ floor_area_m2: 12.51, net_floor_area_m2: 12.51 });
      } else {
        expect(d.schedule_outdoor?.[0]?.area_m2).toBe(12.51);
        expect(d.totals.outdoor_area_m2).toBe(12.51);
      }
      const svg = compile(src).svg;
      expect(svg.split(">12.51</text>")).toHaveLength(rooms ? 5 : 3);
      expect(svg).toContain(">12.5 m²</text>");
    }
  }
});

it("agrees exactly with integer trapezoids for decimal polygons near both model limits", () => {
  const rand = rng(736);
  // Positive radii in eight successive octants give simple, often concave rings.
  const directions = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ] as const;
  for (let k = 0; k < 256; k++) {
    const pts = directions.map(([dx, dy]) => {
      const radius = 1 + Math.floor(rand() * 15_000_000);
      return { x: dx * radius, y: dy * radius };
    });
    // Integrate y dx in local grid units. Even the sum of absolute products
    // fits a safe integer (8 × 30,000,000²).
    const twice = pts.reduce((sum, a, i) => {
      const b = pts[(i + 1) % pts.length]!;
      return sum + (a.y + b.y) * (b.x - a.x);
    }, 0);
    const poly = pts.map(({ x, y }) => ({ x: 33_000_000 + x / 1e4, y: -33_000_000 + y / 1e4 }));
    if (k % 2) poly.reverse();
    expect(roomAreaMm2({ poly, size: { w: 3000, h: 3000 } })).toBe(Math.abs(twice) / 2e8);
  }
});

it("keeps the open grid tolerance and falls back for the whole ring outside it", () => {
  const area = (dy: number) => {
    const poly = [
      { x: 0, y: 0 },
      { x: 0, y: 2051.2 },
      { x: 3125, y: dy },
    ];
    return roomAreaMm2({ poly, size: { w: 3125, h: 2051.2 } });
  };
  expect(area(0.9e-6)).toBe(3_205_000);
  expect(area(1e-6)).toBe((3125 * 2051.2) / 2);
  expect(area(1.1e-6)).toBe((3125 * 2051.2) / 2);
  for (const h of [1.000001, -1.000001, 1.000012, 0.999999]) {
    const poly = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: h },
    ];
    expect(roomAreaMm2({ poly, size: { w: 1, h: Math.abs(h) } })).toBe(Math.abs(h) / 2);
  }
});

it("quotes a measured shortfall even when a placed polygon prints the minimum", () => {
  const source = (at: string, h: number) =>
    plan(`grid 0
    component wing() { room polygon (0,0) (2350,0) (0,${h}) }
    place wing() as left at (${at},${at})`);
  const warnings = (src: string) =>
    lint(src, { ruleset: { minRoomAreaM2: 4 } }).filter((d) => d.code === "W_ROOM_TOO_SMALL");
  for (const at of ["0", "1000 / 3", "8000 / 3", "11000 / 3", "-11000 / 3"]) {
    const src = source(at, 3400);
    const d = describe(src);
    expect(d.ok).toBe(true);
    expect(d.rooms[0]?.area_m2, at).toBe(4);
    expect(
      warnings(src).map((d) => d.message),
      at,
    ).toEqual(["The room is only 3.995 m² (under 4 m²)."]);
    expect(warnings(source(at, 3410)), at).toEqual([]);
    expect(warnings(source(at, 3399.999)), at).toHaveLength(1);
  }
});

it("rounds a larger wall inset near both ends of the model range", () => {
  // The 50 mm inset leaves legs of 16,350 and 21,800 mm, hence 178.215 m².
  const ring = "(0,0) (16500,0) (0,22000)";
  for (const at of [33_000_000.1, 33_532_000.1, -33_532_000.1]) {
    for (const frame of FRAMES) {
      const src = plan(`grid 0 schedule rooms net
        component wing() {
          room polygon ${ring}
          wall exterior thickness 100 { ${ring} close }
        }
        place wing() as left at (${at},${at})${frame}`);
      const d = describe(src);
      expect(d.ok).toBe(true);
      expect(d.rooms[0]?.net_area_m2, `${at}${frame}`).toBe(178.22);
      expect(d.totals.net_floor_area_m2).toBe(178.22);
    }
  }
});

it("omits an uncertain deduction when its interval reaches the rounding tolerance", () => {
  const line = (x: number, y: number, u: number, v: number) => {
    const a = { x, y };
    const b = { x: u, y: v };
    return { t: "line" as const, a, b, box: lineBox(a, b) };
  };
  // A crossing at the probe midpoint leaves the entire 1 mm² integral unresolved.
  const edge = line(0, 2, 1, 2);
  const covered = (gross: number) =>
    regionBoundary([edge], () => false, { x: 0, y: 0 }, undefined, undefined, {
      pieces: 1,
      neighbours: [[line(0.5, 1, 0.5, 3)]],
      gross,
      roomBox: edge.box,
    });
  for (const side of [-1, 1]) {
    expect(covered(5000 + side * 1.00004)).toBeNaN();
    expect(covered(5000 + side * 1.00006)).toBe(0);
  }
});

it("prints the same half after deducting a 100 mm wall in all eight orientations", () => {
  // Inradius 1100, inset 50. Similar triangles give 3150 × 4200 / 2 = 6,615,000 mm².
  const triangle = (frame: string, thickness: number, at: number) =>
    plan(`grid 0 schedule rooms net
      component wing() {
        room polygon (0,0) (3300,0) (0,4400) label "书房"
        wall exterior thickness ${thickness} { (0,0) (3300,0) (0,4400) close }
      }
      place wing() as left at (${at},${at})${frame}`);
  for (const frame of FRAMES) {
    for (const at of [0, 2048.1, -33_000_000.1, 33_000_000.1]) {
      const d = describe(triangle(frame, 100, at), { facts: ["quantities"] });
      expect(d.ok).toBe(true);
      expect(d.rooms[0]?.net_area_m2, frame).toBe(6.62);
      expect(d.schedule?.[0]?.net_area_m2).toBe(6.62);
      expect(d.totals.net_floor_area_m2).toBe(6.62);
      expect(d.quantities?.floor_area_net_m2).toBe(6.62);
    }
  }
  // A real 0.0001 mm² shortfall remains visible at the half.
  expect(describe(plan("grid 0 room at (0,0) size 1000x6614.9999999")).rooms[0]?.area_m2).toBe(6.61);
  expect(describe(triangle("", 100.001, 2048.1)).rooms[0]?.net_area_m2).toBe(6.61);
  expect(describe(triangle("", 99.999, 2048.1)).rooms[0]?.net_area_m2).toBe(6.62);
});

it.each(["polygon (100.4,0) (2101.2,0) (2101.2,6250) (100.4,6250)", "at (100.4,0) size 2000.8x6250"])(
  "counts identical rooms once at the exact 12.505 m² half: %s",
  (shape) => {
    const src = plan(`grid 0 schedule rooms room id=a ${shape} room id=b ${shape}`);
    const d = describe(src, { facts: ["quantities"] });
    expect(d.ok).toBe(true);
    expect(d.schedule?.map((r) => r.area_m2)).toEqual([12.51, 12.51]);
    expect(d.rooms.map((r) => r.net_area_m2)).toEqual([12.51, 12.51]);
    expect(d.totals).toMatchObject({ floor_area_m2: 12.51, net_floor_area_m2: 12.51 });
    expect(d.quantities?.floor_area_net_m2).toBe(12.51);
    expect(planToJson(src).json?.total_area).toBe(12.51);
    expect(compile(src).svg).toContain(">12.51</text>");
    const limit = { min: 12.505, max: 12.505, source: "brief" };
    expect(validateIntent(src, { totalAreaM2: limit }).violations).toEqual([]);
  },
);

it("measures a roof at 3125 × 1025.6 mm before rounding the two diff columns", () => {
  const bare = "grid 0 room at (0,0) size 5000x5000";
  const roof = (h: number) =>
    plan(`${bare} roof polygon (0,0) (0,${h}) (3125,${h}) (3125,0) rise left pitch 5 eaves 2500`);
  const s = roof(1025.6);
  expect(diffPlans(plan(bare), s).roofs[0]?.areaAfterM2).toBe(3.21);
  expect(diffPlans(s, plan(bare)).roofs[0]?.areaBeforeM2).toBe(3.21);
  expect(diffPlans(plan(bare), roof(1025.5999)).roofs[0]?.areaAfterM2).toBe(3.2);
});

it("measures a distant void and both windings of a thin wall loop in local coordinates", () => {
  // A 0.1 mm step at this offset is too small to survive a difference of world products.
  const poly = [
    { x: 33000000, y: 33000000 },
    { x: 33000000.1, y: 33000000 },
    { x: 33000000.1, y: 33000001 },
    { x: 33000000, y: 33000001 },
  ];
  expect(footprint({ kind: "void", id: "v", at: poly[0]!, size: { w: 0.1, h: 1 }, poly })).toBe(0.1);
  const signed = (points: typeof poly) =>
    loopArea(points.map((a, i) => ({ t: "line", a, b: points[(i + 1) % points.length]! })));
  expect(signed(poly)).toBeCloseTo(0.1, 8);
  expect(signed(poly.reverse())).toBeCloseTo(-0.1, 8);
});
