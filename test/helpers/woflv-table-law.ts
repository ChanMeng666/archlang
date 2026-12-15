/**
 * The rows and the digest bodies of the WoFlV table's export law with the option OFF
 * (`test/woflv-table-byte-identity.test.ts`), importable without vitest, so its baseline was measured against
 * an older `src/` by this very list and body (see `test/helpers/byte-identity-digest.ts`).
 *
 * The SVG, `describe()` and `lint()` with the option off are the woflv fact's law already
 * (`test/woflv-byte-identity.test.ts`, the same rows); this adds the two exports whose writers the table
 * touches: every storey's DXF and every storey's PDF, over every row.
 */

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
