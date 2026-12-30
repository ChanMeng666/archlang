/** Read the actual circulation line types and per-room extended data in DXF (RM9.784). */
import { expect, it } from "vitest";
import { compile, toDxf } from "../src/index.js";
import { dxfRecords, dxfSection, groupOf } from "./helpers/dxf.js";

const walk = `plan "Test" {
  room id=r at (0,0) size 4000x3000
  walls from rooms exterior 200 partition 100
  door on r.top at center width 900
}`;

it("draws the 1300 mm walk and the shorter functional dashes with declared CAD line types", () => {
  const routes = `plan "Routes" {
    room id=k at (0,0) size 4000x3000 uses kitchen
    room id=l at (4000,0) size 4000x3000 uses living
    walls from rooms exterior 200 partition 100
    door on k.top at center width 900
    door between k and l at center width 900
  }`;
  const lines = (src: string) => {
    const result = compile(src, { overlays: ["circulation"] });
    expect(result.errors).toEqual([]);
    const dxf = toDxf(result.scene!);
    const types = dxfRecords(dxfSection(dxf, "TABLES")).filter((r) => r.type === "LTYPE");
    for (const name of ["DASHED", "HIDDEN"]) {
      const row = types.find((r) => groupOf(r, 2) === name)!;
      expect(row.pairs.some(([c, v]) => c === 49 && Number(v) < 0)).toBe(true);
    }
    return dxfRecords(dxfSection(dxf, "ENTITIES")).filter((r) => r.type === "LINE" && groupOf(r, 8) === "A-ANNO");
  };
  const segment = lines(walk).find((r) => groupOf(r, 10) === "1950" && groupOf(r, 20) === "-150")!;
  expect(groupOf(segment, 11)).toBe("1950");
  expect(groupOf(segment, 21)).toBe("-1450");
  expect(groupOf(segment, 6)).toBe("DASHED");
  expect(compile(walk, { overlays: ["circulation"] }).svg).toContain('stroke-dasharray="53.76 33.6"');
  expect(lines(routes).map((r) => groupOf(r, 6))).toEqual(expect.arrayContaining(["DASHED", "HIDDEN"]));
});
