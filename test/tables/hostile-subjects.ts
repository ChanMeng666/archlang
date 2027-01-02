/**
 * How each public function of `src/index.ts` reads a plan, for the hostile-input laws (card
 * RM9.580; `test/hostile-inputs-api-*.test.ts`).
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

import { createRequire } from "node:module";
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
const INTENT: core.Intent = { roomsInclude: [{ concept: "bedroom" }, { concept: "living" }] };
/** The first `let` the plan writes at its top level, the only kind an override may change; a name no plan has when there is none. */
export const firstLet = (source: string): string => {
  const first = core.parse(source).plan?.body.find((n) => n.kind === "let");
  return first?.kind === "let" ? first.name : "no_such_let";
};
/**
 * The scale every PNG here is drawn at: one pixel to 50 mm. At the default of one pixel a
 * millimetre a ring of 258 rooms, 70 m across, asked for a raster of 20 GB and the process was
 * aborted, which no test can catch (card RM9.590). The table's largest ring is 34 rooms, 27 × 30 m.
 */
export const SMALL_RASTER = { scale: 0.02 } as const;
/** Is the optional backend installed here? Resolved, not loaded: loading is the backend's own business. */
const installed = (name: string): boolean => {
  try {
    createRequire(import.meta.url).resolve(name);
    return true;
  } catch {
    return false;
  }
};
/** The optional PDF and PNG backends, as this install has them. Under `CI` both must be there (`hostile-inputs-api-1.test.ts`). */
export const BACKENDS = { pdf: installed("pdfkit"), png: installed("@resvg/resvg-js") } as const;
const allFixes = (source: string): core.FixSuggestion[] => everything(source).flatMap((d) => d.fixes ?? []);

export const READERS: Readonly<Record<string, Reader>> = {
  // The pipeline, from text.
  parse: (s) => core.parse(s),
  compile: (s) => core.compile(s, { noCache: true }),
  resolvePlan: (s) => core.resolvePlan(s),
  describe: (s) => core.describe(s),
  lint: (s) => core.lint(s),
  lintAfterCompile: (s) => core.lintAfterCompile(s),
  lintCoverage: (s) => core.lintCoverage(s),
  lintForValidation: (s) =>
    core.lintForValidation(s, { profile: "uk-residential-advisory", taste: "us-residential-advisory" }),
  lintWithCoverage: (s) => core.lintWithCoverage(s),
  lintReport: (s) => core.lintReport(s),
  taste: (s) => core.taste(s),
  takeoffSummary: (s) => core.takeoffSummary(s),
  planToJson: (s) => core.planToJson(s),
  measuredKeeps: (s) => core.measuredKeeps(s),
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
  applyLetOverride: (s) => core.applyLetOverride(s, firstLet(s), "3100"),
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
  diagnosticValues: (s) => everything(s).map((d) => core.diagnosticValues(d) ?? null),
  diagnosticStage: (s) => everything(s).map((d) => core.diagnosticStage(d)),
  strictDiagnostics: (s) => core.strictDiagnostics(everything(s), true),
  renderErrorSvg: (s) => core.renderErrorSvg(s, everything(s)),
  nextDiagnostic: (s) => core.nextDiagnostic({ diagnostics: core.compile(s).diagnostics, lint: core.lint(s) }),
  applyFixes: (s) => core.applyFixes(s, allFixes(s)),
  fixPassRejection: (s) => {
    const pass = core.applyFixes(s, allFixes(s));
    const after = core.compile(pass.output).diagnostics;
    // Keeping the pass is the usual answer. A null would read as no answer at all.
    return { rejection: core.fixPassRejection(s, pass.applied, core.compile(s).diagnostics, after) ?? "keep the pass" };
  },
  rankFixes: (s) => core.rankFixes(allFixes(s)),
  explainUnfixed: (s) => core.explainUnfixed(everything(s), { declined: new Map() }),
  // The editor's questions, asked at offsets all over the source.
  hover: (s) => offsets(s).map((o) => core.hover(s, o)),
  completion: (s) => offsets(s).map((o) => core.completion(s, o).length),
  definition: (s) => offsets(s).map((o) => core.definition(s, o)),
  rename: (s) => offsets(s).map((o) => core.rename(s, o, "renamed_zz")),
  renameOutcome: (s) => offsets(s).map((o) => core.renameOutcome(s, o, "renamed_zz")),
  signatureHelp: (s) => offsets(s).map((o) => core.signatureHelp(s, o)),
  offsetToLineCol: (s) => offsets(s).map((o) => core.offsetToLineCol(s, o)),
  codeActions: (s) => core.codeActions(s, whole(s)),
  refactorActions: (s) => core.refactorActions(s, whole(s)),
  refactor: (s) => core.refactor(s, { kind: "inline-let", name: firstLet(s) }),
  // From the parsed plan.
  astToJson: (s) => (ast(s) ? core.astToJson(ast(s)!) : null),
  levelBlocks: (s) => (ast(s) ? core.levelBlocks(ast(s)!).length : null),
  plansAuthorHeights: (s) => (ast(s) ? core.plansAuthorHeights(ast(s)!) : null),
  resolve: (s) => (ast(s) ? core.resolve(ast(s)!) : null),
  resolveAll: (s) => (ast(s) ? core.resolveAll(ast(s)!) : null),
  // From the resolved plan, each storey.
  ...(BACKENDS.pdf ? { toPdf: (s: string) => Promise.all(eachStorey(s, (ir) => core.toPdf(core.toScene(ir)))) } : {}),
  ...(BACKENDS.png
    ? {
        renderPng: (s: string) => Promise.all(eachStorey(s, (ir) => core.renderPng(core.toScene(ir), SMALL_RASTER))),
        renderPngFromSvg: (s: string) => {
          const { svg } = core.compile(s, { noCache: true });
          return svg ? core.renderPngFromSvg(svg, SMALL_RASTER) : null;
        },
      }
    : {}),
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
  stairClimbs: (s) =>
    core
      .stairClimbs(storeys(s).map((ir, i) => ({ level: i + 1, ir })))
      .map((climbs) => [...climbs].map(([id, climb]) => ({ id, ...climb }))),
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
  // No row writes `reveal` or `frame`: read each opening as it is, then with a frame on the middle of its wall.
  openingFrame: (s) =>
    [...ofKind(s, "door"), ...ofKind(s, "window")].flatMap((e) =>
      [e, { ...e, _reveal: { frame: e.width, off: 0 } }].flatMap((o) => core.openingFrame(o) ?? []),
    ),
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
  windowFloorSide: (s) =>
    eachStorey(s, (ir) => {
      const read = core.windowFloorSide(ir.elements);
      const windows = ir.elements.filter((e) => e.kind === "window");
      if (windows.length) return windows.map(read);
      // On a storey without a window, try a thick wall along the first room's
      // north edge. Move the window with the room and read the original floors.
      const room = ir.elements.find((e) => e.kind === "room");
      if (!room) return [];
      const { x, y } = room.at;
      const [probe] = ofKind(
        `plan "Probe" { grid 0 wall id=w exterior thickness 400 { (${x},${y}) (${x + room.size.w},${y}) }
          window on w at 50% width 800 }`,
        "window",
      );
      if (!probe?.host) throw new Error("Could not resolve the window on the north edge");
      return [read(probe)];
    }),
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
      "spelling",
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
      "symbolSeating",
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
    why: "formats one decoded string in isolation. test/expected-warnings.test.ts covers control characters and long reasons",
    names: ["displayExpectationReason"],
  },
  {
    why: "reads a brief, a config or a foreign file, never a plan: its own suites give it hostile JSON (`test/intent*.test.ts`, `test/sanitize.test.ts`, `test/openplan3d-malformed.test.ts`)",
    names: ["intentFromJson", "compileIntent", "sanitizeConfig", "openPlan3dToArch", "lookupReference"],
  },
  {
    why: "reads the caller's request (`--refactor`'s value), never a plan: `test/refactor.test.ts` gives it malformed ones",
    names: ["parseRefactor"],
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
    why: "takes no argument, so there is no input to give it; `test/fixture-sizes.test.ts` reads every row it returns",
    names: ["fixtureSizes"],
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
  ...(BACKENDS.pdf
    ? []
    : [
        {
          why: "the PDF backend's optional dependency (`pdfkit`) is not installed here, so it cannot be run",
          names: ["toPdf"],
        },
      ]),
  ...(BACKENDS.png
    ? []
    : [
        {
          why: "the PNG backend's optional dependency (`@resvg/resvg-js`) is not installed here, so it cannot be run",
          names: ["renderPng", "renderPngFromSvg"],
        },
      ]),
];

/**
 * Readers the two move laws are not asked of, by name or by a prefix ending in `*`, with the
 * reason. Every other law still applies to them.
 */
export const NO_MOVE: Readonly<Record<string, string>> = {
  toIso:
    "an axonometric projection turns the plan 45°, so a move along x changes both drawn coordinates by a fraction of it",
  "cli compile --view=*": "the same projection, through the CLI",
  "cli transform *":
    "the plan scaled by 2: what it prints moves by twice the move, not by the move; the command itself compares every position with the plan times the factor (`src/cli/transform-check.ts`)",
  "cli link *": "prints the share link, which encodes the source text, and its length",
  "mcp link": "the same link, through the MCP tool",
  "cli preview --combine-levels": "writes one PNG of all the storeys: a raster",
  toPdf: "a compressed document: its bytes are no list of positions",
  renderPng: "a raster: its bytes are no list of positions",
  renderPngFromSvg: "a raster: its bytes are no list of positions",
  "cli compile --format=pdf": "a compressed document, through the CLI",
  "cli compile --format=png": "a raster, through the CLI",
  "cli batch --format=pdf": "a compressed document, through the CLI",
  "cli batch --format=png": "a raster, through the CLI",
  "cli md --format=png": "a raster, through the CLI",
  "mcp compile.format=png": "a raster, through the MCP tool",
  "mcp compile.width": "the width of that raster",
};
const named = (table: Readonly<Record<string, string>>, reader: string): boolean =>
  Object.keys(table).some((p) => (p.endsWith("*") ? reader.startsWith(p.slice(0, -1)) : reader === p));
export const noMoveLaw = (reader: string): boolean => named(NO_MOVE, reader);

/**
 * Readers that are not run over the four sizes of the long-text row, by name or by a prefix ending
 * in `*`, each with the reason. They still read that row at its second size, 15 thousand
 * characters, with every other row: no throw, the same twice.
 */
export const NO_LONG_TEXT: Readonly<Record<string, string>> = Object.fromEntries(
  [
    "renderPng",
    "renderPngFromSvg",
    "cli compile --format=png",
    "cli batch --format=png",
    "cli md --format=png",
    "cli preview --combine-levels",
    "mcp compile.format=png",
    "mcp compile.width",
  ].map((reader) => [
    reader,
    "a PNG: shaping a 60 thousand character label takes two seconds a call whatever the raster's size, and the echo law compares bytes of text, which a raster's pixels are not",
  ]),
);
export const noLongText = (reader: string): boolean => named(NO_LONG_TEXT, reader);

/**
 * The names of a table of exceptions that no reader has: a renamed or removed reader would leave
 * its exception behind, looking like a decision that still stands. `mine` picks the names one
 * suite answers for.
 */
export function staleNames(
  table: Readonly<Record<string, string>>,
  readers: readonly string[],
  mine: (pattern: string) => boolean = () => true,
): string[] {
  return Object.keys(table)
    .filter(mine)
    .filter((p) => !readers.some((r) => named({ [p]: "" }, r)));
}

/** Every `of`-th reader starting at `part`: the readers are split so that each test file stays short. */
export function readerPart(part: number, of: number): Record<string, Reader> {
  return Object.fromEntries(Object.entries(READERS).filter((_, i) => i % of === part));
}

/** Every `describe` fact and lint profile as a reader, by the name the known list uses: taken from the two exported lists. */
export function factReaders(): Record<string, Reader> {
  const readers: Record<string, Reader> = {};
  for (const fact of core.DESCRIBE_FACTS)
    readers[`describe facts=${fact}`] = (s) => core.describe(s, { facts: [fact] });
  readers["describe facts=all"] = (s) => core.describe(s, { facts: [...core.DESCRIBE_FACTS] });
  readers["describe facts=quantities waste rings"] = (s) =>
    core.describe(s, { facts: ["quantities"], wastePct: 10, netFloorRings: true });
  readers["describe sources"] = (s) => core.describe(s, { sources: true });
  for (const profile of core.LINT_PROFILE_NAMES) readers[`lint profile=${profile}`] = (s) => core.lint(s, { profile });
  return readers;
}

/**
 * Readers that answer no row of the table with a result (`SuiteOptions.barren`), each with the
 * reason. A reader that is refused on every row has not been tested, so this list is kept short
 * by adding rows, not by adding names.
 */
export const BARREN: Readonly<Record<string, string>> = {
  codeActions:
    "offers the fixes of compile errors, and every row of the table compiles; `test/hostile-inputs-facts.test.ts` asserts it offers the fix of the `bad-door-width` source",
  measuredKeeps:
    "answers nothing for a plan that writes no `keep`, and no row of the table writes one; `test/plan-json-keeps.test.ts` reads its answers",
};
