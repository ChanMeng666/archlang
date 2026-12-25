/**
 * The self-authored sample table for the open-data converter (RM9.29).
 *
 * These floors are INVENTED HERE: no row is copied or derived from Swiss Dwellings, Modified
 * Swiss Dwellings or any other dataset. They only share the table's shape (the column names,
 * one WKT polygon per entity, metres, y up) so the converter can be exercised without the
 * data. `sample/floors.csv` is this function's output, committed so the CLI has something to
 * read; a test keeps the two identical.
 *
 * Each floor is authored on wall CENTRELINES in page millimetres (y down) and written the way
 * the source writes it: rooms as clear floor (inset by half a wall), walls as thick polygons,
 * openings as rectangles in the wall. The insets are plain arithmetic per floor, not the
 * converter's code run backwards, so a floor's authored centrelines are an independent answer
 * the converter's output is checked against.
 */

interface P {
  x: number;
  y: number;
}
type Tf = (p: P) => P;
const same: Tf = (p) => p;

const HEADER =
  "apartment_id,site_id,building_id,plan_id,floor_id,unit_id,area_id,unit_usage,entity_type,entity_subtype,geom,elevation,height,zoning,roomtype";

class Table {
  readonly lines: string[] = [HEADER];
  private n = 0;
  /** `rings`: outer ring first, in page millimetres; `tf` turns or mirrors the whole floor. */
  add(floor: number, type: string, subtype: string, rings: P[][], tf: Tf = same): void {
    const wkt = `POLYGON (${rings.map((r) => ringText(r, tf, floor)).join(", ")})`;
    this.raw(floor, type, subtype, wkt);
  }
  raw(floor: number, type: string, subtype: string, wkt: string): void {
    this.n++;
    this.lines.push(
      `apt${floor},1,1,${floor},${floor},${this.n},${this.n},RESIDENTIAL,${type},${subtype},"${wkt}",0.0,2.6,,`,
    );
  }
}

/** Page millimetres → source metres, y up, pushed off the origin like real site coordinates. */
function ringText(ring: P[], tf: Tf, floor: number): string {
  const pts = [...ring, ring[0]!].map((p) => {
    const q = tf(p);
    return `${num(q.x / 1000 + 12.5 + floor / 100)} ${num(-q.y / 1000 - 3.25)}`;
  });
  return `(${pts.join(", ")})`;
}
const num = (v: number): string => String(Math.round(v * 1e6) / 1e6);

const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/** A rectangle `w` long and `t` thick centred on `c`, its length along the unit direction `u`. */
function slab(c: P, u: P, w: number, t: number): P[] {
  const n = { x: -u.y, y: u.x };
  const at = (a: number, b: number): P => ({ x: c.x + u.x * a + n.x * b, y: c.y + u.y * a + n.y * b });
  return [at(-w / 2, -t / 2), at(w / 2, -t / 2), at(w / 2, t / 2), at(-w / 2, t / 2)];
}

/** A wall polygon round the centreline a→b, run on by half its thickness so corners are solid. */
function wall(a: P, b: P, t: number): P[] {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  return slab({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, u, l + t, t);
}
const X: P = { x: 1, y: 0 };
const Y: P = { x: 0, y: 1 };
const p = (x: number, y: number): P => ({ x, y });

/** Floor 1 (and its turned / mirrored copies): four rooms, 300 exterior, 150 partitions. */
function flat(t: Table, floor: number, tf: Tf): void {
  t.add(floor, "area", "LIVING_ROOM", [rect(150, 150, 4925, 3925)], tf);
  t.add(floor, "area", "BEDROOM", [rect(5075, 150, 8850, 3925)], tf);
  t.add(floor, "area", "CORRIDOR", [rect(150, 4075, 5925, 5850)], tf);
  t.add(floor, "area", "BATHROOM", [rect(6075, 4075, 8850, 5850)], tf);
  const outer = rect(0, 0, 9000, 6000);
  outer.forEach((a, i) => {
    t.add(floor, "separator", "WALL", [wall(a, outer[(i + 1) % 4]!, 300)], tf);
  });
  t.add(floor, "separator", "WALL", [wall(p(5000, 0), p(5000, 4000), 150)], tf);
  t.add(floor, "separator", "WALL", [wall(p(0, 4000), p(9000, 4000), 150)], tf);
  t.add(floor, "separator", "WALL", [wall(p(6000, 4000), p(6000, 6000), 150)], tf);
  t.add(floor, "opening", "DOOR", [slab(p(2500, 4000), X, 900, 150)], tf);
  t.add(floor, "opening", "DOOR", [slab(p(5500, 4000), X, 800, 150)], tf);
  t.add(floor, "opening", "DOOR", [slab(p(6000, 5000), Y, 800, 150)], tf);
  t.add(floor, "opening", "ENTRANCE_DOOR", [slab(p(0, 5000), Y, 1000, 300)], tf);
  t.add(floor, "opening", "WINDOW", [slab(p(2500, 0), X, 1500, 300)], tf);
  t.add(floor, "opening", "WINDOW", [slab(p(7000, 0), X, 1200, 300)], tf);
  t.add(floor, "opening", "WINDOW", [slab(p(9000, 5000), Y, 600, 300)], tf);
}

function box(t: Table, floor: number, w: number, h: number, th: number): void {
  const outer = rect(0, 0, w, h);
  outer.forEach((a, i) => {
    t.add(floor, "separator", "WALL", [wall(a, outer[(i + 1) % 4]!, th)]);
  });
}

/** The whole sample table as CSV text. Deterministic. */
export function sampleCsv(): string {
  const t = new Table();

  flat(t, 1001, same);

  // 1002: a kitchen open to the living room (no wall on their shared edge), one L-shaped room.
  t.add(1002, "area", "LIVING_ROOM", [
    [p(150, 150), p(5000, 150), p(5000, 2925), p(4925, 2925), p(4925, 5850), p(150, 5850)],
  ]);
  t.add(1002, "area", "KITCHEN", [rect(5000, 150, 7850, 2925)]);
  t.add(1002, "area", "BEDROOM", [rect(5075, 3075, 7850, 5850)]);
  box(t, 1002, 8000, 6000, 300);
  t.add(1002, "separator", "WALL", [wall(p(5000, 3000), p(8000, 3000), 150)]);
  t.add(1002, "separator", "WALL", [wall(p(5000, 3000), p(5000, 6000), 150)]);
  t.add(1002, "opening", "DOOR", [slab(p(5000, 4500), Y, 800, 150)]);
  t.add(1002, "opening", "ENTRANCE_DOOR", [slab(p(2000, 6000), X, 1000, 300)]);
  t.add(1002, "opening", "WINDOW", [slab(p(2000, 0), X, 1800, 300)]);
  t.add(1002, "opening", "WINDOW", [slab(p(6500, 0), X, 1000, 300)]);
  t.add(1002, "opening", "WINDOW", [slab(p(8000, 4500), Y, 1200, 300)]);

  // 1003: one slanted partition from (3000,0) to (5000,4000), 150 thick.
  const k = 75 / (4000 / Math.hypot(2000, 4000)); // the half-thickness measured along x
  const xl = (y: number): number => 3000 + y / 2 - k;
  const xr = (y: number): number => 3000 + y / 2 + k;
  t.add(1003, "area", "LIVING_ROOM", [[p(150, 150), p(xl(150), 150), p(xl(3850), 3850), p(150, 3850)]]);
  t.add(1003, "area", "BEDROOM", [[p(xr(150), 150), p(7850, 150), p(7850, 3850), p(xr(3850), 3850)]]);
  box(t, 1003, 8000, 4000, 300);
  t.add(1003, "separator", "WALL", [[p(xl(0), 0), p(xr(0), 0), p(xr(4000), 4000), p(xl(4000), 4000)]]);
  const su = { x: 2000 / Math.hypot(2000, 4000), y: 4000 / Math.hypot(2000, 4000) };
  t.add(1003, "opening", "DOOR", [slab(p(4000, 2000), su, 800, 150)]);
  t.add(1003, "opening", "ENTRANCE_DOOR", [slab(p(1500, 4000), X, 1000, 300)]);
  t.add(1003, "opening", "WINDOW", [slab(p(1500, 0), X, 1400, 300)]);
  t.add(1003, "opening", "WINDOW", [slab(p(8000, 2000), Y, 1400, 300)]);

  // 1004: a semicircular bay (centreline radius 1500) drawn, as the source would, in 16 chords.
  const bay = (r: number, from: number, to: number, steps: number): P[] =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
      return p(4000 + r * Math.cos(a), 1500 + r * Math.sin(a));
    });
  t.add(1004, "area", "LIVING_ROOM", [[p(150, 150), ...bay(1350, -90, 90, 16), p(150, 2850)]]);
  t.add(1004, "separator", "WALL", [wall(p(0, 0), p(4000, 0), 300)]);
  t.add(1004, "separator", "WALL", [wall(p(4000, 3000), p(0, 3000), 300)]);
  t.add(1004, "separator", "WALL", [wall(p(0, 3000), p(0, 0), 300)]);
  t.add(1004, "separator", "WALL", [[...bay(1650, -90, 90, 16), ...bay(1350, 90, -90, 16)]]);
  t.add(1004, "opening", "WINDOW", [[...bay(1650, -18, 18, 4), ...bay(1350, 18, -18, 4)]]);
  t.add(1004, "opening", "ENTRANCE_DOOR", [slab(p(1500, 3000), X, 1000, 300)]);

  // 1005: a room drawn with a hole round a free-standing column.
  t.add(1005, "area", "LIVING_ROOM", [rect(150, 150, 5850, 4850), rect(2800, 2300, 3200, 2700).reverse()]);
  t.add(1005, "separator", "COLUMN", [rect(2800, 2300, 3200, 2700)]);
  box(t, 1005, 6000, 5000, 300);
  t.add(1005, "opening", "ENTRANCE_DOOR", [slab(p(3000, 5000), X, 1000, 300)]);
  t.add(1005, "opening", "WINDOW", [slab(p(3000, 0), X, 2000, 300)]);

  // 1006: a balcony outside the living room, railed, reached by a wide door.
  t.add(1006, "area", "LIVING_ROOM", [rect(150, 150, 4850, 3850)]);
  t.add(1006, "area", "BALCONY", [rect(500, 4150, 3500, 5500)]);
  box(t, 1006, 5000, 4000, 300);
  t.add(1006, "separator", "RAILING", [slab(p(2000, 5525), X, 3050, 50)]);
  t.add(1006, "separator", "RAILING", [slab(p(475, 4825), Y, 1350, 50)]);
  t.add(1006, "separator", "RAILING", [slab(p(3525, 4825), Y, 1350, 50)]);
  t.add(1006, "opening", "DOOR", [slab(p(2000, 4000), X, 1600, 300)]);
  t.add(1006, "opening", "ENTRANCE_DOOR", [slab(p(4000, 0), X, 1000, 300)]);
  t.add(1006, "opening", "WINDOW", [slab(p(0, 2000), Y, 1200, 300)]);

  // 1007: bad rows round one good room. Each must be reported, none may stop the floor.
  t.add(1007, "area", "BEDROOM", [rect(150, 150, 3850, 3850)]);
  box(t, 1007, 4000, 4000, 300);
  t.add(1007, "area", "ROOM", [[p(5000, 0), p(7000, 2000), p(7000, 0), p(5000, 3000)]]); // a bow-tie
  t.raw(1007, "area", "KITCHEN", "POLYGON EMPTY");
  t.raw(1007, "area", "KITCHEN", "not a geometry");
  t.raw(1007, "area", "KITCHEN", "POLYGON ((1 1, 2 nan, 2 2, 1 1))");
  t.raw(1007, "separator", "WALL", "LINESTRING (0 0, 1 1)");
  t.add(1007, "area", "ROOM", [rect(100, 100, 110, 110)]); // a sliver
  t.add(1007, "opening", "DOOR", [slab(p(20000, 20000), X, 900, 150)]); // nowhere near a wall
  t.add(1007, "opening", "WINDOW", [slab(p(2000, 0), X, 100, 300)]); // too narrow
  t.add(1007, "opening", "WINDOW", [slab(p(0, 2000), Y, 1200, 300)]);
  t.add(1007, "opening", "WINDOW", [slab(p(0, 2300), Y, 1200, 300)]); // overlaps the one above
  t.add(1007, "opening", "ENTRANCE_DOOR", [slab(p(2000, 4000), X, 1000, 300)]);
  t.add(1007, "opening", "DOOR", [slab(p(4000, 250), Y, 900, 300)]); // runs past the wall's end
  t.add(1007, "feature", "TOILET", [rect(300, 300, 700, 1000)]);

  // 1008: walls cut at the doors (the door polygon fills the gap), three thicknesses.
  t.add(1008, "area", "LIVING_ROOM", [rect(175, 175, 3900, 3825)]);
  t.add(1008, "area", "BEDROOM", [rect(4100, 175, 6825, 3825)]);
  t.add(1008, "separator", "WALL", [rect(-175, -175, 7175, 175)]);
  t.add(1008, "separator", "WALL", [rect(6825, 175, 7175, 3825)]);
  t.add(1008, "separator", "WALL", [rect(-175, 3825, 1000, 4175)]);
  t.add(1008, "separator", "WALL", [rect(2000, 3825, 7175, 4175)]);
  t.add(1008, "separator", "WALL", [rect(-175, 175, 175, 3825)]);
  t.add(1008, "separator", "WALL", [rect(3900, 175, 4100, 1500)]);
  t.add(1008, "separator", "WALL", [rect(3900, 2300, 4100, 3825)]);
  t.add(1008, "opening", "DOOR", [rect(3900, 1500, 4100, 2300)]);
  t.add(1008, "opening", "ENTRANCE_DOOR", [rect(1000, 3825, 2000, 4175)]);
  t.add(1008, "opening", "WINDOW", [slab(p(2000, 0), X, 1500, 350)]);
  t.add(1008, "opening", "WINDOW", [slab(p(5500, 0), X, 1500, 350)]);

  // 1009: a shaft in the corner (structure: it shapes the walls and is not a room), an unnamed
  // `ROOM`, a subtype the table does not know, and one area written as a two-part MULTIPOLYGON.
  t.add(1009, "area", "ROOM", [rect(150, 150, 3925, 3850)]);
  t.add(1009, "area", "MEDIA_ROOM", [
    [p(4075, 150), p(6925, 150), p(6925, 925), p(7850, 925), p(7850, 3850), p(4075, 3850)],
  ]);
  t.add(1009, "area", "SHAFT", [rect(7075, 150, 7850, 775)]);
  box(t, 1009, 8000, 4000, 300);
  t.add(1009, "separator", "WALL", [wall(p(4000, 0), p(4000, 4000), 150)]);
  t.add(1009, "separator", "WALL", [wall(p(7000, 0), p(7000, 850), 150)]);
  t.add(1009, "separator", "WALL", [wall(p(7000, 850), p(8000, 850), 150)]);
  t.add(1009, "opening", "DOOR", [slab(p(4000, 2000), Y, 800, 150)]);
  t.add(1009, "opening", "ENTRANCE_DOOR", [slab(p(2000, 4000), X, 1000, 300)]);
  t.add(1009, "opening", "WINDOW", [slab(p(2000, 0), X, 1200, 300)]);
  t.add(1009, "opening", "WINDOW", [slab(p(5500, 4000), X, 1200, 300)]);
  t.raw(
    1009,
    "area",
    "STOREROOM",
    `MULTIPOLYGON ((${ringText(rect(9000, 150, 10000, 1150), same, 1009)}), (${ringText(rect(9000, 2650, 10000, 3650), same, 1009)}))`,
  );

  // 1010 and 1011: floors with nothing to convert.
  box(t, 1010, 4000, 4000, 300);
  t.add(1011, "area", "SHAFT", [rect(150, 150, 1850, 1850)]);

  // 1012 and 1013: floor 1001 turned 30° (every wall oblique) and mirrored left to right.
  const c = Math.cos(Math.PI / 6);
  const s = Math.sin(Math.PI / 6);
  flat(t, 1012, (q) => ({ x: q.x * c - q.y * s, y: q.x * s + q.y * c }));
  flat(t, 1013, (q) => ({ x: -q.x, y: q.y }));

  // 1014: one edge that faces two things. The living room's far edge has a bedroom behind a
  // 200 wall for 6 m and then an open kitchen for 4 m: the wall stops where the kitchen begins.
  t.add(1014, "area", "LIVING_ROOM", [rect(0, 3000, 10000, 7000)]);
  t.add(1014, "area", "KITCHEN", [rect(6000, 0, 10000, 3000)]);
  t.add(1014, "area", "BEDROOM", [rect(0, 0, 5800, 2800)]);
  t.add(1014, "separator", "WALL", [rect(0, 2800, 6000, 3000)]);
  t.add(1014, "separator", "WALL", [rect(5800, 0, 6000, 3000)]);

  // 1015: a short wall standing into a room, the room's outline notched round it.
  t.add(1015, "area", "ROOM", [
    [p(0, 0), p(1900, 0), p(1900, 1000), p(2050, 1000), p(2050, 0), p(4000, 0), p(4000, 4000), p(0, 4000)],
  ]);
  t.add(1015, "separator", "WALL", [rect(-200, -200, 4200, 0)]);
  t.add(1015, "separator", "WALL", [rect(-200, 4000, 4200, 4200)]);
  t.add(1015, "separator", "WALL", [rect(-200, 0, 0, 4000)]);
  t.add(1015, "separator", "WALL", [rect(4000, 0, 4200, 4000)]);
  t.add(1015, "separator", "WALL", [rect(1900, 0, 2050, 1000)]);

  // 1016: all four walls of a room written as ONE polygon, its inside the polygon's hole.
  t.add(1016, "area", "ROOM", [rect(0, 0, 4000, 4000)]);
  t.add(1016, "separator", "WALL", [rect(-200, -200, 4200, 4200), rect(0, 0, 4000, 4000)]);
  t.add(1016, "opening", "ENTRANCE_DOOR", [rect(1000, 4000, 1900, 4200)]);
  t.add(1016, "opening", "WINDOW", [rect(4000, 1500, 4200, 3000)]);

  // 1017: a corridor whose one side is a 100 wall for 4 m and then a 300 wall for 4 m.
  t.add(1017, "area", "CORRIDOR", [rect(0, 0, 8000, 1500)]);
  t.add(1017, "area", "BEDROOM", [rect(0, 1600, 3950, 5000)]);
  t.add(1017, "area", "BEDROOM", [rect(4050, 1800, 8000, 5000)]);
  t.add(1017, "separator", "WALL", [rect(0, 1500, 4000, 1600)]);
  t.add(1017, "separator", "WALL", [rect(4000, 1500, 8000, 1800)]);
  t.add(1017, "separator", "WALL", [rect(3950, 1600, 4050, 5000)]);

  // 1018: a wall across a room, butting into the outer walls at both ends, the room drawn as one
  // outline that runs straight through it.
  const outer4 = (floor: number): void => {
    t.add(floor, "separator", "WALL", [rect(-200, -200, 4200, 0)]);
    t.add(floor, "separator", "WALL", [rect(-200, 4000, 4200, 4200)]);
    t.add(floor, "separator", "WALL", [rect(-200, 0, 0, 4000)]);
    t.add(floor, "separator", "WALL", [rect(4000, 0, 4200, 4000)]);
  };
  t.add(1018, "area", "ROOM", [rect(0, 0, 4000, 4000)]);
  outer4(1018);
  t.add(1018, "separator", "WALL", [rect(1950, 0, 2050, 4000)]);

  // 1019: the same wall between two rooms that each stop 10 mm short of it.
  t.add(1019, "area", "ROOM", [rect(0, 0, 1940, 4000)]);
  t.add(1019, "area", "ROOM", [rect(2060, 0, 4000, 4000)]);
  outer4(1019);
  t.add(1019, "separator", "WALL", [rect(1950, 0, 2050, 4000)]);

  // 1020: one line of wall, 100 thick for 4 m and 300 for 4 m, the thin part running 10 mm into
  // the thick; a room above and its mirror below.
  t.add(1020, "separator", "WALL", [rect(0, -50, 4010, 50)]);
  t.add(1020, "separator", "WALL", [rect(4000, -150, 8000, 150)]);
  t.add(1020, "area", "ROOM", [[p(0, -3000), p(8000, -3000), p(8000, -150), p(4000, -150), p(4000, -50), p(0, -50)]]);
  t.add(1020, "area", "ROOM", [[p(0, 3000), p(8000, 3000), p(8000, 150), p(4000, 150), p(4000, 50), p(0, 50)]]);

  // 1021: a wall with a room behind it for 4.9 m and nothing behind it for 3.1 m, the entrance in
  // the part with nothing behind.
  t.add(1021, "area", "LIVING_ROOM", [rect(0, -3000, 8000, 0)]);
  t.add(1021, "separator", "WALL", [rect(0, 0, 8000, 200)]);
  t.add(1021, "area", "BEDROOM", [rect(0, 200, 4900, 3000)]);
  t.add(1021, "opening", "ENTRANCE_DOOR", [rect(6500, 0, 7500, 200)]);

  return `${t.lines.join("\n")}\n`;
}

/**
 * Where the sample table came from, in the form every run must be given. It is made up, and
 * says so in every file written from it.
 */
export const SAMPLE_SOURCE = {
  name: "ArchLang converter sample (fictional floors written for this repository; not open data, not from any dataset)",
  version: "3",
  reference: "dataset/convert/sample.ts",
  author: "the ArchLang repository's contributors",
  copyright: "as the repository's LICENSE file states",
  licence: "MIT, as the repository",
  licence_url: "LICENSE at the repository root",
  licence_checked: "not applicable: written here",
} as const;
