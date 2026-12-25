/**
 * Order-free trailing clauses (`src/clause-order.ts`): the byte-identity law, the reordered forms,
 * the duplicate diagnostic `E_DUP_CLAUSE`, and a permutation property over the examples.
 *
 * ## The law
 *
 * A plan that parsed before parses to the same tree, so it draws, describes, lints and diagnoses
 * exactly as before. Each row is two digests (`test/helpers/clause-order-law.ts`): every storey's
 * SVG + `describe()` + `lint()` + `compile().diagnostics`, and the parse itself (the `PlanNode` as
 * JSON, key order included, which `arch ast --json` prints, plus the parse diagnostics). Both were
 * **measured on `main` at `3ca9556b`, before the first `src/` edit of this change**, by those helper
 * bodies (a scratch script imported them, as this test does). A deliberate off-by-one in the
 * `rotate` insertion point moved 36 of these 42 rows, so the law can fail. This file pins the
 * examples only; plans elsewhere in the repository are pinned by their own laws.
 *
 * Why the rows hold: a clause the old grammar would have read at its token is read exactly as
 * before, with no new condition, and any other clause is read only where its word could not begin
 * the next statement (no statement keyword, no `=` or `(` after it; `wall` by a lookahead for a
 * `wall` statement's `thickness` or `id=`). Every node is laid out after its clauses are read, in
 * the old order, so even its key order is unchanged. A moved row is a finding to explain, never a
 * re-pin.
 *
 * CO.1 (RM-D56 condition 3) rewrote seven examples to write out the snapped size of a sizeless
 * `against` piece, which now raises `W_GRID_SNAPPED`. Their surface digests did not move; their
 * PARSE digests did, because the parse holds the new clauses. Each was re-measured after proof, by
 * a scratch script running `astPayload`'s own body: the working text's parse, with each inserted
 * clause taken out of its furniture node (`size`, `sizeSpan`, `sizeValueSpan`) and every offset
 * mapped back across the inserted bytes, is byte for byte the parse pinned before (the PR states
 * the method and its output).
 *
 * EV.8 made a door's or window's kind word one more order-free clause, read only where it cannot
 * begin the next statement, so no row above moved; the sweep at the end moves every example's lead
 * kind word to the end of its statement and holds the drawing, the summary and the lint to it.
 *
 * AF9 (review round 1) records, on an opening's `on …`/`between …` lead, the span of the wall's
 * name (`wallSpan`) and of its `at <pos>` clause (`posSpan`), where a fix rewrites one alone. 32
 * PARSE digests moved by those two fields and nothing else: a scratch script running `astPayload`'s
 * body over this branch's parse with exactly those two keys left out (on an object holding `pos`)
 * reproduces `main`'s digest for each of the 32 (`35d97da0`); no surface digest moved.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 22 digests, of the
 * 22 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { clauseWordCallHint, EXPRESSION_CLAUSE_EXAMPLES } from "../src/clause-order.js";
import { ID_AFTER_KIND_STATEMENTS, ORDER_FREE_STATEMENTS } from "../src/clause-order-lists.js";
import {
  compile,
  createRegistry,
  describe,
  type ElementDef,
  format,
  lint,
  type ParseCtx,
  registerElement,
} from "../src/index.js";
import { DOOR_KINDS, ROOF_CLAUSE_WORDS, WINDOW_KINDS } from "../src/grammar/tokens.js";
import { lex } from "../src/lexer.js";
import { parse } from "../src/parser.js";
import { makeNodeWorld } from "../src/cli/io.js";
import type { World } from "../src/world.js";
import { WRAPPED_WALL_CLAUSE, WRAPPED_WALL_SLIP } from "./tables/wrapped-wall-plans.js";
import {
  archFilesUnder,
  astDigest,
  type ClauseLawApi,
  PERMUTED,
  type PermuteApi,
  permuted,
  surfaceDigest,
} from "./helpers/clause-order-law.js";

/** The fewest statements of each kind one permutation must move over the examples (measured:
 *  furniture 290, room 237, door 206, window 126, opening 17, outdoor 13), so the property cannot
 *  pass by finding nothing to permute. */
const PERMUTE_FLOORS: Record<string, number> = {
  furniture: 250,
  room: 200,
  door: 180,
  window: 100,
  opening: 15,
  outdoor: 10,
};

const ROOT = resolvePath(".");
const API: ClauseLawApi = {
  compile,
  describe,
  lint,
  parse: (src) => parse(src),
  worldAt: (dir) => makeNodeWorld(dir),
};

/** `[surface digest, parse digest, file]`, measured on `main` at `3ca9556b` (see the header). */
const BASELINE: [string, string, string][] = [
  [
    "90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789", // net room stamps and basis note (was 5f69fe78)
    "dc7eee7fa846731b57e8be34bb4e0208ca2c1bbd594aad91fbd045b9ad6c01a6",
    "examples/accessible.arch",
  ],
  [
    "8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301", // Net stamp precision (was 8e8dd808). net room stamps and basis note (was 0d4ae229). RM9.45 round 4: half-up net rounding (was b9a763ab)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 295d276e)
    "8ed143c564a6a56e077dd4ca1ba3e87bc0e9164525b125e3d0e0950f884db2cd",
    "examples/aquarium.arch",
  ],
  [
    "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d", // net room stamps and basis note (was 07995653)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was d336cda9)
    "4851b9eb63cc3719aa25b1a9b96ad9e080d2445f6ae8012db6f0514ae43e16ac",
    "examples/attached.arch",
  ],
  [
    "c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643", // RM9.299: fridge redrawn (was 53c2ffed). net room stamps and basis note (was 852b984b); CV13 (was 074d5531): example source edited (chairs added); CV11-examples (was 0dd331e2): example source edited (hob landings added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 37e4e7f9)
    "84b3a14ec75b34775fa4969838dd5e8b4aa89608d9b175976c336dad49f1a413", // CV13 (was 4f704af6): example source edited (chairs added); CV11-examples (was a52b6fc9): example source edited (hob landings added)
    "examples/bungalow.arch",
  ],
  [
    "178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec", // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74). net room stamps and basis note (was aea6fc4e); SR7.37 (was 4d558795; tag fill)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 3418a51e)
    "eaa60f2de505de871ee2780d1fc3c08418202e5f3457a5443c043251391780ee", // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was bb6dfd67)
    "examples/classroom-block.arch",
  ],
  [
    "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e", // single rounding of room stamps (was f1544fcb); net room stamps and basis note (was 2a9eaea4); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a8b78ce). RM9.45 round 4: half-up net rounding (was 6b6fb44e)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was c23e64a1)
    "7b3e95106ff67570b2ab399073f9b4857a497b397b93b0dbab769f560b753571",
    "examples/clinic.arch",
  ],
  [
    "c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae", // RM9.299: fridge redrawn (was d740f0f9). net room stamps and basis note (was e9cd9492); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cc77f230); CV11-examples (was d669e11a): example source edited (hob landings added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 492b9b4b)
    "e11061ea81b16b37b1b85eeae29b9f36ec2f678b7b58f93de10aae54a381c669", // SR7.34 review m1: the example's stale legend comment reworded at the same length (only rows hashing its source move) (was dda14082); CV11-examples (was e8a6df55): example source edited (hob landings added)
    "examples/corner-cafe.arch",
  ],
  [
    "b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8", // RM9.299: fridge redrawn (was 651f25bc). RM9.299: bunk_bed and crib redrawn (was 0710ea72); net room stamps and basis note (was 50131370); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a9d47a7c); SR7.1 (was 09f3d352; chains stand off the building, not the ground); SR7.37 (was b55fd23f; label mask); CV11-examples (was 50c9cc31): example source edited (hob landings added)
    // CO.1: the parse holds the `size` clause the example now writes; without them, offsets mapped back, it is the parse pinned here (was d98a3db2)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was e466b6cb)
    "73830c8ed5296951f8c5c3fd7e7625e8b07ed82418d158d8812a0e04fbc6d0e3", // SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 3ae32a8b); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 08675f4d); CV11-examples (was 5dc7f53b): example source edited (hob landings added)
    "examples/courtyard-family.arch",
  ],
  [
    "b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442", // RM9.299: fridge redrawn (was 889ec701). Net stamp precision (was 889ec701). net room stamps and basis note (was 764dd817); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 127d39a3); CV13 (was 0f6dddac): example source edited (chairs added); CV11-examples (was 3ce3c72f): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was c4e54189)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 25a92395)
    "9fc57f410cca8885082d4d70fe41521eda88e6b3d36b3c76fe7cb016c5da69aa", // CV13 (was c6d8fe29): example source edited (chairs added); CV11-examples (was 689a6f05): example source edited (hob landings added)
    "examples/courtyard-house.arch",
  ],
  [
    "35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de", // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10). RM9.299: vanity redrawn (was 22ab6bd0); RM9.299: the bidet redrawn (was 18632c5a); net room stamps and basis note (was 4a8ce457); CV11-examples (was cdb42b5c): example source edited (hob landings added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 0242baf0)
    "e3ad7195e92f451db67578e59527e3adcde3b3dc8e65b3ae966ce3843844cba1", // CV11-examples (was b75a96f8): example source edited (hob landings added)
    "examples/furnished-flat.arch",
  ],
  [
    "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa", // Net stamp precision (was cd26884b). single rounding of room stamps (was 18a96064); net room stamps and basis note (was f3d86da1)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 1f836a0a)
    "3a198fce335394ccecdd77e17656095a1f821b22ac1ae3fca184b029b0db1e56",
    "examples/gallery-l.arch",
  ],
  [
    "d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c", // RM9.299: dryer, fridge redrawn (was 0a246a2e). RM9.299: the bicycle redrawn (was b23e8fb4); RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c); single rounding of room stamps (was d8193e1c); net room stamps and basis note (was 1314f10e); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884); SR7.73: lounger drawn along its length (was 562281bd); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1af2b2ca); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 25228625); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 7681bbd2); SR7.1 (was 938af5fd; chains stand off the building, not the ground); SR7.37 (was 9ce80944; label mask); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 72528a5f); CV11-examples (was 5b0ec567): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 654b6d96)
    // CO.1: the parse holds the 2 `size` clauses the example now writes; without them, offsets mapped back, it is the parse pinned here (was c7dbe7c1)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 93f0b4a6)
    "7406a7c1e55fd889e6d1c52de83720dfb8223c646e0b9eb99c894af0db54c03f", // RM9.138: the example's comment on the derived rail corrected at the same length, and this digest reads the source text (was cbd87152). RM9.133: balcony rail written out on its three free sides, none along the door (was 49924bb7); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 28f7dc86); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 40a2b31c); SR7.73: lounger drawn along its length (was 3ee63feb); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 86204dd1); CV14: example source edited (stairwell void added) (was 26740b1a); CV11-examples (was 619ba022): example source edited (hob landings added)
    "examples/garden-house.arch",
  ],
  [
    "c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965", // RM9.438: example source edited (was 30e7c6fd). RM9.299: fridge redrawn (was 0e156cc7). net room stamps and basis note (was 3e3be924); CV13 (was e0ce8a5f): example source edited (chairs added); CV11-examples (was 2814a292): example source edited (hob landings added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 0b5dc494)
    "b6e2b3e39e2cde3eb81a1b866a842e9736e0e0b0f361647bec77df390d6e40c4", // RM9.438: example source edited (was 98da3472). CV13 (was 5e89d1d7): example source edited (chairs added); CV11-examples (was 34d4975b): example source edited (hob landings added)
    "examples/garden-loft.arch",
  ],
  [
    "4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2", // RM9.367: remove duplicate φ6000 (was 5e14cae9). net room stamps and basis note (was 710beb6b); CV13 (was 3078765c): example source edited (chairs added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 5358bb59)
    "2e6ebd8c99039f36094d5c28a112766037358ee865e4dcb70cb6bacae10707fd", // CV13 (was 49686f4f): example source edited (chairs added)
    "examples/hexagon-pavilion.arch",
  ],
  [
    "96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4", // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81). net room stamps and basis note (was 90afea4a); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0); SR7.73: lounger drawn along its length (was 55ff1b97); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f3c8e38); SR7.1 (was afc3780b; chains stand off the building, not the ground); SR7.37 (was 9cc9775a; label mask); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 123f2af2); CV11-examples (was 846971b8): example source edited (hob landings added)
    // CO.1: the parse holds the 3 `size` clauses the example now writes; without them, offsets mapped back, it is the parse pinned here (was db3a5d1e)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 664292dc)
    "a907639c44860ea6d78517f9bf66083333447a9e0028440e6fd56c9ad4a54d9b", // RM1.5b: hillside-villa writes its garage door `at 2800`, was 2750: the same place (was 924a6a28). SR7.73: lounger drawn along its length (was 95c0d952); CV14: example source edited (stairwell void added) (was b122bb73); CV11-examples (was 4b224a4d): example source edited (hob landings added)
    "examples/hillside-villa.arch",
  ],
  [
    "949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa", // net room stamps and basis note (was 5a91a382); CV11-examples (was 3aa7b2d5): example source edited (hob landings added)
    "a8d052a9f1c0e167e8fe24a524e6762fbc2e9ec511c28e7d0e74bcba4ad53772", // CV11-examples (was 2196fd3f): example source edited (hob landings added)
    "examples/imports.arch",
  ],
  [
    "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658", // net room stamps and basis note (was 8d632bdf); CV11-examples (was 578ec755): example source edited (hob landings added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 861d0bfa)
    "23a61f3d78459b04fbf706f1b3d4c127c94b830797dc7c025b68dae683b09cca", // CV11-examples (was e6b9f704): example source edited (hob landings added)
    "examples/knob-flat.arch",
  ],
  [
    "afbaa2dcc60856e46ea56cb52b7bb12ed113c1ddf7ada559322bf9c4141c9c67", // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 280a574d). RM9.299: fridge redrawn (was 559e9ffd). net room stamps and basis note (was 967ae840); CV13 (was 958934b4): example source edited (chairs added); CV11-examples (was 21f4d5bc): example source edited (hob landings added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was d2822380)
    "5574ce8d9c322284c7614f06c17487f29022397ef9c7f1959f40efe97d3c1993", // CV13 (was 4fb3e26f): example source edited (chairs added); CV11-examples (was 47e83095): example source edited (hob landings added)
    "examples/laneway-house.arch",
  ],
  [
    "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804",
    "a5dba0f9a73e1af91a7d37d88bc1160d847ae0df2ff65c3824e233844a01df4b",
    "examples/lib/doors.arch",
  ],
  [
    "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310",
    "90da75f7516d05b2e9293192ca2d0844257df77cb2f174a634cc52e951493a56",
    "examples/lib/fixtures.arch",
  ],
  [
    "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b",
    "cbcf2f65be04d1d7e3b7abbfbcbad33bb0c64f4dc0d0126a5303c468f4d564ee",
    "examples/lib/furniture.arch",
  ],
  [
    "d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4", // RM9.367: remove duplicate R8000 and φ16000 (was 505c9984). RM9.299: fridge redrawn (was 9814b7cb). net room stamps and basis note (was 1715ba3d); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 88817f60); CV11-examples (was aa107b1b): example source edited (hob landings added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 2656d94d)
    "e0476630a7680b60699ca3b0e737522a902b0796ab00a82ab371af36d947c67e", // SR7.34 review m1: the example's stale legend comment reworded at the same length (only rows hashing its source move) (was f36e34c0); CV11-examples (was 6e737b91): example source edited (hob landings added)
    "examples/library.arch",
  ],
  [
    "f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195", // net room stamps and basis note (was 1c510145); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b3d62967); RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was b5bbeb04)
    "1e14911fff919fc823640e5ae8f1cf66c369950279151d844eb4f12309226cc5", // RM9.516: the workshop's outer size in materials.arch's comment, 16300 to 16215, same length (was 917d7aee). SR7.34 review m1: the example's stale legend comment reworded at the same length (only rows hashing its source move) (was ebd76a68)
    "examples/materials.arch",
  ],
  [
    "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6", // net room stamps and basis note (was add9b13a)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 581493cd)
    "a72166e067573e40945a4da25e9441b148a58a333c5e4098327eccb58fdb0c1d",
    "examples/museum-wing.arch",
  ],
  [
    "c351a53ad16aae5c3d0031b7e9a559b710494da6f63de63d2e7314a86d14d479", // RM1.3c: museum-wings' two main leaves are one doorway (was 6ba8e1e8). net room stamps and basis note (was 4acccb8e)
    "5138c8eb05d19204ef65fa34ac995bd1e465d387b82a5bb77c9023a383fd5cd8",
    "examples/museum-wings.arch",
  ],
  [
    "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3", // Net stamp precision (was 65efe54e). net room stamps and basis note (was bf1d425c). RM9.45 round 4: half-up net rounding (was 04de0961)
    // CO.1: the parse holds the 5 `size` clauses the example now writes; without them, offsets mapped back, it is the parse pinned here (was 939b54bd)
    "b03609154b4439003583696a97f6728d05ecdf87f269125deb6190c2bb949dd1",
    "examples/museum.arch",
  ],
  [
    "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5", // net room stamps and basis note (was 8c47e263)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was b4c2ad1d)
    "95e94b8411ed83b82f45d8eeeb725d43659b5cd69f030f8c85d7f61455a09397",
    "examples/one-room.arch",
  ],
  [
    "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce", // net room stamps and basis note (was 8fe64d76); RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
    "b48f5d07618729f9aac460ad79a1716fe4aa31a84344c515dc103025173c3946", // RM-D228, RM9.124 (4) B (was 1cb3caef): the example declares `paper A4 landscape` (was a4d1f8cf): the example's comment lines cut
    "examples/parametric.arch",
  ],
  [
    "7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f", // RM9.299: fridge redrawn (was 1d151495). single rounding of room stamps (was 1d151495); net room stamps and basis note (was c6d08be2); SR7.37 (was effc9993; tag fill); CV11-examples (was bf127fd8): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 9152d151)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 7166b9fa)
    "2134258e7cc4b3822ee52f78ac7d22712881037479af0c0cbd22f40fcfd6a600", // CV11-examples (was 8ab3a59a): example source edited (hob landings added)
    "examples/practice-office.arch",
  ],
  [
    "f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19", // RM9.299: fridge redrawn (was 10e13b28). net room stamps and basis note (was 28d82677); CV11-examples (was d99a898c): example source edited (hob landings added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 7e457015)
    "4e67ba5a790a77d233449c760163b85d7c9ee24207e287646f03e58bc30e4e5e", // CV11-examples (was 5b148e27): example source edited (hob landings added)
    "examples/relational.arch",
  ],
  [
    "c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7", // RM9.299: fridge redrawn (was 793b3090). net room stamps and basis note (was 42e944e1); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f173b82); SR7.32 (was b73fe28b); SR.15 (was 5fd914bb); CV13 (was f0f4a5aa): example source edited (chairs added); CV11-examples (was b7fc3b7f): example source edited (hob landings added)
    // CO.1: the parse holds the `size` clause the example now writes; without them, offsets mapped back, it is the parse pinned here (was 32255022)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was efcd3520)
    "bf8c7fdee62029cb6ff7d6d04f89ce56b2baea64bd74359ae2f83f8a0b34f235", // SR7.32 (was da465ad0): example header comment reworded at the same byte length, the AST digest only; CV13 (was a6ed253f): example source edited (chairs added); CV11-examples (was 4a222c2f): example source edited (hob landings added)
    "examples/remodel.arch",
  ],
  [
    "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f", // issued sheet note (was 27e4713c); net room stamps and basis note (was a269821b); SR7.37 (was 708332c1; tag fill)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was bc6256ca)
    "eebbd9ac71949d2ad54f384d589bf1fad876635129a692c9af67f3f912e20be5", // parse retains the revised window-width note (was afd2570d)
    "examples/sheet-notes.arch",
  ],
  [
    "f3deb3986fbdd561c38aaf6cd5f3ba6e8f0002f95523eef01dbf4e1182d4e7c8", // RM9.516: a default sill is marked `sill_default` (was 86c46b0f). RM9.438: example source edited (was 15eb6948). RM9.299: dishwasher, fridge redrawn (was fa34161f). Net stamp precision (was fa34161f). net room stamps and basis note (was dae2e3af); SR7.1a: `dims auto rooms` replaces the hand dims but the shopfront's; the west overall dim moved to the outer slot (was 21b0447e); SR7.37 (was 615cc422; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove to the free west end of the oven bank, between two 400 mm counters (was 6b7465f7). RM9.45 round 4: half-up net rounding (was bc9c9712)
    "20b0bea21816675a73b73934ee4c6ae777ec0a18156510b6255eedd9dd88ee38", // RM9.438: example source edited (was 3b1e19aa). SR7.1q (was f74c6640): example comments reworded at the same byte length, the AST digest only; SR7.1a: `dims auto rooms` replaces the hand dims but the shopfront's; the west overall dim moved to the outer slot (was 1cbc4c44); CV11 examples step 2 (hob landings): the stove to the free west end of the oven bank, between two 400 mm counters (was 339b519f); review of #1279 (MINOR-1): a blank line and a comment before the landing counter(s) written last, so the AST spans after them shift (the parse digest only; SVG, describe and lint byte-identical) (was 0ceac945)
    "examples/showcase/cafe-bakery.arch",
  ],
  [
    // folding_screen footprint was transposed (SR2b review): `rotate 90` added (was 6875ae3c)
    "d4033d00f3cee54ebe63b34bae8cb3b6b59a11df66799a055ff562ea00cef0de", // RM9.516: a default sill is marked `sill_default` (was cb47d9a5). RM9.438: example source edited (was 34ea0345). RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d). RM9.299: vanity redrawn (was 3cb8c464); RM9.299: the bidet redrawn (was ce3110e0); Net stamp precision (was ce3110e0). net room stamps and basis note (was f71e0122); SR7.1a: `dims auto walls`, with the overall dims and the south jamb chain kept by hand; balcony pieces moved south (was 1c8ee8e3); SR7.37 (was c2d865d0; label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): a 400 mm counter between the stove and the oven; the oven and microwave 400 mm along the run (was 23ac1b97). RM9.45 round 4: half-up net rounding (was 91c69802)
    // folding_screen footprint was transposed (SR2b review): `rotate 90` added (was a0939d8c)
    "6000dca9049c00363049ba869680849f93a4cd12a69e5f29c796dc270f7da5c8", // RM9.438: example source edited (was 7d437fb1). SR7.1a: `dims auto walls`, with the overall dims and the south jamb chain kept by hand; balcony pieces moved south (was 0b6972b7); CV11 examples step 2 (hob landings): a 400 mm counter between the stove and the oven; the oven and microwave 400 mm along the run (was 9942236e); review of #1279 (MINOR-1): a blank line and a comment before the landing counter(s) written last, so the AST spans after them shift (the parse digest only; SVG, describe and lint byte-identical) (was edf96cc2)
    "examples/showcase/city-apartment.arch",
  ],
  [
    "7e95cdd5044f924e1d532bf8495f3ff3967c29ecd445508fcf9cea9152c509df", // RM9.516: a default sill is marked `sill_default` (was c5ad0b54). RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9). RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99). RM9.438: example source edited (was 330b8458). RM9.299: dishwasher, fridge redrawn (was 008ddfd0). RM9.299: bunk_bed and crib redrawn (was bb73aa8a); RM9.299: the bicycle redrawn (was 310ea148); net room stamps and basis note (was 3ba4f14f); SR7.1a: `dims auto rooms`, with the street-side dims kept by hand; garden pieces moved clear of the chains (was 2dc4b6ac); SR7.37 (was 62335792; label mask); SR2: new showcase file, measured on this tree
    "6955f30689fa218ab323425f2f23ff44f13d8bcba124ef4b1676168aeb7c5050", // RM9.438: example source edited (was 17fe4162). SR7.1a: `dims auto rooms`, with the street-side dims kept by hand; garden pieces moved clear of the chains (was 7f35ef86)
    "examples/showcase/courtyard-home.arch",
  ],
  [
    "e219ae57f5687c0d42adfdc42bf476a0f7f78d1c57bd7403b3a0c8bbfc6c0e07", // RM9.516: a default sill is marked `sill_default` (was b30109ef). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 91c3a002). net room stamps and basis note (was 0a602fe6); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was db65ff0c); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 628a5ef4); SR7.73: lounger drawn along its length (was df64c6e5); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 0912d24a); SR7.37 (was 0dbfd664; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was eeb0c4d8)
    "272ddacdb358b263118dce8cb6eaa476fee7b97d860903aadb0b291528fb7470", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 9479fff7); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was dfc9da52); SR7.73: lounger drawn along its length (was 4c7b19f6); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 33e52357)
    "examples/showcase/drafting-sheets.arch",
  ],
  [
    "c5c7c2b40e264b888cf8608c903bedcdb38b8f4383fbf0281ab15950c3a10436", // RM9.516: a default sill is marked `sill_default` (was 7f28799e). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cd4f5362). net room stamps and basis note (was 1f4a71b3); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 7f1a20d5); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was bfc43aff); SR7.73: lounger drawn along its length (was 9b01af9b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a8561e09); SR7.37 (was 972da9f1; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5008a9c6)
    "03e5cd5b1775bab9da172109df9e1d84b3beb255e9147d7e5d500a523fb35d29", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 9974097d); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 6bb15c5c); SR7.73: lounger drawn along its length (was 7139da35); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 7675767c)
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],
  [
    "5801545b5751999d6e6293ef71b1c962b38bcc13c61e9560148f80505114081a", // RM9.516: a default sill is marked `sill_default` (was a29729b7). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was fce3b93f). net room stamps and basis note (was d916c49f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 0e0485e4); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 5489b174); SR7.73: lounger drawn along its length (was 5437aee8); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a4beca2a); SR7.37 (was 14904264; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5dc7440e)
    "4e123eccfab04507739349b3bb4bd7876a8fdc1591127d027f95528906b1b77d", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 75f45d09); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2c5a6b89); SR7.73: lounger drawn along its length (was 1ced7fee); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 34fd013d)
    "examples/showcase/drafting-sheets.dark.arch",
  ],
  [
    "b421ac93eafcd5daa5b860fb927d263fc3bb9cb0f3cf49cbc849b172c4e3b90d", // RM9.516: a default sill is marked `sill_default` (was 54e75c6e). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6fa2e562). Net stamp precision (was 6fa2e562). net room stamps and basis note (was bcb4553f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 57b5800e); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2bb6eb0c); SR7.73: lounger drawn along its length (was a5f4d0e3); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 196e86df); SR7.37 (was a6150940; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was d87474ee). RM9.45 round 4: half-up net rounding (was d0715b5b)
    "f03b6927c816327329533003e8bd6adbef1056c8cc94e27c37e3593b1cea5831", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was bf94308d); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was c4f11e22); SR7.73: lounger drawn along its length (was f7ae3734); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was e6d73765)
    "examples/showcase/drafting-sheets.materials.arch",
  ],
  [
    "514bb1f4741fc4a6b4dadec4e934278cf867499220b4610498106bae5ed1c3b9", // RM9.516: a default sill is marked `sill_default` (was ca8eedb9). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4678d85d). net room stamps and basis note (was 37ad37e0); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 8fec2183); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was a654638e); SR7.73: lounger drawn along its length (was ff15286a); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 35af4f7f); SR7.37 (was 6b5cc3a2; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 40a5bfaf)
    "caceb558af575cf9178947887727886760111dc9acb9784101c1ece2d704f7aa", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 89da1186); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 11b757ad); SR7.73: lounger drawn along its length (was 7add3a40); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 63efc3d5)
    "examples/showcase/drafting-sheets.mono.arch",
  ],
  [
    "58c3bc7af9daf9eafd39bd8ce686e0cd57b8198e587cbf34b2331910a1959a86", // RM9.516: a default sill is marked `sill_default` (was df090789). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 16efdcc4). net room stamps and basis note (was e3190045); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 363e17f0); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 77556c4d); SR7.73: lounger drawn along its length (was 4b7fa2ab); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 9ade50cb); SR7.37 (was 77b7a1fb; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was b8f4856f)
    "efe99f1936fb16e85e7608fe7e9e0c42d71f5d688f64c6748647821f744f22ab", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 053bc6a1); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 1ac56d84); SR7.73: lounger drawn along its length (was df823c01); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 4ff2f791)
    "examples/showcase/drafting-sheets.presentation.arch",
  ],
  [
    "886a0e63d0ca70d06748403fb1c5255e004a0effe190fc3e5c49330e6cbc3d27", // RM9.516: a default sill is marked `sill_default` (was 6be1348e). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6aba76a8). net room stamps and basis note (was 07ff37d4); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 46155d99); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 8f6c88e8); SR7.73: lounger drawn along its length (was 54c46efe); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f4fbb09); SR7.37 (was 07fde798; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6f75b7ed)
    "c6801901d7c6413e8ff5732c547cad682294a06bce1c94d428af0fa2a5e638a6", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 664d6765); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 847941e1); SR7.73: lounger drawn along its length (was 9e2cf1d2); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 9015b3c0)
    "examples/showcase/drafting-sheets.rendered.arch",
  ],
  [
    "fab7ce4ae50bb124c0fdbaf100b0d54324af2c1be533859f02b2f614eb3db920", // RM9.516: a default sill is marked `sill_default` (was 7c4437e9). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a749d4c0). net room stamps and basis note (was 2db768ab); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was e343573a); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 0cd344e4); SR7.73: lounger drawn along its length (was ec3a4418); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 72136a1e); SR7.37 (was 59bf4eba; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6ec7c392)
    "6ce2f0a1cad89bd4e35f83b38433b4a8b90e18d80a5224982472ec994bd6a044", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 98b8fc8c); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 8f6ae799); SR7.73: lounger drawn along its length (was d2059018); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was fae81de7)
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],
  [
    "9de93ceba458aadad6f99f12364095817f88ffb3acc3ead69510800849df5f8c", // RM9.516: a default sill is marked `sill_default` (was b87003b5). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b24128d3). net room stamps and basis note (was aa1655d8); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was eff91b73); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 93251928); SR7.73: lounger drawn along its length (was 94a608bc); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was dba31cd3); SR7.37 (was 54a22336; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 7928cfa9)
    "1b6402aea95daa43c760baf735d27b88034ecfc60c1c9c913a49dda3b465a478", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was d767c5b1); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was a8541408); SR7.73: lounger drawn along its length (was d5b2ae92); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 920b8720)
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],
  [
    "f78b325e4dbb6a96c5955b086686be42d7dd92accd7799c4623b4b69c937555b", // RM9.516: a default sill is marked `sill_default` (was 7d660985). RM9.299: fridge redrawn (was ae036a3e). net room stamps and basis note (was 4907f8d6); SR7.1a: `dims auto all` replaces the hand dims; two trees smaller and moved clear of the chains (was 8444f5c7); SR2c: new showcase file, measured on this tree; re-measured after review round 1 (quay stair, core doors, balustrade a partition)
    "98b8b41dfe9bfae289f708044f4c66f2dd611204c53cbd108ec0f8f6cdeb81c9", // SR7.1a: `dims auto all` replaces the hand dims; two trees smaller and moved clear of the chains (was 02eaddb0)
    "examples/showcase/ferry-terminal.arch",
  ],
  [
    "bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613", // net room stamps and basis note (was 848f4163); SR7.38 (was c73f0e2b; thickness figure outside its unchained wall); SR2: new showcase file, measured on this tree
    "ddbf456e41bb037b97b633c268b325feec8aaa7d80c1b69fcb9cdf6b79ef13c0",
    "examples/showcase/first-room.arch",
  ],
  [
    "6daa41ed864cfde5f0cf7beb9f89d534c43f5f5749b75625d53db6534bbdd134", // RM9.516: a default sill is marked `sill_default` (was f071aba6). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 835da8c9). net room stamps and basis note (was cc477f1c); SR7.1a: `dims auto rooms`, with the overall dims and the garden jamb chain kept by hand; terrace set, lounger and motorcycle moved (was 66e25b3e); SR7.73: lounger drawn along its length (was 32856312); SR7.37 (was 1b205086; label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the fridge-side counter 400 mm (was 600), the stove 200 mm along, a 400 mm counter before an 800 mm sink (was 1000) (was 7161e5ea)
    "e17a1b44ac7e291f7fc0cefd8c71177ea22e98c869e43627758a63ceed021ea7", // SR7.1a: `dims auto rooms`, with the overall dims and the garden jamb chain kept by hand; terrace set, lounger and motorcycle moved (was 113a72ed); SR7.73: lounger drawn along its length (was 7eff2940); CV11 examples step 2 (hob landings): the fridge-side counter 400 mm (was 600), the stove 200 mm along, a 400 mm counter before an 800 mm sink (was 1000) (was f206bd62); review of #1279 (MINOR-1): a blank line and a comment before the landing counter(s) written last, so the AST spans after them shift (the parse digest only; SVG, describe and lint byte-identical) (was 60b53863)
    "examples/showcase/garden-cottage.arch",
  ],
  [
    "5845f0d3682e756f0c48a8d9cfb283dbee2e38d79e1c9e9be35c3728323e1b82", // RM9.299: fridge redrawn (was 8a2d4f86). net room stamps and basis note (was 1907b70b); SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 4877f365); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 8598636c); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 9a0362f3); SR7.1 (was 2d2ec221; chains stand off the building, not the ground); SR7.37 (was f71aacc2; label mask); CV13 (was 54adc1b8): example source edited (chairs added)
    // CO.1: the parse holds the `size` clause the example now writes; without them, offsets mapped back, it is the parse pinned here (was 03e2e2c2)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was d73f013d)
    "65a3eef87cda5454a616ab6810a5fd948ab1cf3a78eae1cb09b259ebe1ee510d", // SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 1346c233); CV13 (was ad0129d5): example source edited (chairs added)
    "examples/showcase/garden-courtyard.arch",
  ],
  [
    "067cdd63786ca4f7a3cd0696f88e3237a11c9612dcb71e426d3c213f8d8db547", // RM9.516: a default sill is marked `sill_default` (was 5bcb330a). RM9.299: fridge redrawn (was a334e747). net room stamps and basis note (was 85f34624); SR7.1a: `dims auto all` replaces the hand dims; two west trees smaller and moved clear of the chains (was 16174e47); SR7.37 (was 66eda22a; label mask); SR2: new showcase file, measured on this tree
    "c0f6bbdac1ac32d798cd20150362cacbeee515dab1a612ac342d7f39e547ba15", // SR7.1a: `dims auto all` replaces the hand dims; two west trees smaller and moved clear of the chains (was fc2a34c6)
    "examples/showcase/health-centre.arch",
  ],
  [
    "50de1864dd0a5dbf282c359c2d6ea54ed2a49a55afd6faf4d4a28fd7ffd79eb0", // RM9.516: a default sill is marked `sill_default` (was 4c4b7093). RM9.299: dishwasher, fridge redrawn (was d3cf8af6). RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015); Net stamp precision (was 6799f296). single rounding of room stamps (was a84c5015); net room stamps and basis note (was 043613a0); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 20efc1a2); SR7.37 (was cfb882a2; label mask); SR2: new showcase file, measured on this tree. RM9.45 round 4: half-up net rounding (was f9989af0)
    "f60e86c82c1a94325305f05af4fdbfa5405ef3ee3f8dad90f29bc8026cb1e1b1", // RM9.138: the example's comment on the derived rail corrected at the same length, and this digest reads the source text (was 83f7b446). RM9.133: balcony rail written out on its three free sides, none along the door (was 5fd8ea57); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 6a0bd017)
    "examples/showcase/kit-of-parts.arch",
  ],
  [
    "50de1864dd0a5dbf282c359c2d6ea54ed2a49a55afd6faf4d4a28fd7ffd79eb0", // RM9.516: a default sill is marked `sill_default` (was 4c4b7093). RM9.299: dishwasher, fridge redrawn (was d3cf8af6). RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015); Net stamp precision (was 6799f296). single rounding of room stamps (was a84c5015); net room stamps and basis note (was 043613a0); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 20efc1a2); SR7.37 (was cfb882a2; label mask); SR2: new showcase file, measured on this tree. RM9.45 round 4: half-up net rounding (was f9989af0)
    "42e93d06fb1ecfe71b0100fc77382ba2d552ca7be903c10267204838200bfc47", // RM9.138: the example's comment on the derived rail corrected at the same length, and this digest reads the source text (was 68428748). RM9.133: balcony rail written out on its three free sides, none along the door (was 7083b6b5); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was b1d1c2a2)
    "examples/showcase/kit-of-parts.inline.arch",
  ],
  [
    "3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab", // SR2: new showcase file, measured on this tree
    "ad49d5bb8efc0236c740cf6f7222e981fd0f9617a4a25a2d6a1e1dba78cfd195",
    "examples/showcase/lib/bathrooms.arch",
  ],
  [
    "55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6", // SR2: new showcase file, measured on this tree
    "b22809623b3daa9407a49a84024e4e72c9bf283d15609fc09353e1a211312f35",
    "examples/showcase/lib/furniture-sets.arch",
  ],
  [
    "5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165", // SR2: new showcase file, measured on this tree
    "f8e8cd1cd53c60bfea38e156086ff2846f56989bb2e9ffd04984e9fc1aca9583",
    "examples/showcase/lib/kitchens.arch",
  ],
  [
    "5b1d2ad0761ec492ebc628eadb62dfac9034ddd9f8f681d298e78495ca1ae207", // RM9.516: a default sill is marked `sill_default` (was fea2963c). RM9.299: fridge redrawn (was ab9bf8a5). Net stamp precision (was 68dd8974). single rounding of room stamps (was ab9bf8a5); net room stamps and basis note (was bb81252a); SR7.1a: `dims auto all` replaces the hand dims; section A lengthened; three chairs a reading table; the room label placed (was 33ab4ccb); SR7.2: upper storey drops the lot line and its frame (was 02a33d4c); SR7.37 (was 757767d0; label mask); SR2: new showcase file, measured on this tree. RM9.45 round 4: half-up net rounding (was b8b0bc48)
    "60b1adc3da7b343ce2243c0bd71e3676f5671f9670c42328d49e4297c6f6d98e", // SR7.1a review of the dims auto showcase: the reading-room comment says what the R4500 call-out crosses, two lines longer, so the AST's byte spans after it shift (the parse digest only; the surface digest is unchanged) (was 9efcfdd0); SR7.1a: `dims auto all` replaces the hand dims; section A lengthened; three chairs a reading table; the room label placed (was 4d22d065); review of #1152: the void comment states when 3D cuts a void as one hole (was 01bf7950); comment corrected: a polygon void in a round room cuts true in 3D since SR8.1 (was 9e88899f)
    "examples/showcase/library-pavilion.arch",
  ],
  [
    "2e17a312a93ac1ae0b3dfd33d1859664a5ad4c2689a15a7e46209dc4dee1faa0", // RM9.516: a default sill is marked `sill_default` (was 848a7c7d). RM9.438: example source edited (was bb22ad57). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was df63aca9). net room stamps and basis note (was a907341f); SR7.1a: `dims auto all` replaces the hand dims (was 77bcc192); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 2021a6aa); SR7.32 (was ef2b5e8a; re-taken in review: the in-line infill drawn its own length); SR7.37 (was 536fdcf6; label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was 1c774ce9)
    "4e959f8864dbd2d8d1daefb69dd4455edff83d26edad1e79363764533825a97d", // RM9.438: example source edited (was 4d5ff4ea). SR7.1a: `dims auto all` replaces the hand dims (was 222ed784); SR7.32 (was c974441e); CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was 27366e9b); review of #1279 (MINOR-1): a blank line and a comment before the landing counter(s) written last, so the AST spans after them shift (the parse digest only; SVG, describe and lint byte-identical) (was 54fb91d9)
    "examples/showcase/renovation.arch",
  ],
  [
    "8568f6eb92a2517dcc15900586d4189195a14fe66f61935a6136ec1b8cfd2417", // RM9.516: a default sill is marked `sill_default` (was 662f3280). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 27899b44). net room stamps and basis note (was fa8e1259); SR7.1a review of the dims auto showcase: the car 150 mm west in its drive, off the site line (was 6da9b624); SR7.1a: `dims auto all` replaces the hand dims; sections A and B lengthened; car, gate, two trees and the dining set moved (was 5d158a8d); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 2b4d62bf); review of #1152: two stools on the hob-free half of the island (were three, one across from the hob); dims comment made exact (was 0e97ba07); SR7.73: lounger drawn along its length; the kitchen cooks on an `island` where a `bar_counter` stood in, its wall hob and hood gone; dims comment corrected (was de50df0b); SR7.2: upper storey drops the lot line and its frame (was d06a82fd); SR7.37 (was 739d0f70; label mask); SR2: new showcase file, measured on this tree
    "7113886804e23b0117584c0ae0aa46503bee6dd61394cf4d562147a4ffe92bd0", // SR7.1a review of the dims auto showcase: the car 150 mm west in its drive, off the site line (was f34b5322); SR7.1a: `dims auto all` replaces the hand dims; sections A and B lengthened; car, gate, two trees and the dining set moved (was 83ab4e10); review of #1152: two stools on the hob-free half of the island (were three, one across from the hob); dims comment made exact (was a183eaa1); SR7.73: lounger drawn along its length; the kitchen cooks on an `island` where a `bar_counter` stood in, its wall hob and hood gone; dims comment corrected (was d0bc742d)
    "examples/showcase/riverside-house.arch",
  ],
  [
    // SR7.8 (was 24041f74 on main): example source edited, separate chairs drawn twice round dining_table (W_SEAT_DRAWN_TWICE, SR7.8): the four chairs round each ground-floor dining_table removed; the old source gives 24041f74 with the rule out of LINT_RULES and 105cf44f with it
    "5f2ba23ba3c94daf23d7062d6b08f67cf69a3439059980654d6d9dd60d48b192", // RM9.516: a default sill is marked `sill_default` (was 6d6e8c88). RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c). RM9.299: fridge redrawn (was 6294fee6). RM9.299: the bicycle redrawn (was 70350e50); net room stamps and basis note (was be73bb4f); SR7.1a: `dims auto all` replaces the hand dims; a bicycle 100 mm nearer the street (was 002760cc); SR7.2: upper storey drops the lot line and its frame (was f605e64f); SR7.37 (was c02d25fe; label mask); SR2: new showcase file, measured on this tree
    // SR7.8 (was 500d2c61): the same source edit, four `furniture chair` statements removed from `ground`
    "7794e0ccbe89a01845978b03b911fb2af66f5422b3ae1229ba26e03f6049af25", // SR7.1a: `dims auto all` replaces the hand dims; a bicycle 100 mm nearer the street (was 85b4cac5)
    "examples/showcase/row-houses.arch",
  ],
  [
    "39cb26beb93a2f3cef14e81fd83243c9771885604072a627d066dfd599daf2d6", // RM9.516: a default sill is marked `sill_default` (was d1c4d7eb). RM9.469: rack, two pods, one WC moved off columns (was 2254dad0). RM9.299: dishwasher, fridge redrawn (was fc7069f8). net room stamps and basis note (was 40aac189); SR7.1a: `dims auto all` on A2 landscape (was A3) replaces the hand dims; its W_DRAWING_OVERFLOW is gone (was f1c37768); SR7.1e (was ed9d92cb): the sheet fit now reserves the margin its axis bubbles take past the `dims auto` chains, so `describe().sheet.drawing_fits` is false and `W_DRAWING_OVERFLOW` reports 110 mm down, as much as its A3 page grows (it grew with no warning before); SVG and lint() unchanged; SR7.37 (was fc41587c; label mask); SR2: new showcase file, measured on this tree; SR7.1h (was 9aefcf06): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first), still 110 mm down; SVG and lint() unchanged
    "5c6798d92c2a370c5cdf4662a9f9c9d85f1f45d1e516c4271530eba8de95ea76", // RM9.469: rack, two pods, one WC moved off columns (was ab2f77b7). SR7.1a: `dims auto all` on A2 landscape (was A3) replaces the hand dims; its W_DRAWING_OVERFLOW is gone (was 3942510f)
    "examples/showcase/studio-office.arch",
  ],
  [
    "a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef", // RM9.299: fridge redrawn (was 596c87df). net room stamps and basis note (was 92e5f9d0); CV11-examples (was b64f7234): example source edited (hob landings added)
    "91a7d52a95cc7a5567218bdc08f6703442e785876ba6b3d098dec1bf20a3f083", // RM9.211 (was 20c91dd1): header comment corrected, comment only at the same byte length (owner approved the re-pin, 2026-12-18); the payload pin above is unchanged; CV11-examples (was b148bf3f): example source edited (hob landings added)
    "examples/studio.arch",
  ],
  [
    "bef0c426d1b071eef76833e7e63264383009bd5a018ceeb9e5391ecc5fb9790d", // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 590c3bbd). RM9.299: fridge redrawn (was 84613296). Net stamp precision (was 5d42ac0c). single rounding of room stamps (was 84613296); net room stamps and basis note (was fa5792f3); CV08 (was 6667da00): example source edited (sofa turned to face the room); CV11-examples (was 3e8d6696): example source edited (hob landings added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 3d73f2d0)
    "47f52f88fca5c36e2b5b3db62967bacd8e710fc83c2bb414bfa7de5e753e4c38", // CV08 (was 4833269d): example source edited (sofa turned to face the room); CV11-examples (was 293020ff): example source edited (hob landings added)
    "examples/terrace-row.arch",
  ],
  [
    "37de6948c98db6033c6ab4186d046c7250cbf5d84114f452f95faa4e05fb5ad4", // RM1.5b: a printed negative half rounds away from zero (was b560bb35). net room stamps and basis note (was cd70df9b)
    "2f0d2f5cfc6554329a83ecb771ca74b3f5003b8e2a740a90afcd45acbe2a4ccb",
    "examples/themed.arch",
  ],
  [
    "cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b", // RM9.438: example source edited (was 2007cec1). RM9.299: fridge redrawn (was e3b75eb1). net room stamps and basis note (was 23afd6e9); CV11-examples (was 7dec52e5): example source edited (hob landings added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was f9d5547a)
    "a285b1eef527f10f7f0d15d83c6a03921b16953fa77fcf7e2672e113155345d9", // RM9.438: example source edited (was 9fd791a6). CV11-examples (was 7bbc5132): example source edited (hob landings added)
    "examples/tiny-house.arch",
  ],
  [
    "ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453", // RM9.299: fridge redrawn (was a8048bf0). net room stamps and basis note (was 1de04443); SR7.38 (was 15b7dca5; thickness figure outside its unchained wall); RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3657648f): example source edited (chairs added); CV08 (was 3395a3eb): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was e51de067); CV11-examples (was 42be4e4d): example source edited (hob landings added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 355d36bd)
    "9e5d64a8cd5ccc2a718a36deac5de8c926a0ca8ee8713cd470aa48f40ba22c58", // CV13 (was 15248124): example source edited (chairs added); CV08 (was fe053841): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was b1a3d925); CV11-examples (was 2a4a5862): example source edited (hob landings added)
    "examples/townhouse.arch",
  ],
  [
    "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de", // net room stamps and basis note (was 649e39d3)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 1d864acd)
    "9f31aba2701e1be11a7bf5205e4503d92e92c6e455e1510a358b30ad81663e3a",
    "examples/transit-hall.arch",
  ],
  [
    "00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c", // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a). net room stamps and basis note (was 547f1250); SR7.38 (was 4278a96b; thickness figure outside its unchained wall); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 4d2fb9dc)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 9846048e)
    "031d280d381c88f85f342f381f5cd82c20ba76c500b6f50b31070bf8f3371d6d", // CV14: example source edited (stairwell void added) (was c73923d7)
    "examples/turning-stair.arch",
  ],
  [
    "ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473", // RM9.299: fridge redrawn (was faa904f4). net room stamps and basis note (was 9c7b7d3e); CV13 (was fe871cbb): example source edited (chairs added); CV11-examples (was 6393e032): example source edited (hob landings added)
    // CO.1: the parse holds the `size` clause the example now writes; without them, offsets mapped back, it is the parse pinned here (was a1f390c9)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was f38a7543)
    "16a4f11564990e8885570e1031f7fa43cd7dd81bc15580f328db24a15750230d", // CV13 (was 5d492952): example source edited (chairs added); CV11-examples (was 3b728bc5): example source edited (hob landings added)
    "examples/two-bed.arch",
  ],
  [
    "02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a", // RM9.516: a default sill is marked `sill_default` (was e40b0696). RM9.438: example source edited (was 626ffd42). RM9.299: fridge redrawn (was b021c696). net room stamps and basis note (was 9eb43412); RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 92a71843): example source edited (hob landings added)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was a2400915)
    "f34b962e4e15f2a7339e81be70d33da7670dacddf892fd45fe9dcb90372a3489", // RM9.438: example source edited (was 72381bca). CV11-examples (was 26bcf83d): example source edited (hob landings added)
    "examples/two-storey.arch",
  ],
];

suite("clause order: the byte-identity law", () => {
  it("has one row for every .arch under examples/", () => {
    expect(BASELINE.map((r) => r[2])).toEqual(archFilesUnder(ROOT, "examples"));
  });
  for (const [surface, ast, file] of BASELINE) {
    it(`${file} parses, draws, describes and lints as before`, () => {
      const src = readFileSync(join(ROOT, file), "utf8");
      expect(astDigest(API, src)).toBe(ast);
      expect(surfaceDigest(API, src, join(ROOT, file))).toBe(surface);
    }, 30_000);
  }
});

/** One bedroom with walls, and `body` on the lines after it. */
const plan = (body: string): string =>
  `plan "p" {\n  walls from rooms exterior 200 partition 100\n  room id=bed at (0,0) size 4000x4000 label "Bed"\n  ${body}\n}\n`;
const parseErrors = (src: string): string[] =>
  parse(src)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.code}: ${d.message}`);
const summary = (src: string): string => JSON.stringify(describe(src));
const lintCodes = (src: string): (string | undefined)[] => lint(src).map((d) => d.code);

/** `[the old order, the same statement in other orders]`. */
const REORDERED: [string, string[]][] = [
  [
    'furniture bed at (500,500) size 1500x2000 label "Bed" rotate 90 clear front 600 in bed',
    [
      'furniture bed at (500,500) size 1500x2000 rotate 90 label "Bed" clear front 600 in bed',
      'furniture bed at (500,500) label "Bed" size 1500x2000 rotate 90 clear front 600 in bed',
      'furniture bed at (500,500) size 1500x2000 clear front 600 label "Bed" rotate 90 in bed',
      'furniture bed at (500,500) in bed clear front 600 rotate 90 label "Bed" size 1500x2000',
    ],
  ],
  [
    "furniture bed in bed centered size 1500x2000 rotate 90",
    ["furniture bed in bed centered rotate 90 size 1500x2000"],
  ],
  ["furniture id=b1 bed at (500,500) size 1500x2000", ["furniture bed id=b1 at (500,500) size 1500x2000"]],
  [
    'furniture sofa at (500,500) size 2000x900 label "Sofa" rotate 90 mirror',
    ['furniture sofa at (500,500) mirror label "Sofa" size 2000x900 rotate 90'],
  ],
  [
    'room id=k at (4000,0) size 3000x4000 label "Kitchen" uses kitchen floor tile',
    [
      'room id=k at (4000,0) floor tile label "Kitchen" uses kitchen size 3000x4000',
      'room id=k at (4000,0) uses kitchen size 3000x4000 floor tile label "Kitchen"',
    ],
  ],
  ['room id=k right-of bed gap 0 size 3000x4000 label "K"', ['room id=k right-of bed gap 0 label "K" size 3000x4000']],
  [
    "door on bed.right at 50% width 900 hinge left swing inward head 2100",
    ["door on bed.right at 50% swing inward hinge left head 2100 width 900"],
  ],
  [
    "door id=d1 sliding on bed.bottom at 50% width 1600 slide left",
    ["door sliding id=d1 on bed.bottom at 50% slide left width 1600"],
  ],
  ["door pocket on bed.left at 50% width 800 open 0.5", ["door pocket on bed.left at 50% open 0.5 width 800"]],
  [
    "window id=w1 casement on bed.top at 50% width 1200 hinge left sill 900 head 2100",
    ["window casement id=w1 on bed.top at 50% head 2100 sill 900 hinge left width 1200"],
  ],
  ["window at (2000,0) width 1200 wall exterior sill 900", ["window at (2000,0) sill 900 wall exterior width 1200"]],
  ["opening on bed.top at 25% width 900 head 2100", ["opening on bed.top at 25% head 2100 width 900"]],
  // The kind word among a door's or window's clauses (backlog EV.8): the forms the live runs wrote.
  ["door id=d sliding on bed.bottom at center width 900", ["door id=d on bed.bottom at center width 900 sliding"]],
  [
    "door hinged on bed.bottom at center width 900 swing in",
    ["door on bed.bottom at center width 900 swing in hinged"],
  ],
  ["window casement on bed.top at center width 900", ["window on bed.top at center width 900 casement"]],
  [
    'outdoor id=d1 deck at (0,4200) size 4000x2000 label "Deck"',
    ['outdoor deck id=d1 at (0,4200) label "Deck" size 4000x2000'],
  ],
  [
    'outdoor balcony at (0,-1500) size 4000x1500 label "Balcony" rail top',
    ['outdoor balcony at (0,-1500) rail top size 4000x1500 label "Balcony"'],
  ],
  [
    'strip right at (0,6000) gap 0 height 3000 { room id=s1 size 3000 label "A" uses living floor tile }',
    ['strip right at (0,6000) gap 0 height 3000 { room id=s1 floor tile uses living label "A" size 3000 }'],
  ],
  [
    "wall id=w9 exterior thickness 200 { (0,7000) (4000,7000) }",
    ["wall exterior id=w9 thickness 200 { (0,7000) (4000,7000) }"],
  ],
];

suite("clause order: the list the spec reads", () => {
  it("ORDER_FREE_STATEMENTS is exactly the statements that call readClauses in src/", () => {
    const called = new Set<string>();
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (name.endsWith(".ts"))
          for (const m of readFileSync(p, "utf8").matchAll(/readClauses\(\s*(?:this\.)?ctx,\s*"(\w+)"/g))
            called.add(m[1]!);
      }
    };
    walk(join(ROOT, "src"));
    expect([...called].sort()).toEqual([...ORDER_FREE_STATEMENTS].sort());
    // Every listed statement has a reordered form pinned below.
    for (const k of ORDER_FREE_STATEMENTS)
      expect(REORDERED.some(([, others]) => others.some((o) => o.includes(k)))).toBe(true);
  });

  it("ID_AFTER_KIND_STATEMENTS is exactly the statements that call idAfterKind, and rule 6 names them", () => {
    const called = new Set<string>();
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (name.endsWith(".ts"))
          for (const m of readFileSync(p, "utf8").matchAll(/idAfterKind\(\s*ctx,\s*"(\w+)"/g)) called.add(m[1]!);
      }
    };
    walk(join(ROOT, "src"));
    expect([...called].sort()).toEqual([...ID_AFTER_KIND_STATEMENTS].sort());
    const rule6 = readFileSync(join(ROOT, "spec.llm.md"), "utf8")
      .split("\n")
      .find((l) => l.startsWith("6. "))!;
    for (const k of ID_AFTER_KIND_STATEMENTS) expect(rule6).toContain(`\`${k}\``);
    // And each one reads it there, cleanly.
    const forms: Record<(typeof ID_AFTER_KIND_STATEMENTS)[number], string> = {
      furniture: "furniture bed id=b1 at (500,500) size 1500x2000",
      door: "door pocket id=d1 on bed.left at 50% width 800",
      window: "window casement id=w1 on bed.top at 50% width 1200",
      outdoor: "outdoor deck id=o1 at (0,4200) size 4000x2000",
      wall: "wall exterior id=v1 thickness 200 { (0,7000) (4000,7000) }",
    };
    for (const k of ID_AFTER_KIND_STATEMENTS) {
      expect(parseErrors(plan(forms[k])), k).toEqual([]);
      const node = parse(plan(forms[k])).plan!.body.find((s) => s.kind === k);
      expect(node?.id, k).toMatch(/^[a-z]1$/);
    }
  });
});

suite("clause order: the reordered forms", () => {
  for (const [old, others] of REORDERED) {
    it(`reads the old order cleanly: ${old}`, () => {
      expect(parseErrors(plan(old))).toEqual([]);
    });
    for (const other of others) {
      it(`${other} is ${old}`, () => {
        const src = plan(other);
        expect(parseErrors(src)).toEqual([]);
        expect(summary(src)).toBe(summary(plan(old)));
        expect(lintCodes(src)).toEqual(lintCodes(plan(old)));
      });
    }
  }

  it("records a door's `slide` insertion point after the clauses that came before `slide`", () => {
    const door = (body: string) => {
      const src = plan(body);
      const node = parse(src).plan!.body.find((s) => s.kind === "door") as { slideSpan?: { start: number } };
      return src.slice(0, node.slideSpan!.start);
    };
    expect(door("door pocket on bed.left at 50% open 0.5 width 800").endsWith("width 800")).toBe(true);
    expect(door("door pocket on bed.left at 50% width 800 open 0.5").endsWith("width 800")).toBe(true);
  });

  it("records a furniture's `rotate` insertion point after its placement, `size` and `label`", () => {
    const at = (body: string) => {
      const src = plan(body);
      const node = parse(src).plan!.body.find((s) => s.kind === "furniture") as { rotateSpan?: { start: number } };
      return src.slice(0, node.rotateSpan!.start);
    };
    expect(at('furniture bed at (500,500) size 1500x2000 label "Bed" in bed').endsWith('"Bed"')).toBe(true);
    expect(
      at('furniture bed at (500,500) in bed label "Bed" clear front 600 size 1500x2000').endsWith("1500x2000"),
    ).toBe(true);
  });
});

/** `[statement, the duplicate clause's text, the first one's text]`: the duplicate is the LAST occurrence. */
const DUPLICATES: [string, string, string][] = [
  ['furniture bed at (500,500) size 1500x2000 label "Bed" size 1600x2000', "size 1600x2000", "size 1500x2000"],
  ["furniture bed at (500,500) size 1500x2000 rotate 90 clear front 600 rotate 180", "rotate 180", "rotate 90"],
  ['furniture sofa at (500,500) size 2000x900 mirror label "S" mirror', "mirror", "mirror"],
  ["furniture id=b0 bed id=b1 at (500,500) size 1500x2000", "id=b1", "id=b0"],
  ["furniture bed in bed centered size 1500x2000 in bed", "in bed", "in bed"],
  ['room id=k at (4000,0) size 3000x4000 label "A" uses kitchen label "B"', 'label "B"', 'label "A"'],
  ["room id=k at (4000,0) size 3000x4000 floor tile uses kitchen floor stone", "floor stone", "floor tile"],
  ["room id=k at (4000,0) size 3000x4000 size 3000x5000", "size 3000x5000", "size 3000x4000"],
  ["door on bed.right at 50% width 900 hinge left swing inward hinge right", "hinge right", "hinge left"],
  ["window on bed.top at 50% width 1200 sill 900 head 2100 sill 800", "sill 800", "sill 900"],
  ["opening on bed.top at 25% width 900 width 1000", "width 1000", "width 900"],
  ['outdoor balcony at (0,-1500) size 4000x1500 rail top label "B" rail left', "rail left", "rail top"],
  ['strip right at (0,6000) gap 0 height 3000 { room size 3000 label "A" size 4000 }', "size 4000", "size 3000"],
  ["door at (2000,0) width 900 wall exterior hinge left wall partition", "wall partition", "wall exterior"],
  // A second `id=`, around or after the kind word, on every statement that takes one there.
  ["furniture bed id=p0 id=p1 at (500,500) size 1500x2000", "id=p1", "id=p0"],
  ["door id=d0 pocket id=d1 on bed.left at 50% width 800", "id=d1", "id=d0"],
  ["window id=w0 casement id=w1 on bed.top at 50% width 1200", "id=w1", "id=w0"],
  ["outdoor id=o0 deck id=o1 at (0,4200) size 4000x2000", "id=o1", "id=o0"],
  ["wall id=v0 exterior id=v1 thickness 200 { (0,7000) (4000,7000) }", "id=v1", "id=v0"],
  // A second kind word (backlog EV.8), after one before `on` or after one among the clauses.
  ["door sliding on bed.left at 50% width 800 barn", "barn", "sliding"],
  ["door on bed.left at 50% width 800 pocket open 0.5 sliding", "sliding", "pocket"],
  ["window casement on bed.top at 50% width 1200 tilt", "tilt", "casement"],
  ["window on bed.top at 50% fixed width 1200 fixed", "fixed", "fixed"],
];

suite("clause order: a clause written twice is E_DUP_CLAUSE", () => {
  for (const [stmt, dup, first] of DUPLICATES) {
    it(stmt, () => {
      const src = plan(stmt);
      const out = compile(src);
      const dups = out.diagnostics.filter((d) => d.code === "E_DUP_CLAUSE");
      expect(dups).toHaveLength(1);
      const d = dups[0]!;
      expect(d.severity).toBe("error");
      expect(src.slice(d.span!.start, d.span!.end)).toBe(dup);
      expect(d.span!.start).toBe(src.lastIndexOf(dup));
      const rel = d.relatedSpans![0]!.span;
      expect(src.slice(rel.start, rel.end)).toBe(first);
      expect(rel.start).toBe(src.indexOf(first));
      // Reported, not thrown: the statement still parses, with its first value.
      expect(out.diagnostics.filter((x) => x.code === "E_PARSE")).toEqual([]);
    });
  }

  it("keeps the first value", () => {
    const node = parse(plan(DUPLICATES[0]![0])).plan!.body.find((s) => s.kind === "furniture") as {
      size: { w: { value: number } };
    };
    expect(node.size.w.value).toBe(1500);
  });
});

suite("clause order: a word that begins a statement stays one", () => {
  const kinds = (src: string): string[] => parse(src).plan!.body.map((s) => s.kind);

  it("`size = …` after a furniture line is an assignment, not a second `size`", () => {
    const src = plan('let size = 1\n  furniture bed at (500,500) size 1500x2000 label "B"\n  size = 3');
    expect(kinds(src).slice(-2)).toEqual(["furniture", "assign"]);
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("`rotate(…)` out of the old order is a component call, as it always was", () => {
    const src = plan("furniture bed at (500,500) size 1500x2000 clear front 600\n  rotate(1)");
    expect(kinds(src).slice(-2)).toEqual(["furniture", "instance"]);
    const node = parse(src).plan!.body.find((s) => s.kind === "furniture") as { rotate?: unknown };
    expect(node.rotate).toBeUndefined();
  });

  it("a required clause not yet read takes its parenthesised value; `=` still makes an assignment", () => {
    const door = parse(plan("door on bed.left at 50% hinge left width (900)")).plan!.body.find(
      (s) => s.kind === "door",
    );
    expect(door).toHaveProperty("width");
    // `size = 3` is not read as the room's size: the room is refused for lacking one, and says why.
    // (Recovery then skips to the next statement keyword, as it does after any failed statement.)
    const src = plan('let size = 1\n  room id=a at (4000,0) label "A"\n  size = 3');
    const err = parse(src).diagnostics.find((d) => d.code === "E_PARSE");
    expect(err?.message).toContain("reads as the start of a statement (`size = …` or `size(…)`)");
  });

  it("`rotate (90)` in the old order is still the clause", () => {
    const node = parse(plan("furniture bed at (500,500) size 1500x2000 rotate (90)")).plan!.body.find(
      (s) => s.kind === "furniture",
    ) as { rotate?: unknown };
    expect(node.rotate).toBeDefined();
  });

  it("a `wall` statement after an opening placed `at (x,y)` stays a wall", () => {
    const walls = [
      "wall exterior thickness 200 { (0,7000) (4000,7000) }",
      "wall id=w9 exterior thickness 200 { (0,7000) (4000,7000) }",
      // `id=` after the category (card CO-1): `wall <cat> id=` is a wall statement, never a clause.
      "wall exterior id=w9 thickness 200 { (0,7000) (4000,7000) }",
    ];
    const openings: [string, string][] = [
      ["door", "door at (2000,0) width 900 hinge left"],
      ["window", "window at (2000,0) width 1200 sill 900"],
      ["opening", "opening at (2000,0) width 900 head 2100"],
    ];
    for (const [kind, opening] of openings) {
      for (const wall of walls) {
        const src = plan(`${opening}\n  ${wall}`);
        expect(kinds(src).slice(-2), `${opening} / ${wall}`).toEqual([kind, "wall"]);
        expect(parseErrors(src), `${opening} / ${wall}`).toEqual([]);
        const node = parse(src).plan!.body.find((s) => s.kind === kind) as { wall?: string };
        expect(node.wall).toBeUndefined();
      }
    }
  });

  // RM9.142: an opening whose last clause is `width` has `wall` next in the old order, and the old
  // reading took a `wall` statement after it, on that line or the next, as that clause
  // (`E_PARSE … found "="`, or `Unknown statement "thickness"`).
  const LAST_WIDTH: [string, string][] = [
    ["door", "door at (2000,0) width 900"],
    ["window", "window at (2000,0) width 1200"],
    ["opening", "opening at (2000,0) width 900"],
  ];
  const WALL_STATEMENTS = [
    "wall id=stub partition thickness 100 { (2000,0) (2000,4000) }",
    "wall partition thickness 100 { (2000,0) (2000,4000) }",
    "wall partition id=stub thickness 100 { (2000,0) (2000,4000) }",
  ];

  it("a `wall` statement after an opening ending in `width` stays a wall, on its line or the next (RM9.142)", () => {
    for (const [kind, opening] of LAST_WIDTH) {
      for (const wall of WALL_STATEMENTS) {
        for (const sep of ["\n  ", " "]) {
          const src = plan(`${opening}${sep}${wall}`);
          const what = `${opening}${JSON.stringify(sep)}${wall}`;
          expect(kinds(src).slice(-2), what).toEqual([kind, "wall"]);
          expect(parseErrors(src), what).toEqual([]);
          const node = parse(src).plan!.body.find((s) => s.kind === kind) as { wall?: string };
          expect(node.wall, what).toBeUndefined();
        }
      }
    }
  });

  it("a component named `thickness` called after a `wall <id>` clause now reads as a `wall` statement (RM9.142)", () => {
    // The one reading that changed for a source that parsed before: `wall w1 [id=q] thickness(2)` was
    // the clause, then (an assignment and) a call, on any line. It is a `wall` statement's shape, so it
    // is now a wall statement, here one with no body (main: the opening, `wall` set, then the call).
    for (const [kind, opening] of LAST_WIDTH) {
      for (const sep of [" ", "\n    "]) {
        for (const tail of [" thickness(2)", "\n  thickness(2)", " id=q thickness(2)"]) {
          const src = plan(`component thickness(n) { }\n  ${opening}${sep}wall exterior${tail}`);
          const what = `${opening}${JSON.stringify(sep + tail)}`;
          expect(kinds(src).slice(-2), what).toEqual([kind, "error"]);
          expect(parseErrors(src), what).toEqual(['E_PARSE: Expected lcurly but found "}"']);
          const node = parse(src).plan!.body.find((s) => s.kind === kind) as { wall?: string };
          expect(node.wall, what).toBeUndefined();
        }
      }
    }
  });

  it("a `wall` with no name after an opening ending in `width` still reads as the clause, and fails there", () => {
    // Not a `wall` statement's shape, so the reading (and the error, half-typed in an editor) is the old one.
    for (const [, opening] of LAST_WIDTH) {
      const err = parse(plan(`${opening} wall`)).diagnostics.find((d) => d.code === "E_PARSE");
      expect(err?.expected, opening).toEqual(["<name>"]);
    }
  });

  it("the `wall` clause on the opening's own line, or wrapped onto a line of its own, is still the clause", () => {
    for (const [kind, opening] of LAST_WIDTH) {
      for (const sep of [" ", "\n    "]) {
        const src = plan(`${opening}${sep}wall exterior\n  ${WALL_STATEMENTS[0]}`);
        expect(kinds(src).slice(-2), JSON.stringify(sep) + opening).toEqual([kind, "wall"]);
        expect(parseErrors(src), JSON.stringify(sep) + opening).toEqual([]);
        const node = parse(src).plan!.body.find((s) => s.kind === kind) as { wall?: string };
        expect(node.wall, JSON.stringify(sep) + opening).toBe("exterior");
      }
    }
  });

  // A `wall` statement with a slip in it, on the line after an opening: read as the opening's `wall`
  // clause it was an `Unknown statement` past the clause, the clause's name taken for the opening's
  // wall. It is a wall statement, and reports what the same wall reports standing alone.
  const SLIPPED_WALLS = [
    "wall partition thicknes 100 { (2000,0) (2000,4000) }",
    "wall partition thickness100 { (2000,0) (2000,4000) }",
    "wall partition id=a id=b thickness 100 { (2000,0) (2000,4000) }",
    "wall id stub partition thickness 100 { (2000,0) (2000,4000) }",
    "wall partition 100 { (2000,0) (2000,4000) }",
    "wall partition { (2000,0) (2000,4000) }",
  ];
  /** The errors `wall` reports in `src`, each as its code, message and the text its span covers. */
  const errorsAt = (src: string): string[] =>
    parse(src)
      .diagnostics.filter((d) => d.severity === "error")
      .map((d) => `${d.code}: ${d.message} @ ${src.slice(d.span!.start, d.span!.end)}`);

  it("a slipped `wall` statement on the line after an opening is a wall, with its own diagnostic", () => {
    for (const wall of SLIPPED_WALLS) {
      const alone = errorsAt(plan(wall));
      expect(alone, wall).toHaveLength(1);
      for (const [kind, opening] of LAST_WIDTH) {
        const src = plan(`${opening}\n  ${wall}`);
        const what = `${opening} / ${wall}`;
        expect(errorsAt(src), what).toEqual(alone);
        const at = src.indexOf(wall);
        for (const d of parse(src).diagnostics) expect(d.span!.start, what).toBeGreaterThanOrEqual(at);
        expect(kinds(src).slice(-2), what).toEqual([kind, wall.includes("id=a id=b") ? "wall" : "error"]);
        const node = parse(src).plan!.body.find((s) => s.kind === kind) as { wall?: string };
        expect(node.wall, what).toBeUndefined();
      }
    }
  });

  it("the same slip on the opening's own line still reads as the clause, as it always did", () => {
    for (const [kind, opening] of LAST_WIDTH) {
      const src = plan(`${opening} ${SLIPPED_WALLS[0]}`);
      const node = parse(src).plan!.body.find((s) => s.kind === kind) as { wall?: string };
      expect(node.wall, opening).toBe("partition");
      expect(errorsAt(src)[0], opening).toBe('E_PARSE: Unknown statement "thicknes" @ thicknes');
    }
  });

  it("a wrapped `wall <id>` clause the statement's own clauses follow on its line is still the clause", () => {
    const cases: [string, string, Record<string, unknown>][] = [
      ["door", "door at (2000,0) width 900\n    wall exterior hinge left swing out", { hinge: "left", swing: "out" }],
      ["door", "door at (2000,0) width 900\n    wall exterior sliding", { doorKind: "sliding" }],
      ["window", "window at (2000,0) width 1200\n    wall exterior sill 900", {}],
      ["opening", "opening at (2000,0) width 900\n    wall exterior head 2100", {}],
    ];
    for (const [kind, text, fields] of cases) {
      const src = plan(text);
      expect(parseErrors(src), text).toEqual([]);
      expect(kinds(src).at(-1), text).toBe(kind);
      const node = parse(src).plan!.body.find((s) => s.kind === kind) as unknown as Record<string, unknown>;
      expect(node.wall, text).toBe("exterior");
      for (const [k, v] of Object.entries(fields)) expect(node[k], `${text} ${k}`).toBe(v);
    }
    // An assignment or a call after the wrapped clause, on its line, reads as it did: the clause, then the line.
    for (const tail of ["n = 2", "part(1)"]) {
      const src = plan(`let n = 1\n  component part(k) { }\n  door at (2000,0) width 900\n    wall exterior ${tail}`);
      expect(parseErrors(src), tail).toEqual([]);
      expect(kinds(src).slice(-2), tail).toEqual(["door", tail.includes("=") ? "assign" : "instance"]);
      expect((parse(src).plan!.body.find((s) => s.kind === "door") as { wall?: string }).wall, tail).toBe("exterior");
    }
  });

  it("a plugin's contextual element after a wrapped `wall <id>` clause, on its line, reads as it did", () => {
    // A contextual keyword is no statement start, so only the registry knows the word.
    const cut = registerElement({
      kind: "cut",
      keyword: "cut",
      contextual: (ctx: ParseCtx) => ctx.peek(1).type === "ident" && ctx.peek(2).type === "lparen",
      parse(ctx: ParseCtx) {
        const kw = ctx.eatKeyword("cut");
        ctx.eatIdent();
        ctx.parsePoint();
        ctx.eat("arrow");
        ctx.parsePoint();
        return { kind: "cut", id: "", line: kw.line } as never;
      },
      idPrefix: () => "cut",
      // Never reached: the test only parses.
      resolve: () => ({}) as never,
      bounds: () => [],
      render: () => [],
    });
    const src = plan("door at (2000,0) width 900\n    wall exterior cut A (0,2000)->(5000,2000)");
    const read = parse(src, createRegistry([cut]));
    expect(read.diagnostics).toEqual([]);
    expect(read.plan!.body.map((s) => s.kind).slice(-2)).toEqual(["door", "cut"]);
    expect((read.plan!.body.find((s) => s.kind === "door") as { wall?: string }).wall).toBe("exterior");
    // Without the plugin the word is unknown, so the line is a `wall` statement with a slip in it.
    expect((parse(src).plan!.body.find((s) => s.kind === "door") as { wall?: string }).wall).toBeUndefined();
  });

  it("fixtures: a wrapped `wall <id>` clause is the clause, a slipped `wall` statement there is not (RM9.189)", () => {
    expect(compile(WRAPPED_WALL_CLAUSE).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const hosted = parse(WRAPPED_WALL_CLAUSE).plan!.body.filter((s) => /^(door|window|opening|roof)$/.test(s.kind));
    expect(hosted.map((s) => [s.kind, (s as { wall?: string }).wall])).toEqual([
      ["door", "shell"],
      ["door", "shell"],
      ["window", "shell"],
      ["opening", "shell"],
      ["roof", "shell"],
    ]);
    // Before RM9.167 the door took `partition` as its wall and `thicknes` was an unknown statement.
    expect(errorsAt(WRAPPED_WALL_SLIP)).toEqual(['E_PARSE: Expected "thickness" but found "thicknes" @ thicknes']);
    const door = parse(WRAPPED_WALL_SLIP).plan!.body.find((s) => s.kind === "door") as { wall?: string };
    expect(door.wall).toBeUndefined();
  });

  it("a plugin whose keyword is `thickness` begins a statement, but never after `wall <name>` (RM9.189)", () => {
    const def = (contextual: boolean) =>
      registerElement({
        kind: "gauge",
        keyword: "thickness",
        ...(contextual ? { contextual: (ctx: ParseCtx) => ctx.peek(1).type === "number" } : {}),
        parse(ctx: ParseCtx) {
          const kw = ctx.eatKeyword("thickness");
          ctx.parseExpr();
          return { kind: "gauge", id: "", line: kw.line } as never;
        },
        idPrefix: () => "gauge",
        // Never reached: the test only parses.
        resolve: () => ({}) as never,
        bounds: () => [],
        render: () => [],
      });
    for (const contextual of [false, true]) {
      const registry = createRegistry([def(contextual)]);
      const read = (body: string) => {
        const { plan: ast, diagnostics } = parse(plan(body), registry);
        const door = ast!.body.find((s) => s.kind === "door") as { wall?: string };
        return { kinds: ast!.body.map((s) => s.kind), wall: door.wall, errors: diagnostics.map((d) => d.message) };
      };
      const door = "door at (2000,0) width 900";
      // Where no `wall <name>` stands right before it, it is the plugin's statement.
      for (const [body, wall] of [
        [`${door}\n  thickness 5`, undefined],
        [`${door}\n    wall exterior\n  id = 1\n  thickness 5`, "exterior"],
        [`${door}\n    wall exterior hinge left\n  thickness 5`, "exterior"],
      ] as const) {
        const got = read(body);
        expect(got.kinds.slice(-1), body).toEqual(["gauge"]);
        expect(got.wall, body).toBe(wall);
      }
      // `wall <name> thickness <expr>` is the wall statement's own shape, plugin or not.
      const stmt = `${door}\n    wall exterior thickness 100 { (0,2000) (4000,2000) }`;
      const got = read(stmt);
      expect(got.errors).toEqual([]);
      expect(got.kinds.slice(-2)).toEqual(["door", "wall"]);
      expect(got.wall).toBeUndefined();
      // Cut short, it is that wall's own error, never the plugin's element: with `thickness` on the
      // next line too, since a statement's words may wrap.
      for (const cutShort of ["wall exterior thickness 5", "wall exterior\n  thickness 5"]) {
        const cut = read(`${door}\n    ${cutShort}`);
        expect(cut.kinds, cutShort).not.toContain("gauge");
        expect(cut.wall, cutShort).toBeUndefined();
        expect(cut.errors, cutShort).toHaveLength(1);
      }
    }
  });

  it("every word an opening or a roof reads after its `wall <id>` keeps a wrapped clause the clause", () => {
    // Every clause word in `src/` (the sweep below runs the same, here past comment lines), the kind
    // words, and a roof's. `kind` labels the kind clause, whose words are the kinds themselves.
    const words = new Set<string>([...DOOR_KINDS, ...WINDOW_KINDS, ...ROOF_CLAUSE_WORDS]);
    const code = (text: string): string =>
      text
        .split("\n")
        .filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l))
        .join("\n");
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (name.endsWith(".ts"))
          for (const m of code(readFileSync(p, "utf8")).matchAll(/(?:word: |clause\()"(\w+)"/g))
            if (m[1] !== "kind") words.add(m[1]!);
      }
    };
    walk(join(ROOT, "src"));
    expect(words.size).toBeGreaterThan(20);
    /** Whether a statement of `src` starts at the wrapped `wall`: the line read as a `wall` statement. */
    const wallStatement = (src: string): boolean => {
      const at = src.indexOf("\n    wall exterior") + 5;
      return parse(src).plan!.body.some((s) => s.span?.start === at);
    };
    for (const head of ["door at (2000,0) width 900", "roof overhang 600"]) {
      // The check can fail: a word the language does not know turns the line into a wall statement.
      expect(wallStatement(plan(`${head}\n    wall exterior thicknes 1`)), head).toBe(true);
      for (const w of words)
        expect(wallStatement(plan(`${head}\n    wall exterior ${w} 1`)), `${head} / ${w}`).toBe(false);
    }
  });

  it("a clause word called as a component gets a hint saying why, with its own example", () => {
    const hintOf = (body: string) =>
      compile(plan(body)).diagnostics.find((x) => x.code === "E_UNKNOWN_COMPONENT")?.hints;
    const rotate = hintOf("furniture bed at (500,500) size 1500x2000 clear front 600\n  rotate (90)");
    expect(rotate?.[0]).toContain("`rotate` is also a clause word");
    expect(rotate?.[0]).toContain("`rotate 90`");
    expect(hintOf("window on bed.top at 50% width 1200 head 2100\n  sill (900)")?.[0]).toContain("`sill 900`");
    // Only an order-free clause whose value is an expression can turn into a call: no other name
    // gets the hint (a clause word with a string value, an attribute word of no such clause, any name).
    for (const body of ['label("x")', "material(1)", "wombat(1)"]) expect(hintOf(body), body).toBeUndefined();
  });

  it("every word with a call hint is a clause word the parser reads in any order", () => {
    const words = new Set<string>();
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (name.endsWith(".ts"))
          for (const m of readFileSync(p, "utf8").matchAll(/(?:word: |clause\()"(\w+)"/g)) words.add(m[1]!);
      }
    };
    walk(join(ROOT, "src"));
    for (const k of Object.keys(EXPRESSION_CLAUSE_EXAMPLES)) {
      expect(words.has(k), k).toBe(true);
      expect(clauseWordCallHint(k), k).toContain(EXPRESSION_CLAUSE_EXAMPLES[k]);
    }
  });

  it("a variable named `id` or `thickness` after an out-of-order `wall` clause stays an assignment", () => {
    // In the old order (`… width 900 wall w1`) this parsed on main and still does; out of it
    // (`… hinge left wall w1`) it was an E_PARSE on main and now reads the clause, then the line.
    for (const name of ["id", "thickness"]) {
      for (const door of ["door at (2000,0) width 900 wall w1", "door at (2000,0) width 900 hinge left wall w1"]) {
        const src = plan(`let ${name} = 1\n  ${door}\n  ${name} = 2`);
        expect(parseErrors(src), `${name} / ${door}`).toEqual([]);
        expect(kinds(src).slice(-2), `${name} / ${door}`).toEqual(["door", "assign"]);
        const node = parse(src).plan!.body.find((s) => s.kind === "door") as { wall?: string };
        expect(node.wall).toBe("w1");
      }
    }
  });

  it("an opening placed `at (x,y)` with no width leaves the wall statement after it a wall", () => {
    // Main's own reading: one E_PARSE on the opening, and wall `p` kept for the door that names it.
    for (const opening of ["door at (2500,0)", "window at (2500,0)", "opening at (2500,0)"]) {
      const src = plan(
        `${opening}\n  wall id=p partition thickness 100 { (0,2000) (5000,2000) }\n  door on p at 50% width 800`,
      );
      const errors = compile(src).diagnostics.filter((d) => d.severity === "error");
      expect(
        errors.map((d) => d.code),
        opening,
      ).toEqual(["E_PARSE"]);
      expect(
        parse(src).plan!.body.some((s) => s.kind === "wall" && s.id === "p"),
        opening,
      ).toBe(true);
    }
  });
});

suite("clause order: a clause a statement cannot leave out is refused on that statement", () => {
  /** `[statement, the statement's name in the message]`: each followed by a second, sound statement. */
  const MISSING: [string, string][] = [
    ['room id=a at (4000,0) label "A"', 'Room "a"'],
    ["door id=d on bed.left at 50% hinge left", 'Door "d"'],
    ["window on bed.top at 50% sill 900", "This window"],
    ["opening on bed.top at 25% head 2100", "This opening"],
    ['outdoor deck at (0,4200) label "Deck"', "This outdoor"],
    // Placed `at (x,y)`: the form whose `wall` clause is also a statement keyword.
    ["door id=d at (2000,0)", 'Door "d"'],
    ["door at (2000,0) hinge left", "This door"],
    ["window at (2000,0) sill 900", "This window"],
    ["opening at (2000,0) head 2100", "This opening"],
  ];
  for (const [stmt, name] of MISSING) {
    it(stmt, () => {
      const src = plan(`${stmt}\n  room id=c at (0,9000) size 1000x1000`);
      const errs = parse(src).diagnostics.filter((d) => d.code === "E_PARSE");
      expect(errs).toHaveLength(1);
      // Spanned on the statement that lacks the clause, never on the next statement's token.
      expect(src.slice(errs[0]!.span!.start, errs[0]!.span!.end)).toBe(stmt);
      expect(errs[0]!.message.startsWith(name)).toBe(true);
      // And the next statement still parses.
      expect(parse(src).plan!.body.some((s) => s.kind === "room" && s.id === "c")).toBe(true);
    });
  }

  it("a strip room with no size", () => {
    const src = plan('strip right at (0,6000) gap 0 height 3000 { room id=s label "A" }');
    const errs = parse(src).diagnostics.filter((d) => d.code === "E_PARSE");
    expect(errs).toHaveLength(1);
    expect(src.slice(errs[0]!.span!.start, errs[0]!.span!.end)).toBe('room id=s label "A"');
    expect(errs[0]!.message.startsWith('Room "s"')).toBe(true);
  });

  it("still names the word that stands where the clause could be, and keeps that token's hints", () => {
    // A misspelt clause: the message says what was found, as `eatKeyword`'s did.
    const typo = parse(plan("door on bed.left at 50% widht 900")).diagnostics.find((d) => d.code === "E_PARSE");
    expect(typo?.message).toContain('expected "width" but found "widht"');
    // A `,` in a `uses` list earns the hint it always did.
    const comma = parse(plan("room id=a at (4000,0) uses living, dining size 1000x1000")).diagnostics.find(
      (d) => d.code === "E_PARSE",
    );
    expect(comma?.hints).toContain("separate uses with spaces: `uses living dining`");
  });
});

// —— The permutation property over the examples ——————————————————————————————————————

const PERMUTE_API: PermuteApi = { lex, parse: (src) => parse(src) };
/** Every storey's SVG, then `describe()`: the drawing and the summary a permutation must not move. */
const drawnAndDescribed = (src: string, world: World): string => {
  const out = compile(src, { noCache: true, world });
  const svgs = out.pages ? out.pages.map((p) => p.svg) : [out.svg];
  return [...svgs, JSON.stringify(describe(src, { world }))].join(" ");
};

suite("clause order: permuting the clauses of every statement that reads them in any order, in examples/", () => {
  const ORDERS: [string, (p: string[]) => string[]][] = [
    ["reversed", (p) => [...p].reverse()],
    ["rotated by one", (p) => [...p.slice(1), p[0]!]],
  ];
  for (const file of archFilesUnder(ROOT, "examples")) {
    it(`${file}: every storey's SVG and describe() are unchanged`, () => {
      const src = readFileSync(join(ROOT, file), "utf8");
      const world = makeNodeWorld(dirname(join(ROOT, file)));
      const before = drawnAndDescribed(src, world);
      for (const [name, order] of ORDERS) {
        const p = permuted(PERMUTE_API, src, order);
        if (Object.keys(p.count).length === 0) continue;
        expect(p.src, name).not.toBe(src);
        expect(p.src.length, name).toBe(src.length);
        expect(parseErrors(p.src), name).toEqual([]);
        expect(drawnAndDescribed(p.src, world), name).toBe(before);
      }
    }, 30_000);
  }

  it("moves a real number of statements, of every kind", () => {
    const total: Record<string, number> = {};
    for (const file of archFilesUnder(ROOT, "examples")) {
      const src = readFileSync(join(ROOT, file), "utf8");
      for (const [k, n] of Object.entries(permuted(PERMUTE_API, src, (p) => [...p].reverse()).count))
        total[k] = (total[k] ?? 0) + n;
    }
    expect(Object.keys(PERMUTED).sort()).toEqual([...ORDER_FREE_STATEMENTS].sort());
    for (const [k, floor] of Object.entries(PERMUTE_FLOORS)) expect(total[k] ?? 0, k).toBeGreaterThanOrEqual(floor);
  });
});

suite("clause order: ParseCtx.failAt, the span-taking failure", () => {
  // `fail(msg, t?)` keeps the signature it always had (`test/release-compat.test.ts` pins the
  // public types); the statement-spanned form is a member of its own, as `diag` is.
  const plugin = (how: "fail" | "failAt"): ElementDef =>
    registerElement({
      kind: `probe_${how}`,
      keyword: `probe_${how}`,
      parse(ctx: ParseCtx) {
        const kw = ctx.eatKeyword(`probe_${how}`);
        ctx.eatIdent();
        if (how === "failAt") ctx.failAt("probe refused", { start: kw.start, end: ctx.peek(-1).end });
        ctx.fail("probe refused");
      },
      idPrefix: () => "probe",
      // Never reached: the parse always fails.
      resolve: () => ({}) as never,
      bounds: () => [],
      render: () => [],
    });

  it("reports at the span it is given; fail reports at the token, as before", () => {
    for (const how of ["fail", "failAt"] as const) {
      const src = `plan "p" {\n  probe_${how} word, rest\n}\n`;
      const d = compile(src, { plugins: [plugin(how)], noCache: true }).diagnostics.find((x) => x.code === "E_PARSE")!;
      expect(d.message).toBe("probe refused");
      expect(src.slice(d.span!.start, d.span!.end), how).toBe(how === "failAt" ? `probe_${how} word` : ",");
    }
  });
});

// —— The kind word among the clauses (backlog EV.8) ——————————————————————————————————————

/** The `kind` node the parse of `src` holds, keys in order (what `arch ast --json` prints), with
 *  every byte span taken out: those move with the word. */
const nodeOf = (src: string, kind: string): string =>
  JSON.stringify(
    parse(src).plan!.body.find((s) => s.kind === kind),
    (k, v: unknown) => (/span$/i.test(k) ? undefined : v),
  );

suite("clause order: a door's or window's kind word among its clauses is the kind written after the keyword", () => {
  const forms = (lead: string, kind: string, place: string, [a, b]: [string, string]): [string, string][] => [
    ["after the placement", `${lead} ${place} ${kind} ${a} ${b}`],
    ["after width", `${lead} ${place} ${a} ${kind} ${b}`],
    ["at the end", `${lead} ${place} ${a} ${b} ${kind}`],
  ];
  /** `[the canonical form, the same statement with the kind among its clauses, a name]`. */
  const cases: [string, string, string][] = [];
  for (const k of DOOR_KINDS)
    for (const [where, form] of forms("door id=d", k, "on bed.bottom at center", ["width 900", "head 2100"]))
      cases.push([`door id=d ${k} on bed.bottom at center width 900 head 2100`, form, `door ${k} ${where}`]);
  for (const k of WINDOW_KINDS)
    for (const [where, form] of forms("window id=w", k, "on bed.top at center", ["width 1200", "sill 900"]))
      cases.push([`window id=w ${k} on bed.top at center width 1200 sill 900`, form, `window ${k} ${where}`]);

  it("covers every kind the grammar knows, in each of three positions", () => {
    expect(cases).toHaveLength(3 * (DOOR_KINDS.length + WINDOW_KINDS.length));
  });
  for (const [canonical, form, name] of cases) {
    it(`${name}: ${form}`, () => {
      const what = form.split(" ")[0]!;
      const src = plan(form);
      const want = plan(canonical);
      expect(parseErrors(src)).toEqual([]);
      expect(nodeOf(src, what)).toBe(nodeOf(want, what));
      expect(compile(src).svg).toBe(compile(want).svg);
      expect(summary(src)).toBe(summary(want));
      const said = (s: string) => lint(s).map((d) => `${d.code}: ${d.message}`);
      expect(said(src)).toEqual(said(want));
      // `arch fmt` prints the kind where the canonical form writes it, and is a fixpoint there.
      expect(format(src)).toBe(format(want));
      expect(format(src)).toContain(`  ${canonical}\n`);
      expect(format(format(src))).toBe(format(src));
    });
  }

  it("a kind-dependent clause check sees the kind wherever it is written", () => {
    // The three door forms below are the same length and start at the same byte, so the fix's
    // edit (span and text) must be the same edit: the whole statement, re-printed without `hinge`.
    const refusal = (body: string) =>
      compile(plan(body))
        .diagnostics.filter((d) => d.code === "E_DOOR_KIND_CLAUSE" || d.code === "E_WINDOW_KIND_CLAUSE")
        .map((d) => ({
          code: d.code,
          message: d.message,
          edits: (d.fixes ?? []).flatMap((f) => f.edits.map((e) => ({ span: e.span, newText: e.newText }))),
        }));
    const canonical = "door id=d sliding on bed.bottom at center width 900 hinge left";
    const sliding = refusal(canonical);
    expect(sliding).toHaveLength(1);
    expect(sliding[0]!.edits).toHaveLength(1);
    const [edit] = sliding[0]!.edits;
    expect(plan(canonical).slice(edit!.span.start, edit!.span.end)).toBe(canonical);
    expect(edit!.newText).toBe("door id=d sliding on bed.bottom at center width 900");
    expect(refusal("door id=d on bed.bottom at center width 900 hinge left sliding")).toEqual(sliding);
    expect(refusal("door id=d on bed.bottom at center sliding width 900 hinge left")).toEqual(sliding);
    // A casement takes `hinge`; a window with no kind does not.
    expect(refusal("window on bed.top at center width 1200 hinge left")).toHaveLength(1);
    expect(refusal("window on bed.top at center width 1200 hinge left casement")).toEqual([]);
  });

  it("a kind word that begins a statement stays one", () => {
    const kinds = (src: string): string[] => parse(src).plan!.body.map((s) => s.kind);
    const assign = plan("let sliding = 1\n  door on bed.bottom at center width 900\n  sliding = 2");
    expect(kinds(assign).slice(-2)).toEqual(["door", "assign"]);
    expect(parseErrors(assign)).toEqual([]);
    expect(nodeOf(assign, "door")).not.toContain("doorKind");
    const call = plan("window on bed.top at center width 1200\n  casement(1)");
    expect(kinds(call).slice(-2)).toEqual(["window", "instance"]);
    expect(nodeOf(call, "window")).not.toContain("windowKind");
  });

  it("a kind word that starts a line is never a clause: it reads as on main", () => {
    // Read as a clause only on the line of the token before it (review of #943): a kind word that
    // starts a line begins the next statement, so `sliding door id=d2 …` after a door is no kind for
    // that door. Main's reading, measured on 8f678bea for each of these: one `E_PARSE` "Unknown
    // statement" on the word (with `hinged`'s hint), and the opening above it kindless. The oracle is
    // the same source with a word that is no kind (`wombat`) in its place, which reads so on both.
    const before = [
      "door id=d1 on bed.bottom at center width 900",
      "door id=d1 on bed.bottom at center width 900 hinge left",
      "window id=w1 on bed.top at center width 1200",
    ];
    const after: [string, string][] = [
      ...DOOR_KINDS.map((k): [string, string] => [k, `${k} door id=d2 on bed.left at center width 800`]),
      ...WINDOW_KINDS.map((k): [string, string] => [k, `${k} window id=w2 on bed.right at center width 1200`]),
      ["sliding", "sliding"],
    ];
    const said = (src: string, word: string) =>
      compile(src).diagnostics.map((d) => [
        d.code,
        d.message.replace(word, "<w>"),
        src.slice(d.span!.start, d.span!.end).replace(word, "<w>"),
        d.hints ?? [],
        d.fixes ?? [],
      ]);
    for (const first of before)
      for (const [word, second] of after) {
        const name = `${first} / ${second}`;
        const src = plan(`${first}\n  ${second}`);
        const other = plan(`${first}\n  ${second.replace(word, "wombat")}`);
        const ds = compile(src).diagnostics;
        expect(
          ds.map((d) => `${d.code}: ${d.message}`),
          name,
        ).toEqual([`E_PARSE: Unknown statement "${word}"`]);
        expect(src.slice(ds[0]!.span!.start, ds[0]!.span!.end), name).toBe(word);
        // Everything but `hinged`'s own hint is as the unknown word's.
        const unhinted = (x: unknown[][]) => x.map((d) => [d[0], d[1], d[2], d[4]]);
        expect(unhinted(said(src, word)), name).toEqual(unhinted(said(other, "wombat")));
        expect(ds[0]!.hints?.length ?? 0, name).toBe(word === "hinged" ? 1 : 0);
        expect(compile(src).svg, name).toBe(compile(other).svg);
        const kind = first.split(" ")[0]!;
        expect(nodeOf(src, kind), name).toBe(nodeOf(plan(first), kind));
      }
  });

  it("`hinged` starting the line after a door keeps EV.4's hint", () => {
    const src = plan(
      "door id=d1 on bed.bottom at center width 900\n  hinged door id=d2 on bed.left at center width 800",
    );
    const [d] = compile(src).diagnostics;
    expect(d?.message).toBe(`Unknown statement "hinged"`);
    expect(d?.hints?.[0]).toContain("`hinged` is a door kind, not a statement");
  });
});

/** `src` with the lead kind word of each single-line `door` and `window` moved to its statement's end. */
const kindsToEnd = (src: string): { src: string; moved: number } => {
  const kinds: Record<string, readonly string[]> = { door: DOOR_KINDS, window: WINDOW_KINDS };
  const tokens = lex(src).tokens;
  const edits: { from: number; to: number; end: number; word: string }[] = [];
  const seen = new Set<number>();
  const visit = (v: unknown): void => {
    if (Array.isArray(v) || v instanceof Map) {
      for (const x of v.values()) visit(x);
      return;
    }
    if (!v || typeof v !== "object") return;
    const o = v as { kind?: unknown; span?: { start: number; end: number } };
    const span = o.span;
    if (typeof o.kind === "string" && o.kind in kinds && span && !seen.has(span.start)) {
      seen.add(span.start);
      if (!src.slice(span.start, span.end).includes("\n")) {
        const ts = tokens.filter((t) => t.start >= span.start && t.end <= span.end);
        // `door [id=<id>] <kind> …`: the kind is the second token, or the fifth after an `id=`.
        const i = ts[1]?.value === "id" && ts[2]?.type === "equals" ? 4 : 1;
        const t = ts[i];
        if (t && kinds[o.kind]!.includes(t.value))
          edits.push({ from: ts[i - 1]!.end, to: t.end, end: span.end, word: t.value });
      }
    }
    for (const [k, x] of Object.entries(o)) if (k !== "span") visit(x);
  };
  visit(parse(src).plan);
  let out = src;
  for (const e of [...edits].sort((a, b) => b.from - a.from))
    out = `${out.slice(0, e.from)}${out.slice(e.to, e.end)} ${e.word}${out.slice(e.end)}`;
  return { src: out, moved: edits.length };
};

/** The fewest lead kind words the sweep below must move over the examples (measured: 48). */
const KIND_MOVE_FLOOR = 45;

suite("clause order: every example's lead kind word moved to the end of its statement", () => {
  for (const file of archFilesUnder(ROOT, "examples")) {
    const src = readFileSync(join(ROOT, file), "utf8");
    const moved = kindsToEnd(src);
    if (moved.moved === 0) continue;
    it(`${file}: every storey's SVG, describe() and lint() are unchanged`, () => {
      const world = makeNodeWorld(dirname(join(ROOT, file)));
      expect(moved.src).not.toBe(src);
      expect(parseErrors(moved.src)).toEqual([]);
      expect(drawnAndDescribed(moved.src, world)).toBe(drawnAndDescribed(src, world));
      const said = (s: string) => lint(s, { world }).map((d) => `${d.code}: ${d.message}`);
      expect(said(moved.src)).toEqual(said(src));
      expect(format(moved.src)).toBe(format(src));
    }, 30_000);
  }

  it("moves a real number of kind words", () => {
    let total = 0;
    for (const file of archFilesUnder(ROOT, "examples"))
      total += kindsToEnd(readFileSync(join(ROOT, file), "utf8")).moved;
    expect(total).toBeGreaterThanOrEqual(KIND_MOVE_FLOOR);
  });
});
