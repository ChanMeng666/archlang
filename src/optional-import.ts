/**
 * Load the optional packages, which may not be installed.
 *
 * A bundler resolves an `import()` whose name is a plain string, whatever its ignore comments say:
 * Vite refuses the page when the package is absent. A cast (`"pdfkit" as string`) hides nothing,
 * since the build drops it. So each name is a constant here, and no `import()` in the built files
 * holds one. `webpackIgnore` leaves the call alone in webpack, `@vite-ignore` silences Vite's
 * warning about a name it cannot read. `test/optional-import-bundlers.test.ts` holds the built form.
 */
import { echoName } from "./element-name.js";

const PDFKIT = "pdfkit";
const RESVG = "@resvg/resvg-js";
const CLIPPER = "clipper2-wasm";

/**
 * The error of an export whose package did not load. Only Node's own "no such package" asks for an install. In a web
 * page or a Worker the import fails though the package is installed, and under Node a broken install does too: there
 * the message gives the loader's own words, and what each case means, since nothing here tells them apart (RM9.1068).
 */
export function optionalDepError(format: "PDF" | "PNG", cause: unknown): Error {
  const name = format === "PDF" ? PDFKIT : RESVG;
  const e = cause as { code?: unknown; message?: unknown } | undefined;
  const said = typeof e?.message === "string" ? e.message : String(cause);
  if (e?.code === "ERR_MODULE_NOT_FOUND" && said.includes(`'${name}'`))
    return new Error(`${format} export needs the optional dependency '${name}'. Install it: npm install ${name}`);
  return new Error(
    `${format} export could not load its optional dependency '${name}' here (${echoName(said, 300)}). The export runs in Node.js, not in a web page or a Worker. Under Node.js, the installed package is incomplete or does not fit this system.`,
  );
}

export const importPdfkit = (): Promise<any> => import(/* webpackIgnore: true */ /* @vite-ignore */ PDFKIT);
export const importResvg = (): Promise<any> => import(/* webpackIgnore: true */ /* @vite-ignore */ RESVG);
export const importClipper = (): Promise<any> => import(/* webpackIgnore: true */ /* @vite-ignore */ CLIPPER);
