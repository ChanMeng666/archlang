/** Near-jamb positions are local to a length offset. The old examples share the full
 * lawDigest pins (including Scenes and step counts) in room-clear-byte-identity.test.ts. */
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { format } from "../src/format.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { parse } from "../src/parser.js";
import { resolveAll } from "../src/resolve-full.js";
import { lawDigest } from "./helpers/law-digest.js";

const wall = "wall id=w partition thickness 100 { (0,0) (4000,0) }";
const source = (pos: string) => `plan "北" { ${wall} window on w at ${pos} width 800 }`;

it("keeps to, face and jamb as names, including the old centre and step count", () => {
  const src =
    'plan "旧" { let to = 1000 let face = 200 let jamb = 150 wall id=to partition thickness 100 { (0,0) (4000,0) } window id=jamb on to at to + face + jamb from start width 800 }';
  const result = resolveAll(parse(src).plan!);
  expect(compile(src).errors).toEqual([]);
  expect(evaluationSteps(result)).toBe(73);
  // Measured on c2530c28c with this helper.
  expect(lawDigest({ compile, describe, lint, stepsOf: () => evaluationSteps(result) }, src, undefined)).toBe(
    "fd013f777543e2d8fd15a8a0fc1e9e609077931d1b61ab54848fcaa01871f362",
  );
});

it.each(["to", "jamb", "face"])("allows a call and an assignment named %s after a complete position", (name) => {
  const src = `plan "Old" {
    let ${name} = 1000
    component ${name}() { column at (0,0) size 300x300 }
    ${wall}
    window on w at ${name} from start width 800
    ${name} = 2000
    window on w at ${name} from start width 800
    ${name}()
  }`;
  expect(compile(src).errors).toEqual([]);
  expect(
    resolveAll(parse(src).plan!)
      .ir.elements.filter((e) => e.kind === "window")
      .map((e) => e.at.x),
  ).toEqual([1000, 2000]);
});

it("refuses a wall and room-edge collision and leaves open between without positions", () => {
  const src = `plan "Ambiguous" {
    room id=a at (0,0) size 4000x3000
    component wing() { wall id=top exterior thickness 200 { (0,0) (4000,0) } }
    place wing() as a at (0,0)
    window on a.top at 600 from start to jamb width 800
  }`;
  expect(compile(src).diagnostics.map((d) => d.code)).toContain("E_DATUM_NAME");
  expect(
    parse(
      'plan "p" { walls from rooms exterior 200 partition 100 { open between a and b at 600 from end to jamb } }',
    ).diagnostics.map((d) => d.code),
  ).toContain("E_PARSE");
});

it("keeps near-jamb diagnostics within bounded work", () => {
  const src = source("600 from " + "x".repeat(60000) + ".top to jamb");
  const result = compile(src);
  expect(result.diagnostics.map((d) => d.code)).toContain("E_UNKNOWN_REF");
  expect(JSON.stringify(result.diagnostics).length).toBeLessThan(1000);
});

it.each([
  "start",
  "end",
  "face start",
  "face end",
  "face a.top",
  "face.top",
  "face face.top",
  "sky.start",
  "sky.end",
  "face.end",
])("round-trips the expression and the measured origin %s across line breaks", (origin) => {
  const src = source(`to + jamb from ${origin}\n to\n jamb`);
  expect(parse(src).diagnostics).toEqual([]);
  const printed = format(src);
  expect(printed).toContain(`at to + jamb from ${origin} to jamb width 800`);
  expect(parse(printed).diagnostics).toEqual([]);
});

it.each([
  "center",
  "600",
  "50%",
  "axis 2",
  "axis.2",
  "corner a.top",
  "600 from start to jamb",
  "600 from sky.middle",
  "600 from face sky.end",
])("does not extend %s with to jamb", (pos) => {
  expect(parse(source(`${pos} to jamb`)).diagnostics).toContainEqual(expect.objectContaining({ code: "E_PARSE" }));
});

it.each([
  ["600 from face end", "to"],
  ["600 from sky.start", "to"],
  ["600 from sky.end to", "jamb"],
  ["600 from start to", "jamb"],
  ["600 from face a.top to", "jamb"],
])("points at the missing word after %s", (pos, word) => {
  const src = source(pos);
  const d = parse(src).diagnostics[0]!;
  expect(d.message).toContain(`"${word}"`);
  expect(d.span?.start).toBe(src.indexOf("width"));
});

it("distinguishes missing and competing supports from a missing perpendicular face", () => {
  const read = (bodies: string) =>
    compile(`plan "P" {
    room id=a at (0,0) size 4000x3000
    wall exterior thickness 200 { (0,0) (0,3000) }
    ${bodies}
    window on a.top at 900 from face start to jamb width 800
  }`).diagnostics.find((d) => d.code === "E_OPENING_DATUM")?.message;
  const top = "wall exterior thickness 200 { (0,0) (4000,0) }";
  expect(read(top.replace("(0,0)", "(500,0)"))).toContain("No wall continues");
  expect(read(top + " wall exterior thickness 200 { (0,0) (500,0) }")).toContain("Several walls continue");
  expect(read(top)).toBeUndefined();
});
