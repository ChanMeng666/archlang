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

it("fits each JSON pair in 16 KiB including records, reports losses and preserves complete characters", () => {
  const exportRoom = (label: string, id = "a") => {
    const result = compile('plan "Area" { room id=' + id + ' at (0,0) size 4000x3000 label "' + label + '" }');
    expect(result.errors).toEqual([]);
    const warnings: string[] = [];
    const dxf = toDxf(result.scene!, { roomAreas: true, onDiagnostic: (d) => warnings.push(d.message) });
    const area = dxfRecords(dxfSection(dxf, "ENTITIES")).find((r) => groupOf(r, 8) === "A-AREA")!;
    expect(groupOf(area, 1001)).toBe("ARCHLANG");
    const chunks = area.pairs.filter(([code]) => code === 1000).map(([, s]) => s);
    expect(chunks.every((s) => Buffer.byteLength(s) <= 250)).toBe(true);
    const json = chunks.join("");
    expect(Buffer.byteLength(json) + 16 + 8 * chunks.length).toBeLessThanOrEqual(16_384);
    return { pair: JSON.parse(json), warnings };
  };
  const result = exportRoom("室".repeat(2730));
  expect(result.pair).toEqual(["a", "室".repeat(2641)]);
  expect(result.warnings).toHaveLength(1);
  expect(result.warnings[0]).toMatch(/label/i);
  const exact = "x".repeat(15848);
  expect(exportRoom(exact)).toEqual({ pair: ["a", exact], warnings: [] });
  expect(exportRoom(exact + "x").pair).toEqual(["a", exact]);
  const lead = exact.slice(0, -6);
  expect(exportRoom(lead + "น้ำ").pair).toEqual(["a", lead]);
  expect(exportRoom(lead.slice(0, -12) + "น้ำ").pair).toEqual(["a", lead.slice(0, -12) + "น้ำ"]);
  const astral = "𠀀".repeat(5000);
  expect(exportRoom(astral).pair).toEqual(["a", astral.slice(0, 2640)]);
  expect(exportRoom("")).toEqual({ pair: ["a", ""], warnings: [] });
  const longId = exportRoom("B", "a".repeat(16000));
  expect(longId.pair).toEqual(["a".repeat(15849), ""]);
  expect(longId.warnings[0]).toMatch(/id.*label/i);
  expect(longId.warnings[0]!.length).toBeLessThan(250);
});
