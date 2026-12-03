/**
 * The playground's `World` (card SR8.2): what an `import` in a plan opened here resolves to.
 *
 * The rule, the same for a bundled example, a plan typed in the editor, a `#z=`/`#src=` link and a
 * short link: an `import` reads only the library modules the playground bundles, every
 * `examples/showcase/lib/*.arch` keyed `lib/<file>.arch` (bundled-libs.ts), the path the showcase
 * plans import them by. The core canonicalizes the path against the plan first (`./lib/x.arch` is
 * `lib/x.arch`), and the World answers it from that fixed map and nothing else: no network fetch, no
 * file system, no storage. Any other path is the core's own `E_IMPORT_NOT_FOUND`, as with no World.
 * So a source compiles to the same drawing on every visit of the same build, and a shared link that
 * imports `lib/bathrooms.arch` draws the playground's bundled `lib/bathrooms.arch`, whatever file
 * of that name its author had (`arch link` compiles links against the same files: src/cli/link.ts).
 *
 * The map loads lazily, once, the first time a source that may import compiles (`libFilesFor`): it
 * is a chunk of its own, never in a startup chunk or an example source. A source that never says
 * `import` cannot read a module, so it compiles with no World at all, exactly as before this card.
 *
 * This module has no runtime import: examples.ts re-exports `libFilesFor` for main.ts (which hands
 * it to the compile client), and the World itself is built where the compiler is (`worldFor` in
 * lib-world.ts; the compile worker from `CompileRequest.files`).
 */

/** The bundled library modules: `lib/<file>.arch` → source. */
export type LibFiles = Readonly<Record<string, string>>;

/**
 * Whether `source` may read a module: it holds the word `import`. Every `import` statement does,
 * so a source without it compiles the same with or without a World; one where the word is only in
 * a comment or a label loads the map for nothing and draws the same either way.
 */
export const mayImport = (source: string): boolean => /\bimport\b/.test(source);

let loaded: LibFiles | undefined;
let loading: Promise<LibFiles> | undefined;

/**
 * The bundled library modules for compiling `source`: undefined (synchronously, no promise) for a
 * source that cannot import, else a promise of the map, loaded once. A failed load is forgotten,
 * so the next call asks again; the caller compiles without the map meanwhile, and the core then
 * reports each import as `E_IMPORT_NOT_FOUND`.
 */
export function libFilesFor(source: string): Promise<LibFiles> | undefined {
  if (!mayImport(source)) return undefined;
  if (loaded) return Promise.resolve(loaded);
  loading ??= import("./bundled-libs.js").then(
    (m) => (loaded = m.BUNDLED_LIBS),
    (err: unknown) => {
      loading = undefined;
      throw err;
    },
  );
  return loading;
}

/**
 * The map for `source` if it may import and the map has loaded, else undefined: for the page's
 * synchronous compiles (the header actions, the panels, the 3D preview), which all compile the
 * plan a render has drawn, and every render of a source that may import waited for the map.
 */
export const libFilesNow = (source: string): LibFiles | undefined => (mayImport(source) ? loaded : undefined);
