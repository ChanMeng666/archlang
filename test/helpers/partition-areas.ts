/** Hand calculations for the shared partition fixture, also used by the ezdxf driver. */
import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { source } from "../../scripts/dxf-receiver/example.js";
import { type PlanJson, planToJson, type SceneSummary } from "../../src/index.js";

// Widths 4.5 + 7.5 or 5 + 7 m. Each floor loses 0.10 m at the shell and 0.05 m
// at the partition. Depth falls from 8 to 7.8 m. Neither doorway adds floor.
const T1 = [
  ["left", 36, 33.93, "33.9 m²"],
  ["right", 60, 57.33, "57.3 m²"],
] as const;
const T2 = [
  ["left", 40, 37.83, "37.8 m²"],
  ["right", 56, 53.43, "53.4 m²"],
] as const;

const moved = source.replaceAll("4500", "5000").replaceAll("7500", "7000");
const body = (src: string) => src.slice(src.indexOf("wall id=shell"), src.lastIndexOf("}"));
const stacked = `plan "Partition" {
  units mm
  paper A3 landscape
  scale 1:100
  dims auto all
  level 1 { ${body(source)} }
  level 2 { ${body(moved)} }
}`;

export const partitionCases = [
  { name: "partition", src: source, sheets: [{ level: undefined, draft: "T1", rows: T1 }] },
  { name: "moved-partition", src: moved, sheets: [{ level: undefined, draft: "T2", rows: T2 }] },
  { name: "restored-partition", src: source, sheets: [{ level: undefined, draft: "T1 restored", rows: T1 }] },
  {
    name: "stacked-partition",
    src: stacked,
    sheets: [
      { level: 1, draft: "T1", rows: T1 },
      { level: 2, draft: "T2", rows: T2 },
    ],
  },
] as const;

type Sheet = (typeof partitionCases)[number]["sheets"][number];

export function jsonSheets(src: string) {
  const result = planToJson(src);
  ok(result.json, JSON.stringify(result.diagnostics));
  // Cross the wire. Level numbers belong to the page envelope, not to Plan JSON.
  return (result.pages ?? [{ level: undefined, json: result.json }]).map(({ level, json }) => ({
    level,
    json: JSON.parse(JSON.stringify(json)) as PlanJson,
  }));
}

/** Only the four straight vertices of this fixture. Polygon closure is implicit in both formats. */
function outline(vertices: { x: number; y: number }[], where: string) {
  equal(vertices.length, 4, where);
  let twice = 0;
  for (const [i, p] of vertices.entries()) {
    const q = vertices[(i + 1) % vertices.length]!;
    twice += p.x * q.y - p.y * q.x;
  }
  return Math.abs(twice) / 2e6;
}

export function checkPartition(sheet: Sheet, rooms: SceneSummary["rooms"], json: PlanJson, svg: string) {
  const page = `${sheet.draft} ${sheet.level === undefined ? "single" : `L${sheet.level}`}`;
  const shell = json.walls.find((w) => w.id === "shell");
  const divider = json.walls.find((w) => w.id === "divider");
  ok(shell?.thickness && divider?.thickness, `${page} Plan JSON wall thicknesses`);
  equal(json.units, "mm", page);
  equal(rooms.length, 2, `${page} describe rooms`);
  equal(json.rooms.length, 2, `${page} Plan JSON rooms`);
  const texts = [...svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)];
  const polygons = [...svg.matchAll(/<polygon\b([^>]*)>/g)];
  const basis = "Room areas net of walls (* room outline)";
  equal(texts.filter((m) => m[2] === basis).length, 1, `${page} SVG basis`);

  for (const [id, gross, net, stamp] of sheet.rows) {
    const key = `${page} ${id}`;
    const fact = rooms.find((r) => r.id === id);
    equal(fact?.area_m2, gross, `${key} describe outline`);
    equal(fact?.net_area_m2, net, `${key} describe net`);

    const room = json.rooms.find((r) => r.id === id);
    ok(room, `${key} Plan JSON room`);
    equal(room.area, gross, `${key} Plan JSON outline`);
    const polygon = `${key} Plan JSON floor_polygon`;
    equal(outline(room.floor_polygon ?? [], polygon), gross, polygon);
    // Plan JSON carries no net field. Reconstruct the inside faces from that wire data alone.
    const shared = id === "left" ? room.x + room.width : room.x;
    deepStrictEqual(
      divider.points,
      [
        { x: shared, y: room.y },
        { x: shared, y: room.y + room.height },
      ],
      `${key} Plan JSON divider`,
    );
    const width: number = room.width - (shell.thickness + divider.thickness) / 2;
    equal((width * (room.height - shell.thickness)) / 1e6, net, `${key} Plan JSON net`);

    const belongs = (m: RegExpMatchArray) =>
      m[1]!.includes('data-arch-kind="room"') && m[1]!.includes(`data-arch-id="${id}"`);
    const shapes = polygons.filter(belongs);
    const ink = `${key} SVG outline`;
    equal(shapes.length, 1, ink);
    const coords = /\bpoints="([^"]+)"/.exec(shapes[0]![1]!)?.[1];
    ok(coords, ink);
    const points = coords.split(" ").map((pair) => {
      const [x, y] = pair.split(",").map(Number);
      return { x: x!, y: y! };
    });
    equal(outline(points, ink), gross, ink);
    const labels = texts.filter(belongs).map((m) => m[2]);
    deepStrictEqual(labels, [id === "left" ? "Living" : "Study", stamp], `${key} SVG net stamp`);
  }
}
