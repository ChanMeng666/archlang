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
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was cd152b72).
    "7fdc7f40427b4ed0b288f0399f11944daa62e858f5d037b2da2a319d6c6bef76",
    "component reveal called after a window",
  ],
  [
    "a3ef9f7ce28a89cd73828d97f958b7cb991a05e00c8c5e67ffc2bba8c3113554",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was cd152b72).
    "7fdc7f40427b4ed0b288f0399f11944daa62e858f5d037b2da2a319d6c6bef76",
    "component reveal called on the window's own line",
  ],
  [
    "088e634c40baeb3c890f70cbb6244601c47f0ab4861aaf2dc8a6d13e2241428d",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 234f2877).
    "e8c2f011a974a100b15d3ddaec25df95860eea1e8e1075593dddc03192d4ef6e",
    "component reveal called on the line of a window that writes every clause",
  ],
  [
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 88e6018b).
    "0ed5accb8993057a28591210bc7b124a627783940c99091e30e21c416f8413bf",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 307e2894).
    "6abcf19ae849ea3846d5013262c08fa01d573fed367aa7fcbb21cfeecf3b2a46",
    "component reveal called after a door",
  ],
  [
    "e07a740a6517e260d367221b116e39b5e087adc20942edc80da2b1706c8c54ec",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 2d21dab3).
    "9c51140c84012f6cc9dc54823867b051eafd51b009353a5d6ab5aeab2ef57c70",
    "component reveal placed",
  ],
  [
    "22b04ce736a83cc28765761fbdfea89c9dc75317c9508f8170103e85ff438a51",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 80c97570).
    "9dd3bb696bdadea2f1be88b10b83f7831a441a6583196f165336cd331c85a9f1",
    "binding reveal set after a window",
  ],
  [
    "844dd2697ccf0102fae56d3af4f32900bb24c313ec56a4b525af452ac8452bfc",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 80c97570).
    "9dd3bb696bdadea2f1be88b10b83f7831a441a6583196f165336cd331c85a9f1",
    "binding reveal set on the window's own line",
  ],
  [
    "ce7fc0c1e6c4a82e4d167f1682f34a3d41aa1dff375b9ca1bbbc42be61435142",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was b9126480).
    "9cb509ce35a57b9f668b52da9ecc8c1660e93aef00471548919e87589ea686ad",
    "binding reveal read by a window's clauses",
  ],
  [
    "9b95a1ca81e2045f977284a401762ea0d7a93f4f83bff836304b07aff926fbd9",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 6062b4e1).
    "8606626cffcf1905eecd7c6bff04c21fbc027a6a635fdf990587f770ec4934e5",
    "component reveal called after a window in a one-line loop",
  ],
  [
    "3388f591607145a3412152de53331af7426f1ce49acd9d47d590875d2a565d70",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 8a34b11d).
    "92d558fcd783f69c9307bff289115e6d75196e533542b40a86451726d467903f",
    "component reveal called after a window in a one-line if",
  ],
  [
    "f84bdf1c4096dd0784ddc72a1f15cad7070ff3d9bb38c21aaa5b2fd88679c027",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was d2c0d876).
    "b8a3fcdbed64ab3181262981872df1a075a4a03c7a723108517e7aa415f959e7",
    "ids reveal",
  ],
  [
    "20fda07bffe703387c16b7e737f67fbebf22137dceba5ddab1128648b1a03915",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 9c33f09e).
    "ad9235b89aa3016a814ec80829cc994b1220e1a7b1183d4aec4ce98cf7d33db6",
    "component frame called after a window",
  ],
  [
    "20fda07bffe703387c16b7e737f67fbebf22137dceba5ddab1128648b1a03915",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 9c33f09e).
    "ad9235b89aa3016a814ec80829cc994b1220e1a7b1183d4aec4ce98cf7d33db6",
    "component frame called on the window's own line",
  ],
  [
    "f8cf13303b72856c4ae1692a84f549aaf26a799f7618d068da90e63aa5ebe5cb",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 21e1d7b9).
    "deba72061b4bce949b8ccbb3da787947c34388f6a8674baf5fa2b8a80f0c569b",
    "component frame called on the line of a window that writes every clause",
  ],
  [
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 03d61c64).
    "18c4b8859eaaf0eb5cfa74af1730a5092d0dd40cad7c4888e04822d1d1a900b9",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was e1ab0f37).
    "a480cb89edfb9750300e1ed482a60081386d98a3d868d99edbe145d2a066e445",
    "component frame called after a door",
  ],
  [
    "c382fad0d5f12e7cebd83bdbbd331630fe1869efa3806aa459f0dbc6391872a2",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 37224734).
    "266a54d33e4f52137e5bbb7e11c68d492770fc3a222f378fcf52fa6213024353",
    "component frame placed",
  ],
  [
    "459f50d08f54693ce71bc10a629cb7b78e1a20a6f2d27d6380aa555351c69477",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was ad84cea4).
    "24ff4cc34977a0a2b942110c360199a21307aed7c3084ef57cae34a16bf21a29",
    "binding frame set after a window",
  ],
  [
    "8075da1fc35f143e7fc27430e29a2852c58e95641f7b80aa25d3db1bf9318e7b",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was ad84cea4).
    "24ff4cc34977a0a2b942110c360199a21307aed7c3084ef57cae34a16bf21a29",
    "binding frame set on the window's own line",
  ],
  [
    "6da73d34bb309397510e32bdb5af421bf24ad64347412a71cc64619c545cdc57",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was a616ffdb).
    "d10b545949668fad0fae08d28dede3c7019a06ed597e999b5a490bbf35d550ab",
    "binding frame read by a window's clauses",
  ],
  [
    "d30eecb5ce4439abc8369021b0ba1f555e635053565ed8d0d8d6b5e3f3d315a0",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was ad21d2f5).
    "fecd6ba6c9d0a4f3ea4e13b86d469b9360665d6ea66d968c9bd458c0a4712bca",
    "component frame called after a window in a one-line loop",
  ],
  [
    "2fd16c2b163732c78af0b67aabb301955a903fc557980614f5dea88010a4ada8",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 9afa7bbb).
    "1afac572eea0ccf73e426661e2fbda4767276c760b99f1842b9c5b642e272bf6",
    "component frame called after a window in a one-line if",
  ],
  [
    "1638aaafa27fca9c9a922adbbfcac8b32c1f6af8a4cbfccaa8da5dcfa73afcfc",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 571b9efb).
    "cdad5392ebd98e436685f7961a15e3533974519532a4a30344d9f73873b23283",
    "ids frame",
  ],
  [
    "63f6815fad475cc320f953de5a21589e5e1cc964be21bf30a78294c4b763d6ad",
    // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 2ffa04d7).
    "468839835ec4349352d10887736958a838b58bb358e5399aa782504f6eb7cfd8",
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
