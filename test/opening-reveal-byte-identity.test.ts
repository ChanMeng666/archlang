/**
 * `window … reveal <face> <mm> frame <mm>` (card RM9.1112, design `docs/plans/product-roadmap/design/opening-depth.md`):
 * the byte-identity law. A plan that writes neither clause renders, describes, lints, diagnoses, exports and formats
 * exactly as before the clauses existed.
 *
 * Two digests to a plan: {@link allStoreysDigestWithDiagnostics} and {@link planJsonFmtDigest}. The rows are every plan
 * of the corpus, from the shared table and `test/opening-reveal-baseline.ts`, then `test/tables/opening-reveal-plans.ts`, whose programs use the clauses'
 * words as names of their own. The inline rows were measured against `src/` at `dc4a7fdf` (`main` without the clauses,
 * extracted by `git archive`) by these very bodies and rows.
 *
 * One thing moves on purpose: where a window's line is followed by a syntax error on that line, the parser's `expected`
 * list now offers the two words. No row here holds such an error.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, format, lint, planToJson } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { WHOLE } from "./corpus-digests/whole.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { corpusFiles, REPO_ROOT } from "./helpers/corpus.js";
import { planJsonFmtDigest } from "./helpers/plan-json-fmt-digest.js";
import { PLAN_JSON_FMT } from "./opening-reveal-baseline.js";
import { OPENING_REVEAL_NAMES } from "./tables/opening-reveal-plans.js";

const API: CompilerApi = { compile, describe: describePlan, lint };
const TEXTS = { planToJson, format };

/** Digests first: a row keyed by a name reads as a credential to the secret scanner. */
const INLINE: readonly (readonly [surface: string, texts: string, row: string])[] = [
  [
    "a3ef9f7ce28a89cd73828d97f958b7cb991a05e00c8c5e67ffc2bba8c3113554",
    "cd152b720858b68114b47064e9fb27058bb2cfbf3ddef1e221023d891c8b7867",
    "component reveal called after a window",
  ],
  [
    "a3ef9f7ce28a89cd73828d97f958b7cb991a05e00c8c5e67ffc2bba8c3113554",
    "cd152b720858b68114b47064e9fb27058bb2cfbf3ddef1e221023d891c8b7867",
    "component reveal called on the window's own line",
  ],
  [
    "088e634c40baeb3c890f70cbb6244601c47f0ab4861aaf2dc8a6d13e2241428d",
    "234f28777b581cb8a81183e31f80396b33d1bd0d29ddd70e37bf2a27eaf00171",
    "component reveal called on the line of a window that writes every clause",
  ],
  [
    "88e6018bb05185adc8b2f3b2a86b4e8ffc584c85c45d00b86355d20b4dce42d8",
    "307e28946d78e0e5ec3baa38c995686aed42e7a4ffd49f099745b530879dc2f6",
    "component reveal called after a door",
  ],
  [
    "e07a740a6517e260d367221b116e39b5e087adc20942edc80da2b1706c8c54ec",
    "2d21dab307d6e808e051124067db691242c8ce38d53ace5b35e339411bfd27b4",
    "component reveal placed",
  ],
  [
    "22b04ce736a83cc28765761fbdfea89c9dc75317c9508f8170103e85ff438a51",
    "80c975706b9abda2ea607e7c035d66420c8eaff0380322451ca345ae96b199e8",
    "binding reveal set after a window",
  ],
  [
    "844dd2697ccf0102fae56d3af4f32900bb24c313ec56a4b525af452ac8452bfc",
    "80c975706b9abda2ea607e7c035d66420c8eaff0380322451ca345ae96b199e8",
    "binding reveal set on the window's own line",
  ],
  [
    "ce7fc0c1e6c4a82e4d167f1682f34a3d41aa1dff375b9ca1bbbc42be61435142",
    "b91264801000b45fcec5ad24941d5491240aecd51599f3bf1f60598edec531bb",
    "binding reveal read by a window's clauses",
  ],
  [
    "9b95a1ca81e2045f977284a401762ea0d7a93f4f83bff836304b07aff926fbd9",
    "6062b4e10057865435115eac57d01a2b82f356f3982226315f38b8956e605831",
    "component reveal called after a window in a one-line loop",
  ],
  [
    "3388f591607145a3412152de53331af7426f1ce49acd9d47d590875d2a565d70",
    "8a34b11d9866dbcfc496686369f9202ca81c39d3429eacf7180fcf657387e4a5",
    "component reveal called after a window in a one-line if",
  ],
  [
    "f84bdf1c4096dd0784ddc72a1f15cad7070ff3d9bb38c21aaa5b2fd88679c027",
    "d2c0d8769743efd6ac9b7b2bb9341a835ffde68ea59658ff19f2d27ad3a63465",
    "ids reveal",
  ],
  [
    "20fda07bffe703387c16b7e737f67fbebf22137dceba5ddab1128648b1a03915",
    "9c33f09ea48eb2ebcdcaf9572354bc2e979fe581402532f2f2c09aa09ceb9f1c",
    "component frame called after a window",
  ],
  [
    "20fda07bffe703387c16b7e737f67fbebf22137dceba5ddab1128648b1a03915",
    "9c33f09ea48eb2ebcdcaf9572354bc2e979fe581402532f2f2c09aa09ceb9f1c",
    "component frame called on the window's own line",
  ],
  [
    "f8cf13303b72856c4ae1692a84f549aaf26a799f7618d068da90e63aa5ebe5cb",
    "21e1d7b9be3f69edfc0249c2ffaaacf75abb423bd2a0ad7579b99e908ff8c575",
    "component frame called on the line of a window that writes every clause",
  ],
  [
    "03d61c64f8148750eaa41afae54ee675b5b1f0a19e3ff4bf28e0f5ca4e0aa687",
    "e1ab0f374ccdabdad635bc1e498b701199ba561abc76502c6e05fde396bbe978",
    "component frame called after a door",
  ],
  [
    "c382fad0d5f12e7cebd83bdbbd331630fe1869efa3806aa459f0dbc6391872a2",
    "372247342a0168be13c174bba59d06762b883f1883437b69ad0c38345215b644",
    "component frame placed",
  ],
  [
    "459f50d08f54693ce71bc10a629cb7b78e1a20a6f2d27d6380aa555351c69477",
    "ad84cea4054bd5e4fd7e678f79ea9dab05794a6168ef0a29f6f8a3b88c4ca142",
    "binding frame set after a window",
  ],
  [
    "8075da1fc35f143e7fc27430e29a2852c58e95641f7b80aa25d3db1bf9318e7b",
    "ad84cea4054bd5e4fd7e678f79ea9dab05794a6168ef0a29f6f8a3b88c4ca142",
    "binding frame set on the window's own line",
  ],
  [
    "6da73d34bb309397510e32bdb5af421bf24ad64347412a71cc64619c545cdc57",
    "a616ffdb3c76013abfb0ab30aa904adf181d63f48d2b9459d6d926e3512852f0",
    "binding frame read by a window's clauses",
  ],
  [
    "d30eecb5ce4439abc8369021b0ba1f555e635053565ed8d0d8d6b5e3f3d315a0",
    "ad21d2f556c56bf4c0ca328ea1598946bbda6f54604e6627f7aaa5482f6ca240",
    "component frame called after a window in a one-line loop",
  ],
  [
    "2fd16c2b163732c78af0b67aabb301955a903fc557980614f5dea88010a4ada8",
    "9afa7bbb4cf1528c7abcebd3c35cc5435877ab80f29da7f12d22d732c27b8031",
    "component frame called after a window in a one-line if",
  ],
  [
    "1638aaafa27fca9c9a922adbbfcac8b32c1f6af8a4cbfccaa8da5dcfa73afcfc",
    "571b9efbeb5c44f85ef948b911db133fa497e81610d58936b252408b4fbd36fa",
    "ids frame",
  ],
  [
    "63f6815fad475cc320f953de5a21589e5e1cc964be21bf30a78294c4b763d6ad",
    "2ffa04d7c7a737102a56c1c0f00369e52b2037859e661698f56707d26a2da4c2",
    "rooms outside and inside, either side of a partition",
  ],
];

suite("`window … reveal … frame …`: the byte-identity law", () => {
  it.each(INLINE)(
    "%s %s %s",
    (surface, texts, row) => {
      const src = OPENING_REVEAL_NAMES[row]!;
      expect(compile(src).errors).toEqual([]);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(surface);
      expect(planJsonFmtDigest(TEXTS, src)).toBe(texts);
    },
    30_000,
  );

  it("pins every inline row", () => {
    expect(INLINE.map(([, , row]) => row).sort()).toEqual(Object.keys(OPENING_REVEAL_NAMES).sort());
  });

  const corpus = corpusFiles().map((f) => relative(REPO_ROOT, f).replace(/\\/g, "/"));

  it("reads the whole corpus, and no plan of it writes a clause", () => {
    expect(PLAN_JSON_FMT.map(([, f]) => f).sort()).toEqual([...corpus].sort());
    for (const f of corpus)
      expect(readFileSync(join(REPO_ROOT, f), "utf8"), f).not.toMatch(/^[^#\n]*\bwindow\b[^#\n]*\b(reveal|frame)\s/m);
  });

  it.each(PLAN_JSON_FMT)(
    "%s %s",
    (texts, f) => {
      const src = readFileSync(join(REPO_ROOT, f), "utf8");
      const world = makeNodeWorld(dirname(join(REPO_ROOT, f)));
      expect(allStoreysDigestWithDiagnostics(API, src, { world })).toBe(WHOLE.of(f));
      expect(planJsonFmtDigest(TEXTS, src, world)).toBe(texts);
    },
    30_000,
  );
});
