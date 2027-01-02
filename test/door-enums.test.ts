/**
 * The door `hinge` / `swing` value sets have ONE source — `DOOR_ENUMS` in
 * `src/grammar/tokens.ts` — and this file is what keeps it that way.
 *
 * Before the refactor the two pairs were hand-kept in six places: the parser's inline
 * check and the resolver's `set door(…)` allow-list (`src/elements/door.ts`), the Plan
 * JSON validator and the Plan JSON schema (`src/plan-json/`), `scripts/gen-gbnf.ts`'s
 * door productions and `scripts/gen-llm-spec.ts`'s door grammar line. The last two are
 * the dangerous ones and the reason this test exists: a literal typed INSIDE a generator
 * reproduces the same wrong text forever while `npm run check:drift` stays green, because
 * the gate compares a generator's output to the committed file — it proves reproducibility,
 * never correctness. That is exactly how MCP 0.2.2 shipped a GBNF grammar that could not
 * decode `polygon`/`arc`.
 *
 * So three properties are pinned here:
 *
 *  1. **No seventh copy.** Modelled on the `EM_PER_CHAR` pin in `dim-stagger.test.ts`: a
 *     list of the files that used to hold a copy (the resolver's read from `src/ir/`), and only
 *     the source file may still spell one out.
 *  2. **Both generators fail LOUDLY** when a door clause has no rendering — proved by
 *     calling each guard on a synthetic table, not by trusting a comment.
 *  3. **The weld to `KEYWORDS.enum`** — the highlighting bucket must contain every value,
 *     so a new one can never ship unhighlighted.
 */

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, planFromJson } from "../src/index.js";
import {
  DOOR_ENUMS,
  DOOR_HINGE_NEAR,
  DOOR_KIND_CLAUSES,
  DOOR_KINDS,
  DOOR_LIFTS,
  DOOR_SWING_BUILDING,
  KEYWORDS,
  enumList,
} from "../src/grammar/tokens.js";
import { assertClauseShapes, assertDoorVocab, renderGbnf } from "../scripts/gen-gbnf.js";
import { ORDER_FREE_STATEMENTS } from "../src/clause-order-lists.js";
import { assertDoorEnumsRendered, doorKindClauses, ELEMENT_GRAMMAR } from "../scripts/gen-llm-spec.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (...p: string[]): string => readFileSync(join(__dirname, ...p), "utf8");

/** The one file allowed to spell a door value set out. */
const SOURCE = "../src/grammar/tokens.ts";
/** The resolver: `src/ir.ts` and every stage under `src/ir/`, read from the directory, so a
 *  stage split out of `ir.ts` stays under the scan. */
const IR_MODULES = [
  "../src/ir.ts",
  ...readdirSync(join(__dirname, "../src/ir"))
    .filter((f) => f.endsWith(".ts"))
    .sort()
    .map((f) => `../src/ir/${f}`),
];
/** Plan JSON: `src/plan-json.ts` and every module under `src/plan-json/`, read from the
 *  directory, so a module split out of it stays under the scan. */
const PLAN_JSON_MODULES = [
  "../src/plan-json.ts",
  ...readdirSync(join(__dirname, "../src/plan-json"))
    .filter((f) => f.endsWith(".ts"))
    .sort()
    .map((f) => `../src/plan-json/${f}`),
];
/** The call sites outside the resolver that used to keep their own copy (Plan JSON's: its
 *  validator and its schema). */
const CALL_SITES = [
  "../src/elements/door.ts",
  "../src/plan-json/from-json.ts",
  "../src/plan-json/schema.ts",
  "../scripts/gen-gbnf.ts",
  "../scripts/gen-llm-spec.ts",
  "../src/ast.ts",
  "../src/geometry.ts",
  "../src/fix-producers.ts",
];
/** Every file the copy scan reads: the source, the call sites, the resolver and Plan JSON. */
const FILES = [...new Set([SOURCE, ...CALL_SITES, ...IR_MODULES, ...PLAN_JSON_MODULES])];
/** The scanned files that import the table (`grammar/tokens`), the source excepted. A Plan JSON
 *  module other than its two call sites is scanned for copies but not asked to read a door value:
 *  it may import the table for another token list (`emit.ts` reads `TITLE_FIELDS`). */
const IMPORTERS = FILES.filter(
  (f) =>
    f !== SOURCE && (!PLAN_JSON_MODULES.includes(f) || CALL_SITES.includes(f)) && /grammar\/tokens\.js/.test(read(f)),
);

/**
 * The spellings a copy of a two-value set takes in this tree: a TS union or a literal
 * array (`"left" | "right"` / `["left", "right"]`), a GBNF alternation (same shape), and
 * the prose form the spec generator emits (`left|right`). A line counts as a copy only
 * when it is also ABOUT a door clause — `left`/`right` are equally a `strip` direction, a
 * furniture `side` and a `north` bearing, and those legitimately keep their own lists.
 */
function copyLines(text: string): string[] {
  const sets = [...Object.values(DOOR_ENUMS), DOOR_LIFTS, DOOR_HINGE_NEAR, DOOR_KINDS, DOOR_SWING_BUILDING].map((v) => [
    ...v,
  ]);
  const patterns = sets.map((v) => new RegExp(`"${v.join('"\\s*[|,]\\s*"')}"|\\b${v.join("\\|")}\\b`));
  return (
    text
      .split(/\r?\n/)
      // Prose comments are out of scope: a stale comment misleads a reader, but only an
      // EXECUTABLE copy can make the parser, the schema or a generated grammar disagree
      // about what the language accepts. So strip trailing `//` and skip doc-comment lines.
      .map((line) => (/^\s*(\*|\/\*)/.test(line) ? "" : line.replace(/\/\/.*$/, "")))
      .filter((line) => /hinge|swing|slide|lift|door.?kind/i.test(line) && patterns.some((p) => p.test(line)))
  );
}

suite("door enums — one source, six call sites", () => {
  it("is the only file that spells a door value set out", () => {
    const hits = FILES.filter((f) => copyLines(read(f)).length > 0);
    expect(hits).toEqual([SOURCE]);
  });

  it("detects a copy when one is planted (the pin is not vacuously green)", () => {
    expect(copyLines('  hinge?: "left" | "right";')).toHaveLength(1);
    expect(copyLines('          swing: { enum: ["in", "out"] },')).toHaveLength(1);
    expect(copyLines("  door … [hinge left|right] …")).toHaveLength(1);
    expect(
      copyLines(
        '  doorKind?: "hinged" | "sliding" | "barn" | "bifold" | "pocket" | "garage" | "double" | "glazed_sliding";',
      ),
    ).toHaveLength(1);
    expect(copyLines('  slide?: "left" | "right";')).toHaveLength(1);
    // …and stays quiet on the other enums that happen to share members.
    expect(copyLines('  side?: "left" | "right";')).toHaveLength(0);
    expect(copyLines('["strip-dir", `"right" | "left" | "down" | "up"`],')).toHaveLength(0);
  });

  it("routes every call site through the table", () => {
    // Every former call site imports the table, and so does the resolver module that holds the
    // IR's door types; a resolver module that reads no door value is not asked to.
    for (const f of [...CALL_SITES, "../src/ir/types.ts"]) expect(IMPORTERS, f).toContain(f);
    for (const f of IMPORTERS) {
      const src = read(f);
      // Either the values (DOOR_ENUMS) or the derived types are imported from the source.
      expect(src, f).toMatch(/DOOR_ENUMS|DOOR_HINGE_NEAR|DOOR_KINDS|DoorHinge|DoorSwingDir|DoorEnumClause|DoorKind/);
      expect(src, f).toMatch(/grammar\/tokens\.js/);
    }
  });
});

suite("door enums — the generators fail loudly, not silently", () => {
  const body = (): [string, string][] => [
    [
      "door-stmt",
      `"door" rws id-opt ( door-kind rws id-after )? ( opening-free-pos ( ws door-clause )* ws opening-width | opening-hosted-pos ( ws door-clause )* ws opening-width )`,
    ],
    ["door-kind", `"hinged" | "sliding" | "barn" | "bifold" | "pocket" | "garage" | "double" | "glazed_sliding"`],
    // An alternation read in any order (card CO-1): `door … swing in hinge left` parses, so
    // the clauses are a set, not the fixed sequence of optionals they were.
    ["door-clause", `"hinge" rws hinge-val | "swing" rws swing-val | "slide" rws slide-val | "open" ws expr`],
    ["hinge-val", `"near" rws ( "start" | "end" ) | "left" | "right"`],
    ["swing-val", `"into" rws ref | "inward" | "outward" | "in" | "out"`],
    ["slide-val", `"left" | "right" | "both"`],
  ];

  it("gen-gbnf accepts the shipped grammar", () => {
    expect(() => renderGbnf()).not.toThrow();
    expect(() => assertDoorVocab(body(), DOOR_ENUMS, DOOR_KINDS)).not.toThrow();
    // The productions really are derived — the committed grammar carries them.
    const g = renderGbnf();
    expect(g).toContain(`hinge-val ::= "near" rws ( "start" | "end" ) | "left" | "right"`);
    expect(g).toContain(`swing-val ::= "into" rws ref | "inward" | "outward" | "in" | "out"`);
    expect(g).toContain(`slide-val ::= "left" | "right"`);
    expect(g).toContain(`door-kind ::= "hinged" | "sliding" | "barn" | "bifold" | "pocket" | "garage"`);
    expect(g).toContain(
      `door-clause ::= "hinge" rws hinge-val | "swing" rws swing-val | "slide" rws slide-val | "open" ws expr | "lift" rws lift-val | "leaf" ws offset-first ( ws offset-op ws unary-expr )* | "clear" rws "opening" ws expr | "head" ws expr`,
    );
    expect(g).toContain(`lift-val ::= "standard" | "high" rws expr | "vertical"`);
    // The kind word LEADS the statement (it is not a clause), which is what makes the
    // separate `door-kind` arm of the guard necessary at all. An `id=` may follow it (card CO-1),
    // and the clauses come in any order, `width` once among them; `wall` only after `at (x,y)`.
    expect(g).toContain(
      `door-stmt ::= "door" rws id-opt ( door-kind rws id-after )? ( opening-free-pos ( ws door-free-clause )* ws opening-width ( ws ( door-free-clause | opening-width ) )* | ( opening-hosted-pos | opening-edge-pos | opening-between-pos ) ( ws door-clause )* ws opening-width ( ws ( door-clause | opening-width ) )* )\n`,
    );
  });

  it("gen-gbnf throws when `swing-val` stops rendering the building-relative words", () => {
    expect(() => assertDoorVocab(body(), DOOR_ENUMS, DOOR_KINDS, [...DOOR_SWING_BUILDING, "upward"])).toThrow(
      /does not render the building-relative words/,
    );
  });

  it("gen-gbnf throws when a door clause has no production", () => {
    expect(() => assertDoorVocab(body(), { ...DOOR_ENUMS, latch: ["left", "right"] }, DOOR_KINDS)).toThrow(
      /door clause "latch" has no `latch-val` production/,
    );
  });

  it("gen-gbnf throws when a production stops deriving its value set", () => {
    // The failure mode the guard exists for: the literals stay behind while the table moves.
    expect(() => assertDoorVocab(body(), { ...DOOR_ENUMS, swing: ["in", "out", "either"] }, DOOR_KINDS)).toThrow(
      /`swing-val` does not render its value set/,
    );
  });

  it("gen-gbnf throws when a clause is unreachable from `door-clause`", () => {
    const orphaned = body().map(([n, p]) => (n === "door-clause" ? [n, `"hinge" rws hinge-val`] : [n, p])) as [
      string,
      string,
    ][];
    expect(() => assertDoorVocab(orphaned, DOOR_ENUMS, DOOR_KINDS)).toThrow(/no door clause emits/);
  });

  it("a reordered clause table is no longer an error: the clauses are a set (card CO-1)", () => {
    // Until CO-1 `door-clauses` rendered one optional per key IN TABLE ORDER and this threw:
    // the parser read `hinge`, then `swing`, then `slide`. A door's clauses now come in any
    // order and `door-clause` is an alternation, so the table's key order reaches nothing a
    // parser reads; every per-clause check above still holds.
    const reordered = { swing: DOOR_ENUMS.swing, hinge: DOOR_ENUMS.hinge, slide: DOOR_ENUMS.slide };
    expect(() => assertDoorVocab(body(), reordered, DOOR_KINDS)).not.toThrow();
  });

  it("gen-gbnf throws when an order-free statement or a post-kind id= is not rendered so", () => {
    const shipped = (): [string, string][] =>
      renderGbnf()
        .split("\n")
        .filter((l) => l.includes(" ::= "))
        .map((l) => [l.slice(0, l.indexOf(" ::= ")), l.slice(l.indexOf(" ::= ") + 5)]);
    expect(() => assertClauseShapes(shipped())).not.toThrow();
    expect(() => assertClauseShapes(shipped(), [...ORDER_FREE_STATEMENTS, "stair"])).toThrow(
      /"stair" reads its clauses/,
    );
    expect(() => assertClauseShapes(shipped(), ORDER_FREE_STATEMENTS, ["furniture"])).toThrow(
      /-stmt` takes an `id=` after its kind word, but ID_AFTER_KIND_STATEMENTS does not name/,
    );
  });

  it("gen-gbnf throws when a door KIND stops being rendered", () => {
    // The same hazard one level up: a kind is not a clause, so the clause loop above
    // cannot see it. A kind added to `DOOR_KINDS` and not to the grammar would ship a
    // decoder that cannot emit it, with `check:drift` green throughout.
    expect(() => assertDoorVocab(body(), DOOR_ENUMS, [...DOOR_KINDS, "dutch"])).toThrow(
      /`door-kind` does not render its value set/,
    );
    const noKind = body().filter(([n]) => n !== "door-kind");
    expect(() => assertDoorVocab(noKind, DOOR_ENUMS, DOOR_KINDS)).toThrow(/no `door-kind` production/);
    const unreachable = body().map(([n, p]) =>
      n === "door-stmt" ? [n, `"door" rws id-opt opening-target`] : [n, p],
    ) as [string, string][];
    expect(() => assertDoorVocab(unreachable, DOOR_ENUMS, DOOR_KINDS)).toThrow(/unreachable from `door-stmt`/);
  });

  it("gen-llm-spec throws when the door line stops rendering a clause", () => {
    const line =
      "door … [hinged|sliding|barn|bifold|pocket|garage|double|glazed_sliding] [hinge left|right|near start|near end] [swing in|out|inward|outward|into <roomId>] [slide left|right|both]";
    expect(() => assertDoorEnumsRendered(line, DOOR_ENUMS, DOOR_HINGE_NEAR, DOOR_KINDS)).not.toThrow();
    expect(() =>
      assertDoorEnumsRendered(line, { ...DOOR_ENUMS, latch: ["left", "right"] }, DOOR_HINGE_NEAR, DOOR_KINDS),
    ).toThrow(/does not render the "latch" clause/);
    expect(() =>
      assertDoorEnumsRendered(line, { ...DOOR_ENUMS, hinge: ["left", "right", "auto"] }, DOOR_HINGE_NEAR, DOOR_KINDS),
    ).toThrow(/does not render the "hinge" clause/);
    expect(() => assertDoorEnumsRendered(line, DOOR_ENUMS, ["start", "end", "middle"], DOOR_KINDS)).toThrow(
      /hinge near/,
    );
    expect(() => assertDoorEnumsRendered(line, DOOR_ENUMS, DOOR_HINGE_NEAR, [...DOOR_KINDS, "dutch"])).toThrow(
      /does not render the door KIND alternation/,
    );
    expect(() =>
      assertDoorEnumsRendered(line, DOOR_ENUMS, DOOR_HINGE_NEAR, DOOR_KINDS, [...DOOR_SWING_BUILDING, "upward"]),
    ).toThrow(/building-relative `swing` form/);
  });

  it("the spec's kind → clause table reads back to DOOR_KIND_CLAUSES, every kind once (PS7.9)", () => {
    // The door line states which clauses each kind takes as a table rendered from the
    // resolver's own `DOOR_KIND_CLAUSES`. Parse the rendering back and compare, so a grouping
    // bug (a kind dropped, two kinds merged that differ) cannot ship a false refusal rule.
    const readBack = (s: string): Record<string, string[]> =>
      Object.fromEntries(
        s.split("; ").flatMap((group) => {
          const [kinds = "", clauses = ""] = group.split(": ");
          const list = clauses === "none" ? [] : (clauses.match(/clear opening|\S+/g) ?? []);
          return kinds.split("/").map((k) => [k, list]);
        }),
      );
    const expected = Object.fromEntries(
      DOOR_KINDS.map((k) => [
        k,
        Object.entries(DOOR_KIND_CLAUSES[k])
          .filter(([, on]) => on)
          .map(([c]) => c),
      ]),
    );
    const rendered = doorKindClauses();
    expect(readBack(rendered)).toEqual(expected);
    expect(
      rendered
        .split(/[;:/ ]+/)
        .filter((w) => (DOOR_KINDS as readonly string[]).includes(w))
        .sort(),
    ).toEqual([...DOOR_KINDS].sort());
    expect(ELEMENT_GRAMMAR.door).toContain(rendered);
    // A kind whose clauses change regroups: the planted table must not read back as the real one.
    const planted = { ...DOOR_KIND_CLAUSES, bifold: { ...DOOR_KIND_CLAUSES.bifold, open: false } };
    expect(readBack(doorKindClauses(DOOR_KINDS, planted))).not.toEqual(expected);
  });
});

suite("door enums — the weld to the highlighting bucket", () => {
  it("every door value is also a `KEYWORDS.enum` word", () => {
    // DOOR_ENUMS sits BESIDE `KEYWORDS.enum` (the flat, cross-element highlighting bag)
    // rather than deriving from it — but nothing may be in one and not the other, or a
    // value would ship without editor colour.
    for (const v of [
      ...Object.values(DOOR_ENUMS).flat(),
      ...DOOR_LIFTS,
      ...DOOR_HINGE_NEAR,
      ...DOOR_KINDS,
      ...DOOR_SWING_BUILDING,
    ]) {
      expect(KEYWORDS.enum, v).toContain(v);
    }
  });

  it("every clause INTRODUCER is a `KEYWORDS.attribute` word", () => {
    // The other half of the weld: a clause keyword (`hinge`, `swing`, `slide`) must be
    // in the attribute bucket or it ships without editor colour — and, unlike a value,
    // it is what an author types first.
    for (const clause of Object.keys(DOOR_ENUMS)) expect(KEYWORDS.attribute, clause).toContain(clause);
    expect(KEYWORDS.attribute).toContain("open");
    expect(KEYWORDS.attribute).toContain("lift");
    expect(KEYWORDS.attribute).toContain("leaf");
    expect(KEYWORDS.attribute).toContain("clear");
  });

  it("every kind in the table has a clause-legality row", () => {
    // `DOOR_KIND_CLAUSES` is the semantic twin of `DOOR_ENUMS`: a kind added to one and
    // not the other would resolve with `undefined` legality and quietly accept anything.
    for (const k of DOOR_KINDS)
      expect(Object.keys(DOOR_KIND_CLAUSES[k]).sort()).toEqual([
        "clear opening",
        "hinge",
        "leaf",
        "lift",
        "open",
        "slide",
        "swing",
      ]);
    expect(Object.keys(DOOR_KIND_CLAUSES).sort()).toEqual([...DOOR_KINDS].sort());
  });
});

suite("door enums — the behaviour the table drives", () => {
  const plan = (clause: string): string =>
    [
      'plan "D" {',
      "  units mm",
      "  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }",
      `  door on exterior at 50% width 900 ${clause}`,
      "}",
    ].join("\n");

  /** The same plan with a leading kind word. */
  const kindPlan = (kind: string, clause = ""): string =>
    [
      'plan "D" {',
      "  units mm",
      "  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }",
      `  door ${kind} on exterior at 20% width 700 ${clause}`,
      "}",
    ].join("\n");

  it("accepts every value in the table, in both clauses", () => {
    for (const h of DOOR_ENUMS.hinge) expect(compile(plan(`hinge ${h}`)).errors).toEqual([]);
    for (const s of DOOR_ENUMS.swing) expect(compile(plan(`swing ${s}`)).errors).toEqual([]);
    // The building-relative words need a building: a room on one face of the host.
    const housed = (clause: string): string =>
      plan(clause).replace("  door ", "  room at (0,0) size 4000x3000\n  door ");
    for (const s of DOOR_SWING_BUILDING) expect(compile(housed(`swing ${s}`)).errors, s).toEqual([]);
    for (const n of DOOR_HINGE_NEAR) expect(compile(plan(`hinge near ${n}`)).errors).toEqual([]);
  });

  it("accepts every KIND in the table, and every `slide` value on one that takes it", () => {
    for (const k of DOOR_KINDS) expect(compile(kindPlan(k)).errors, k).toEqual([]);
    for (const s of DOOR_ENUMS.slide) expect(compile(kindPlan("pocket", `slide ${s}`)).errors, s).toEqual([]);
  });

  it("refuses a `slide` value outside the table, naming the table's own list", () => {
    expect(compile(kindPlan("pocket", "slide sideways")).errors[0]?.message).toBe(
      `Expected slide ${enumList(DOOR_ENUMS.slide)} but found "sideways"`,
    );
  });

  it("refuses anything else, naming the table's own list in the message", () => {
    expect(compile(plan("hinge sideways")).errors[0]?.message).toBe(
      `Expected hinge ${enumList(DOOR_ENUMS.hinge)} but found "sideways"`,
    );
    expect(compile(plan("swing sideways")).errors[0]?.message).toBe(
      // Every bare word `swing` takes, then the `into` form: a refusal that left out a legal
      // word would teach the author a smaller language than the parser speaks.
      `Expected swing ${enumList([...DOOR_ENUMS.swing, ...DOOR_SWING_BUILDING])} or \`into <room>\` but found "sideways"`,
    );
    expect(compile(plan("hinge near middle")).errors[0]?.message).toBe(
      `Expected hinge near ${enumList(DOOR_HINGE_NEAR)} but found "middle"`,
    );
  });

  it("holds Plan JSON to the same list", () => {
    const doc = (hinge: string) => ({
      plan: "J",
      rooms: [],
      walls: [
        {
          category: "exterior",
          thickness: 200,
          points: [
            { x: 0, y: 0 },
            { x: 4000, y: 0 },
            { x: 4000, y: 3000 },
            { x: 0, y: 3000 },
          ],
          closed: true,
        },
      ],
      openings: [{ kind: "door", x: 2000, y: 0, width: 900, hinge }],
      furniture: [],
    });
    for (const h of DOOR_ENUMS.hinge) expect(planFromJson(doc(h)).diagnostics).toEqual([]);
    const bad = planFromJson(doc("sideways")).diagnostics;
    expect(bad.map((d) => d.message)).toEqual([`plan JSON /openings/0/hinge: expected ${enumList(DOOR_ENUMS.hinge)}`]);
  });
});
