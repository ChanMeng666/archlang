/**
 * A build entry, not a package export (backlog U.18), the playground's sixth (after
 * `src/compile-path.ts`, `src/describe-path.ts`, `src/first-use-path.ts`, `src/actions-path.ts` and
 * `src/lint-path.ts`): the vector PDF exporter, which the playground runs only for a PDF download
 * (`playground/src/pdf-export.ts`, the door `playground/src/actions.ts` imports dynamically).
 * Imported from its declaring module, never through `index.ts`.
 *
 * As an entry of its own it gives the exporter and the font planning a chunk apart from the rest
 * of the core, so edit mode, the takeoff and the 3D preview, which share that rest, load none of
 * it. `dist/pdf-path.js` itself holds no code and is left out of the npm tarball (`files` in
 * package.json). Nothing changes for a consumer of `dist/index.js`, which exports the same value
 * from the same code.
 */
export { pdfPictureSvg, toPdf } from "./export/pdf.js";
