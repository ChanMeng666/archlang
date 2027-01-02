/**
 * What the main page hands the compiler door's `compile`: what measures keeps, what draws tables and ground
 * layers, and what checks an edit before it is offered (card RM9.926). The code is tools-core.ts's
 * chunk, which the built-in plan's drawing needs none of, so these three stand in for it until it has run.
 *
 * A stand-in never answers for the code it stands for. With nothing to do it returns what that code returns.
 * With work to do it throws `OPENING_FAILED`, which ends the compile with no result, and the caller loads the chunk
 * and compiles again (compile-worker.ts `createCompileClient`, lib-world.ts `withPlan`). So a source whose
 * words do not show that it needs the chunk costs a second compile, never a drawing with a part missing
 * or a finding left out.
 *
 * The annotations (`data-span`, `data-arch-*`) are on every drawing of this page, so they are imported here. So is
 * what clears the `dims auto` numbers off one another (card RM9.713): the built-in plan writes `dims auto`.
 *
 * The compile worker imports this module: no literal `import()`, which Vite wraps in a helper that reads
 * `document`. tools-page.ts loads the chunk on the page, and the worker loads it by `toolsUrl`.
 *
 * A new drawing or diagnostic helper that the built-in plan does not use belongs behind one of these three: a
 * renderer in `SHEET_RENDERERS` (src/sheet-renderers.ts), an edit or a "did you mean" in `EDIT_ADVICE`
 * (src/publish-fixes.ts). Add its stand-in here, and its words to `needsSheetRenderers` (opening-preflight.ts).
 */
import { accessibleSvg, annotateScene, annotateSvg } from "archlang/scene-annotations";
import { settleAnnotations } from "archlang/annotation-settle";
import { near, OPENING_FAILED } from "./opening-reader.js";

type Tools = Pick<typeof import("./tools-core.js"), "EDIT_ADVICE" | "KEEP_MEASURES" | "SHEET_RENDERERS">;
export type PublishedTools = Tools & { url: string };

/** Where tools-core.ts publishes them when it runs (its `TOOLS_KEY`), as site-keeps.ts reads its reader. */
export const TOOLS_KEY = "__archlangTools";
/** The chunk's code, if it has run here; undefined until then. */
export const toolsNow = (): PublishedTools | undefined => (globalThis as Record<string, unknown>)[TOOLS_KEY] as never;

function need(): Tools {
  const tools = toolsNow();
  if (!tools) throw OPENING_FAILED;
  return tools;
}

export const KEEP_MEASURES: Tools["KEEP_MEASURES"] = {
  // The resolver measures the plan's own keeps first, and there may be none beside a component's.
  evaluateKeeps: (records, ctx) => (records.length ? need().KEEP_MEASURES.evaluateKeeps(records, ctx) : []),
  evaluateStacked: (...args) => need().KEEP_MEASURES.evaluateStacked(...args),
  measureOpening: (...args) => need().KEEP_MEASURES.measureOpening(...args),
  // Not in that chunk but with the opening reader, which answers the same whichever object asks (RM9.793).
  near,
};

export const SHEET_RENDERERS: Tools["SHEET_RENDERERS"] = {
  annotateScene,
  annotateSvg,
  accessibleSvg,
  place: settleAnnotations,
  sheetTableNodes: (...args) => need().SHEET_RENDERERS.sheetTableNodes(...args),
  startGroundOrder: (...args) => need().SHEET_RENDERERS.startGroundOrder(...args),
  paintOrder: (...args) => need().SHEET_RENDERERS.paintOrder(...args),
  openingTagNodes: (...args) => need().SHEET_RENDERERS.openingTagNodes(...args),
  openingRows: (...args) => need().SHEET_RENDERERS.openingRows(...args),
  keepOnPage: (...args) => need().SHEET_RENDERERS.keepOnPage(...args),
  sceneLegend: (...args) => need().SHEET_RENDERERS.sceneLegend(...args),
};

export const EDIT_ADVICE: Tools["EDIT_ADVICE"] = {
  attachPosFix: Object.assign(
    ((...args) => need().EDIT_ADVICE.attachPosFix(...args)) as Tools["EDIT_ADVICE"]["attachPosFix"],
    {
      stands: ((...args) =>
        need().EDIT_ADVICE.attachPosFix.stands(...args)) as Tools["EDIT_ADVICE"]["attachPosFix"]["stands"],
      // The chunk's own: a result this one lets through is that code's, so the two share a memo.
      key: "|unchecked",
    },
  ),
  // It changes only a diagnostic that carries a fix.
  publishFixes(source, plan, diagnostics, ...rest) {
    if (diagnostics.some((d) => d.fixes)) need().EDIT_ADVICE.publishFixes(source, plan, diagnostics, ...rest);
  },
  resolveAllUnmemoisedWith: (...args) => need().EDIT_ADVICE.resolveAllUnmemoisedWith(...args),
};
