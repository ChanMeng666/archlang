/**
 * The digest body of the RM9.63 byte law (`wall … load_bearing`), importable without vitest so the
 * baseline could be measured against an older `src/` by this very body.
 *
 * The payload is the repository's whole-surface one ({@link allStoreysDiagnosticsPayload}: every
 * page's SVG, `describe()`, `lint()`, `compile().diagnostics`), then every page's Scene as JSON and
 * its DXF as the CLI writes it (`roomAreas`). A PDF is a function of the Scene alone
 * (`toPdf(scene)`), so an equal Scene is an equal PDF.
 */

import { sha256 } from "./digest.js";
import { allStoreysDiagnosticsPayload, type CompilerApi } from "./byte-identity-payload.js";

/** The compiler surface the law reads, handed in so an older tree can be measured. */
export interface LoadBearingLawApi extends CompilerApi {
  toDxf(scene: never, options?: { roomAreas?: boolean }): string;
}

/** SHA-256 over the whole-surface payload, every page's Scene and every page's DXF. */
export function loadBearingLawDigest(api: LoadBearingLawApi, src: string): string {
  const out = api.compile(src, { noCache: true });
  const scenes = (out.pages ? out.pages.map((p) => p.scene) : [out.scene]).filter((s) => s !== undefined);
  return sha256(
    [
      allStoreysDiagnosticsPayload(api, src, {}),
      JSON.stringify(scenes),
      ...scenes.map((s) => api.toDxf(s as never, { roomAreas: true })),
    ].join(" "),
  );
}
