/** Point-selected rooms, from source to the final storey (RM9.702). */
import { expect, it } from "vitest";
import { compile, format } from "../src/index.js";
import { completion } from "../src/lsp.js";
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
  expect(completion(prefix, prefix.length)).toContainEqual(
    expect.objectContaining({ insertText: "from walls at (1000, 1000)" }),
  );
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
