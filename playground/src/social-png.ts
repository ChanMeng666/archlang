/**
 * "Image to share" (Share → Export, card EMB.4): a PNG of the drawing on screen, made for posting,
 * with one small credit line under the drawing that the user sees before saving and can turn off.
 *
 * The plain exports stay plain: Copy PNG and Download → PNG are untouched, and the CLI, the
 * library, PDF and DXF never carry a credit (RM-D201). The credit is a band ADDED under the
 * raster, never drawn over the plan, so it can hide no dimension or title block; turned off, the
 * saved file is the very raster Download → PNG saves.
 *
 * A chunk of its own, loaded on the first press (actions.ts): the view path never carries it.
 * The geometry is pure ({@link creditBand}) and unit-tested in playground/test.
 */
import { escapeHtml } from "./escape.js";
import { saveBlob } from "./raster-export.js";
import { svgToCanvas } from "./raster-image.js";

/** The credit's one line. Words only: no logo, no link (a PNG cannot carry one). */
export const CREDIT_LINE = "Drawn with ArchLang · archlang.uk";

/** What the dialog says the image holds, next to the switch. */
export const IMAGE_NOTE =
  "The image holds the drawing only: not the plan's source, and no link to it. To let someone edit the plan, share a link instead.";

/** The credit band under a raster `width` px wide: its height, the text size and the right inset. */
export interface CreditBand {
  band: number;
  font: number;
  inset: number;
}

/**
 * The band's size for a raster `width` px wide: about 3.5 % of the width, held between 24 and 64
 * px, so it stays one quiet line on a phone-sized raster and on the largest (MAX_RASTER_EDGE wide)
 * alike. The credited image is therefore up to 64 px taller than the plain raster's longest edge.
 */
export function creditBand(width: number): CreditBand {
  const band = Math.round(Math.min(64, Math.max(24, width * 0.035)));
  return { band, font: Math.round(band * 0.42), inset: Math.round(band * 0.5) };
}

/** `plain` with the credit band added under it: same width, `band` px taller, white behind the line. */
export function withCredit(plain: HTMLCanvasElement, doc: Document = document): HTMLCanvasElement {
  const { band, font, inset } = creditBand(plain.width);
  const canvas = doc.createElement("canvas");
  canvas.width = plain.width;
  canvas.height = plain.height + band;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(plain, 0, 0);
  ctx.fillStyle = "#6b6b6b";
  const face = (px: number) => `${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.font = face(font);
  // A raster too narrow for the line at this size gets a smaller one, never one cut off at the left.
  const room = canvas.width - 2 * inset;
  const wide = ctx.measureText(CREDIT_LINE).width;
  if (wide > room && room > 0) ctx.font = face(Math.max(1, Math.floor((font * room) / wide)));
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(CREDIT_LINE, canvas.width - inset, plain.height + band / 2);
  return canvas;
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("the browser made no PNG"))), "image/png"),
  );
}

export interface ImageDialogCtx {
  /** The export-clean SVG of the drawing on screen. */
  svg: string;
  /** The storey on screen (`null` for a single-storey plan): the file name's suffix. */
  level: number | null;
  /** Where the focus goes when the dialog closes. */
  returnTo: HTMLElement | null;
}

/** A press is making its PNGs. */
let opening = false;

/**
 * Open the dialog: the preview with the credit on, a switch to turn it off, and Save. Both PNGs
 * are made up front from one raster, so the switch only swaps the preview, and Save writes
 * exactly the image the preview shows.
 */
export async function openImageDialog({ svg, level, returnTo }: ImageDialogCtx): Promise<void> {
  // A second press while the first one's PNGs are still being made does nothing.
  if (opening) return;
  opening = true;
  try {
    await open({ svg, level, returnTo });
  } finally {
    opening = false;
  }
}

async function open({ svg, level, returnTo }: ImageDialogCtx): Promise<void> {
  const plain = await svgToCanvas(svg);
  const images = { on: await toPng(withCredit(plain)), off: await toPng(plain) };
  const urls = { on: URL.createObjectURL(images.on), off: URL.createObjectURL(images.off) };

  const dialog = document.createElement("dialog");
  dialog.className = "embed-dialog image-dialog";
  dialog.setAttribute("aria-labelledby", "imageTitle");
  dialog.innerHTML =
    `<div class="embed-box">` +
    `<div class="embed-head"><strong id="imageTitle">Image to share</strong><button class="embed-close" type="button" aria-label="Close">×</button></div>` +
    `<img class="image-preview" alt="Preview of the image to save" src="${urls.on}" />` +
    `<label class="image-credit"><input type="checkbox" id="imageCredit" checked /> Credit line: “${escapeHtml(CREDIT_LINE)}”</label>` +
    `<p class="image-note">${escapeHtml(IMAGE_NOTE)}</p>` +
    `<div class="embed-actions"><button class="embed-copy image-save" type="button">Save PNG</button></div>` +
    `</div>`;
  for (const old of document.querySelectorAll<HTMLDialogElement>("dialog.image-dialog")) {
    // An open one closes, and its close handler revokes its URLs.
    if (old.open) old.close();
    else old.remove();
  }
  document.body.appendChild(dialog);

  const preview = dialog.querySelector<HTMLImageElement>(".image-preview")!;
  const credit = dialog.querySelector<HTMLInputElement>("#imageCredit")!;
  const which = () => (credit.checked ? "on" : "off");
  preview.dataset.credit = "on";
  credit.addEventListener("change", () => {
    preview.src = urls[which()];
    preview.dataset.credit = which();
  });
  dialog.querySelector(".image-save")!.addEventListener("click", () => {
    saveBlob(images[which()], "png", level);
    dialog.close();
  });
  dialog.addEventListener("click", (e) => {
    const target = e.target as Element | null;
    if (target === dialog || target?.closest(".embed-close")) dialog.close();
  });
  dialog.addEventListener("close", () => {
    returnTo?.focus();
    setTimeout(() => {
      dialog.remove();
      URL.revokeObjectURL(urls.on);
      URL.revokeObjectURL(urls.off);
    }, 300);
  });
  dialog.showModal();
}
