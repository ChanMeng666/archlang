/**
 * RM9.930: a did-you-mean is machine-applicable (the editor's preferred fix, and the one `archlang fix`
 * applies) only when a trial of that edit alone has lost the error and gained none, and never when the word
 * would set something for the whole plan. A word list chose the word; only the compiler knows whether the
 * statement takes it. Three gained errors are allowed: an id the slip hid a repeat of (`E_DUP_ID`), an import that
 * cannot be read and a later slip with a fix of its own; the drawing budget is not asked; and the trials share one step budget.
 */
import { describe, expect, it } from "vitest";
import { applyFixes, codeActions, compile } from "../src/index.js";
import type { Diagnostic } from "../src/index.js";
import { PLAN_SETTING_KEYWORDS } from "../src/ast.js";
import { compileDrawing } from "../src/compile-drawing.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { KEYWORDS, STATEMENT_STARTS } from "../src/grammar/tokens.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { parse } from "../src/parser.js";
import { STEPS_PER_CHARACTER } from "../src/publish-fixes.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { resolveAllUnmemoised, resolvePlan } from "../src/resolve-full.js";
import { makeVirtualWorld, NULL_WORLD, type World } from "../src/world.js";
import { runArch } from "./helpers/cli.js";

const errors = (src: string): Diagnostic[] =>
  compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
const codes = (src: string) => errors(src).map((d) => d.code);

/** The eight turns and mirrors of a point, on a 20 m square. */
const TURNS: [name: string, map: (x: number, y: number) => [number, number]][] = [
  ["as drawn", (x, y) => [x, y]],
  ["turned 90°", (x, y) => [20000 - y, x]],
  ["turned 180°", (x, y) => [20000 - x, 20000 - y]],
  ["turned 270°", (x, y) => [y, 20000 - x]],
  ["mirrored left to right", (x, y) => [20000 - x, y]],
  ["mirrored top to bottom", (x, y) => [x, 20000 - y]],
  ["mirrored on one diagonal", (x, y) => [y, x]],
  ["mirrored on the other", (x, y) => [20000 - y, 20000 - x]],
];
const CORNERS: [number, number][] = [
  [0, 0],
  [6000, 0],
  [6000, 6000],
  [0, 6000],
];
/** A closed wall, its points turned by `map` and written in either direction, then `lines`. */
const plan = (lines: string[], map = TURNS[0]![1], backwards = false): string => {
  const at = CORNERS.map(([x, y]) => `(${map(x, y).join(",")})`);
  return [
    'plan "P" {',
    `wall id=w1 exterior thickness 200 { ${(backwards ? at.reverse() : at).join(" ")} close }`,
    ...lines,
    "}",
  ].join("\n");
};

/** The preferred action over the whole source, and the source with it applied. */
function preferred(src: string): { word: string; out: string } | undefined {
  const a = codeActions(src, { start: 0, end: src.length }).find((x) => x.isPreferred);
  if (!a) return undefined;
  const { span, newText } = a.edits[0]!;
  return { word: newText, out: src.slice(0, span.start) + newText + src.slice(span.end) };
}
const spelling = (src: string) =>
  errors(src)
    .flatMap((d) => d.fixes ?? [])
    .filter((f) => f.fixId === "spelling")
    .map((f) => [f.applicability, f.edits[0]!.newText]);

/** The plan's own settings: everything of its syntax tree but the body and the places. */
const settings = (src: string): string => {
  const { body: _body, ...rest } = compile(src, { noCache: true }).ast!;
  return JSON.stringify(Object.entries(rest).filter(([k]) => !/span|comments/i.test(k)));
};

const MI = "maybe-incorrect";
const MA = "machine-applicable";
const DOOR = "door on w1 at 2000 from start width 900";

describe("a fix that would set something for the whole plan is a suggestion", () => {
  for (const [name, map] of TURNS)
    for (const backwards of [false, true])
      it(`\`heights\` after a door, a window and an opening: ${name}${backwards ? ", wall written backwards" : ""}`, () => {
        for (const kind of ["door", "window", "opening"]) {
          const src = plan([`${kind} on w1 at 2000 from start width 900 heights 2100`], map, backwards);
          expect(codes(src)).toEqual(["E_PARSE"]);
          expect(spelling(src)).toEqual([[MI, "height"]]);
          expect(preferred(src)).toBeUndefined();
          expect(applyFixes(src, errors(src)[0]!.fixes!).output).toBe(src);
        }
      });

  it("neither on a line of its own, nor for any other setting", () => {
    for (const line of ["heigth 2100", "grids 50", "nroth up", "untis mm", "thme blueprint", "schedul rooms"]) {
      const src = plan([DOOR, line]);
      expect([line, spelling(src).map(([tier]) => tier)]).toEqual([line, [MI]]);
    }
  });

  /** A whole statement for each word that sets something for the plan, so that only its spelling is wrong. */
  const WIDE: Record<string, string> = {
    units: "mm",
    grid: "50",
    paper: "A4 landscape",
    scale: "1:50",
    height: "2100",
    north: "up",
    site: "{ street north }",
    dims: "auto all",
    title: '{ project "x" }',
    axes: "{ x at 0 }",
    schedule: "rooms",
    legend: "",
    notes: '"x"',
    accTitle: '"x"',
    accDescr: '"x"',
    theme: "blueprint",
    style: 'room { fill "#ffffff" }',
    sheet: 'text { total "S" }',
    set: "door swing out",
    show: "route ped",
    datum: "level 1",
  };
  it("whatever the whole statement is: every setting, `set`, `show route` and `datum level`", () => {
    const named = PLAN_SETTING_KEYWORDS.map((k) => k.split(" ")[0]!);
    expect(Object.keys(WIDE).sort()).toEqual([...new Set([...named, "set", "show", "datum"])].sort());
    for (const [word, rest] of Object.entries(WIDE))
      for (const before of [`${DOOR} `, `${DOOR}\n`])
        for (const typo of [`${word}s`, `${word}x`, word[0]! + word.slice(2)]) {
          const src = plan([`${before}${typo} ${rest}`]);
          expect([typo, before, preferred(src)]).toEqual([typo, before, undefined]);
        }
    for (const [typo, word] of [
      ["shows route ped", "show"],
      ['sheets text { total "S" }', "sheet"],
      ["datums level 1", "datum"],
    ])
      expect(spelling(plan([`${DOOR} ${typo}`]))).toEqual([[MI, word]]);
  });

  it("but a word of a clause's own closed list keeps its fix", () => {
    const rooms = ["room id=a at (0,0) size 3000x6000", "room id=b at (3000,0) size 3000x6000"];
    expect(spelling(plan([...rooms, "keep equal widthh a b"]))).toEqual([[MA, "width"]]);
    // `site` begins a statement that sets something for the plan, and here it names a keep's form.
    const lot = "site { boundary (-9000,-9000) (29000,-9000) (29000,29000) (-9000,29000) street south }";
    expect(spelling(plan([lot, "keep siite setback front 3000"]))).toEqual([[MA, "site"]]);
  });

  it("`archlang fix` leaves the file alone, and `--unsafe` still applies the suggestion", async () => {
    const input = plan([`${DOOR} heights 2100`]);
    const safe = JSON.parse((await runArch(["fix", "-", "--dry-run", "--json"], { input })).stdout);
    expect(safe).toMatchObject({ applied: [], passes: 0 });
    const unsafe = JSON.parse((await runArch(["fix", "-", "--unsafe", "--dry-run", "--json"], { input })).stdout);
    expect(unsafe.diff).toContain("height 2100");
  }, 30_000);
});

describe("a fix that leaves an error, or adds one, is a suggestion", () => {
  it.each([
    ["a word the statement does not take", "window casement on w1 at 2000 from start width 900 panels 2"],
    ["a use where no `uses` list is open", "room id=b at (9000,0) size 3000x3000 bedrooms"],
    ["a word whose value is wrong", "column at (3000,3000) size 200x200 widths 9"],
  ])("%s", (_name, line) => {
    for (const [, map] of TURNS)
      for (const backwards of [false, true]) {
        const src = plan([line], map, backwards);
        expect(codes(src)).toEqual(["E_PARSE"]);
        expect(spelling(src).map(([tier]) => tier)).toEqual([MI]);
        expect(preferred(src)).toBeUndefined();
      }
  });

  it("a room that overlaps another once it is read, and not one whose overlap was reported", () => {
    for (const [, map] of TURNS)
      for (const backwards of [false, true]) {
        const room = (head: string, x: number, tail = "") => {
          const [p, q] = [map(x, 0), map(x + 6000, 6000)];
          return `${head} at (${Math.min(p[0], q[0])},${Math.min(p[1], q[1])}) size 6000x6000${tail}`;
        };
        const rooms = (second: string) =>
          plan([room("room id=a", 0), second, "walls from rooms exterior 200 partition 100"], map, backwards);
        // No statement begins with `rom`, so nothing knows of a second room until the word is right.
        const hidden = rooms(room("rom id=b", 3000));
        expect(codes(hidden)).toEqual(["E_PARSE"]);
        expect(codes(hidden.replace("rom id", "room id"))).toEqual(["E_ROOMS_OVERLAP"]);
        expect(spelling(hidden)).toEqual([[MI, "room"]]);
        expect(spelling(rooms(room("rom id=b", 6000)))).toEqual([[MA, "room"]]);
        // The rest of a statement is read past a misspelt use, so this overlap stands before the edit and after it.
        const known = rooms(room("room id=b", 3000, " uses bedrom"));
        expect(codes(known)).toEqual(["E_PARSE", "E_ROOMS_OVERLAP"]);
        expect(codes(known.replace("bedrom", "bedroom"))).toEqual(["E_ROOMS_OVERLAP"]);
        expect(spelling(known)).toEqual([[MA, "bedroom"]]);
      }
  });
});

describe("a fix that holds stays preferred", () => {
  it("with unrelated errors before and after it, whose places and generated ids move", () => {
    const bad = "door on nowhere at 2000 from start width 900";
    const src = plan([bad, "room id=a at (0,0) size 6000x6000 uses bedrom", bad]);
    const fix = preferred(src)!;
    expect(fix.word).toBe("bedroom");
    expect(codes(src)).toEqual(["E_PARSE", ...codes(fix.out)]);
  });

  it("two slips, the second placed from the first, are fixed one pass after the other", async () => {
    const input = [
      'plan "P" {',
      "room id=a at (0,0) size 3000x3000 uses bedrom",
      "room id=b right-of a size 3000x3000 uses kitchn",
      "}",
    ].join("\n");
    const done = JSON.parse((await runArch(["fix", "-", "--dry-run", "--json"], { input })).stdout);
    expect(done).toMatchObject({ ok: true, unresolved: [] });
  }, 30_000);
});

describe("a later slip of its own does not hold a fix back", () => {
  const fixed = async (input: string) =>
    JSON.parse((await runArch(["fix", "-", "--dry-run", "--json"], { input })).stdout);

  it("two in one list of uses, in every frame", async () => {
    const rooms = (map = TURNS[0]![1], backwards = false) => {
      const [x, y] = [map(1000, 1000), map(5000, 4000)];
      const at = [Math.min(x[0], y[0]), Math.min(x[1], y[1])];
      const size = [Math.abs(x[0] - y[0]), Math.abs(x[1] - y[1])];
      return plan([`room id=a at (${at.join(",")}) size ${size.join("x")} uses bedrom kitchn`], map, backwards);
    };
    for (const [, map] of TURNS)
      for (const backwards of [false, true]) {
        const first = preferred(rooms(map, backwards))!;
        expect(first.word).toBe("bedroom");
        const second = preferred(first.out)!;
        expect(second.word).toBe("kitchen");
        expect(codes(second.out)).toEqual([]);
      }
    expect(await fixed(rooms())).toMatchObject({ ok: true, unresolved: [], passes: 2 });
  }, 30_000);

  it("one in a storey whose own word is misspelt", async () => {
    const input = 'plan "P" {\nlevle 1 {\nroom id=a at (0,0) size 3000x3000 uses bedrom\n}\n}';
    expect(await fixed(input)).toMatchObject({ ok: true, unresolved: [] });
  }, 30_000);

  it("but a later error with no fix, or one before it, does", () => {
    expect(spelling(plan(["room id=a at (0,0) size 4000x3000 uses bedrom qqqqqq"]))).toEqual([[MI, "bedroom"]]);
    expect(spelling(plan(["window casement on w1 at 2000 from start width 900 panels 2 widht 9"]))).toEqual([
      [MI, "panel"],
    ]);
  });
});

describe("a trial reads what the report read", () => {
  const room = (uses: string, at = "(0,0)") => `room id=a at ${at} size 3000x3000 uses ${uses}`;

  it("on a storey and in a component", () => {
    const storeys = `plan "P" {\nlevel 1 {\n${room("bedroom")}\n}\nlevel 2 {\n${room("bedrom")}\n}\n}`;
    expect(spelling(storeys)).toEqual([[MA, "bedroom"]]);
    const component = `plan "P" {\ncomponent c() {\n${room("bedrom")}\n}\nplace c() as one at (0,0)\nplace c() as two at (9000,0)\n}`;
    expect(codes(component)).toEqual(["E_PARSE"]);
    expect(spelling(component)).toEqual([[MA, "bedroom"]]);
    // Once `rom` is read, two rooms of the placed component overlap under its own walls.
    const inside = (x: number) =>
      `plan "P" {\ncomponent c() {\n${room("bedroom")}\nrom id=b at (${x},0) size 3000x3000\nwalls from rooms exterior 200 partition 100\n}\nplace c() as one at (0,0)\n}`;
    expect(codes(inside(1000))).toEqual(["E_PARSE"]);
    expect(codes(inside(1000).replace("rom id", "room id"))).toEqual(["E_ROOMS_OVERLAP"]);
    expect(spelling(inside(1000))).toEqual([[MI, "room"]]);
    expect(spelling(inside(3000))).toEqual([[MA, "room"]]);
  });

  it("with the modules it imports, whose own errors stay known", () => {
    const main = (call: string) => `plan "P" {\nimport "lib.arch": bed\n${room("bedrom")}\n${call}\n}`;
    const world = makeVirtualWorld({
      "lib.arch": 'plan "L" { component bed() { furniture bed at (100,100) size 1400x2000 } }',
    });
    const report = (src: string, opts = {}) => {
      const ds = compile(src, { ...opts, noCache: true }).diagnostics.filter((d) => d.severity === "error");
      return [ds.map((d) => d.code), ds.flatMap((d) => d.fixes ?? []).map((f) => f.applicability)];
    };
    expect(report(main("bed()"), { world })).toEqual([["E_PARSE"], [MA]]);
    expect(report(main(""))).toEqual([["E_PARSE", "E_IMPORT_NOT_FOUND"], [MA]]);
    // The call is read past the misspelt use, so its unknown component stands before the edit and after it.
    expect(report(main("bed()"))).toEqual([["E_PARSE", "E_IMPORT_NOT_FOUND", "E_UNKNOWN_COMPONENT"], [MA]]);
    // `plac` hides the call: read at last, it names a component the lost module never gave.
    const call = 'plan "P" {\nimport "lib.arch": bed\nplac bed() as one at (0,0)\n}';
    expect(report(call, { world })).toEqual([["E_PARSE"], [MA]]);
    expect(report(call)).toEqual([["E_PARSE", "E_IMPORT_NOT_FOUND"], [MI]]);
  });

  it("and a file that cannot be read says nothing of the word `import`", () => {
    const slip = 'plan "P" {\nimpor "lib.arch": bed\nroom id=a at (0,0) size 3000x3000\n}';
    const read = (world: World) => {
      const errors = (src: string) =>
        compile(src, { world, noCache: true }).diagnostics.filter((d) => d.severity === "error");
      return [
        errors(slip.replace("impor ", "import ")).map((d) => d.code),
        errors(slip)
          .flatMap((d) => d.fixes ?? [])
          .map((f) => f.applicability),
      ];
    };
    expect(read(NULL_WORLD)).toEqual([["E_IMPORT_NOT_FOUND"], [MA]]);
    for (const code of ["E_IMPORT_OUTSIDE_ROOT", "E_IMPORT_NOT_ARCH", "E_IMPORT_TOO_LARGE"])
      expect(read({ read: () => null, refusal: () => ({ code, message: "refused" }) })).toEqual([[code], [MA]]);
    // A file that is read and lacks the name is an error of this statement.
    expect(read(makeVirtualWorld({ "lib.arch": 'plan "L" { component sofa() { } }' }))).toEqual([
      ["E_IMPORT_NOT_EXPORTED"],
      [MI],
    ]);
  });
});

describe("the trials are bounded", () => {
  const SLIPS = ["bedrom", "kitchn", "livng", "dinig", "bathh", "halll", "storge"];
  const slipped = (extra = "") =>
    plan([extra, ...SLIPS.map((uses, i) => `room id=r${i} at (${30000 + i * 4000},0) size 3000x3000 uses ${uses}`)]);

  it("by steps, not by number: every one is tried while the budget lasts, wherever it stands", () => {
    expect(spelling(slipped()).map(([tier]) => tier)).toEqual(SLIPS.map(() => MA));
    const untaken = "column at (3000,3000) size 200x200 widths 9\n";
    const five = ["widths", "widtth", "wiidth", "wwidth", "widdth"].map((w) => untaken.replace("widths", w)).join("");
    expect(spelling(slipped(five)).map(([tier]) => tier)).toEqual([...Array(5).fill(MI), ...SLIPS.map(() => MA)]);
  });

  it("the report's own resolution and its trials add up to one budget", () => {
    const loop = (turns: number) => `for i in 1..${turns} { let x = i + 1 }`;
    for (const turns of [150_000, 300_000]) {
      const src = slipped(loop(turns));
      const spent = evaluationSteps(resolveAllUnmemoised(parse(src).plan!, BUILTIN_REGISTRY, NULL_WORLD));
      // A trial reads one room more than the report did: a few steps beside the loop's.
      const each = spent + STEPS_PER_CHARACTER * src.length;
      const tried = Math.min(SLIPS.length, Math.floor((MAX_EVAL_STEPS - spent) / each));
      expect(tried).toBeGreaterThan(0);
      expect(tried).toBeLessThan(SLIPS.length);
      expect(spelling(src).map(([tier]) => tier)).toEqual(SLIPS.map((_, i) => (i < tried ? MA : MI)));
    }
  }, 30_000);

  it("a capped report tries none: it does not say what was wrong before", () => {
    const src = slipped(Array.from({ length: 600 }, (_, i) => `door on no${i} at 100 from start width 900`).join("\n"));
    expect(codes(src)).toContain("E_DIAGNOSTIC_LIMIT");
    expect(new Set(spelling(src).map(([tier]) => tier))).toEqual(new Set([MI]));
  });

  it("no trial takes a place in the parser's memo", () => {
    const kept = Array.from({ length: 31 }, (_, i) => `plan "kept ${i}" { room id=a at (0,0) size ${3000 + i}x3000 }`);
    const src = slipped();
    parse(src);
    const before = kept.map((k) => parse(k).plan);
    compile(src, { noCache: true });
    expect(kept.map((k) => parse(k).plan === before[kept.indexOf(k)])).toEqual(kept.map(() => true));
  });
});

describe("where nothing is tried, a spelling fix is a suggestion", () => {
  it("in `parse()` and in the embed, and `compile()` and `resolvePlan()` agree", () => {
    const src = plan(["room id=a at (0,0) size 6000x6000 uses bedrom"]);
    const tiers = (ds: readonly Diagnostic[]) => ds.flatMap((d) => d.fixes ?? []).map((f) => f.applicability);
    expect(tiers(parse(src).diagnostics)).toEqual([MI]);
    expect(tiers(compileDrawing(src).diagnostics)).toEqual([MI]);
    expect(tiers(compile(src).diagnostics)).toEqual([MA]);
    expect(tiers(resolvePlan(src).diagnostics)).toEqual([MA]);
  });
});

/** Every word of the grammar with one letter added or dropped, after ten complete statements. */
const STATEMENTS = [
  "wall id=q partition thickness 100 { (3000,0) (3000,2000) }",
  "room id=b at (9000,0) size 3000x3000",
  DOOR,
  "window on w1 at 2000 from start width 900",
  "opening on w1 at 2000 from start width 900",
  "furniture bed at (500,500) size 1400x2000",
  "column at (3000,3000) size 200x200",
  "dim (0,0)->(6000,0) offset 400",
  "stair at (4000,1000) size 900x2500 dir up",
  "roof overhang 300",
];
const WORDS = [...new Set([...Object.values(KEYWORDS).flat(), ...STATEMENT_STARTS])].filter((w) => w.length > 3);

describe("no preferred fix over the grammar's own words leaves an error or moves a setting", () => {
  it.each(STATEMENTS)(
    "%s",
    (statement) => {
      const base = plan([statement]);
      expect(errors(base)).toEqual([]);
      const was = settings(base);
      const wrong: string[] = [];
      for (const word of WORDS)
        for (const typo of [`${word}s`, word[0]! + word.slice(2)]) {
          const src = plan([`${statement} ${typo} 9`]);
          const fix = preferred(src);
          if (fix && (errors(fix.out).length > 0 || settings(fix.out) !== was)) wrong.push(`${typo} → ${fix.word}`);
        }
      expect(wrong).toEqual([]);
    },
    60_000,
  );
});

it("SR.5: two neighbouring letters swapped in a three- or four-letter word are one slip", () => {
  const swapped: [line: string, fixed: string][] = [
    ["wlal exterior thickness 200 { (0,0) (4000,0) }", "wall"],
    ["romo at (0,0) size 3000x3000", "room"],
    ["orom at (0,0) size 3000x3000", "room"],
    ["odor on w1 at 50% width 900", "door"],
    ["doro on w1 at 50% width 900", "door"],
  ];
  for (const [line, word] of swapped) {
    const src = plan([line]);
    expect(errors(src)[0]!.hints, line).toEqual([`did you mean \`${word}\`?`]);
    expect(codes(preferred(src)!.out), line).toEqual([]);
  }
  // Two slips, or a letter that moved further, are still none: the answer would be a guess.
  for (const word of ["lwla", "droo"])
    expect(errors(plan([`${word} at (0,0) width 900`]))[0]!.hints, word).toBeUndefined();
});
