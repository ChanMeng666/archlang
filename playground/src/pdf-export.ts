/**
 * Download PDF's door (backlog U.18): the vector PDF the CLI writes, drawn here in the browser.
 * actions.ts reaches this module through one dynamic import on the first PDF download, so nothing
 * in it is on a visit's path: pdfkit's browser build (the `pdfkit` chunk, playground/vite.config.js),
 * the core's exporter and the bundled face, fetched as an asset. The Scene never leaves the page.
 *
 * The face is the one the CLI embeds, so the two files letter alike. The optional CJK face is an
 * 11 MB file the CLI reads from disk and this page does not carry. A drawing with a character Roboto
 * lacks is therefore not saved as that file, whose text would be empty boxes: `planPdf` returns a
 * picture of it (`picturePdf`), lettered by the browser's fonts, with the note the status shows.
 */
import type { Scene } from "archlang";
import { pdfPictureSvg, toPdf } from "archlang/pdf-path";
import PDFDocument from "pdfkit";
import { PDF_PICTURE_NOTE, paperSizeMm, picturePageSize } from "./picture-pdf.js";
import { svgToCanvas } from "./raster-export.js";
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

/** A vector PDF, and how many warnings said a character has no glyph in the face (drawn as an empty box). */
export interface VectorPdf {
  bytes: Uint8Array;
  undrawn: number;
  note?: string;
  /** What the warnings say of colours and wall patterns the vector file could not take. A picture of the drawing has them. */
  greyed?: string;
}

/** The Scene as a vector PDF, at its paper size when the plan has a sheet. */
export async function vectorPdf(scene: Scene): Promise<VectorPdf> {
  let undrawn = 0;
  let note: string | undefined;
  let greyed: string | undefined;
  const bytes = await toPdf(scene, {
    host: { PDFDocument, font: await bundledFace() },
    onDiagnostic: (d) => {
      // Let the download action display the refusal. Rasterising cannot fix the page size.
      if (d.severity === "error") throw new Error(`${d.code}: ${d.message}`);
      if (d.code === "W_PDF_SCALE_REDUCED") note = d.message;
      else if (d.code === "W_PDF_COLOR_UNSUPPORTED" || d.code === "W_PDF_PATTERN_DENSE")
        greyed = greyed ? `${greyed} ${d.message}` : d.message;
      else undrawn++;
    },
  });
  return { bytes, undrawn, note, greyed };
}

/** What `picturePdf` uses of pdfkit's document. */
interface PictureDoc {
  on(event: "data", fn: (chunk: Uint8Array) => void): void;
  on(event: "end", fn: () => void): void;
  on(event: "error", fn: (err: Error) => void): void;
  image(src: string, x: number, y: number, size: { width: number; height: number }): void;
  end(): void;
}

/**
 * One page that is a picture of the drawing: the way out for text the bundled face cannot draw,
 * which the browser's own fonts can ({@link planPdf}). `png` is a `data:` URL; the page is `width` by
 * `height` points.
 */
export function picturePdf(png: string, width: number, height: number): Promise<Uint8Array> {
  const Doc = PDFDocument as new (opts: object) => PictureDoc;
  // As the vector file: no clock in the bytes, and no standard font (the browser build has none).
  const doc = new Doc({ size: [width, height], margin: 0, font: null, info: { CreationDate: new Date(0) } });
  const chunks: Uint8Array[] = [];
  return new Promise<Uint8Array>((resolve, reject) => {
    doc.on("data", (c) => chunks.push(c));
    doc.on("error", reject);
    doc.on("end", () => {
      const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
      let at = 0;
      for (const c of chunks) {
        out.set(c, at);
        at += c.length;
      }
      resolve(out);
    });
    doc.image(png, 0, 0, { width, height });
    doc.end();
  });
}

/** The PDF to save for the drawing on screen: `scene`, and `svg`, the same drawing's clean SVG. */
export async function planPdf(scene: Scene, svg: string): Promise<{ bytes: Uint8Array; note?: string }> {
  const { bytes, undrawn, note, greyed } = await vectorPdf(scene);
  if (undrawn === 0) return { bytes, note: [note, greyed].filter(Boolean).join(" ") || undefined };
  // The page carries one face, and some of this text is not in it (a CJK label). Vector, it would be
  // empty boxes: save a picture instead, lettered by the browser's fonts.
  const canvas = await svgToCanvas(pdfPictureSvg(scene, svg));
  const page = picturePageSize(paperSizeMm(svg), canvas);
  return {
    bytes: await picturePdf(canvas.toDataURL("image/png"), page.width, page.height),
    note: note ? `${note} ${PDF_PICTURE_NOTE}` : PDF_PICTURE_NOTE,
  };
}
