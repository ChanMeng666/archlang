/** Read a measured wall in source coordinates, then use the ordinary wall pipeline on its resolved axis. */
import { expect, it } from "vitest";
import { compile, describe, edit, format, hover, lint, makeVirtualWorld, type Span } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";
import { haus, survey } from "./helpers/wall-survey.js";

function twin(a: string, b: string) {
  const got = compile(a);
  const expected = compile(b);
  expect(got.errors).toEqual([]);
  expect(expected.errors).toEqual([]);
  expect(got.svg).toBe(expected.svg);
  expect(JSON.stringify(describe(a))).toBe(JSON.stringify(describe(b)));
  expect(JSON.stringify(lint(a))).toBe(JSON.stringify(lint(b)));
}

it("matches every byte of the four ordinary walls, varying each survey dimension separately", () => {
  const sizes = [7520, 8000, 720, 660, 720, 720];
  for (const i of [-1, ...sizes.keys()]) {
    const row = sizes.map((v, j) => (i === j ? v - 1 : v));
    twin(haus(survey(true, row)), haus(survey(false, row)));
  }
});

const top = "wall id=t exterior thickness 720 face left { (0,0) (7520,0) }";
const right = "wall id=r exterior thickness 660 face left { (7520,0) (7520,8000) }";
const pair = top + "\n" + right;
const axes = (body: string) => {
  const facts = describe(haus(body), { facts: ["walls"] });
  expect(facts.ok, JSON.stringify(facts.diagnostics)).toBe(true);
  return facts.walls!.map((w) => w.points);
};
const diagnostics = (body: string) => compile(haus(body)).diagnostics;
const text = (src: string, span: Span) => src.slice(span.start, span.end);

it("measures a 1 mm miss and the mixed joint once each, including a projecting ordinary end", () => {
  const axis = "wall id=r exterior thickness 660 { (7190,360) (7190,7640) }";
  for (const [other, point, difference] of [
    [right.replace("(7520,0)", "(7520,1)"), "(7520,1)", "(0,+1)"],
    [axis, "(7190,360)", "(-330,+360)"],
  ] as const) {
    const src = haus(top + "\n" + other);
    const ds = compile(src).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["W_WALL_FACE_OVERRUN"]);
    const d = ds[0]!;
    expect(text(src, d.span!)).toBe("(7520,0)");
    expect(text(src, d.relatedSpans![0]!.span)).toBe(point);
    for (const word of ["(7520,0)", point, difference, "7880", "360 mm beyond", "7520"])
      expect(d.message).toContain(word);
    expect(d.fixes).toBeUndefined();
  }
  expect(diagnostics(pair)).toEqual([]);
  expect(diagnostics(pair.replace("660", "620"))).toEqual([]);
  expect(diagnostics("wall exterior thickness 720 { (360,360) (7190,360) }\n" + axis)).toEqual([]);
});

it("checks terminal contact in both directions, including an exact T, either face and an interior crossing", () => {
  for (const fromFace of [true, false]) {
    const from = fromFace ? "face left" : "";
    const to = fromFace ? "{ (1000,-2000) (1000,2000) }" : "face left { (1100,-2000) (1100,2000) }";
    for (const end of [999, 1000, 1001, 3000]) {
      const body = `wall partition thickness 200 ${from} { (0,0) (${end},0) }\nwall partition thickness 200 ${to}`;
      const ds = diagnostics(body);
      expect(ds.map((d) => d.code)).toEqual(end === 1001 ? ["W_WALL_FACE_OVERRUN"] : []);
      if (end === 1001) {
        expect(ds[0]!.message).toContain("1 mm beyond");
        expect(text(haus(body), ds[0]!.relatedSpans![0]!.span)).toBe(fromFace ? "(1000,-2000)" : "(1100,-2000)");
      }
    }
  }
  expect(
    diagnostics(
      "wall partition thickness 200 { (0,0) (1001,0) }\nwall partition thickness 200 { (1000,-2000) (1000,2000) }",
    ),
  ).toEqual([]);
  expect(diagnostics(pair.replace("660 face", "660 status demolish face"))).toEqual([]);
});

it("keeps a 60 mm axis step, relates both stations on a wrong side and checks the suggested repair", () => {
  const step =
    "wall exterior thickness 720 face left { (0,0) (3000,0) }\nwall exterior thickness 600 face right { (3000,0) (6000,0) }";
  const ds = diagnostics(step);
  expect(ds.map((d) => d.code)).toEqual(["E_WALL_FACE_CORNER"]);
  const d = ds[0]!;
  const src = haus(step);
  expect(d.span!.start).toBe(src.lastIndexOf("(3000,0)"));
  expect(d.relatedSpans![0]!.span.start).toBe(src.indexOf("(3000,0)"));
  expect(d.hints![0]).toContain("face left");
  const repaired = step.replace("face right", "face left");
  expect(axes(repaired)).toEqual([
    [
      { x: 0, y: 360 },
      { x: 3000, y: 360 },
    ],
    [
      { x: 3000, y: 300 },
      { x: 6000, y: 300 },
    ],
  ]);
  expect(diagnostics(repaired.replace("600 face", "620 face"))).toEqual([]);
  for (const invalid of [
    pair.replace("660 face left", "660 face right"),
    pair.replace("(7520,0) (7520,8000)", "(7520,8000) (7520,0)"),
    pair + "\nwall partition thickness 100 { (2000,360) (8000,360) }",
    pair + "\nwall partition thickness 100 face left { (7520,0) (9000,0) }",
  ])
    expect(diagnostics(invalid).map((d) => d.code)).toEqual(["E_WALL_FACE_CORNER"]);
});

it("snaps once, refuses half pitches and retains the existing range and thickness errors", () => {
  const odd = "grid 10\nwall partition thickness 210 face left { (0,0) (3000,0) }";
  const d = diagnostics(odd)[0]!;
  expect(d.code).toBe("E_WALL_FACE_GRID");
  expect(d.message).toContain("105");
  expect(d.hints![0]).toContain("grid 5");
  expect(text(haus(odd), d.relatedSpans![0]!.span)).toBe("210");
  expect(axes(odd.replace("grid 10", "grid 5"))[0]![0]).toEqual({ x: 0, y: 105 });
  expect(axes(odd.replace("210", "220"))[0]![0]).toEqual({ x: 0, y: 110 });
  expect(axes("grid 10\n" + pair.replace("(7520,0) (7520,8000)", "(7520,1) (7520,8000)"))[0]![1]).toEqual({
    x: 7190,
    y: 360,
  });
  expect(diagnostics(top.replace("720", "0")).map((d) => d.code)).toContain("E_WALL_THICKNESS");
  expect(diagnostics(top.replace("7520", "33554432")).map((d) => d.code)).toContain("E_OUT_OF_RANGE");
});

it("reports incompatible syntax and shape at the offending token", () => {
  for (const [body, bad] of [
    ["face { (0,0) (1,0) }", "{"],
    ["face side { (0,0) (1,0) }", "side"],
    ["face left face right { (0,0) (1,0) }", "face"],
    ["face right height 100 { (0,0) (1,0) }", "height"],
    ["face left between a and b", "between"],
    ["face left around [a]", "around"],
    ["face left { (0,0) (3000,0) close }", "close"],
    ["face left { (0,0) arc (100,0) radius 75 }", "arc"],
    ["face left { (0,0) (100,0) (300,0) }", "("],
    ["face left { (0,0) (100,1) }", "(100,1)"],
    ["face left { (0,0) (0,0) }", "(0,0)"],
    ["face right { (0,0) }", "}"],
  ] as const) {
    const src = haus("wall partition thickness 100 " + body);
    const d = compile(src).diagnostics.find((d) => d.code === "E_WALL_FACE");
    expect(d, body).toBeDefined();
    expect(text(src, d!.span!)).toBe(bad);
  }
  for (const split of ["\nface left", " face\nleft"])
    expect(diagnostics("wall partition thickness 100" + split + " { (0,0) (100,0) }").map((d) => d.code)).toContain(
      "E_PARSE",
    );
});

it("leaves face as a name, a thickness, a category, a call and a reassignment", () => {
  for (const join of [" ", "\n"]) {
    const src = haus(`let face = 200
      component face() { column at (0,0) size 300x300 }
      room id=face at (0,0) size 3000x2000 label ""${join}face = 1
      wall face thickness (face * 200) { (0,0) (4000,0) }${join}face()`);
    expect(compile(src).diagnostics.map((d) => d.code)).toEqual(["W_REASSIGN_DEPRECATED"]);
    expect(resolvePlan(src).ir!.walls[0]).toMatchObject({
      category: "face",
      thickness: 200,
      points: [
        { x: 0, y: 0 },
        { x: 4000, y: 0 },
      ],
    });
  }
});

it("formats the written expression, retaining side and measured edge, and marks it in hover help", () => {
  const src = haus(
    "let w = 4500\nwall id=a garden thickness 200 status new retaining right load_bearing face left { (0,0) # tape\n(w,0) }",
  );
  const printed = format(src);
  expect(printed).toContain("retaining right load_bearing face left");
  expect(printed).toContain("# tape");
  expect(format(printed)).toBe(printed);
  expect(compile(printed).errors).toEqual([]);
  expect(resolvePlan(printed).ir!.walls[0]!.points).toEqual([
    { x: 0, y: 100 },
    { x: 4500, y: 100 },
  ]);
  expect(hover(src, src.indexOf("face left"))?.contents).toContain("━━━━ measured face\n→");
});

it("resolves locally before a rotation or mirror, keeps instance dependencies, and isolates levels and loop iterations", () => {
  const body = (walls: string) =>
    haus(`let thick = 660
    component part() {
      ${walls.replace("660", "thick")}
      door on t at 2000 width 900 hinge left
    }
    level 0 { place part() as a at (10000,0) rotate 90
      place part() as b at (30000,0) mirror x }
    level 1 { for i in 0..2 { wall partition thickness 100 face left { (0,i * 3000) (4000,i * 3000) } } }`);
  const src = body(pair);
  const other = body(
    "wall id=t exterior thickness 720 { (0,360) (7190,360) }\nwall id=r exterior thickness 660 { (7190,360) (7190,8000) }",
  );
  const a = compile(src),
    b = compile(other);
  expect(a.errors).toEqual([]);
  expect(b.errors).toEqual([]);
  expect(a.pages!.map((p) => p.svg)).toEqual(b.pages!.map((p) => p.svg));
  const levels = describe(src, { facts: ["walls", "depends"] }).levels!;
  for (const id of ["a", "b"])
    expect(levels[0]!.depends!.elements.find((e) => e.id === id + ".t")).toMatchObject({
      on: [id + ".r"],
      params: ["thick"],
    });
  expect(levels[1]!.walls!.map((w) => w.points[0]!.y)).toEqual([50, 3050]);
});

it("reports the imported joint on its storey and in its instance", () => {
  const world = makeVirtualWorld({ "shell.arch": haus(pair.replace("660 face left", "660 face right")) });
  const src = 'plan "Placed" { import "shell.arch" as shell\nlevel 1 { place shell() as wing at (0,0) } }';
  const d = compile(src, { world }).diagnostics.find((d) => d.code === "E_WALL_FACE_CORNER");
  expect(d).toMatchObject({ level: 1, instance: "wing", file: "shell.arch" });
  expect(d!.relatedSpans![0]!.file).toBe("shell.arch");
});

it("recompiles a room width shared by a measured pair before accepting a locked edit", () => {
  const src = haus(`let width0 = 7520
    room id=space at (0,0) size width0 x 8000 label "客厅"
    ${pair.replaceAll("7520", "width0")}`);
  const result = edit(src, src, { room: "space", set: "size.w=7500", old: "7520", via: "width0", lock: ["r"] });
  expect(result).toMatchObject({ ok: false, reason: "lock-changed" });
});
