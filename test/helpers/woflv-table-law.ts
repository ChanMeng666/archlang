/**
 * The rows and the digest bodies of the WoFlV table's export law with the option OFF
 * (`test/woflv-table-byte-identity.test.ts`), importable without vitest, so its baseline was measured against
 * an older `src/` by this very list and body (see `test/helpers/byte-identity-digest.ts`).
 *
 * The SVG, `describe()` and `lint()` with the option off are the woflv fact's law already
 * (`test/woflv-byte-identity.test.ts`, the same rows); this adds the two exports whose writers the table
 * touches: every storey's DXF and every storey's PDF, over every row.
 */

import { inflateSync } from "node:zlib";
import type { CompileResult, Scene } from "../../src/index.js";
import type { World } from "../../src/world.js";
import { sha256 } from "./byte-identity-digest.js";

/** What the digests call: the compiler and the two writers, of whichever `src/` is measured. */
export interface ExportApi {
  compile: (src: string, opts?: { world?: World; noCache?: boolean }) => CompileResult;
  toDxf: (scene: Scene) => string;
  toPdf?: (scene: Scene) => Promise<Uint8Array>;
}

const scenesOf = (r: CompileResult): Scene[] => (r.pages ? r.pages.map((p) => p.scene) : r.scene ? [r.scene] : []);
const opts = (world: World | undefined) => (world ? { world, noCache: true } : { noCache: true });

/** SHA-256 over every storey's DXF, page by page (a plan that draws nothing: its diagnostics' codes). */
export function dxfDigest(api: ExportApi, src: string, world: World | undefined): string {
  const r = api.compile(src, opts(world));
  const scenes = scenesOf(r);
  if (scenes.length === 0) return sha256(`no scene ${r.diagnostics.map((d) => d.code).join(",")}`);
  return sha256(scenes.map((s) => api.toDxf(s)).join("\n\u0000\n"));
}

/** SHA-256 over every storey's PDF bytes, page by page. */
export async function pdfDigest(api: ExportApi, src: string, world: World | undefined): Promise<string> {
  const r = api.compile(src, opts(world));
  const parts: string[] = [];
  for (const s of scenesOf(r)) parts.push(Buffer.from(await api.toPdf!(s)).toString("base64"));
  return sha256(parts.join("\n"));
}

/**
 * A PDF's content without its compression: every stream inflated, and what follows from the compressed
 * sizes left out (each `/Length`, the cross-reference table and the trailer after it). Two zlibs that
 * write other bytes for one drawing give one text here (card RM9.384).
 */
export function pdfContent(pdf: Uint8Array): string {
  const buf = Buffer.from(pdf);
  const text = buf.toString("latin1");
  const end = text.lastIndexOf("\nxref\n");
  if (end < 0) throw new Error("no cross-reference table in the PDF");
  const header = /\/Length (\d+)([^>]*>>\s*stream\r?\n)/g;
  const out: string[] = [];
  let from = 0;
  for (let m = header.exec(text); m; m = header.exec(text)) {
    const start = m.index + m[0].length;
    const stop = start + Number(m[1]);
    const stream = buf.subarray(start, stop);
    const dict = text.slice(text.lastIndexOf(" obj", m.index), start);
    out.push(text.slice(from, m.index), m[2]!);
    out.push((dict.includes("/FlateDecode") ? inflateSync(stream) : stream).toString("latin1"));
    from = stop;
    header.lastIndex = stop;
  }
  out.push(text.slice(from, end));
  return out.join("");
}
