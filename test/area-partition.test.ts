/** A partition moves and moves back. The ezdxf driver checks the same pages against the same figures. */
import { expect, it } from "vitest";
import { compile, describe } from "../src/index.js";
import { checkPartition, jsonSheets, partitionCases } from "./helpers/partition-areas.js";

function read(src: string) {
  const facts = describe(src);
  expect(facts.ok).toBe(true);
  const drawing = compile(src, { annotate: true });
  expect(drawing.errors).toEqual([]);
  const plans = jsonSheets(src);
  return { facts, drawing, plans };
}

it("reads both areas by revision, storey and room, including a return to the cached drawing", () => {
  for (const { src, sheets } of partitionCases) {
    const { facts, drawing, plans } = read(src);
    const levels = sheets.map((s) => s.level);
    expect(plans.map((p) => p.level)).toEqual(levels);
    expect(drawing.pages?.map((p) => p.level) ?? [undefined]).toEqual(levels);
    expect(facts.levels?.map((p) => p.level) ?? [undefined]).toEqual(levels);
    for (const sheet of sheets) {
      const { level } = sheet;
      const { rooms } = level === undefined ? facts : facts.levels!.find((p) => p.level === level)!;
      const { svg } = level === undefined ? drawing : drawing.pages!.find((p) => p.level === level)!;
      const { json } = plans.find((p) => p.level === level)!;
      checkPartition(sheet, rooms, json, svg);
      // Match identities even when a receiver presents the same records in another order.
      checkPartition(sheet, rooms.slice().reverse(), { ...json, rooms: json.rooms.slice().reverse() }, svg);
    }
  }
});

it("locates a stale JSON page, a stale SVG stamp and exchanged rooms without relying on totals", () => {
  const stacked = partitionCases[3];
  const { plans, facts, drawing } = read(stacked.src);
  const sheet = stacked.sheets[1];
  const old = plans.find((p) => p.level === 1)!.json;
  const fresh = plans.find((p) => p.level === 2)!.json;
  const rooms = facts.levels!.find((p) => p.level === 2)!.rooms;
  const svg = drawing.pages!.find((p) => p.level === 2)!.svg;
  checkPartition(sheet, rooms, fresh, svg);
  expect(() => checkPartition(sheet, rooms, old, svg)).toThrow("T2 L2 left Plan JSON outline");
  const stalePolygon = svg.replace('points="0,0 5000,0 5000,8000 0,8000"', 'points="0,0 4500,0 4500,8000 0,8000"');
  expect(() => checkPartition(sheet, rooms, fresh, stalePolygon)).toThrow("T2 L2 left SVG outline");
  const stale = svg.replace(">53.4 m²<", ">57.3 m²<");
  expect(() => checkPartition(sheet, rooms, fresh, stale)).toThrow("T2 L2 right SVG net stamp");
  const swapped = rooms.map((r) => ({ ...r, id: r.id === "left" ? "right" : "left" }));
  expect(() => checkPartition(sheet, swapped, fresh, svg)).toThrow("T2 L2 left describe outline");

  // Damage one scalar at a time. Keep the declared outline and all other channels intact.
  const wrongNet = structuredClone(rooms);
  const left = wrongNet.find((r) => r.id === "left")!;
  left.net_area_m2 = left.area_m2;
  expect(() => checkPartition(sheet, wrongNet, fresh, svg)).toThrow("T2 L2 left describe net");
  const bentFloor = structuredClone(fresh);
  bentFloor.rooms.find((r) => r.id === "left")!.floor_polygon![0]!.x += 1;
  expect(() => checkPartition(sheet, rooms, bentFloor, svg)).toThrow("T2 L2 left Plan JSON floor_polygon");
  const tiltedDivider = structuredClone(fresh);
  tiltedDivider.walls.find((w) => w.id === "divider")!.points[0]!.x += 1;
  expect(() => checkPartition(sheet, rooms, tiltedDivider, svg)).toThrow("T2 L2 left Plan JSON divider");

  const thicker = fresh.walls.map((w) => (w.id === "divider" ? { ...w, thickness: 200 } : w));
  expect(() => checkPartition(sheet, rooms, { ...fresh, walls: thicker }, svg)).toThrow("T2 L2 left Plan JSON net");
  const noBasis = svg.replace("Room areas net of walls (* room outline)", "Room outlines");
  expect(() => checkPartition(sheet, rooms, fresh, noBasis)).toThrow("T2 L2 SVG basis");
  const fallback = svg.replace(">37.8 m²<", ">40.0 m²*<");
  expect(() => checkPartition(sheet, rooms, fresh, fallback)).toThrow("T2 L2 left SVG net stamp");
});
