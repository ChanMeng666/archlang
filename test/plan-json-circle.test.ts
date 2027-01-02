/**
 * A circular room keeps its outline and its area through Plan JSON (RM9.989).
 *
 * The document wrote the plan's `grid` and then the room's 48-sided polygon, whose vertices are not
 * on it, so the way back snapped each vertex again. The areas expected here are worked out from the
 * rings with a shoelace of this file's own, and from the radius, never read back from the exporter.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, planFromJson, planToJson } from "../src/index.js";
import type { PlanJson, PointJson, RoomJson } from "../src/plan-json.js";

const plan = (body: string, head = "  grid 100\n") => `plan "P" {\n  units mm\n${head}${body}\n}`;
const DRUM = '  room id=drum circle at (3000,3000) radius 2000 label "Drum"';
const exported = (src: string) => {
  expect(compile(src).errors, src).toEqual([]);
  const { json, pages, dropped } = planToJson(src);
  return { json: json!, pages, dropped: (dropped ?? []).map((d) => `${d.clause}:${(d.ids ?? []).join(",")}`) };
};
const read = (json: PlanJson) => {
  const { source, diagnostics } = planFromJson(JSON.parse(JSON.stringify(json)));
  return { source, said: diagnostics.map((d) => `${d.code} ${d.message}`) };
};
const back = (json: PlanJson): string => {
  const { source, said } = read(json);
  expect(said).toEqual([]);
  expect(compile(source!).errors, source).toEqual([]);
  return source!;
};
/** The area of a ring in mm², by the shoelace formula. */
const shoelace = (ring: readonly PointJson[]): number =>
  Math.abs(
    ring.reduce((sum, p, i) => sum + p.x * ring[(i + 1) % ring.length]!.y - ring[(i + 1) % ring.length]!.x * p.y, 0),
  ) / 2;
/** How many of a ring's coordinates are off a grid, by rounding here. */
const offGrid = (ring: readonly PointJson[], grid: number): number =>
  ring.flatMap((p) => [p.x, p.y]).filter((v) => Math.abs(Math.round(v / grid) * grid - v) > 1e-9).length;
const room = (json: PlanJson, id: string): RoomJson => json.rooms.find((r) => r.id === id)!;
const facts = (src: string) => {
  const d = describe(src);
  return JSON.stringify([d.caption, d.rooms, d.totals, lint(src).map((w) => [w.code, w.message])]);
};

suite("a circle under a grid", () => {
  const src = plan(DRUM);

  it("comes back the same ring and the same area", () => {
    const { json, dropped } = exported(src);
    const ring = room(json, "drum").floor_polygon!;
    expect(ring).toHaveLength(48);
    // The case the card names: the ring is not on the grid the document writes.
    expect(offGrid(ring, 100)).toBeGreaterThan(40);
    expect(room(json, "drum").circle).toEqual({ x: 3000, y: 3000, radius: 2000 });
    expect(room(json, "drum").polygon).toEqual(ring);
    expect(dropped).toEqual([]);
    const again = back(json);
    expect(again).toContain('room id=drum circle at (3000,3000) radius 2000 label "Drum"');
    const after = planToJson(again).json!;
    expect(room(after, "drum").floor_polygon).toEqual(ring);
    expect(shoelace(room(after, "drum").floor_polygon!)).toBe(shoelace(ring));
    expect(after).toEqual(json);
    expect(compile(again).svg).toBe(compile(src).svg);
    expect(compile(again).diagnostics.map((d) => d.code)).toEqual([]);
    expect(facts(again)).toBe(facts(src));
    // The area the drawing states is the circle's own, both ways.
    expect(describe(again).totals!.floor_area_m2).toBe(Math.round(Math.PI * 4 * 100) / 100);
  });

  it("without `circle` the same document is what it was: a ring the grid moves, and says so", () => {
    const { json } = exported(src);
    const ring = room(json, "drum").floor_polygon!;
    const old: PlanJson = JSON.parse(JSON.stringify(json));
    delete room(old, "drum").circle;
    const { source, said } = read(old);
    expect(said).toEqual([]);
    expect(compile(source!).diagnostics.some((d) => d.code === "W_GRID_SNAPPED")).toBe(true);
    const moved = room(planToJson(source!).json!, "drum").floor_polygon!;
    expect(offGrid(moved, 100)).toBe(0);
    expect(shoelace(moved)).not.toBe(shoelace(ring));
  });

  it("keeps its net area inside a drum wall", () => {
    const walled = plan(
      `${DRUM}\n  wall id=w exterior thickness 200 { (1000,3000) arc (5000,3000) radius 2000 cw arc (1000,3000) radius 2000 cw }\n  door id=d on w at 25% width 900`,
    );
    const { json } = exported(walled);
    const again = back(json);
    const net = (s: string) => [describe(s).totals!.net_floor_area_m2, describe(s).rooms!.map((r) => r.net_area_m2)];
    expect(net(again)).toEqual(net(walled));
    expect(describe(again).totals).toEqual(describe(walled).totals);
    expect(compile(again).svg).toBe(compile(walled).svg);
  });

  it("a radius the grid moved is written as it stands", () => {
    const { json } = exported(plan('  room id=drum circle at (3020,2990) radius 2049 label "Drum"'));
    expect(room(json, "drum").circle).toEqual({ x: 3000, y: 3000, radius: 2000 });
    expect(compile(back(json)).svg).toBe(compile(src).svg);
  });
});

suite("a plan whose ring the grid leaves alone is written as before", () => {
  it("no grid: no `circle`, the polygon comes back as it is, and the report still names the room", () => {
    const src = plan(DRUM, "");
    const { json, dropped } = exported(src);
    expect(JSON.stringify(json)).not.toContain('"circle"');
    expect(dropped).toEqual(["circle:drum"]);
    const ring = room(json, "drum").floor_polygon!;
    const again = back(json);
    expect(again).toContain("room id=drum polygon ");
    const after = room(planToJson(again).json!, "drum").floor_polygon!;
    expect(after).toEqual(ring);
    expect(shoelace(after)).toBe(shoelace(ring));
  });

  it("a rectangle and a polygon room under a grid gain nothing", () => {
    const { json } = exported(
      plan("  room id=a at (0,0) size 4000x3000\n  room id=b polygon (4000,0) (7000,0) (7000,2000) (4000,3000)"),
    );
    expect(JSON.stringify(json)).not.toContain('"circle"');
  });
});

suite("wherever a circle is written", () => {
  it("in a loop, with an empty and a Chinese name, twice over", () => {
    const src = plan(
      [
        "  for i in 0..3 {",
        "    room circle at (3000 + i * 6000, 3000) radius 2050",
        "  }",
        '  room id=empty circle at (3000,9000) radius 1500 label ""',
        '  room id=tea circle at (9000,9000) radius 1500 label "茶室"',
      ].join("\n"),
    );
    const { json, dropped } = exported(src);
    expect(json.rooms.map((r) => r.circle?.radius)).toEqual([2100, 2100, 2100, 1500, 1500]);
    expect(dropped.filter((d) => d.startsWith("circle"))).toEqual([]);
    const again = back(json);
    expect(compile(again).svg).toBe(compile(src).svg);
    expect(describe(again).totals).toEqual(describe(src).totals);
    expect(planToJson(again).json).toEqual(json);
  });

  it("in a component placed twice, turned and mirrored, and on an upper storey", () => {
    const src = plan(
      [
        "  component pod() {",
        '    room id=r circle at (2050,2000) radius 1950 label "Pod"',
        "  }",
        "  level 0 {",
        "    place pod() as a at (0,0)",
        "    place pod() as b at (10000,0) rotate 90",
        "  }",
        "  level 1 {",
        "    place pod() as c at (0,0) mirror x",
        "    room id=own circle at (12000,2000) radius 1900",
        "  }",
      ].join("\n"),
    );
    const { pages, dropped } = exported(src);
    expect(dropped.filter((d) => d.startsWith("circle"))).toEqual([]);
    const [ground, upper] = pages!.map((p) => p.json);
    expect(ground!.components![0]!.body.rooms[0]!.circle).toEqual({ x: 2100, y: 2000, radius: 2000 });
    expect(room(upper!, "own").circle).toEqual({ x: 12000, y: 2000, radius: 1900 });
    for (const doc of [ground!, upper!]) {
      const again = back(doc);
      const after = planToJson(again).json!;
      expect(after.rooms.map((r) => r.floor_polygon)).toEqual(doc.rooms.map((r) => r.floor_polygon));
      expect(after.rooms.map((r) => r.area)).toEqual(doc.rooms.map((r) => r.area));
    }
  });
});

suite("reading a `circle`", () => {
  const { json } = exported(plan(DRUM));
  const edit = (change: (r: RoomJson) => void): PlanJson => {
    const doc: PlanJson = JSON.parse(JSON.stringify(json));
    change(room(doc, "drum"));
    return doc;
  };

  it("moves the room by its `circle`, and says so when the numbers beside it were changed instead", () => {
    const moved = read(edit((r) => Object.assign(r.circle!, { x: 5000 })));
    // The box and ring beside it are now behind: one note, naming both ways out.
    expect(moved.said).toHaveLength(1);
    expect(moved.said[0]).toContain("W_JSON_IGNORED_FIELD");
    expect(moved.said[0]).toContain("`x` 3000, `y` 1000, `width` 4000, `height` 4000");
    expect(moved.source).toContain("room id=drum circle at (5000,3000) radius 2000");
    const boxed = read(edit((r) => Object.assign(r, { x: 0 })));
    expect(boxed.said).toHaveLength(1);
    expect(boxed.said[0]).toContain("ignored because `circle` sets the room");
    expect(boxed.said[0]).toContain("edit `circle`, or remove `circle` to read the `polygon`");
    expect(boxed.source).toContain("room id=drum circle at (3000,3000) radius 2000");
    const bent = read(edit((r) => Object.assign(r.polygon![7]!, { x: 3000, y: 3000 })));
    expect(bent.said).toHaveLength(1);
    // Following the hint: without `circle` the polygon is read.
    const polygon = read(edit((r) => delete r.circle));
    expect(polygon.said).toEqual([]);
    expect(polygon.source).toContain("room id=drum polygon ");
  });

  it("a `diameter` is the room's call-out, and says so when its points were changed instead", () => {
    const { json: doc } = exported(plan(`${DRUM}\n  dim diameter drum`));
    expect(doc.dims![0]!.diameter).toBe("drum");
    const with_ = (change: (d: PlanJson) => void) => {
      const copy: PlanJson = JSON.parse(JSON.stringify(doc));
      change(copy);
      return read(copy);
    };
    expect(with_(() => {}).said).toEqual([]);
    const moved = with_((d) => Object.assign(d.dims![0]!.from, { x: 0 }));
    expect(moved.said).toHaveLength(1);
    expect(moved.said[0]).toContain("ignored because `diameter` names the circular room they measure");
    expect(moved.source).toContain("dim diameter drum");
    // Following the hint: without `diameter` the points are drawn as they are.
    const points = with_((d) => {
      Object.assign(d.dims![0]!.from, { x: 0 });
      delete d.dims![0]!.diameter;
    });
    expect(points.said).toEqual([]);
    expect(points.source).toContain("dim (0,3000)->(5000,3000)");
    // A room that is no circle here: the points, as an old reader would draw them.
    const gone = with_((d) => delete room(d, "drum").circle);
    expect(gone.said).toEqual([]);
    expect(gone.source).not.toContain("dim diameter");
    const { source, diagnostics } = planFromJson(
      JSON.parse(JSON.stringify({ ...doc, dims: [{ ...doc.dims![0]!, diameter: "a b { }" }] })),
    );
    expect(source).toBeUndefined();
    expect(diagnostics[0]!.message).toContain("/dims/0/diameter");
  });

  // Second review: `dim diameter <room>` is all the link writes back, so a call-out with more stays points.
  // Closing read: a text that is the figure the circle gives is the call-out `dims auto` draws, one
  // drawing with it. As points it came back beside the automatic one: two figures, nothing reported.
  it("a `dim diameter` whose text is the derived figure is named, and drawn once both ways", () => {
    const figures = (svg: string): number => svg.split(">φ4000<").length - 1;
    const src = plan(`${DRUM}\n  dim diameter drum text "φ4000"`, "  grid 100\n  dims auto overall\n");
    const { json: doc, dropped } = exported(src);
    expect(dropped).toEqual([]);
    expect(doc.dims![0]).toMatchObject({ offset: 0, text: "φ4000", diameter: "drum" });
    const { source, said } = read(doc);
    expect(said).toEqual([]);
    expect(source).toContain("dim diameter drum");
    expect([figures(compile(src).svg), figures(compile(source!).svg)]).toEqual([1, 1]);
    expect(compile(source!).svg).toBe(compile(src).svg);
    // Where the sheet prints the figure otherwise, the written text is not what the statement alone gives.
    const comma = plan(
      '  room id=c circle at (3000,3000) radius 2000.5\n  dim diameter c text "φ4001"',
      '  sheet text { decimal "," }\n  grid 100\n',
    );
    expect(compile(comma).errors).toEqual([]);
    const other = exported(comma).json.dims![0]!;
    expect(other.text).toBe("φ4001");
    expect(other.diameter).toBeUndefined();
  });

  it("an `offset` set beside `diameter` is reported, not dropped in silence", () => {
    const { json: doc } = exported(plan(`${DRUM}\n  dim diameter drum`));
    const copy: PlanJson = JSON.parse(JSON.stringify(doc));
    copy.dims![0]!.offset = 500;
    const { source, said } = read(copy);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("`from`, `to`, `offset` and `text` ignored because `diameter` names");
    expect(said[0]).toContain("offset 500");
    expect(said[0]).toContain("remove `diameter` to draw the points, the offset and the text as they are");
    expect(source).toContain("dim diameter drum");
    // Following the hint.
    delete copy.dims![0]!.diameter;
    const points = read(copy);
    expect(points.said).toEqual([]);
    expect(points.source).toContain("offset 500");
  });

  it.each([
    ["offset 500", { offset: 500, text: "φ4000" }],
    ['text "Hall"', { offset: 0, text: "Hall" }],
    ['offset 500 text "Hall"', { offset: 500, text: "Hall" }],
  ])("a `dim diameter` with `%s` keeps it, as its points", (tail, want) => {
    const src = plan(`${DRUM}\n  dim diameter drum ${tail}`, "  grid 100\n  dims auto overall\n");
    const { json: doc, dropped } = exported(src);
    expect(dropped).toEqual([]);
    expect(doc.dims![0]).toMatchObject(want);
    expect(doc.dims![0]!.diameter).toBeUndefined();
    const { source, said } = read(doc);
    expect(said).toEqual([]);
    expect(source).not.toContain("dim diameter");
    const again = planToJson(source!).json!.dims![0]!;
    expect([again.offset, again.text]).toEqual([want.offset, want.text]);
    expect(compile(source!).svg).toBe(compile(src).svg);
  });

  it("reads a `circle` alone, as a hand would write it", () => {
    const { source, said } = read({
      version: 1,
      plan: "P",
      units: "mm",
      rooms: [{ id: "r", room_type: "LivingRoom", circle: { x: 0, y: 0, radius: 1500 } } as unknown as RoomJson],
      walls: [],
      openings: [],
      furniture: [],
    });
    expect(said).toEqual([]);
    expect(source).toContain("room id=r circle at (0,0) radius 1500");
    expect(compile(source!).errors).toEqual([]);
  });

  it("refuses one that is no circle", () => {
    for (const [circle, path] of [
      [{ x: 0, y: 0, radius: 0 }, "/rooms/0/circle/radius"],
      [{ x: 0, y: 0, radius: -5 }, "/rooms/0/circle/radius"],
      [{ x: "0", y: 0, radius: 5 }, "/rooms/0/circle/x"],
      [{ x: 0, y: 0, radius: 5, r: 5 }, "/rooms/0/circle/r"],
      [[0, 0, 5], "/rooms/0/circle"],
    ] as const) {
      const { source, diagnostics } = planFromJson(edit((r) => Object.assign(r, { circle })));
      expect(source, path).toBeUndefined();
      expect(diagnostics.map((d) => d.code)).toEqual(["E_JSON_SCHEMA"]);
      expect(diagnostics[0]!.message).toContain(`plan JSON ${path}`);
    }
  });
});
