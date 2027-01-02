/**
 * The render/serialize core shared by the file-producing commands
 * (compile/preview/batch/md): compile a source to bytes, the format seam that turns
 * a built {@link Scene} into the requested output, and the optional-dependency
 * auto-install path. Split out of the former monolithic `src/cli.ts` (mechanical;
 * behavior unchanged).
 */

import { existsSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { spawnSync } from "node:child_process";
import { lintAfterCompile } from "../lint.js";
import {
  compile,
  renderErrorSvg,
  renderPng,
  renderPngFromSvg,
  renderAscii,
  toDxf,
  toPdf,
  diagnosticToJson,
  ERROR_CATALOG,
  PNG_PREVIEW_WIDTH,
  isOptionalDepError,
  planToJson,
  THEMES,
} from "../index.js";
import type {
  CompileOptions,
  CompilePage,
  Diagnostic,
  PlanJson,
  PlanJsonDropped,
  PlanJsonDroppedClause,
  Scene,
  ViewName,
  World,
} from "../index.js";
import { fmt3 } from "../num-format.js";
import { COMBINE_MAX_LEVELS, type CombinedLayout, combineLevels } from "./combine-levels.js";
import {
  emitJson,
  type Args,
  type CliIo,
  type ErrorKind,
  type Format,
  type ImportBase,
  type OverlayName,
  EXIT,
  asciiCharset,
  baseDirOf,
  displayName,
  hasErrors,
  makeNodeWorld,
  outputWorld,
  nodeIo,
  parseOverlays,
  readInput,
  writeOutput,
} from "./io.js";
import { isPngTooLarge } from "../backends/png.js";
import { splitSvg } from "./review.js";

/** Pick the package manager from what runs this process (its `npm_config_user_agent`), then the lockfile in `dir`. */
export function detectPackageManager(userAgent: string, dir: string): "npm" | "pnpm" | "yarn" {
  if (userAgent.startsWith("pnpm")) return "pnpm";
  if (userAgent.startsWith("yarn")) return "yarn";
  if (existsSync(resolvePath(dir, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(resolvePath(dir, "yarn.lock"))) return "yarn";
  return "npm";
}

/**
 * Auto-install an optional render dependency into the current working directory
 * (opt-in via `--install`; the other networked action is `doctor --check-updates`). Best-effort:
 * Node resolves the dep from the package's own location, so this works when `arch`
 * runs as a project dependency; an `npx`-ephemeral install may not be found. Both installer
 * streams go to the real stderr beside the banner (`test/cli-io-seam.test.ts`), leaving stdout
 * to the artifact or JSON. Environment and directory come from `io`.
 */
function autoInstall(io: CliIo, pkg: string, quiet?: boolean): void {
  const pm = detectPackageManager(io.env.npm_config_user_agent ?? "", io.cwd());
  const cmdArgs = pm === "yarn" ? ["add", pkg] : ["install", pkg];
  if (!quiet) process.stderr.write(`installing ${pkg} via ${pm} … (use SVG/DXF to avoid this)\n`);
  const r = spawnSync(pm, cmdArgs, {
    stdio: quiet ? "ignore" : ["inherit", 2, 2],
    cwd: io.cwd(),
    env: { ...io.env },
    shell: process.platform === "win32",
  });
  if (r.status !== 0) throw new Error(`auto-install of ${pkg} failed (run manually: ${pm} ${cmdArgs.join(" ")})`);
}

/** Run a render, and on a missing-optional-dep error retry once after auto-install (if `--install`). */
export async function runWithInstall<T>(io: CliIo, fn: () => Promise<T>, pkg: string, args: Args): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (args.install && isOptionalDepError(e)) {
      autoInstall(io, pkg, args.quiet);
      return await fn();
    }
    throw e;
  }
}

/**
 * Render-time diagnostics (a missing glyph or an unrepresentable PDF page) are collected here,
 * one collector per drawing, shared across install retries. Scope deduplication to this
 * page so two storeys can report the same missing glyph without scanning earlier pages.
 */
export function collectInto(warnings: Diagnostic[], level?: number): (d: Diagnostic) => void {
  const seen = new Set<string>();
  return (d) => {
    const key = `${d.code}:${d.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    warnings.push(level === undefined ? d : { ...d, level, message: `Level ${level}: ${d.message}` });
  };
}

/**
 * Serialize a built Scene to the requested format (auto-installing optional deps if
 * asked). This is the output-format seam: adding a DRAWING format = a row in
 * `EXPORT_FORMATS` (`src/manifest.ts`) + a `case` here (`tsc` fails on a row without one). `json` is the one row that
 * is not a drawing: it is projected from the source by {@link planJsonArtifact}, which
 * {@link renderArtifact} calls before any Scene is serialized, so it never reaches this seam.
 */
async function serialize(
  io: CliIo,
  scene: Scene,
  svg: string,
  format: Format,
  args: Args,
  warnings: Diagnostic[],
  level?: number,
): Promise<string | Uint8Array> {
  const onDiagnostic = collectInto(warnings, level);
  switch (format) {
    case "svg":
      return svg;
    case "dxf":
      return toDxf(scene, { roomAreas: true, onDiagnostic });
    case "txt":
      return renderAscii(scene, { cols: args.cols, charset: asciiCharset(args) });
    case "pdf":
      return runWithInstall(io, () => toPdf(scene, { onDiagnostic }), "pdfkit", args);
    case "png":
      return runWithInstall(
        io,
        () => renderPng(scene, { width: args.width, scale: args.scale, onDiagnostic }),
        "@resvg/resvg-js",
        args,
      );
    // Internal invariant, not a user-source error: a caller that bypassed `renderArtifact` would
    // otherwise write SVG bytes under a `.json` name.
    case "json":
      throw new Error("internal: -f json is projected from the source, not serialized from a Scene");
    default: {
      // A new `EXPORT_FORMATS` row with no serializer fails the typecheck here, instead of
      // writing SVG bytes under the new extension.
      const unhandled: never = format;
      throw new Error(`internal: no serializer for format ${String(unhandled)}`);
    }
  }
}

/** The bytes `-f json` writes: one Plan-JSON document, two-space indented, newline-terminated. */
const planJsonText = (json: PlanJson): string => `${JSON.stringify(json, null, 2)}\n`;

/** The clauses an older release reported and Plan JSON now carries (RM3.1): never reported, so no note. */
type CarriedClause = "floor" | "outdoor" | "fence";

/** The note's words for one dropped clause: what the format lacks, the thing counted, its plural. */
export const DROPPED_WORDS: Record<Exclude<PlanJsonDroppedClause, "keep" | CarriedClause>, [string, string, string]> = {
  "poche hatch": ["hatch scale or angle on `poche` walls", "wall's hatch setting", "walls' hatch settings"],
  "wall retaining": ["`retaining` markers on walls", "wall's `retaining` marker", "walls' `retaining` markers"],
  "wall load_bearing": [
    "`load_bearing` annotations on walls",
    "wall's `load_bearing` annotation",
    "walls' `load_bearing` annotations",
  ],
  // The landing itself is listed (a ring of its stair's `footprint`): what is lost is which door stands on it.
  "door landing": [
    "links from a door to its stair landing",
    "door's link to its landing",
    "doors' links to their landings",
  ],
  "opening host": ["wall ids on openings", "opening's own wall", "openings' own walls"],
  // The point is carried: what is lost is that the opening stands where its wall puts it.
  "opening on": [
    "positions along a wall read off an axis, measured to a jamb on a wall with no id, below 0, or on a wall whose name is over 80 characters",
    "opening's `on <wall> at <pos>`",
    "openings' `on <wall> at <pos>`",
  ],
  // The call-out itself is carried: what is lost is that it already measures an arc `dims auto` letters.
  "dim radius": [
    "links from a `dim radius` to its arc",
    "link from a `dim radius` to its arc",
    "links from a `dim radius` to its arc",
  ],
  circle: ["circular rooms", "circular room", "circular rooms"],
  "label at": ["room label positions", "`label … at` position", "`label … at` positions"],
  "opening order": [
    "order between openings and the opening a `walls from rooms` derives",
    "opening written before a `walls from rooms` that derives one",
    "openings written before a `walls from rooms` that derives one",
  ],
  "column order": [
    "order between columns and furniture",
    "column written before furniture",
    "columns written before furniture",
  ],
  "outdoor order": [
    "order between rooms and outdoor surfaces",
    "outdoor surface written before a room",
    "outdoor surfaces written before a room",
  ],
  "fence order": [
    "order between fences and furniture or columns",
    "fence written before furniture or a column",
    "fences written before furniture or a column",
  ],
  // `droppedNotes` words this one's note itself: the ids are carried, their being unwritten is not.
  "auto id": ["record that an id was not written", "auto id", "auto ids"],
  stair: ["stairs", "stair", "stairs"],
  elevator: ["elevators", "elevator", "elevators"],
  escalator: ["escalators", "escalator", "escalators"],
  roof: ["roofs", "roof", "roofs"],
  void: ["voids", "void", "voids"],
  section: ["section marks", "section mark", "section marks"],
  route: ["routes", "route", "routes"],
  roof_window: ["roof windows", "roof window", "roof windows"],
  place: ["placed instances", "`place`d instance", "`place`d instances"],
  "place order": [
    "order between a `place` and the statements round it",
    "`place` whose order is not kept",
    "`place`s whose order is not kept",
  ],
  "component arguments": [
    "parameters of a component placed with different arguments",
    "instance of a component placed with different arguments",
    "instances of a component placed with different arguments",
  ],
  zone: ["zones", "zone", "zones"],
  level: ["level numbers or names", "level", "levels"],
  axes: ["axes", "axis", "axes"],
  "site boundary": ["site boundaries", "site boundary", "site boundaries"],
  "site ground": ["site ground levels", "site ground level", "site ground levels"],
  "site datum": ["site absolute datums", "site absolute datum", "site absolute datums"],
  "site terrain": ["site terrains", "terrain triangle", "terrain triangles"],
  "site hemisphere": ["hemisphere on a site without a street", "site hemisphere", "site hemispheres"],
  datum: ["datums", "`datum` line", "`datum` lines"],
  "schedule rooms": ["schedules", "`schedule rooms` statement", "`schedule rooms` statements"],
  "schedule openings": ["schedules", "`schedule openings` statement", "`schedule openings` statements"],
  "schedule outdoor": ["schedules", "`schedule outdoor` statement", "`schedule outdoor` statements"],
  legend: ["legends", "legend", "legends"],
  "show route": ["`show route` switches", "kind shown by `show route`", "kinds shown by `show route`"],
  hidden: ["hidden sheet marks", "`hidden` mark", "`hidden` marks"],
  notes: ["sheet notes", "sheet note", "sheet notes"],
  "sheet text": ["sheet words", "sheet word", "sheet words"],
  "clear height": ["clear heights", "clear height", "clear heights"],
  "decimal mark": ["decimal marks", "decimal mark", "decimal marks"],
  theme: ["themes", "theme", "themes"],
  style: ["styles", "`style` block", "`style` blocks"],
  accTitle: ["accessible titles", "`accTitle`", "`accTitle`s"],
  accDescr: ["accessible descriptions", "`accDescr`", "`accDescr`s"],
  "snap warnings": ["`W_GRID_SNAPPED` warnings", "`W_GRID_SNAPPED` warning", "`W_GRID_SNAPPED` warnings"],
  "unknown materials": [
    "materials the language does not know",
    "unknown material (`W_UNKNOWN_MATERIAL`)",
    "unknown materials (`W_UNKNOWN_MATERIAL`)",
  ],
  extension: ["plugin elements", "plugin element", "plugin elements"],
};

/** The dropped kinds the document still lists, output-only, and the key that lists them (RM9.12). */
const LISTED_ONLY: Partial<Record<PlanJsonDroppedClause, keyof PlanJson>> = {
  stair: "verticals",
  elevator: "verticals",
  escalator: "verticals",
  void: "voids",
};

/** At most this many ids in a note; `--json` carries them all. */
const NOTE_IDS = 5;

function idList(rows: PlanJsonDropped[]): string {
  // A plugin has one row per keyword per storey. Several keywords alone need no level prefix.
  const acrossLevels = rows.some((r) => r.level !== rows[0]!.level);
  const shown: string[] = [];
  let total = 0;
  for (const row of rows) {
    if (!row.ids) continue;
    // Each storey already lists distinct ids. The same id on another storey is another element.
    total += row.ids.length;
    if (shown.length === NOTE_IDS) continue;
    const prefix = acrossLevels && row.level !== undefined ? `L${fmt3(row.level)}/` : "";
    for (let i = 0; i < row.ids.length && shown.length < NOTE_IDS; i++) shown.push(prefix + displayName(row.ids[i]!));
  }
  const more = total - shown.length;
  return total ? `: ${shown.join(", ")}${more ? ` and ${fmt3(more)} more` : ""}` : "";
}

/** A clause Plan JSON carries since RM3.1 ({@link CarriedClause}), which `planToJson` never reports. */
const isCarried = (clause: PlanJsonDroppedClause): clause is CarriedClause =>
  clause === "floor" || clause === "outdoor" || clause === "fence";

/** One stderr line per clause, the storeys of an export summed; none for `keep`, which has its own. */
export function droppedNotes(rows: PlanJsonDropped[]): string[] {
  const predictions = rows.filter((r) => r.annotation === "expect");
  if (predictions.length) {
    const n = predictions.reduce((sum, row) => sum + row.count, 0);
    return [
      "note: Plan JSON leaves out " + n + " expect " + (n === 1 ? "prefix" : "prefixes") + idList(predictions),
      ...droppedNotes(rows.filter((r) => !r.annotation)),
    ];
  }
  const clauses = [...new Set(rows.map((r) => r.clause))];
  return clauses.flatMap((clause) => {
    if (clause === "keep") return [];
    // Loud, not silent: a report of a carried clause is a regression in `planToJson`, never a
    // plan's fault, and a note for it would tell the reader the document lost what it holds.
    if (isCarried(clause))
      throw new Error(`internal: Plan JSON carries \`${clause}\` (RM3.1), so planToJson must not report it as dropped`);
    const of = rows.filter((r) => r.clause === clause);
    const count = of.reduce((n, r) => n + r.count, 0);
    const texts = of.flatMap((r) => (r.text !== undefined ? [`\`${r.text}\``] : []));
    const [lacks, one, many] = DROPPED_WORDS[clause];
    const counted = `${fmt3(count)} ${count === 1 ? one : many}`;
    const named = idList(of);
    // The document does carry the ids; what it cannot say is that the resolver made them.
    if (clause === "auto id")
      return [
        `note: Plan JSON writes the id of an element that a flattened \`place\` made, so an id the plan did not write comes back as a written id; this export writes ${counted}${named} (the .arch source still leaves ${count === 1 ? "it" : "them"} unwritten)`,
      ];
    // The document lists these, with the floor they take, but has no way back for them (RM9.12).
    const listed = LISTED_ONLY[clause];
    if (listed !== undefined)
      return [
        `note: Plan JSON lists ${lacks} for reading only (\`${listed}\`); a plan made from this export leaves out ${counted}${named} (the .arch source still holds ${count === 1 ? "it" : "them"})`,
      ];
    // A plugin row's `text` is its keyword, the same on every storey: said once, beside the count.
    const told =
      clause === "circle"
        ? `writes ${counted} as ${count === 1 ? "a 48-sided polygon" : "48-sided polygons"}${named}`
        : clause === "extension"
          ? `leaves out ${counted} (${[...new Set(texts)].join(", ")})${named}`
          : `leaves out ${texts.length > 0 ? texts.join(", ") : `${counted}${named}`}`;
    return [
      `note: Plan JSON carries no ${lacks}; this export ${told} (the .arch source still holds ${count === 1 ? "it" : "them"})`,
    ];
  });
}

/**
 * `-f json`: the Plan JSON of a plan that compiled — the projection `planToJson` makes and
 * `compile --from-json` reads back, not a drawing of the Scene. It follows the page rules of
 * every other format: one document per storey (`planToJson`'s `pages`) for `"all"`, the
 * lowest storey for `"first"`, exactly one storey for `{ level }`. Exported so the
 * round-trip test drives this exact path over the whole corpus without a process per file.
 */
export function planJsonArtifact(
  source: string,
  world: World,
  page: Exclude<PageSelect, { combine: true }>,
  levels: number[],
  diagnostics: Diagnostic[],
): Rendered {
  const { json, pages, diagnostics: projected, droppedKeeps, dropped } = planToJson(source, { world });
  // What this export leaves out, and only this export: one storey's document does not answer for
  // what the other storeys hold. Plan JSON carries a storey's own keeps (PS4.10): say how many it leaves out
  // (PS4.11); and the other clauses it has no field for, the same way (#366).
  const report = (level?: number): Pick<Rendered, "notes" | "dropped"> => {
    const rows = (dropped ?? []).filter((d) => level === undefined || d.level === undefined || d.level === level);
    if (rows.length === 0) return {};
    const keeps =
      droppedKeeps !== undefined
        ? [
            `note: Plan JSON carries no keep that reads an axis, another storey, the lot or a nested or imported instance; this export leaves out the plan's ${fmt3(droppedKeeps)} keep${droppedKeeps === 1 ? "" : "s"} (the .arch source still holds ${droppedKeeps === 1 ? "it" : "them"})`,
          ]
        : [];
    return { notes: [...keeps, ...droppedNotes(rows)], dropped: rows };
  };
  // After a clean compile only a refused projection gets here (`E_JSON_DERIVED_IN_INSTANCE`):
  // reported with its diagnostic, never an exception.
  if (!json) {
    const refused = projected.filter((d) => d.code === "E_JSON_DERIVED_IN_INSTANCE");
    // A refusal is a user-source fact (exit 2, the diagnostic printed like a compile error);
    // anything else would be an internal failure.
    if (refused.length > 0) return { diagnostics: [...diagnostics, ...refused], levels };
    return { diagnostics, levels, error: "Plan JSON projection failed" };
  }
  if (pages && pages.length > 0) {
    if (page === "all") {
      const out: RenderedPage[] = pages.map((p) => ({
        level: p.level,
        ...(p.name !== undefined ? { name: p.name } : {}),
        bytes: planJsonText(p.json),
      }));
      return { pages: out, levels, diagnostics, ...report() };
    }
    const want = page === "first" ? pages[0]! : pages.find((p) => p.level === page.level);
    if (!want) return { diagnostics, levels, badLevel: true };
    return { bytes: planJsonText(want.json), levels, diagnostics, ...report(want.level) };
  }
  if (typeof page === "object") return { diagnostics, levels, badLevel: true };
  return { bytes: planJsonText(json), levels, diagnostics, ...report() };
}

/** The storeys joined into one picture (`--combine-levels`): its SVG, or the PNG drawn from it. */
async function combinedArtifact(
  io: CliIo,
  pages: readonly CompilePage[],
  format: Format,
  args: Args,
  width: number | undefined,
  warnings: Diagnostic[],
): Promise<Pick<Rendered, "bytes" | "combined">> {
  const asked = width !== undefined && width > 0 ? width : undefined;
  if (format !== "png") {
    const { svg, layout } = combineLevels(pages, asked);
    return { bytes: svg, combined: { ...layout, captions: pages.map((p) => p.scene.caption) } };
  }
  // The native size of a drawing is one pixel per millimetre; several of them need a sane default.
  const px = asked ?? combineLevels(pages).pngWidth;
  const { svg, layout } = combineLevels(pages, px);
  const onDiagnostic = collectInto(warnings);
  const bytes = await runWithInstall(
    io,
    () => renderPngFromSvg(svg, { scale: args.scale, onDiagnostic }),
    "@resvg/resvg-js",
    args,
  );
  return { bytes, combined: { ...layout, png_width: px, captions: pages.map((p) => p.scene.caption) } };
}

/** One serialized page of a multi-storey plan (`level <n> { … }`). */
export interface RenderedPage {
  caption?: string;
  level: number;
  name?: string;
  bytes: string | Uint8Array;
}

/** A single rendered artifact (or a failure), the shared core of compile/batch/md/preview. */
export interface Rendered {
  /** The accessible description of the selected drawing. */
  caption?: string;
  /**
   * The artifact, when the call renders ONE: a single-storey plan, or a multi-storey plan
   * narrowed to a storey (`page: {level}` / `"first"`). Undefined with `page: "all"` on a
   * multi-storey plan — read {@link pages} instead.
   */
  bytes?: string | Uint8Array;
  /** One entry per storey, ascending — only with `page: "all"` on a multi-storey plan. */
  pages?: RenderedPage[];
  /** The plan's storey numbers, ascending; `[]` for a single-storey plan. Always reported
   *  (even on a failure) so a command can word a `--level`/`-o -` usage error precisely. */
  levels: number[];
  /** The caller asked for a `--level` this plan does not declare — a usage error (exit 3),
   *  raised by the command so the message can name the command. */
  badLevel?: boolean;
  /** A compile output target that cannot name the requested sheet(s). */
  badTarget?: "multiPageStdout" | "singlePageTemplate" | "tooManyLevels";
  /** `--combine-levels` on a plan with `level` blocks: where each storey stands in {@link bytes}. */
  combined?: CombinedLayout & {
    /** The PNG's width in pixels before `--scale`. */
    png_width?: number;
    /** Each storey's accessible description, ascending. */
    captions: Array<string | undefined>;
  };
  diagnostics: Diagnostic[];
  /** Serialize/dependency error message (compile errors are in `diagnostics`). */
  error?: string;
  /** {@link error} says the PNG asked for has too many pixels: a request to change (exit 3). */
  tooLarge?: boolean;
  errorCode?: string;
  /** One-line notes for stderr: what the artifact left out (`-f json`, PS4.11 and #366). */
  notes?: string[];
  /** The same as data, for `--json`: absent when nothing was left out. */
  dropped?: PlanJsonDropped[];
}

/**
 * Which page(s) of a multi-storey plan to serialize:
 *  - `"first"` (default) — the lowest storey, i.e. what `compile().svg` means. What the
 *    single-artifact commands (`preview`, `md`, `batch`) render.
 *  - `"all"` — every storey, one artifact each (`compile`, which writes a file per level).
 *  - `{ level }` — exactly that storey (`--level <n>`).
 *  - `{ combine }` — every storey in one picture (`--combine-levels`), `width` as `--width` wrote it.
 * A single-storey plan renders the same one artifact whichever is asked for.
 */
export type PageSelect = "first" | "all" | { level: number } | { combine: true; width?: number };

/** `compile()`'s `overlays` option for an `--overlay` value: absent when none is asked for. */
function overlayOption(value: string | undefined): { overlays?: OverlayName[] } {
  const parsed = value === undefined ? undefined : parseOverlays(value);
  return parsed !== undefined && "overlays" in parsed ? { overlays: parsed.overlays } : {};
}

/** A broken source or Plan JSON can still produce one card. Keep the error verdict and
 * append any glyph warnings from rasterizing the card itself. */
async function errorCardArtifact(
  io: CliIo,
  svg: string,
  format: "svg" | "png",
  args: Args,
  diagnostics: Diagnostic[],
  levels: number[],
): Promise<Rendered> {
  if (format === "svg") return { bytes: svg, diagnostics, levels };
  const warnings: Diagnostic[] = [];
  const onDiagnostic = collectInto(warnings);
  try {
    const bytes = await runWithInstall(
      io,
      () => renderPngFromSvg(svg, { width: args.width, scale: args.scale, onDiagnostic }),
      "@resvg/resvg-js",
      args,
    );
    return { bytes, diagnostics: warnings.length ? [...diagnostics, ...warnings] : diagnostics, levels };
  } catch (e) {
    return undrawn(e, diagnostics, levels);
  }
}

/** On failure only, read the actual frames (including grown sheets). Aim for a
 * preview's pixel area on the tallest page at scale 1. The widest page must still
 * round to at least one pixel high. Opposite extremes can rule out a shared width. */
function storeyPngWidth(pages: readonly CompilePage[]): number | undefined {
  let tallest = 0;
  let minWidth = 1;
  for (const p of pages) {
    const [, , w, h] = splitSvg(p.svg).viewBox;
    tallest = Math.max(tallest, h / w);
    minWidth = Math.max(minWidth, Math.ceil(w / (2 * h)));
  }
  const width = Math.max(minWidth, Math.floor(PNG_PREVIEW_WIDTH / Math.sqrt(Math.max(1, tallest))));
  // Only withhold advice: the renderer enforces the documented billion-pixel limit.
  return width * Math.ceil(width * tallest) <= 1_000_000_000 ? width : undefined;
}

/**
 * Compile + serialize one source to bytes (no file IO). Compile errors → no bytes. `io` is what
 * `--install` reads the environment from; a caller that never passes `--install` (a test asking
 * for bytes) may leave it to the real process.
 */
export async function renderArtifact(
  source: string,
  format: Format,
  args: Args,
  context: string | ImportBase | World,
  page: PageSelect = "first",
  view?: ViewName,
  io: CliIo = nodeIo(),
  jsonErrors?: Diagnostic[],
): Promise<Rendered> {
  const world = typeof context === "string" || "dir" in context ? makeNodeWorld(context) : context;
  const options: CompileOptions = {
    width: args.width,
    noCache: true,
    world,
    // `--overlay circulation,headroom,woflv` draws each opt-in overlay it lists (the walks, the
    // clear-height lines of RM9.74, the WoFlV table of RM9.75); the dispatcher has already refused
    // an empty or unknown name, so a refusal here only means no overlay.
    ...overlayOption(args.overlay),
    // `--error-svg`: a broken plan yields a self-describing error card in `svg`
    // (instead of ""), so the branch below can serialize it. Off → svg stays "".
    ...(args.errorSvg ? { onError: "svg" as const } : {}),
    // The CLI accepts `--accessible` only for SVG. Stamp <title>/<desc>/role/aria
    // into the drawing on request. Default output is unchanged. The <desc> is
    // describe()'s caption with its ids said in words (`captionForPlan`).
    // `--acc-id-prefix` only refines the metadata `--accessible` emits; on its own there
    // is no <title> for it to name, so it is deliberately inert rather than implying the
    // other flag.
    ...(args.accessible ? { accessible: args.accIdPrefix !== undefined ? { idPrefix: args.accIdPrefix } : true } : {}),
    // The text renderer (`-f txt` / `preview --ascii`) needs the opt-in annotate
    // metadata (elementId/elementKind) to place furniture markers — the only way to
    // recover a fixture's identity from the geometry-only Scene. Other formats never
    // set it, so their output stays byte-identical.
    // `--annotate` asks for the same option on an SVG; for text it is already on, so the flag
    // cannot move that output (backlog A.7). The dispatcher has refused it on every other
    // format (`refuseJsonDrawingFlags`), where nothing would carry the attributes.
    ...(format === "txt" || args.ascii || args.annotate ? { annotate: true } : {}),
    // `--view iso|axon`: the illustrative axonometric. Validated by the command
    // before it gets here, and absent on every ordinary render — so the compile options,
    // and therefore the bytes, are what they were.
    ...(view ? { view } : {}),
    // `--theme <name>`: the named theme as `CompileOptions.theme`, which wins over the source's
    // `theme` key by key (`planTheme`, `src/scene-build.ts`). The commands validated the name
    // (`resolveTheme`); absent, no option is passed and the bytes are what they were.
    ...(args.theme !== undefined && Object.hasOwn(THEMES, args.theme) ? { theme: THEMES[args.theme]! } : {}),
  };
  // Failed conversion has no compilable source. Its card follows the same target checks,
  // serialization and output rules as a compiler error.
  const {
    svg,
    diagnostics: compiled,
    scene,
    pages,
    ast,
  } = jsonErrors
    ? {
        svg: renderErrorSvg(source, jsonErrors),
        diagnostics: jsonErrors,
        scene: undefined,
        pages: undefined,
        ast: undefined,
      }
    : compile(source, options);
  let diagnostics = compiled;
  const levels = pages?.map((p) => p.level) ?? [];
  const errored = hasErrors(diagnostics);
  if (!errored && scene && typeof page === "object" && "level" in page && !levels.includes(page.level))
    return { diagnostics, levels, badLevel: true };
  const combine = typeof page === "object" && "combine" in page ? page : undefined;
  if (combine && !errored && scene && levels.length > COMBINE_MAX_LEVELS)
    return { diagnostics, levels, badTarget: "tooManyLevels" };
  // Only compile (and watch) asks for "all". Once the sheet count is known, reject a
  // target that cannot name it before strict lint or a renderer can mask the usage error.
  const errorCard = args.errorSvg && svg && (format === "svg" || format === "png");
  if (page === "all" && ((!errored && scene) || errorCard)) {
    if (levels.length && args.o === "-") return { diagnostics, levels, badTarget: "multiPageStdout" };
    if (!levels.length && args.o?.includes("{level}")) return { diagnostics, levels, badTarget: "singlePageTemplate" };
  }
  // Gate the whole plan before projecting Plan JSON or loading a renderer.
  // A broken plan is not gated here: it fails below, with the `--error-svg` card when asked.
  if (args.strict && !errored) {
    diagnostics = [...diagnostics, ...lintAfterCompile(source, { world })];
    if (diagnostics.some((d) => !d.expectation)) return { diagnostics, levels };
  }
  if (errored || !scene) {
    // A broken plan. With `--error-svg`, `svg` holds the error card — serialize it
    // (as SVG, or rasterized to PNG) so the caller still gets an image; the
    // diagnostics ride along, so the exit code stays a user-source error. Only SVG
    // and PNG cards are meaningful (DXF/PDF error cards are not).
    if (errorCard) return errorCardArtifact(io, svg, format, args, diagnostics, levels);
    return { diagnostics, levels };
  }
  // The commands refuse `--combine-levels -f json` (`refuseCombineLevels`) before this.
  if (format === "json" && !(typeof page === "object" && "combine" in page))
    return planJsonArtifact(source, world, page, levels, diagnostics);
  try {
    // Multi-storey: serialize the requested page(s). A single-storey plan has no `pages`,
    // so it takes the one-artifact path below exactly as before.
    // Discard the entire artifact if even one page cannot be drawn. The PDF
    // exporter knows the page size and the caller knows where scale was written.
    const reports: Diagnostic[] = [];
    const rendered = (artifact: Omit<Rendered, "levels" | "diagnostics">): Rendered => {
      const failure = reports.at(-1);
      if (failure?.severity === "error")
        return { levels, diagnostics: [...diagnostics, { ...failure, span: ast?.scaleSpan }] };
      return { ...artifact, levels, diagnostics: reports.length ? [...diagnostics, ...reports] : diagnostics };
    };
    if (pages && pages.length > 0) {
      if (page === "all") {
        const out: RenderedPage[] = [];
        for (const p of pages) {
          out.push({
            level: p.level,
            ...(p.name !== undefined ? { name: p.name } : {}),
            caption: p.scene.caption,
            bytes: await serialize(io, p.scene, p.svg, format, args, reports, p.level),
          });
          if (reports.at(-1)?.severity === "error") break;
        }
        return rendered({ pages: out });
      }
      if (typeof page === "object" && "combine" in page) {
        const joined = await combinedArtifact(io, pages, format, args, page.width, reports);
        return rendered(joined);
      }
      const want = page === "first" ? pages[0]! : pages.find((p) => p.level === page.level);
      if (!want) return { diagnostics, levels, badLevel: true };
      const bytes = await serialize(io, want.scene, want.svg, format, args, reports, want.level);
      return rendered({ bytes, caption: want.scene.caption });
    }
    // A `--level` on a single-storey plan is a usage error, not a silently ignored flag.
    if (typeof page === "object" && "level" in page) return { diagnostics, levels, badLevel: true };
    const bytes = await serialize(io, scene, svg, format, args, reports);
    return rendered({ bytes, caption: scene.caption });
  } catch (e) {
    const failure = undrawn(e, diagnostics, levels);
    if (page === "all" && pages && pages.length > 1 && failure.tooLarge && failure.error) {
      const width = storeyPngWidth(pages);
      // Preserve the failing page's dimensions, the pixel limit and any scale reset.
      failure.error =
        width === undefined
          ? "These PNG pages need different widths. Export each storey separately with `--level <n>` and its own `--width`."
          : failure.error.replace(/--width \d+/, `--width ${width}`);
    }
    return failure;
  }
}

/**
 * A renderer's exception as {@link Rendered} reports it: a missing optional dependency as its
 * catalogued, self-correcting code, a PNG too large to draw as a request to change, anything else as
 * its message.
 */
export function drawFailure(e: unknown): Pick<Rendered, "error" | "errorCode" | "tooLarge"> {
  const error = (e as Error).message;
  if (isPngTooLarge(e)) return { error, tooLarge: true };
  return isOptionalDepError(e) ? { error, errorCode: "E_PNG_DEPENDENCY" } : { error };
}

/** What {@link renderArtifact} returns when the renderer threw: the plan's findings, and the missing dependency's. */
function undrawn(e: unknown, diagnostics: Diagnostic[], levels: Rendered["levels"]): Rendered {
  const f = drawFailure(e);
  if (!f.errorCode) return { diagnostics, levels, ...f };
  const dep: Diagnostic = { severity: "error", code: "E_PNG_DEPENDENCY", message: f.error! };
  return { diagnostics: [...diagnostics, dep], levels, ...f };
}

/** One file's result in a multi-file command (batch/md). */
export interface PerFile {
  input: string;
  ok: boolean;
  format: Format;
  output?: string;
  bytes?: number;
  error?: string;
  errorCode?: string;
  /** A renderer failure without a dependency code is internal. File read/write errors are environmental. */
  renderFailure?: ErrorKind;
  diagnostics: Diagnostic[];
  source: string;
  /** What `-f json` left out (the {@link Rendered} report): stderr lines, and the same as data. */
  notes?: string[];
  dropped?: PlanJsonDropped[];
}

/** Read a `.arch` file, render it, and write the artifact to `targetPath`. */
export async function compileToFile(
  io: CliIo,
  input: string,
  format: Format,
  args: Args,
  targetPath: string,
): Promise<PerFile> {
  let source: string;
  try {
    source = readInput(io, input);
  } catch {
    return { input, ok: false, format, error: `cannot read ${input}`, diagnostics: [], source: "" };
  }
  const world = outputWorld(baseDirOf(io, input));
  const r = await renderArtifact(source, format, args, world, "first", undefined, io);
  if (r.error || r.bytes === undefined) {
    return {
      input,
      ok: false,
      format,
      error: r.error,
      errorCode: r.errorCode,
      renderFailure: renderFailure(r),
      diagnostics: r.diagnostics,
      source,
    };
  }
  const collision = world.overwrite(targetPath);
  if (collision) return { input, ok: false, format, error: collision, diagnostics: r.diagnostics, source };
  try {
    // Only now, so a plan that does not compile leaves no empty directory behind.
    writeOutput(targetPath, r.bytes);
  } catch (e) {
    return { input, ok: false, format, error: (e as Error).message, diagnostics: r.diagnostics, source };
  }
  const bytes = typeof r.bytes === "string" ? Buffer.byteLength(r.bytes) : r.bytes.length;
  return {
    input,
    ok: !hasErrors(r.diagnostics),
    format,
    output: resolvePath(targetPath),
    bytes,
    diagnostics: r.diagnostics,
    source,
    ...(r.notes ? { notes: r.notes } : {}),
    ...(r.dropped ? { dropped: r.dropped } : {}),
  };
}

/** Project a {@link PerFile} onto the agent-facing JSON shape (with fix on a dep error). */
export function perFileJson(r: PerFile): Record<string, unknown> {
  const o: Record<string, unknown> = { input: r.input, ok: r.ok, format: r.format };
  if (r.output) o.output = r.output;
  if (r.bytes !== undefined) o.bytes = r.bytes;
  o.diagnostics = r.diagnostics.map((d) => diagnosticToJson(r.source, d));
  if (r.dropped) o.dropped = r.dropped;
  if (!r.ok) o.error_kind = fileFailure(r);
  if (r.error) o.error = r.error;
  if (r.errorCode) {
    o.code = r.errorCode;
    const fix = ERROR_CATALOG[r.errorCode]?.fix;
    if (fix) o.fix = fix;
  }
  return o;
}

/** Missing renderer, a picture size that is the request's to change, unexpected renderer failure, or ordinary source diagnostics. */
export function renderFailure(r: Partial<Rendered>): ErrorKind {
  if (!r.error) return "source";
  if (r.tooLarge) return "arguments";
  return r.errorCode === "E_PNG_DEPENDENCY" ? "environment" : "internal";
}

/** Report a drawing the renderer did not make ({@link Rendered.error}), on stderr or as the `--json` reply, and give the exit code. */
export function reportDrawFailure(
  io: CliIo,
  r: Pick<Rendered, "error" | "errorCode" | "tooLarge">,
  json: boolean | undefined,
  fields: Record<string, unknown>,
): number {
  const kind = renderFailure(r);
  if (json) {
    const fix = r.errorCode ? ERROR_CATALOG[r.errorCode]?.fix : undefined;
    const code = r.errorCode ? { code: r.errorCode, ...(fix ? { fix } : {}) } : {};
    emitJson(io, { ok: false, ...fields, error: r.error, ...code }, kind);
  } else io.stderr.write(`error: ${r.error}\n`);
  return kind === "arguments" ? EXIT.USAGE : EXIT.INTERNAL;
}

const fileFailure = (r: PerFile): ErrorKind => r.renderFailure ?? (r.error ? "environment" : "source");

/** Use the exit code's precedence, then the first failed file for renderer vs IO failures. */
export function aggregateKind(results: PerFile[], exit: number): ErrorKind | undefined {
  if (exit === EXIT.OK) return undefined;
  if (exit === EXIT.USER) return "source";
  if (exit === EXIT.USAGE) return "arguments";
  return results.find((r) => !r.ok && r.error && r.renderFailure !== "arguments")?.renderFailure ?? "environment";
}

/** Aggregate exit code for a multi-file run: user error > IO error > a request to correct > ok. */
export function aggregateExit(results: PerFile[]): number {
  if (results.some((r) => !r.ok && !r.error)) return EXIT.USER; // a compile (user-source) error
  if (results.some((r) => !r.ok && r.renderFailure !== "arguments")) return EXIT.INTERNAL; // an IO/dependency error
  if (results.some((r) => !r.ok)) return EXIT.USAGE; // only pictures too large to draw
  return EXIT.OK;
}

/** Run async thunks with a bounded concurrency (a tiny zero-dep p-limit). */
export async function runPool<T>(tasks: Array<() => Promise<T>>, limit: number): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      const i = next++;
      results[i] = await tasks[i]!();
    }
  };
  const n = Math.max(1, Math.min(limit, tasks.length || 1));
  await Promise.all(Array.from({ length: n }, () => worker()));
  return results;
}
