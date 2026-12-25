/**
 * How each public function of `src/index.ts` reads a plan, for the hostile-input laws (card
 * RM9.580; `test/hostile-inputs-api.test.ts`).
 *
 * The functions themselves are never listed here: the test takes them from the module
 * (`Object.entries(core)`), and every one must be a key of {@link READERS} or named under
 * {@link NOT_READERS} with the reason, each exactly once. A new export fails the test until it has
 * a row.
 *
 * A reader takes the plan source and returns whatever the function returns. When the function
 * wants something derived (an AST, a resolved plan, a summary), the row derives it from the same
 * source through the public API, so the hostile plan still reaches the function.
 */

import * as core from "../../src/index.js";

type Reader = (source: string) => unknown;

/** The resolved storeys of a plan, lowest first; empty when it does not resolve. */
const storeys = (source: string): core.ResolvedPlan[] => {
  const r = core.resolvePlan(source);
  return r.levels.length > 0 ? r.levels.map((l) => l.ir) : r.ir ? [r.ir] : [];
};
const ast = (source: string): core.PlanNode | undefined => core.parse(source).plan ?? undefined;
const eachStorey = <T>(source: string, f: (ir: core.ResolvedPlan) => T): T[] => storeys(source).map(f);
const everything = (source: string): core.Diagnostic[] => [...core.compile(source).diagnostics, ...core.lint(source)];
/** Offsets spread over the source, on character boundaries: the start, the end and thirty between. */
const offsets = (source: string): number[] => {
  const n = 32;
  return Array.from({ length: n + 1 }, (_, i) => Math.floor((source.length * i) / n));
};
const whole = (source: string): core.Span => ({ start: 0, end: core.utf8ByteLength(source) });
const elements = (source: string): core.ResolvedElement[] => storeys(source).flatMap((ir) => ir.elements);
const ofKind = <K extends core.ResolvedElement["kind"]>(source: string, kind: K) =>
  elements(source).filter((e): e is Extract<core.ResolvedElement, { kind: K }> => e.kind === kind);
/** A brief any plan can be measured against. */
const INTENT: core.Intent = {
  roomsInclude: [{ concept: "bedroom" }, { concept: "living" }],
  entrance: true,
} as core.Intent;
const allFixes = (source: string): core.FixSuggestion[] => everything(source).flatMap((d) => d.fixes ?? []);

export const READERS: Readonly<Record<string, Reader>> = {
  // The pipeline, from text.
  parse: (s) => core.parse(s),
  compile: (s) => core.compile(s, { noCache: true }),
  resolvePlan: (s) => core.resolvePlan(s),
  describe: (s) => core.describe(s),
  lint: (s) => core.lint(s),
  lintCoverage: (s) => core.lintCoverage(s),
  lintWithCoverage: (s) => core.lintWithCoverage(s),
  lintReport: (s) => core.lintReport(s),
  taste: (s) => core.taste(s),
  takeoffSummary: (s) => core.takeoffSummary(s),
  planToJson: (s) => core.planToJson(s),
  suggestTopology: (s) => core.suggestTopology(s),
  format: (s) => core.format(s),
  formatChecked: (s) => core.formatChecked(s),
  repair: (s) => core.repair(s),
  finish: (s) => core.finish(s),
  reroll: (s) => core.reroll(s),
  rerollChecked: (s) => core.rerollChecked(s),
  proveWhileFixes: (s) => core.proveWhileFixes(s),
  // Two plans: the plan against itself, so every element is compared and none may be reported.
  diffPlans: (s) => core.diffPlans(s, s),
  impact: (s) => core.impact(s, s),
  applyLetOverride: (s) => core.applyLetOverride(s, "no_such_let", "1"),
  edit: (s) => core.edit(s, s, { room: ofKind(s, "room")[0]?.id ?? "a", set: "size.w=3100", old: "3000" }),
  // Against a brief.
  checkGraph: (s) => core.checkGraph(s, { a: ["b"] }),
  validateIntent: (s) => core.validateIntent(s, INTENT),
  intentScope: (s) => core.intentScope(s, INTENT, core.validateIntent(s, INTENT)),
  checkPredicates: (s) => core.checkPredicates(core.compileIntent(INTENT), core.describe(s)),
  roomsMatchingConcept: (s) => core.roomsMatchingConcept("bedroom", core.describe(s).rooms),
  isCirculationRoom: (s) => core.describe(s).rooms.map((r) => core.isCirculationRoom(r)),
  // Diagnostics of the plan.
  formatDiagnostic: (s) => everything(s).map((d) => core.formatDiagnostic(s, d)),
  diagnosticToJson: (s) => everything(s).map((d) => core.diagnosticToJson(s, d)),
  diagnosticOverprint: (s) => everything(s).map((d) => core.diagnosticOverprint(d) ?? null),
  diagnosticRule: (s) => everything(s).map((d) => core.diagnosticRule(d) ?? null),
  diagnosticStage: (s) => everything(s).map((d) => core.diagnosticStage(d)),
  strictDiagnostics: (s) => core.strictDiagnostics(everything(s), true),
  renderErrorSvg: (s) => core.renderErrorSvg(s, everything(s)),
  nextDiagnostic: (s) => core.nextDiagnostic({ diagnostics: core.compile(s).diagnostics, lint: core.lint(s) }),
  applyFixes: (s) => core.applyFixes(s, allFixes(s)),
  rankFixes: (s) => core.rankFixes(allFixes(s)),
  explainUnfixed: (s) => core.explainUnfixed(everything(s), { declined: new Map() }),
  // The editor's questions, asked at offsets all over the source.
  hover: (s) => offsets(s).map((o) => core.hover(s, o)),
  completion: (s) => offsets(s).map((o) => core.completion(s, o).length),
  definition: (s) => offsets(s).map((o) => core.definition(s, o)),
  rename: (s) => offsets(s).map((o) => core.rename(s, o, "renamed_zz")),
  signatureHelp: (s) => offsets(s).map((o) => core.signatureHelp(s, o)),
  offsetToLineCol: (s) => offsets(s).map((o) => core.offsetToLineCol(s, o)),
  codeActions: (s) => core.codeActions(s, whole(s)),
  refactorActions: (s) => core.refactorActions(s, whole(s)),
  // From the parsed plan.
  astToJson: (s) => (ast(s) ? core.astToJson(ast(s)!) : null),
  levelBlocks: (s) => (ast(s) ? core.levelBlocks(ast(s)!).length : null),
  plansAuthorHeights: (s) => (ast(s) ? core.plansAuthorHeights(ast(s)!) : null),
  resolve: (s) => (ast(s) ? core.resolve(ast(s)!) : null),
  resolveAll: (s) => (ast(s) ? core.resolveAll(ast(s)!) : null),
  // From the resolved plan, each storey.
  resolvedToJson: (s) => eachStorey(s, (ir) => core.resolvedToJson(ir)),
  toScene: (s) => eachStorey(s, (ir) => core.toScene(ir)),
  toIso: (s) => core.toIso(storeys(s), "iso"),
  toDxf: (s) => eachStorey(s, (ir) => core.toDxf(core.toScene(ir))),
  renderAscii: (s) => eachStorey(s, (ir) => core.renderAscii(core.toScene(ir))),
  verticalsOf: (s) => eachStorey(s, (ir) => core.verticalsOf(ir)),
  isVertical: (s) => elements(s).map((e) => core.isVertical(e)),
  entryEdges: (s) =>
    elements(s)
      .filter(core.isVertical)
      .map((v) => core.entryEdges(v)),
  verticalConnections: (s) => core.verticalConnections(storeys(s).map((ir, i) => ({ level: i + 1, ir }))),
  verticalReach: (s) =>
    core.verticalReach(
      storeys(s).map((ir, i) => ({ level: i + 1, ir })),
      (level) => level === 1,
    ),
  roofValleys: (s) => eachStorey(s, (ir) => core.roofValleys(ir)),
  carriedRoofs: (s) => core.carriedRoofs(storeys(s)),
  kindsOf: (s) => elements(s).map((e) => core.kindsOf(storeys(s))(e.id) ?? null),
  roomSchedule: (s) => eachStorey(s, (ir) => core.roomSchedule(ir.elements.filter((e) => e.kind === "room"))),
  buildInputGraph: (s) =>
    eachStorey(s, (ir) => ({
      input_graph: core.buildInputGraph(
        ir.elements.filter((e) => e.kind === "room"),
        ir.elements.filter((e) => e.kind === "door"),
        ir.elements.filter((e) => e.kind === "opening"),
      ),
    })),
  doorSwing: (s) => ofKind(s, "door").map((d) => core.doorSwing(d)),
  doorLeaves: (s) => ofKind(s, "door").map((d) => core.doorLeaves(d)),
  hatchOf: (s) => ofKind(s, "wall").map((w) => core.hatchKey(core.hatchOf(w))),
  hatchKey: (s) => ofKind(s, "wall").map((w) => core.hatchKey(core.hatchOf(w))),
  planCenterOfRooms: (s) =>
    core.planCenterOfRooms(
      new Map(ofKind(s, "room").map((r) => [r.id, { x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h }])),
    ),
  // From the summary.
  describeLevel: (s) => [1, 2, 3].map((n) => core.describeLevel(core.describe(s), n)),
  describeRooms: (s) => {
    const d = core.describe(s);
    return core.describeRooms(d, d.rooms.map((r) => r.id).slice(0, 2));
  },
  describeKeys: (s) =>
    core.describeKeys(core.describe(s) as unknown as Record<string, unknown>, ["rooms", "doors", "access"]),
  takeoffCsv: (s) => core.takeoffCsv(core.takeoffSummary(s)),
  instanceTransform: (s) => (core.describe(s).instances ?? []).map((i) => core.instanceTransform(i)),
  // Round trips through Plan JSON.
  planFromJson: (s) => core.planFromJson(core.planToJson(s).json),
  planJsonToArch: (s) => core.planJsonToArch(core.planToJson(s).json),
  // Markdown that holds the plan.
  extractArchBlocks: (s) => core.extractArchBlocks(`# Plan\n\n\`\`\`arch\n${s}\`\`\`\n`),
  rewriteMarkdown: (s) => {
    const md = `# Plan\n\n\`\`\`arch\n${s}\`\`\`\n`;
    const blocks = core.extractArchBlocks(md);
    return core.rewriteMarkdown(
      md,
      blocks,
      blocks.map(() => "x"),
    );
  },
  unifiedDiff: (s) => core.unifiedDiff(s, core.format(s)),
};

/** The public functions that read no plan, by reason. */
export const NOT_READERS: readonly { why: string; names: readonly string[] }[] = [
  {
    why: "a pure function of a few numbers or words from a fixed vocabulary (a stage, a compass letter, a paper size, a colour, a height): no part of a plan reaches it",
    names: [
      "relAlignCounterpart",
      "flightAxis",
      "elevationOf",
      "isDrawableHeight",
      "isPlacedHeight",
      "roomTypeForUses",
      "usesForRoomType",
      "isKnownConcept",
      "codeStage",
      "isAuthoringStage",
      "predicateStage",
      "stageAtMost",
      "topicsForCode",
      "explain",
      "treadCount",
      "historicalNorth",
      "isViewName",
      "cameraFor",
      "projectedArea2",
      "numberAxes",
      "axisLetter",
      "compassLetter",
      "deriveSite",
      "equatorSide",
      "oppositeLetter",
      "resolveSymbolicFacing",
      "toCompass",
      "chooseScaleDenominator",
      "fitsOnSheet",
      "paperMm",
      "resolveSheetSpec",
      "scaleDenominator",
      "sizesFromPaper",
      "usablePlanMm",
      "hexToHsl",
      "hslToHex",
      "derivePoche",
      "familyMaterials",
      "mergeTheme",
      "isDisallowedConfigValue",
      "parseLockList",
      "unknownDescribeKey",
    ],
  },
  {
    why: "measures or hashes text as bytes, whatever the text is: a moved plan is other text and rightly hashes differently",
    names: ["utf8ByteLength", "inputTooLarge", "fnv1a"],
  },
  {
    why: "reads a brief, a config or a foreign file, never a plan: its own suites give it hostile JSON (`test/intent*.test.ts`, `test/config*.test.ts`, `test/import-openplan3d*.test.ts`)",
    names: ["intentFromJson", "compileIntent", "sanitizeConfig", "openPlan3dToArch", "lookupReference"],
  },
  {
    why: "reads one result of another function with nothing of the plan left to vary: a subscore list, a check result, an error value, a null",
    names: ["projectSubscores", "feedbackForResult", "isOptionalDepError", "withSee", "rateLimited", "diagnosticFix"],
  },
  {
    why: "takes geometry or a tree node the public API has no way to produce from a plan (a stair piece with its neighbours, raw edge loops, a wall set with group keys, a keep node, a roof with surfaces, a window's host segment, a stage view's kind lookup); reached through `compile` and `describe`, which are readers",
    names: [
      "winderTreads",
      "loopsToPolygons",
      "joinWallSet",
      "keepStage",
      "dormeredSurfaces",
      "windowFacingPage",
      "atStage",
      "legendEntries",
      "checkLocks",
    ],
  },
  {
    why: "builds or changes process state (a registry, a theme, a backend, the cache, a virtual file system, the manifest): calling it between two readers would break the 'same twice' law for them, not test it",
    names: [
      "clearCache",
      "createRegistry",
      "registerElement",
      "registerTheme",
      "registerHatch",
      "registerBackend",
      "setGeometryBackend",
      "getGeometryBackend",
      "loadClipperBackend",
      "makeVirtualWorld",
      "buildManifest",
    ],
  },
  {
    why: "an asynchronous backend behind an optional dependency (PDF, PNG): absent on a default install, so a law here would skip; the CLI rows `compile --format pdf|png` run them where the dependency is present",
    names: ["toPdf", "renderPng", "renderPngFromSvg"],
  },
];

/**
 * Readers the two move laws are not asked of, by name or by a prefix ending in `*`, with the
 * reason. Every other law still applies to them.
 */
export const NO_MOVE: Readonly<Record<string, string>> = {
  toIso:
    "an axonometric projection turns the plan 45°, so a move along x changes both drawn coordinates by a fraction of it",
  "cli compile --view=*": "the same projection, through the CLI",
  "cli link *": "prints the share link, which encodes the source text, and its length",
  "mcp link": "the same link, through the MCP tool",
  "cli md --expected-hash": "refuses with a message that quotes the document's hash",
};
export const noMoveLaw = (reader: string): boolean =>
  Object.keys(NO_MOVE).some((p) => (p.endsWith("*") ? reader.startsWith(p.slice(0, -1)) : reader === p));

/** Every `of`-th reader starting at `part`: the readers are split so that each test file stays short. */
export function readerPart(part: number, of: number): Record<string, Reader> {
  return Object.fromEntries(Object.entries(READERS).filter((_, i) => i % of === part));
}
