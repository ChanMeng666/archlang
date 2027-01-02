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
} from "./helpers/clause-order-law.js";
import { allStoreysDiagnosticsParts } from "./helpers/byte-identity-payload.js";
import { sha256 } from "./helpers/byte-identity-digest.js";
import { WHOLE } from "./corpus-digests/whole.js";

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
    WHOLE.of("examples/accessible.arch"),
    "dc7eee7fa846731b57e8be34bb4e0208ca2c1bbd594aad91fbd045b9ad6c01a6",
    "examples/accessible.arch",
  ],
  [
    WHOLE.of("examples/aquarium.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 295d276e)
    "8ed143c564a6a56e077dd4ca1ba3e87bc0e9164525b125e3d0e0950f884db2cd",
    "examples/aquarium.arch",
  ],
  [
    WHOLE.of("examples/attached.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was d336cda9)
    "4851b9eb63cc3719aa25b1a9b96ad9e080d2445f6ae8012db6f0514ae43e16ac",
    "examples/attached.arch",
  ],
  [
    WHOLE.of("examples/bungalow.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 37e4e7f9)
    // CV13 (was 4f704af6): example source edited (chairs added); CV11-examples (was a52b6fc9): example source edited (hob landings added)
    "84b3a14ec75b34775fa4969838dd5e8b4aa89608d9b175976c336dad49f1a413",
    "examples/bungalow.arch",
  ],
  [
    WHOLE.of("examples/classroom-block.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 3418a51e)
    // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was bb6dfd67)
    "eaa60f2de505de871ee2780d1fc3c08418202e5f3457a5443c043251391780ee",
    "examples/classroom-block.arch",
  ],
  [
    WHOLE.of("examples/clinic.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was c23e64a1)
    "5fd9b2083e47b24dcaca9b1b21bb16d1083c18e97c7659642ad8fe98dc075515", // RM9.949 (was 7b3e9510)
    "examples/clinic.arch",
  ],
  [
    WHOLE.of("examples/corner-cafe.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 492b9b4b)
    // SR7.34 review m1: the example's stale legend comment reworded at the same length (only rows hashing its source move) (was dda14082); CV11-examples (was e8a6df55): example source edited (hob landings added)
    "e11061ea81b16b37b1b85eeae29b9f36ec2f678b7b58f93de10aae54a381c669",
    "examples/corner-cafe.arch",
  ],
  [
    WHOLE.of("examples/courtyard-family.arch"),
    // CO.1: the parse holds the `size` clause the example now writes; without them, offsets mapped back, it is the parse pinned here (was d98a3db2)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was e466b6cb)
    // SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 3ae32a8b); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 08675f4d); CV11-examples (was 5dc7f53b): example source edited (hob landings added)
    // RM9.347: courtyard-family bedroom window moved along the wall (was 73830c8e).
    "2f4705deb686b4bff621637a3f25a4386c527333962fdae34fe38891596d61b8", // RM9.949 (was b4cbae40)
    "examples/courtyard-family.arch",
  ],
  [
    WHOLE.of("examples/courtyard-house.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 25a92395)
    // CV13 (was c6d8fe29): example source edited (chairs added); CV11-examples (was 689a6f05): example source edited (hob landings added)
    // RM9.658: only the courtyard-house zone comment changed in the parse, at the same length (was 9fc57f41).
    "7c80446f0f6edaf7d080901b79094c68e9e992c4f6cf765f88b66d829b75301d",
    "examples/courtyard-house.arch",
  ],
  [
    WHOLE.of("examples/furnished-flat.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 0242baf0)
    // CV11-examples (was b75a96f8): example source edited (hob landings added)
    "e3ad7195e92f451db67578e59527e3adcde3b3dc8e65b3ae966ce3843844cba1",
    "examples/furnished-flat.arch",
  ],
  [
    WHOLE.of("examples/gallery-l.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 1f836a0a)
    "3a198fce335394ccecdd77e17656095a1f821b22ac1ae3fca184b029b0db1e56",
    "examples/gallery-l.arch",
  ],
  [
    WHOLE.of("examples/garden-house.arch"),
    // CO.1: the parse holds the 2 `size` clauses the example now writes; without them, offsets mapped back, it is the parse pinned here (was c7dbe7c1)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 93f0b4a6)
    // RM9.138: the example's comment on the derived rail corrected at the same length, and this digest reads the source text (was cbd87152). RM9.133: balcony rail written out on its three free sides, none along the door (was 49924bb7); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 28f7dc86); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 40a2b31c); SR7.73: lounger drawn along its length (was 3ee63feb); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 86204dd1); CV14: example source edited (stairwell void added) (was 26740b1a); CV11-examples (was 619ba022): example source edited (hob landings added)
    "7406a7c1e55fd889e6d1c52de83720dfb8223c646e0b9eb99c894af0db54c03f",
    "examples/garden-house.arch",
  ],
  [
    WHOLE.of("examples/garden-loft.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 0b5dc494)
    // RM9.438: example source edited (was 98da3472). CV13 (was 5e89d1d7): example source edited (chairs added); CV11-examples (was 34d4975b): example source edited (hob landings added)
    // RM9.880: the comment that opens examples/garden-loft.arch corrected at the same length, and this digest reads the source text; its SVG, describe() and lint() are byte-identical (was b6e2b3e3).
    "b8ab438493e4855b782ac8928013bb7668535b19828d8336c56ac38b9919d189",
    "examples/garden-loft.arch",
  ],
  [
    WHOLE.of("examples/hexagon-pavilion.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 5358bb59)
    // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 2e6ebd8c). CV13 (was 49686f4f): example source edited (chairs added)
    // RM9.1103: this example's sliding door writes `slide right` (was 96f07ac1).
    "163dde67c8e59768c0afc2e9a981dbb11369e0845f17203ed147aca360bf8939", // RM9.949 (was 485fd1bc)
    "examples/hexagon-pavilion.arch",
  ],
  [
    WHOLE.of("examples/hillside-villa.arch"),
    // CO.1: the parse holds the 3 `size` clauses the example now writes; without them, offsets mapped back, it is the parse pinned here (was db3a5d1e)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 664292dc)
    // RM1.5b: hillside-villa writes its garage door `at 2800`, was 2750: the same place (was 924a6a28). SR7.73: lounger drawn along its length (was 95c0d952); CV14: example source edited (stairwell void added) (was b122bb73); CV11-examples (was 4b224a4d): example source edited (hob landings added)
    // RM9.936 (RM-D487, was a907639c): hillside-villa's garage is 200 mm short of two bays and says `expect`.
    "963a206bf79e7af779c6ab841a466c45efc48fc1ba48049db70ddef98e981b1a",
    "examples/hillside-villa.arch",
  ],
  [
    WHOLE.of("examples/imports.arch"),
    // CV11-examples (was 2196fd3f): example source edited (hob landings added)
    "a8d052a9f1c0e167e8fe24a524e6762fbc2e9ec511c28e7d0e74bcba4ad53772",
    "examples/imports.arch",
  ],
  [
    WHOLE.of("examples/knob-flat.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 861d0bfa)
    // CV11-examples (was e6b9f704): example source edited (hob landings added)
    // RM9.347: knob-flat bedroom window moved to the right wall (was 23a61f3d).
    "822fab833069f6d605dcf4e6876eb69c6fb1c4df8f9b4c9cb02d35e99b5b7114",
    "examples/knob-flat.arch",
  ],
  [
    WHOLE.of("examples/laneway-house.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was d2822380)
    // CV13 (was 4fb3e26f): example source edited (chairs added); CV11-examples (was 47e83095): example source edited (hob landings added)
    "5574ce8d9c322284c7614f06c17487f29022397ef9c7f1959f40efe97d3c1993",
    "examples/laneway-house.arch",
  ],
  [
    WHOLE.of("examples/lib/doors.arch"),
    "a5dba0f9a73e1af91a7d37d88bc1160d847ae0df2ff65c3824e233844a01df4b",
    "examples/lib/doors.arch",
  ],
  [
    WHOLE.of("examples/lib/fixtures.arch"),
    "90da75f7516d05b2e9293192ca2d0844257df77cb2f174a634cc52e951493a56",
    "examples/lib/fixtures.arch",
  ],
  [
    WHOLE.of("examples/lib/furniture.arch"),
    "cbcf2f65be04d1d7e3b7abbfbcbad33bb0c64f4dc0d0126a5303c468f4d564ee",
    "examples/lib/furniture.arch",
  ],
  [
    WHOLE.of("examples/library.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 2656d94d)
    // SR7.34 review m1: the example's stale legend comment reworded at the same length (only rows hashing its source move) (was f36e34c0); CV11-examples (was 6e737b91): example source edited (hob landings added)
    // RM9.658: only the library zone comment changed in the parse, at the same length (was e0476630).
    "5dd1745bbe4fd6dc5ff3c5d60413f39f6646907329cf01b7efc0042f2169dd7e",
    "examples/library.arch",
  ],
  [
    WHOLE.of("examples/materials.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was b5bbeb04)
    // RM9.516: the workshop's outer size in materials.arch's comment, 16300 to 16215, same length (was 917d7aee). SR7.34 review m1: the example's stale legend comment reworded at the same length (only rows hashing its source move) (was ebd76a68)
    "1e14911fff919fc823640e5ae8f1cf66c369950279151d844eb4f12309226cc5",
    "examples/materials.arch",
  ],
  [
    WHOLE.of("examples/museum-wing.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 581493cd)
    "a72166e067573e40945a4da25e9441b148a58a333c5e4098327eccb58fdb0c1d",
    "examples/museum-wing.arch",
  ],
  [
    WHOLE.of("examples/museum-wings.arch"),
    "5138c8eb05d19204ef65fa34ac995bd1e465d387b82a5bb77c9023a383fd5cd8",
    "examples/museum-wings.arch",
  ],
  [
    WHOLE.of("examples/museum.arch"),
    // CO.1: the parse holds the 5 `size` clauses the example now writes; without them, offsets mapped back, it is the parse pinned here (was 939b54bd)
    "b03609154b4439003583696a97f6728d05ecdf87f269125deb6190c2bb949dd1",
    "examples/museum.arch",
  ],
  [
    WHOLE.of("examples/one-room.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was b4c2ad1d)
    "95e94b8411ed83b82f45d8eeeb725d43659b5cd69f030f8c85d7f61455a09397",
    "examples/one-room.arch",
  ],
  [
    WHOLE.of("examples/parametric.arch"),
    // RM-D228, RM9.124 (4) B (was 1cb3caef): the example declares `paper A4 landscape` (was a4d1f8cf): the example's comment lines cut
    "b48f5d07618729f9aac460ad79a1716fe4aa31a84344c515dc103025173c3946",
    "examples/parametric.arch",
  ],
  [
    WHOLE.of("examples/practice-office.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 7166b9fa)
    // CV11-examples (was 8ab3a59a): example source edited (hob landings added)
    "2134258e7cc4b3822ee52f78ac7d22712881037479af0c0cbd22f40fcfd6a600",
    "examples/practice-office.arch",
  ],
  [
    WHOLE.of("examples/relational.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 7e457015)
    // CV11-examples (was 5b148e27): example source edited (hob landings added)
    "4e67ba5a790a77d233449c760163b85d7c9ee24207e287646f03e58bc30e4e5e",
    "examples/relational.arch",
  ],
  [
    WHOLE.of("examples/remodel.arch"),
    // CO.1: the parse holds the `size` clause the example now writes; without them, offsets mapped back, it is the parse pinned here (was 32255022)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was efcd3520)
    // SR7.32 (was da465ad0): example header comment reworded at the same byte length, the AST digest only; CV13 (was a6ed253f): example source edited (chairs added); CV11-examples (was 4a222c2f): example source edited (hob landings added)
    "bf8c7fdee62029cb6ff7d6d04f89ce56b2baea64bd74359ae2f83f8a0b34f235",
    "examples/remodel.arch",
  ],
  [
    WHOLE.of("examples/sheet-notes.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was bc6256ca)
    // parse retains the revised window-width note (was afd2570d)
    "e4eeb78bfeb99c56f55721862f01aede519a7bacac5574c45e396d3e5767a6e3", // RM9.949 (was eebbd9ac)
    "examples/sheet-notes.arch",
  ],
  [
    WHOLE.of("examples/showcase/cafe-bakery.arch"),
    // RM9.438: example source edited (was 3b1e19aa). SR7.1q (was f74c6640): example comments reworded at the same byte length, the AST digest only; SR7.1a: `dims auto rooms` replaces the hand dims but the shopfront's; the west overall dim moved to the outer slot (was 1cbc4c44); CV11 examples step 2 (hob landings): the stove to the free west end of the oven bank, between two 400 mm counters (was 339b519f); review of #1279 (MINOR-1): a blank line and a comment before the landing counter(s) written last, so the AST spans after them shift (the parse digest only; SVG, describe and lint byte-identical) (was 0ceac945)
    "20b0bea21816675a73b73934ee4c6ae777ec0a18156510b6255eedd9dd88ee38",
    "examples/showcase/cafe-bakery.arch",
  ],
  [
    WHOLE.of("examples/showcase/city-apartment.arch"),
    // folding_screen footprint was transposed (SR2b review): `rotate 90` added (was a0939d8c)
    // RM9.438: example source edited (was 7d437fb1). SR7.1a: `dims auto walls`, with the overall dims and the south jamb chain kept by hand; balcony pieces moved south (was 0b6972b7); CV11 examples step 2 (hob landings): a 400 mm counter between the stove and the oven; the oven and microwave 400 mm along the run (was 9942236e); review of #1279 (MINOR-1): a blank line and a comment before the landing counter(s) written last, so the AST spans after them shift (the parse digest only; SVG, describe and lint byte-identical) (was edf96cc2)
    "2d50a5a9db6379b7d12fbc8eb968a6dca2e8962a9931e116a9dc68fb762429f5", // RM9.949 (was 6000dca9)
    "examples/showcase/city-apartment.arch",
  ],
  [
    WHOLE.of("examples/showcase/courtyard-home.arch"),
    // RM9.438: example source edited (was 17fe4162). SR7.1a: `dims auto rooms`, with the street-side dims kept by hand; garden pieces moved clear of the chains (was 7f35ef86)
    "6955f30689fa218ab323425f2f23ff44f13d8bcba124ef4b1676168aeb7c5050",
    "examples/showcase/courtyard-home.arch",
  ],
  [
    WHOLE.of("examples/showcase/drafting-sheets.arch"),
    // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 9479fff7); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was dfc9da52); SR7.73: lounger drawn along its length (was 4c7b19f6); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 33e52357)
    "272ddacdb358b263118dce8cb6eaa476fee7b97d860903aadb0b291528fb7470",
    "examples/showcase/drafting-sheets.arch",
  ],
  [
    WHOLE.of("examples/showcase/drafting-sheets.blueprint.arch"),
    // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 9974097d); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 6bb15c5c); SR7.73: lounger drawn along its length (was 7139da35); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 7675767c)
    "03e5cd5b1775bab9da172109df9e1d84b3beb255e9147d7e5d500a523fb35d29",
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],
  [
    WHOLE.of("examples/showcase/drafting-sheets.dark.arch"),
    // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 75f45d09); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2c5a6b89); SR7.73: lounger drawn along its length (was 1ced7fee); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 34fd013d)
    "4e123eccfab04507739349b3bb4bd7876a8fdc1591127d027f95528906b1b77d",
    "examples/showcase/drafting-sheets.dark.arch",
  ],
  [
    WHOLE.of("examples/showcase/drafting-sheets.materials.arch"),
    // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was bf94308d); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was c4f11e22); SR7.73: lounger drawn along its length (was f7ae3734); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was e6d73765)
    "f03b6927c816327329533003e8bd6adbef1056c8cc94e27c37e3593b1cea5831",
    "examples/showcase/drafting-sheets.materials.arch",
  ],
  [
    WHOLE.of("examples/showcase/drafting-sheets.mono.arch"),
    // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 89da1186); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 11b757ad); SR7.73: lounger drawn along its length (was 7add3a40); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 63efc3d5)
    "caceb558af575cf9178947887727886760111dc9acb9784101c1ece2d704f7aa",
    "examples/showcase/drafting-sheets.mono.arch",
  ],
  [
    WHOLE.of("examples/showcase/drafting-sheets.presentation.arch"),
    // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 053bc6a1); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 1ac56d84); SR7.73: lounger drawn along its length (was df823c01); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 4ff2f791)
    "efe99f1936fb16e85e7608fe7e9e0c42d71f5d688f64c6748647821f744f22ab",
    "examples/showcase/drafting-sheets.presentation.arch",
  ],
  [
    WHOLE.of("examples/showcase/drafting-sheets.rendered.arch"),
    // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 664d6765); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 847941e1); SR7.73: lounger drawn along its length (was 9e2cf1d2); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 9015b3c0)
    "c6801901d7c6413e8ff5732c547cad682294a06bce1c94d428af0fa2a5e638a6",
    "examples/showcase/drafting-sheets.rendered.arch",
  ],
  [
    WHOLE.of("examples/showcase/drafting-sheets.theme-from.arch"),
    // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 98b8fc8c); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 8f6ae799); SR7.73: lounger drawn along its length (was d2059018); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was fae81de7)
    "6ce2f0a1cad89bd4e35f83b38433b4a8b90e18d80a5224982472ec994bd6a044",
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],
  [
    WHOLE.of("examples/showcase/drafting-sheets.theme-override.arch"),
    // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was d767c5b1); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was a8541408); SR7.73: lounger drawn along its length (was d5b2ae92); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 920b8720)
    "1b6402aea95daa43c760baf735d27b88034ecfc60c1c9c913a49dda3b465a478",
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],
  [
    WHOLE.of("examples/showcase/ferry-terminal.arch"),
    // SR7.1a: `dims auto all` replaces the hand dims; two trees smaller and moved clear of the chains (was 02eaddb0)
    "98b8b41dfe9bfae289f708044f4c66f2dd611204c53cbd108ec0f8f6cdeb81c9",
    "examples/showcase/ferry-terminal.arch",
  ],
  [
    WHOLE.of("examples/showcase/first-room.arch"),
    "ddbf456e41bb037b97b633c268b325feec8aaa7d80c1b69fcb9cdf6b79ef13c0",
    "examples/showcase/first-room.arch",
  ],
  [
    WHOLE.of("examples/showcase/garden-cottage.arch"),
    // SR7.1a: `dims auto rooms`, with the overall dims and the garden jamb chain kept by hand; terrace set, lounger and motorcycle moved (was 113a72ed); SR7.73: lounger drawn along its length (was 7eff2940); CV11 examples step 2 (hob landings): the fridge-side counter 400 mm (was 600), the stove 200 mm along, a 400 mm counter before an 800 mm sink (was 1000) (was f206bd62); review of #1279 (MINOR-1): a blank line and a comment before the landing counter(s) written last, so the AST spans after them shift (the parse digest only; SVG, describe and lint byte-identical) (was 60b53863)
    // RM9.1103: this example's sliding door writes `slide right` (was e17a1b44).
    "94958b6190a2a7aac6bf425e3b4128461f673d67796f18c1a7c774eacab59a10",
    "examples/showcase/garden-cottage.arch",
  ],
  [
    WHOLE.of("examples/showcase/garden-courtyard.arch"),
    // CO.1: the parse holds the `size` clause the example now writes; without them, offsets mapped back, it is the parse pinned here (was 03e2e2c2)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was d73f013d)
    // SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 1346c233); CV13 (was ad0129d5): example source edited (chairs added)
    "f54052ea5a133449d1737e3375a0355a64e67e3159830aff10f17b448790418e", // RM9.949 (was 65a3eef8)
    "examples/showcase/garden-courtyard.arch",
  ],
  [
    WHOLE.of("examples/showcase/health-centre.arch"),
    // SR7.1a: `dims auto all` replaces the hand dims; two west trees smaller and moved clear of the chains (was fc2a34c6)
    "22fb453d7b0ddbab91df67a0b3465e9bdcdb672c407cd0e867b44847c0697f55", // RM9.949 (was c0f6bbda)
    "examples/showcase/health-centre.arch",
  ],
  [
    WHOLE.of("examples/showcase/kit-of-parts.arch"),
    // RM9.138: the example's comment on the derived rail corrected at the same length, and this digest reads the source text (was 83f7b446). RM9.133: balcony rail written out on its three free sides, none along the door (was 5fd8ea57); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 6a0bd017)
    "f60e86c82c1a94325305f05af4fdbfa5405ef3ee3f8dad90f29bc8026cb1e1b1",
    "examples/showcase/kit-of-parts.arch",
  ],
  [
    WHOLE.of("examples/showcase/kit-of-parts.inline.arch"),
    // RM9.138: the example's comment on the derived rail corrected at the same length, and this digest reads the source text (was 68428748). RM9.133: balcony rail written out on its three free sides, none along the door (was 7083b6b5); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was b1d1c2a2)
    "42e93d06fb1ecfe71b0100fc77382ba2d552ca7be903c10267204838200bfc47",
    "examples/showcase/kit-of-parts.inline.arch",
  ],
  [
    WHOLE.of("examples/showcase/lib/bathrooms.arch"),
    "ad49d5bb8efc0236c740cf6f7222e981fd0f9617a4a25a2d6a1e1dba78cfd195",
    "examples/showcase/lib/bathrooms.arch",
  ],
  [
    WHOLE.of("examples/showcase/lib/furniture-sets.arch"),
    "b22809623b3daa9407a49a84024e4e72c9bf283d15609fc09353e1a211312f35",
    "examples/showcase/lib/furniture-sets.arch",
  ],
  [
    WHOLE.of("examples/showcase/lib/kitchens.arch"),
    "f8e8cd1cd53c60bfea38e156086ff2846f56989bb2e9ffd04984e9fc1aca9583",
    "examples/showcase/lib/kitchens.arch",
  ],
  [
    WHOLE.of("examples/showcase/library-pavilion.arch"),
    // SR7.1a review of the dims auto showcase: the reading-room comment says what the R4500 call-out crosses, two lines longer, so the AST's UTF-16 spans after it shift (the parse digest only; the surface digest is unchanged) (was 9efcfdd0); SR7.1a: `dims auto all` replaces the hand dims; section A lengthened; three chairs a reading table; the room label placed (was 4d22d065); review of #1152: the void comment states when 3D cuts a void as one hole (was 01bf7950); comment corrected: a polygon void in a round room cuts true in 3D since SR8.1 (was 9e88899f)
    "60b1adc3da7b343ce2243c0bd71e3676f5671f9670c42328d49e4297c6f6d98e",
    "examples/showcase/library-pavilion.arch",
  ],
  [
    WHOLE.of("examples/showcase/renovation.arch"),
    // RM9.438: example source edited (was 4d5ff4ea). SR7.1a: `dims auto all` replaces the hand dims (was 222ed784); SR7.32 (was c974441e); CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was 27366e9b); review of #1279 (MINOR-1): a blank line and a comment before the landing counter(s) written last, so the AST spans after them shift (the parse digest only; SVG, describe and lint byte-identical) (was 54fb91d9)
    "b5be6846401a98231ef53b9d1f9626427c1a5ae2493ba5497bab26f09afc99de", // RM9.949 (was 4e959f88)
    "examples/showcase/renovation.arch",
  ],
  [
    WHOLE.of("examples/showcase/riverside-house.arch"),
    // SR7.1a review of the dims auto showcase: the car 150 mm west in its drive, off the site line (was f34b5322); SR7.1a: `dims auto all` replaces the hand dims; sections A and B lengthened; car, gate, two trees and the dining set moved (was 83ab4e10); review of #1152: two stools on the hob-free half of the island (were three, one across from the hob); dims comment made exact (was a183eaa1); SR7.73: lounger drawn along its length; the kitchen cooks on an `island` where a `bar_counter` stood in, its wall hob and hood gone; dims comment corrected (was d0bc742d)
    "7ee57aaa4a2d253b3c313f0851f16ec2b8ee73db523bad0efa4a9d7667ff8394", // RM9.949 (was 71138868)
    "examples/showcase/riverside-house.arch",
  ],
  [
    WHOLE.of("examples/showcase/row-houses.arch"),
    // SR7.8 (was 500d2c61): the same source edit, four `furniture chair` statements removed from `ground`
    // SR7.1a: `dims auto all` replaces the hand dims; a bicycle 100 mm nearer the street (was 85b4cac5)
    "7794e0ccbe89a01845978b03b911fb2af66f5422b3ae1229ba26e03f6049af25",
    "examples/showcase/row-houses.arch",
  ],
  [
    WHOLE.of("examples/showcase/studio-office.arch"),
    // RM9.469: rack, two pods, one WC moved off columns (was ab2f77b7). SR7.1a: `dims auto all` on A2 landscape (was A3) replaces the hand dims; its W_DRAWING_OVERFLOW is gone (was 3942510f)
    "4068a3ca70f3cfacb5ed1ed9582b5809988210819c93958525173ff3cd8caeb1", // RM9.949 (was 5c6798d9)
    "examples/showcase/studio-office.arch",
  ],
  [
    WHOLE.of("examples/studio.arch"),
    // RM9.211 (was 20c91dd1): header comment corrected, comment only at the same byte length (owner approved the re-pin, 2026-12-18); the payload pin above is unchanged; CV11-examples (was b148bf3f): example source edited (hob landings added)
    "91a7d52a95cc7a5567218bdc08f6703442e785876ba6b3d098dec1bf20a3f083",
    "examples/studio.arch",
  ],
  [
    WHOLE.of("examples/terrace-row.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 3d73f2d0)
    // CV08 (was 4833269d): example source edited (sofa turned to face the room); CV11-examples (was 293020ff): example source edited (hob landings added)
    "47f52f88fca5c36e2b5b3db62967bacd8e710fc83c2bb414bfa7de5e753e4c38",
    "examples/terrace-row.arch",
  ],
  [
    WHOLE.of("examples/themed.arch"),
    "2f0d2f5cfc6554329a83ecb771ca74b3f5003b8e2a740a90afcd45acbe2a4ccb",
    "examples/themed.arch",
  ],
  [
    WHOLE.of("examples/tiny-house.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was f9d5547a)
    // RM9.438: example source edited (was 9fd791a6). CV11-examples (was 7bbc5132): example source edited (hob landings added)
    "a285b1eef527f10f7f0d15d83c6a03921b16953fa77fcf7e2672e113155345d9",
    "examples/tiny-house.arch",
  ],
  [
    WHOLE.of("examples/townhouse.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 355d36bd)
    // CV13 (was 15248124): example source edited (chairs added); CV08 (was fe053841): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was b1a3d925); CV11-examples (was 2a4a5862): example source edited (hob landings added)
    "6b40a681c768146d4f6d7016b91ace4ff4eda91a5bc05364f34c762f87888a54", // RM9.949 (was 9e5d64a8)
    "examples/townhouse.arch",
  ],
  [
    WHOLE.of("examples/transit-hall.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 1d864acd)
    "9f31aba2701e1be11a7bf5205e4503d92e92c6e455e1510a358b30ad81663e3a",
    "examples/transit-hall.arch",
  ],
  [
    WHOLE.of("examples/turning-stair.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was 9846048e)
    // CV14: example source edited (stairwell void added) (was c73923d7)
    "031d280d381c88f85f342f381f5cd82c20ba76c500b6f50b31070bf8f3371d6d",
    "examples/turning-stair.arch",
  ],
  [
    WHOLE.of("examples/two-bed.arch"),
    // CO.1: the parse holds the `size` clause the example now writes; without them, offsets mapped back, it is the parse pinned here (was a1f390c9)
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was f38a7543)
    // CV13 (was 5d492952): example source edited (chairs added); CV11-examples (was 3b728bc5): example source edited (hob landings added)
    "16a4f11564990e8885570e1031f7fa43cd7dd81bc15580f328db24a15750230d",
    "examples/two-bed.arch",
  ],
  [
    WHOLE.of("examples/two-storey.arch"),
    // AF9: the parse holds the `posSpan` and `wallSpan` an opening's lead now records (no semantics); without them it is the parse pinned here (was a2400915)
    // RM9.438: example source edited (was 72381bca). CV11-examples (was 26bcf83d): example source edited (hob landings added)
    "f34b962e4e15f2a7339e81be70d33da7670dacddf892fd45fe9dcb90372a3489",
    "examples/two-storey.arch",
  ],
];

// The same original is the oracle for three sweeps. Keep only the bytes they compare, and compute
// them lazily so a single filtered test still has its oracle. Never cache a rewritten input.
const messages = (ds: ReturnType<typeof lint>) => ds.map((d) => `${d.code}: ${d.message}`);
const originals = new Map<string, { surface: string; drawing: string; said: string[] }>();
function original(file: string, src: string) {
  const known = originals.get(file);
  if (known) return known;
  // The shared surface payload, unjoined: every page, describe, lint, compile diagnostics.
  const parts = allStoreysDiagnosticsParts(API, src, { world: API.worldAt(dirname(join(ROOT, file))) });
  const result = {
    surface: sha256(parts.join(" ")),
    drawing: parts.slice(0, -2).join(" "),
    said: messages(JSON.parse(parts.at(-2)!)),
  };
  originals.set(file, result);
  return result;
}

suite("clause order: the byte-identity law", () => {
  it("has one row for every .arch under examples/", () => {
    expect(BASELINE.map((r) => r[2])).toEqual(archFilesUnder(ROOT, "examples"));
  });
  for (const [surface, ast, file] of BASELINE) {
    it(`${file} parses, draws, describes and lints as before`, () => {
      const src = readFileSync(join(ROOT, file), "utf8");
      expect(astDigest(API, src)).toBe(ast);
      expect(original(file, src).surface).toBe(surface);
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

// clausesOf asks for the same token stream for every statement in the file. Both orders
// scan that one immutable input, including the same parse tree.
function forPermutations(src: string): PermuteApi {
  const stream = lex(src);
  const tree = parse(src);
  return { lex: () => stream, parse: () => tree };
}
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
      const before = original(file, src).drawing;
      const api = forPermutations(src);
      for (const [name, order] of ORDERS) {
        const p = permuted(api, src, order);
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
      for (const [k, n] of Object.entries(permuted(forPermutations(src), src, (p) => [...p].reverse()).count))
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
 *  every UTF-16 span taken out: those move with the word. */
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
  let total = 0;
  for (const file of archFilesUnder(ROOT, "examples")) {
    const src = readFileSync(join(ROOT, file), "utf8");
    const moved = kindsToEnd(src);
    total += moved.moved;
    if (moved.moved === 0) continue;
    it(`${file}: every storey's SVG, describe() and lint() are unchanged`, () => {
      const world = makeNodeWorld(dirname(join(ROOT, file)));
      expect(moved.src).not.toBe(src);
      expect(parseErrors(moved.src)).toEqual([]);
      const before = original(file, src);
      expect(drawnAndDescribed(moved.src, world)).toBe(before.drawing);
      expect(messages(lint(moved.src, { world }))).toEqual(before.said);
      expect(format(moved.src)).toBe(format(src));
    }, 30_000);
  }

  it("moves a real number of kind words", () => {
    expect(total).toBeGreaterThanOrEqual(KIND_MOVE_FLOOR);
  });
});
