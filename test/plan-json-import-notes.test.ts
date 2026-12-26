/** RM3.1 second half (ruling RM-D6): `W_JSON_RENAMED_ID` (backlog U.7) and `W_JSON_SWING_CONFLICT` (PS0.20), the two things reading a Plan JSON document settles and says. */

import { describe, expect, it } from "vitest";
import { compile, planFromJson, planJsonToArch, type PlanJson, planToJson } from "../src/index.js";
import { sourceFromJson } from "../src/cli/io.js";

const doc = (rows: Record<string, unknown>): Record<string, unknown> => ({
  version: 1,
  plan: "p",
  units: "mm",
  rooms: [],
  walls: [],
  openings: [],
  furniture: [],
  ...rows,
});
const room = (id: string, x: number, more: Record<string, unknown> = {}): Record<string, unknown> => ({
  id,
  x,
  y: 0,
  width: 3000,
  height: 3000,
  ...more,
});
const warnings = (j: unknown, code: string): string[] =>
  planJsonToArch(j)
    .diagnostics.filter((d) => d.code === code)
    .map((d) => d.message);
const errors = (source: string): string[] =>
  compile(source)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code ?? "");

describe("W_JSON_RENAMED_ID: an id declared by two rows", () => {
  /** The minimal fixture (backlog U.7): a recogniser names two bedrooms by their type. */
  const TWO_MASTERS = doc({
    rooms: [room("MasterRoom", 0, { room_type: "MasterRoom" }), room("MasterRoom", 3000, { room_type: "MasterRoom" })],
  });

  it("renames the second row with a numeric suffix, and one warning lists it", () => {
    const r = planJsonToArch(TWO_MASTERS);
    expect(r.diagnostics.map((d) => [d.code, d.severity])).toEqual([["W_JSON_RENAMED_ID", "warning"]]);
    expect(r.diagnostics[0]!.message).toBe(
      'plan JSON: 1 id is declared by more than one row, and a plan declares an id once, so the other row was renamed: /rooms/1/id "MasterRoom" is now "MasterRoom_2". A reference to such an id (a door\'s `relation`, a fixture\'s `room`) still means the row that keeps it: the first room that declares it, else the first row.',
    );
    expect(r.source).toContain("  room id=MasterRoom at (0,0) size 3000x3000 uses bedroom\n");
    expect(r.source).toContain("  room id=MasterRoom_2 at (3000,0) size 3000x3000 uses bedroom\n");
    // The plan compiles; without the rename it is the parser's `E_DUP_ID`.
    expect(errors(r.source!)).toEqual([]);
    expect(errors(r.source!.replace("MasterRoom_2", "MasterRoom"))).toEqual(["E_DUP_ID"]);
  });

  it("does not change the document it was given, and a document with no repeat says nothing", () => {
    const before = JSON.stringify(TWO_MASTERS);
    planJsonToArch(TWO_MASTERS);
    expect(JSON.stringify(TWO_MASTERS)).toBe(before);
    expect(planJsonToArch(doc({ rooms: [room("a", 0), room("b", 3000)] })).diagnostics).toEqual([]);
    // A document may leave a row array out altogether.
    expect(planJsonToArch({ rooms: [room("a", 0), room("a", 3000)] }).diagnostics.map((d) => d.code)).toEqual([
      "W_JSON_RENAMED_ID",
    ]);
    // Rows with no id, or the empty one, declare nothing.
    expect(
      planJsonToArch(doc({ rooms: [room("", 0), room("", 3000), { x: 6000, y: 0, width: 1, height: 1 }] })).diagnostics,
    ).toEqual([]);
  });

  it("takes the first free name: never one another row declares, here or later", () => {
    const r = planJsonToArch(
      doc({
        rooms: [
          room("a", 0),
          room("a", 3000),
          room("a_2", 6000),
          room("a", 9000),
          room("a_3", 12000),
          room("a", 15000),
        ],
      }),
    );
    expect(r.source!.match(/room id=(\w+)/g)).toEqual([
      "room id=a",
      "room id=a_4",
      "room id=a_2",
      "room id=a_5",
      "room id=a_3",
      "room id=a_6",
    ]);
    expect(errors(r.source!)).toEqual([]);
    expect(warnings(doc({ rooms: [room("a", 0), room("a", 3000)] }), "W_JSON_RENAMED_ID")).toHaveLength(1);
  });

  it("ids are one namespace across kinds, and the first room keeps a contested id", () => {
    // A wall, a room, a fixture and a column all named `k`: the room keeps it, the rest follow in
    // the order the source is written.
    const j = doc({
      walls: [
        {
          id: "k",
          category: "exterior",
          thickness: 200,
          points: [
            { x: 0, y: 0 },
            { x: 6000, y: 0 },
          ],
        },
      ],
      rooms: [room("k", 0), room("b", 3000)],
      furniture: [{ id: "k", category: "bed", x: 200, y: 200, width: 1000, height: 2000 }],
      columns: [{ id: "k", x: 5000, y: 2000, width: 300, height: 300 }],
    });
    const r = planJsonToArch(j);
    expect(r.diagnostics.map((d) => d.code)).toEqual(["W_JSON_RENAMED_ID"]);
    expect(r.diagnostics[0]!.message).toContain(
      '3 ids are declared by more than one row, and a plan declares an id once, so each other row was renamed: /walls/0/id "k" is now "k_2"; /furniture/0/id "k" is now "k_3"; /columns/0/id "k" is now "k_4".',
    );
    expect(errors(r.source!)).toEqual([]);
    // Where no room declares the id, the first row keeps it.
    const none = planJsonToArch({ ...j, rooms: [room("b", 3000)] });
    expect(none.diagnostics[0]!.message).toContain(
      'renamed: /furniture/0/id "k" is now "k_2"; /columns/0/id "k" is now "k_3".',
    );
  });

  it("a room that shares its id with a wall or an `open` clause is still what a reference means", () => {
    // Found in review: with the wall keeping `a`, `in a centered` named a room that was now `a_2`.
    const wall = {
      id: "a",
      category: "exterior",
      thickness: 200,
      points: [
        { x: 0, y: -3000 },
        { x: 6000, y: -3000 },
      ],
    };
    const bed = { id: "f", category: "bed", room: "a", centered: true, width: 1000, height: 2000 };
    const one = planJsonToArch(doc({ walls: [wall], rooms: [room("a", 0)], furniture: [bed] }));
    expect(one.diagnostics[0]!.message).toContain('renamed: /walls/0/id "a" is now "a_2".');
    expect(one.source).toContain("in a centered");
    expect(errors(one.source!)).toEqual([]);
    const two = planJsonToArch(
      doc({
        walls_from_rooms: { exterior: 200, partition: 100, open: [{ id: "a", between: ["a", "b"] }] },
        rooms: [room("a", 0), room("b", 3000)],
      }),
    );
    expect(two.diagnostics[0]!.message).toContain('renamed: /walls_from_rooms/open/0/id "a" is now "a_2".');
    expect(two.source).toContain("open id=a_2 between a and b");
    expect(errors(two.source!)).toEqual([]);
  });

  it("a reference still means the first row, which keeps its id", () => {
    const j = doc({
      rooms: [room("bed", 0), room("bed", 3000)],
      furniture: [{ id: "b", category: "bed", room: "bed", centered: true, width: 1000, height: 2000 }],
    });
    const r = planJsonToArch(j);
    expect(r.source).toContain("in bed centered");
    const placed = planToJson(r.source!).json!.furniture[0]!;
    expect([placed.x, placed.y]).toEqual([1000, 500]);
  });

  it("a reference to a renamed wall follows it, where no other wall keeps the id", () => {
    // Found in review: the room kept `k`, the wall became `k_2`, and `on k` named no wall.
    const wall = {
      id: "k",
      category: "exterior",
      thickness: 200,
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: 4000, y: 0 },
        { x: 4000, y: 3000 },
        { x: 0, y: 3000 },
      ],
    };
    const k = { id: "k", x: 0, y: 0, width: 4000, height: 3000 };
    const j = doc({
      walls: [wall],
      rooms: [k],
      openings: [
        { kind: "door", id: "d", on: { wall: "k", at: "1000" }, width: 900 },
        { kind: "window", id: "n", x: 2500, y: 0, width: 900, wall: "k" },
      ],
      furniture: [
        { id: "f", category: "bed", against_wall: "k", segment_select: "south", room: "k", width: 1400, height: 2000 },
        { id: "g", category: "table", room: "k", centered: true, width: 800, height: 800 },
      ],
    });
    const before = JSON.stringify(j);
    const r = planJsonToArch(j);
    expect(JSON.stringify(j)).toBe(before);
    expect(r.source).toContain("wall id=k_2 exterior");
    expect(r.source).toContain("door id=d on k_2 at 1000 width 900");
    expect(r.source).toContain("window id=n at (2500,0) width 900 wall k_2");
    expect(r.source).toContain("against wall k_2");
    // A room reference is not a wall's: it still means the room.
    expect(r.source).toContain("in k centered");
    expect(errors(r.source!)).toEqual([]);
    expect(r.diagnostics.map((d) => d.message)).toEqual([
      'plan JSON: 1 id is declared by more than one row, and a plan declares an id once, so the other row was renamed: /walls/0/id "k" is now "k_2". A reference that names a room (a door\'s `relation`, a fixture\'s `room`) still means the room that keeps the id. One that names a wall (`wall`, `on.wall`, `against_wall`) was rewritten to follow a renamed wall: /openings/0/on/wall, /openings/1/wall, /furniture/0/against_wall.',
    ]);
    // Two walls `k` and no room: the first keeps the id, so every reference still means it.
    const two = planJsonToArch(
      doc({
        ...j,
        walls: [wall, { ...wall, points: wall.points.map((q) => ({ x: q.x + 9000, y: q.y })) }],
        rooms: [{ ...k, id: "r" }],
        furniture: [],
      }),
    );
    expect(two.source).toContain("door id=d on k at 1000 width 900");
    expect(two.diagnostics[0]!.message).toBe(
      'plan JSON: 1 id is declared by more than one row, and a plan declares an id once, so the other row was renamed: /walls/1/id "k" is now "k_2". A reference to such an id (a door\'s `relation`, a fixture\'s `room`) still means the row that keeps it: the first room that declares it, else the first row.',
    );
    expect(errors(two.source!)).toEqual([]);
    // A category word is no id: `wall: "exterior"` is left alone though a wall is renamed.
    const cat = planJsonToArch(
      doc({
        walls: [{ ...wall, id: "exterior" }],
        rooms: [{ ...k, id: "exterior" }],
        openings: [{ kind: "window", x: 2500, y: 0, width: 900, wall: "exterior" }],
      }),
    );
    expect(cat.source).toContain("wall id=exterior_2 exterior");
    expect(cat.source).toContain("width 900 wall exterior\n");
    expect(cat.diagnostics[0]!.message).not.toContain("was rewritten");
    expect(errors(cat.source!)).toEqual([]);
  });

  it("a reference from the root into a component's body follows a wall renamed there", () => {
    const wall = {
      id: "k",
      category: "exterior",
      thickness: 200,
      points: [
        { x: 0, y: 0 },
        { x: 4000, y: 0 },
      ],
    };
    const body = {
      walls: [wall],
      rooms: [{ id: "k", x: 0, y: 0, width: 4000, height: 3000 }],
      openings: [],
      furniture: [],
    };
    const j = doc({
      components: [{ name: "unit", body }],
      instances: [
        { name: "x", component: "unit", at: { x: 0, y: 0 } },
        { name: "y", component: "unit", at: { x: 9000, y: 0 } },
      ],
      openings: [
        { kind: "door", id: "d", on: { wall: "x.k", at: "1000" }, width: 900 },
        { kind: "window", id: "n", x: 11000, y: 0, width: 900, wall: "y.k" },
      ],
      furniture: [{ id: "f", category: "bed", against_wall: "x.k", room: "x.k", width: 1400, height: 2000 }],
    });
    const r = planJsonToArch(j);
    expect(r.source).toContain("wall id=k_2 exterior");
    expect(r.source).toContain("door id=d on x.k_2 at 1000 width 900");
    expect(r.source).toContain("width 900 wall y.k_2");
    expect(r.source).toContain("against wall x.k_2");
    expect(r.diagnostics[0]!.message).toContain(
      "was rewritten to follow a renamed wall: /openings/0/on/wall, /openings/1/wall, /furniture/0/against_wall.",
    );
    expect(errors(r.source!)).toEqual([]);
  });

  it("a new name is never one the plan gives a row with no id", () => {
    // Found in review: the unnamed room is `room_2` to the plan, so the third could not be.
    const r = planJsonToArch(
      doc({ rooms: [room("room", 0), { x: 3000, y: 0, width: 3000, height: 3000 }, room("room", 6000)] }),
    );
    expect(r.source!.match(/room( id=\w+)? at/g)).toEqual(["room id=room at", "room at", "room id=room_3 at"]);
    expect(errors(r.source!)).toEqual([]);
    // The same for the other kinds' own numbering: a bed with no id is `bed_1`, a door `door_1`.
    const mixed = planJsonToArch(
      doc({
        rooms: [
          room("bed", 0),
          room("bed", 3000),
          room("door", 6000),
          room("door", 9000),
          room("dim", 12000),
          room("dim", 15000),
        ],
        furniture: [
          { category: "bed", x: 200, y: 200, width: 1000, height: 2000 },
          { category: "bed", x: 3200, y: 200, width: 1000, height: 2000 },
        ],
        openings: [
          { kind: "window", x: 1000, y: 0, width: 600 },
          { kind: "door", x: 4000, y: 0, width: 800 },
          { kind: "door", x: 7000, y: 0, width: 800 },
        ],
        dims: [
          { from: { x: 0, y: -500 }, to: { x: 3000, y: -500 } },
          { from: { x: 0, y: -900 }, to: { x: 6000, y: -900 } },
        ],
      }),
    );
    expect(mixed.source!.match(/room id=\w+/g)).toEqual([
      "room id=bed",
      "room id=bed_3",
      "room id=door",
      "room id=door_3",
      "room id=dim",
      "room id=dim_3",
    ]);
    expect(errors(mixed.source!)).toEqual([]);
  });

  it("each component body is a frame of its own, and a flattened row is not read", () => {
    const body = { rooms: [room("r", 0), room("r", 3000)], walls: [], openings: [], furniture: [] };
    const j = doc({
      // The root declares `r` once; the body twice. The flattened rows are regenerated, never renamed.
      rooms: [room("r", 20000), { ...room("u.r", 0), instance: "u" }, { ...room("u.r", 3000), instance: "u" }],
      components: [{ name: "unit", body }],
      instances: [{ name: "u", component: "unit", at: { x: 0, y: 0 } }],
    });
    const r = planJsonToArch(j);
    expect(r.diagnostics.map((d) => d.code)).toEqual(["W_JSON_RENAMED_ID"]);
    expect(r.diagnostics[0]!.message).toContain('/components/0/body/rooms/1/id "r" is now "r_2"');
    expect(r.diagnostics[0]!.message).not.toContain("renamed: /rooms/");
    expect(errors(r.source!)).toEqual([]);
  });

  it("lists twelve renames and counts the rest", () => {
    const r = planJsonToArch(doc({ rooms: Array.from({ length: 20 }, (_, i) => room("a", i * 3000)) }));
    const [note] = r.diagnostics;
    expect(r.diagnostics).toHaveLength(1);
    expect(note!.message).toContain("19 ids are declared by more than one row");
    expect(note!.message.match(/ is now /g)).toHaveLength(12);
    expect(note!.message).toContain('"a_13", and 7 more.');
    expect(errors(r.source!)).toEqual([]);
  });

  it("is linear in the rows: five thousand repeats of one id", () => {
    const r = planJsonToArch(
      doc({
        columns: Array.from({ length: 5000 }, (_, i) => ({ id: "c", x: i * 400, y: 0, width: 300, height: 300 })),
      }),
    );
    expect(r.diagnostics.map((d) => d.code)).toEqual(["W_JSON_RENAMED_ID"]);
    expect(r.source).toContain("column id=c_5000 at (1999600,0)");
  }, 30_000);

  it("reaches `compile --from-json` as a note, beside the source", () => {
    const conv = sourceFromJson(JSON.stringify(TWO_MASTERS));
    if ("error" in conv) throw new Error("refused");
    expect(conv.notes.map((d) => d.code)).toEqual(["W_JSON_RENAMED_ID"]);
    expect(planFromJson(TWO_MASTERS).ast).toBeDefined();
  });

  it("a keep that names the renamed wall follows it; one that reads a room, or a wall that kept its id, does not", () => {
    const wall = (id: string, x: number) => ({
      id,
      category: "partition",
      thickness: 100,
      points: [
        { x, y: 0 },
        { x, y: 3000 },
      ],
    });
    const read = (rows: Record<string, unknown>) => {
      const r = planJsonToArch(doc(rows));
      return {
        keeps: r.source!.match(/keep .*/g),
        errors: errors(r.source!),
        say: r.diagnostics.map((d) => d.message),
      };
    };
    const byRoom = read({
      rooms: [room("a", 0)],
      walls: [wall("a", 4000), wall("b", 5000)],
      keeps: [
        { form: "fixed", targets: ["a"], mm: 4000 },
        { form: "align", targets: ["a.right", "a segment 0"] },
        { form: "offset", targets: ["b", "a"], mm: 1000 },
        { form: "min clear", targets: ["a"], mm: 100 },
      ],
    });
    expect(byRoom.keeps).toEqual([
      "keep fixed a_2 at 4000",
      "keep align a.right a_2 segment 0",
      "keep offset b from a_2 1000",
      "keep min clear a 100",
    ]);
    expect(byRoom.errors).toEqual([]);
    expect(byRoom.say[0]).toContain("/keeps/0/targets/0, /keeps/1/targets/1, /keeps/2/targets/1.");
    // Of a wall and a piece the wall is read first, and keeps the id: a target still means it.
    const piece = { id: "a", category: "chair", x: 100, y: 100, width: 500, height: 500 };
    const byWall = read({
      rooms: [room("r", 0)],
      walls: [wall("a", 4000), wall("b", 5000)],
      furniture: [piece],
      keeps: [{ form: "offset", targets: ["a", "b"], mm: 1000 }],
    });
    expect(byWall.keeps).toEqual(["keep offset a from b 1000"]);
    expect(byWall.say[0]).toContain('/furniture/0/id "a" is now "a_2"');
  });

  it("`u.left` in a keep is the left edge of a room `u`, also when the instance `u` has a renamed wall `left`", () => {
    const wall = {
      id: "left",
      category: "partition",
      thickness: 100,
      points: [
        { x: 0, y: 0 },
        { x: 0, y: 3000 },
      ],
    };
    const r = planJsonToArch(
      doc({
        rooms: [room("u", 20000)],
        components: [
          {
            name: "c",
            body: {
              walls: [wall, { ...wall, id: "k" }],
              rooms: [room("left", 0), room("k", 3000)],
              openings: [],
              furniture: [],
            },
          },
        ],
        instances: [{ name: "u", component: "c", at: { x: 0, y: 0 } }],
        keeps: [
          { form: "fixed", targets: ["u.left"], mm: 20000 },
          { form: "fixed", targets: ["u.k"], mm: 0 },
        ],
      }),
    );
    expect(r.source!.match(/keep .*/g)).toEqual(["keep fixed u.left at 20000", "keep fixed u.k_2 at 0"]);
    expect(errors(r.source!)).toEqual([]);
  });
});

describe("W_JSON_SWING_CONFLICT: `swing` beside a `swing_building` that resolves the other way", () => {
  /** A room with a door in its top wall and one in its bottom wall, each written by the building. */
  const SOURCE = `plan "p" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000
  door id=d at (2000,0) width 900 wall w swing inward
  door id=e at (2000,3000) width 900 wall w swing outward
}
`;
  const exported = (): PlanJson => JSON.parse(JSON.stringify(planToJson(SOURCE).json)) as PlanJson;

  it("the export carries both keys, they agree, and nothing is said", () => {
    const j = exported();
    expect(j.openings.map((o) => [o.id, o.swing, o.swing_building])).toEqual([
      ["d", "in", "inward"],
      ["e", "out", "outward"],
    ]);
    expect(planJsonToArch(j).diagnostics).toEqual([]);
  });

  it("an edited `swing` is not read, and the warning says which side is drawn", () => {
    const j = exported();
    j.openings[0]!.swing = "out";
    const r = planJsonToArch(j);
    expect(r.diagnostics.map((d) => [d.code, d.severity])).toEqual([["W_JSON_SWING_CONFLICT", "warning"]]);
    expect(r.diagnostics[0]!.message).toBe(
      'plan JSON: a door carries a `swing` that is not the side its `swing_building` resolves to. `swing_building` is the one read, so the door is drawn on that side and `swing` is ignored: /openings/0 says `swing: "out"` and `swing_building: "inward"`, which is `in` on its wall.',
    );
    // What it says is what is drawn: the source is the unedited plan's, door for door.
    expect(r.source).toBe(planJsonToArch(exported()).source);
    expect(planToJson(r.source!).json!.openings[0]!.swing).toBe("in");
  });

  it("following either remedy silences it", () => {
    const dropBuilding = exported();
    dropBuilding.openings[0]!.swing = "out";
    delete dropBuilding.openings[0]!.swing_building;
    const a = planJsonToArch(dropBuilding);
    expect(a.diagnostics).toEqual([]);
    expect(planToJson(a.source!).json!.openings[0]!.swing).toBe("out");
    const dropSwing = exported();
    delete dropSwing.openings[0]!.swing;
    expect(planJsonToArch(dropSwing).diagnostics).toEqual([]);
  });

  it("names every such door, by path, and no door that agrees or carries one key", () => {
    const j = exported();
    j.openings[0]!.swing = "out";
    j.openings[1]!.swing = "in";
    j.openings.push({ kind: "door", id: "g", x: 0, y: 1500, width: 800, wall: "exterior", swing: "out" });
    j.openings.push({ kind: "window", id: "n", x: 4000, y: 1500, width: 800, wall: "exterior" });
    const [note] = warnings(j, "W_JSON_SWING_CONFLICT");
    expect(note).toContain("2 doors carry a `swing` that is not the side their `swing_building` resolves to.");
    expect(note).toContain(
      '/openings/0 says `swing: "out"` and `swing_building: "inward"`, which is `in` on its wall; ',
    );
    expect(note).toContain(
      '/openings/1 says `swing: "in"` and `swing_building: "outward"`, which is `out` on its wall.',
    );
    expect(note).not.toContain("/openings/2");
  });

  it("reads a door of a component body in the body's own frame, whatever its `place` does", () => {
    const placed = `plan "p" {
  units mm
  component unit() {
    wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
    room id=r at (0,0) size 4000x3000
    door id=d at (2000,0) width 900 wall w swing inward
  }
  place unit() as u at (0,0) rotate 90 mirror x
}
`;
    const j = JSON.parse(JSON.stringify(planToJson(placed).json)) as PlanJson;
    expect(planJsonToArch(j).diagnostics).toEqual([]);
    const door = j.components![0]!.body.openings[0]!;
    expect([door.swing, door.swing_building]).toEqual(["in", "inward"]);
    door.swing = "out";
    // The flattened row is not read, so editing it says nothing; the body's row is.
    expect(warnings(j, "W_JSON_SWING_CONFLICT")).toEqual([
      'plan JSON: a door carries a `swing` that is not the side its `swing_building` resolves to. `swing_building` is the one read, so the door is drawn on that side and `swing` is ignored: /components/0/body/openings/0 says `swing: "out"` and `swing_building: "inward"`, which is `in` on its wall.',
    ]);
    const flat = JSON.parse(JSON.stringify(planToJson(placed).json)) as PlanJson;
    flat.openings[0]!.swing = flat.openings[0]!.swing === "in" ? "out" : "in";
    expect(planJsonToArch(flat).diagnostics).toEqual([]);
  });

  it("a document whose source does not resolve is left to the compile that reports it", () => {
    const j = exported();
    j.openings[0]!.swing = "out";
    // The doors' wall is gone, so `swing inward` has no building to read (`E_SWING_SIDE`).
    j.walls = [];
    const r = planJsonToArch(j);
    expect(r.diagnostics).toEqual([]);
    expect(errors(r.source!)).toEqual(["E_SWING_SIDE", "E_SWING_SIDE"]);
  });

  it("reaches `compile --from-json` as a note", () => {
    const j = exported();
    j.openings[0]!.swing = "out";
    const conv = sourceFromJson(JSON.stringify(j));
    if ("error" in conv) throw new Error("refused");
    expect(conv.notes.map((d) => d.code)).toEqual(["W_JSON_SWING_CONFLICT"]);
  });
});
