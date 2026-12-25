/**
 * Download PDF's door (backlog U.18): the vector PDF the CLI writes, drawn here in the browser.
 * actions.ts reaches this module through one dynamic import on the first PDF download, so nothing
 * in it is on a visit's path: pdfkit's browser build (the `pdfkit` chunk, playground/vite.config.js),
 * the core's exporter and the bundled face, fetched as an asset. The Scene never leaves the page.
 *
 * The face is the one the CLI embeds, so the two files letter alike. The optional CJK face is an
 * 11 MB file the CLI reads from disk; here a character Roboto lacks is drawn as an empty box.
 */
import type { Scene } from "archlang";
import { toPdf } from "archlang/pdf-path";
import PDFDocument from "pdfkit";
import fontUrl from "../../assets/fonts/Roboto-Regular.ttf?url";

let face: Promise<Uint8Array> | undefined;
const bundledFace = (): Promise<Uint8Array> => {
  face ??= fetch(fontUrl).then(async (r) => {
    if (!r.ok) throw new Error(`the PDF's font could not be fetched (HTTP ${r.status})`);
    return new Uint8Array(await r.arrayBuffer());
  });
  // A failed fetch is not kept: the next press tries again.
  face.catch(() => {
    face = undefined;
  });
  return face;
};

/** The Scene as a vector PDF, at its paper size when the plan has a sheet. */
export async function vectorPdf(scene: Scene): Promise<Uint8Array> {
  return toPdf(scene, { host: { PDFDocument, font: await bundledFace() } });
}
