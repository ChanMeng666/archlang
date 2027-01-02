/**
 * The playground's compile job, and the Web Worker it runs in (card MP6, ruling MP-D6: typing
 * never freezes the page). A playground file, not core: `compile()`, `describe()` and `lint()` are
 * the core's, called exactly as the page called them, and the core is untouched.
 *
 * One module, three roles:
 *
 * - `runCompileJob`: what one render needs from the compiler, as plain, structured-clonable data
 *   (strings, numbers, arrays, maps and plain objects): the drawing (and each storey's), the
 *   diagnostics, `describe()` of the whole plan, `lint()` when the editor shows Lint, the Paths
 *   overlay's drawing when that layer is on, and the top-level statements the knobs read. The first
 *   drawing waits for no `describe()`: until its code is in, a result has the drawing and `whole: null`,
 *   and the rest (`PlanFacts`) follows in a message of its own (`runFactsJob`). Nothing
 *   the page cannot clone crosses: no Scene (an export that needs one compiles it on the page,
 *   `sceneFor`) and no whole AST (the knobs read only the plan's `grid` and its top-level `let`
 *   and `assign` statements, `extractKnobs` in knobs.ts).
 * - the worker: this same module, started as a module Worker from its own URL (`WORKER_URL`).
 *   It is part of the page's build, so the worker imports the same compiler chunk (and, by URL, the
 *   same describe and lint chunks) as the page and can reuse the cached files. Inside a worker it answers each request with the
 *   job's result. On the page it registers nothing.
 * - `createCompileClient`: the page's side. At most one request is in the worker and one waits;
 *   a newer request replaces the waiting one, and a reply to a request older than the latest sent
 *   is dropped (sequence numbers), so the last edit always wins. When the worker cannot be made or
 *   fails (no Worker, a blocked or failed load, a reply that would not clone, or no answer within
 *   `WORKER_TIMEOUT_MS`: a compile is bounded, so a worker that silent is stuck), the client says
 *   so once and runs every request on the page from then on, the way the page compiled before.
 *
 * The page and the worker run the same function on the same compiler build, so a request gives
 * byte-identical results in both (playground/test/compile-worker.test.ts, e2e/editing.spec.ts).
 *
 * Its static imports are the compiler and nothing of the page's: a worker that imported the
 * page's entry chunk would run the page's code, which needs a document, and fail
 * (e2e/preview3d.spec.ts, "startup chunks", walks this chunk's imports).
 */
import type { CompileOptions, Diagnostic, LintOptions, PlanNode, Scene, SceneSummary, Statement } from "archlang";
import { loadOpenings, openingUrl, OPENING_FAILED, withOpeningRetry } from "./opening-reader.js";
import { compile, makeVirtualWorld, THEMES } from "./compiler.js";
import {
  EDIT_ADVICE,
  KEEP_MEASURES,
  SHEET_RENDERERS,
  type PublishedTools,
  TOOLS_KEY,
  toolsNow,
} from "./drawing-tools.js";
import {
  SITE_KEEPS_WAIT_MS,
  SITE_KEEPS_KEY,
  type SiteKeepReader,
  siteKeepsNow,
  soon,
  terrainUnchecked,
  uncheckedNotice,
} from "./site-keeps.js";

// `lint` is no compile's, embed's or view-mode render's (only edit mode's requests ask for it), so
// it is neither in the compiler chunk (card EB.2, src/compile-path.ts) nor on the first use's path
// (card 3.19b): the job imports its door (lint-core.ts) by the URL the first request that asks for
// lint carries, which only the editor makes. Edit mode imports the same door statically, so the
// page has fetched that file by then. By URL, never a literal `import()`: Vite wraps those in its
// preload helper, which needs a document and is a view-path chunk (lint-core.ts says more). That
// chunk imports the compiler chunk and nothing of the page's (e2e/preview3d.spec.ts, "startup
// chunks").
type Lint = typeof import("./lint-core.js").lint;
/**
 * Where lint-core.ts publishes `lint` when it runs (its `LINT_KEY`): a module loaded by URL is read
 * there, not by its export names, which the bundler renames (playground/test/core-files.test.ts
 * holds the two spellings together).
 */
const LINT_KEY = "__archlangLint";
/** Where it publishes what checks an edit's place (its `ADVICE_KEY`), before `lint` is taken from it. */
const ADVICE_KEY = "__archlangAdvice";
/** The edits' advice for a request: the editor's checks each place on a wall. Any other request's leaves each to review. */
const adviceFor = (req: Pick<CompileRequest, "lintProfile">): typeof EDIT_ADVICE =>
  (req.lintProfile !== null &&
    ((globalThis as Record<string, unknown>)[ADVICE_KEY] as typeof EDIT_ADVICE | undefined)) ||
  EDIT_ADVICE;
/** A module of this build loaded by its URL, once: what its door publishes under `key`. */
function byUrl<T>(what: string, field: string, key: string, published: (value: unknown) => value is T) {
  let loading: Promise<T> | undefined;
  let since = 0;
  const door = {
    /** What the door published, once it has loaded. */
    value: undefined as T | undefined,
    /** What a load under way has left of `ms` (milliseconds): one that is late holds back one job, not each. */
    left: (ms: number) => (loading ? Math.max(0, since + ms - performance.now()) : ms),
    /**
     * Settles either way: it resolves only with what the door publishes, and rejects on a missing,
     * unparseable or foreign URL, a failed import, or a module that published nothing. A failed load
     * is forgotten, so the next request asks again.
     */
    load(url: string | undefined): Promise<T> {
      if (url === undefined) return Promise.reject(new Error(`a request that asks for ${what} carries no ${field}`));
      let target: URL;
      try {
        target = new URL(url, import.meta.url);
      } catch (err) {
        return Promise.reject(err);
      }
      // A comparison of URL origins, not a security boundary: each URL has one producer, its door's
      // own `import.meta.url` sent by the page that made this worker. It keeps a URL on another host
      // out; under an opaque origin (a `file:` module in the tests, `blob:` or `data:`) both sides
      // read "null" and pass.
      if (target.origin !== new URL(import.meta.url).origin)
        return Promise.reject(new Error(`${what} loads only from this build's origin, not ${url}`));
      if (!loading) since = performance.now();
      loading ??= import(/* @vite-ignore */ target.href)
        .then(() => {
          const value = (globalThis as Record<string, unknown>)[key];
          if (!published(value)) throw new Error(`${url} published no ${what} function`);
          door.value = value;
          return value;
        })
        .catch((err: unknown) => {
          loading = undefined;
          throw err;
        });
      return loading;
    },
  };
  return door;
}
const lintDoor = byUrl("lint", "lintUrl", LINT_KEY, (v): v is Lint => typeof v === "function");
/** Load `lint` (once) from its door's URL (lint-core.ts `LINT_URL`) for the requests that ask for it. */
export const loadLint = (url: string | undefined): Promise<Lint> => lintDoor.load(url);

// `describe()`, the Paths layer's compile and an accessible drawing's captions, by URL as `lint` is: no other drawing needs them, so neither the
// first compile nor the first use loads them before it draws (`compilerPathBudget`,
// `firstUsePathBudget`). The page gives the URL once a drawing is on screen (`describeFrom`).
type Describes = Pick<typeof import("./describe-core.js"), "captions" | "compileWithWalks" | "describe">;
/** Where describe-core.ts publishes them when it runs (its `DESCRIBE_KEY`). */
const DESCRIBE_KEY = "__archlangDescribe";
const describeDoor = byUrl(
  "describe",
  "describeUrl",
  DESCRIBE_KEY,
  (v): v is Describes => typeof (v as Partial<Describes> | undefined)?.describe === "function",
);
/** How long a drawing waits for that chunk before it is drawn without it (milliseconds). */
export const DESCRIBE_WAIT_MS = 4000;
export { OPENING_FAILED };
/** The page waits for the chunk by the same clock (main.ts `answer`); it may not import site-keeps.ts itself. */
export { soon };
/** Load `describe()` (once) from its door's URL (describe-core.ts `DESCRIBE_URL`). */
export const loadDescribe = (url: string | undefined): Promise<Describes> => describeDoor.load(url);

// The reader of `keep site …` (ADR 0038), by URL in the same way: the client says where it is for a source
// that writes one. The jobs read what the door published with `siteKeepsNow()`, as the page's own calls do.
const siteKeepsDoor = byUrl(
  "site keeps",
  "siteKeepsUrl",
  SITE_KEEPS_KEY,
  (v): v is SiteKeepReader => typeof v === "function",
);
/** Load the reader of `keep site …` (once) from its door's URL (site-keeps-core.ts `SITE_KEEPS_URL`). */
export const loadSiteKeeps = (url: string | undefined): Promise<SiteKeepReader> => siteKeepsDoor.load(url);

// What drawing-tools.ts stands in for, by URL in the same way, for a source that needs it.
const toolsDoor = byUrl(
  "drawing tools",
  "toolsUrl",
  TOOLS_KEY,
  (v): v is PublishedTools => typeof (v as Partial<PublishedTools> | undefined)?.url === "string",
);

/** Either half of the load can run out of time. Only a late success calls for another render. */
async function waitForReader<T>(load: Promise<T>, ms: number | undefined, onLate?: () => void) {
  const value = await soon(load, ms);
  if (value === undefined && onLate) void load.then(onLate, () => {});
  return value;
}

type Needs = Pick<
  CompileRequest,
  "accessible" | "lintProfile" | "describeUrl" | "siteKeepsUrl" | "openingUrl" | "toolsUrl"
>;
/** Each thing `req` waits for that is not in yet. */
const waitsFor = (req: Needs) => ({
  lint: req.lintProfile !== null && lintDoor.value === undefined,
  describe:
    (req.lintProfile !== null || req.accessible) && req.describeUrl !== undefined && describeDoor.value === undefined,
  openings: req.openingUrl !== undefined && !openingUrl,
  tools: req.toolsUrl !== undefined && !toolsNow(),
  siteKeeps: req.siteKeepsUrl !== undefined && siteKeepsNow() === undefined,
});
/**
 * Whether `runCompileJob` can run `req` now, whole: a render in view mode (its facts may follow) once a
 * source that writes `keep site` or a terrain has its reader, one from the editor once `lint` and, where the request
 * says where it is, `describe()` are in too, and so is an accessible one, whose caption is in that chunk.
 */
export const jobReady = (req: Needs): boolean => !Object.values(waitsFor(req)).includes(true);
/**
 * Load what a request waits for. Rejects if lint or a required opening measurement does not load: without `describe()` it still
 * draws (its facts, and an accessible drawing's caption, then follow), and so it does without the site keeps'
 * reader. Neither is waited for longer than `soon` says.
 */
const prepare = (req: CompileRequest, onLateSite?: () => void): Promise<unknown> => {
  const waits = waitsFor(req);
  const describeLeft = describeDoor.left(req.describeWaitMs ?? DESCRIBE_WAIT_MS);
  const toolsLeft = toolsDoor.left(SITE_KEEPS_WAIT_MS);
  return Promise.all([
    waits.openings ? loadOpenings(req.openingUrl!, soon) : undefined,
    // Without them the job ends where it needs one, and the page answers in its place.
    waits.tools ? soon(toolsDoor.load(req.toolsUrl), toolsLeft) : undefined,
    waits.lint ? loadLint(req.lintUrl) : undefined,
    waits.describe ? soon(loadDescribe(req.describeUrl), describeLeft) : undefined,
    waits.siteKeeps ? waitForReader(loadSiteKeeps(req.siteKeepsUrl), req.siteKeepsWaitMs, onLateSite) : undefined,
  ]);
};

/** One render's request: the source and every setting that changes what the compiler returns. */
export interface CompileRequest {
  /** Its sequence number: a reply to a request older than the latest sent is dropped. */
  seq: number;
  source: string;
  /** The theme picked in More (a `THEMES` key), or "" for the source's own `theme`. */
  theme: string;
  /**
   * Emit SVG `<title>`/`<desc>`/role (More's a11y switch). Unless the author supplies `accDescr`,
   * the page uses the spoken caption. While the describe chunk loads the fallback is empty.
   * The page draws it again when the facts arrive (main.ts `factsLanded`).
   */
  accessible: boolean;
  /** The Paths layer is on: also compile with the circulation overlay. */
  paths: boolean;
  /**
   * The Lint section's profile ("" is the default rules), or null while there is no editor: no
   * Lint section and no lint gutter to feed.
   */
  lintProfile: string | null;
  /**
   * Where `lint` loads from (lint-core.ts `LINT_URL`, which edit mode gives): present with a
   * `lintProfile`, so the job loads lint's code only for the editor (card 3.19b).
   */
  lintUrl?: string;
  /**
   * Where `describe()` loads from (describe-core.ts `DESCRIBE_URL`), once the page has that chunk.
   * A render in view mode never waits for it, unless it is `accessible`.
   */
  describeUrl?: string;
  /** How long that wait may be (milliseconds; `DESCRIBE_WAIT_MS` unless a test shortens it). */
  describeWaitMs?: number;
  /**
   * Where the reader of `keep site …` loads from (site-keeps-core.ts `SITE_KEEPS_URL`): the client
   * attaches it for a source that writes one (`createCompileClient`'s `siteKeepsFor`), and the job
   * waits for the reader, no longer than `siteKeepsWaitMs`. Absent for any other source, and when the
   * page's own load failed: the job then runs without it, and the core reports a site keep read by
   * nothing as not checked, never as holding.
   */
  siteKeepsUrl?: string;
  /** Required in both realms for measured openings, including those in imports. */
  openingUrl?: string;
  /** Where what drawing-tools.ts stands in for loads from, for a source that needs it or once the page has it. */
  toolsUrl?: string;
  /** What is left of `SITE_KEEPS_WAIT_MS` for that load once the page has waited for the URL (milliseconds). */
  siteKeepsWaitMs?: number;
  /**
   * The library modules an `import` in `source` may read (`lib/<file>.arch` → source; libs.ts says
   * the rule): the client attaches them before sending, for a source that may import
   * (`createCompileClient`'s `filesFor`). Absent for any other source, which then compiles with no
   * World, exactly as before card SR8.2.
   */
  files?: Readonly<Record<string, string>>;
  /**
   * A new plan is being opened (a re-fit): when it is on `paper`, also measure its drawing's box
   * (`drawingFrames`), after the render's reply, in a reply of its own (card SR4c).
   */
  frame?: boolean;
}

/**
 * Where a plan on `paper` frames its drawing first, per storey (`level` null for a plan with no
 * `level` blocks): the viewBox of `compile(…, { drawingOnly: true })`, in the sheet's own units.
 */
export interface DrawingFrame {
  level: number | null;
  viewBox: string;
}

/** A storey's drawing, as the page reads it (the core's `CompilePage` without its Scene). */
export interface DrawnPage {
  level: number;
  name?: string;
  svg: string;
}

/** What a render reads from `describe()`'s chunk. */
export interface PlanFacts {
  /** `describe()` of the whole plan (the page narrows it to the storey on screen). */
  whole: SceneSummary;
  /** The Paths layer's drawing (the circulation overlay), when asked for and the plan compiles. */
  paths?: { svg: string; pages?: DrawnPage[] };
}

/**
 * What one render needs from the compiler, all of it structured-clonable. `whole` is null, and
 * `paths` absent, while `describe()` has not loaded: they follow in a reply of their own.
 */
export interface CompileResult extends Omit<PlanFacts, "whole"> {
  /** `compile().svg`: the drawing (a multi-storey plan's lowest storey), "" when it has errors. */
  svg: string;
  /** `compile().errors`. */
  errors: { message: string; line?: number; col?: number }[];
  /** `compile().diagnostics`. */
  diagnostics: Diagnostic[];
  /** `compile().pages` without the Scenes: present only for a plan with `level` blocks. */
  pages?: DrawnPage[];
  whole: SceneSummary | null;
  /** `lint()` under `lintProfile` for a plan that compiles; null when not asked or not compiled. */
  lint: Diagnostic[] | null;
  /** Whether this drawing needs a local span map before its shapes can link to Source. */
  hasImports: boolean;
  /** Local source targets per storey, only for a drawing that may also carry library spans. */
  localSpans?: Map<number | null, Map<string, string>>;
  /** Local wall statements in the parse, as start/end pairs. Only the editor asks for these. */
  wallRanges?: Uint32Array;
  /** The parse's `grid` and its top-level `let`/`assign` statements: all the knobs read. */
  knobPlan?: PlanNode;
  /**
   * The editor's lint gutter: `compile(source, { noCache: true }).diagnostics`, what its linter
   * read when it compiled on the page (arch-language.js `compileDiagnostics`). Present only with
   * an editor (`lintProfile` not null).
   */
  gutter?: Diagnostic[];
  /** The plan is drawn on `paper` (its Scene has a sheet): a re-fit frames its drawing (card SR4c). */
  onPaper?: true;
  /** The editor can check one proposed edit against this successful drawing after postMessage. */
  fittedSheet?: true;
  /**
   * With `whole: null`: this was drawn without the reader of `keep site …`. The facts that follow are then
   * read without it too, though it may be in by then: the drawing's list says such a keep was not checked,
   * and they must not say it holds.
   */
  siteKeepsUnread?: true;
  /** Only present on a provisional drawing. The facts may still rule out an inactive site keep. */
  unchecked?: { terrain: boolean; lot: boolean; windows?: boolean };
}

/** Notices for missing facts live with the job, off the startup path. */
export const NO_CAPTION =
  "The description did not load, so the drawing and its exports are without it. Reload the page";
export const NO_PATHS =
  "The walking paths did not load. The drawing is shown without them. Reload the page to try again";

/** The warning belongs to the drawing, even if the reader has since loaded on the page.
 * Until the facts arrive, treat a site keep in a conditional as potentially active.
 * The first result has null while facts are pending. A failed follow-up has no summary. */
export function siteNotice(
  { unchecked }: Pick<CompileResult, "unchecked">,
  facts: SceneSummary | null | undefined,
): string | undefined {
  if (!unchecked) return;
  const lot = unchecked.lot && (!facts?.ok || facts.keeps?.some((k) => k.unknown?.includes("not-loaded")));
  if (!lot && !unchecked.terrain && !unchecked.windows) return;
  const description = facts === undefined ? "The description did not load. " : "";
  const keep = lot ? "The plan's site limits (`keep site`) were not checked. " : "";
  return description + keep + uncheckedNotice(unchecked.terrain, unchecked.windows);
}

/** Only inspect a parsed lot when the reader is missing. A loop body is read once,
 * irrespective of its iteration count. A component cannot declare a site keep. */
function hasSiteKeep(body: Statement[]): boolean {
  return body.some((s) => {
    if (s.kind === "keep") return s.form.startsWith("site-");
    if (s.kind === "if") return hasSiteKeep(s.then) || (s.else && hasSiteKeep(s.else));
    return "body" in s && hasSiteKeep(s.body);
  });
}

/**
 * The `World` a request compiles with (card SR8.2): the compiler's in-memory World over its `files`,
 * or none (`{}`) when it carries none. Built here, not in lib-world.ts, which the worker must not
 * import (it reaches libs.ts's dynamic import, which Vite wraps in its preload helper).
 */
export function worldOptionsFor(req: Pick<CompileRequest, "files">): Pick<CompileOptions, "world"> {
  const { files } = req;
  if (!files) return {};
  // One World per library: the core's compile and resolve memos key on the World's identity, so
  // every request of a page (and the compile, describe and lint of one request) shares it. In the
  // worker each request's `files` is a fresh structured clone of the same map, hence the content
  // check; on the page it is the very object.
  if (!lastWorld || (files !== lastWorld.files && !sameFiles(files, lastWorld.files)))
    lastWorld = { files, world: makeVirtualWorld({ ...files }) };
  return { world: lastWorld.world };
}

/** The World {@link worldOptionsFor} last built, and the library it was built over. */
let lastWorld: { files: Readonly<Record<string, string>>; world: NonNullable<CompileOptions["world"]> } | undefined;

/** Whether two libraries hold the same paths with the same sources. */
function sameFiles(a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && a[k] === b[k]);
}

/** The options the page's render compiles with: annotated (click-to-source), never cached. */
export function compileOptionsFor(req: Pick<CompileRequest, "theme" | "accessible" | "files">): CompileOptions {
  // Theme: empty value = the source's own `theme` directive (pass nothing); a named key overrides
  // it (compile's `theme` option wins over an in-source directive).
  // annotate: stamp data-span on primitives so a click in the preview can jump to source
  // (interact.ts). Exports strip it (main.ts `cleanSvg`) so downloads stay clean.
  // accessible: use the authored title and description or the plan name and spoken caption.
  // The SVG also labels automatic dimensions when this option is on (ADR 0007).
  // world: the bundled library modules, for a source that may import (`files`); none otherwise.
  return req.theme
    ? { noCache: true, annotate: true, accessible: req.accessible, theme: THEMES[req.theme], ...worldOptionsFor(req) }
    : { noCache: true, annotate: true, accessible: req.accessible, ...worldOptionsFor(req) };
}

const drawnPages = (pages: { level: number; name?: string; svg: string }[] | undefined): DrawnPage[] | undefined =>
  pages?.map(({ level, name, svg }) => (name === undefined ? { level, svg } : { level, name, svg }));

/**
 * The parse's own bodies exclude imported components. Reuse them for the editor's wall
 * candidates (one range per statement, even for 5,000 placements). Only imports need
 * the identity check against annotated Scene nodes before structured cloning, since
 * two files can share the same offsets.
 */
function sourceRanges(
  result: CompileResult,
  edit: boolean,
  source: string,
  ast: PlanNode,
  scene: Scene,
  pages?: { level: number; scene: Scene }[],
) {
  const imports = result.hasImports;
  if (!imports && !edit) return;
  const ranges: number[] = [];
  type Span = NonNullable<Statement["span"]>;
  const local = new Map<Span, { kind: string; id: string }>();
  const add = (span: Span | undefined, kind: string, id: string, keyword = kind) => {
    if (span && source.startsWith(keyword, span.start)) local.set(span, { kind, id });
  };
  function visit(body: Statement[]) {
    for (const s of body) {
      if ("body" in s) {
        visit(s.body);
        continue;
      }
      if (s.kind === "if") {
        visit(s.then);
        if (s.else) visit(s.else);
        continue;
      }
      if (edit && (s.kind === "wall" || s.kind === "walls") && s.span) ranges.push(s.span.start, s.span.end);
      if (!imports) continue;
      if (s.kind === "strip") {
        for (const room of s.rooms) add(room.span, "room", room.id);
      } else if (s.kind === "walls") {
        for (const p of s.pairs ?? []) if (p.kind === "open") add(p.span, "opening", p.id?.id ?? "", "open");
      } else if ("id" in s) add(s.span, s.kind, s.id);
    }
  }
  visit(ast.body);
  for (const component of ast.components.values()) visit(component.body);
  if (ranges.length) result.wallRanges = new Uint32Array(ranges);
  if (!imports) return;

  const levels = new Map<number | null, Map<string, string>>();
  function index(level: number | null, drawing: Scene) {
    const spans = new Map<string, string>();
    levels.set(level, spans);
    for (const { span, elementId: id, elementKind: kind } of drawing.nodes) {
      if (!span || !id || spans.has(id)) continue;
      const stmt = local.get(span);
      if (!stmt || stmt.kind !== kind) continue;
      // The parser reads the written id in either position. A place qualifies it.
      // For an anonymous statement the Scene supplies the exact auto id for this iteration.
      if (stmt.id && id !== stmt.id && !id.endsWith(`.${stmt.id}`)) continue;
      spans.set(id, `${kind}:${span.start}:${span.end}`);
    }
  }
  if (pages) {
    for (const page of pages) index(page.level, page.scene);
  } else index(null, scene);
  result.localSpans = levels;
}

const describeWhole = (req: CompileRequest, { describe }: Describes, site: SiteKeepReader | undefined): SceneSummary =>
  describe(
    req.source,
    { noCache: true, ...worldOptionsFor(req) } as Parameters<typeof describe>[1],
    site,
    adviceFor(req),
  );

/**
 * The Paths layer's drawing. The export SVG is always overlay-free: this is a second compile for the
 * drawing on screen only, so downloads and copies never carry it.
 */
function drawPaths(
  req: CompileRequest,
  { compileWithWalks }: Describes,
  site: SiteKeepReader | undefined,
): NonNullable<PlanFacts["paths"]> {
  const { svg, pages } = compileWithWalks(
    req.source,
    { ...compileOptionsFor(req), overlays: ["circulation"] },
    site,
    adviceFor(req),
  );
  const drawn = drawnPages(pages);
  return drawn ? { svg, pages: drawn } : { svg };
}

/**
 * What `runCompileJob` left out of a result whose `whole` is null, once `describe()` has loaded: the
 * plan is not drawn again. `ok` is whether that result had no errors, `unread` its `siteKeepsUnread`.
 */
export function runFactsJob(req: CompileRequest, ok: boolean, unread = false): PlanFacts {
  const describes = describeDoor.value;
  if (!describes) throw new Error("runFactsJob: describe has not loaded; await loadDescribe() first");
  const site = unread ? undefined : siteKeepsNow();
  const whole = describeWhole(req, describes, site);
  return ok && req.paths ? { whole, paths: drawPaths(req, describes, site) } : { whole };
}

/**
 * Run one render's compile, describe, lint and Paths compile; without `describe()` loaded, the compile
 * alone, whose facts are owed (`runFactsJob`). A request that asks for lint (`lintProfile` not null)
 * needs `loadLint` settled first (`jobReady`); the worker and the page's fallback wait for it, so this
 * throws only for a caller that did not.
 */
export function runCompileJob(req: CompileRequest): CompileResult {
  if (req.lintProfile !== null && !lintDoor.value)
    throw new Error("runCompileJob: lint has not loaded; await loadLint() first");
  const opts = compileOptionsFor(req);
  // The reader checks site keeps, terrain and roof window joins, once loaded (site-keeps.ts).
  const site = siteKeepsNow();
  const { svg, errors, diagnostics, pages, ast, scene, windowsUnchecked } = compile(
    req.source,
    opts,
    site,
    describeDoor.value?.captions,
    KEEP_MEASURES,
    SHEET_RENDERERS,
    adviceFor(req),
  );
  const ok = errors.length === 0;
  const world = worldOptionsFor(req);
  const describes = describeDoor.value;
  const whole = describes ? describeWhole(req, describes, site) : null;
  // Lint runs over the WHOLE plan, always (edit-mode.ts narrows the rows to the storey on screen).
  // After the compile above, so its `annotation-overlap` reads the Scene the compile drew
  // (`src/scene-memo.ts`) when the render has no theme and no a11y; otherwise it draws its own.
  const lintDiags =
    ok && req.lintProfile !== null
      ? lintDoor.value!(req.source, {
          profile: req.lintProfile,
          includeExpectationReason: true,
          noCache: true,
          ...world,
        } as LintOptions & {
          noCache?: boolean;
        })
      : null;
  const result: CompileResult = {
    svg,
    errors,
    diagnostics: diagnostics ?? [],
    whole,
    lint: lintDiags,
    hasImports: !!ast?.imports.length,
  };
  const drawn = drawnPages(pages);
  if (drawn) result.pages = drawn;
  if (scene?.sheet) result.onPaper = true;
  if (ok && scene?.sheet?.drawingFits) result.fittedSheet = true;
  if (ok && scene && ast) sourceRanges(result, req.lintProfile !== null, req.source, ast, scene, pages);
  if (!whole && !site) result.siteKeepsUnread = true;
  if (ok && !site && ast) {
    const terrain = terrainUnchecked(ast, site);
    const lot = !!(ast.site ?? ast.siteWithoutStreet)?.boundary && hasSiteKeep(ast.body);
    if (terrain || lot || windowsUnchecked)
      result.unchecked = { terrain, lot, ...(windowsUnchecked ? { windows: true } : {}) };
  }
  // After lint, which reads the Scene the first compile drew.
  if (ok && req.paths && describes) result.paths = drawPaths(req, describes, site);
  // The render's options change no diagnostic but a theme's (a theme's line weight is named in
  // one), so without a theme the render's own list is the gutter's, compiled once
  // (playground/test/compile-worker.test.ts proves it over the examples).
  if (req.lintProfile !== null)
    result.gutter = req.theme
      ? compile(
          req.source,
          { noCache: true, ...world },
          site,
          undefined,
          KEEP_MEASURES,
          SHEET_RENDERERS,
          adviceFor(req),
        ).diagnostics
      : result.diagnostics;
  if (ok && ast)
    result.knobPlan = {
      grid: ast.grid,
      body: ast.body.filter((s) => s.kind === "let" || s.kind === "assign"),
    } as PlanNode;
  return result;
}

/**
 * The Scene of the drawing a render drew (DXF and TXT downloads): its storey's, or the plan's.
 * On the page, on demand: a Scene is the one compile output no render sends across. It answers with the read and
 * the drawing's own source, not the Scene: the worker may have loaded what the page has not, so the press reads
 * through lib-world.ts `withPlan`, for that source and not the text being typed.
 */
export function sceneFor(
  req: Pick<CompileRequest, "source" | "theme" | "accessible" | "files">,
  level: number | null,
): { source: string; read: () => Scene | null } {
  const read = () => {
    const { scene, pages } = compile(
      req.source,
      compileOptionsFor(req),
      siteKeepsNow(),
      describeDoor.value?.captions,
      KEEP_MEASURES,
      SHEET_RENDERERS,
      EDIT_ADVICE,
    );
    const page = level === null ? undefined : pages?.find((p) => p.level === level);
    return (page ? page.scene : scene) ?? null;
  };
  return { source: req.source, read };
}

/**
 * The drawing's box on each storey of a plan on `paper` (card SR4c, the coordinator's ruling on
 * M2): the viewBox `compile(…, { drawingOnly: true })` gives it (owner ruling SR-D6's drawing,
 * dimensions and north arrow included), in the same units as the sheet. One more compile, made
 * only when a plan is opened (`CompileRequest.frame`) and after its drawing has been sent. Null
 * when that compile has errors (a budget among them): the page then keeps the whole sheet's fit.
 */
export function drawingFrames(
  req: Pick<CompileRequest, "source" | "theme" | "accessible" | "files">,
): DrawingFrame[] | null {
  const { annotate: _annotate, ...opts } = compileOptionsFor(req);
  const { svg, errors, pages } = compile(
    req.source,
    { ...opts, drawingOnly: true },
    siteKeepsNow(),
    undefined,
    KEEP_MEASURES,
    SHEET_RENDERERS,
    EDIT_ADVICE,
  );
  if (errors.length > 0 || !svg) return null;
  const viewBoxOf = (s: string) => /^<svg\b[^>]*\sviewBox="([^"]+)"/.exec(s)?.[1];
  const frames: DrawingFrame[] = [];
  for (const p of pages ?? [{ level: null, svg }]) {
    const viewBox = viewBoxOf(p.svg);
    if (viewBox) frames.push({ level: p.level, viewBox });
  }
  return frames.length > 0 ? frames : null;
}

/** This module's own URL: the worker is started from it. */
export const WORKER_URL = import.meta.url;

/** What the worker answers: the result, or why there is none (the page then compiles it). */
type Reply =
  | { seq: number; ok: true; result: CompileResult }
  | { seq: number; ok: false; error: string }
  | { seq: number; frames: DrawingFrame[] }
  | { seq: number; siteReady: true }
  | { seq: number; openingFailed: true; tools: boolean }
  /** What an earlier result of that request owed (`whole: null`), or why it does not come. */
  | { seq: number; facts: PlanFacts }
  | { seq: number; factsFailed: string };
/** What the worker is told: a render, or where `describe()` loads from, once the page has it. */
type Message = CompileRequest | { describeFrom: string };

/** An answered request whose result had no facts yet, and whether its plan compiled. */
interface Owed {
  req: CompileRequest;
  ok: boolean;
  /** Its `siteKeepsUnread`. */
  unread: boolean;
}
const owedOf = (req: CompileRequest, { errors, siteKeepsUnread }: CompileResult): Owed => ({
  req,
  ok: errors.length === 0,
  unread: siteKeepsUnread === true,
});

// ---- inside the worker ----
interface WorkerScope {
  addEventListener(type: "message", fn: (e: MessageEvent<Message>) => void): void;
  postMessage(message: Reply): void;
}
const scope = globalThis as unknown as { WorkerGlobalScope?: abstract new () => unknown };
if (typeof scope.WorkerGlobalScope === "function" && globalThis instanceof scope.WorkerGlobalScope) {
  const self = globalThis as unknown as WorkerScope;
  /** The newest request, and whether its answer left facts owed: an older one's are never sent. */
  let newest = 0;
  let owed: Owed | undefined;
  const text = (err: unknown) => String((err as { message?: string })?.message ?? err);
  /** Load `describe()`, then send what the newest answer still owes. */
  const settle = (url: string) => {
    const send = (reply: (mine: Owed) => Reply) => {
      const mine = owed;
      if (!mine || mine.req.seq !== newest) return;
      owed = undefined;
      try {
        self.postMessage(reply(mine));
      } catch (err) {
        self.postMessage({ seq: mine.req.seq, factsFailed: text(err) });
      }
    };
    loadDescribe(url).then(
      () => send(({ req, ok, unread }) => ({ seq: req.seq, facts: runFactsJob(req, ok, unread) })),
      (err: unknown) => send(({ req }) => ({ seq: req.seq, factsFailed: text(err) })),
    );
  };
  self.addEventListener("message", (e) => {
    if ("describeFrom" in e.data) {
      settle(e.data.describeFrom);
      return;
    }
    const req = e.data;
    const { seq } = req;
    newest = seq;
    owed = undefined;
    const fail = (err: unknown) =>
      self.postMessage(
        err === OPENING_FAILED
          ? { seq, openingFailed: true, tools: !!toolsNow() }
          : { seq, ok: false, error: text(err) },
      );
    const answer = () => {
      let result: CompileResult;
      try {
        result = runCompileJob(req);
      } catch (err) {
        fail(err);
        return;
      }
      try {
        self.postMessage({ seq, ok: true, result });
      } catch (err) {
        fail(err); // a result that would not clone: the page compiles this one itself
        return;
      }
      // A plan on `paper` being opened: its drawing's box, after its drawing (card SR4c). A failure
      // here sends nothing, and the page keeps the whole sheet's fit.
      if (req.frame && result.onPaper && result.errors.length === 0) {
        try {
          const frames = drawingFrames(req);
          if (frames) self.postMessage({ seq, frames });
        } catch {
          /* no frame: the whole sheet stays fitted */
        }
      }
      // Drawn before `describe()` was in: its facts follow, once the page has said where it is.
      if (result.whole === null && seq === newest) {
        owed = owedOf(req, result);
        if (req.describeUrl !== undefined) settle(req.describeUrl);
      }
    };
    // The editor's first request loads `lint` first (card 3.19b), and `describe()` with it; a source that
    // writes `keep site` loads its reader. A `lint` that does not load is a worker that cannot answer, so
    // the page compiles this request itself, as for any failure here.
    if (jobReady(req)) answer();
    else prepare(req, () => self.postMessage({ seq, siteReady: true })).then(answer, fail);
  });
}

// ---- on the page ----
export interface CompileClient {
  /**
   * The result of `req`, from the worker (or the page once the worker has failed); null when a
   * newer request has been made meanwhile (this one's reply is dropped, or it was never sent).
   * Rejects if the page cannot load required geometry or the job throws on the page. A worker failure falls back.
   */
  run(req: CompileRequest): Promise<CompileResult | null>;
  /**
   * The page has `describe()`'s chunk (describe-core.ts `DESCRIBE_URL`): whoever compiles loads it too, and
   * what the newest result owed (`whole: null`) comes to `onFacts`.
   */
  describeFrom(url: string): void;
  /** Where requests run: in the worker, or on the page (no worker, or it failed). */
  where(): "worker" | "page";
}

interface Pending {
  req: CompileRequest;
  resolve: (r: CompileResult | null) => void;
  reject: (err: unknown) => void;
}

/**
 * How long a request may be in the worker unanswered before the worker counts as stuck. Every
 * compile returns within its step and drawing budgets (well under a second for the corpus's
 * biggest plan), so this is far past any real one. The editor's first request also loads lint's
 * chunk in the worker first (card 3.19b), which the page has fetched with edit mode by then.
 */
export const WORKER_TIMEOUT_MS = 8_000;

/**
 * The library modules a request's source may import (card SR8.2, libs.ts `libFilesFor`): undefined,
 * synchronously, for a source that cannot import; else a promise of the map.
 */
export type FilesFor = (source: string) => Promise<Readonly<Record<string, string>>> | undefined;

/**
 * The page's side of the worker. `onFallback` is told, once, when requests start running on the
 * page instead (the worker could not be made, failed, or did not answer within `timeoutMs`).
 * `filesFor` gives the library modules a request's source may import (card SR8.2): the client
 * waits for them and attaches them to the request (`CompileRequest.files`, on the caller's own
 * object, so a later `sceneFor` of it compiles with them too) before it runs it; a source it
 * answers undefined for runs at once, as with no `filesFor`. A load that fails runs the request
 * without them (each import is then the core's `E_IMPORT_NOT_FOUND`).
 */
export function createCompileClient(
  onFallback: (why: unknown) => void = () => {},
  {
    timeoutMs = WORKER_TIMEOUT_MS,
    filesFor,
    openingsReady,
    toolsFor,
    toolsLeft,
    onOpeningReady,
    siteKeepsFor,
    siteKeepsWaitMs = SITE_KEEPS_WAIT_MS,
    onSiteReady,
    onFrames,
    onFacts,
  }: {
    timeoutMs?: number;
    filesFor?: FilesFor;
    /** Page-only dynamic import. Workers load its URL before running the job. */
    openingsReady?: typeof import("./openings-page.js").openingsReady;
    /** Where the keeps' measures, the tables and the edit checks load from (tools-page.ts `toolsFor`). */
    toolsFor?: typeof import("./tools-page.js").toolsFor;
    /** What that load has left of a wait, counted from its start (tools-page.ts `toolsLeft`). */
    toolsLeft?: typeof import("./tools-page.js").toolsLeft;
    /** A reader or a renderer that missed this request's wait is now available. */
    onOpeningReady?: (seq: number, source: string) => void;
    /**
     * Where the reader of `keep site …` loads from, for a source that writes one
     * (site-keeps-page.ts `siteKeepsUrlFor`): the client waits for it and attaches it to the request
     * (`CompileRequest.siteKeepsUrl`). A load that fails runs the request without it.
     */
    siteKeepsFor?: (source: string) => Promise<string> | string | undefined;
    /** How long a request waits for the reader, here and in its job together; a test shortens it. */
    siteKeepsWaitMs?: number;
    /** A site reader that missed this request's deadline is now available. */
    onSiteReady?: (seq: number) => void;
    /** A plan on `paper` opened with `CompileRequest.frame`: its drawing's box, by request (card SR4c). */
    onFrames?: (seq: number, frames: DrawingFrame[]) => void;
    /**
     * What a result with `whole: null` owed, by request: once, unless a newer request is made first;
     * null when it cannot come (`describe()` did not load, or failed).
     */
    onFacts?: (seq: number, facts: PlanFacts | null) => void;
  } = {},
): CompileClient {
  let worker: Worker | undefined;
  let broken = typeof Worker === "undefined";
  /** The newest request made. */
  let latest = 0;
  /** An editor's drawing had an error, and the reader that suggests a name has loaded: each later one takes it. */
  let suggesting = false;
  /** The request in the worker, and the one waiting for it to be free. */
  let inFlight: Pending | undefined;
  let queued: Pending | undefined;
  /** A single worker request can be retried on the page without retiring the worker. */
  let owed: (Owed & { page?: boolean }) | undefined;
  /** The watchdog on the request in the worker. */
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** Hand a result over, or null when a newer request has been made. */
  const land = (p: Pending, result: CompileResult) => {
    const stale = p.req.seq < latest;
    if (!stale && result.whole === null) owed = owedOf(p.req, result);
    p.resolve(stale ? null : result);
  };
  /** The facts `owed` waits for have come, or will not. */
  const factsIn = (seq: number, facts: PlanFacts | null, why?: unknown) => {
    if (owed?.req.seq !== seq || seq < latest) return;
    owed = undefined;
    if (!facts) console.warn("describe() did not run:", why);
    onFacts?.(seq, facts);
  };
  /** Compile the owed facts on the page (no worker, or it failed). */
  const oweOnPage = () => {
    const { describeUrl } = owed?.req ?? {};
    if (!owed || describeUrl === undefined) return;
    const { req, ok, unread } = owed;
    loadDescribe(describeUrl)
      .then(() => {
        if (owed?.req === req && req.seq === latest) factsIn(req.seq, runFactsJob(req, ok, unread));
      })
      .catch((err: unknown) => factsIn(req.seq, null, err));
  };

  // A job that throws on the page settles its promise anyway (rejected), so nothing waits for ever,
  // and so does a request from the editor whose `lint` would not load (card 3.19b).
  const onPage = (p: Pending, prepared = false) => {
    if (p.req.seq < latest) return p.resolve(null);
    if (!prepared && !jobReady(p.req)) {
      // Once: `prepare` resolves only when lint has loaded, so the job then runs; anything else
      // rejects the request (the page shows the render failed), never a second load from here.
      prepare(p.req).then(() => onPage(p, true), p.reject);
      return;
    }
    let result: CompileResult;
    try {
      result = runCompileJob(p.req);
    } catch (err) {
      p.reject(err);
      return;
    }
    land(p, result);
    if (owed?.req === p.req) {
      owed.page = true;
      oweOnPage();
    }
    // As the worker does: the drawing's box after the drawing, in a task of its own (card SR4c).
    const { req } = p;
    if (onFrames && req.frame && result.onPaper && result.errors.length === 0)
      setTimeout(() => {
        let frames: DrawingFrame[] | null = null;
        try {
          frames = drawingFrames(req);
        } catch {
          /* no frame: the whole sheet stays fitted */
        }
        if (frames) onFrames(req.seq, frames);
      }, 0);
  };

  function fallBack(why: unknown) {
    clearTimeout(timer);
    timer = undefined;
    if (!broken) {
      broken = true;
      worker?.terminate();
      worker = undefined;
      console.warn("The compiler worker did not run; compiling on the page instead:", why);
      onFallback(why);
    }
    const waiting = [inFlight, queued];
    inFlight = queued = undefined;
    for (const p of waiting) if (p) onPage(p);
    // The worker went with a drawing's facts still owed: the page works them out.
    if (owed && owed.req.seq === latest) oweOnPage();
  }

  function send(p: Pending) {
    inFlight = p;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (inFlight === p) fallBack(`the worker did not answer within ${timeoutMs} ms`);
    }, timeoutMs);
    try {
      worker!.postMessage(p.req);
    } catch (err) {
      fallBack(err);
    }
  }

  function ensureWorker(): boolean {
    if (broken) return false;
    if (worker) return true;
    try {
      worker = new Worker(WORKER_URL, { type: "module", name: "archlang-compiler" });
    } catch (err) {
      fallBack(err);
      return false;
    }
    worker.addEventListener("message", (e: MessageEvent<Reply>) => {
      const reply = e.data;
      // A drawing's box, sent after its render's reply (card SR4c): the page decides what to do with it.
      if ("frames" in reply) {
        onFrames?.(reply.seq, reply.frames);
        return;
      }
      if ("siteReady" in reply) return onSiteReady?.(reply.seq);
      if ("facts" in reply) return factsIn(reply.seq, reply.facts);
      if ("factsFailed" in reply) return factsIn(reply.seq, null, reply.factsFailed);
      const done = inFlight;
      if (!done || done.req.seq !== reply.seq) return;
      clearTimeout(timer);
      timer = undefined;
      if ("openingFailed" in reply) {
        // When the worker could not load the URL, use the prepared page.
        // Without a URL, withOpenings handles the same miss as onPage.
        inFlight = undefined;
        if (done.req.openingUrl || (done.req.toolsUrl && !reply.tools)) onPage(done);
        else if (done.req.seq < latest) done.resolve(null);
        else done.reject(OPENING_FAILED);
      } else {
        if (!reply.ok) {
          fallBack(reply.error);
          return;
        }
        inFlight = undefined;
        land(done, reply.result);
      }
      const next = queued;
      queued = undefined;
      if (next) send(next);
    });
    // A load that failed (a blocked or missing script, a module that threw) or a reply that
    // would not deserialise.
    worker.addEventListener("error", (e) => {
      e.preventDefault();
      fallBack(e.message || "the worker failed to load");
    });
    worker.addEventListener("messageerror", () => fallBack("a reply did not deserialise"));
    return true;
  }

  const dispatch = (req: CompileRequest): Promise<CompileResult | null> =>
    new Promise((resolve, reject) => {
      const p: Pending = { req, resolve, reject };
      if (!ensureWorker()) {
        onPage(p);
        return;
      }
      if (inFlight) {
        queued?.resolve(null); // replaced by a newer request before it was sent
        queued = p;
      } else send(p);
    });

  /**
   * Run `req` once what its words ask for has loaded, both loads at once. A compile that still meets a
   * stand-in (`OPENING_FAILED`) is run again, once, with `force`: whatever was not asked for is loaded first.
   */
  function withOpenings(req: CompileRequest, force = false): Promise<CompileResult | null> {
    const suggests = req.lintProfile !== null;
    const late = () => onOpeningReady?.(req.seq, req.source);
    const reader = openingsReady?.(req.source, req.files, force || (suggesting && suggests));
    const tools = req.toolsUrl === undefined ? toolsFor?.(req.source, force) : undefined;
    if (!reader && !tools && force) return Promise.reject(OPENING_FAILED);
    const unasked = (openingsReady && !reader && !req.openingUrl) || (toolsFor && !tools && !req.toolsUrl);
    const go = (opening?: string, toolsUrl?: string) => {
      if (req.seq < latest) return Promise.resolve(null);
      // A label may have caused preflight. Only a replay already knows
      // that the compiler cannot draw without the reader.
      if (!opening && !toolsUrl && force) return Promise.reject(OPENING_FAILED);
      if (opening) req.openingUrl = opening;
      if (toolsUrl) req.toolsUrl = toolsUrl;
      const drawn =
        force || !unasked
          ? dispatch(req)
          : withOpeningRetry(
              () => dispatch(req),
              () => (req.seq < latest ? Promise.resolve(null) : withOpenings(req, true)),
            );
      return suggests && !suggesting && !req.openingUrl ? drawn.then(suggestFor) : drawn;
    };
    // The editor shows what an error suggests, which loads with the opening reader (RM9.793). The drawing never
    // waits for that: the first error asks for the reader, and the plan is drawn again once it is in.
    const suggestFor = (result: CompileResult | null) => {
      // A replay may have brought the reader in meanwhile: these errors have their suggestions.
      const load = result?.errors.length && !req.openingUrl ? openingsReady?.(req.source, req.files, true) : undefined;
      if (load)
        void Promise.resolve(load).then(
          () => {
            suggesting = true;
            late();
          },
          () => {}, // The next error asks again.
        );
      return result;
    };
    const now = (load: typeof reader) => (typeof load === "string" ? load : undefined);
    if (now(reader) === reader && now(tools) === tools) return go(now(reader), now(tools));
    const wait = (load: typeof reader, ms?: number) =>
      load instanceof Promise ? waitForReader(load, ms, late) : Promise.resolve(load);
    const opening = wait(reader);
    const toolsIn = wait(tools, toolsLeft?.(SITE_KEEPS_WAIT_MS));
    const both = () => Promise.all([opening, toolsIn]).then(([o, t]) => go(o, t));
    if (!force || !(reader instanceof Promise && tools instanceof Promise)) return both();
    // A replay does not say which of the two it missed, and it is almost always the tools: it goes as soon as
    // they are in, and waits for a late reader only if that was not enough.
    let settled = false;
    void opening.then(() => (settled = true));
    return toolsIn.then((url) => (url && !settled ? withOpeningRetry(() => go(undefined, url), both) : both()));
  }

  return {
    run(req) {
      latest = Math.max(latest, req.seq);
      owed = undefined; // an older drawing's facts are nobody's now
      const files = req.files === undefined ? filesFor?.(req.source) : undefined;
      const keeps = req.siteKeepsUrl === undefined ? siteKeepsFor?.(req.source) : undefined;
      if (typeof keeps === "string") req.siteKeepsUrl = keeps;
      const until = performance.now() + siteKeepsWaitMs;
      const reader = typeof keeps === "string" ? undefined : keeps;
      if (!files && !reader) return withOpenings(req);
      const attached = (loaded: Readonly<Record<string, string>> | undefined, url: string | undefined) => {
        if (req.seq < latest) return null; // a newer request was made while the modules loaded
        if (loaded) req.files = loaded;
        if (url !== undefined) req.siteKeepsUrl = url;
        // One wait for the two loads: the job has what this one left.
        if (req.siteKeepsUrl !== undefined) req.siteKeepsWaitMs = Math.max(0, until - performance.now());
        return withOpenings(req);
      };
      // Each load settles on its own: one that fails leaves its part of the request unset.
      // The reader's is waited for no longer than `siteKeepsWaitMs`: the drawing is not held back.
      return Promise.all([
        files?.catch(() => undefined),
        reader && waitForReader(reader, siteKeepsWaitMs, () => onSiteReady?.(req.seq)),
      ]).then(([loaded, url]) => attached(loaded, url));
    },
    describeFrom(url) {
      if (owed) owed.req.describeUrl = url;
      if (broken || owed?.page) oweOnPage();
      else worker?.postMessage({ describeFrom: url } satisfies Message);
    },
    where: () => (broken ? "page" : "worker"),
  };
}
