/**
 * Inventory of the numbers in `src/` that a second plan unit would have to convert: every numeric
 * literal, sorted by what its position in the code says about its dimension. It is the measurement
 * behind the feet-and-inches design's first open problem (which inline literals are lengths, and
 * which are counts or ratios), so the size of the conversion work is a count, not a guess.
 *
 * It reads source only: it compiles nothing, changes nothing and is not a gate. A gate over every
 * literal would stop each unrelated change that writes a number; the conversion step adds its gate
 * over the sites it has converted.
 *
 * The classes, decided in this order (the first rule that matches wins). `mm × 80/127` leaves the
 * first group alone and moves the second:
 *
 * Unit-free:
 * - `type`: a literal type or an enum member; no value at run time.
 * - `index`: an array index, or an argument of a method that takes a position or a count
 *   ({@link INDEX_CALLEES}).
 * - `bits`: an operand of a bitwise operator.
 * - `zero`: 0 is the same length in every unit.
 * - `named-other`: under a name that says angle, ratio, count or budget ({@link OTHER_NAME}).
 * - `ratio`: an operand of `*`, `/`, `%` or `**`. A product's literal factor is dimensionless unless
 *   it is a unit conversion, which is the next class.
 * - `angle`: 45, 90, 180, 270 or 360 anywhere else.
 * - `count`: 1 or 2 beside `+` or `-` (`i + 1`), or compared with a `.length` or a `.size`. A 1 or 2
 *   compared with anything else is a `candidate`: `ox > 1` is a 1 mm threshold.
 *
 * Carries a unit, or may:
 * - `named-length`: under a name that says millimetres ({@link LENGTH_NAME}). A length by declaration.
 * - `named-area`: under a name that says square millimetres or square metres ({@link AREA_NAME}).
 * - `conversion`: a factor between units (1000, 1e6, 25.4 …) beside `*` or `/`. Where millimetres
 *   become metres or square metres is where a reported number leaves the plan's unit.
 * - `epsilon`: a magnitude under 0.01 beside `+`, `-` or a comparison: a tolerance, which is a small
 *   length or area.
 * - `candidate`: everything else. Somebody has to read it. Split by where it stands: `additive`,
 *   `comparison`, `argument`, `initializer`, `array`, `property`, `other`.
 *
 * The rules read syntax, so they are a first sort and are wrong both ways. The "to read" total is
 * therefore not an upper bound on the lengths, and the unit-free classes are not proven free:
 * - a ratio written as an initializer is a `candidate` (too many);
 * - a length multiplied by a literal count hides a length-typed expression behind a `ratio`;
 * - `x + 1` and `x - 2` are `count` even where the 1 or 2 is a millimetre;
 * - a name decides before the position does, so a length under a name that says limit or count is
 *   `named-other`. `MAX_` alone is not such a name (`MAX_HEIGHT` is 100,000 mm).
 * The conversion step samples the unit-free classes file by file; it does not skip them.
 *
 * Run: `npx tsx scripts/unit-seam-inventory.ts [--json] [--files] [path …]` (default `src`).
 * `--files` adds a per-file table; `--json` prints every literal. Exit 0, or 3 on a bad argument.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { isDirectRun } from "./direct-run.js";

export type LiteralClass =
  | "type"
  | "index"
  | "bits"
  | "zero"
  | "named-other"
  | "ratio"
  | "angle"
  | "count"
  | "named-length"
  | "named-area"
  | "conversion"
  | "epsilon"
  | "candidate";

export type CandidateContext = "additive" | "comparison" | "argument" | "initializer" | "array" | "property" | "other";

export interface LiteralSite {
  file: string;
  /** 1-based. */
  line: number;
  /** The literal as written, with its sign. */
  text: string;
  value: number;
  cls: LiteralClass;
  /** Only for `candidate`. */
  context?: CandidateContext;
  /** The declaration or property name a `named-*` class was read from. */
  name?: string;
}

/** The classes a unit conversion never touches. */
export const UNIT_FREE: readonly LiteralClass[] = [
  "type",
  "index",
  "bits",
  "zero",
  "named-other",
  "ratio",
  "angle",
  "count",
];

/** A name that says millimetres: `WALL_MM`, `tolMm`, `GAP_MM_MIN`, and `mm` alone. */
export const LENGTH_NAME = /(?:_MM(?:_|$)|[a-z0-9]Mm(?:[A-Z]|$)|^mm$|^Mm)/;
/** A name that says an area: `MIN_AREA_M2`, `areaMm2`, `SQM`. */
export const AREA_NAME = /(?:MM2|Mm2|_M2(?:_|$)|[a-z0-9]M2(?:[A-Z]|$)|AREA|Area|SQM|Sqm)/;
/** A name that says angle, ratio, count or budget. `MAX_` alone does not: `MAX_HEIGHT` is a length. */
export const OTHER_NAME =
  /(?:DEG|Deg|ANGLE|Angle|RAD(?:_|$)|RATIO|Ratio|FACTOR|Factor|FRAC|Frac|PCT|Pct|PERCENT|COUNT|Count|STEPS|Steps|LIMIT|Limit|BUDGET|Budget|OPACITY|Opacity|WEIGHT|Weight|INDEX|Index|DIGITS|Digits|PRECISION|PLACES)/;

/** Methods whose numeric arguments are positions or counts. */
export const INDEX_CALLEES: ReadonlySet<string> = new Set([
  "at",
  "charAt",
  "charCodeAt",
  "codePointAt",
  "fill",
  "indexOf",
  "lastIndexOf",
  "padEnd",
  "padStart",
  "repeat",
  "slice",
  "splice",
  "substring",
  "toFixed",
  "toPrecision",
  "toString",
  "chargeSteps",
]);

/**
 * Files whose numbers are not in the plan's unit at all, with the reason. Their literals are counted
 * apart ("outside"), whatever class the syntax gives them.
 */
export const OUTSIDE: readonly (readonly [prefix: string, why: string])[] = [
  ["src/cli/", "the command line: terminal columns, exit codes, file sizes"],
  ["src/cli.ts", "the command line"],
  ["src/lsp.ts", "editor positions"],
  ["src/lexer.ts", "character codes and token positions"],
  ["src/parser.ts", "token positions and precedences; its synthesized defaults are listed by hand in the design note"],
  ["src/text-metrics.ts", "font advance widths, in thousandths of the font size"],
  ["src/algebra/", "matrix entries and group tables"],
  ["src/hash.ts", "hash constants"],
  ["src/grammar/", "grammar tables"],
  ["src/error-catalog", "message tables"],
  ["src/markdown.ts", "text layout of a report"],
  ["src/unified-diff.ts", "line counts"],
  ["src/share.ts", "encoding constants"],
  ["src/import/", "another format's own units, converted to millimetres before the plan exists"],
];

/** The reason a file is outside the plan's unit, or undefined. */
export function outsideReason(file: string): string | undefined {
  return OUTSIDE.find(([prefix]) => file.startsWith(prefix))?.[1];
}

const ANGLES: ReadonlySet<number> = new Set([45, 90, 180, 270, 360]);
/** Factors between millimetres, centimetres, metres, inches and feet, and their squares. */
const CONVERSIONS: ReadonlySet<number> = new Set([
  1000, 1e6, 0.001, 1e-6, 25.4, 304.8, 100, 1e4, 0.01, 10, 0.1, 12, 144,
]);

const MULTIPLICATIVE: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
  ts.SyntaxKind.AsteriskAsteriskToken,
  ts.SyntaxKind.AsteriskEqualsToken,
  ts.SyntaxKind.SlashEqualsToken,
  ts.SyntaxKind.PercentEqualsToken,
]);
const BITWISE: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.AmpersandToken,
  ts.SyntaxKind.BarToken,
  ts.SyntaxKind.CaretToken,
  ts.SyntaxKind.LessThanLessThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken,
  ts.SyntaxKind.AmpersandEqualsToken,
  ts.SyntaxKind.BarEqualsToken,
  ts.SyntaxKind.CaretEqualsToken,
  ts.SyntaxKind.LessThanLessThanEqualsToken,
  ts.SyntaxKind.GreaterThanGreaterThanEqualsToken,
]);
const ADDITIVE: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.PlusEqualsToken,
  ts.SyntaxKind.MinusEqualsToken,
]);
const COMPARISON: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
]);

/** The node that uses the literal's value: past parentheses, a sign, `as` and `satisfies`. */
function user(n: ts.Node): { top: ts.Node; parent: ts.Node } {
  let top = n;
  let parent = n.parent;
  while (
    ts.isParenthesizedExpression(parent) ||
    ts.isPrefixUnaryExpression(parent) ||
    ts.isAsExpression(parent) ||
    ts.isSatisfiesExpression(parent)
  ) {
    top = parent;
    parent = parent.parent;
  }
  return { top, parent };
}

/**
 * The nearest name the literal's value is stored under: a variable, a property, a parameter default.
 * The walk passes containers and arithmetic (a table of lengths is lengths) and stops at a function
 * or a call, whose result is not the literal.
 */
function storedUnder(n: ts.Node): string[] {
  const names: string[] = [];
  for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
    if (ts.isFunctionLike(p) || ts.isCallExpression(p) || ts.isNewExpression(p) || ts.isBlock(p)) break;
    if (
      (ts.isVariableDeclaration(p) ||
        ts.isPropertyAssignment(p) ||
        ts.isPropertyDeclaration(p) ||
        ts.isParameter(p) ||
        ts.isBindingElement(p)) &&
      (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))
    )
      names.push(p.name.text);
    if (ts.isVariableDeclaration(p) || ts.isPropertyDeclaration(p) || ts.isParameter(p)) break;
  }
  return names;
}

function calleeName(call: ts.CallExpression): string | undefined {
  const e = call.expression;
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e)) return e.name.text;
  return undefined;
}

function classify(n: ts.NumericLiteral): Pick<LiteralSite, "cls" | "context" | "name" | "value" | "text"> {
  const { top, parent } = user(n);
  const text = top
    .getText()
    .replaceAll(/[()\s]/g, "")
    .replace(/(as|satisfies).*$/, "");
  const magnitude = Number(n.text);
  const value = /^-/.test(text) ? -magnitude : magnitude;
  const done = (cls: LiteralClass, extra: { context?: CandidateContext; name?: string } = {}) => ({
    cls,
    value,
    text,
    ...extra,
  });

  if (ts.isLiteralTypeNode(parent) || ts.isEnumMember(parent)) return done("type");
  if (ts.isElementAccessExpression(parent) && parent.argumentExpression === top) return done("index");
  if (ts.isCallExpression(parent) && parent.arguments.includes(top as ts.Expression)) {
    const callee = calleeName(parent);
    if (callee !== undefined && INDEX_CALLEES.has(callee)) return done("index");
  }
  const op = ts.isBinaryExpression(parent) ? parent.operatorToken.kind : undefined;
  if (op !== undefined && BITWISE.has(op)) return done("bits");
  if (magnitude === 0) return done("zero");

  for (const name of storedUnder(n)) {
    // An area name holds `MM2`; read it before the length name, which `Mm2` would also match.
    if (AREA_NAME.test(name)) return done("named-area", { name });
    if (LENGTH_NAME.test(name)) return done("named-length", { name });
    if (OTHER_NAME.test(name)) return done("named-other", { name });
  }

  if (op !== undefined && MULTIPLICATIVE.has(op)) return done(CONVERSIONS.has(magnitude) ? "conversion" : "ratio");
  const additive = op !== undefined && ADDITIVE.has(op);
  const comparison = op !== undefined && COMPARISON.has(op);
  if ((additive || comparison) && magnitude < 0.01) return done("epsilon");
  if (ANGLES.has(magnitude)) return done("angle");
  if (magnitude === 1 || magnitude === 2) {
    if (additive) return done("count");
    if (comparison && ts.isBinaryExpression(parent)) {
      const other = parent.left === top ? parent.right : parent.left;
      if (ts.isPropertyAccessExpression(other) && (other.name.text === "length" || other.name.text === "size"))
        return done("count");
    }
  }

  const context: CandidateContext = additive
    ? "additive"
    : comparison
      ? "comparison"
      : ts.isCallExpression(parent) || ts.isNewExpression(parent)
        ? "argument"
        : ts.isVariableDeclaration(parent) ||
            ts.isParameter(parent) ||
            ts.isPropertyDeclaration(parent) ||
            ts.isBindingElement(parent)
          ? "initializer"
          : ts.isArrayLiteralExpression(parent)
            ? "array"
            : ts.isPropertyAssignment(parent)
              ? "property"
              : "other";
  return done("candidate", { context });
}

/** Every numeric literal of one source text, in source order. */
export function literalSites(file: string, source: string): LiteralSite[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const out: LiteralSite[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isNumericLiteral(n)) {
      const { line } = sf.getLineAndCharacterOfPosition(n.getStart(sf));
      out.push({ file, line: line + 1, ...classify(n) });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** Counts per class, and per context for the candidates. */
export function tally(sites: readonly LiteralSite[]): Record<string, number> {
  const t: Record<string, number> = {};
  for (const s of sites) {
    t[s.cls] = (t[s.cls] ?? 0) + 1;
    if (s.context) t[`candidate:${s.context}`] = (t[`candidate:${s.context}`] ?? 0) + 1;
  }
  return t;
}

function tsFiles(root: string): string[] {
  if (statSync(root).isFile()) return [root];
  const out: string[] = [];
  for (const name of readdirSync(root).sort()) {
    const p = join(root, name);
    if (statSync(p).isDirectory()) out.push(...tsFiles(p));
    else if (p.endsWith(".ts") && !p.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

const CLASS_ORDER: readonly LiteralClass[] = [
  "named-length",
  "named-area",
  "conversion",
  "epsilon",
  "candidate",
  "type",
  "index",
  "bits",
  "zero",
  "named-other",
  "ratio",
  "angle",
  "count",
];

function report(all: readonly LiteralSite[], files: number, perFile: boolean): string {
  const sites = all.filter((s) => outsideReason(s.file) === undefined);
  const t = tally(sites);
  const lines: string[] = [];
  const outsideFiles = new Set(all.filter((s) => outsideReason(s.file) !== undefined).map((s) => s.file)).size;
  lines.push(
    `${all.length} numeric literals in ${files} files; ${all.length - sites.length} of them in ${outsideFiles} files outside the plan's unit.`,
  );
  const unitFree = UNIT_FREE.reduce((n, c) => n + (t[c] ?? 0), 0);
  lines.push(`Of the other ${sites.length}: ${unitFree} unit-free, ${sites.length - unitFree} to read.`, "");
  lines.push("| Class | Literals | Files |", "|---|---:|---:|");
  for (const cls of CLASS_ORDER) {
    const of = sites.filter((s) => s.cls === cls);
    lines.push(`| \`${cls}\` | ${of.length} | ${new Set(of.map((s) => s.file)).size} |`);
    if (cls !== "candidate") continue;
    for (const context of [
      "additive",
      "comparison",
      "argument",
      "initializer",
      "array",
      "property",
      "other",
    ] as const) {
      const sub = of.filter((s) => s.context === context);
      lines.push(`| \`candidate\`, ${context} | ${sub.length} | ${new Set(sub.map((s) => s.file)).size} |`);
    }
  }
  if (perFile) {
    lines.push(
      "",
      "| File | To read | Named | Conversions | Epsilons | Candidates |",
      "|---|---:|---:|---:|---:|---:|",
    );
    const byFile = new Map<string, LiteralSite[]>();
    for (const s of sites) byFile.set(s.file, [...(byFile.get(s.file) ?? []), s]);
    const rows = [...byFile].map(([file, of]) => {
      const n = (...cls: LiteralClass[]) => of.filter((s) => cls.includes(s.cls)).length;
      return {
        file,
        named: n("named-length", "named-area"),
        conv: n("conversion"),
        eps: n("epsilon"),
        cand: n("candidate"),
      };
    });
    for (const r of rows
      .map((r) => ({ ...r, total: r.named + r.conv + r.eps + r.cand }))
      .filter((r) => r.total > 0)
      .sort((a, b) => b.total - a.total || (a.file < b.file ? -1 : 1)))
      lines.push(
        `| \`${r.file.replaceAll("\\", "/")}\` | ${r.total} | ${r.named} | ${r.conv} | ${r.eps} | ${r.cand} |`,
      );
  }
  return lines.join("\n");
}

function main(argv: readonly string[]): number {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const roots = argv.filter((a) => !a.startsWith("--"));
  for (const f of flags)
    if (f !== "--json" && f !== "--files") {
      console.error(`unit-seam-inventory: unknown option ${f}`);
      return 3;
    }
  const files = (roots.length > 0 ? roots : ["src"]).flatMap(tsFiles);
  const sites = files.flatMap((f) => literalSites(f.replaceAll("\\", "/"), readFileSync(f, "utf8")));
  console.log(flags.has("--json") ? JSON.stringify(sites, null, 1) : report(sites, files.length, flags.has("--files")));
  return 0;
}

if (isDirectRun(import.meta.url)) process.exitCode = main(process.argv.slice(2));
