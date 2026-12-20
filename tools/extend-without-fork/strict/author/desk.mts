import {
  registerElement,
  type ElementDef,
  type ExprPoint,
  type ParseCtx,
  type Point,
  type RenderCtx,
  type ResolveCtx,
  type SceneNode,
  type Span,
  type TransformCtx,
} from "@chanmeng666/archlang";

type Expr = ReturnType<ParseCtx["parseExpr"]>;
type Item<K extends string> = { kind: K; id: string; span: Span };

function localElement<K extends string, Fields, Geometry>(def: {
  kind: K;
  keyword: string;
  parse: (ctx: ParseCtx) => Fields & { kind: K; id: string };
  idPrefix: (node: Fields & Item<K>) => string;
  reads: (node: Readonly<Fields & Item<K>>) => { exprs: Expr[] };
  resolve: (node: Fields & Item<K>, ctx: ResolveCtx) => Geometry & Item<K>;
  transform: (e: Geometry & Item<K>, t: TransformCtx) => Geometry & Item<K>;
  bounds: (e: Geometry & Item<K>) => Point[];
  measures: (e: Geometry & Item<K>) => number[];
  drawCost: (e: Geometry & Item<K>) => number;
  render: (e: Geometry & Item<K>, ctx: RenderCtx) => SceneNode[];
}): ElementDef {
  if (typeof def.drawCost !== "function") throw new TypeError("Missing drawCost");
  function check<T extends { kind: K }>(value: T): T {
    if (value.kind !== def.kind) throw new TypeError(`Expected ${def.kind}, got ${value.kind}`);
    return value;
  }
  // The parser adds span. Subsequent callbacks rely on dispatch by kind.
  const checked: unknown = {
    ...def,
    parse: (ctx) => check(def.parse(ctx)),
    resolve: (node, ctx) => check(def.resolve(node, ctx)),
    transform: (e, t) => check(def.transform(e, t)),
  } satisfies typeof def;
  return registerElement(checked as ElementDef);
}

type Fields = { at: ExprPoint; wide: Expr; deep: Expr };
type Geometry = { points: Point[]; w: number; h: number };

export const deskpad = localElement<"deskpad", Fields, Geometry>({
  kind: "deskpad",
  keyword: "deskpad",
  idPrefix: () => "deskpad",
  parse(ctx) {
    ctx.eatKeyword("deskpad");
    const id = ctx.parseIdOpt();
    ctx.eatKeyword("at");
    const at = ctx.parsePoint();
    ctx.eatKeyword("wide");
    const wide = ctx.parseExpr();
    ctx.eatKeyword("deep");
    return { kind: "deskpad", id, at, wide, deep: ctx.parseExpr() };
  },
  reads: (n) => ({ exprs: [n.at.x, n.at.y, n.wide, n.deep] }),
  resolve(node, ctx) {
    const { x, y } = ctx.snapPt(ctx.evalPt(node.at));
    const w = ctx.snap(ctx.evaluate(node.wide));
    const h = ctx.snap(ctx.evaluate(node.deep));
    if (!(w > 0 && h > 0)) {
      ctx.diag({
        severity: "error",
        code: "DESKPAD_SIZE",
        message: `deskpad "${ctx.id}" needs positive dimensions`,
        span: node.span,
      });
    }
    const points = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    return { kind: "deskpad", id: ctx.id, span: node.span, points, w, h };
  },
  transform: (e, t) => ({ ...e, id: t.id, points: e.points.map((p) => t.point(p)) }),
  bounds: (e) => e.points,
  measures: (e) => [e.w, e.h],
  drawCost: () => 1,
  render: (e) => [
    {
      layer: "furniture",
      prim: { t: "polygon", pts: e.points },
      paint: { fill: "none", stroke: "#1565c0", width: 20 },
    },
  ],
});
