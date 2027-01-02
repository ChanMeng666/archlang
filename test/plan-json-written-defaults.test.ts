/**
 * Plan JSON tells a written number from a default, and keeps `on <wall> at <pos>` (RM9.995).
 *
 * A wall that writes no `height` and an opening that writes no `head` come back writing none, and
 * an opening placed along a named wall comes back placed along it, so it follows the wall when the
 * wall moves. Where the door is expected to stand is worked out here from the wall's own points,
 * never read back from the exporter.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, planFromJson, planToJson } from "../src/index.js";
import type { OpeningJson, PlanJson, WallJson } from "../src/plan-json.js";

const plan = (body: string, head = "") => `plan "P" {\n  units mm\n${head}${body}\n}`;
const exported = (src: string) => {
  expect(compile(src).errors, src).toEqual([]);
  const { json, pages, dropped } = planToJson(src);
  return { json: json!, pages, dropped: (dropped ?? []).map((d) => `${d.clause}:${(d.ids ?? []).join(",")}`) };
};
const read = (json: PlanJson) => {
  const { source, diagnostics } = planFromJson(JSON.parse(JSON.stringify(json)));
  return { source: source ?? "", said: diagnostics.map((d) => `${d.code} ${d.message}`) };
};
/** The source a document as exported comes back as: no note on the way, and it compiles. */
const back = (json: PlanJson): string => {
  const { source, said } = read(json);
  expect(said).toEqual([]);
  expect(compile(source).errors, source).toEqual([]);
  return source;
};
const facts = (src: string) => JSON.stringify([compile(src).svg, describe(src), lint(src)]);
const opening = (json: PlanJson, id: string): OpeningJson => json.openings.find((o) => o.id === id)!;
const wall = (json: PlanJson, id: string): WallJson => json.walls.find((w) => w.id === id)!;

const CARD = plan(
  [
    "  wall id=north exterior thickness 200 { (0,0) (6000,0) }",
    "  wall id=east exterior thickness 200 height 2400 { (6000,0) (6000,4000) }",
    "  wall id=south exterior thickness 200 { (6000,4000) (0,4000) (0,0) }",
    '  room id=r at (0,0) size 6000x4000 label "Room"',
    "  window id=w1 on north at center width 1200",
    "  window id=w2 on north at 1000 from start width 600 sill 900",
    "  door id=d1 on south at 3000 from start width 900",
    "  door id=d2 on east at 50% width 900 head 2000",
  ].join("\n"),
  "  grid 100\n  height 2700\n",
);

suite("a default is not written back as the author's", () => {
  it("names the heights the plan did not write, and leaves them out of the way back", () => {
    const { json, dropped } = exported(CARD);
    expect(dropped).toEqual([]);
    expect(json.storey_height).toBe(2700);
    expect(json.defaults).toBeUndefined();
    expect(wall(json, "north")).toMatchObject({ height: 2700, defaults: ["height"] });
    expect(wall(json, "east").height).toBe(2400);
    expect(wall(json, "east").defaults).toBeUndefined();
    expect(opening(json, "w1")).toMatchObject({ head: 2100, defaults: ["head"] });
    expect(opening(json, "d2").head).toBe(2000);
    expect(opening(json, "d2").defaults).toBeUndefined();
    const again = back(json);
    const line = (id: string) => again.split("\n").find((l) => l.includes(`id=${id} `))!;
    expect(line("north")).not.toContain("height");
    expect(line("south")).not.toContain("height");
    expect(line("east")).toContain("height 2400");
    expect(line("w1")).not.toContain("head");
    expect(line("w2")).toContain("sill 900");
    expect(line("w2")).not.toContain("head");
    expect(line("d1")).not.toContain("head");
    expect(line("d2")).toContain("head 2000");
    expect(again).toContain("\n  height 2700\n");
    expect(facts(again)).toBe(facts(CARD));
    expect(planToJson(again).json).toEqual(json);
  });

  it("follows the storey's height after the way back, as the source does", () => {
    // What the source does when its plan-level height changes: the wall that wrote none follows.
    const lower = (src: string) => planToJson(src.replace("height 2700", "height 2500")).json!;
    const again = back(exported(CARD).json);
    expect(wall(lower(again), "north").height).toBe(2500);
    expect(wall(lower(again), "east").height).toBe(2400);
    expect(lower(again)).toEqual(lower(CARD));
  });

  // A cased opening that writes no `head` carries none (RM9.975), so there is nothing to name a default.
  it("a cased opening's default head is left out, and follows its wall after the way back", () => {
    const src = (h: number) =>
      plan(
        `  wall id=p partition thickness 100 height ${h} { (0,0) (4000,0) }\n  opening id=o on p at center width 900`,
      );
    const { json } = exported(src(2600));
    expect(opening(json, "o").head).toBeUndefined();
    expect(opening(json, "o").defaults).toBeUndefined();
    const again = back(json);
    expect(again).not.toContain("head");
    // Nothing of the opening's is written, so it follows whatever its wall becomes.
    expect(again).toContain("height 2600");
    expect(compile(again).svg).toBe(compile(src(2600)).svg);
    expect(compile(again.replace("height 2600", "height 2300")).svg).toBe(compile(src(2300)).svg);
  });

  it("does not write the default storey height where another statement writes a height", () => {
    const src = plan("  wall id=p partition thickness 100 height 2400 { (0,0) (4000,0) }");
    const { json } = exported(src);
    expect(json).toMatchObject({ storey_height: 3000, defaults: ["storey_height"] });
    const again = back(json);
    expect(again).not.toMatch(/^ {2}height /m);
    expect(facts(again)).toBe(facts(src));
    expect(planToJson(again).json).toEqual(json);
  });

  it("keeps the storey height where nothing else would say the plan states heights", () => {
    // The upper storey writes the only height, so the lower storey's document has nothing but defaults.
    const src = plan(
      [
        "  level 0 {",
        "    wall id=a exterior thickness 200 { (0,0) (4000,0) }",
        "    window id=w on a at center width 900",
        "  }",
        "  level 1 height 2800 {",
        "    wall id=b exterior thickness 200 { (0,0) (4000,0) }",
        "  }",
      ].join("\n"),
    );
    const { pages } = exported(src);
    const [ground, upper] = pages!.map((p) => p.json);
    expect(ground).toMatchObject({ storey_height: 3000, defaults: ["storey_height"] });
    expect(upper!.storey_height).toBe(2800);
    expect(upper!.defaults).toBeUndefined();
    const again = back(ground!);
    expect(again).toContain("\n  height 3000\n");
    // Its rows still report heights, as the storey's own document does.
    expect(planToJson(again).json!.openings).toEqual(ground!.openings);
    expect(back(upper!)).toContain("\n  height 2800\n");
  });

  it("reads a document written before `defaults` as it always was", () => {
    const { json } = exported(CARD);
    const old: PlanJson = JSON.parse(JSON.stringify(json));
    for (const w of old.walls) delete w.defaults;
    for (const o of old.openings) delete o.defaults;
    const again = back(old);
    expect(again.match(/height 2700/g)).toHaveLength(3);
    expect(again.match(/head 2100/g)).toHaveLength(3);
  });

  it("says so when a number beside `defaults` was changed, and reads it once its name is removed", () => {
    const { json } = exported(CARD);
    const edited: PlanJson = JSON.parse(JSON.stringify(json));
    wall(edited, "north").height = 2600;
    opening(edited, "w1").head = 1800;
    const { source, said } = read(edited);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("W_JSON_IGNORED_FIELD");
    expect(said[0]).toContain('/walls/0/height ("north") says 2600, and the default is 2700');
    expect(said[0]).toContain('/openings/0/head ("w1") says 1800, and the default is 2100');
    expect(said[0]).toContain("remove the field's name from `defaults`");
    expect(facts(source)).toBe(facts(CARD));
    // Following the hint: the number is then the wall's own.
    delete wall(edited, "north").defaults;
    delete opening(edited, "w1").defaults;
    const fixed = read(edited);
    expect(fixed.said).toEqual([]);
    expect(fixed.source).toContain("wall id=north exterior thickness 200 height 2600");
    expect(fixed.source).toMatch(/window id=w1 .* head 1800/);
    // And the other way out: the numbers set back to the defaults named.
    wall(edited, "north").height = 2700;
    wall(edited, "north").defaults = ["height"];
    opening(edited, "w1").head = 2100;
    opening(edited, "w1").defaults = ["head"];
    expect(read(edited).said).toEqual([]);
  });

  it("refuses a `defaults` that names anything else", () => {
    const { json } = exported(CARD);
    for (const [at, value, path] of [
      ["wall", ["thickness"], "/walls/0/defaults/0"],
      ["wall", "height", "/walls/0/defaults"],
      ["opening", ["sill"], "/openings/0/defaults/0"],
      ["root", ["grid"], "/defaults/0"],
    ] as const) {
      const bad = JSON.parse(JSON.stringify(json));
      if (at === "wall") bad.walls[0].defaults = value;
      else if (at === "opening") bad.openings[0].defaults = value;
      else bad.defaults = value;
      const { diagnostics, source } = planFromJson(bad);
      expect(source).toBeUndefined();
      expect(diagnostics.map((d) => d.code)).toEqual(["E_JSON_SCHEMA"]);
      expect(diagnostics[0]!.message).toContain(`plan JSON ${path}:`);
    }
  });

  it("writes no marker on a plan that states no height", () => {
    const { json } = exported(
      CARD.replace("  height 2700\n", "")
        .replace(" height 2400", "")
        .replace(" sill 900", "")
        .replace(" head 2000", ""),
    );
    expect(JSON.stringify(json)).not.toContain("defaults");
    expect(JSON.stringify(json)).not.toContain('"head"');
  });
});

suite("a height the document changed is not a default", () => {
  // A door on a landing stands on the floor in the document, its height cut to its wall's. Named as a
  // default and left unwritten, it came back 2100 under a 2000 wall: `E_OPENING_ABOVE_WALL`.
  it("a landing door's height cut to its wall is written, and the export reads back", () => {
    const src = `plan "F" {
  units mm
  height 2000
  wall id=n exterior thickness 300 { (3850,150) (11150,150) }
  wall id=e exterior thickness 300 { (11000,0) (11000,8000) }
  wall id=s exterior thickness 300 { (11150,8000) (3850,8000) }
  wall id=w exterior thickness 300 { (4000,8000) (4000,0) }
  room id=kg at (4150,300) size 6700x7550
  stair id=st6 dir up width 1000 {
    flight at (8300,2000) size 1000x1300
    landing at (8300,300) size 2260x1700
    flight at (9560,2000) size 1000x1560
  }
  door id=front at (9430,150) width 1010 wall n on st6.landing
}`;
    expect(compile(src).errors).toEqual([]);
    const { json } = planToJson(src);
    const door = json!.openings.find((o) => o.id === "front")!;
    expect(door.head).toBe(2000);
    expect(door.defaults).toBeUndefined();
    const { source, diagnostics } = planFromJson(JSON.parse(JSON.stringify(json)));
    expect(diagnostics).toEqual([]);
    expect(source).toContain("head 2000");
    expect(compile(source!).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

suite("a landing door's default height that its wall does not cut", () => {
  // Second review: its height was compared with itself plus the landing's rise, so it came back `head 2100`.
  it("is named a default, and comes back writing none", () => {
    const src = `plan "F" {
  units mm
  height 2800
  wall id=n exterior thickness 300 { (3850,150) (11150,150) }
  wall id=e exterior thickness 300 { (11000,0) (11000,8000) }
  wall id=s exterior thickness 300 { (11150,8000) (3850,8000) }
  wall id=w exterior thickness 300 { (4000,8000) (4000,0) }
  room id=kg at (4150,300) size 6700x7550
  stair id=st6 dir up width 1000 {
    flight at (8300,2000) size 1000x1300
    landing at (8300,300) size 2260x1700
    flight at (9560,2000) size 1000x1560
  }
  door id=front at (9430,150) width 1010 wall n on st6.landing
}`;
    expect(compile(src).errors).toEqual([]);
    const door = planToJson(src).json!.openings.find((o) => o.id === "front")!;
    expect(door.head).toBe(2100);
    expect(door.defaults).toEqual(["head"]);
    const { source, diagnostics } = planFromJson(JSON.parse(JSON.stringify(planToJson(src).json)));
    expect(diagnostics).toEqual([]);
    expect(source).toContain("door id=front ");
    expect(source).not.toContain("head 2100");
    expect(compile(source!).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

suite("`on <wall> at <pos>` is written back", () => {
  it("keeps each form of the position, and the drawing", () => {
    const { json, dropped } = exported(CARD);
    expect(dropped).toEqual([]);
    expect(opening(json, "w1")).toMatchObject({ x: 3000, y: 0, on: { wall: "north", at: "center" }, wall: "exterior" });
    expect(opening(json, "w2").on).toEqual({ wall: "north", at: "1000 from start" });
    expect(opening(json, "d1").on).toEqual({ wall: "south", at: "3000 from start" });
    expect(opening(json, "d2").on).toEqual({ wall: "east", at: "50%" });
    const again = back(json);
    expect(again).toContain("window id=w1 on north at center width 1200");
    expect(again).toContain("door id=d1 on south at 3000 from start width 900");
    expect(again).toContain("door id=d2 on east at 50% width 900");
  });

  it("the opening follows its wall when the wall moves in the document", () => {
    const { json } = exported(CARD);
    // The east wall 1000 further out, and longer: its midpoint is worked out from these two points.
    const from = { x: 7000, y: 0 };
    const to = { x: 7000, y: 5000 };
    const moved: PlanJson = JSON.parse(JSON.stringify(json));
    wall(moved, "east").points = [from, to];
    const { source, said } = read(moved);
    // The point beside the clause is now behind: one note, naming both ways out.
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('/openings/3 ("d2") says (6000,2000), and `on` puts it at (7000,2500)');
    const d2 = opening(planToJson(source).json!, "d2");
    expect([d2.x, d2.y]).toEqual([(from.x + to.x) / 2, (from.y + to.y) / 2]);
    expect(lint(source).filter((d) => d.code === "W_DOOR_OFF_WALL")).toEqual([]);
    // The same edit in the source gives the same plan.
    const inSource = CARD.replace("{ (6000,0) (6000,4000) }", "{ (7000,0) (7000,5000) }");
    expect(planToJson(source).json).toEqual(planToJson(inSource).json);
  });

  it("writes a number for a position that reads a name the document does not carry", () => {
    const src = plan(
      [
        "  let bay = 1500",
        "  wall id=p exterior thickness 200 { (0,0) (9000,0) }",
        "  for i in 0..3 {",
        "    window on p at bay * i + 750 width 600",
        "    door on p at (i + 1) * 20% width 300",
        "  }",
        "  window id=third on p at 100 / 3 % width 300",
      ].join("\n"),
    );
    const { json } = exported(src);
    expect(json.openings.map((o) => o.on?.at)).toEqual([
      "750",
      "20%",
      "2250",
      "40%",
      "3750",
      "60%",
      String(100 / 3) + "%",
    ]);
    const again = back(json);
    expect(compile(again).svg).toBe(compile(src).svg);
    expect(planToJson(again).json).toEqual(json);
  });

  it("names the wall as the statement did: a category, a derived wall, a curved run", () => {
    for (const body of [
      // A category that names the one wall, which has no written id.
      "  wall exterior thickness 200 { (0,0) (5000,0) }\n  wall partition thickness 100 { (0,0) (0,3000) }\n  door id=d on exterior at 40% width 900",
      // A wall that is also another's category is still named as written.
      "  wall id=a exterior thickness 200 { (0,0) (5000,0) }\n  wall id=exterior partition thickness 100 { (0,0) (0,3000) }\n  door id=d on a at 1200 from end width 900",
      // A curved run: the position is walked along the arc.
      "  wall id=c exterior thickness 200 { (0,0) arc (4000,0) radius 2500 cw }\n  window id=d on c at 30% width 600",
      // Two walls on one line: the point alone would read the nearer one.
      "  wall id=a partition thickness 100 { (0,0) (3000,0) }\n  wall id=b partition thickness 100 { (3000,0) (6000,0) }\n  door id=d on b at 0 width 900",
    ]) {
      const src = plan(body);
      const { json, dropped } = exported(src);
      expect(
        dropped.filter((d) => !d.startsWith("auto id")),
        body,
      ).toEqual([]);
      expect(opening(json, "d").on, body).toBeDefined();
      const again = back(json);
      expect(compile(again).svg, body).toBe(compile(src).svg);
      expect(planToJson(again).json, body).toEqual(json);
    }
  });

  it("keeps it in a component's body, placed twice, turned and mirrored", () => {
    const src = plan(
      [
        "  component unit() {",
        "    wall id=front exterior thickness 200 { (0,0) (4000,0) }",
        "    wall id=side exterior thickness 200 height 2500 { (0,0) (0,3000) }",
        "    door id=d on front at 1000 from start width 900",
        "    window id=w on side at center width 1200",
        "  }",
        "  place unit() as a at (0,0)",
        "  place unit() as b at (10000,0) rotate 90",
        "  place unit() as c at (0,10000) mirror x",
      ].join("\n"),
    );
    const { json, dropped } = exported(src);
    expect(dropped).toEqual([]);
    const body = json.components![0]!.body;
    expect(body.openings.map((o) => o.on)).toEqual([
      { wall: "front", at: "1000 from start" },
      { wall: "side", at: "center" },
    ]);
    expect(body.walls.map((w) => w.defaults)).toEqual([["height"], undefined]);
    // A flattened row is the instance's element in plan coordinates: it is not read, and says no clause.
    expect(json.openings.every((o) => o.instance !== undefined && o.on === undefined)).toBe(true);
    const again = back(json);
    expect(facts(again)).toBe(facts(src));
    expect(planToJson(again).json).toEqual(json);
  });

  it("on an upper storey too", () => {
    const src = plan(
      [
        "  level 0 {",
        "    wall id=a exterior thickness 200 { (0,0) (4000,0) }",
        "  }",
        "  level 1 {",
        "    wall id=b exterior thickness 200 { (0,0) (4000,0) }",
        "    window id=w on b at 25% width 900",
        "  }",
      ].join("\n"),
    );
    const upper = exported(src).pages![1]!.json;
    expect(opening(upper, "w").on).toEqual({ wall: "b", at: "25%" });
    expect(back(upper)).toContain("window id=w on b at 25% width 900");
  });
});

suite("a position along a wall the document cannot say again is reported", () => {
  it("an axis, a jamb measured on a wall with no id, a name too long to repeat", () => {
    const long = `w${"x".repeat(80)}`;
    const cases: [string, string[]][] = [
      [
        "  axes {\n    x at 0, 2500\n  }\n  wall id=p exterior thickness 200 { (0,0) (5000,0) }\n  door id=d on p at axis 2 width 900",
        ["opening on:d"],
      ],
      [
        "  wall exterior thickness 200 { (0,0) (5000,0) }\n  door id=d on exterior at 900 from start to jamb width 900",
        ["opening on:d"],
      ],
      [
        `  wall id=${long} exterior thickness 200 { (0,0) (5000,0) }\n  door id=d on ${long} at 50% width 900`,
        ["opening on:d"],
      ],
    ];
    for (const [body, expected] of cases) {
      const src = plan(body);
      const { json, dropped } = exported(src);
      expect(
        dropped.filter((d) => d.startsWith("opening on")),
        body,
      ).toEqual(expected);
      expect(opening(json, "d").on, body).toBeUndefined();
      // It comes back where it stood (the axes themselves are not drawn again: `axes` is reported too).
      const { x, y } = opening(planToJson(back(json)).json!, "d");
      expect([x, y], body).toEqual([opening(json, "d").x, opening(json, "d").y]);
    }
  });

  it("bounds what a loop of openings on a long name prints", () => {
    const long = `w${"x".repeat(5000)}`;
    const src = plan(
      `  wall id=${long} exterior thickness 200 { (0,0) (500000,0) }\n  for i in 0..400 {\n    window on ${long} at i * 1000 + 500 width 600\n  }`,
    );
    const { json, dropped } = exported(src);
    expect(json.openings).toHaveLength(400);
    expect(json.openings.some((o) => o.on !== undefined)).toBe(false);
    expect(dropped.filter((d) => d.startsWith("opening on"))).toHaveLength(1);
  });
});
