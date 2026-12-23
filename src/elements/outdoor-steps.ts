/**
 * Entrance steps: the `steps` clause of an `outdoor` surface (card RM9.432).
 *
 * `steps down|up top|bottom|left|right risers <n> going <mm> [drop <mm>]` leads a flight of outside steps off one
 * edge of a rectangular surface: a landing with steps, on one storey. `n` risers have `n - 1` treads between them, so
 * the footprint is the full width of that edge and `(n - 1) × going` deep, outward. Its place follows from the
 * surface's own edge, so it is never typed and cannot miss the surface.
 *
 * `drop`, the whole height, is data: the plan prints no height (RM-D188, RM-D207). `steps` is a clause only on the
 * surface's own line and never before `=` or `(`, so a program that uses it as a name of its own parses as it did.
 * Inside the clause, on that line, `risers`, `going` and `drop` are always its words: one before `=` or `(` is
 * reported as the clause written wrong.
 */

import type { OutdoorKind, OutdoorNode, OutdoorSteps, Point } from "../ast.js";
import { OUTDOOR_KINDS, RAIL_SIDES } from "../ast.js";
import { SIDE_NORMAL } from "../algebra/d4.js";
import { failExpected, type TailClause } from "../clause-order.js";
import { evaluateIn } from "../evaluator.js";
import type { Expr } from "../expr.js";
import { rectCorners } from "../geometry.js";
import type { BBox } from "../geometry/rect.js";
import type { ROutdoor, ROutdoorSteps } from "../ir.js";
import { fmtMessage } from "../num-format.js";
import type { ParseCtx, RenderCtx, ResolveCtx } from "../registry.js";
import type { SceneNode } from "../scene.js";
import { weightWidth } from "../scene.js";
import { PLAIN_SHEET_TEXT } from "../sheet-text.js";
import { inkWidth, textWidth } from "../text-metrics.js";
import { arrowHead } from "./glyph-lib.js";

/** The most risers one flight takes. A bound on the drawing as well: each riser is one line. */
export const MAX_STEP_RISERS = 64;

const DIRS = ["down", "up"] as const;

/** A value each word takes, for its message. */
const SAMPLE = { risers: 2, going: 300, drop: 340 } as const;

/** Does anything stand after the last token read, on its line? */
const onLine = (ctx: ParseCtx): boolean => ctx.peek().line === ctx.peek(-1).line;

/** `word` as a clause here: the reading of a roof's clause words (`isClause`, `./roof.ts`), whose module this one
 *  cannot import without a cycle (a roof reads the walls, and a wall's soil band the ground). */
function isClause(ctx: ParseCtx, word: string): boolean {
  if (!onLine(ctx) || !ctx.isKeyword(word)) return false;
  const after = ctx.peek(1).type;
  return after !== "equals" && after !== "lparen";
}

/**
 * The clause, for the surface's order-free tail. `keep` takes the tree; a second copy is read past (`E_DUP_CLAUSE`).
 * It is read on every kind and both spellings, so {@link resolveSteps} can say why a balcony takes none.
 */
export function stepsClause(ctx: ParseCtx, rank: number, keep: (steps: OutdoorSteps) => void): TailClause {
  return {
    word: "steps",
    rank,
    at: () => isClause(ctx, "steps"),
    read(first) {
      const kw = ctx.next();
      /** Refuse at the next token, or, where the line ended, at the clause as far as it goes. */
      const fail = (msg: string, expected: readonly string[]): never =>
        onLine(ctx) ? failExpected(ctx, msg, expected) : ctx.failAt(msg, ctx.spanFrom(kw.start));
      const word = <T extends string>(words: readonly T[], msg: string): T => {
        const t = ctx.peek();
        if (!onLine(ctx) || t.type !== "ident" || !(words as readonly string[]).includes(t.value))
          return fail(msg, words);
        return ctx.next().value as T;
      };
      const value = (name: keyof typeof SAMPLE): Expr => {
        if (!isClause(ctx, name)) {
          const n = SAMPLE[name];
          fail(
            onLine(ctx) && ctx.isKeyword(name)
              ? `\`${name}\` takes its value with no sign or parenthesis before it: \`${name} ${n}\`, not \`${name} ${
                  ctx.peek(1).type === "equals" ? `= ${n}` : `(${n})`
                }\`${name === "drop" ? ", or put your own `drop` on the next line" : ""}`
              : `Expected \`${name}\`: \`steps\` is written \`steps down|up <side> risers <n> going <mm> [drop <mm>]\`, on the surface's line`,
            [name],
          );
        }
        ctx.next();
        return ctx.parseExpr();
      };
      const dir = word(DIRS, "Expected `down` or `up` after `steps`: which way the steps go from the surface");
      const side = word(
        RAIL_SIDES,
        `Expected the side of the page the steps leave the surface on (${RAIL_SIDES.join("|")}) after \`steps ${dir}\``,
      );
      const risers = value("risers");
      const going = value("going");
      // `drop (340)` and `drop = 340` end no clause: on this line they are the clause, written wrong.
      const drop = onLine(ctx) && ctx.isKeyword("drop") ? value("drop") : undefined;
      if (first) keep({ dir, side, risers, going, ...(drop ? { drop } : {}), span: ctx.spanFrom(kw.start) });
    },
  };
}

/** Kinds with no steps: a raised platform with steps is a `deck`, and nobody steps off water. */
const NO_STEPS: readonly OutdoorKind[] = ["balcony", "water"];

/**
 * The clause's values, or why it is refused (`E_OUTDOOR_STEPS`, at the clause; the surface is kept without steps).
 * One refusal, the first: later ones would be read off a clause that is already wrong.
 */
export function resolveSteps(n: OutdoorNode, id: string, ctx: ResolveCtx): ROutdoorSteps | undefined {
  const s = n.steps;
  if (!s) return undefined;
  const refuse = (why: string): undefined => {
    ctx.diag({
      severity: "error",
      message: `Outdoor surface "${id}": ${why}`,
      code: "E_OUTDOOR_STEPS",
      span: s.span,
    });
    return undefined;
  };
  if (NO_STEPS.includes(n.surface))
    return refuse(
      `a \`${n.surface}\` carries no \`steps\`; ${OUTDOOR_KINDS.filter((k) => !NO_STEPS.includes(k)).join(", ")} do` +
        (n.surface === "balcony" ? ". A raised platform with steps is a `deck`" : ""),
    );
  if (n.polygon)
    return refuse(
      "`steps` leave a side of a rectangle, and a `polygon` has no such side. Write the surface as " +
        "`at (x,y) size WxH`, or carry the steps on a small rectangular `paving` at the polygon's edge",
    );
  const risers = evaluateIn(ctx, s.risers);
  if (risers === 1) return refuse("one riser has no tread between risers, so it is a kerb: write `risers` 2 or more");
  if (!Number.isInteger(risers) || risers < 2 || risers > MAX_STEP_RISERS)
    return refuse(`\`risers\` is a whole number from 2 to ${MAX_STEP_RISERS} (found ${fmtMessage(risers)})`);
  const going = evaluateIn(ctx, s.going);
  if (!(going > 0))
    return refuse(`\`going\`, the depth of one tread, must be positive (found ${fmtMessage(going)} mm)`);
  const drop = s.drop === undefined ? undefined : evaluateIn(ctx, s.drop);
  if (drop !== undefined && !(drop > 0))
    return refuse(
      `\`drop\` is the whole height of the steps and is always positive (found ${fmtMessage(drop)} mm): ` +
        `\`${s.dir}\` already says the direction`,
    );
  return { dir: s.dir, side: s.side, risers, going, ...(drop !== undefined ? { drop } : {}) };
}

/** How far the steps reach out from the surface: one going per tread. */
const runOf = (s: ROutdoorSteps): number => (s.risers - 1) * s.going;

/** The steps' footprint: outward from the edge they leave, over its full width. Undefined on a surface without steps. */
export function stepsBox(o: ROutdoor): BBox | undefined {
  if (!o.steps || !(o.size.w > 0 && o.size.h > 0)) return undefined;
  const { x, y } = o.at;
  const { w, h } = o.size;
  const run = runOf(o.steps);
  switch (o.steps.side) {
    case "top":
      return { x, y: y - run, w, h: run };
    case "bottom":
      return { x, y: y + h, w, h: run };
    case "left":
      return { x: x - run, y, w: run, h };
    case "right":
      return { x: x + w, y, w: run, h };
  }
}

/** The footprint's corners, for `bounds()` and the overlap rule; empty without steps. */
export function stepsRing(o: ROutdoor): Point[] {
  const b = stepsBox(o);
  return b ? rectCorners(b.x, b.y, b.w, b.h) : [];
}

/** The outer edge of the footprint, where the last riser meets the ground; undefined without steps. */
export function stepsFoot(o: ROutdoor): [Point, Point] | undefined {
  const b = stepsBox(o);
  if (!b || !o.steps) return undefined;
  const [tl, tr, br, bl] = rectCorners(b.x, b.y, b.w, b.h) as [Point, Point, Point, Point];
  return { top: [tl, tr], right: [tr, br], bottom: [bl, br], left: [tl, bl] }[o.steps.side] as [Point, Point];
}

/** The lengths the footprint's corners do not carry. */
export const stepsMeasures = (o: ROutdoor): number[] =>
  o.steps ? [runOf(o.steps), o.steps.going, ...(o.steps.drop !== undefined ? [o.steps.drop] : [])] : [];

/** Exactly what {@link stepsNodes} draws: the tint, two flanks, a line per riser, the arrow's three strokes, the word. */
export const stepsDrawCost = (o: ROutdoor): number => (o.steps ? o.steps.risers + 7 : 0);

/**
 * The steps in the plan: the footprint in the paving tint, bare so the lines read; one line at each riser, from the
 * surface's edge to the outer one; an arrow in the direction of `steps down|up <side>` ending at the last riser, and
 * the stair's `DN`/`UP` at its tail, on the surface. No height is printed.
 *
 * Every point is taken from the edge's own midpoint and outward normal, so a turned or mirrored surface draws the
 * turned or mirrored steps, and the arrow is its own mirror image. All of it rides the `floor` pass (a wall is drawn
 * over it, and so is a surface written later) but the word: that is text, on the pass a stair's word is on, where
 * the label placer reads it as something to keep off.
 */
export function stepsNodes(o: ROutdoor, ctx: RenderCtx, layerName: string): SceneNode[] {
  const box = stepsBox(o);
  if (!box || !o.steps) return [];
  const { theme, sizes } = ctx;
  const s = o.steps;
  const n = SIDE_NORMAL[s.side];
  const upright = n.x !== 0;
  const half = (upright ? o.size.h : o.size.w) / 2;
  const depth = upright ? o.size.w : o.size.h;
  const mid: Point = {
    x: s.side === "left" ? o.at.x : s.side === "right" ? o.at.x + o.size.w : o.at.x + o.size.w / 2,
    y: s.side === "top" ? o.at.y : s.side === "bottom" ? o.at.y + o.size.h : o.at.y + o.size.h / 2,
  };
  /** `a` outward from the edge (inward when negative), `c` along it from its middle. */
  const at = (a: number, c: number): Point =>
    upright ? { x: mid.x + n.x * a, y: mid.y + c } : { x: mid.x + c, y: mid.y + n.y * a };
  const run = runOf(s);
  const line = (a: Point, b: Point, weight: "thin" | "extraThin"): SceneNode => ({
    layer: "floor",
    layerName,
    prim: { t: "line", a, b },
    lineWeight: weight,
    paint: { fill: "none", stroke: theme.outdoorStroke, width: weightWidth(weight, sizes) },
  });

  const nodes: SceneNode[] = [
    {
      layer: "floor",
      layerName,
      prim: { t: "polygon", pts: rectCorners(box.x, box.y, box.w, box.h) },
      paint: { fill: theme.paving },
    },
    line(at(0, -half), at(run, -half), "extraThin"),
    line(at(0, half), at(run, half), "extraThin"),
  ];
  for (let i = 0; i < s.risers; i++) nodes.push(line(at(i * s.going, -half), at(i * s.going, half), "thin"));

  // The word reaches at most one tread into the surface (as far as it needs, where a tread is narrower than it), so it
  // keeps to the strip a door's swing leaves; a surface shallower than that centres it. The shaft starts clear of it.
  const value = (ctx.text ?? PLAIN_SHEET_TEXT).word(s.dir);
  const size = sizes.furnFont;
  const reach = (upright ? Math.max(textWidth(value, size), inkWidth(value, size)) : size) / 2 + size * 0.25;
  const word = Math.min(Math.max(s.going - reach, reach), depth / 2);
  const tail = Math.min(reach - word, run / 2);
  const barb = Math.min(half * 0.5, (run - tail) * 0.25, s.going * 0.5);
  const [tip, one, two] = arrowHead(at(run, 0), n, barb, barb * 0.6) as [Point, Point, Point];
  nodes.push(line(at(tail, 0), tip, "thin"), line(tip, one, "thin"), line(tip, two, "thin"), {
    layer: "furniture",
    layerName,
    prim: { t: "text", at: at(-word, 0), value, size, anchor: "middle", baseline: "central" },
    paint: { fill: theme.outdoorStroke },
  });
  return nodes;
}
