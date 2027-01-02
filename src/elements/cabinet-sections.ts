/**
 * `sections height <mm> { <kind> height <mm> … }` on a `tall_cabinet`: what the one cabinet holds, from the floor
 * up (design: `docs/plans/product-roadmap/design/stacked-appliances.md`).
 *
 * The plan draws and checks one cabinet, with the block or without it. The heights are data for `describe()`, Plan JSON
 * and 3D. They are added up as written, each boundary is rounded to a micrometre, and a list that does not make up the cabinet's height is refused:
 * nothing is stretched and no gap is filled.
 *
 * Step meter (`MAX_EVAL_STEPS`): a list of more than `MAX_SECTIONS` is refused before any of it is evaluated, and the
 * rest are charged before they are.
 */

import { type FurnitureNode, type FurnitureSection, type FurnitureSections, SECTION_KINDS } from "../ast.js";
import { MAX_SECTIONS } from "../cabinet-limits.js";
import { failExpected } from "../clause-order.js";
import { heightRangeDiagnostic, isDrawableHeight, MAX_HEIGHT } from "../datum.js";
import type { Span } from "../diagnostics.js";
import { evaluateIn } from "../evaluator.js";
import { chargeSteps, parseExpr } from "../expr.js";
import { TOKEN_TEXT } from "../grammar/tokens.js";
import type { RFurniture } from "../ir.js";
import { fmt3 } from "../num-format.js";
import type { ParseCtx, ResolveCtx } from "../registry.js";
import { FAMILY_OF } from "./fixtures-glyphs.js";

/** Read the block, the cursor on `sections`. */
export function readSections(ctx: ParseCtx): FurnitureSections {
  const { start } = ctx.next();
  ctx.eatKeyword("height");
  const height = ctx.parseExpr();
  const headSpan = ctx.spanFrom(start);
  if (!ctx.isType("lcurly"))
    failExpected(ctx, 'Expected "{" to open the cabinet\'s sections, listed from the floor up', [TOKEN_TEXT.lcurly]);
  ctx.next();
  const items: FurnitureSection[] = [];
  while (!ctx.isType("rcurly")) {
    const t = ctx.peek();
    const kind = SECTION_KINDS.find((k) => t.type === "ident" && t.value === k);
    if (!kind)
      return failExpected(
        ctx,
        `Expected \`drawer\`, \`oven\`, \`microwave\` or \`cabinet\` in \`sections\` but found ${t.type === "eof" ? "end of input" : `"${t.value}"`}`,
        [...SECTION_KINDS, TOKEN_TEXT.rcurly],
        { t, near: SECTION_KINDS },
      );
    ctx.next();
    ctx.eatKeyword("height");
    items.push({ kind, height: ctx.parseExpr(), span: ctx.spanFrom(t.start) });
    if (ctx.isType("lcurly")) ctx.fail("A section takes a height and no block of its own");
  }
  ctx.next();
  return { height, headSpan, items, span: ctx.spanFrom(start) };
}

/**
 * Does the block begin at the word `sections` under the cursor: its `height` on its line, and a `{` after the value?
 * Alone `sections` is a kind too, and `allow sections height 3000` is that kind and then a storey's height. The value
 * is read ahead, and the cursor does not move.
 */
export function startsSections(ctx: ParseCtx): boolean {
  const height = ctx.peek(1);
  if (height.type !== "ident" || height.value !== "height" || height.line !== ctx.peek().line) return false;
  let ahead = 2;
  const none = {};
  try {
    parseExpr({
      peek: (o = 0) => ctx.peek(ahead + o),
      next: () => ctx.peek(ahead++),
      isStatementStart: (w) => ctx.isStatementStart(w),
      fail: () => {
        throw none;
      },
    });
  } catch (e) {
    if (e === none) return false;
    throw e;
  }
  return ctx.peek(ahead).type === "lcurly";
}

/** Check the block of `n` and put it on `f`, the piece as resolved. */
export function resolveSections(n: FurnitureNode, f: RFurniture, ctx: ResolveCtx): undefined {
  const s = n.sections!;
  const say = (message: string, span: Span, hint?: string): undefined => {
    ctx.diag({ severity: "error", code: "E_FURN_SECTIONS", message, span, ...(hint ? { hints: [hint] } : {}) });
  };
  if (FAMILY_OF.get(n.category) !== "pantry")
    return say(
      `Only a \`tall_cabinet\`, \`pantry\` or \`larder\` takes \`sections\`, not ${JSON.stringify(n.category)}`,
      s.span,
    );
  const count = s.items.length;
  if (count === 0) return say("A cabinet needs at least one section", s.span);
  if (count > MAX_SECTIONS)
    return say(
      `A cabinet takes at most ${MAX_SECTIONS} sections. This one has ${count}.`,
      s.items[MAX_SECTIONS]!.span,
      "Join some of them into one section, or stand a second cabinet beside this one.",
    );
  chargeSteps(count);
  let bad = false;
  /** Is `v` mm a height something can be built at? */
  const inRange = (subject: string, v: number, span: Span): boolean => {
    if (isDrawableHeight(v)) return true;
    bad = true;
    // No height to inherit, so no fix that drops the clause.
    ctx.diag(heightRangeDiagnostic(subject, "height", v, span, false));
    return false;
  };
  const um = (v: number): number => Math.round(v * 1000);
  const height = um(evaluateIn(ctx, s.height));
  inRange(`Furniture "${f.id}"`, height / 1000, s.headSpan);
  // Each boundary is rounded from the unrounded sum under it, and a section is the difference of two: three of
  // `2000/3` make up 2000, where three rounded heights come to 2000.001.
  let sum = 0;
  let total = 0;
  const items = s.items.map((item, i) => {
    const v = evaluateIn(ctx, item.height);
    const top = um(sum + v);
    const row = { kind: item.kind, base: total / 1000, height: v > 0 ? (top - total) / 1000 : v };
    if (inRange(`Section ${i + 1} (${item.kind}) of furniture "${f.id}"`, row.height, item.span)) {
      sum += v;
      total = top;
    }
    return row;
  });
  if (bad) return;
  const mm = (v: number): string => fmt3(v / 1000);
  if (total !== height) {
    const change = total < height ? `Add ${mm(height - total)} mm to` : `Take ${mm(total - height)} mm off`;
    return say(
      `Sections total ${mm(total)} mm. Cabinet height is ${mm(height)} mm.`,
      s.headSpan,
      `${change} the sections${total / 1000 <= MAX_HEIGHT ? `, or write \`sections height ${mm(total)}\`` : ""}.`,
    );
  }
  f.sections = { height: height / 1000, items };
}
