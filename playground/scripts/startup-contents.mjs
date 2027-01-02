/** Content exclusions shared by size:embed and the startup-chunks spec. The spec also
 * checks the positive witnesses in source and lazy consumers so no marker goes stale. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DYNAMIC } from "./chunk-walk.mjs";

export const LABEL =
  "Same source, plan and 3D preview. The 3D preview is extruded from the same .arch file by the separate archlang-3d package, and checked against the plan: every 3D element comes from the plan's elements, and every solid is closed.";

export const GLB = "glTF-Transform";
export const LAZY = {
  lazy3d: ["WebGLRenderer", "PerspectiveCamera", LABEL],
  editor: ["cm-content", "cm-gutters"],
  glb: [GLB],
  pdfkit: ["PDFKit"],
  pdfExport: ["PDF export: unhandled scene primitive"],
};
export const LINT_ONLY = "is reachable only through a bedroom.";
export const PROVENANCE = ["Nationally Described Space Standard", "lint-rules/v0"];
/** @type {[string, string][]} */
export const PURE_DROPPED = [
  ["src/intent.ts", "https://archlang.uk/intent.schema.json"],
  ["src/plan-json/schema.ts", "https://archlang.uk/plan.schema.json"],
];
/** @type {[string, string, string][]} */
export const PRESS_ONLY = [
  ["finish", "src/furnish.ts", "is outside the furnish table"],
  ["repair", "src/repair.ts", "is centred on a wall"],
  // The blank-line test's regex source, not formatter output: what format() prints is ArchLang,
  // which the example sources on the first use's path could hold verbatim.
  ["format", "src/format.ts", String.raw`\r?\n[ \t]*\r?\n`],
  ["toDxf", "src/export/dxf.ts", "AcDbAlignedDimension"],
  ["renderAscii", "src/backends/ascii.ts", "┼"],
];
/** Source, marker, positive witness, forbidden path.
 * @type {[string, string, string, "drawing" | "embed" | "bootAndEmbed"][]} */
export const SENTINELS = [
  ["src/describe.ts", "this build has no reader of", "describe", "drawing"],
  ["src/analyze/gross-area.ts", "exterior-ring-subdivided", "describe", "drawing"],
  ["src/opening-measure.ts", "The gap cannot be negative.", "opening", "bootAndEmbed"],
  // EMBED-SLIM7: why an opening placed by relation is refused.
  ["src/opening-refusals.ts", "cannot tell which edge to stand on: ", "opening", "bootAndEmbed"],
  ["src/near-name.ts", String.raw`^stair_\d+_*$`, "opening", "bootAndEmbed"],
  ["src/elements/roof-dormers.ts", "and no wall for its front to stand on", "opening", "bootAndEmbed"],
  ["src/elements/roof-body.ts", "needs at least 3 points — `roof polygon", "opening", "bootAndEmbed"],
  ["src/elements/seating.ts", "needs an island placed", "opening", "bootAndEmbed"],
  ["src/elements/shower-drain.ts", "drain channel` needs a rectangle", "opening", "bootAndEmbed"],
  ["src/elements/back-line.ts", "turns straight back along the one before it", "opening", "bootAndEmbed"],
  ["src/elements/cabinet-sections.ts", "A cabinet needs at least one section", "opening", "bootAndEmbed"],
  ["src/roof-circuit.ts", "a standing open exterior wall", "opening", "bootAndEmbed"],
  // RM9.945: what compares the readings of a plan in feet and inches.
  ["src/analyze/written-contacts.ts", "half-rounded", "opening", "bootAndEmbed"],
  ["src/scene-annotations.ts", "data-arch-primary", "keep", "embed"],
  ["src/keep-measure.ts", "This keep names a positioning axis, and the plan declares none", "keep", "drawing"],
  // RM9.926: the tables beside it, and the edit checks, which the embed never loads (RM9.822). The first is a
  // swatch's frame, which no other file has.
  ["src/sheet-table-nodes.ts", "focus:", "keep", "drawing"],
  ["src/publish-fixes.ts", "The automatic edit would remove a comment.", "advice", "drawing"],
  ["src/backends/error-svg.ts", "could not render", "card", "bootAndEmbed"],
  ["src/error-catalog-fixes.ts", "alongside `units`/`north`", "card", "bootAndEmbed"],
  ["src/error-catalog-fixes.ts", "alongside `units`/`north`", "fix", "bootAndEmbed"],
  // RM9.447: the deprecated axonometric (`compile()`'s `view`), which no page asks for.
  ["src/view/iso.ts", "plan-oblique axonometric", "press", "bootAndEmbed"],
  ["src/lint/rules/circulation-facts.ts", "the bottleneck is the", "lint", "bootAndEmbed"],
  ["src/lint/rules/doors.ts", "Pocket door has nowhere to slide", "lint", "bootAndEmbed"],
  ["src/plan-json/to-json.ts", "Plan JSON cannot carry the walls", "three", "bootAndEmbed"],
  // The opt-in clear-height and net floor ring readers that the door's `describe` leaves out.
  ["src/analyze/headroom.ts", "uncovered_reason", "editor", "bootAndEmbed"],
  ["src/analyze/woflv.ts", "open-air", "editor", "bootAndEmbed"],
  ["src/describe/net-floor.ts", "net_floor_rings:", "editor", "bootAndEmbed"],
];

export const BOOT = ["compiler", "describe-core", "examples", "samples", "actions", "compile-worker"];

/** @typedef {ReturnType<typeof import("./chunk-walk.mjs").chunkWalk>} Walk */
/** @param {Walk} walk */
export function bootImports(walk) {
  const entry = walk.pageRoots("index.html").scripts[0];
  const dynamic = walk.imports(entry, DYNAMIC);
  return BOOT.map((name) => {
    const chunk = name === "describe-core" ? "describe" : name;
    const found = dynamic.filter((f) => new RegExp(`^assets/${chunk}-[\\w-]+\\.js$`).test(f));
    if (found.length !== 1) throw new Error(`expected one dynamic ${name} chunk, found ${found.length}`);
    return found[0];
  });
}

/** Return the first offending file and marker. Read each asset once, including non-JS
 * assets for the provenance and schema checks.
 * @param {string} dist
 * @param {Walk} walk
 * @param {ReturnType<Walk["indexPaths"]>} paths
 * @param {string[]} boot
 */
export function startupViolation(dist, walk, paths, boot = bootImports(walk)) {
  const embed = walk.embedPath();
  const booted = walk.reach([...paths.compilerPath, ...boot]);
  const first = [...paths.firstUsePath, ...booted];
  const scopes = {
    drawing: [...embed, ...paths.firstUsePath, ...walk.reach([boot[boot.length - 1]])],
    embed,
    bootAndEmbed: [...first, ...embed],
  };
  /** @type {Map<string, Set<string>>} */
  const forbidden = new Map();
  /** @param {string[]} files @param {string[]} markers */
  function forbid(files, markers) {
    for (const file of files) {
      if (!forbidden.has(file)) forbidden.set(file, new Set());
      for (const marker of markers) forbidden.get(file).add(marker);
    }
  }
  // Card NR.10: the compile path neither raises nor carries an intent violation's code; their
  // fixes are a table off it (src/error-catalog-fixes-intent.ts, test/compile-path-intent.test.ts).
  forbid([paths.compiler], ["E_INTENT_"]);
  forbid(first, [LINT_ONLY, ...PRESS_ONLY.map((row) => row[2])]);
  for (const [, marker, , scope] of SENTINELS) forbid(scopes[scope], [marker]);
  forbid([...booted, ...embed], Object.values(LAZY).flat());
  const assets = readdirSync(join(dist, "assets")).map((file) => `assets/${file}`);
  forbid(
    assets.filter((file) => /^assets\/preview3d-[\w-]+\.js$/.test(file)),
    [GLB],
  );
  forbid(assets, [...PROVENANCE, ...PURE_DROPPED.map((row) => row[1])]);
  for (const [file, markers] of forbidden) {
    const text = readFileSync(join(dist, file), "utf8");
    for (const marker of markers) if (text.includes(marker)) return `${file} contains forbidden marker "${marker}"`;
  }
  return undefined;
}
