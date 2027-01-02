/**
 * Generate `grammars/archlang.gbnf` — a GBNF constrained-decoding grammar for the
 * ArchLang language, from the one grammar source of truth (`src/grammar/tokens.ts`,
 * plus the `USE_KINDS` / `FURNITURE_ANCHORS` enum vocabularies in `src/ast.ts` and the
 * `PAPER_SIZES` / `PAPER_ORIENTATIONS` sheet vocabularies in `src/sheet.ts`).
 *
 * The grammar is meant to be fed to a llama.cpp-style constrained sampler (the
 * `--grammar-file` flag / the `grammar` field on a server completion) so a model
 * can be *forced* to emit syntactically well-formed `.arch`. This is the
 * "beyond-Mermaid" artifact: Mermaid ships editor grammars; we also ship a
 * decoding grammar.
 *
 * Like `scripts/gen-grammars.ts` and `scripts/gen-llm-spec.ts`, the productions are
 * curated by hand (the structure mirrors the recursive-descent parser) but the
 * keyword / enum vocabularies are INJECTED from the single sources of truth, so a
 * new element keyword, room-use tag, or furniture anchor added there flows into the
 * grammar automatically and the drift guard below fails loudly if the operator set
 * assumed here diverges from `OPERATORS`.
 *
 * {@link renderGbnf} is pure (no fs, no clock — deterministic bytes) so the drift
 * test (`test/gbnf-drift.test.ts`) can regenerate it in-memory and assert equality.
 * Run `npx tsx scripts/gen-gbnf.ts` after editing; CI asserts no drift.
 *
 * PRACTICAL, NOT PARSER-EQUIVALENT — but the slack is WHITESPACE, never SHAPE. The
 * grammar may accept token spacings the lexer would merge (`ws` sits between two
 * word-like tokens that the lexer would glue into one ident), and it deliberately
 * accepts forms the RESOLVER refuses with a catalogued `E_*`/`W_*` code — a
 * constrained decoder should be able to emit an off-wall door and be told about it.
 * What it must NOT do is accept a token sequence the PARSER rejects: that is the one
 * job it exists to do, and every such case is a defect. It must equally never reject
 * a valid `.arch` (acceptance of the whole `examples/` corpus is the hard test).
 *
 * The invariant is executable: `test/gbnf-drift.test.ts`'s "agrees with the parser"
 * suite runs a corpus through BOTH this grammar's recognizer and the real `compile()`
 * and fails when they disagree about whether a snippet parses. The expected verdict
 * is taken from the compiler, never written down beside the case, so the corpus
 * cannot be greened by editing a column. Add a case there for any clause order,
 * arity floor or either/or pairing you encode below.
 *
 * CLAUSE ORDER (card CO-1). In the statements `ORDER_FREE_STATEMENTS` names
 * (`src/clause-order.ts`), the clauses after the placement come in any order, so each renders
 * them as `( ws <stmt>-clause )*`, with a clause it cannot leave out (`size`, `width`) required
 * once among them. A repeat is in the grammar on purpose: the parser reads it and reports
 * `E_DUP_CLAUSE`, a catalogued code, which is the same deal the grammar makes with every form
 * the resolver refuses. Every other element keeps its fixed run of `( … )?` optionals, in the
 * parser's own order. `ID_AFTER_KIND_STATEMENTS` take `id-after` after the kind word: any
 * number of `id=`, since the parser reads each one past the first as an `E_DUP_CLAUSE`.
 * {@link assertClauseShapes} fails the build when either list and the productions disagree.
 */

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import type { DoorEnumClause } from "../src/grammar/tokens.js";
import {
  DOOR_ENUMS,
  DOOR_HINGE_NEAR,
  DOOR_KINDS,
  DOOR_LIFTS,
  DOOR_SWING_BUILDING,
  KEEP_GRADES,
  KEEP_WORDS,
  KEYWORDS,
  SCHEDULE_MODIFIERS,
  TITLE_FIELDS,
  WALL_STATUSES,
  RETAINING_SIDES,
  LOAD_BEARING,
  ROOF_EDGE_WORDS,
  WINDOW_KINDS,
} from "../src/grammar/tokens.js";
import { OPERATORS } from "../src/grammar/lexical-rules.js";
import {
  CLEAR_ZONES,
  SEATING_SIDES,
  SECTION_KINDS,
  USE_KINDS,
  FURNITURE_ANCHORS,
  SCHEDULE_SUBJECTS,
  COMPASS_DIRECTIONS,
  FENCE_STYLES,
  HEMISPHERES,
  OUTDOOR_KINDS,
  RAIL_EDGES,
  RAIL_SIDES,
  ROOM_EDGES,
  ROOM_FACE_CLASSES,
  ROUTE_KINDS,
} from "../src/ast.js";
import { BOARDS_CLAUSE_WORDS, FLOOR_MATERIALS } from "../src/hatches.js";
import { PAPER_ORIENTATIONS, PAPER_SIZES } from "../src/sheet.js";
import { EDGE_WORDS } from "../src/room-datums.js";
import { SEGMENT_COMPASS_WORDS } from "../src/segment-select.js";
import { ID_AFTER_KIND_STATEMENTS, ORDER_FREE_STATEMENTS } from "../src/clause-order-lists.js";
import { ALLOW_KEPT, ALLOW_NO_KIND } from "../src/clause-order.js";
import { isDirectRun } from "./direct-run.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

/** A GBNF string terminal for the literal `word` (keywords are whole quoted
 *  literals — iron rule 4). `word` here is always plain ASCII with no `"`/`\`. */
const lit = (word: string): string => `"${word}"`;
/** An alternation of literal terminals, in the given (source) order. */
const litAlt = (words: readonly string[]): string => words.map(lit).join(" | ");

/**
 * Drift guard, mirroring `gen-llm-spec`'s: the operator spellings the expression
 * cascade below hard-codes MUST all be present in `OPERATORS`, and every element
 * keyword MUST be covered by `element-kw`. If `src/grammar/tokens.ts` drops or
 * renames one of these, generation throws rather than emit a grammar that silently
 * diverges from the lexer.
 */
const OPS_USED = [
  "->",
  "==",
  "!=",
  "<=",
  ">=",
  "&&",
  "||",
  "..",
  "+",
  "-",
  "*",
  "/",
  "%",
  "=",
  ":",
  ",",
  "<",
  ">",
  "!",
  "[",
  "]",
];
/**
 * `KEYWORDS.control` entries the grammar covers structurally rather than as a literal of
 * their own: `plan` is the root, `else` rides `if-stmt`. Everything else must appear as a
 * quoted terminal somewhere in the productions.
 */
const CONTROL_COVERED_STRUCTURALLY = ["plan", "else"];

/** The door clauses that take a closed value set, in table order. Since card CO-1 the order is
 *  no longer load-bearing: a door's clauses come in any order, so `door-clause` is an alternation. */
const DOOR_CLAUSES = Object.keys(DOOR_ENUMS) as DoorEnumClause[];

/**
 * The clauses after a placement, in any order: `( ws <clause> )*`, or, with a clause the
 * statement cannot leave out, that clause once somewhere among them (a repeat of it too, which
 * the parser reports as `E_DUP_CLAUSE`).
 */
const anyOrder = (clause: string, required?: string): string =>
  required ? `( ws ${clause} )* ws ${required} ( ws ( ${clause} | ${required} ) )*` : `( ws ${clause} )*`;

/**
 * The clause-order guard (card CO-1). Every statement in `orderFree` must render a
 * `<stmt>-clause` production and reach it through {@link anyOrder}; every `<stmt>-stmt` takes
 * `id-after` (after its kind word) exactly when `idAfter` names it. Exported so a test can
 * prove it fires; the lists are the parser's own (`src/clause-order.ts`), never retyped.
 */
export function assertClauseShapes(
  body: [string, string][],
  orderFree: readonly string[] = ORDER_FREE_STATEMENTS,
  idAfter: readonly string[] = ID_AFTER_KIND_STATEMENTS,
): void {
  const emitted = body.map(([, prod]) => prod).join(" ");
  for (const k of orderFree) {
    if (!body.some(([name]) => name === `${k}-clause`) || !emitted.includes(`( ws ${k}-clause )*`)) {
      throw new Error(
        `gen-gbnf: "${k}" reads its clauses in any order (ORDER_FREE_STATEMENTS), but no \`${k}-clause\` ` +
          `production is rendered through \`( ws ${k}-clause )*\`.`,
      );
    }
  }
  for (const [name, prod] of body) {
    if (!name.endsWith("-stmt")) continue;
    const k = name.slice(0, -"-stmt".length);
    const twice = prod.includes("id-after");
    if (twice !== idAfter.includes(k)) {
      throw new Error(
        `gen-gbnf: \`${name}\` ${twice ? "takes" : "does not take"} an \`id=\` after its kind word, but ` +
          `ID_AFTER_KIND_STATEMENTS ${idAfter.includes(k) ? "names" : "does not name"} "${k}".`,
      );
    }
  }
}

/** The window-kind guard, {@link assertDoorVocab}'s for a door's: `window-kind` renders the table, and
 *  `window-stmt` reaches it. Exported so a test can prove it fires. */
export function assertWindowVocab(body: [string, string][], kinds: readonly string[] = WINDOW_KINDS): void {
  const kindRule = body.find(([name]) => name === "window-kind");
  if (!kindRule?.[1].includes(litAlt(kinds))) {
    throw new Error(
      `gen-gbnf: \`window-kind\` does not render its value set (${litAlt(kinds)}) — ` +
        `it must be injected from WINDOW_KINDS, never retyped.`,
    );
  }
  if (!body.some(([name, prod]) => name === "window-stmt" && prod.includes("window-kind"))) {
    throw new Error("gen-gbnf: `window-kind` is unreachable from `window-stmt`.");
  }
}

/**
 * The door-clause guard. Every clause in `DOOR_ENUMS` must (a) be reachable from
 * `door-clause`, (b) have a `<clause>-val` production of its own, and (c) have that
 * production RENDER the table's alternation rather than a retyped copy of it.
 *
 * This is the guard the design pass called blocking. `hinge-val` / `swing-val` were
 * string literals typed into this generator: a value added to the language and not
 * here ships a constrained-decoding grammar that *cannot emit it*, and `check:drift`
 * stays green throughout, because the generator reproduces its own stale output
 * perfectly (the failure that already shipped once, as MCP 0.2.2's v1.19 grammar).
 * Exported so `test/door-enums.test.ts` can prove it fires on a synthetic table
 * rather than trusting the comment.
 */
export function assertDoorVocab(
  body: [string, string][],
  enums: Record<string, readonly string[]>,
  kinds: readonly string[] = DOOR_KINDS,
  swingBuilding: readonly string[] = DOOR_SWING_BUILDING,
): void {
  const emitted = body.map(([, prod]) => prod).join(" ");
  // The KIND word is not a clause (it leads the statement, the `room polygon` shape),
  // so it gets its own production and its own arm of this guard: `door-kind` must
  // render the whole table and `door-stmt` must reach it. Without this a kind added
  // to `DOOR_KINDS` would ship a decoding grammar that cannot emit it while
  // `check:drift` stayed green — the MCP 0.2.2 failure, one level down.
  const kindRule = body.find(([name]) => name === "door-kind");
  if (!kindRule) {
    throw new Error(
      "gen-gbnf: no `door-kind` production — a constrained decoder could never emit a door kind. " +
        "Add the rule and reach it from `door-stmt`.",
    );
  }
  if (!kindRule[1].includes(litAlt(kinds))) {
    throw new Error(
      `gen-gbnf: \`door-kind\` does not render its value set (${litAlt(kinds)}) — ` +
        `it must be injected from DOOR_KINDS, never retyped.`,
    );
  }
  if (!emitted.includes("door-kind")) throw new Error("gen-gbnf: `door-kind` is unreachable from `door-stmt`.");
  // `swing inward|outward` is a second spelling of `swing` (beside `DOOR_ENUMS`, not a key of
  // it), so the clause loop below cannot see it: its own arm, same rule.
  const swingRule = body.find(([name]) => name === "swing-val");
  if (swingRule && !swingRule[1].includes(litAlt(swingBuilding))) {
    throw new Error(
      `gen-gbnf: \`swing-val\` does not render the building-relative words (${litAlt(swingBuilding)}) — ` +
        `inject them from DOOR_SWING_BUILDING, never retype.`,
    );
  }
  for (const [clause, values] of Object.entries(enums)) {
    const rule = body.find(([name]) => name === `${clause}-val`);
    if (!rule) {
      throw new Error(
        `gen-gbnf: door clause "${clause}" has no \`${clause}-val\` production — a constrained ` +
          `decoder could never emit it. Add the rule and reach it from \`door-clause\`.`,
      );
    }
    if (!rule[1].includes(litAlt(values))) {
      throw new Error(
        `gen-gbnf: \`${clause}-val\` does not render its value set (${litAlt(values)}) — ` +
          `it must be injected from the enum table, never retyped.`,
      );
    }
    if (!emitted.includes(`${lit(clause)} rws ${clause}-val`)) {
      throw new Error(`gen-gbnf: no door clause emits \`${lit(clause)} rws ${clause}-val\`.`);
    }
  }
  // No order check: since card CO-1 a door's clauses come in any order and `door-clause` is an
  // alternation, so the table's key order reaches nothing a parser reads.
}

function assertVocab(body: [string, string][]): void {
  const missing = OPS_USED.filter((o) => !(OPERATORS as readonly string[]).includes(o));
  if (missing.length) {
    throw new Error(`gen-gbnf: operators used by the grammar are missing from OPERATORS: ${missing.join(" ")}`);
  }
  // The guard `place` needed. A new statement keyword that never reaches the grammar
  // produces a decoding grammar that silently REJECTS valid source — the constrained
  // sampler simply cannot emit it — and `check:drift` stays green the whole time,
  // because the generator reproduces its own stale output perfectly. Same failure mode
  // `gen-llm-spec` grew a guard for; this is that guard, for this generator.
  const emitted = body.map(([, prod]) => prod).join(" ");
  const uncovered = KEYWORDS.control.filter(
    (k) => !CONTROL_COVERED_STRUCTURALLY.includes(k) && !emitted.includes(lit(k)),
  );
  if (uncovered.length) {
    throw new Error(
      `gen-gbnf: KEYWORDS.control entries have no production: ${uncovered.join(", ")}. ` +
        `Add a rule that emits the literal, or list it in CONTROL_COVERED_STRUCTURALLY.`,
    );
  }
  assertDoorVocab(body, DOOR_ENUMS);
  assertWindowVocab(body);
  assertClauseShapes(body);
}

/**
 * `keep <form> [grade]` (ADR 0033): each form's leading words from `KEEP_WORDS.forms`, the
 * measures and level words from `KEEP_WORDS`, the grades from `KEEP_GRADES` — derived, never
 * retyped. The tail after the leading words is the form's structure (`parseKeep`,
 * `src/parser.ts`); a form with no tail here throws, so a new form cannot ship ungrammared.
 */
function keepRules(): [string, string][] {
  const tails: Record<string, string> = {
    align: `keep-ref ( rws keep-ref )+`,
    equal: `( ${litAlt(KEEP_WORDS.measures)} ) rws keep-ref ( rws keep-ref )+`,
    offset: `keep-ref rws "from" rws keep-ref ws expr`,
    "min-clear": `keep-ref ws expr`,
    // `on axis <label> <wall>`: the second leading word is the axis datum's own `axis`.
    "on-axis": `( number | ident ) rws keep-ref`,
    stacked: `keep-ref rws ${KEEP_WORDS.levels.map(lit).join(" rws ")} ws expr ( ws expr )+`,
    fixed: `keep-ref rws "at" ws expr`,
    // ADR 0038: one to three sides, each once (the parser refuses a repeat); a percentage is a
    // number, a name or a parenthesised expression, then `%`.
    "site-setback": `keep-side ws expr ( rws keep-side ws expr ){0,2}`,
    "site-coverage": `${lit(KEEP_WORDS.limit)} rws ( number | ident | "(" ws expr ws ")" ) ws "%"`,
    "site-far": `${lit(KEEP_WORDS.limit)} ws expr`,
  };
  const forms = Object.entries(KEEP_WORDS.forms);
  const missing = forms.filter(([k]) => tails[k] === undefined).map(([k]) => k);
  if (missing.length) throw new Error(`gen-gbnf: keep forms with no production: ${missing.join(", ")}`);
  const name = (k: string): string => `keep-${k}`;
  return [
    ["keep-stmt", `"keep" rws keep-form ( rws keep-grade )?`],
    ["keep-form", forms.map(([k]) => name(k)).join(" | ")],
    ...forms.map(([k, words]): [string, string] => [name(k), `${words.map(lit).join(" rws ")} rws ${tails[k]}`]),
    ["keep-ref", `"axis" rws ( number | ident ) | ref ( rws "segment" rws number )?`],
    ["keep-side", litAlt(KEEP_WORDS.sides)],
    ["keep-grade", litAlt(KEEP_GRADES)],
  ];
}

/**
 * The grammar body, as `[name, production]` pairs emitted in this fixed order.
 * Non-terminals are dashed-lowercase words (GBNF requirement). Whitespace is
 * explicit: `ws` is optional inter-token layout (bounded inline runs, may cross
 * blank / comment lines), `rws` is a *required* separator between two word-like
 * tokens the lexer would otherwise glue. Lists are `item (sep item)*` (no left
 * recursion), and repetition uses `*` / `+` / `?` / `{0,N}` bounds (never `x? x? x?`
 * chains). Every rule is one line so the drift test's tiny recognizer can read it.
 */
/**
 * What follows each `floor boards` clause word. Keyed by the parser's own list
 * (`BOARDS_CLAUSE_WORDS`), so a clause the parser learns is a type error here until the grammar
 * learns it too.
 */
const BOARDS_CLAUSE_VALUES: Readonly<Record<(typeof BOARDS_CLAUSE_WORDS)[number], string>> = {
  joint: "ws expr",
  along: `rws ( "x" | "y" | expr )`,
  origin: "ws point",
};

function rules(): [string, string][] {
  const elementKw = litAlt(KEYWORDS.element);
  const useKind = litAlt(USE_KINDS);
  const anchor = litAlt(FURNITURE_ANCHORS);
  // `parsePaperSetting` upper-cases the size word before checking it but compares the
  // ORIENTATION exactly — so `paper a4 landscape` is legal and `paper A4 Landscape` is
  // a parse error. Both alternations are derived (never retyped), and the asymmetry is
  // rendered rather than tidied away: a grammar that only offered `A4` would refuse a
  // spelling the parser accepts. A size is two characters, so folding the whole word is
  // the complete set of accepted spellings, not a sample.
  const paperSize = litAlt(PAPER_SIZES.flatMap((s) => [s, s.toLowerCase()]));
  const paperOrientation = litAlt(PAPER_ORIENTATIONS);

  return [
    // ---- top level -------------------------------------------------------
    ["root", `ws "plan" rws string ws "{" ws ( plan-stmt ws )* "}" ws`],
    [
      "plan-stmt",
      `setting | show-route-stmt | title-stmt | axes-stmt | acc-stmt | theme-stmt | style-stmt | component-stmt | import-stmt | strip-stmt | level-stmt | section-stmt | block-stmt`,
    ],
    [
      "block-stmt",
      // `place-stmt` precedes `instance-stmt`: both begin with a word, and the bare-call
      // rule would otherwise consume `place` as the component name.
      `element | let-stmt | for-stmt | if-stmt | while-stmt | set-stmt | keep-stmt | zone-stmt | place-stmt | instance-stmt | assign-stmt`,
    ],
    [
      "element",
      `expected-warning* ( wall-stmt | room-stmt | door-stmt | window-stmt | opening-stmt | furniture-stmt | dim-stmt | column-stmt | stair-stmt | elevator-stmt | escalator-stmt | roof-stmt | roof-window-stmt | void-stmt | outdoor-stmt | fence-stmt | route-stmt ) | walls-stmt`,
    ],
    // Before one element, never before the `walls from rooms` group.
    ["expected-warning", `"expect" rws "W_" [A-Z0-9_]+ rws "reason" rws string ws`],

    // ---- plan settings ---------------------------------------------------
    [
      "setting",
      `units-stmt | grid-stmt | paper-stmt | scale-stmt | height-stmt | datum-stmt | north-stmt | site-stmt | dims-stmt | schedule-stmt | legend-stmt | notes-stmt | sheet-text-stmt`,
    ],
    ["units-stmt", `"units" rws "mm"`],
    ["grid-stmt", `"grid" rws number`],
    ["paper-stmt", `"paper" rws paper-size ( rws paper-orientation )?`],
    ["paper-size", paperSize],
    ["paper-orientation", paperOrientation],
    ["scale-stmt", `"scale" rws ( number ws ":" ws number ( rws "hidden" )? | "hidden" )`],
    // The vertical datum's plan-level setting (v1.35). A full `expr`, not a bare `number`,
    // because the parser reads one — a plan writes `let h = 3200` once and `height h`
    // everywhere, and a grammar that offered only a literal would forbid the form the
    // language accepts.
    // `height <expr> clear <expr>`: a single-storey plan's clear height (RM-D17).
    ["height-stmt", `"height" rws expr ( rws "clear" rws expr )?`],
    // `datum level <n>` (BW11): the storey whose floor is ±0, a whole storey number as `level` reads one.
    ["datum-stmt", `"datum" rws "level" rws ( "-" ws )? number`],
    ["north-stmt", `"north" rws ( north-dir ( rws "hidden" )? | "hidden" )`],
    ["north-dir", `"up" | "down" | "left" | "right" | number`],
    // `site { street … [hemisphere …] }` — both value sets INJECTED from the closed
    // vocabularies the parser itself checks against (`src/ast.ts`), never retyped: a
    // direction added there and typed out here would ship a decoder that cannot emit it
    // while `check:drift` stayed green. Fields may appear in either order and either may
    // repeat, which is what the parser accepts.
    ["site-stmt", `"site" ws "{" ws ( site-field ws )* "}"`],
    // `boundary` (v1.31) is a third field of the same block, in the same either-order
    // shape. Three vertices minimum, the parser's own floor. `ground` (BW11) is a fourth: a
    // signed literal, as the parser reads it. `datum` (BW15.1) is a fifth: a signed literal and the
    // vertical datum's name, which the parser requires. `terrain` (BW15.2) is a sixth: one or more
    // `tri` lines of three points, each three signed whole-mm literals (no unit, no decimal).
    [
      "site-field",
      `"street" rws compass-dir | "hemisphere" rws hemisphere | "boundary" ws point ws point ws point ( ws point )* | "ground" rws ( "-" ws )? number | "datum" rws ( "-" ws )? number rws string | "terrain" ws "{" ws ( terrain-tri ws )+ "}"`,
    ],
    ["terrain-tri", `"tri" ws terrain-point ws terrain-point ws terrain-point`],
    ["terrain-point", `"(" ws terrain-mm ws "," ws terrain-mm ws "," ws terrain-mm ws ")"`],
    ["terrain-mm", `( "-" ws )? digits`],
    ["compass-dir", litAlt(COMPASS_DIRECTIONS)],
    ["hemisphere", litAlt(HEMISPHERES)],
    ["dims-stmt", `"dims" rws "auto" ( rws dims-mode )?`],
    ["dims-mode", `"overall" | "rooms" ( blank "clear" )? | "walls" | "all"`],
    // Sheet tables: `schedule <subject>` (subjects injected from SCHEDULE_SUBJECTS, the
    // parser's own closed list) and the `legend` flag, whose `all` adds the fixture symbols.
    ["schedule-stmt", `"schedule" rws schedule-subject`],
    [
      "schedule-subject",
      SCHEDULE_SUBJECTS.map((s) =>
        s in SCHEDULE_MODIFIERS
          ? `${lit(s)} ( rws ${lit(SCHEDULE_MODIFIERS[s as keyof typeof SCHEDULE_MODIFIERS])} )?`
          : lit(s),
      ).join(" | "),
    ],
    ["legend-stmt", `"legend" ( rws "all" )?`],
    // `notes "…" ["…" …]` — one or more note strings for the sheet's NOTES table.
    ["notes-stmt", `"notes" ( rws string )+`],
    // `sheet text { <key> "…" … }`: the keys are a closed table of the parser's (`sheetTextKeys`), too
    // long for a grammar a model is constrained by, so an unknown one is left to the parser's refusal.
    ["sheet-text-stmt", `"sheet" rws "text" ws "{" ws ( ident rws string ws )+ "}"`],
    ["acc-stmt", `( "accTitle" | "accDescr" ) rws string`],

    // ---- title / theme / style ------------------------------------------
    ["title-stmt", `"title" ws "{" ws ( title-field ws )* "}" | "title" rws "hidden"`],
    ["title-field", `( ${litAlt(TITLE_FIELDS)} ) rws string`],
    // Positioning axes (定位轴线): one row per direction, each a comma-separated
    // expression list. Rows may repeat and appear in either order (the parser appends).
    ["axes-stmt", `"axes" ws "{" ws ( axes-row ws )* "}"`],
    ["axes-row", `( "x" | "y" ) rws "at" ws expr ( ws "," ws expr )*`],
    // Base name and block are INDEPENDENTLY optional — `parseTheme` takes a leading
    // ident if there is one and a block if there is one, so a bare `theme` (a legal
    // no-op) parses. Only `from` is exclusive.
    ["theme-stmt", `"theme" ( rws "from" rws string | ( rws ident )? ( ws theme-block )? )`],
    ["theme-block", `"{" ws ( theme-entry ws )* "}"`],
    // KNOWN OVER-PERMISSIVE, pinned rather than hidden. `config-value` is right for
    // `theme` only by accident of key: every theme key but `lineWeight` takes a string,
    // so `theme { wall 5 }` is a parse error (`Expected string but found "5"`).
    // Splitting the rule by value type needs the theme key table AND its friendly
    // aliases (`wall` → `wallStroke`) injected from `src/theme.ts`, where the alias map
    // is module-private. See the `DIVERGENT` pin in `test/gbnf-drift.test.ts`, which
    // fails the day this is fixed.
    ["theme-entry", `ident ws ":"? ws config-value`],
    ["style-stmt", `"style" rws ident ws "{" ws ( style-entry ws )* "}"`],
    // A style value is ALWAYS a string — every entry in `STYLE_KEYS` maps to a colour
    // Theme key, and `parseStyle` reads it with `eatString`, so `style room { fill 5 }`
    // is a parse error. No key table needed: the rule is uniform.
    ["style-entry", `ident ws ":"? ws string`],
    ["config-value", `string | number`],

    // ---- decls / control -------------------------------------------------
    ["component-stmt", `"component" rws ident ws "(" ws param-list? ws ")" ws block`],
    ["param-list", `ident ( ws "," ws ident )*`],
    // `import "x.arch" as name` (no item list) is WHOLE-FILE instantiation: the module's
    // own top-level statements become one zero-argument component.
    ["import-stmt", `"import" rws string ( ws ":" ws import-items | rws "as" rws ident )`],
    ["import-items", `"*" | import-item ( ws "," ws import-item )*`],
    ["import-item", `ident ( rws "as" rws ident )?`],
    ["let-stmt", `"let" rws ident ( ws "(" ws param-list? ws ")" )? ws "=" ws expr`],
    ["for-stmt", `"for" rws ident rws "in" ws expr ws block`],
    ["if-stmt", `"if" ws expr ws block ( ws "else" ws block )?`],
    ["while-stmt", `"while" ws expr ws block`],
    ["set-stmt", `"set" rws element-kw ws "(" ws set-entries? ws ")"`],
    ["element-kw", elementKw],
    ["set-entries", `set-entry ( ws "," ws set-entry )*`],
    ["set-entry", `ident ws ":" ws expr`],
    ["instance-stmt", `ident ws "(" ws ( expr ( ws "," ws expr )* )? ws ")"`],
    // `place C(args) as name at (x,y) [rotate n] [mirror x|y]` — `as` and `at` are both
    // REQUIRED, and the grammar says so: an optional `as` would let a decoder emit the
    // legacy inline macro while believing it wrote an addressable instance.
    [
      "place-stmt",
      `"place" rws ident ws "(" ws ( expr ( ws "," ws expr )* )? ws ")" rws "as" rws ident rws "at" ws point ( rws "rotate" ws number )? ( rws "mirror" rws mirror-axis )?`,
    ],
    ["mirror-axis", `"x" | "y"`],
    ["assign-stmt", `ident ws "=" ws expr`],
    ...keepRules(),
    ["block", `"{" ws ( block-stmt ws )* "}"`],

    // ---- strip -----------------------------------------------------------
    // The cross-axis keyword is chosen BY THE DIRECTION, not offered as a pair: a
    // horizontal strip (`right`/`left`) shares a `height`, a vertical one (`down`/`up`)
    // shares a `width`, and `parseStrip` only ever looks for the one its direction
    // implies — so `strip right … width 3000` is a parse error, not a synonym.
    ["strip-stmt", `"strip" rws ( strip-h | strip-v ) ws "{" ws ( strip-room ws )* "}"`],
    ["strip-h", `( "right" | "left" ) rws "at" ws point rws "gap" ws expr ( rws "height" ws expr )?`],
    ["strip-v", `( "down" | "up" ) rws "at" ws point rws "gap" ws expr ( rws "width" ws expr )?`],
    // A strip child is NOT a `room` statement: it takes a main-axis extent instead of
    // `at`+`size`, and its `label` takes no `at (x,y)` anchor (`parseStripRoom` reads
    // the string and stops), so it gets its own label rule rather than sharing
    // `room-label`. Its clauses come in any order, as a `room`'s do, `size` once among them.
    ["strip-room", `"room" rws id-opt ${anyOrder("strip-room-clause", "strip-room-size")}`],
    ["strip-room-size", `"size" ws strip-size`],
    ["strip-room-clause", `strip-label | room-uses | room-floor | room-floor-offset`],
    ["strip-label", `"label" ws string`],
    ["strip-size", `expr ( ws "x" ws expr )?`],

    // ---- level (one storey; a plan-level block, body = ordinary statements) ----
    // The optional `height <expr>` sits in the HEADER, after the name and before the
    // block. A standalone `height` in the body is E_PARSE. The parser reads `slab`
    // then `clear` after the header height (MF-D1, RM-D17).
    [
      "level-stmt",
      `"level" rws ( "-" ws )? number ( rws string )? ( rws "height" ws expr )? ( rws "slab" ws expr )? ( rws "clear" ws expr )? ws block`,
    ],

    // ---- zone (a wing/department grouping; legal wherever a statement is) ----
    // `fill "#rrggbb"` (RM9.80b) after the label, on the header's own line (`blank`), once.
    ["zone-stmt", `"zone" rws ident ( rws string )? ( blank "fill" blank zone-fill )? ws block`],
    ["zone-fill", `"\\"#" hex6 "\\""`],
    ["hex6", `[0-9a-fA-F] [0-9a-fA-F] [0-9a-fA-F] [0-9a-fA-F] [0-9a-fA-F] [0-9a-fA-F]`],

    // ---- elements --------------------------------------------------------
    [
      "wall-stmt",
      `"wall" rws id-opt ident rws id-after "thickness" ws expr ( ws wall-material )? ( ws "height" ws expr )? ( ( ws wall-status )? ( ( ws wall-retaining )? ( ws "${LOAD_BEARING}" )? ( ws wall-body | blank wall-face ) | ( ws "${LOAD_BEARING}" )? ws wall-relation ) | ws wall-retaining ws ( wall-status ( ws "${LOAD_BEARING}" )? | "${LOAD_BEARING}" ws wall-status ) ( ws wall-body | blank wall-face ) )`,
    ],
    // `status existing|demolish|new` (B3a): after `height`, before the body, as the parser reads it.
    ["wall-status", `"status" rws ( ${litAlt(WALL_STATUSES)} )`],
    // `retaining left|right` (BW15.4): either side of `status`, side required, and only before a point body
    // (a `between`/`around` wall's direction is not the author's, so the parser refuses it there).
    ["wall-retaining", `"retaining" rws ( ${litAlt(RETAINING_SIDES)} )`],
    ["wall-face", `"face" blank ( ${litAlt(RETAINING_SIDES)} ) ws "{" ws point ws point ws "}"`],
    ["wall-body", `"{" ws point ws ( wall-vertex ws )+ ( "close" ws )? "}"`],
    // The pairwise forms (ADR 0028 §4) stand where the point list would: the rooms' shared
    // edge, or one ring on the outline of at least one listed room.
    ["wall-relation", `"between" rws ref rws "and" rws ref | "around" ws "[" ws ref ( rws ref )* ws "]"`],
    ["wall-material", `"material" rws ident ( rws ( "scale" | "angle" ) ws expr ){0,2}`],
    // A wall vertex is a plain point or a CURVED edge arriving at one (v1.24).
    //
    // Two arity facts are encoded in `wall-body` above rather than left to the
    // resolver, because BOTH are `ctx.fail` — parse errors with no catalogued code:
    // the body opens with a plain `point` (an `arc` cannot lead the list; there would
    // be nothing to curve away from) and then takes one or more further vertices,
    // since "a wall needs at least two points" counts arc endpoints too.
    ["wall-vertex", `point | wall-arc`],
    ["wall-arc", `"arc" ws point ws "radius" ws expr ( rws arc-dir )? ( rws "major" )?`],
    ["arc-dir", `"cw" | "ccw"`],
    // Only a rectangle takes a size. A point, polygon and circle share
    // the remaining tail.
    ["room-stmt", `"room" rws id-opt ( room-rect | ( room-poly | room-circle | room-seed ) room-tail )`],
    ["room-seed", `"from" rws "walls" rws "at" ws point`],
    // A rectangle is written by its centreline `size` or by its clear size (ADR 0039), never both:
    // `size` beside `clear`, `faces` without `clear` and either on a ring parse, and are always
    // `E_ROOM_CLEAR`, so the grammar does not offer them.
    [
      "room-rect",
      `room-pos ( ${anyOrder("room-clause", "room-size")} | ${anyOrder("room-clear-clause", "room-clear")} )`,
    ],
    ["room-size", `"size" ws dims`],
    ["room-clear", `"clear" ws dims`],
    ["room-clear-clause", `room-clause | room-faces`],
    ["room-faces", `"faces" rws ( ${litAlt(ROOM_EDGES)} ) rws ( ${litAlt(ROOM_FACE_CLASSES)} )`],
    ["room-tail", anyOrder("room-clause")],
    ["room-clause", `room-label | room-uses | room-floor | room-floor-offset`],
    // `floor_offset (…)` is the call of a component of that name (`isClause`), so a value never OPENS with a
    // parenthesis: its first operand is a signed one or an atom without one, and the rest is an expression's.
    ["room-floor-offset", `"floor_offset" ws offset-first ( ws offset-op ws unary-expr )*`],
    ["offset-first", `unary-op ws unary-expr | bare-atom ( ws "[" ws expr ws "]" )*`],
    ["offset-op", `"||" | "&&" | eq-op | cmp-op | ".." | add-op | mul-op`],
    // THREE vertices minimum, not two — `parseRoom` fails outright below three
    // ("A polygon room needs at least three vertices"), and a two-point ring is
    // exactly the degenerate thing a decoder would otherwise be free to emit.
    //
    // A ring may also curve (card ARC2): `arc (x,y) radius R [cw|ccw] [major]`, the wall's own
    // vertex clause (`readArcClause`), arriving at a vertex, so it never leads the ring; a ring with
    // an arc needs only two vertices (`parseRoom`: a segment of a circle). Hence two branches: three
    // or more plain points, or a point then anything with at least one arc in it. This grammar
    // rejected every arc-edged room until the showcase set (card SR2) put one in `examples/`.
    [
      "room-poly",
      `"polygon" ws point ( ws point ws point ( ws point )* | ( ws point )* ws wall-arc ( ws wall-vertex )* )`,
    ],
    ["room-circle", `"circle" rws "at" ws point ws "radius" ws expr`],
    ["room-pos", `"at" ws point | rel-dir rws ref ( rws "align" rws ident )? ( rws "gap" ws expr )?`],
    ["rel-dir", `"right-of" | "left-of" | "below" | "above"`],
    ["room-label", `"label" ws string ( ws "at" ws point )?`],
    ["room-uses", `"uses" rws use-kind ( rws use-kind )*`],
    // `floor boards <w>x<l>` and its clauses in any order, beside the pattern words.
    [
      "room-floor",
      `"floor" rws ( ${FLOOR_MATERIALS.map((m) => `"${m}"`).join(" | ")} | "boards" rws dims ( rws boards-clause )* )`,
    ],
    ["boards-clause", BOARDS_CLAUSE_WORDS.map((w) => `"${w}" ${BOARDS_CLAUSE_VALUES[w]}`).join(" | ")],
    ["use-kind", useKind],
    // The KIND word leads, after any `id=` (and an `id=` may follow it) — the shipped
    // `room polygon` / `room circle` / `dim faces` shape. Its alternation is INJECTED from
    // `DOOR_KINDS`, guarded above.
    [
      "door-stmt",
      `"door" rws id-opt ( door-kind rws id-after )? ( opening-free-pos ${anyOrder("door-free-clause", "opening-width")} | ( opening-hosted-pos | opening-edge-pos | opening-between-pos ) ${anyOrder("door-clause", "opening-width")} )`,
    ],
    ["door-kind", litAlt(DOOR_KINDS)],
    // One arm per DOOR_ENUMS key, then `open` and `head` — and one `<key>-val` production per
    // clause, all INJECTED from the table (`assertDoorVocab` above fails the build if a key
    // loses its production or a production stops deriving its alternation). An alternation
    // read through `anyOrder`: since card CO-1 a door's clauses come in any order. The non-enum
    // prefixes — `hinge near <vertex>`, `swing into <ref>` — are grammar structure rather than
    // enum members, so they are stated here beside the injection. `open <0..1>` and the vertical
    // `head` take a number, not a closed value set, so they are structure too. The kind word may
    // also come among the clauses (backlog EV.8), once in all, which a GBNF does not count.
    [
      "door-clause",
      [
        ...DOOR_CLAUSES.map((c) => `${lit(c)} rws ${c}-val`),
        `"open" ws expr`,
        `"lift" rws lift-val`,
        // `leaf (…)`, as `floor_offset (…)` below, is the call of a component of that name.
        `"leaf" ws offset-first ( ws offset-op ws unary-expr )*`,
        `"clear" rws "opening" ws expr`,
        `"head" ws expr`,
        "on-landing",
        "door-kind",
      ].join(" | "),
    ],
    // `on <stair>.landing [<n>]` after the placement: where the door stands, not which wall it is in.
    ["on-landing", `"on" rws ident ( "." ident )* ".landing" ( rws digits )?`],
    ["door-free-clause", `door-clause | opening-wall`],
    ["hinge-val", `"near" rws ( ${litAlt(DOOR_HINGE_NEAR)} ) | ${litAlt(DOOR_ENUMS.hinge)}`],
    ["swing-val", `"into" rws ref | ${litAlt(DOOR_SWING_BUILDING)} | ${litAlt(DOOR_ENUMS.swing)}`],
    ["slide-val", litAlt(DOOR_ENUMS.slide)],
    // `high` alone takes a length, so a decoder never stops at the bare word.
    ["lift-val", DOOR_LIFTS.map((v) => (v === "high" ? `${lit(v)} rws expr` : lit(v))).join(" | ")],
    // `sill` is a WINDOW's alone: a door or a cased opening starts at the floor — a `sill`
    // clause there is not a redundant one, it is not in the language. A kind word leads, as
    // on a `door`, and `hinge` takes the door's two sides, not `near`.
    [
      "window-stmt",
      `"window" rws id-opt ( window-kind rws id-after )? ( opening-free-pos ${anyOrder("window-free-clause", "opening-width")} | ( opening-hosted-pos | opening-edge-pos ) ${anyOrder("window-clause", "opening-width")} )`,
    ],
    [
      "window-clause",
      `"hinge" rws window-hinge | "sill" ws expr | "head" ws expr | "reveal" rws ident rws expr | "frame" ws expr | window-kind`,
    ],
    ["window-free-clause", `window-clause | opening-wall`],
    ["window-kind", litAlt(WINDOW_KINDS)],
    ["window-hinge", litAlt(DOOR_ENUMS.hinge)],
    [
      "opening-stmt",
      `"opening" rws id-opt ( opening-free-pos ${anyOrder("opening-free-clause", "opening-width")} | ( opening-hosted-pos | opening-edge-pos | opening-between-pos ) ${anyOrder("opening-clause", "opening-width")} )`,
    ],
    ["opening-clause", `"head" ws expr`],
    ["opening-free-clause", `opening-clause | opening-wall`],
    ["opening-width", `"width" ws expr`],
    /*
     * The shared placements of `door`/`window`/`opening`, and the ONE place the
     * either/or between the two forms is stated.
     *
     * The `wall <id|category>` clause pairs with the FREE form only. After
     * `on <wall> at <pos>` the host is already named by construction, and the parsers
     * offer the clause on exactly that (`at ? [wallClause(…)] : []` in
     * src/elements/{door,window,opening}.ts), so `door on w1 at 50% width 900 wall w1`
     * is a PARSE error — no `E_*` code, no recovery, the statement is simply not in the
     * language. A grammar that offers the clause after `on` hands a constrained decoder
     * the one output it exists to make impossible, which is why each statement splits its
     * clause set (`<stmt>-free-clause` adds `opening-wall`) rather than sharing one.
     */
    ["opening-free-pos", `"at" ws point`],
    ["opening-hosted-pos", `"on" rws ref rws "at" ws attach-pos`],
    ["opening-wall", `"wall" rws ref`],
    /*
     * The relational placements (ADR 0028 §5). `on <room>.<edge>` may leave its position
     * out (the parser accepts that only for a name ending in an edge word, so the
     * production names the edge word), and `between <A> and <B>` is a door's or a cased
     * opening's alone: `window.parse()` refuses it, so `window-stmt` does not offer it.
     */
    ["opening-edge-pos", `"on" rws edge-ref`],
    ["edge-ref", `ref "." ( ${litAlt(EDGE_WORDS)} )`],
    ["opening-between-pos", `"between" rws ref rws "and" rws ref ( rws "at" ws attach-pos )?`],
    /*
     * The attachment position is a full EXPRESSION (v1.27.0), not a bare number — a
     * `for`-generated run of openings places itself with `on w1 at bay * i + 600`.
     *
     * It is `attach-expr`, not `expr`, for one reason: in this slot `%` is the percent
     * SUFFIX, so `src/attach.ts` parses it with `noModulo` and a trailing `%` always
     * ENDS the expression (`on w1 at 1000 % 3 width 900` is a parse error, not a
     * modulo). `attach-expr` mirrors the precedence cascade with `%` removed from the
     * multiplicative operators, and stops there: a parenthesised sub-expression, an
     * index and a call argument all reach the FULL `expr` again through the shared
     * `atom`/`postfix-expr`, exactly as the parser does when it recurses into
     * `parseExpr` with no options. Writing `expr` here instead would hand a constrained
     * decoder `at 1000 % 3` — the one output shape this file exists to make impossible.
     */
    /*
     * ADR 0028 §5's datum positions join it: `axis <label>` (a number or a letter label) and
     * `<expr> from start|end|<room>.<edge>`, both of which `parseAttachPos` reads.
     */
    [
      "attach-pos",
      `"center" | "axis" rws axis-label | "corner" rws ref | attach-expr ws "%" | attach-expr ( rws "from" rws ( ref | ( ( "face" rws )? ( "start" | "end" | edge-ref ) | ref "." ( "start" | "end" ) ) rws "to" rws "jamb" ) )?`,
    ],
    ["axis-label", `[0-9]+ | ident`],
    /*
     * Two placement shapes, absolute and room-relative, sharing one set of clauses in any
     * order. The trailing `in <roomId>` is one of them: after the room-relative form, which
     * already named the room, it is a repeat the parser reports (`E_DUP_CLAUSE`), as any
     * other repeat. An `id=` may follow the category word.
     */
    [
      "furniture-stmt",
      `"furniture" rws id-opt ident rws id-after ( furn-placed | furn-roomed | furn-poly | furn-back )`,
    ],
    ["furn-poly", `outdoor-poly ${anyOrder("furn-poly-clause")}`],
    ["furn-poly-clause", `"label" ws string | "in" rws ref | furn-seating`],
    // How many segments, and how they may bend, is resolve's to say, as is which kinds are drawn so (`E_FURN_BACK`).
    [
      "furn-back",
      `"back" ws point ws point ( ws point )* ws "depth" ws expr ( ws "side" rws ( "left" | "right" ) )? ${anyOrder("furn-back-clause")}`,
    ],
    ["furn-back-clause", `"label" ws string | "clear" rws "front" ws expr furn-allow* | "in" rws ref`],
    // The parser reads either way to name the side on either shape; resolve refuses the wrong one.
    [
      "furn-seating",
      `"seating" rws ( ${SEATING_SIDES.map((s) => `"${s}"`).join(" | ")} | "edge" rws "from" ws point ws "to" ws point ) rws "stools" ws expr ws "overhang" ws expr ( ws "clear" rws "behind" ws expr )?`,
    ],
    // Any piece here, as the parser reads it: resolve keeps the block to the tall cabinets and the heights to their total.
    [
      "furn-drain",
      `"drain" rws "channel" rws ( ${SEATING_SIDES.map((s) => `"${s}"`).join(" | ")} ) ( blank ( "offset" | "length" ) ws expr ( blank ( "offset" | "length" ) ws expr )? )?`,
    ],
    ["furn-sections", `"sections" rws "height" ws expr ws "{" ws furn-section ( ws furn-section )* ws "}"`],
    ["furn-section", `( ${SECTION_KINDS.map((k) => `"${k}"`).join(" | ")} ) rws "height" ws expr`],
    ["furn-placed", `( furn-at | furn-against | furn-against-edge ) ${anyOrder("furniture-clause")}`],
    ["furn-roomed", `"in" rws ref rws in-place ${anyOrder("furniture-clause")}`],
    ["furn-at", `"at" ws point`],
    // `segment`, `offset`, `side` — read once each, in this order (a fixed run of
    // `if`s, like every other element's clause list).
    [
      "furn-against",
      `"against" rws "wall" rws ref ( ws "segment" ws segment-sel )? ( ws "offset" ws expr )? ( ws "side" rws ident )?`,
    ],
    // `segment <n>`, or a selector aliasing it (PS3.5): a compass word or `containing <room>.<edge>`.
    ["segment-sel", `${litAlt(SEGMENT_COMPASS_WORDS)} | "containing" rws edge-ref | expr`],
    // `against <room>.<edge> [offset <mm>]` (ADR 0029 §2): the room edge the piece backs onto.
    ["furn-against-edge", `"against" rws edge-ref ( ws "offset" ws expr )?`],
    ["in-place", `"centered" | "anchor" rws anchor ( ws "flush" )? ( ws "inset" ws expr )?`],
    ["anchor", anchor],
    // The clauses after the placement, any order (card CO-1). `rotate` and `facing` may now both
    // be derived: the parser reads the pair so that resolve can refuse it (`E_FACING_CONFLICT`,
    // ADR 0029 §3), a catalogued code, and an order-free run cannot leave one out without the other.
    [
      "furniture-clause",
      `"size" ws dims | "label" ws string | "rotate" ws expr | "facing" rws ref | "mirror" | "clear" rws ( ${CLEAR_ZONES.map((z) => `"${z}"`).join(" | ")} ) ws expr furn-allow* | "clear" rws "corners" furn-allow* | furn-seating | furn-drain | "in" rws ref | furn-sections`,
    ],
    // `ident` also takes the furniture clause words the parser refuses (ALLOW_NO_KIND, including
    // `mirror`, `allow` and `within`). The resolver refuses ALLOW_KEPT, a repeated family and
    // `within` on `front` or `corners` or outside the positive range. The header gives both word lists.
    ["furn-allow", `blank "allow" blank ident ( blank "within" ws expr )?`],
    [
      "dim-stmt",
      `"dim" ( ( rws dim-ref )? ws point ws "->" ws point | rws dim-curve ) ( ws "offset" ws expr )? ( ws "text" ws string )?`,
    ],
    ["dim-curve", `"radius" rws ref ( rws "segment" ws segment-sel )? | "diameter" rws ref`],
    ["dim-ref", `"faces" | "clear"`],
    ["column-stmt", `"column" rws id-opt "at" ws point ws "size" ws dims`],
    [
      "stair-stmt",
      `"stair" rws id-opt ( "at" ws point ws "size" ws dims ws "dir" rws vert-dir ( ws "width" ws expr )? ( blank stair-rail )? | "dir" rws vert-dir ws "width" ws expr ( blank stair-rail )? ws "{" ws stair-piece ( ws stair-piece )+ ws "}" )`,
    ],
    // On the stair's own line, so `blank`: `sp1`, `rws` and `ws` may each cross to the next one.
    ["stair-rail", `"rail" blank rail-edge ( ( sp "," sp | blank ) rail-edge )*`],
    [
      "stair-piece",
      `"flight" rws "at" ws point ws "size" ws dims ( ws "risers" ws expr )? | "landing" rws "at" ws point ws "size" ws dims ( ws "winders" ws expr ( blank "turn" blank ( "left" | "right" ) )? )?`,
    ],
    ["elevator-stmt", `"elevator" rws id-opt "at" ws point ws "size" ws dims`],
    ["escalator-stmt", `"escalator" rws id-opt "at" ws point ws "size" ws dims ws "dir" rws vert-dir`],
    ["vert-dir", `"up" | "down"`],
    /*
     * `roof` takes NO `id=`: the shape word leads directly, the way `room polygon` /
     * `room circle` and a door KIND do. The two spellings are alternatives, never a
     * sequence — `roof overhang 600 polygon (0,0) …` is not in the language — so this is
     * a split production and not a pair of optional tails, for exactly the reason
     * the opening placements are: a decoder offered both would emit the one output shape this
     * file exists to make impossible. The ring is `point point point ( ws point )*`
     * rather than `( ws point ){3,}`, because three is a MINIMUM the parser enforces.
     */
    /*
     * Both outlines take the same pitch clauses. A ceiling requires a wall at resolve.
     */
    [
      "roof-stmt",
      `"roof" rws ( roof-overhang | roof-polygon ) ( rws ( roof-edges | roof-slope ( rws roof-dormer )* | roof-level ) )? ( rws wall-status )?`,
    ],
    [
      "roof-overhang",
      `"overhang" ws expr ( rws "verge" ws expr )? ( rws "wall" rws ( ref | "(" ws ref ( ws "," ws ref )* ws ")" ) )?`,
    ],
    ["roof-polygon", `"polygon" ws point ws point ws point ( ws point )*`],
    // With no pitch, `eaves` is a flat roof's top (card RM9.464).
    ["roof-level", `"eaves" ws expr`],
    ["roof-edges", `"edges" ( rws ( ${litAlt(ROOF_EDGE_WORDS)} ) )+ rws roof-pitch`],
    [
      "roof-slope",
      `"ridge" rws ( "x" rws roof-pitch ( rws ( "up" | "down" ) rws roof-side )* | "y" rws roof-pitch ( rws ( "left" | "right" ) rws roof-side )* ) | "rise" rws ( "up" | "down" | "left" | "right" ) rws roof-pitch`,
    ],
    // A side's own values after a gable's common ones: at least one of the three, in this order.
    [
      "roof-side",
      `"pitch" ws expr ( rws "eaves" ws expr )? ( rws "ceiling" ws expr )? | "eaves" ws expr ( rws "ceiling" ws expr )? | "ceiling" ws expr`,
    ],
    // Resolve refuses a dormer on `rise` or a `polygon`, and one on a side with no eave (`E_ROOF_DORMER`).
    [
      "roof-dormer",
      `"dormer" rws ( "up" | "down" | "left" | "right" ) rws expr rws expr rws "eaves" ws expr rws "pitch" ws expr ( rws "ceiling" ws expr )?`,
    ],
    [
      "roof-pitch",
      `"pitch" ws expr ( rws "eaves" ws expr )? ( rws "ceiling" ws expr ( rws "slope" ws expr )? ( rws "flat" ws expr )? )?`,
    ],
    // `id=` or `at` must follow the word (`ElementDef.contextual`), then every clause in this one order. `roof` and
    // `status` stand on the line of the word before them (`blank`). The word after `roof` may be on the next line, and
    // the parser takes any as the id, `overhang` and `polygon` too; no roof has such an id, so resolve refuses it.
    [
      "roof-window-stmt",
      `"roof_window" rws id-opt "at" ws point ws "width" ws expr rws "length" ws expr ( blank "roof" rws ident )? ( blank wall-status )?`,
    ],
    /*
     * `void` (plan decision CR-D8): the rectangle or a ring of four points or more, each with
     * its own `rail` words — side words on the rectangle, `all|none` or 0-based edge numbers
     * (`digits`, a whole number) on the ring — so neither spelling derives the other's words.
     */
    ["void-stmt", `"void" rws id-opt ( void-rect | void-poly )`],
    ["void-rect", `"at" ws point ws "size" ws dims ( ws "rail" rws rail-edge ( ( ws "," ws | rws ) rail-edge )* )?`],
    [
      "void-poly",
      `"polygon" ws point ws point ws point ws point ( ws point )* ( ws "rail" rws void-edge ( ( ws "," ws | rws ) void-edge )* )?`,
    ],
    ["void-edge", `${litAlt(RAIL_EDGES.filter((w) => !(RAIL_SIDES as readonly string[]).includes(w)))} | digits`],
    /*
     * `outdoor` mirrors `room`'s shape exactly — the KIND word after any `id=` (an `id=` may
     * follow it too), then one of two mutually-exclusive spellings, then the clauses in any
     * order, the rectangle's `size` once among them. Split, not one shared tail, for the
     * same reason `room-rect | room-poly` is: a decoder offered `size` after a ring would emit
     * the one shape this file exists to make impossible. Three vertices minimum on the ring,
     * the parser's own floor.
     *
     * `rail` renders as `rail-edge ( rws rail-edge )*` because the clause really is
     * repeatable, and the comma spelling is a separate arm rather than an optional comma
     * inside the repeat — `rail top,` with nothing after it is not in the language.
     */
    [
      "outdoor-stmt",
      `"outdoor" rws id-opt outdoor-kind rws id-after ( "at" ws point ( ws outdoor-clause | blank outdoor-steps )* ws outdoor-size ( ws ( outdoor-clause | outdoor-size ) | blank outdoor-steps )* | outdoor-poly ${anyOrder("outdoor-clause")} )`,
    ],
    ["outdoor-kind", litAlt(OUTDOOR_KINDS)],
    ["outdoor-size", `"size" ws dims`],
    ["outdoor-clause", `outdoor-label | outdoor-rail`],
    ["outdoor-poly", `"polygon" ws point ws point ws point ( ws point )*`],
    ["outdoor-label", `"label" ws string`],
    ["outdoor-rail", `"rail" rws rail-edge ( ( ws "," ws | rws ) rail-edge )*`],
    // Only on the rectangle, and on the surface's own line (`blank`). `risers` and `going` take no value that
    // opens with a parenthesis; `expr` is wider there, as it is for a roof's plane clauses.
    [
      "outdoor-steps",
      `"steps" blank ( "down" | "up" ) blank ( ${litAlt(RAIL_SIDES)} ) blank "risers" ws expr blank "going" ws expr ( blank "drop" ws expr )?`,
    ],
    ["rail-edge", litAlt(RAIL_EDGES)],
    // The style word LEADS and is optional (the `door-kind` shape). A fence body is a
    // point list with an optional `close`, exactly like a wall's — minus `arc`, which is
    // refused by the compiler (`E_FENCE_CURVED`) and so must not be derivable here.
    // TWO vertices minimum, not one — `fence.parse` fails outright below two ("A fence
    // needs at least two points"), exactly as `wall` does, and a one-point run is
    // precisely the degenerate thing a decoder would otherwise be free to emit. The first
    // draft wrote `( point ws )*` here and the agreement corpus caught it on the first
    // run: the grammar DERIVED a form the parser refuses, which is the one defect this
    // whole file exists to prevent.
    ["fence-stmt", `"fence" rws id-opt ( fence-style rws )? "{" ws point ws ( point ws )+ ( "close" ws )? "}"`],
    ["fence-style", litAlt(FENCE_STYLES)],

    // A route belongs in a block. Only the plan can switch on a kind.
    ["route-stmt", `"route" rws id-opt route-kind ws point ( ws point )+ ( ws "label" ws string )?`],
    ["route-kind", litAlt(ROUTE_KINDS)],
    ["show-route-stmt", `"show" blank "route" rws route-kind`],
    // `section <name|int> (x,y)->(x,y) look <compass>` (RM6.1): a PLAN statement, never a block one
    // (`E_SECTION_SCOPE` inside any block), so it is no `element` alternative.
    // The name is an identifier or a positive whole number, as the parser takes it (no sign, no
    // fraction, no unit).
    ["section-stmt", `"section" rws ( ident | [1-9] [0-9]* ) ws point ws "->" ws point ws "look" rws compass-dir`],
    // `walls from rooms` (ADR 0028 §3). The body holds `except`, `open between` and
    // `between … thickness` clauses, the closed list the parser accepts.
    [
      "walls-stmt",
      `"walls" rws "from" rws "rooms" rws "exterior" rws expr rws "partition" rws expr ( ws wall-status )? ( ws "{" ws ( walls-clause ws )* "}" )?`,
    ],
    [
      "walls-clause",
      `"except" rws ident ( rws ident )* | "open" rws id-opt "between" rws ident rws "and" rws ident ( rws "width" rws expr )? | "between" rws ident rws "and" rws ident rws "thickness" rws expr`,
    ],

    // ---- shared clause pieces -------------------------------------------
    ["id-opt", `( "id" ws "=" ws ident rws )?`],
    // After the kind word (card CO-1): `idAfterKind` reads every `id=` there, each past the first
    // an `E_DUP_CLAUSE`, so the grammar takes a repeat as it does a repeated clause.
    ["id-after", `( "id" ws "=" ws ident rws )*`],
    ["point", `"(" ws expr ws "," ws expr ws ")"`],
    ["dims", `expr ws "x" ws expr`],

    // ---- expressions (bounded, non-left-recursive precedence cascade) ----
    ["expr", `or-expr`],
    ["or-expr", `and-expr ( ws "||" ws and-expr )*`],
    ["and-expr", `eq-expr ( ws "&&" ws eq-expr )*`],
    ["eq-expr", `cmp-expr ( ws eq-op ws cmp-expr )*`],
    ["eq-op", `"==" | "!="`],
    ["cmp-expr", `range-expr ( ws cmp-op ws range-expr )*`],
    ["cmp-op", `"<=" | ">=" | "<" | ">"`],
    ["range-expr", `add-expr ( ws ".." ws add-expr )*`],
    ["add-expr", `mul-expr ( ws add-op ws mul-expr )*`],
    ["add-op", `"+" | "-"`],
    ["mul-expr", `unary-expr ( ws mul-op ws unary-expr )*`],
    ["mul-op", `"*" | "/" | "%"`],
    // The same cascade with `%` taken out of the multiplicative operators, for the one
    // slot where `%` is a suffix rather than an operator (see `attach-pos`). It rejoins
    // the shared cascade at `unary-expr`, below which `%` cannot appear anyway.
    ["attach-expr", `nm-or-expr`],
    ["nm-or-expr", `nm-and-expr ( ws "||" ws nm-and-expr )*`],
    ["nm-and-expr", `nm-eq-expr ( ws "&&" ws nm-eq-expr )*`],
    ["nm-eq-expr", `nm-cmp-expr ( ws eq-op ws nm-cmp-expr )*`],
    ["nm-cmp-expr", `nm-range-expr ( ws cmp-op ws nm-range-expr )*`],
    ["nm-range-expr", `nm-add-expr ( ws ".." ws nm-add-expr )*`],
    ["nm-add-expr", `nm-mul-expr ( ws add-op ws nm-mul-expr )*`],
    ["nm-mul-expr", `unary-expr ( ws nm-mul-op ws unary-expr )*`],
    ["nm-mul-op", `"*" | "/"`],
    ["unary-expr", `unary-op ws unary-expr | postfix-expr`],
    ["unary-op", `"-" | "+" | "!"`],
    ["postfix-expr", `atom ( ws "[" ws expr ws "]" )*`],
    // `ref` is defined ONCE, down in the lexical section (it is the dotted form). It
    // used to be defined a second time here as a bare `ident`, which is a duplicate
    // rule name in the emitted file: one of the two lines is dead in any GBNF engine,
    // and some reject the grammar outright.
    ["atom", `bare-atom | "(" ws expr ws ")"`],
    ["bare-atom", `number | string | array | if-expr | call | ref`],
    ["call", `ident ws "(" ws ( expr ( ws "," ws expr )* )? ws ")"`],
    ["array", `"[" ws ( expr ( ws "," ws expr )* )? ws "]"`],
    ["if-expr", `"if" ws expr ws "{" ws expr ws "}" ws "else" ws "{" ws expr ws "}"`],

    // ---- lexical ---------------------------------------------------------
    // A numeric literal may carry an optional unit suffix, metric (mm|cm|m) or
    // imperial (ft|in|<ft>ft<in>in), folded to millimetres by the lexer; the value
    // is scaled, the token shape is otherwise a number. Imperial forms the lexer
    // refuses (`12'6"`, `1/2in`, `12ft6`) are not generated. The integer part is optional (`.5` lexes as a number —
    // `c === "." && isDigit(peek(1))` in `lexImpl`) but the fraction's digits are not,
    // so `5.` is a lex error in both.
    ["number", `( digits frac? | frac ) unit?`],
    ["digits", `[0-9]+`],
    ["frac", `"." digits`],
    ["unit", `"mm" | "cm" | "m" | "ft" ( ( digits frac? | frac ) "in" )? | "in"`],
    ["ident", `[a-zA-Z_] [a-zA-Z0-9_]*`],
    // A REFERENCE to an element, which may be namespaced by a `place`d instance
    // (`west.perimeter`). Declarations keep the undotted `ident` — a dotted name in a
    // declaration position is `E_DOTTED_DECL`, and the grammar must not invite one. `axis.3` is
    // the one dotted word a digit continues (`lexImpl`): a positioning axis read by its label.
    ["ref", `"axis." digits | ident ( "." ident )*`],
    ["string", `"\\"" str-char* "\\""`],
    ["str-char", `str-plain | str-esc | interp`],
    ["str-plain", `[^"\\\\{}\\n]`],
    ["str-esc", `"\\\\" ( [^\\n] | "\\n" )`],
    ["interp", `"{" ws expr ws "}"`],

    // ---- layout / whitespace (bounded inline; blank & comment lines ok) --
    ["ws", `sp cont*`],
    ["rws", `sp1 ws`],
    ["sp", `[ \\t\\r]{0,80}`],
    ["blank", `[ \\t\\r] sp`],
    ["sp1", `[ \\t\\r] | comment "\\n" | "\\n"`],
    ["cont", `comment "\\n" sp | "\\n" sp`],
    ["comment", `"#" [^\\n]*`],
  ];
}

const HEADER = `# ArchLang GBNF grammar — a constrained-decoding grammar for llama.cpp-style samplers.
#
# GENERATED by scripts/gen-gbnf.ts from src/grammar/tokens.ts (keywords/operators)
# plus USE_KINDS / FURNITURE_ANCHORS from src/ast.ts. Do NOT edit by hand — run
# \`npx tsx scripts/gen-gbnf.ts\`; CI checks drift (test/gbnf-drift.test.ts).
#
# Feed it to a constrained sampler (llama.cpp \`--grammar-file\`, or the \`grammar\`
# field of a server completion) to force a model to emit syntactically well-formed
# ArchLang. This is a PRACTICAL grammar: intentionally a superset / approximation of
# the hand-written parser (src/parser.ts) — it constrains the keyword-first
# statement shapes and enum vocabularies but accepts some token spacings and
# attribute orders the parser is stricter about. It must never REJECT a valid .arch;
# the parser + its catalogued diagnostics remain the source of truth for validity.
# The furn-allow rule accepts any identifier.
# After allow, the parser refuses ${[...ALLOW_NO_KIND].join(", ")}.
# After allow, the resolver refuses ${[...ALLOW_KEPT].join(", ")}.
# Deterministic bytes (no version / date).
`;

/** The GBNF grammar text (pure — safe for the drift test). */
export function renderGbnf(): string {
  const pairs = rules();
  assertVocab(pairs);
  const body = pairs.map(([name, prod]) => `${name} ::= ${prod}`).join("\n");
  return `${HEADER}\n${body}\n`;
}

/** Write the grammar to disk (CLI entry). */
export function main(): void {
  writeFileSync(resolve(ROOT, "grammars/archlang.gbnf"), renderGbnf());
  process.stdout.write("✓ generated grammars/archlang.gbnf from src/grammar/tokens.ts\n");
}

// Run only when invoked directly (not when imported by the drift test).
if (isDirectRun(import.meta.url)) main();
