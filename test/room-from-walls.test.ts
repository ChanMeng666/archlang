/** Point-selected rooms, from source to the final storey (RM9.702). */
import { expect, it } from "vitest";
import { compile, describe, diffPlans, edit, format, impact, resolvePlan } from "../src/index.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { completion, hover, rename } from "../src/lsp.js";
import { parse } from "../src/parser.js";

const plan = (body: string) => `plan "House" {\n${body}\n}\n`;

it("keeps a distinct seed span and prints the shape before the ordinary room tail", () => {
  const src = plan(
    'let x = 900\nroom id=walls from walls at (x+100,1000) label "房" at (900,900) uses hall floor tile',
  );
  const room = parse(src).plan?.body.find((s) => s.kind === "room");
  if (room?.kind !== "room" || !room.seed) throw new Error("Missing room seed");
  expect(src.slice(room.seed.span.start, room.seed.span.end)).toBe("(x+100,1000)");
  expect(src.slice(room.seed.clauseSpan.start, room.seed.clauseSpan.end)).toBe("from walls");
  expect(room.at).toBeUndefined();
  const printed = format(src);
  expect(printed).toContain('from walls at (x + 100, 1000) label "房" at (900, 900) uses hall floor tile');
  expect(format(printed)).toBe(printed);
  const prefix = 'plan "P" { room id=r fr';
  const insertion = completion(prefix, prefix.length).find((c) => c.label === "from walls at")?.insertText;
  expect(insertion).toBe("from walls at (1000, 1000)");
  for (const thickness of [200, 210]) {
    const result = compile(
      prefix.slice(0, -2) + insertion + "\n" + shell.replaceAll("thickness 200", "thickness " + thickness) + "\n}",
    );
    expect(result.errors).toEqual([]);
  }
});

it("leaves old names and missing sizes alone and rejects mixed shapes and split phrases", () => {
  for (const name of ["from", "walls"]) {
    const src = plan(`let ${name} = 2\nroom id=${name} at (${name},0) size 2000x1000`);
    expect(compile(format(src)).errors).toEqual([]);
  }
  for (const body of [
    "room at (0,0)",
    "room id=r\nfrom walls at (1,2)",
    "room from\nwalls at (1,2)",
    "room from walls\nat (1,2)",
    ...["clear 3x4", "faces right exterior", "size 3x4", "right-of r", "at (1,2)", "circle at (1,2) radius 3"].map(
      (t) => `room from walls at (1,2) ${t}`,
    ),
  ])
    expect(parse(plan(body)).diagnostics.filter((d) => d.severity === "error").length, body).toBeGreaterThan(0);
});

const shell = `wall id=top exterior thickness 200 { (0,0) (6000,0) }
wall exterior thickness 200 { (6000,0) (6000,4000) }
wall exterior thickness 200 { (0,4000) (6000,4000) }
wall exterior thickness 200 { (0,0) (0,4000) }`;
const one = "room id=a from walls at (1000,1000)";
const split = "wall id=mid partition thickness 200 { (3000,0) (3000,4000) }";
const two = "room id=b from walls at (5000,1000)";

it("fills the original slots after resolving point walls and publishes datums to openings", () => {
  const src = plan(`${one}
${shell}
${split}
${two}
door on top at a.cx width 800
window on top at b.cx width 900`);
  const twin = src
    .replace("from walls at (1000,1000)", "at (0,0) size 3000x4000")
    .replace("from walls at (5000,1000)", "at (3000,0) size 3000x4000");
  const out = compile(src);
  expect(out.errors).toEqual([]);
  expect(out.svg).toBe(compile(twin).svg);
  expect(out.svg.length).toBeGreaterThan(500);
});

it("rejects a backwards reference and competing derivations", () => {
  for (const s of [
    "room right-of a size 2000x2000",
    "wall partition thickness 100 { (a.cx,0) (3000,1000) }",
    "walls from rooms exterior 200 partition 100",
  ]) {
    expect(
      compile(plan(`${one}\n${shell}\n${s}`)).diagnostics.map((d) => d.code),
      s,
    ).toContain("E_ROOM_WALL_DEPENDENCY");
  }
});

function issue(body: string, code: string) {
  const src = plan(body);
  const out = compile(src);
  const d = out.diagnostics.find((d) => d.code === code);
  if (!d?.span) throw new Error(JSON.stringify(out.diagnostics));
  const at = src.slice(d.span.start, d.span.end);
  const related = d.relatedSpans?.map((r) => src.slice(r.span.start, r.span.end));
  return { d, at, related };
}

it("shows the later point and relates the first, even with equal, empty or translated labels", () => {
  for (const label of ["", "房", "Hall"]) {
    const both = `${one} label "${label}"\n${two} label "${label}"`;
    const { d, at, related } = issue(`${shell}\n${both}`, "E_ROOM_SEED_DUPLICATE");
    expect(at).toBe("(5000,1000)");
    expect(related).toEqual(["(1000,1000)"]);
    expect(d.hints?.join(" ")).toMatch(/missing divider/);
    for (const t of [200, 210])
      expect(compile(plan(`${shell}\n${split.replace("200", String(t))}\n${both}`)).errors).toEqual([]);
    expect(issue(both, "E_ROOM_NOT_ENCLOSED").at).toBe("(1000,1000)");
  }
});

it("diagnoses strict wall boundaries, open floors, annuli, slants and arcs on the right storey", () => {
  for (const x of [99, 100]) {
    const { at, related } = issue(`${shell}\nroom from walls at (${x},1000)`, "E_ROOM_SEED_WALL");
    expect(at).toBe(`(${x},1000)`);
    expect(related?.[0]).toContain("(0,4000)");
  }
  expect(compile(plan(`${shell}\nroom from walls at (101,1000)`)).errors).toEqual([]);
  expect(issue(`${shell.split("\n").slice(1).join("\n")}\n${one}`, "E_ROOM_NOT_ENCLOSED").at).toBe("(1000,1000)");
  const court = "wall partition thickness 150 { (2000,1000) (4000,1000) (4000,3000) (2000,3000) close }";
  expect(issue(`${shell}\n${court}\n${one}`, "E_ROOM_WALL_SHAPE").d.message).toMatch(/courtyard/);
  for (const path of ["(8000,0) (9000,1)", "(8000,0) arc (9000,0) radius 900 cw"]) {
    const wall = `wall exterior thickness 100 { ${path} }`;
    expect(issue(`${shell}\n${one}\n${wall}`, "E_ROOM_WALL_SHAPE").at).toContain("(9000,");
    expect(compile(plan(`level 1 { ${wall} } level 2 { ${shell}\n${one} }`)).errors).toEqual([]);
  }
});

it("uses the actual open floor for overlap, including containment, wall material and a notched yard", () => {
  const base = `${shell}\n${one}\n`;
  for (const [extra, code] of [
    ["outdoor patio at (4500,1000) size 500x500", "E_ROOM_SEED_OUTSIDE"],
    ["void at (1000,1000) size 500x500", "E_ROOM_SEED_OUTSIDE"],
    ["room at (3000,2000) size 1000x500", "E_ROOM_SEED_DUPLICATE"],
    ["room at (-1000,-1000) size 8000x6000", "E_ROOM_SEED_DUPLICATE"],
  ] as const)
    expect(issue(base + extra, code).at).toBe("(1000,1000)");
  for (const extra of [
    "room at (-900,0) size 1000x3000",
    "void at (3500,2500) size 300x500",
    "outdoor patio polygon (-1000,-1000) (7000,-1000) (7000,0) (0,0) (0,5000) (-1000,5000)",
  ])
    expect(compile(plan(base + extra)).errors, extra).toEqual([]);
});

it("checks a placed selection again without borrowing a neighbouring wall to close it", () => {
  const place = "place wing() as west at (0,0)";
  const wrapped = (body: string) => `component wing() { ${body}\n${one} }\n${place}\n`;
  expect(issue(wrapped(shell) + split, "E_ROOM_WALL_SHAPE").d.instance).toBe("west");
  const [top, ...other] = shell.split("\n");
  expect(issue(wrapped(other.join("\n")) + top, "E_ROOM_NOT_ENCLOSED").d.instance).toBe("west");
});

it("catches a dependency even during expansion, and never feeds an inferred datum into the wall pass", () => {
  const d = issue(`let w = a.cx\n${shell}\n${one}`, "E_ROOM_WALL_DEPENDENCY");
  expect(d.at).toBe("a.cx");
  expect(d.related).toEqual(["from walls"]);
  const prior = "room id=p at (7000,0) size 2000x2000";
  expect(issue(`${prior}\n${shell}\n${one.replace("1000", "p.left")}`, "E_ROOM_WALL_DEPENDENCY").at).toBe("p.left");
  const wall = shell.replaceAll("6000", "p.left - 1000");
  expect(compile(plan(`${prior}\n${one}\n${wall}\ndoor on top at a.cx width 800`)).errors).toEqual([]);
});

const pair = plan(`let px = 1000\n${shell}\n${split}\n${one.replace("1000", "px")}\n${two}`);

it("tracks walls and the actual seed expression through rename and edit refusal", () => {
  const src = pair;
  const d = describe(src, { facts: ["depends"] });
  expect(d.depends?.elements.find((e) => e.id === "a")).toMatchObject({
    on: ["exterior_3", "exterior_4", "mid", "top"],
    params: ["px"],
  });
  expect(d.freedom?.rooms.absolute).toBe(2);
  const changes = rename(src, src.indexOf("px ="), "sample");
  expect(changes?.map((c) => [src.slice(c.span.start, c.span.end), c.newText])).toEqual([
    ["px", "sample"],
    ["px", "sample"],
  ]);
  expect(compile(src.replaceAll("px", "sample")).errors).toEqual([]);
  expect(edit(src, src, { room: "a", old: "3000", set: "size.w=3200" })).toMatchObject({
    written: false,
    reason: "unsupported-shape",
  });
});

it("changes both locks on a wall move and neither when the point stays inside", () => {
  const src = pair;
  const moved = src.replaceAll("3000", "3100");
  expect(diffPlans(src, moved).rooms).toMatchObject([
    { id: "a", change: "resized", areaAfterM2: 12.4 },
    { id: "b", change: "resized", areaAfterM2: 11.6 },
  ]);
  expect(impact(src, moved, { lock: ["a", "b"] }).lock).toMatchObject({
    ok: false,
    violations: [{ id: "a" }, { id: "b" }],
  });
  expect(impact(src, src.replace("= 1000", "= 1500"), { lock: ["a", "b"] }).lock).toMatchObject({
    ok: true,
    violations: [],
  });
});

it("keeps full and partial openings as boundaries, and ignores demolished dividers", () => {
  for (const cut of [
    "opening on mid at 2000 width 4000",
    "opening on mid at 1200 width 800\nopening on mid at 2800 width 800",
  ]) {
    const src = `${shell}\n${split}\n${one}\n${two}\n${cut}`;
    const d = describe(plan(src));
    expect(d.ok).toBe(true);
    expect(d.rooms.map((r) => r.net_area_m2)).toEqual([10.64, 10.64]);
    expect(issue(src.replace("5000", "3000"), "E_ROOM_SEED_WALL").at).toBe("(3000,1000)");
  }
  for (const status of ["existing", "new", "demolish"]) {
    const body = `${shell}\n${split.replace("thickness 200", `thickness 200 status ${status}`)}\n${one}\n${two}`;
    if (status === "demolish") expect(issue(body, "E_ROOM_SEED_DUPLICATE").related).toEqual(["(1000,1000)"]);
    else expect(compile(plan(body)).errors).toEqual([]);
  }
});

it("selects per iteration and per transformed instance with qualified support ids", () => {
  const runs = shell.replace("(0,0) (6000,0)", "(0,0) (2000,0) (6000,0)");
  const loop = plan(`${runs}\n${split}\nfor i in 0..2 { room from walls at (1000 + i*4000,1000) }`);
  expect(describe(loop).rooms.map((r) => r.bbox.x)).toEqual([0, 3000]);
  for (const turn of [0, 90, 180, 270])
    for (const mirror of ["", " mirror x"]) {
      const src = plan(`component wing() { ${shell.split("\n").reverse().join("\n")}\n${one} }
place wing() as w at (10000,10000) rotate ${turn}${mirror}
place wing() as e at (22000,10000)`);
      const d = describe(src, { facts: ["depends"] });
      expect(d.ok).toBe(true);
      expect(d.rooms.map((r) => [r.id, r.net_area_m2, r.bbox.w])).toEqual([
        ["w.a", 22.04, turn % 180 ? 4000 : 6000],
        ["e.a", 22.04, 6000],
      ]);
      expect(d.depends?.elements.find((e) => e.id === "w.a")?.on).toContain("w.top");
    }
});

it("keeps the upstairs outline while the wall below adds exactly 0.02 square metres of cap", () => {
  const up = (below: string) =>
    describe(
      plan(`level 1 { ${below} }
level 2 {
${shell}
wall partition thickness 200 { (0,2000) (2000,2000) }
${one}
}`),
    ).levels?.[1]?.rooms[0];
  const before = up(""),
    after = up("wall exterior thickness 200 { (2050,1000) (2050,3000) }");
  expect(before).toMatchObject({ area_m2: 24, net_area_m2: 21.66 });
  expect(after).toMatchObject({ area_m2: 24, net_area_m2: 21.64, floor_polygon: before!.floor_polygon });
});

it.each([
  ["room id=b right-of nosuch size 2000x2000", "E_LAYOUT_REF"],
  ["room id=b at (2000,1000) size 0x2000", "E_ROOM_SIZE"],
  ["room id=b at (2000,1000) size 2000x0", "E_ROOM_SIZE"],
  ["room id=b at (2000,1000) size (-100) x 2000", "E_ROOM_SIZE"],
  ["room id=b at (2000,1000) size 2000x-100", "E_ROOM_SIZE"],
  ["room id=b polygon (500,500) (2500,2500) (2500,500) (500,2500)", "E_ROOM_POLY_SELF_INTERSECT"],
])("does not claim a second floor for a refused room: %s", (other, code) => {
  const src = plan(`${shell}\n${one}\n${other}`);
  expect(
    compile(src)
      .diagnostics.filter((d) => d.severity === "error")
      .map((d) => d.code),
  ).toEqual([code]);
});

const wingDefinition = `component wing() {\n${shell}\n${one}\n}`;
const wing = `${wingDefinition}\nplace wing() as west at (10000,1000)`;

it.each(["between west.a and b", "between b and west.a", "around [west.a]"])(
  "reports the measured room named by a parent wall %s",
  (relation) => {
    const src = plan(`${wing}\nroom id=b at (16000,1000) size 2000x4000\nwall partition thickness 100 ${relation}`);
    const ds = compile(src).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["E_ROOM_WALL_DEPENDENCY"]);
    expect(ds[0]?.message).toContain(`Wall ${relation.split(" ")[0]} does not support rooms measured from walls`);
    const { span, relatedSpans } = ds[0]!;
    expect(src.slice(span!.start, span!.end)).toBe("west.a");
    expect(relatedSpans?.map((r) => src.slice(r.span.start, r.span.end))).toContain("from walls");
  },
);

it.each([
  ["", 16000],
  [" rotate 90", 10000],
] as const)("places a parent room against the carried outline%s", (turn, right) => {
  const base = wing + turn;
  const shapes = ["right-of west.a align top", "at (west.a.right,west.a.top)"];
  for (const shape of shapes) {
    const d = describe(plan(`${base}\nroom id=b ${shape} size 2000x2000`));
    expect(d.ok, shape).toBe(true);
    expect(d.rooms.find((r) => r.id === "b")?.bbox).toEqual({ x: right, y: 1000, w: 2000, h: 2000 });
  }
});

it("reads an already placed edge in a parent wall without feeding local seeds back into walls", () => {
  const src = plan(`${wing}\nwall partition thickness 100 { (west.a.right,0) (20000,0) }`);
  const drawing = compile(src);
  expect(drawing.errors).toEqual([]);
  expect(drawing.svg).toBe(compile(src.replace("west.a.right", "16000")).svg);
  expect(issue(wing + "\n" + one.replace("1000", "west.a.right"), "E_ROOM_WALL_DEPENDENCY").at).toBe("west.a.right");
});

it("rounds a selection point to the wall lattice after checking its range", () => {
  const at = (x: string) => plan(`${shell}\nroom id=a from walls at (${x},1000)`);
  const exact = compile(at("1000"));
  expect(exact.errors).toEqual([]);
  for (const x of ["10000/3", "100.0003"]) {
    const picked = compile(at(x));
    expect(picked.errors).toEqual([]);
    expect(picked.svg).toBe(exact.svg);
  }
  expect(compile(at("100.0002")).diagnostics.map((d) => d.code)).toEqual(["E_ROOM_SEED_WALL"]);
  expect(compile(at("33554432.0001")).diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
  expect(describe(plan(wing.replace("1000,1000", "10000/3,1000"))).rooms[0]?.net_area_m2).toBe(22.04);
});

it("describes the room clause on both words without changing the walls statement", () => {
  const src = plan(`${shell}\n${one}`);
  for (const word of ["from", "walls"]) {
    const tip = hover(src, src.indexOf(word) + 1);
    expect(tip?.contents).toContain("from walls at (x, y)");
    if (!tip?.span) throw new Error("Missing room clause span");
    expect(src.slice(tip.span.start, tip.span.end)).toBe("from walls");
  }
  expect(hover(src, src.indexOf("room"))?.contents).toContain("from walls at (x, y)");
  const other = plan("room at (0,0) size 3000x2000\nwalls from rooms exterior 200 partition 100");
  expect(hover(other, other.indexOf("walls"))?.contents).toContain("walls exterior");
});

for (const [cause, broken, code] of [
  ["wall coordinate", wing.replace("(6000,0)", "(wdth,0)"), "E_UNKNOWN_REF"],
  ["missing wall", wing.replace(shell, shell.split("\n").slice(1).join("\n")), "E_ROOM_NOT_ENCLOSED"],
  ["room label", wing.replace(one, one + ' label "{typo}"'), "E_UNKNOWN_REF"],
] as const) {
  it.each([
    "room id=b right-of west.a size 2000x2000",
    "room id=b at (west.a.right,1000) size 2000x2000",
    "wall partition thickness 100 { (west.a.right,0) (20000,0) }",
  ])(`keeps only the component's ${cause} error when the parent reads %s`, (read) => {
    const out = compile(plan(`${broken}\n${read}`));
    expect(out.diagnostics.map((d) => d.code)).toEqual([code]);
    expect(out.diagnostics[0]?.instance).toBe("west");
  });
}

it("keeps a sized component room available by name but not by edge during parent placement", () => {
  const sized = wing.replace(one, "room id=a at (0,0) size 6000x4000");
  const byName = plan(`${sized}\nroom id=b right-of west.a align top size 2000x2000`);
  const d = describe(byName);
  expect(d.ok).toBe(true);
  expect(d.rooms.find((r) => r.id === "b")?.bbox).toEqual({ x: 16000, y: 1000, w: 2000, h: 2000 });
  const byEdge = byName.replace("right-of west.a align top", "at (west.a.right,1000)");
  expect(compile(byEdge).diagnostics.map((d) => d.code)).toEqual(["E_DATUM_BEFORE_ROOMS"]);
});

it.each([0, -100])("keeps only the thickness error when a parent wall measures %i", (thickness) => {
  const src = plan(`${wing}\nwall partition thickness ${thickness} { (0,0) (20000,0) }`);
  expect(compile(src).diagnostics.map((d) => d.code)).toEqual(["E_WALL_THICKNESS"]);
});

it("uses each placed copy's own measured edges", () => {
  const d = describe(
    plan(`${wing}
place wing() as east at (20000,2000)
room id=b at (west.a.right,west.a.top) size 2000x2000
room id=c at (east.a.right,east.a.top) size 2000x2000`),
  );
  expect(d.ok).toBe(true);
  expect(d.rooms.find((r) => r.id === "b")?.bbox).toEqual({ x: 16000, y: 1000, w: 2000, h: 2000 });
  expect(d.rooms.find((r) => r.id === "c")?.bbox).toEqual({ x: 26000, y: 2000, w: 2000, h: 2000 });
});

it("carries measured edges through both frames of a nested component", () => {
  const d = describe(
    plan(`${wingDefinition}
component block() {
  place wing() as west at (10000,1000)
  room id=b at (west.a.right,west.a.top) size 2000x2000
}
place block() as home at (5000,2000)
room id=c at (home.west.a.right,home.west.a.bottom) size 2000x2000`),
  );
  expect(d.ok).toBe(true);
  expect(d.rooms.find((r) => r.id === "home.b")?.bbox).toEqual({ x: 21000, y: 3000, w: 2000, h: 2000 });
  expect(d.rooms.find((r) => r.id === "c")?.bbox).toEqual({ x: 21000, y: 7000, w: 2000, h: 2000 });
});

it("keeps identically named component reads local to each storey", () => {
  const storey = (n: number) => `level ${n} {
  place wing() as west at (${n * 10000},${n * 1000})
  room id=b at (west.a.right,west.a.top) size 2000x2000
}`;
  const d = describe(plan(`${wingDefinition}\n${storey(1)}\n${storey(2)}`));
  expect(d.ok).toBe(true);
  expect(d.levels?.map((level) => level.rooms.find((r) => r.id === "b")?.bbox)).toEqual([
    { x: 16000, y: 1000, w: 2000, h: 2000 },
    { x: 26000, y: 2000, w: 2000, h: 2000 },
  ]);
});

it("charges the qualified instance names needed by a parent edge read", () => {
  const cost = (id: string) => {
    const body = wing.replace("id=top", `id=${id}`);
    const steps = (x: string) => {
      const resolved = resolvePlan(plan(`${body}\nroom id=b at (${x},1000) size 2000x2000`));
      expect(resolved.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      if (!resolved.ir) throw new Error("Missing resolved plan");
      expect(resolved.ir.elements.find((r) => r.id === "b")).toMatchObject({ kind: "room", at: { x: 16000, y: 1000 } });
      return evaluationSteps({ ir: resolved.ir, levels: resolved.levels });
    };
    return steps("west.a.right") - steps("16000");
  };
  const extra = "wall".repeat(32);
  expect(cost("top" + extra) - cost("top")).toBeGreaterThanOrEqual(extra.length);
});
