/** Read a measured wall in source coordinates, then use the ordinary wall pipeline on its resolved axis. */
import { expect, it } from "vitest";
import {
  BUILTIN_REGISTRY,
  compile,
  describe,
  edit,
  format,
  hover,
  lint,
  makeVirtualWorld,
  parse,
  resolveAll,
  type Span,
} from "../src/index.js";
import { ownerOfSpan } from "../src/diagnostic-owner.js";
import { resolvePlan } from "../src/resolve-full.js";
import { haus, oldNames, survey } from "./helpers/wall-survey.js";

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
  const sizes: [number, number, number, number, number, number] = [7520, 8000, 720, 660, 720, 720];
  for (const i of [-1, ...sizes.keys()]) {
    const row: typeof sizes = [...sizes];
    if (i >= 0) row[i] = sizes[i]! - 1;
    twin(haus(survey(true, row)), haus(survey(false, row)));
  }
});

it("matches every byte of the centreline pair for two flush runs of equal thickness", () => {
  twin(
    haus(`wall id=a exterior thickness 720 face left { (0,0) (5000,0) }
wall id=b exterior thickness 720 face left { (5000,0) (9000,0) }`),
    haus(`wall id=a exterior thickness 720 { (0,360) (5000,360) }
wall id=b exterior thickness 720 { (5000,360) (9000,360) }`),
  );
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

it("offsets walls in the public registry and in a render-only wrapper", () => {
  const src = haus(top);
  const wall = BUILTIN_REGISTRY.byKind.get("wall")!;
  const expected = [
    { x: 0, y: 360 },
    { x: 7520, y: 360 },
  ];
  const result = resolveAll(parse(src).plan!, BUILTIN_REGISTRY);
  expect(result.diagnostics).toEqual([]);
  expect(result.ir.walls[0]!.points).toEqual(expected);
  const wrapped = describe(src, {
    plugins: [{ ...wall, render: (w, ctx) => wall.render(w, ctx) }],
    facts: ["walls"],
  });
  expect(wrapped.ok).toBe(true);
  expect(wrapped.walls![0]!.points).toEqual(expected);
});

it("refuses a measured face only when a plugin replaces the wall resolver", () => {
  const wall = BUILTIN_REGISTRY.byKind.get("wall")!;
  const run = (body: string) =>
    compile(haus(body), { plugins: [{ ...wall, resolve: (node, ctx) => wall.resolve(node, ctx) }] });
  const result = run(top + "\ndoor on t at 2000 width 900 hinge left");
  expect(result.diagnostics).toMatchObject([{ code: "E_WALL_FACE", severity: "error" }]);
  expect(result.diagnostics[0]!.message).toContain("built-in wall resolver");
  expect(text(haus(top), result.diagnostics[0]!.span!)).toBe("face left");
  expect(run(top.replace("face left ", "")).errors).toEqual([]);
});

it("pairs a flush continuation at a transverse partition, leaving a 1 mm gap unpaired", () => {
  const tee = (thickness: number, start: number) =>
    diagnostics(`wall exterior thickness 720 face left { (0,0) (3000,0) }
wall exterior thickness ${thickness} face left { (${start},0) (6000,0) }
wall partition thickness 100 { (3000,360) (3000,4000) }`);
  expect(tee(720, 3000)).toEqual([]);
  expect(tee(600, 3000)).toEqual([]);
  expect(tee(720, 3001)).toMatchObject([
    { code: "W_WALL_FACE_OVERRUN", message: expect.stringContaining("309 mm beyond") },
  ]);
});

it("does not infer a centreline equality from the written face in a keep", () => {
  const facts = (keep: string, face = "face left") =>
    describe(
      haus(`room id=a at (0,0) size 3000x4000
wall id=w partition thickness 200 ${face} { (a.right,a.top) (a.right,a.bottom) }
keep ${keep}`),
      { facts: ["depends", "walls"] },
    );
  const offset = facts("offset w from a.right -100");
  expect(offset.diagnostics).toEqual([]);
  expect(offset.walls![0]!.points[0]!.x).toBe(2900);
  expect(offset.depends!.keeps![0]!.conflicts).toBeUndefined();
  const align = facts("align a.right w");
  expect(align.diagnostics.map((d) => d.code)).toEqual(["W_KEEP_VIOLATED"]);
  expect(align.depends!.keeps![0]!.redundant).toBeUndefined();
  expect(align.depends!.keeps![0]!.implied).toBeUndefined();
  expect(facts("align a.right w", "").depends!.keeps![0]!.redundant).toEqual({ by: ["wall w at a.right"] });
});

it("counts thickness as a placement input only for measured faces", () => {
  const placement = (wall: string) =>
    describe(haus("let thick = 720\n" + wall.replace("720", "thick")), { facts: ["provenance"] }).provenance!;
  expect(placement(top).elements).toEqual([{ id: "t", kind: "wall", how: "computed", params: ["thick"] }]);
  expect(placement(top.replace("face left ", "")).elements).toEqual([{ id: "t", kind: "wall", how: "literal" }]);
});

it("shows distinct floating-point stations and pairs them on an explicit grid", () => {
  const body = top.replace("7520", "1.005*1000") + "\n" + right.replaceAll("7520", "1005");
  const ds = diagnostics(body);
  expect(ds.map((d) => d.code)).toEqual(["W_WALL_FACE_OVERRUN"]);
  expect(ds[0]!.message).toContain("(1004.9999999999999,0)");
  expect(ds[0]!.message).toContain("Other endpoint (1005,0)");
  expect(ds[0]!.message).toContain("difference (+1.1368683772161603e-13,0)");
  expect(axes("grid 1\n" + body)[0]![1]).toEqual({ x: 675, y: 360 });
  expect(diagnostics("grid 1\n" + body).map((d) => d.code)).not.toContain("W_WALL_FACE_OVERRUN");
});

it("offers a grid only after checking what that grid does to the written thickness", () => {
  const body = "grid 10\n" + top.replace("720", "25");
  const d = diagnostics(body)[0]!;
  expect(d.code).toBe("E_WALL_FACE_GRID");
  const hint = d.hints![0]!.match(/`(grid [\d.]+)`/);
  expect(hint?.[1]).toBe("grid 2.5");
  expect(axes(body.replace("grid 10", hint![1]!))[0]![0]!.y).toBe(12.5);
  const computed = "let thick = 25\n" + body.replace("25", "thick");
  const fallback = diagnostics(computed).find((v) => v.code === "E_WALL_FACE_GRID")!;
  expect(fallback.hints![0]).not.toMatch(/grid \d/);
  expect(axes(computed.replace("grid 10", "grid 0"))[0]![0]!.y).toBe(12.5);
});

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

it("includes cap contact at equality, breaking equal projections in source order", () => {
  const a = "wall partition thickness 200 face left { (0,0) (1000,0) }";
  const b = (y: number) => `wall partition thickness 200 { (900,${y}) (900,2000) }`;
  for (const y of [299, 300, 301])
    expect(diagnostics(a + "\n" + b(y)).map((d) => d.code)).toEqual(y <= 300 ? ["W_WALL_FACE_OVERRUN"] : []);
  for (const [first, second, point] of [
    [a, b(0), "(1000,0)"],
    [b(0), a, "(900,0)"],
    [b(1), a, "(1000,0)"],
  ] as const) {
    const src = haus(first + "\n" + second);
    const ds = compile(src).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["W_WALL_FACE_OVERRUN"]);
    expect(text(src, ds[0]!.span!)).toEqual(point);
    expect(ds[0]!.message).toContain("100 mm beyond");
  }
});

it("measures a projecting straight end along its slope, including the last run of a polyline", () => {
  const v = "wall partition thickness 660 face left { (7520,0) (7520,8000) }";
  for (const extra of ["", "(-1500,-5000) "]) {
    const ds = diagnostics(v + "\n" + `wall partition thickness 200 { ${extra}(-500,-5000) (7500,5000) }`);
    expect(ds.map((d) => d.code)).toEqual(["W_WALL_FACE_OVERRUN"]);
    // A 100 mm cap, less the 20 mm horizontal distance to the face along an 8:10 slope.
    const excess = Number(ds[0]!.message.match(/, ([\d.]+) mm beyond/)?.[1]);
    expect(excess).toBeCloseTo(100 - Math.hypot(20, 25), 7);
    expect(ds[0]!.message).toContain("far face at (7520,5025)");
  }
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
  expect(diagnostics(top.replace("7520", "33554432")).map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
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
    const src = oldNames(join);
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

it("reads contacts before cuts and keeps the measured geometry through full and partial openings", () => {
  for (const width of [900, 4000]) {
    const cut = "\nopening on w at center width " + width;
    twin(
      haus("wall id=w partition thickness 100 face right { (0,0) (4000,0) }" + cut),
      haus("wall id=w partition thickness 100 { (0,-50) (4000,-50) }" + cut),
    );
  }
  const crossing = top + "\nwall partition thickness 660 { (7190,-3000) (7190,3000) }";
  const ds = diagnostics(crossing + "\nopening on t at 50% width 7520");
  expect(ds.map((d) => d.code)).toContain("W_WALL_FACE_OVERRUN");
});

it("bounds the warning text independently of a long thickness binding", () => {
  const name = "x".repeat(60_000);
  const ds = diagnostics(
    `let ${name} = 720\n` + pair.replace("720", name).replace("(7520,0) (7520,8000)", "(7520,1) (7520,8000)"),
  );
  expect(ds.map((d) => d.code)).toEqual(["W_WALL_FACE_OVERRUN"]);
  expect(JSON.stringify(ds).length).toBeLessThan(600);
});

it("charges repeated neighbour bindings and omits whole dependency lists when they no longer fit", () => {
  const name = "x".repeat(60_000);
  const src = `plan "Rows" {
    let ${name} = 200
    for i in 0..100 {
      wall partition thickness 200 face left { (0,i * 5000) (1000,i * 5000) }
      wall partition thickness ${name} face left { (1000,i * 5000) (1000,i * 5000 + 2500) }
    }
  }`;
  const facts = describe(src, { facts: ["depends"] });
  expect(facts.ok).toBe(true);
  expect(facts.depends!.omitted).toBe("budget");
  const rows = facts.depends!.elements;
  expect(rows).toHaveLength(200);
  expect(rows[0]!.params).toContain(name);
  expect(rows[0]).toMatchObject({ id: "partition_1", on: ["partition_2"] });
  expect(rows.filter((r) => !r.omitted)).toHaveLength(83);
  for (const r of rows) if (r.omitted) expect([r.on, r.params, r.axes]).toEqual([[], [], []]);
});

it("reports the imported joint on its storey and in its instance", () => {
  const world = makeVirtualWorld({ "shell.arch": haus(pair.replace("660 face left", "660 face right")) });
  const src = 'plan "Placed" { import "shell.arch" as shell\nlevel 1 { place shell() as wing at (0,0) } }';
  const d = compile(src, { world }).diagnostics.find((d) => d.code === "E_WALL_FACE_CORNER");
  expect(d).toMatchObject({ level: 1, instance: "wing", file: "shell.arch" });
  expect(d!.relatedSpans![0]!.file).toBe("shell.arch");
  expect(ownerOfSpan(d!.span)).toEqual({ id: "wing.r" });
  const odd = makeVirtualWorld({ "shell.arch": haus(top.replace("720", "210")) });
  const placed = src.replace("import", "grid 10\nimport");
  const grid = compile(placed, { world: odd }).diagnostics.find((d) => d.code === "E_WALL_FACE_GRID");
  expect(grid?.relatedSpans?.[0]?.file).toBe("shell.arch");
});

it("recompiles a room width shared by a measured pair before accepting a locked edit", () => {
  const src = haus(`let width0 = 7520
    room id=space at (0,0) size width0 x 8000 label "客厅"
    ${pair.replaceAll("7520", "width0")}`);
  const result = edit(src, src, { room: "space", set: "size.w=7500", old: "7520", via: "width0", lock: ["r"] });
  expect(result).toMatchObject({ ok: false, reason: "lock-changed" });
});
