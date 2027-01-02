/**
 * Public types for the ArchLang compiler.
 *
 * The compiler never throws on user-source errors; it returns them in
 * {@link CompileResult.errors}. Exceptions only escape on internal bugs.
 */

export type { Span, Severity, Diagnostic, RelatedSpan } from "./diagnostics.js";
export type { Theme } from "./theme.js";

export interface CompileError {
  /** Human-readable message. */
  message: string;
  /** 1-based source line, when known. */
  line?: number;
  /** 1-based source column, when known. */
  col?: number;
  /** Imported module containing this position. Omitted for the entry source. */
  file?: string;
}

export type CompileWarning = CompileError;

/**
 * Fine control over {@link CompileOptions.accessible}. Passing `true` is exactly
 * `{ idPrefix: "arch" }` — the historical, fixed ids.
 */
export interface AccessibleOptions {
  /**
   * Prefix for the `<title>`/`<desc>` element ids, which are emitted as
   * `<prefix>-title` and `<prefix>-desc` and referenced by `aria-labelledby`, and for the
   * hatch knock-out mask ids. Defaults to `"arch"`. Layer and hatch pattern ids take no
   * prefix, so drawings on one page still share those.
   *
   * An id may not contain whitespace (it would split the `aria-labelledby` token list
   * and point at nothing), so the prefix is reduced to `[A-Za-z0-9_-]`, then to its
   * first 64 characters, and an empty result falls back to `"arch"`. Two prefixes that
   * differ only in dropped characters (`平面图-1`, `立面图-1`) are therefore the same prefix — a deterministic sanitisation, never a rejection:
   * `accessible` is a rendering option and must not be able to fail a compile.
   */
  idPrefix?: string;
}

export interface CompileOptions {
  /**
   * Width attribute (in px) for the produced `<svg>`. Height is derived from
   * the drawing's aspect ratio. Omit to emit a viewBox-only, fluid SVG.
   */
  width?: number;
  /** Bypass the internal memoization cache (mostly for benchmarks/tests). */
  noCache?: boolean;
  /**
   * When set, tag each drawn primitive that carries a source span with a
   * `data-span="start:end"` attribute (a half-open range in UTF-16 code units in the
   * originating source file, which can be an imported module). This is an
   * **opt-in editor affordance** — it lets a tool map a clicked SVG element back
   * to the source that produced it. Default output is unaffected (byte-identical)
   * so shipped SVGs stay clean; see ADR 0007.
   */
  annotate?: boolean;
  /**
   * Opt-in overlays drawn on top of the plan (on the `annotations`
   * layer, after all existing nodes). `"circulation"` — the
   * entrance→room walks, bottleneck markers and key routes from the circulation
   * model (ADR 0008). `"headroom"` — the clear-height lines under a declared roof lining
   * (owner ruling RM-D188): on each storey's page, a thin short-dashed line where the clear
   * height crosses 1.00 m and 2.00 m, labelled with it, on the CAD layer `A-CLNG-HGHT`; the lines
   * `describe(src, { facts: ["headroom"] })` reports (the solid 0.00 m line where the roof of a storey below
   * meets a floor among them), with the ridge of a `ridge x|y` roof on `A-ROOF`, and nothing else on the page moves. `"woflv"` — a
   * separate "WoFlV AREAS" table at the end of each storey's table row (RM-D250, delegated by the owner): per room the
   * floor from 2 m, 1–2 m and under 1 m and the area WoFlV §4 counts, with the totals, as
   * `describe(src, { facts: ["woflv"] })` reports them, on the CAD layer `A-AREA-WOFL`; the room schedule
   * and every other table stay as they are, and only the page grows to hold it.
   * Unknown names are ignored, with a `W_COMPILE_OPTION` warning. Default output is **byte-identical**
   * (no overlay), so shipped SVGs stay clean; folded into the compile cache key.
   * `describe()` and `lint()` never learn either.
   */
  overlays?: readonly ("circulation" | "headroom" | "woflv")[];
  /**
   * Draw the plan without its sheet furniture: no paper sheet (border and page), no title block,
   * no room or opening schedule, no legend, no notes table and no area-basis note. What is left is the drawing itself (walls,
   * rooms, openings, fixtures, labels, dimensions, opening tags, the scale bar and the north arrow)
   * on the page a plan without `paper` gets: the drawing and its margins. Sizes stay the plan's own,
   * so a plan on `paper` keeps its sheet's text and pen sizes: the same drawing, without the sheet
   * round it. For a picture of the plan shown beside something else (the 3D preview's plan image).
   * **Opt-in**: when absent or `false`, every byte is what it was before the option existed; folded
   * into the compile cache key, and a Scene drawn with it is never shared with `lint()`.
   * `describe()` and `lint()` take no such option.
   */
  drawingOnly?: boolean;
  /**
   * Draw each piece of furniture as its plain box instead of its symbol: the rectangle (or the written
   * `polygon`) at its size, place and turn, with its `label` when it has one that fits, as a word the
   * catalogue does not know is drawn. For a program that draws its own symbols over the plan. What is
   * above the cut plane is a dashed outline, and a rug and a piece whose symbol leaves
   * much of its rectangle uncovered (a pergola, a bike rack, an L-sofa) are outlines: none has a fill, so
   * none hides what it overlaps. An island's stools are boxes too; `legend all` lists no furniture. A rectangle's first two
   * points are the ends of its back. SVG, DXF and PDF follow, since it changes the Scene.
   * **Opt-in**: when absent or `false`, every byte is what it was before the option existed; folded
   * into the compile cache key, and a Scene drawn with it is never shared with `lint()`.
   * `describe()` and `lint()` take no such option.
   */
  plainFurniture?: boolean;
  /**
   * What to render when the plan has fatal errors. Default (unset): `svg` is
   * left `""` — the historical, byte-identical behavior. `"svg"` opts in to a
   * self-describing **error card** SVG (the card `renderErrorSvg` draws) listing every
   * diagnostic (severity, code, line:col, message, fix), so an agent loop or an
   * embed always has visual feedback instead of a blank. This only affects the
   * error path: `errors`/`warnings`/`diagnostics`/`ok` semantics are unchanged,
   * and a plan with **no** errors renders byte-identically regardless.
   */
  onError?: "svg";
  /**
   * Emit accessibility metadata into the `<svg>` (borrowing Mermaid's lesson): a
   * `<title>` (the plan name), a `<desc>` (the deterministic `describe()` caption, its ids said in words),
   * `role="img"`, and `aria-labelledby` wiring them so assistive tech — and machine
   * consumers — get a self-describing drawing. **Opt-in and purely additive**:
   * default output is byte-identical (no `<title>`/`<desc>`/`role`), so shipped SVGs
   * stay clean; folded into the compile cache key. Only affects the SVG backend.
   *
   * Pass an **object** to control the `<title>`/`<desc>` element ids, which are
   * otherwise the fixed strings `arch-title`/`arch-desc`. Two accessible plans inlined
   * in one HTML document would then share both ids and every `aria-labelledby` would
   * resolve to the FIRST drawing's title — so an embedder that shows more than one plan
   * at a time passes a per-drawing {@link AccessibleOptions.idPrefix}. `true` is exactly
   * `{ idPrefix: "arch" }`, so nothing that already passes a boolean moves a byte.
   *
   * Together with {@link CompileOptions.annotate} it also stamps each element's primary
   * shape as a control (`role="button"`, `tabindex="-1"`, `aria-label`) and hides the
   * drawn labels from assistive tech — see `docs/language-reference.md`, "Keyboard and
   * screen-reader operability".
   */
  accessible?: boolean | AccessibleOptions;
  /**
   * Render an **illustrative axonometric** of the plan instead of the plan:
   * extruded walls with their door and window openings cut, floor plates, storeys
   * stacked. `"iso"` is a true isometric; `"axon"` is the 30°/60° plan oblique. See
   * `src/view/` and `docs/axonometric.md`.
   *
   * **Opt-in and total**: when set, `svg` and `scene` carry the view and nothing else —
   * there is no side-by-side. When absent, every byte of every surface is what it was
   * before this option existed, which `test/iso-byte-identity.test.ts` pins over every
   * shipped example. Folded into the compile cache key.
   *
   * It is a **picture, not a measurement**. `describe()` and `lint()` take no view
   * option and never learn it exists; nothing derived from the view is reported
   * anywhere. A multi-storey plan renders as ONE drawing of the whole building rather
   * than one page per storey, so `pages` is absent.
   *
   * @deprecated illustrative only; removed in 2.0 — ArchLang draws plans. See ADR 0021.
   */
  view?: import("./view/camera.js").ViewName;
  /**
   * Theme overrides applied on top of the plan's `theme { … }` directive and
   * the built-in defaults (these win). Any subset of keys may be supplied.
   * A `lineWeight` passed here (or by a theme in {@link themes} the plan selects) is held to
   * the same drawn-pen rule as the source's: past it, `compile()` reports `E_OUT_OF_RANGE`
   * at the plan header (the value has no source span), once per plan, and draws nothing.
   * `describe()` and `lint()` take no theme and are unaffected.
   */
  theme?: Partial<import("./theme.js").Theme>;
  /**
   * Third-party element definitions, merged into a **per-call** registry (no
   * global mutation → cache-safe). Each must be a valid `ElementDef`; pass them
   * through `registerElement` for validation. Anything else in the array is an `E_PLUGIN_SHAPE`
   * error at source offset 0 once the plan needs it (a word nobody defines, or a part the entry lacks);
   * `null`, an entry that cannot be read, and for `compile()` no array, are one whatever the plan says. Plugin identity is folded into the
   * compile cache key, so reusing the same array hits cache and a different
   * plugin set never bleeds across compiles.
   */
  plugins?: import("./registry.js").ElementDef[];
  /**
   * Per-call polygon-geometry backend (angled-wall joinery). Overrides the
   * module-global `setGeometryBackend()` for this compile only.
   */
  backend?: import("./geometry/backend.js").GeometryBackend | null;
  /** Named hatch materials available to this compile, selectable via `material <name>`. */
  hatches?: import("./registry.js").HatchPlugin[];
  /** Named themes available to this compile, selectable via `theme <name> { … }`. */
  themes?: import("./registry.js").ThemePlugin[];
  /**
   * Environment seam: resolves `import` paths and supplies `now`. Defaults to a
   * no-op World (nothing readable, no clock), so an import-free plan compiles
   * byte-identically with or without one. Node builds a real-fs World; the
   * browser/tests pass a virtual map. See {@link import("./world.js").World}.
   */
  world?: import("./world.js").World;
}

/**
 * One rendered **page** of a multi-storey plan (`level <n> { … }`) — a storey is a
 * drawing, so a two-level house compiles to two complete sheets.
 *
 * Pages come back sorted ascending by {@link level}, so `pages[0]` is the lowest storey —
 * and it is exactly what {@link CompileResult.svg}/`scene` carry, so a consumer that knows
 * nothing about levels still gets a valid drawing (page 1) instead of nothing.
 */
export interface CompilePage {
  /** The authored storey number (integer; 0/negative legal). */
  level: number;
  /** The storey's name (`level 1 "Ground floor"`), when the source gave one. */
  name?: string;
  /** This storey's rendered SVG document. */
  svg: string;
  /** This storey's backend-neutral Scene — feed it to `toDxf`/`toPdf`/`renderPng`/
   *  `renderAscii` to export the page in another format. */
  scene: import("./scene.js").Scene;
}

export interface CompileResult {
  /**
   * The rendered SVG document, or `""` when there were fatal errors. For a multi-storey
   * plan this is the FIRST page — the lowest `level` — i.e. `pages[0].svg`.
   */
  svg: string;
  /** Fatal problems. When non-empty, `svg` is `""`. Derived from {@link diagnostics}. */
  errors: CompileError[];
  /** Non-fatal advisories (e.g. a door not lying on any wall). Derived from {@link diagnostics}. */
  warnings: CompileWarning[];
  /**
   * All problems from every stage, with spans in UTF-16 code units and optional codes/hints.
   * `errors`/`warnings` are projections of this list; use it for rich, framed output.
   */
  diagnostics: import("./diagnostics.js").Diagnostic[];
  /** The validated AST, present whenever parsing succeeded. */
  ast?: import("./ast.js").PlanNode;
  /**
   * The backend-neutral Scene IR (positioned drawing primitives), present
   * whenever rendering succeeded (i.e. no fatal errors). Feed it to alternate
   * backends: `toDxf(scene)`, `toPdf(scene)`. For a multi-storey plan this is the FIRST
   * page's scene (`pages[0].scene`).
   */
  scene?: import("./scene.js").Scene;
  /**
   * One entry per **storey**, ascending by level — present **only** when the plan declares
   * `level` blocks and rendering succeeded. A single-storey plan has no `pages` key at all,
   * so every existing result shape is unchanged (append-only).
   *
   * `svg`/`scene`/`ast` above describe `pages[0]` (the lowest storey, "page 1"); read
   * `pages` to write the whole set. `diagnostics` aggregates every storey's problems, each
   * tagged with {@link import("./diagnostics.js").Diagnostic.level}.
   */
  pages?: CompilePage[];
}
