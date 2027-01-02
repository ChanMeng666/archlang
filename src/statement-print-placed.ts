/**
 * The statement printers `compile()` itself needs: an opening's and a dimension's, which its fixes write
 * (`src/fix-producers.ts`, `src/elements/dim.ts`), a `keep`'s, and an attached opening's position, which its
 * messages quote. They left `statement-print.ts`, whose `statementText` prints every leaf statement and calls
 * these, so that the compiler chunk of the playground does not carry the printers of the other twenty kinds
 * (`playground/e2e/startup-chunks.baseline.json`; `test/compile-path-off.test.ts` keeps them off).
 */

import type {
  DimNode,
  DoorNode,
  ExprPoint,
  KeepNode,
  KeepRef,
  OpeningAttach,
  OpeningBetween,
  OpeningNode,
  WindowNode,
} from "./ast.js";
import type { Expr } from "./expr.js";
import { endsWithName, exprToSource as exprStr, numLiteral as numStr, positionToSource } from "./expr-source.js";
import { segmentExprText, segmentSelectText } from "./segment-select.js";

/** Also used by `format.ts`'s `site { … boundary … }` — one canonical point printer. */
export const ptStr = (p: ExprPoint): string => `(${exprStr(p.x)}, ${exprStr(p.y)})`;

/** An attached opening's position: `40%` | `1200` (mm) | `bay * i + 600` | `center`.
 *  The value is an expression, so it round-trips through `positionToSource`, which keeps the
 *  parentheses this one slot needs — a literal renders exactly the digits it always did. */
export function attachPosStr(pos: OpeningAttach["pos"]): string {
  switch (pos.kind) {
    case "center":
    case "default":
      return "center";
    case "axis":
      return `axis ${pos.label}`;
    case "corner":
      return `corner ${pos.edge}`;
    case "from":
      return `${positionToSource(pos.value)} from ${pos.jamb?.face ? "face " : ""}${"word" in pos.from ? pos.from.word : pos.from.datum}${pos.jamb ? " to jamb" : ""}`;
    default: {
      const v = pos.value ? positionToSource(pos.value) : numStr(0);
      return pos.kind === "percent" ? `${v}%` : v;
    }
  }
}

/** ` at <pos>`, or nothing for a position left out (`on <room>.<edge>`, `between …`). */
const atStr = (pos: OpeningAttach["pos"]): string => (pos.kind === "default" ? "" : ` at ${attachPosStr(pos)}`);

/** An opening's leading position: `on <wall> at <pos>` (attached), `between <A> and <B>
 *  [at <pos>]` (relational, ADR 0028 §5) or `at (x,y)`. */
function openingLead(s: { at?: ExprPoint; attach?: OpeningAttach; between?: OpeningBetween }): string {
  if (s.between) return `between ${s.between.a.id} and ${s.between.b.id}${atStr(s.between.pos)}`;
  return s.attach ? `on ${s.attach.wall}${atStr(s.attach.pos)}` : `at ${ptStr(s.at!)}`;
}

/**
 * The trailing vertical clauses of an opening statement, in the grammar's own
 * order: `sill` then `head`, both after every other clause.
 *
 * They MUST be printed. `fmt` returning a window with its sill dropped would be the one
 * operation a user may assume is safe silently changing what the source says.
 */
function heightsStr(s: { sill?: Expr; head?: Expr }): string {
  return `${s.sill !== undefined ? ` sill ${exprStr(s.sill)}` : ""}${s.head !== undefined ? ` head ${exprStr(s.head)}` : ""}`;
}

/** ` reveal <face> <mm> frame <mm>`, those written. */
function revealStr(s: WindowNode | DoorNode): string {
  const reveal = s.reveal ? ` reveal ${s.reveal.from} ${exprStr(s.reveal.mm)}` : "";
  return `${reveal}${s.frame !== undefined ? ` frame ${exprStr(s.frame)}` : ""}`;
}

/** A `door`, `window` or `opening` statement, canonically, on one line. */
export function openingText(s: DoorNode | WindowNode | OpeningNode): string {
  const id = s.id ? `id=${s.id} ` : "";
  switch (s.kind) {
    case "door": {
      // The KIND word leads the placement (`door id=d pocket on w1 …`) and the
      // sliding-family clauses trail the swing, in the grammar's own order. All three
      // must be printed: dropping one is not a formatting change but a semantic one —
      // an unprinted `pocket` re-formats into a hinged door with a swing arc.
      const doorKind = s.doorKind ? `${s.doorKind} ` : "";
      const hinge = s.hinge ? ` hinge ${s.hinge}` : s.hingeNear ? ` hinge near ${s.hingeNear}` : "";
      const swing = s.swing
        ? ` swing ${s.swing}`
        : s.swingInto
          ? ` swing into ${s.swingInto}`
          : s.swingBuilding
            ? ` swing ${s.swingBuilding}`
            : "";
      const slide = s.slide ? ` slide ${s.slide}` : "";
      const open = s.open !== undefined ? ` open ${exprStr(s.open)}` : "";
      const lift = s.lift ? ` lift ${s.lift}${s.liftHigh !== undefined ? ` ${exprStr(s.liftHigh)}` : ""}` : "";
      const leaf = s.leaf !== undefined ? ` leaf ${exprStr(s.leaf)}` : "";
      const clear = s.clearOpening !== undefined ? ` clear opening ${exprStr(s.clearOpening)}` : "";
      const on = s.landing ? ` on ${s.landing.stair}.landing${s.landing.n === undefined ? "" : ` ${s.landing.n}`}` : "";
      return `door ${id}${doorKind}${openingLead(s)} width ${exprStr(s.width)}${s.wall ? ` wall ${s.wall}` : ""}${on}${hinge}${swing}${slide}${open}${lift}${leaf}${clear}${heightsStr(s)}${revealStr(s)}`;
    }
    case "window":
      return `window ${id}${s.windowKind ? `${s.windowKind} ` : ""}${openingLead(s)} width ${exprStr(s.width)}${s.wall ? ` wall ${s.wall}` : ""}${s.hinge ? ` hinge ${s.hinge}` : ""}${heightsStr(s)}${revealStr(s)}`;
    case "opening":
      return `opening ${id}${openingLead(s)} width ${exprStr(s.width)}${s.wall ? ` wall ${s.wall}` : ""}${heightsStr(s)}`;
  }
}

/** A `dim` statement, canonically, on one line. */
export function dimText(s: DimNode): string {
  const text = s.text ? ` text ${exprStr(s.text)}` : "";
  // A curve call-out has no written points to re-emit — only its reference.
  if (s.curve) {
    const seg =
      s.curve.segmentSelect !== undefined
        ? ` segment ${segmentSelectText(s.curve.segmentSelect)}`
        : s.curve.segment !== undefined
          ? ` segment ${segmentExprText(exprStr(s.curve.segment))}`
          : "";
    return `dim ${s.curve.what} ${s.curve.ref}${seg} offset ${exprStr(s.offset)}${text}`;
  }
  return `dim ${s.ref ? `${s.ref} ` : ""}${ptStr(s.from)}->${ptStr(s.to)} offset ${exprStr(s.offset)}${text}`;
}

/** One `keep` target as written: `a.right`, `axis 2`, `p`, `w segment 1`. */
export function keepRefText(r: KeepRef): string {
  switch (r.t) {
    case "room":
      return `${r.room}.${r.word}`;
    case "axis":
      return `axis ${r.label}`;
    case "el":
      return r.segment !== undefined ? `${r.id} segment ${r.segment}` : r.id;
  }
}

/**
 * The levels of a `keep stacked`, each its own expression. One after the first that does not start
 * with a number is parenthesised so it cannot fuse with the one before it (`1 -1` would read as
 * `1 - 1`), and so is one that ends with a name before a parenthesised one: `lower (upper)` would
 * read as a call. From the last back, since a parenthesis added here can call for one before it.
 */
function levelListStr(levels: readonly Expr[]): string {
  const out: string[] = [];
  let bracketNext = false;
  for (let i = levels.length - 1; i >= 0; i--) {
    const t = exprStr(levels[i]!);
    const bracket: boolean = (i > 0 && !/^\d/.test(t)) || (bracketNext && endsWithName(levels[i]!));
    out.push(bracket ? `(${t})` : t);
    bracketNext = bracket || t.startsWith("(");
  }
  return out.reverse().join(" ");
}

/**
 * A `keep` statement as `arch fmt` prints it, without the leading `keep` and the grade
 * (`align a.right b.left p`): the text `describe().keeps[].keep` quotes (PS4.3 design §3.3). A
 * `<mm>` or a level that reads a name prints the name.
 */
export function keepFormText(s: KeepNode): string {
  switch (s.form) {
    case "align":
      return `align ${s.refs.map(keepRefText).join(" ")}`;
    case "equal":
      return `equal ${s.measure} ${s.refs.map(keepRefText).join(" ")}`;
    case "offset":
      return `offset ${keepRefText(s.x)} from ${keepRefText(s.from)} ${exprStr(s.mm)}`;
    case "min-clear":
      return `min clear ${keepRefText(s.room)} ${exprStr(s.mm)}`;
    case "on-axis":
      return `on ${keepRefText(s.axis)} ${keepRefText(s.wall)}`;
    case "stacked":
      return `stacked ${keepRefText(s.target)} on levels ${levelListStr(s.levels)}`;
    case "fixed":
      return `fixed ${keepRefText(s.datum)} at ${exprStr(s.mm)}`;
    case "site-setback":
      return `site setback ${s.sides.map((x) => `${x.side} ${exprStr(x.mm)}`).join(" ")}`;
    case "site-coverage": {
      // The percentage is one number, one name or a parenthesised expression, so `%` is never read
      // as the remainder operator.
      const t = exprStr(s.max);
      return `site coverage max ${/^[\w.]+$/.test(t) ? t : `(${t})`}%`;
    }
    case "site-far":
      return `site far max ${exprStr(s.max)}`;
  }
}
