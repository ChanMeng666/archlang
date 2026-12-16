// A drawing element for one compile, without a fork: `marker (x, y) r <mm>` draws a survey marker,
// a diamond with a cross in it. The element lives in this file and goes to `compile()` per call
// through `plugins`; the built-in element list is not touched, and a compile without the plugin
// does not know the word.
//
//   node survey_marker.mjs plan.arch > plan.svg
//
// Imports only the package root, `@chanmeng666/archlang`, and Node's own modules.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compile, formatDiagnostic, registerElement } from "@chanmeng666/archlang";

// `registerElement` checks the definition's shape and hands it back. It installs nothing.
export const surveyMarker = registerElement({
  kind: "survey-marker",
  keyword: "marker",
  doc: "A survey marker: a diamond with a cross, centred on a point.",
  params: [
    { name: "at", type: "point", doc: "Centre (x, y) in mm." },
    { name: "r", type: "number", doc: "Half the diamond's width, in mm." },
  ],

  parse(ctx) {
    ctx.eatKeyword("marker");
    const at = ctx.parsePoint();
    ctx.eatKeyword("r"); // a missing `r` is a parse diagnostic with a span
    const r = ctx.parseExpr();
    return { kind: "survey-marker", id: "", at, r };
  },

  idPrefix: () => "marker",

  resolve(node, ctx) {
    const at = ctx.snapPt(ctx.evalPt(node.at));
    const r = ctx.snap(ctx.evaluate(node.r));
    // Report mistakes through `ctx.diag`: an exception thrown here escapes `compile()` itself.
    if (!(r > 0)) {
      ctx.diag({
        severity: "error",
        code: "MARKER_R",
        message: `Marker "${ctx.id}" needs a positive r, got ${r}`,
        span: node.span,
      });
    }
    return { kind: "survey-marker", id: ctx.id, at, r, span: node.span };
  },

  // Every coordinate and length it draws: the compiler holds what these two report to its modelling
  // range, and nothing else, so they must cover everything `render` draws.
  bounds: ({ at, r }) => [
    { x: at.x - r, y: at.y - r },
    { x: at.x + r, y: at.y + r },
  ],
  measures: ({ at, r }) => [at.x, at.y, r],
  // An upper bound on what `render` draws, charged to the drawing budget before anything is drawn.
  // The compiler takes it on trust (72 when omitted): never declare less than `render` emits.
  drawCost: () => 3,

  render({ at, r }) {
    const paint = { fill: "none", stroke: "#1565c0", width: 20 };
    const diamond = [
      { x: at.x, y: at.y - r },
      { x: at.x + r, y: at.y },
      { x: at.x, y: at.y + r },
      { x: at.x - r, y: at.y },
    ];
    return [
      { layer: "furniture", prim: { t: "polygon", pts: diamond }, paint },
      { layer: "furniture", prim: { t: "line", a: diamond[0], b: diamond[2] }, paint },
      { layer: "furniture", prim: { t: "line", a: diamond[1], b: diamond[3] }, paint },
    ];
  },

  // Carries a marker through `place`: a component instance maps its centre into the plan.
  transform: (el, t) => ({ ...el, id: t.id, at: t.point(el.at) }),
});

/** Compile `source` with the marker available to this one call. */
export function compileWithMarkers(source) {
  return compile(source, { plugins: [surveyMarker] });
}

/** The command: `args` are its arguments, `out`/`err` write text; returns the exit code. */
export function main(args, out, err) {
  const file = args[0];
  if (!file) {
    err("usage: node survey_marker.mjs <plan.arch> > plan.svg\n");
    return 2;
  }
  const source = readFileSync(file, "utf8");
  const { svg, diagnostics } = compileWithMarkers(source);
  const errors = diagnostics.filter((d) => d.severity === "error");
  if (errors.length > 0) {
    for (const d of errors) err(`${formatDiagnostic(source, d)}\n`);
    return 1;
  }
  out(svg);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(
    process.argv.slice(2),
    (t) => process.stdout.write(t),
    (t) => process.stderr.write(t),
  );
}
