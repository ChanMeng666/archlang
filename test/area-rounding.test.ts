/** Printed floor areas round directly from measured mm² at each output's precision (RM9.651). */
import { expect, it } from "vitest";
import { compile, describe, lint, planToJson, validateIntent } from "../src/index.js";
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

it("checks intent against whole mm² without rounding to mm² before verifying a printed row", () => {
  // 9,004,999.7 mm² prints as 9.00 but its whole-mm² comparison is 9.005.
  const src = plan("grid 0 room at (0,0) size 1000x9004.9997 uses bedroom");
  expect(describe(src).rooms[0]?.area_m2).toBe(9);
  const band = { min: 9.005, max: 9.005, source: "brief" };
  const intent = { roomsInclude: [{ concept: "bedroom", areaM2: band }], totalAreaM2: band };
  expect(validateIntent(src, intent).violations).toEqual([]);
  expect(validateIntent(src.replace("9997", "9994"), intent).violations.map((v) => v.code)).toEqual([
    "E_INTENT_ROOM_AREA",
    "E_INTENT_TOTAL_AREA",
  ]);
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

it("recovers the original digest by restoring only the former two-stage net rounding", () => {
  const src = ROUND.replaceAll("3800", "3799");
  // A 2700 × 3499 floor measures 9.4473 m². Its row rounds up and its stamp rounds down.
  expect(describe(src).schedule?.[0]?.net_area_m2).toBe(9.45);
  const old = "8aeb49e71f4ecfe4b5b28498248995caf10c3d21965bd858281bd0e07a8c787b";
  const api = { compile, describe, lint };
  expect(allStoreysDigestWithDiagnostics(api, src)).not.toBe(old);
  const restore: typeof compile = (source, opts) => {
    const out = compile(source, opts);
    expect(out.svg).toContain(">9.4 m² net</text>");
    const tenths = Math.round(Math.round((2700 * 3499) / 10_000) / 10);
    return { ...out, svg: out.svg.replace(">9.4 m² net<", `>${tenths / 10} m² net<`) };
  };
  expect(allStoreysDigestWithDiagnostics({ ...api, compile: restore }, src)).toBe(old);
});
