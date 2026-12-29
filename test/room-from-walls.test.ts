/** Point-selected rooms, from source to the final storey (RM9.702). */
import { expect, it } from "vitest";
import { compile, describe, diffPlans, edit, format, impact, makeVirtualWorld } from "../src/index.js";
import { completion, rename } from "../src/lsp.js";
import { resolve } from "../src/resolve-full.js";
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
  // A lookahead must not add a new alternative to a pre-existing parse error.
  expect(parse(plan("room id=r nope")).diagnostics[0]?.expected).toEqual([
    "polygon",
    "circle",
    "at",
    "right-of",
    "left-of",
    "below",
    "above",
  ]);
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

it.each([
  ["thickness 200 { (0,0) (nosuch,0) }", "E_UNKNOWN_REF"],
  ["thickness nosuch { (0,0) (6000,0) }", "E_UNKNOWN_REF"],
  ["thickness 200 height nosuch { (0,0) (6000,0) }", "E_UNKNOWN_REF"],
  ["thickness 200 { (0,0) (40000000,0) }", "E_OUT_OF_RANGE"],
])("drops a selection silently with its failed wall: %s", (top, cause) => {
  const src = plan(shell.replace(shell.split("\n")[0]!, "wall exterior " + top) + "\n" + one);
  expect(compile(src).diagnostics.map((d) => d.code)).toEqual([cause]);
  expect(resolve(parse(src).plan!).ir.elements.some((e) => e.kind === "room")).toBe(false);
});

it("reports only the standing wall's non-positive thickness", () => {
  const codes = [0, -100].map((t) => {
    const src = plan(shell.replace("thickness 200", "thickness " + t) + "\n" + one);
    return compile(src).diagnostics.map((d) => d.code);
  });
  expect(codes).toEqual([["E_WALL_THICKNESS"], ["E_WALL_THICKNESS"]]);
});

it("keeps a selection when only a demolished wall fails", () => {
  const src = plan(`${shell}\n${one}
wall partition thickness nosuch status demolish { (3000,0) (3000,4000) }`);
  const { ir, diagnostics } = resolve(parse(src).plan!);
  expect(diagnostics.map((d) => d.code)).toEqual(["E_UNKNOWN_REF"]);
  expect(ir.elements.find((e) => e.kind === "room")).toMatchObject({ id: "a", size: { w: 6000, h: 4000 } });
});

it("keeps parent relations between independent rooms when a child selects a room", () => {
  const src = plan(`component wing() { ${shell}\n${one} }
place wing() as west at (0,0)
room id=b at (7000,0) size 3000x4000
room id=c at (10000,0) size 3000x4000
wall partition thickness 100 between b and c
wall exterior thickness 200 around [b c]`);
  expect(compile(src).errors).toEqual([]);
  expect(describe(src).rooms.map((r) => r.id)).toEqual(["west.a", "b", "c"]);
});

it("suppresses a provisional enclosure error if a placed wall is outside the model", () => {
  const src = plan(`component wing() { ${shell.split("\n").slice(1).join("\n")}\n${one} }
place wing() as west at (33550000,0)`);
  const diagnostics = compile(src).diagnostics;
  expect(diagnostics.length).toBeGreaterThan(0);
  expect(diagnostics.every((d) => d.code === "E_OUT_OF_RANGE")).toBe(true);
});

it("withdraws an instance room if the storey loses a wall after local selection", () => {
  const src = plan(`component wing() { ${shell}\n${one} }
place wing() as west at (0,0)
wall partition thickness 200 height nosuch { (3000,0) (3000,4000) }`);
  const { ir, diagnostics } = resolve(parse(src).plan!);
  expect(diagnostics.map((d) => d.code)).toEqual(["E_UNKNOWN_REF"]);
  expect(ir.elements.some((e) => e.kind === "room")).toBe(false);
});

it.each(["partition thickness 100 between west.a and b", "exterior thickness 200 around [b west.a]"])(
  "refuses a parent wall reading a deferred instance room: %s",
  (relation) => {
    const src = plan(`component wing() { ${shell}\n${one} }
place wing() as west at (0,0)
room id=b at (6000,0) size 3000x4000
wall ${relation}`);
    const ds = compile(src).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["E_ROOM_WALL_DEPENDENCY"]);
    const at = ds[0]!.span!;
    const related = ds[0]!.relatedSpans![0]!.span;
    expect(src.slice(at.start, at.end)).toBe("west.a");
    expect(src.slice(related.start, related.end)).toBe("from walls");
  },
);

it("offers the point shape only outside strips", () => {
  const header = 'plan "P" { strip right at (0,0) gap 0 height 3000 { ';
  const offers = (s: string) => completion(s, s.length).some((c) => c.label === "from walls at");
  for (const start of ["room fr", "room id=r fr"]) {
    expect(offers(header + start)).toBe(false);
    expect(offers(header + "room size 3000 } " + start)).toBe(true);
    expect(offers('plan "P" { component wing() { ' + start)).toBe(true);
  }
});

it("locates the point and its wall in the imported component", () => {
  const lib = plan(`component wing() { ${shell}\nroom id=a from walls at (100,1000) }`);
  const world = makeVirtualWorld({ "wing.arch": lib });
  const src = plan('import "wing.arch": wing\nplace wing() as west at (8000,0)');
  const ds = compile(src, { world }).diagnostics;
  expect(ds.map((d) => d.code)).toEqual(["E_ROOM_SEED_WALL"]);
  const d = ds[0]!;
  expect(d).toMatchObject({ file: "wing.arch", instance: "west" });
  expect(lib.slice(d.span!.start, d.span!.end)).toBe("(100,1000)");
  const wall = d.relatedSpans![0]!;
  expect(wall.file).toBe("wing.arch");
  expect(lib.slice(wall.span.start, wall.span.end)).toContain("(0,0) (0,4000)");
});

it("keeps nested selections separate when two instances touch", () => {
  const src = plan(`component wing() { ${shell}\n${one} }
component block() { place wing() as inner at (500,0) }
place block() as west at (0,0)
place block() as east at (6000,0)`);
  const d = describe(src, { facts: ["depends"] });
  expect(d.ok).toBe(true);
  expect(d.rooms.map((r) => [r.id, r.bbox.x, r.net_area_m2])).toEqual([
    ["west.inner.a", 500, 22.04],
    ["east.inner.a", 6500, 22.04],
  ]);
  for (const side of ["west", "east"])
    expect(d.depends?.elements.find((e) => e.id === side + ".inner.a")?.on).toContain(side + ".inner.top");
});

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

it("reports a component's arc only once when another component also selects a room", () => {
  const arc = "arc (9000,0) radius 900 cw";
  const src = plan(`component curved() { ${shell}
wall exterior thickness 100 { (8000,0) ${arc} }
${one} }
component plain() { ${shell}\n${one} }
place curved() as west at (0,0)
place plain() as east at (12000,0)`);
  const ds = compile(src).diagnostics;
  expect(ds.map((d) => d.code)).toEqual(["E_ROOM_WALL_SHAPE"]);
  expect(ds[0]!.instance).toBe("west");
  const at = ds[0]!.span!;
  expect(src.slice(at.start, at.end)).toBe(arc);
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
  const read = issue(`${prior}\n${shell}\n${one.replace("1000", "p.left")}`, "E_ROOM_WALL_DEPENDENCY");
  expect(read.at).toBe("p.left");
  expect(read.d.message).toBe("The point must be independent of room measurements.");
  expect(read.related).toEqual(["from walls"]);
  expect(read.d.hints).toEqual(["Use coordinates or a binding independent of rooms."]);
  for (const x of [1000, 1100]) {
    const body = `${prior}\n${shell}\nlet px = ${x}\n${one.replace("1000", "px")}`;
    expect(compile(plan(body)).errors).toEqual([]);
  }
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
    const body = `${shell}\n${split.replace("{", `status ${status} {`)}\n${one}\n${two}`;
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
