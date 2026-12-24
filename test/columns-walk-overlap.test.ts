/**
 * A `column` in the walk and under a piece of furniture (card RM9.469), the two items that move pinned
 * digests. Its other two checks are in `test/columns-other-checks.test.ts`.
 */

import { describe, expect, it } from "vitest";
import { walkSolids } from "../src/analyze/column-parts.js";
import { resolvePlan } from "../src/analyze.js";
import { compile, describe as describePlan, lint, repair } from "../src/index.js";
import type { RColumn, RDoor, RFurniture, ROpening, RRoom } from "../src/ir.js";

const PATH = "W_PATH_TOO_NARROW";
const OVERLAP = "W_FURNITURE_OVERLAP";
const plan = (body: string) => `plan "Columns" { units mm
  grid 1
  ${body}
}`;
const messages = (src: string, code: string) =>
  lint(src)
    .filter((d) => d.code === code)
    .map((d) => d.message);
const hints = (src: string, code: string) =>
  lint(src)
    .filter((d) => d.code === code)
    .flatMap((d) => d.hints ?? []);

const storey = (src: string) => {
  const { ir } = resolvePlan(src);
  const of = <T>(kind: string) => ir!.elements.filter((e) => e.kind === kind) as unknown as T[];
  return {
    walls: ir!.walls,
    rooms: of<RRoom>("room"),
    doors: of<RDoor>("door"),
    openings: of<ROpening>("opening"),
    columns: of<RColumn>("column"),
    furniture: of<RFurniture>("furniture"),
  };
};

describe("the walk and a column", () => {
  // A 1500 mm passage from the front room to the back one. `gap` is what a column leaves of it.
  const passage = (body: string) =>
    plan(`wall id=s exterior thickness 200 { (0,0) (3000,0) (3000,9000) (0,9000) close }
    room id=a at (0,0) size 3000x9000 label "Hall" uses hall
    room id=b at (3000,0) size 3000x3000 label "Study" uses office
    wall id=t exterior thickness 200 { (3000,0) (6000,0) (6000,3000) (3000,3000) }
    door id=front at (1500,9000) width 1000 wall s
    door id=in at (3000,1500) width 900 wall s
    ${body}`);

  it("goes round a column that leaves room and reports a row that leaves too little", () => {
    expect(messages(passage(""), PATH)).toEqual([]);
    expect(messages(passage("column at (1350,5000) size 300x300"), PATH)).toEqual([]);
    const row = "column at (100,5000) size 1150x300\ncolumn at (1750,5000) size 1150x300";
    expect(messages(passage(row), PATH).join()).toMatch(/squeezes to \d+ mm and stops there/);
    expect(describePlan(passage(row)).circulation!.blocked).toHaveLength(1);
  });

  it("says columns when there is no furniture, and offers no move for one", () => {
    const shut = passage("column at (100,5000) size 2800x300");
    expect(messages(shut, PATH).join()).toContain("is blocked: columns and their clearances leave no gap at all");
    expect(hints(shut, PATH).join()).toContain(
      "Or lead the route clear of the columns so 700 mm of clear width survives.",
    );
    expect(hints(shut, PATH).join()).not.toContain("furniture");
    const both = `${shut.slice(0, -1)} furniture sofa at (200,300) size 900x900 }`;
    expect(messages(both, PATH).join()).toContain("furniture or columns, with their clearances, leave no gap at all");
  });

  it("measures a column as it measures a piece of furniture of its size", () => {
    const at = "at (1000,5000) size 1150x300";
    const walk = (body: string) => describePlan(passage(body)).circulation;
    expect(walk(`column ${at}`)).toEqual(walk(`furniture cabinet ${at}`));
    expect(walk(`column ${at}`)).not.toEqual(walk(""));
  });

  it("is not narrowed by columns inside the walls, where the walls do not narrow it", () => {
    const flush =
      "column at (-100,5000) size 200x400\ncolumn at (2900,1950) size 200x300\ncolumn at (2900,750) size 200x300";
    expect(describePlan(passage(flush)).circulation).toEqual(describePlan(passage("")).circulation);
  });

  it("draws the overlay on the same floor", () => {
    const svg = (body: string) =>
      compile(passage(body), { overlays: ["circulation"] }).svg!.length - compile(passage(body)).svg!.length;
    expect(svg("column at (100,5000) size 2800x300")).toBeLessThan(svg(""));
  });

  it("hands back the furniture list itself when no column stands on the floor", () => {
    const s = storey(passage("furniture chair at (500,500) size 500x500\ncolumn at (-100,5000) size 200x400"));
    expect(walkSolids(s.furniture, s.columns, s).solids).toBe(s.furniture);
    expect(walkSolids(s.furniture, [], s).solids).toBe(s.furniture);
  });
});

describe("a piece drawn into a column", () => {
  const room = (body: string) =>
    plan(`wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000 label "Office"
    column id=c at (2000,1000) size 400x400\n${body}`);

  it("is quiet at contact and warns 1 mm in, on each side", () => {
    for (const [x, y, dx, dy] of [
      [1200, 1000, 1, 0],
      [2400, 1000, -1, 0],
      [2000, 200, 0, 1],
      [2000, 1400, 0, -1],
    ] as const) {
      const at = (k: number) => room(`furniture desk at (${x + dx * k},${y + dy * k}) size 800x800`);
      expect(messages(at(0), OVERLAP)).toEqual([]);
      expect(messages(at(1), OVERLAP)).toHaveLength(1);
    }
  });

  it("says by how much, and the move it names clears it", () => {
    const src = room("furniture desk at (1250,1000) size 800x800");
    expect(messages(src, OVERLAP)).toEqual(['Furniture "desk" overlaps a column by 50x400 mm.']);
    expect(hints(src, OVERLAP)).toEqual([
      'Move it 50 mm or more along the x axis off column "c", or make it smaller: whether a column can move is not in the plan.',
    ]);
    expect(messages(src.replace("(1250,1000)", "(1200,1000)"), OVERLAP)).toEqual([]);
  });

  it("lets a rug lie round a column and nothing else, whatever height it hangs at", () => {
    expect(messages(room("furniture rug at (1500,500) size 2000x1400"), OVERLAP)).toEqual([]);
    expect(messages(room("furniture wall_cabinet at (1900,900) size 800x400"), OVERLAP)).toHaveLength(1);
  });

  it("is never made by repair", () => {
    // The sofa overlaps the desk; the short way off it leads into the column.
    const src = room("furniture desk at (500,1000) size 800x400\nfurniture sofa at (1200,1000) size 790x400");
    const after = repair(src);
    expect(messages(after.source, OVERLAP).filter((m) => m.includes("column"))).toEqual([]);
  });
});
