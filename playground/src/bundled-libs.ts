/**
 * The library modules the bundled examples `import` (card SR8.2): every
 * `examples/showcase/lib/*.arch`, read from the directory (never a hand list), keyed by the path
 * those examples import it by, `lib/<file>.arch` (`examples/showcase/kit-of-parts.arch`:
 * `import "lib/bathrooms.arch": bathroom, ensuite`).
 *
 * A chunk of its own, which libs.ts loads by a dynamic import the first time a source that may
 * import is compiled: no startup chunk and no example source carries these bytes, and a visit
 * that never opens such a plan never downloads them. The page builds its `World` over this map
 * (libs.ts `worldFor`; the compile worker from `CompileRequest.files`).
 */
const FILES = import.meta.glob<string>("../../examples/showcase/lib/*.arch", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** `lib/<file>.arch` → its source, in path order. */
export const BUNDLED_LIBS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.keys(FILES)
    .sort()
    .map((path) => [`lib/${path.slice(path.lastIndexOf("/") + 1)}`, FILES[path]!]),
);
