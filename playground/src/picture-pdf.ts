/**
 * What Download PDF needs to save a picture instead of the vector page: the page's size and the note
 * that says so. Pure, and apart from raster-export.ts, which the first use's path carries, and from
 * pdf-export.ts, which loads pdfkit: only the PDF press reads it.
 */

/**
 * The sheet a plan with a `paper` statement declares, in mm, read from the root `<svg>`'s
 * `width`/`height`. `null` for a plan with no paper: it has no physical size.
 */
export function paperSizeMm(svg: string): { width: number; height: number } | null {
  const root = svg.match(/<svg\b[^>]*>/)?.[0] ?? "";
  const w = root.match(/\swidth="([\d.]+)mm"/);
  const h = root.match(/\sheight="([\d.]+)mm"/);
  return w && h ? { width: parseFloat(w[1]), height: parseFloat(h[1]) } : null;
}

/** Points in a millimetre (a PDF's unit is the point, 1/72 inch). */
const PT_PER_MM = 72 / 25.4;

/**
 * The page, in points, of a PDF that is a picture of the drawing (pdf-export.ts `picturePdf`). A
 * plan with a sheet prints at its paper size, so its scale holds; a plan with none has no physical
 * size and keeps the picture's, one point to the pixel.
 */
export function picturePageSize(
  paper: { width: number; height: number } | null,
  picture: { width: number; height: number },
): { width: number; height: number } {
  const { width, height } = paper ?? picture;
  // Same whole-page limit as the vector exporter, including the CJK fallback.
  const k = Math.min(paper ? PT_PER_MM : 1, 14_400 / Math.max(width, height));
  return { width: width * k, height: height * k };
}

/** The status after a PDF was saved as a picture: what happened, why, and where vector text is. */
export const PDF_PICTURE_NOTE =
  "PDF saved as a picture: some of its text is not in the font this page carries. For vector lines and text, download SVG or use the command line.";
