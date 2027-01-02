/**
 * What may stand in a declared clear zone (ADR 0029 §4, #2731): `clear front|sides <mm> [allow <kind> [within <mm>]]…`.
 *
 * - **The measure.** An allowed piece is no obstacle and everything else still is; `within` is read from the
 *   piece's own back edge, at every turn, mirror and `place` frame.
 * - **The facts.** `allowed` names what was let in, the same in every order the pieces are written.
 * - **The words.** Read only on the line of the token before them, never before `=` or `(`; every refusal of the
 *   design page is raised.
 * - **The catalogue's own clearance stays.**
 */

import { describe as suite, expect, it } from "vitest";
import { renderGbnf } from "../scripts/gen-gbnf.js";
import { CLEAR_ZONES } from "../src/ast.js";
import { ALLOW_KEPT, ALLOW_NO_KIND } from "../src/clause-order.js";
import { statementReads } from "../src/cursor-reads.js";
import { furnitureSummaries } from "../src/describe/furniture.js";
import { FIXTURE_CATEGORIES } from "../src/elements/fixtures-glyphs.js";
import { FURNITURE_CHECKS_ENTRIES } from "../src/error-catalog/furniture-checks.js";
import { FURNITURE_ENTRIES } from "../src/error-catalog/furniture.js";
import { KEYWORDS } from "../src/grammar/tokens.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { MODEL_RANGE_MM } from "../src/num-format.js";
import {
  compile,
  completion,
  describe as describePlan,
  format,
  lint,
  PLAN_JSON_SCHEMA,
  planJsonToArch,
  planToJson,
  resolvePlan,
} from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { SPEC_SIGNATURES } from "../src/spec-signatures.js";
import { allStoreysDigestWithDiagnostics, sha256 } from "./helpers/byte-identity-digest.js";

const room = (body: string): string => `plan "Bedroom" {
  units mm
  wall id=w exterior thickness 300 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=r at (0,0) size 6000x5000 label "Bedroom"
  door at (5000,5000) width 900 wall w hinge left swing in
${body}
}
`;
const bed = (clear: string): string => `  furniture id=b double_bed at (2250,150) size 1500x2000 in r ${clear}`;
const piece = (id: string, kind: string, x: number, y: number, w = 400, h = 400): string =>
  `  furniture id=${id} ${kind} at (${x},${y}) size ${w}x${h} in r`;
const WARDROBE = "  furniture id=robe wardrobe at (4350,1000) size 600x1200 rotate 90 in r";
const SIDES = "clear sides 750 allow bedside_table within 600";

/** The words of `seating … clear behind` that are kinds after `allow`. */
const SEATING_KINDS = ["behind", "bottom", "edge", "from", "overhang", "seating", "stools", "to", "top"];
/** A tall cabinet's `sections` and the words of its block, kinds after `allow` before it and after it. */
const SECTION_WORDS = ["cabinet", "drawer", "height", "microwave", "oven", "sections"];
/** The words of a shower's `drain channel … length`, kinds after `allow` as before the clause existed. */
const DRAIN_WORDS = ["channel", "drain", "length"];
const KEPT_KINDS = [...SEATING_KINDS, ...SECTION_WORDS, ...DRAIN_WORDS].sort();

const errors = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
const clearCodes = (src: string) =>
  lint(src)
    .map((d) => d.code)
    .filter((c) => c?.startsWith("W_FURN_CLEAR"));
/** The `clear` fact of one piece, after checking that the plan compiles. */
function fact(src: string, id = "b"): Record<string, { declared: number; measured: number; allowed?: string[] }> {
  expect(errors(src)).toEqual([]);
  return describePlan(src)!.furniture.find((f) => f.id === id)!.clear as never;
}

suite("what an `allow` lets in", () => {
  // [what stands on the right, its lines, measured, the obstacle the warning names, let in]
  const rows: [string, string[], number, string | null, string[]?][] = [
    ["a table by the head", [piece("t", "bedside_table", 3750, 150)], 750, null, ["t"]],
    ["the table and a wardrobe", [piece("t", "bedside_table", 3750, 150), WARDROBE], 600, "wardrobe", ["t"]],
    ["a table ending exactly 600 from the head", [piece("t", "bedside_table", 3750, 350)], 750, null, ["t"]],
    ["a table ending 601 from the head", [piece("t", "bedside_table", 3750, 351)], 0, "bedside_table"],
    ["a table halfway down", [piece("t", "bedside_table", 3750, 1200)], 0, "bedside_table"],
    ["an alias of the kind", [piece("t", "nightstand", 3750, 150)], 750, null, ["t"]],
    [
      "a wardrobe just beyond the table",
      [piece("t", "bedside_table", 3750, 150), piece("robe", "wardrobe", 4200, 150, 600, 600)],
      450,
      "wardrobe",
      ["t"],
    ],
    ["a chest of drawers", [piece("t", "chest_of_drawers", 3750, 150, 750, 450)], 0, "chest_of_drawers"],
    ["a wall", ["  wall partition thickness 100 { (4200,0) (4200,2000) }"], 400, "wall"],
    ["a column", ["  column at (3950,200) size 200x200"], 200, "column"],
  ];
  it.each(rows)("%s", (_, lines, measured, by, allowed) => {
    const src = room([bed(SIDES), ...lines].join("\n"));
    expect(fact(src)).toEqual({ sides: { declared: 750, measured, ...(allowed ? { allowed } : {}) } });
    const found = lint(src).filter((d) => d.code === "W_FURN_CLEAR_SIDES");
    expect(found.map((d) => d.message.includes(by ?? "nothing"))).toEqual(by === null ? [] : [true]);
  });

  it("without `within`, anywhere in the zone; on `front` too", () => {
    const half = piece("t", "bedside_table", 3750, 1200);
    expect(fact(room(`${bed("clear sides 750 allow bedside_table")}\n${half}`)).sides!.measured).toBe(750);
    const bench = piece("t", "bench", 2400, 2200, 1200, 400);
    expect(fact(room(`${bed("clear front 750")}\n${bench}`)).front!.measured).toBe(50);
    expect(fact(room(`${bed("clear front 750 allow bench")}\n${bench}`)).front).toEqual({
      declared: 750,
      measured: 750,
      allowed: ["t"],
    });
  });

  it("holds for its own zone and its own kind: chairs of other families stay obstacles", () => {
    const bench = piece("t", "bench", 2400, 2200, 1200, 400);
    expect(fact(room(`${bed("clear front 750 clear sides 750 allow bench")}\n${bench}`)).front!.measured).toBe(50);
    for (const kind of ["office_chair", "outdoor_chair", "armchair"])
      expect(fact(room(`${bed("clear sides 750 allow chair")}\n${piece("t", kind, 3850, 900)}`)).sides!.measured).toBe(
        100,
      );
  });

  it("a word no catalogue knows allows only itself, so a slip keeps the warning", () => {
    const table = piece("t", "bedside_table", 3750, 150);
    expect(clearCodes(room(`${bed("clear sides 750 allow bedsidetable")}\n${table}`))).toEqual(["W_FURN_CLEAR_SIDES"]);
  });

  it("a kind that stands past its `within` is told so; any other obstacle is not", () => {
    const said = (line: string) => lint(room(`${bed(SIDES)}\n${line}`)).find((d) => d.code === "W_FURN_CLEAR_SIDES")!;
    expect(said(piece("t", "nightstand", 3750, 351)).message).toContain(
      "(750 mm short). `nightstand` is allowed there, but this one reaches past `within 600`.",
    );
    expect(said(WARDROBE).message).toMatch(/\(150 mm short\)\.$/);
    expect(said(WARDROBE).hints![0]).not.toContain("within");
  });

  it.each([
    [350.8, 600.8, 0.3],
    [351.25, 601.25, 0.75],
    [2000, 2000, 1649.5], // The part beyond the foot moves too.
  ])("offers a move first and a precise edit for the table at y=%s", (y, reach, move) => {
    const src = room(`${bed(`${SIDES}.5`)}\n${piece("t", "nightstand", 3750, y)}`);
    const d = lint(src).find((d) => d.code === "W_FURN_CLEAR_SIDES")!;
    expect(d.message).toContain("but this one reaches past `within 600.5`.");
    const distance = Number(/^Move "t" back ([\d.]+) mm toward the back of "b"\.$/.exec(d.hints![0]!)![1]);
    expect(distance).toBe(move);
    const [, from, to] = /^On "b", change `([^`]+)` to `([^`]+)`\.$/.exec(d.hints![1]!)!;
    expect(from).toBe("allow bedside_table within 600.5");
    expect(to).toBe(`allow bedside_table within ${reach}`);
    for (const fixed of [src.replace(from!, to!), src.replace(`3750,${y}`, `3750,${y - distance}`)]) {
      expect(fact(fixed).sides).toEqual({ declared: 750, measured: 750, allowed: ["t"] });
      expect(clearCodes(fixed)).not.toContain("W_FURN_CLEAR_SIDES");
    }
  });

  it.each(["600", "600.0", "D"])("identifies which of two equal limits to raise for within %s", (limit) => {
    const clause = `clear sides 750 allow chair within 600 allow bedside_table within ${limit}`;
    const src = room(`  let D = 600\n${bed(clause)}\n${piece("t", "nightstand", 3750, 351)}`);
    const d = lint(src).find((d) => d.code === "W_FURN_CLEAR_SIDES")!;
    expect(d.hints![0]).toBe('Move "t" back 1 mm toward the back of "b".');
    expect(d.hints![1]).toBe(
      limit === "D"
        ? 'On "b", raise the `within` value for `allow bedside_table` to 601 mm.'
        : `On "b", change \`allow bedside_table within ${limit}\` to \`allow bedside_table within 601\`.`,
    );
    if (limit === "D") expect(d.message).not.toContain("within 600");
    expect(planToJson(src).json!.furniture[0]!.clear_allow!.sides).toEqual([
      { kind: "chair", within: 600 },
      { kind: "bedside_table", within: 600 },
    ]);
    const raised =
      limit === "D"
        ? src.replace("D = 600", "D = 601")
        : src.replace(`allow bedside_table within ${limit}`, "allow bedside_table within 601");
    for (const fixed of [raised, src.replace("3750,351", "3750,350")]) {
      expect(fact(fixed).sides!.allowed).toEqual(["t"]);
      expect(clearCodes(fixed)).not.toContain("W_FURN_CLEAR_SIDES");
    }
  });

  it("does not suggest moving the table into a chair", () => {
    const src = room(
      [bed(`${SIDES} allow chair`), piece("t", "nightstand", 3750, 900), piece("c", "chair", 3750, 200)].join("\n"),
    );
    const d = lint(src).find((d) => d.code === "W_FURN_CLEAR_SIDES")!;
    expect(d.hints![0]).toBe('On "b", change `allow bedside_table within 600` to `allow bedside_table within 1150`.');
    expect(clearCodes(src.replace("within 600", "within 1150"))).not.toContain("W_FURN_CLEAR_SIDES");
  });

  it("quotes the same reach in a turned, mirrored instance", () => {
    const src = `plan "Turn" {
  units mm
  component pair() {
    furniture id=b bed at (3000,3000) size 2000x900 rotate 90 mirror clear sides 750 allow nightstand within 600.5
    furniture id=t nightstand at (4399.2,3900) size 400x400
  }
  place pair() as p at (10000,10000) rotate 180 mirror x
}`;
    const d = lint(src).find((d) => d.code === "W_FURN_CLEAR_SIDES")!;
    expect(d.hints![0]).toBe('Move "p.t" back 0.3 mm toward the back of "p.b".');
    expect(d.hints![1]).toBe('On "p.b", change `allow nightstand within 600.5` to `allow nightstand within 600.8`.');
    for (const fixed of [src.replace("within 600.5", "within 600.8"), src.replace("4399.2", "4399.5")]) {
      expect(fact(fixed, "p.b").sides!.allowed).toEqual(["p.t"]);
      expect(clearCodes(fixed)).not.toContain("W_FURN_CLEAR_SIDES");
    }
  });

  it("`within` is held to a fraction of a millimetre", () => {
    const at = (y: number) => fact(room(`${bed(SIDES)}\n${piece("t", "bedside_table", 3750, y)}`)).sides;
    expect(at(349.99)).toEqual({ declared: 750, measured: 750, allowed: ["t"] });
    expect(at(350.01)).toEqual({ declared: 750, measured: 0 });
  });

  it("`within` follows a turn that `facing` or `against` gives", () => {
    // The back is on the right wall for both: the sofa faces the table to its left.
    for (const place of ["at (4950,1500) size 900x1800 facing tv", "against r.right offset 2400 size 1800x900"]) {
      const src = (x: number) =>
        room(`  furniture id=tv table at (1500,2000) size 600x800 in r
  furniture id=b sofa ${place} clear sides 500 allow side_table within 400
${piece("t", "side_table", x, 1100)}`);
      const right = 5850; // The wall's face.
      expect(fact(src(right - 400)).sides).toEqual({ declared: 500, measured: 500, allowed: ["t"] });
      expect(fact(src(right - 401)).sides!.measured).toBeLessThan(500);
      expect(fact(src(right - 401)).sides).not.toHaveProperty("allowed");
    }
  });

  it("a door blocked by an allowed piece is still reported by the door's own rule", () => {
    const codesOf = (clear: string) =>
      lint(
        room(`  furniture id=b double_bed at (2600,2850) size 1500x2000 rotate 180 in r ${clear}
${piece("t", "bedside_table", 4650, 4300)}`),
      ).map((d) => d.code);
    const codes = codesOf("clear sides 750 allow bedside_table");
    expect(codes).toContain("W_SWING_OBSTRUCTED");
    expect(codes.filter((c) => c === "W_SWING_OBSTRUCTED")).toEqual(
      codesOf("").filter((c) => c === "W_SWING_OBSTRUCTED"),
    );
  });

  it("`within` runs from the piece's own back in every frame", () => {
    // A bed whose back is at `rotate`'s edge, with a table 300 long beside each end of its left side.
    let seen = 0;
    for (const rotate of [0, 90, 180, 270])
      for (const own of ["", " mirror"])
        for (const turn of [0, 90, 180, 270])
          for (const flip of ["", " mirror x", " mirror y"]) {
            const across = rotate % 180 !== 0;
            const [w, h] = across ? [2000, 900] : [900, 2000];
            // One table at each end of the edges beside the back, touching the bed.
            const ends = across
              ? [
                  [3000, 3000 + h],
                  [3000 + w - 300, 3000 + h],
                ]
              : [
                  [3000 + w, 3000],
                  [3000 + w, 3000 + h - 300],
                ];
            // rotate 0 and 270 have the back at the low end of those edges.
            const atHead = rotate === 0 || rotate === 270 ? 0 : 1;
            const src = (end: number): string => `plan "T" {
  units mm
  component c() {
    furniture id=b bed at (3000,3000) size ${w}x${h} rotate ${rotate}${own} clear sides 500 allow nightstand within 300
    furniture id=t nightstand at (${ends[end]!.join(",")}) size 300x300
  }
  place c() as p at (20000,20000)${turn ? ` rotate ${turn}` : ""}${flip}
}
`;
            expect(fact(src(atHead), "p.b").sides).toEqual({ declared: 500, measured: 500, allowed: ["p.t"] });
            expect(fact(src(1 - atHead), "p.b").sides).toEqual({ declared: 500, measured: 0 });
            seen++;
          }
    expect(seen).toBe(96);
  });
});

suite("`allowed` does not depend on the order the pieces are written in", () => {
  const orders = (xs: string[]): string[][] =>
    xs.length < 2 ? [xs] : xs.flatMap((x, i) => orders(xs.filter((_, j) => j !== i)).map((r) => [x, ...r]));

  it("two tables and a wardrobe, in all 24 orders of the four pieces", () => {
    const lines = [
      bed(SIDES),
      piece("t1", "bedside_table", 1850, 150),
      piece("t2", "bedside_table", 3750, 150),
      WARDROBE,
    ];
    for (const order of orders(lines)) {
      const written = order.flatMap((l) => /id=(t\d)/.exec(l)?.[1] ?? []);
      expect(fact(room(order.join("\n"))).sides).toEqual({ declared: 750, measured: 600, allowed: written });
    }
  });

  it("a piece no nearer than the obstacle is not listed: it changed nothing", () => {
    const src = room(
      [
        bed("clear sides 750 allow bedside_table"),
        piece("near", "wardrobe", 3850, 1000, 600, 600),
        piece("t", "bedside_table", 4150, 200, 300, 300),
      ].join("\n"),
    );
    expect(fact(src).sides).toEqual({ declared: 750, measured: 100 });
  });
});

suite("allowed ids in source order", () => {
  it.each([50, 51, 57])("reports the first ids of %i qualifying pieces per zone and storey", (n) => {
    const ids = Array.from({ length: n }, (_, i) => `p${n - i}`);
    const level = (zone: string) =>
      [
        `furniture id=b bed at (2000,1000) size 900x2000 clear ${zone} 750 allow nightstand`,
        // These precede the qualifying pieces but are level with or behind the obstruction.
        "furniture id=block wardrobe at (1500,1200) size 100x100",
        "furniture id=tie nightstand at (3300,1200) size 100x100",
        "furniture id=far nightstand at (3400,1200) size 100x100",
        ...ids.map((id, i) => {
          const at = zone === "front" ? `${2000 + i * 15},3000` : `${i % 2 ? 1900 : 2900},${1000 + i * 20}`;
          return `furniture id=${id} nightstand at (${at}) size 10x10`;
        }),
      ].join("\n");
    const src = `plan "Lists" { units mm
  level 1 { ${level("sides")} }
  level 2 { ${level("front")} }
}`;
    expect(errors(src)).toEqual([]);
    const { furniture, levels } = describePlan(src)!;
    const list = { declared: 750, allowed: ids.slice(0, 50), ...(n > 50 ? { allowed_omitted: n - 50 } : {}) };
    expect(furniture[0]!.clear).toEqual({ sides: { ...list, measured: 400 } });
    expect(levels![0]!.furniture[0]!.clear).toEqual(furniture[0]!.clear);
    expect(levels![0]!.furniture[0]!.clear!.sides!.allowed).not.toBe(furniture[0]!.clear!.sides!.allowed);
    expect(levels![1]!.furniture[0]!.clear).toEqual({ front: { ...list, measured: 750 } });
  });

  it("counts a piece spanning both strips once", () => {
    const src = room(`${bed("clear sides 750 allow bench")}\n${piece("span", "bench", 1750, 500, 2500, 100)}`);
    expect(fact(src).sides).toEqual({ declared: 750, measured: 750, allowed: ["span"] });
  });

  it("bounded work", () => {
    const read = (id: string) => {
      const src = room(`${bed(SIDES)}\n${piece(id, "nightstand", 3750, 150)}`);
      const { ir } = resolvePlan(src);
      const pieces = ir!.elements.filter((e) => e.kind === "furniture");
      return furnitureSummaries(pieces, [], [], [], { left: 0 }, { left: 0 })[0]!.clear;
    };
    expect(read("t")).toEqual({ sides: { declared: 750, measured: 750, allowed: ["t"] } });
    expect(read("t".repeat(1200))).toEqual({ sides: { declared: 750, measured: 750, allowed_omitted: 1 } });

    const src = room(`${bed(SIDES)}
${piece("t", "nightstand", 3750, 150)}
  for i in 0..1200 { furniture chair at (6000+i,3000) size 10x10 }`);
    const { ir } = resolvePlan(src);
    const furniture = ir!.elements.filter((e) => e.kind === "furniture");
    expect(furniture.length).toBeGreaterThan(1200);
    expect(furnitureSummaries(furniture, [], [], [], { left: 0 }, { left: 0 })[0]!.clear).toEqual({
      sides: { declared: 750, measured: 750, allowed: ["t"] },
    });
  });
});

suite("allow in the editor and Plan JSON", () => {
  const line = (zone: string, kind: string) => `furniture bed at (0,0) size 900x1900 clear ${zone} 750 allow ${kind}`;
  const plan = (zone: string, kind: string) => `plan "P" { units mm\n${line(zone, kind)}\n}`;
  const labels = (marked: string) => completion(marked.replaceAll("|", ""), marked.indexOf("|")).map((i) => i.label);

  it("offers exactly the catalogue entries that compile in the slot", () => {
    const candidates = new Set([...FIXTURE_CATEGORIES, ...ALLOW_KEPT]);
    const rejected = [...candidates].filter((kind) => errors(plan("right", kind)).length > 0);
    expect(rejected.sort()).toEqual(["any", "column", "door", "mirror", "wall"]);
    const accepted = FIXTURE_CATEGORIES.filter((kind) => !rejected.includes(kind));
    for (const zone of CLEAR_ZONES) {
      expect(labels(plan(zone, "|"))).toEqual(accepted);
      expect(labels(plan(zone, "be|d"))).toEqual(accepted);
      const slot = PLAN_JSON_SCHEMA.properties.furniture.items.properties.clear_allow.properties[zone];
      const kind = slot.items.properties.kind;
      expect(Object.keys(kind).sort()).toEqual(["description", "type"]);
      expect(kind.description).toContain("your own");
      const examples = /such as ([a-z_]+) or ([a-z_]+)/.exec(kind.description);
      expect(examples).not.toBeNull();
      for (const word of examples!.slice(1)) expect(accepted).toContain(word);
    }
    expect(labels(plan("right", "be|d allow nightstand"))).not.toContain("bedside_table");
    expect(labels(plan("right", "bed |"))).not.toContain("bedside_table");
    expect(labels(plan("right", "bed|side_table"))).toContain("nightstand");
  });

  it("checks the v1 schema's reserved words and the JSON reader against source in every zone", () => {
    const kinds = new Set([
      ...Object.values(KEYWORDS).flat(),
      ...FIXTURE_CATEGORIES,
      ...ALLOW_KEPT,
      ...ALLOW_NO_KIND,
      "my_own",
      "west.cot",
      "axis.3",
      "top-left",
    ]);
    const refused = [...kinds].filter((kind) => errors(plan("right", kind)).length > 0).sort();
    const slots = PLAN_JSON_SCHEMA.properties.furniture.items.properties.clear_allow.properties;
    for (const zone of CLEAR_ZONES) {
      const note = slots[zone].items.properties.kind.description;
      expect(note.split("rejects ")[1]?.slice(0, -1).split(", ").sort()).toEqual(refused);
      const { json } = planToJson(plan(zone, "chair"));
      const entry = json!.furniture[0]!.clear_allow![zone]![0]!;
      for (const kind of kinds) {
        entry.kind = kind;
        const codes = planJsonToArch(json).diagnostics.map((d) => d.code);
        expect(codes, `${zone} ${kind}`).toEqual(refused.includes(kind) ? ["E_JSON_SCHEMA"] : []);
      }
    }
  });

  it("inserts a kind before a touching within and reads the rest of its zone", () => {
    const marked = plan("right", "|within 600 allow nightstand");
    const items = labels(marked);
    expect(items).toContain("chair");
    expect(items).not.toContain("wall");
    expect(items).not.toContain("bedside_table");
    expect(items).not.toContain("nightstand");
  });

  it("keeps families separate by zone in unfinished nested statements", () => {
    const src = `plan "P" { component c(d) { for i in 0..2 {
      furniture bed at (i*2000,0) size 900x1900 clear left d allow chair clear right d+1 allow nightstand within d allow |`;
    const items = labels(src);
    expect(items).toContain("chair");
    expect(items).not.toContain("nightstand");
    expect(items).not.toContain("bedside_table");
    expect(items).not.toContain("wall");
  });

  it("does not open a kind slot in expressions, comments, labels or across a line break", () => {
    for (const body of [
      "let allow = 10 let x = allow |",
      "furniture bed at (0,0) clear right allow |",
      "furniture bed at (0,0) clear right 750 allow |()",
      'furniture bed at (0,0) label "allow |"',
      "# allow |",
      ...["\n", "\r", "\r\n"].map((eol) => line("front", `${eol}|`)),
    ]) {
      expect(labels(`plan "P" { ${body} }`), body).not.toContain("bedside_table");
    }
  });
});

suite("the words", () => {
  it("explains which kinds may stand in a side zone and how to fix the clause", () => {
    expect(FURNITURE_CHECKS_ENTRIES.W_FURN_CLEAR_SIDES.cause).toContain("`allow <kind> [within <mm>]` does not count");
    expect(FURNITURE_ENTRIES.E_FURN_CLEAR.fix).toContain("name a furniture kind after `allow`");
  });

  it.each(["wall", "column"])("refuses %s on both zones in source and Plan JSON", (kind) => {
    for (const zone of ["front", "sides"] as const) {
      const clause = `clear ${zone} 750`;
      const src = room(bed(`${clause} allow ${kind}`));
      expect(errors(src).map((d) => d.code)).toEqual(["E_FURN_CLEAR"]);
      const { json } = planToJson(room(bed(clause)));
      json!.furniture[0]!.clear_allow = { [zone]: [{ kind }] };
      const { diagnostics } = planJsonToArch(json);
      expect(diagnostics.map((d) => d.code)).toEqual(["E_JSON_SCHEMA"]);
      expect(diagnostics[0]!.message).toContain(`/furniture/0/clear_allow/${zone}/0/kind:`);
    }
    expect(FURNITURE_ENTRIES.E_FURN_CLEAR.cause).toContain(`\`allow ${kind}\``);
  });

  it("the grammar names the parser and resolver exceptions to an allow identifier", () => {
    const lines = renderGbnf().split("\n");
    for (const [stage, words] of [
      ["parser", ALLOW_NO_KIND],
      ["resolver", ALLOW_KEPT],
    ] as const) {
      const prefix = `# After allow, the ${stage} refuses `;
      const note = lines.find((l) => l.startsWith(prefix));
      expect(note?.slice(prefix.length, -1).split(", ")).toEqual([...words]);
    }
  });

  it.each([
    ["clear sides 750 allow", "E_PARSE"],
    ["clear sides 750 allow within 600", "E_PARSE"],
    ['clear sides 750 allow label "x"', "E_PARSE"],
    ["clear sides 750 allow mirror", "E_PARSE"],
    ["clear sides 750 allow\n  chair", "E_PARSE"],
    ["allow chair", "E_PARSE"],
    ["clear sides 750 rotate 0 allow chair", "E_PARSE"],
    ["clear sides 750\n  allow chair", "E_PARSE"],
    ["clear sides 750 allow chair\n  within 600", "E_PARSE"],
    ["clear sides 750 allow chair within (600)", "E_UNKNOWN_COMPONENT"],
    ["clear sides 750 allow any", "E_FURN_CLEAR"],
    ["clear sides 750 allow door", "E_FURN_CLEAR"],
    ["clear sides 750 allow chair allow chair", "E_FURN_CLEAR"],
    ["clear sides 750 allow bedside_table allow nightstand", "E_FURN_CLEAR"],
    ["clear sides 750 allow chair within 0", "E_FURN_CLEAR"],
    ["clear sides 750 allow chair within -5", "E_FURN_CLEAR"],
    [`clear sides 750 allow chair within ${MODEL_RANGE_MM + 1}`, "E_FURN_CLEAR"],
    ["clear front 750 allow bench within 600", "E_FURN_CLEAR"],
  ])("refuses `%s`", (clause, code) => {
    expect(errors(room(bed(clause))).map((d) => d.code)).toEqual([code]);
  });

  it("no clause word of the statement is a kind, in the source or in Plan JSON", () => {
    // Every word the grammar writes on a furniture line, so a clause added to it has to be answered here.
    const line = SPEC_SIGNATURES.furniture!.forms[0]!.usage;
    const words = new Set(line.replace(/<[^>]*>|"[^"]*"|\([^()]*,[^()]*\)|WxH/g, " ").match(/[a-z_]+/g));
    for (const w of ["furniture", "front", "sides", "corners", "wall", "left", "right", "a", "x", "y", "mm"])
      words.delete(w);
    // The one exception: plans used `seating` and its clause's words as kinds before the clause existed, so each stays
    // one, and `seating` is the clause only with a side after it (the next test). So with `sections` and its `height`.
    expect([...words].filter((w) => !ALLOW_NO_KIND.has(w)).sort()).toEqual(KEPT_KINDS);
    expect(ALLOW_NO_KIND.size).toBeGreaterThanOrEqual(words.size - KEPT_KINDS.length);
    for (const w of ALLOW_NO_KIND) expect(errors(room(bed(`clear sides 750 allow ${w}`))).length, w).toBeGreaterThan(0);
    for (const kind of [...ALLOW_NO_KIND, ...ALLOW_KEPT]) {
      const { json } = planToJson(room(bed("clear sides 750")));
      json!.furniture[0]!.clear_allow = { sides: [{ kind }] };
      expect(
        planJsonToArch(json).diagnostics.map((d) => d.code),
        kind,
      ).toContain("E_JSON_SCHEMA");
    }
  });

  it.each(KEPT_KINDS)("`allow %s` names a kind, in the source and in Plan JSON", (kind) => {
    const src = room(`${bed(`clear sides 750 allow ${kind}`)}\n${piece("p", kind, 1700, 1000)}`);
    expect(errors(src)).toEqual([]);
    expect(describePlan(src).furniture[0]!.clear!.sides!.allowed).toEqual(["p"]);
    const { json } = planToJson(src);
    expect(json!.furniture[0]!.clear_allow).toEqual({ sides: [{ kind }] });
    expect(compile(planJsonToArch(json).source!).svg).toBe(compile(src).svg);
  });

  it("`allow seating` with a side after it is the clause, and lacks its kind", () => {
    for (const side of ["top", "right", "bottom", "left", "edge"])
      expect(
        errors(room(bed(`clear sides 750 allow seating ${side} stools 2 overhang 300`))).map((d) => d.message),
      ).toEqual([expect.stringContaining("Expected a kind of furniture after `allow`")]);
    // On the next line it is a statement of its own, and a clause may still follow the kind.
    for (const after of ["within 600", 'label "Bed"', "\n  top = 2"])
      expect(errors(room(`  let top = 1\n${bed(`clear sides 750 allow seating ${after}`)}`)), after).toEqual([]);
  });

  it("`allow sections` with its height after it is the block, and lacks its kind", () => {
    const allowed = (after: string) => errors(room(bed(`clear sides 750 allow sections ${after}`)));
    // What is left of the block is then no statement, and says so after it.
    expect(allowed("height 600 { oven height 600 }")[0]!.message).toContain(
      "Expected a kind of furniture after `allow`",
    );
    for (const after of ["within 600", 'label "Bed"', ""]) expect(allowed(after), after).toEqual([]);
  });

  it("`allow sections` and then a storey's `height` stay a kind and a statement", () => {
    const wide = (rest: string) => room(bed(`clear sides 600 allow sections${rest}`));
    for (const height of ["3000", "2 * (1000 + 500)", "if true { 3000 } else { 1 }"]) {
      const src = wide(` height ${height}`);
      expect(errors(src), height).toEqual([]);
      const apart = compile(wide(`\n  height ${height}`));
      expect(compile(src).svg, height).toBe(apart.svg);
      // The value with a `{` after it is the block, which a list cannot name.
      expect(errors(wide(` height ${height} { oven height ${height} }`))[0]!.message, height).toContain(
        "Expected a kind of furniture after `allow`",
      );
    }
  });

  it("the list is charged, a step for each entry, and a plan without one pays nothing", () => {
    const steps = (clear: string) => {
      const { ir, levels } = resolvePlan(room(bed(clear)));
      return evaluationSteps({ ir: ir!, levels });
    };
    const kinds = ["chair", "bench", "wardrobe", "desk", "sofa"].map((k) => ` allow ${k}`);
    const none = steps("clear sides 750");
    for (let n = 1; n <= kinds.length; n++)
      expect(steps(`clear sides 750${kinds.slice(0, n).join("")}`) - none, `${n}`).toBe(n);
  });

  it("the refusal is on the `allow` clause, and the hint for `within (600)` says what to write", () => {
    const src = room(bed("clear sides 750 allow chair allow any"));
    const { span } = errors(src)[0]!;
    expect(src.slice(span!.start, span!.end)).toBe("allow any");
    const hint = errors(room(bed("clear sides 750 allow chair within (600)")))[0]!.hints!.join(" ");
    expect(hint).toContain("`within 600`");
  });

  it("a statement that begins with either word stays one, on the line or the next", () => {
    const own = "  let allow = 1\n  let within = 2\n";
    for (const gap of [" ", "\n  "])
      for (const word of ["allow", "within"])
        expect(errors(room(`${own}${bed(`clear front 700 allow bench${gap}${word} = 5`)}`))).toEqual([]);
    const called = `  component allow() { furniture chair at (300,300) size 400x400 }\n${bed("clear front 700 allow()")}`;
    expect(errors(room(called))).toEqual([]);
    expect(describePlan(room(called))!.furniture).toHaveLength(2);
  });

  it("the names in `within` are read, and `fmt` keeps the clause", () => {
    const src = room(`  let D = 600\n${bed("clear sides 750 allow bedside_table within D allow chair")}`);
    const node = parse(src, BUILTIN_REGISTRY).plan!.body.find((s) => s.kind === "furniture")!;
    expect(JSON.stringify(statementReads(node))).toContain('"name":"D"');
    expect(format(src)).toContain("clear sides 750 allow bedside_table within D allow chair in r");
    expect(format(format(src))).toBe(format(src));
  });
});

suite("the catalogue's own clearance stays", () => {
  it("a WC cannot be cleared by allowing what stands in front of it", () => {
    const src = (clear: string) =>
      room(`  furniture wc at (2000,150) size 400x700 in r ${clear}\n${piece("c", "chair", 2000, 1050)}`);
    expect(clearCodes(src("clear front 700"))).toEqual(["W_FURN_CLEAR_FRONT"]);
    expect(clearCodes(src("clear front 700 allow chair"))).toEqual(["W_FURN_CLEARANCE"]);
    expect(clearCodes(src("clear front 700 allow bin")).sort()).toEqual(["W_FURN_CLEARANCE", "W_FURN_CLEAR_FRONT"]);
  });
});

suite("it draws nothing, and Plan JSON carries it", () => {
  it("keeps a plan with both clear zones byte-identical to 9abca5528, before allow", () => {
    const plan = `plan "Clearance" {
  units mm
  furniture id=b bed at (2000,1000) size 900x2000 clear front 700 clear sides 750
  furniture id=t bedside_table at (3000,1100) size 400x400
  furniture id=p bench at (2100,3200) size 700x400
}
`;
    expect(errors(plan)).toEqual([]);
    expect(clearCodes(plan)).toEqual(["W_FURN_CLEAR_FRONT", "W_FURN_CLEAR_SIDES"]);
    expect(allStoreysDigestWithDiagnostics({ compile, describe: describePlan, lint }, plan)).toBe(
      "a82439f4398a2138c885bd7cdc9bd503aab39e93aa2e9cd39f7997a23d065e56",
    );
    expect(sha256(JSON.stringify(planToJson(plan)))).toBe(
      "cd902dc2db282e96312187d5217536c8a524e137c62bce43dcebe4d21fa2a12e",
    );
    expect(sha256(format(plan))).toBe("6d19b9eb00d911e9fb48f2128ca6fa6ad32a95d31d529ac7e3e9e5b6102725d1");
  });

  const src = room(
    `${bed("clear front 700 allow bench clear sides 750 allow bedside_table within 600 allow chair")}\n${piece("t", "bedside_table", 3750, 150)}`,
  );
  it("the drawing is the one without the clause", () => {
    expect(compile(src, { noCache: true }).svg).toBe(
      compile(src.replace(/ allow [^\n]*? in r/, " in r"), { noCache: true }).svg,
    );
  });

  it("round-trips", () => {
    const { json } = planToJson(src);
    expect(json!.furniture[0]).toMatchObject({
      clear_front: 700,
      clear_sides: 750,
      clear_allow: { front: [{ kind: "bench" }], sides: [{ kind: "bedside_table", within: 600 }, { kind: "chair" }] },
    });
    expect(json!.furniture[1]).not.toHaveProperty("clear_allow");
    const back = planJsonToArch(json);
    expect(back.diagnostics).toEqual([]);
    expect(planToJson(back.source!).json).toEqual(json);
  });

  it.each([
    [{ clear_allow: { sides: [{ kind: "chair" }] } }, "clear_allow/sides"],
    [{ clear_allow: [] }, "clear_allow"],
    [{ clear_sides: 750, clear_allow: { sides: {} } }, "clear_allow/sides"],
    [{ clear_sides: 750, clear_allow: { sides: [{ kind: "two words" }] } }, "clear_allow/sides/0/kind"],
    [{ clear_sides: 750, clear_allow: { sides: [{ kind: "mirror" }] } }, "clear_allow/sides/0/kind"],
    [{ clear_sides: 750, clear_allow: { sides: [{ kind: "chair", within: 0 }] } }, "clear_allow/sides/0/within"],
    [{ clear_front: 750, clear_allow: { front: [{ kind: "bench", within: 5 }] } }, "clear_allow/front/0/within"],
  ])("refuses %j", (fields, path) => {
    const { json } = planToJson(room(piece("b", "bed", 2250, 150, 900, 2000)));
    Object.assign(json!.furniture[0]!, fields);
    const { diagnostics } = planJsonToArch(json);
    expect(diagnostics.map((d) => d.code)).toContain("E_JSON_SCHEMA");
    expect(diagnostics.some((d) => d.message.includes(`/furniture/0/${path}:`))).toBe(true);
  });
});
