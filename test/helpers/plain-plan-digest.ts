/** What a plan is written back as: its Plan JSON, then its `fmt`. */

import { format } from "../../src/format.js";
import { compile, describe, lint, planToJson } from "../../src/index.js";
import type { DigestOptions } from "./byte-identity-payload.js";
import { allStoreysDiagnosticsPayload } from "./byte-identity-payload.js";
import { sha256 } from "./digest.js";

const written = (src: string, opts: DigestOptions): string =>
  [JSON.stringify(planToJson(src, opts)), format(src)].join(" ");

export const writtenBackDigest = (src: string, opts: DigestOptions = {}): string => sha256(written(src, opts));

/** Every output: each storey's SVG, `describe()`, `lint()`, `compile().diagnostics`, Plan JSON and `fmt`. */
export const everyOutputDigest = (src: string, opts: DigestOptions = {}): string =>
  sha256([allStoreysDiagnosticsPayload({ compile, describe, lint }, src, opts), written(src, opts)].join(" "));
