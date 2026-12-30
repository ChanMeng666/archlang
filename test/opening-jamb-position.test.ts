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

it.each(["start", "end", "face start", "face end", "face a.top", "face.top", "face face.top"])(
  "round-trips the expression and the measured origin %s across line breaks",
  (origin) => {
    const src = source(`to + jamb from ${origin}\n to\n jamb`);
    expect(parse(src).diagnostics).toEqual([]);
    const printed = format(src);
    expect(printed).toContain(`at to + jamb from ${origin} to jamb width 800`);
    expect(parse(printed).diagnostics).toEqual([]);
  },
);

it.each([
  "center",
  "600",
  "50%",
  "axis 2",
  "axis.2",
  "corner a.top",
  "600 from start to jamb",
  "600 from sky.start",
  "600 from face sky.end",
])("does not extend %s with to jamb", (pos) => {
  expect(parse(source(`${pos} to jamb`)).diagnostics).toContainEqual(expect.objectContaining({ code: "E_PARSE" }));
});

it.each([
  ["600 from face end", "to"],
  ["600 from start to", "jamb"],
  ["600 from face a.top to", "jamb"],
])("points at the missing word after %s", (pos, word) => {
  const src = source(pos);
  const d = parse(src).diagnostics[0]!;
  expect(d.message).toContain(`"${word}"`);
  expect(d.span?.start).toBe(src.indexOf("width"));
});
