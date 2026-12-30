/**
 * Load the optional packages, which may not be installed.
 *
 * A bundler resolves an `import()` whose name is a plain string, whatever its ignore comments say:
 * Vite refuses the page when the package is absent. A cast (`"pdfkit" as string`) hides nothing,
 * since the build drops it. So each name is a constant here, and no `import()` in the built files
 * holds one. `webpackIgnore` leaves the call alone in webpack, `@vite-ignore` silences Vite's
 * warning about a name it cannot read. `test/optional-import-bundlers.test.ts` holds the built form.
 */
const PDFKIT = "pdfkit";
const RESVG = "@resvg/resvg-js";
const CLIPPER = "clipper2-wasm";

export const importPdfkit = (): Promise<any> => import(/* webpackIgnore: true */ /* @vite-ignore */ PDFKIT);
export const importResvg = (): Promise<any> => import(/* webpackIgnore: true */ /* @vite-ignore */ RESVG);
export const importClipper = (): Promise<any> => import(/* webpackIgnore: true */ /* @vite-ignore */ CLIPPER);
