/**
 * `furniture tall_cabinet … sections height <mm> { <kind> height <mm> … }`: what one tall cabinet holds, from the floor
 * up (design: `docs/plans/product-roadmap/design/stacked-appliances.md`).
 *
 * The plan draws and checks one cabinet, with the block or without it. The heights are data for `describe()`, Plan JSON
 * and 3D. They are added up in whole micrometres, and a list that does not make up the cabinet's height is refused:
 * nothing is stretched and no gap is filled.
 *
 * Step meter (`MAX_EVAL_STEPS`): a list of more than `MAX_SECTIONS` is refused before any of it is evaluated, and the
 * rest are charged before they are.
 */

import { type FurnitureNode, type FurnitureSection, type FurnitureSections, SECTION_KINDS } from "../ast.js";
import { failExpected } from "../clause-order.js";
import { heightRangeDiagnostic, isDrawableHeight, MAX_HEIGHT } from "../datum.js";
import type { Span } from "../diagnostics.js";
import { evaluateIn } from "../evaluator.js";
import { chargeSteps, type Expr } from "../expr.js";
import { TOKEN_TEXT } from "../grammar/tokens.js";
import type { RFurniture } from "../ir.js";
import { fmt3 } from "../num-format.js";
import type { ParseCtx, ResolveCtx } from "../registry.js";
import { FAMILY_OF } from "./fixtures-glyphs.js";

/** The most sections one cabinet takes: a 2400 mm case of 100 mm drawers. */
export const MAX_SECTIONS = 24;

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
  /** A height in whole micrometres. */
  const um = (subject: string, height: Expr, span: Span): number => {
    const v = Math.round(evaluateIn(ctx, height) * 1000);
    if (!isDrawableHeight(v / 1000)) {
      bad = true;
      // No height to inherit, so no fix that drops the clause.
      ctx.diag(heightRangeDiagnostic(subject, "height", v / 1000, span, false));
    }
    return v;
  };
  const height = um(`Furniture "${f.id}"`, s.height, s.headSpan);
  let total = 0;
  const items = s.items.map((item, i) => {
    const h = um(`Section ${i + 1} (${item.kind}) of furniture "${f.id}"`, item.height, item.span);
    const row = { kind: item.kind, base: total / 1000, height: h / 1000 };
    total += h;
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
