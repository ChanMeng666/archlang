/**
 * `void … polygon` and `void … rail` (issue #405, plan decision CR-D8): the byte-identity law.
 *
 * A plan that writes neither form resolves, draws, describes and lints exactly as before, down to its
 * Scene and the steps its resolution spends, in the accessibility profile and on the circulation
 * overlay too. Each digest is {@link stairLawDigest}, the widest law body the repository has
 * (`test/helpers/block-stair-law.ts`), **measured against `src/` at `659f509f`** (`main` before the forms),
 * that tree extracted by `git archive`, the body and the rows imported from this branch and handed
 * that tree's compiler. The rows are every plan the block-stair law pins, the `sheet text` and gaps
 * laws' inline rows, then {@link VOID_INLINE_ROWS}: a rectangle void on every path that now reads a
 * void's pieces, the balcony railing whose drawing the void's now shares, the two words as names,
 * and the refusals.
 *
 * In this table the digest comes first, for the reason the block-stair law's does: a row keyed by a
 * path holding `access` is the shape the secret scanner reads as a credential.
 *
 * Why the rows hold: a rectangle void is its own one piece (`voidPieces` returns it), so every
 * reader of the hole gets the list it got before; `poly`, `parts`, `rail` and `railEdges` join the IR
 * only when written; the rectangle draws its three nodes and nothing more; `drawCost` is `1 + 2 + 0`;
 * and the balcony's railing is the same arithmetic in the same order, moved into `railRun`. Nothing
 * new is evaluated, so no step is charged.
 *
 * {@link VOID_FIXTURE} writes the forms. It is inline, not a file, because several corpus tables walk
 * `test/fixtures` and pin its counts, and the premise test below holds it to them.
 *
 * A digest moving is a finding to explain before it is a diff to re-measure.
 *
 * Re-measured for CO.1 (RM-D56): `against` with no `size` now reports a footprint the `grid`
 * snapped (`W_GRID_SNAPPED`, "catalogued size"). Two kinds of row moved, each proven before it was
 * re-taken by a scratch script that runs this suite's own digest body (the PR states the method and
 * its output). A plan that relies on the snap (`test/walls-from-rooms/two-bed.arch` and its table
 * twin) moved by the added entries only: its source as `main` has it, through this branch's
 * compiler, with exactly those entries removed from `compile().diagnostics` and
 * `describe().diagnostics` and the 64 steps (`DIAGNOSTIC_STEPS`) each one charged taken back,
 * reproduces the old digest; SVG and `lint()` did not move. The examples that relied on it now write
 * the snapped size out (RM-D56 condition 3: warning-free, the drawing unchanged); their rows moved by
 * the inserted bytes alone: with every span mapped back across the inserted `size` clauses
 * and the step count `main` measured put back (a written size costs 2 steps), the old digest returns.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 26 digests, of the
 * 26 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * re-measured by AF7 (#977): only added related notes; strip==old proven (RM-D69; the check is the
 * `AF7_MAIN` test below, through `test/helpers/af7-notes.ts`).
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { resolveAll } from "../src/resolve-full.js";
import { TRANSFER_ROWS } from "./stair-transfer-digests.js";
import { describeWithRowSums } from "./helpers/room-union-law.js";
import { af7StrippedApi } from "./helpers/af7-notes.js";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD, type World } from "../src/world.js";
import { type StairLawApi, stairLawDigest, stairLawRows } from "./helpers/block-stair-law.js";
import { GAPS_INLINE_ROWS } from "./tables/gaps-plans.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import { SHEET_INLINE_ROWS } from "./tables/sheet-text-plans.js";
import { VOID_FIXTURE, VOID_INLINE_ROWS } from "./tables/void-rail-plans.js";

const stepsOf = (src: string, world: World | undefined): number => {
  clearResolveCache();
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  if (!ast) return 0;
  const w = world ?? NULL_WORLD;
  return evaluationSteps(resolveAll(link(ast, w, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, w));
};

const API: StairLawApi = {
  compile,
  describe,
  lint,
  stepsOf,
  lintA11y: (src, world) => lint(src, { ...(world ? { world } : {}), profile: "accessibility-advisory" }),
  overlaySvgs(src, world) {
    const o = compile(src, { noCache: true, overlays: ["circulation"], ...(world ? { world } : {}) });
    return o.pages ? o.pages.map((p) => p.svg) : [o.svg];
  },
};

const ROWS = [...stairLawRows(ROOT), ...SHEET_INLINE_ROWS, ...GAPS_INLINE_ROWS, ...VOID_INLINE_ROWS];
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** Does a source write either form? A `void` node with a `polygon` or a `rail`, at any depth of the parse. */
const writesAForm = (src: string): boolean => {
  const plan = parse(src, BUILTIN_REGISTRY).plan;
  if (!plan) return false;
  const seen = (v: unknown): boolean => {
    if (Array.isArray(v)) return v.some(seen);
    if (v === null || typeof v !== "object") return false;
    const o = v as Record<string, unknown>;
    if (o.kind === "void" && (o.polygon !== undefined || o.rail !== undefined)) return true;
    return Object.values(o).some(seen);
  };
  return seen([plan.body, [...plan.components.values()]]);
};

const WITH = (form: string): string =>
  `plan "T" {\n  units mm\n  room id=a at (0,0) size 6000x5000 label "A" uses hall\n  ${form}\n}\n`;
const L = "(1000,1000) (4000,1000) (4000,2000) (2000,2000) (2000,4000) (1000,4000)";

/** Measured at `659f509f` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["c5fcd91119181ed55f7bde038430193ebb05b4d3d43e6d487c0c935ffb5f2549", "examples/accessible.arch"], // net room stamps and basis note (was e33e9923)
  ["30128834c9a175f770a7e0ab39b8e41b7a59087b7358ff4d3b996004f3ff35c8", "examples/aquarium.arch"], // RM9.520: two openings on arcs move 21 mm onto them (was 2cbb7a53). Net stamp precision (was 2cbb7a53). net room stamps and basis note (was bd2c1700). RM9.45 round 4: half-up net rounding (was 8f2c02fb)
  ["d04f08347a425787c36d2927c09f0bb6b3f734f3ce7297c972873615f4490ccc", "examples/attached.arch"], // net room stamps and basis note (was 90680592)
  ["1539cffad1950a1230b3652705b263d4f4866256319e35cb7fb0331ae807f8f0", "examples/bungalow.arch"], // RM9.299: fridge redrawn (was 8ad33840). net room stamps and basis note (was 2fd62cb9); CV13 (was 6f42bf9e): example source edited (chairs added); CV11-examples (was 199a5fd1): example source edited (hob landings added)
  ["18292144487add7d6e26c6d78f8dab828f95175cd486d992857a0fa5caea8047", "examples/classroom-block.arch"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 6ad5390e). net room stamps and basis note (was 6cfa5af4); SR7.37 (was d49a6cfc; tag fill)
  ["d2f6a63012bdfb00b5c0a3ce5a13d1306c5453099b4da0e8d8cf23e66dd53bed", "examples/clinic.arch"], // single rounding of room stamps (was d2f6a630); net room stamps and basis note (was cd9455d9); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was c442a6f4). RM9.45 round 4: half-up net rounding (was 9529f166)
  ["756cdbb72dadb7a2a74fd2f4d260f7fdafd7b52108c83bbe529ba79112ea2ac6", "examples/corner-cafe.arch"], // RM9.299: fridge redrawn (was ed1a091a). net room stamps and basis note (was 87674542); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 5b236fa2); CV11-examples (was eaa167d4): example source edited (hob landings added)
  ["ca5823b6f4570a6c0e84a6c147cc37d9f5c63c0ca78714c217c498d44511b422", "examples/courtyard-family.arch"], // RM9.299: fridge redrawn (was c846fbfb). RM9.299: bunk_bed and crib redrawn (was 6d1574ec); net room stamps and basis note (was 92bc9535); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was f7ee8f5b); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 50face33); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 87c48c37); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ef2bc67a); SR7.1 (was a6525197; chains stand off the building, not the ground); SR7.37 (was aed4e016; label mask); new example (RM8.5, the courtyard-family showcase); CO.1: the example writes its snapped `against` size out (+14 bytes), so only spans and the steps of the written clauses (+2) moved; see the header (was 64e5593c); CV11-examples (was c6b64e3f): example source edited (hob landings added)
  ["ba7d69c16f53fb25fe6d72a52fd37308e99ce3e2efb5087c4913452d876e6c39", "examples/courtyard-house.arch"], // RM9.299: fridge redrawn (was 209c04d9). Net stamp precision (was 209c04d9). net room stamps and basis note (was f68c4e2b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 75edf172); CV13 (was e9866c6c): example source edited (chairs added); CV11-examples (was 5f557f7a): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 6933e576)
  ["77edd61705adda8398af8158667b606ff068dbea02453c52d3f85487342fdc86", "examples/furnished-flat.arch"], // RM9.552: door hints offer only what fits (was 654ffc6e). RM9.496: swing gap wording and width at equality (was 63f994eb). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 2c968c1a). RM9.299: vanity redrawn (was 6c36e86a); RM9.299: the bidet redrawn (was cd85abea); net room stamps and basis note (was 2a18fd8f); CV11-examples (was fcb5a98c): example source edited (hob landings added)
  ["02b150b79d23e2032da397f4183aa52f5758555c3000f0ec59af311fcf87eb35", "examples/gallery-l.arch"], // Net stamp precision (was a1fac46e). single rounding of room stamps (was 02b150b7); net room stamps and basis note (was 5ebdd5ec)
  ["bb9354a0f0c2f442e1c33f1aff0d3342808eca7721c933c8280f1fa1ca9feef9", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was 7cabd24c). RM9.299: the bicycle redrawn (was cb7a99cc); RM9.133: balcony rail written out on its three free sides, none along the door (was 737576c1); single rounding of room stamps (was 737576c1); net room stamps and basis note (was 6c1dd2dd); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was bb2174f0); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 79005c03); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was a8957711); SR7.73: lounger drawn along its length (was 045e5c19); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was da281983); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 6478076c); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 8150c03a); SR7.1 (was 821d7a84; chains stand off the building, not the ground); SR7.37 (was 8ac4c45a; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; CO.1: the example writes its 2 snapped `against` sizes out (+26 bytes), so only spans and the steps of the written clauses (+8) moved; see the header (was dd673d71); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 6d595522); CV11-examples (was 6b0d83c3): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was db9b12fd)
  ["ca2b57f88c263bbee79649d328d1f623f39a51a28d7ff059482e03b9edef3b24", "examples/garden-loft.arch"], // RM9.438: example source edited (was 59acc442). RM9.299: fridge redrawn (was 91c7668a). net room stamps and basis note (was d6729d14); CV13 (was e9080ba7): example source edited (chairs added); CV11-examples (was 8be510d3): example source edited (hob landings added)
  ["29da3b6c034bb9a664ac910e24e7a006395e62bbcef5ae1f24f0f3a79723ce9e", "examples/hexagon-pavilion.arch"], // RM9.520: four windows on arcs move 1.7 mm onto them (was 84052326). RM9.367: remove duplicate φ6000 (was caabe59c). net room stamps and basis note (was bf0f2343); CV13 (was 6544b4c8): example source edited (chairs added)
  ["025065cfa194965943b321e372e22f02298b45629c163cf700c25a8a38959422", "examples/hillside-villa.arch"], // RM9.551: lint hints name a change that was tried (was 1df930f9). RM9.552: door hints offer only what fits (was 2237773d). RM9.520: window_10 moves 28.3 mm onto its arc (was 7b093921). RM9.496: swing gap wording (was 282174c2). RM9.299: dishwasher, dryer, fridge redrawn (was d9ba5869). net room stamps and basis note (was 9a79dc59); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 0bade3f4); SR7.73: lounger drawn along its length (was 02886ed9); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f7b5023); SR7.1 (was 17c592eb; chains stand off the building, not the ground); SR7.37 (was b82eb6d4; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; CO.1: the example writes its 3 snapped `against` sizes out (+40 bytes), so only spans and the steps of the written clauses (+12) moved; see the header (was 6a0a3529); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was c9f89e9a); CV11-examples (was 2ddd96e7): example source edited (hob landings added)
  ["05aa1792db585e01cbde151ead44eb38cf055893c8d15a4dbdf0bf64f0a5e524", "examples/imports.arch"], // RM9.552: door hints offer only what fits (was d6ba2984). RM9.496: swing gap wording (was 1b98f00a). net room stamps and basis note (was 8fa9d598); CV11-examples (was 943cb8db): example source edited (hob landings added)
  ["a468a4e15f0b153628e13a01b9d6b20c35d9baf776a664b5c58ebb298e7c7a4c", "examples/knob-flat.arch"], // net room stamps and basis note (was ba3a52a9); new example (P4, the knobs example), as in ./block-stair-byte-identity.test.ts; CV11-examples (was 5ab98e5e): example source edited (hob landings added)
  ["02a9d1c749529fd3083aa9769c3b71d06241e9ac2add7bf8b90202f318b1221f", "examples/laneway-house.arch"], // RM9.551: lint hints name a change that was tried (was b04f260d). RM1.5b: the north arrow's last decimal rounds a half away from zero (was 8bceaafb). RM9.299: fridge redrawn (was 3a5e3427). net room stamps and basis note (was 7bcd17e5); CV13 (was 9613d624): example source edited (chairs added); CV11-examples (was d454b143): example source edited (hob landings added)
  ["f35981e8105537909b2fb1ad557d4ca533c67acb6fa908ce8f56be5140324c35", "examples/library.arch"], // RM9.367: remove duplicate R8000 and φ16000 (was 8c3d10d1). RM9.299: fridge redrawn (was 88428b3f). net room stamps and basis note (was 337ecd1a); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was afb8fe77); CV11-examples (was 9cb4907a): example source edited (hob landings added)
  ["8d09050efe3a8470cbde4dcff03afff247b085eceb3537b895f231194f6de5d9", "examples/materials.arch"], // RM9.552: door hints offer only what fits (was 78d643b1). RM9.496: swing gap wording and width at equality (was 09f3a9c4). net room stamps and basis note (was d3c100ef); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cff60bd4); RM9.424: the corner of two walls is mitred (was 6c7b24d4); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 4a2ec202)
  ["9d2bb4b6a359bce7ef6ffbd3930182d72deddd5d5b534017f461f734f2e22002", "examples/museum-wing.arch"], // net room stamps and basis note (was 289fb16b)
  ["f85ce352adf2d084283a1142e8813d4d6c8bbf316354a2ebe92f534d4e2281ff", "examples/museum-wings.arch"], // RM1.3c: museum-wings' two main leaves are one doorway (was 7166f761). net room stamps and basis note (was e19d0a54)
  ["febb18fe204f3f19bc5a7e71086aff64ef32dbcddedf951020b5771489eea9cc", "examples/museum.arch"], // RM9.469: overlay walk goes round columns (was e6d0fbe1). Net stamp precision (was e6d0fbe1). net room stamps and basis note (was 0f549bd3); CO.1: the example writes its 5 snapped `against` sizes out (+65 bytes), so only spans and the steps of the written clauses (+10) moved; see the header (was 8acbd708). RM9.45 round 4: half-up net rounding (was 7ac27bb8)
  ["95c1f6c016813355870be88093805fdfa87b491205a6d98ce71db27d89241d2f", "examples/one-room.arch"], // net room stamps and basis note (was 232be7cd)
  ["4a28993113570ceaa5e58ff9f684d57bc3d423d83d2a3b4ef137d522870e608c", "examples/parametric.arch"], // net room stamps and basis note (was a1ced0fb); RM-D228, RM9.124 (4) B (was 5b51d5a3): the example declares `paper A4 landscape` (was b492cdf4): the example's comment lines cut
  ["8cdc953e194ef451ac571b882e06f550adfe164e598dc2c7c858c543762f9b7b", "examples/practice-office.arch"], // RM9.299: fridge redrawn (was f5e68e79). single rounding of room stamps (was f5e68e79); net room stamps and basis note (was b106a039); SR7.37 (was 904fb51c; tag fill); CV11-examples (was a599080f): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was e56a5b1b)
  ["73f27a90f63273f2033bb857e99e193865ad6edca9d48bcc119888a0920d62fe", "examples/relational.arch"], // RM9.551: lint hints name a change that was tried (was 708d0356). RM9.299: fridge redrawn (was d2b4275a). net room stamps and basis note (was 43ac28b2); CV11-examples (was 02918cde): example source edited (hob landings added)
  ["1607a8c83b76a216e12c9c99a3f8569ef1ffbc706b931fb8d202478ad457ecd7", "examples/remodel.arch"], // RM9.552: door hints offer only what fits (was 9f798ecb). RM9.299: fridge redrawn (was 50c9ad39). net room stamps and basis note (was 3f0e4c35); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 5602f0aa); SR7.32 (was 603bf89e); SR.15 (was 478656af); CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header (was a4a2014e); CV13 (was 0e04f3b7): example source edited (chairs added); CV11-examples (was b21d357f): example source edited (hob landings added)
  ["a93e91bcd9d1e038e2b8bc80c122e1614cdb374d18a2dc1dc93a69f523769933", "examples/sheet-notes.arch"], // issued sheet note (was c7627dfe); net room stamps and basis note (was 43c61dc1); SR7.37 (was 76ddb8d1; tag fill)
  ["b9f84bf01d0d64f85138becaf24b7835fdb50f24c5612d535edf0652d17e82ab", "examples/studio.arch"], // RM9.299: fridge redrawn (was 7359251f). net room stamps and basis note (was c17a9171); CV11-examples (was f6a6a81f): example source edited (hob landings added)
  ["2658011991662eec850355970e31835af753364cf23f507c94473107c0bdddfd", "examples/terrace-row.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 053446cf). RM9.299: fridge redrawn (was 20556d68). Net stamp precision (was 9b357ee5). single rounding of room stamps (was 20556d68); net room stamps and basis note (was 5a6702b7); CV08 (was bd6056a8): example source edited (sofa turned to face the room); CV11-examples (was 4cf26b4a): example source edited (hob landings added)
  ["1b3933fd924fff81ac68fc2ac114466c6981bc3e967ed387d5c10a0f43e6baf3", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was 52ec13a3). net room stamps and basis note (was 267462f9)
  ["86bcabfca8b0dc3184829bec2988fafa13295b96b5cc329bd956b8418c8563f3", "examples/tiny-house.arch"], // RM9.551: lint hints name a change that was tried (was 049e3181). RM9.438: example source edited (was d77d9be9). RM9.299: fridge redrawn (was 2a4d4076). net room stamps and basis note (was d0ad42cc); CV11-examples (was 1a78c553): example source edited (hob landings added)
  ["0026d612b1b0822cb2a0643a5e9f0745983968e28083f4b8637362e786476adf", "examples/townhouse.arch"], // RM9.299: fridge redrawn (was ecbc5cdc). net room stamps and basis note (was 1d5f94ff); SR7.38 (was f9e48eb8; thickness figure outside its unchained wall); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was efcb311a): example source edited (chairs added); CV08 (was 8643a4e3): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was b217f543); CV11-examples (was a45a94df): example source edited (hob landings added)
  ["df0b3f7eb8cccfb8040446ee66b4c6c3f3ff7c8f468a9443f736bd8626b42cbd", "examples/transit-hall.arch"], // RM9.469: overlay walk goes round columns (was b7518959). net room stamps and basis note (was 0fd9ba46)
  ["394e774c7c077e932364eca282918052375c459277af9aac4ce46248e63947b7", "examples/two-bed.arch"], // RM9.496: 150 mm gap clears the bed (was cf191ccd). RM9.299: fridge redrawn (was d8d59647). net room stamps and basis note (was 47b3d123); CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header (was f220acec); CV13 (was ea10c4f2): example source edited (chairs added); CV11-examples (was 6fa4bd1d): example source edited (hob landings added)
  ["22c2032080332b64111ec0d83ee45ba8037f980c4052a1c3cfc9f45d3b05db55", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was bd07f615). RM9.438: example source edited (was 7d755c1b). RM9.299: fridge redrawn (was a54c3c03). net room stamps and basis note (was 3360d2ba); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 9c3489d3): example source edited (hob landings added)
  ["ad992d7eb3dfdc3c744a86bf1ffa0cb6002f769b4aded17b30a3fd381d0c431c", "test/fixtures/axes-grid.arch"], // net room stamps and basis note (was 429d048d)
  ["484f29490a0578de66b58f15917dc04db0c1b0cf3658f5b9af628536278238dc", "test/fixtures/chain30.arch"], // net room stamps and basis note (was 8b201a10)
  ["4581f4eda2b56eee1d8a54e11dccdd2acbf41726ca703b488b2d822b2ffdb54c", "test/fixtures/dense-bays.arch"], // RM1.5b: a printed negative half rounds away from zero (was 2e5eee6b). net room stamps and basis note (was c08051d0)
  ["840499cc7970e56b6b061957ebcc8b36938290183968cecb23b3d6f9ecc66bdd", "test/fixtures/dense-office.arch"], // RM9.552: door hints offer only what fits (was d418481d). RM9.496: swing gap wording and width at equality (was fa08b517). RM9.299: fridge redrawn (was ad03c1bd). Net stamp precision (was 0f23e119). single rounding of room stamps (was ad03c1bd); net room stamps and basis note (was f7474de3); SR.15 (was de027848); AL6: a new row; E.18 (was d3a5dfbb), see ./byte-identity-baseline.ts
  ["972d331e72d6c2d860db4a519d653396f11f52bd134ce013674a36999efed0c2", "test/fixtures/diff-a.arch"], // net room stamps and basis note (was b9215930)
  ["60edbae2901950bc3787c30e1340fe1d74a1371e8fa8c36ca86245feb897a29a", "test/fixtures/diff-b.arch"], // net room stamps and basis note (was cc20d682)
  ["2b8add2eddfe5f2af9882d6f1d819aa1fdce9319d7296c92c2f4688372fa2041", "test/fixtures/diff-circ-a.arch"], // net room stamps and basis note (was 03541434)
  ["f4e29623718178c37201e966745cb260a8737de83cbf9df53b0c1c182a2fb8b4", "test/fixtures/diff-circ-b.arch"], // net room stamps and basis note (was f10e7174)
  ["1ccb861b0aa677ae1b2e0bd3a31f6d538eceb30516ee3497dc008ebd1751bbb1", "test/fixtures/lock-before.arch"], // net room stamps and basis note (was d2e33f0f)
  ["82b97e4b7279f36a99fdce7d0452b20d55acae32ce1a5334ec2aa4b9d00ac6aa", "test/fixtures/lock-partition-moved.arch"], // net room stamps and basis note (was a5b01059)
  ["1b81feb25e81f16636739b79f02e61aa619c050f2f6fea74e59d94d6f899b33b", "test/fixtures/lock-window-moved.arch"], // net room stamps and basis note (was bfe79454)
  ["f992df2f92d1effc0ebdedcab3c6c86de06df34304c4b60419ed6dc2265c5533", "test/fixtures/off-path-bypass.arch"], // RM9.551: lint hints name a change that was tried (was aecb792f). RM9.552: door hints offer only what fits (was 6bd1d2e3). net room stamps and basis note (was c80e318b); RM1.4: the unknown-furniture search is charged to the step meter (+29 steps: `cabinet`, 234 -> 263) (was ff686ab3); AF9 (was d340196f): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint() (both profiles); SVG, describe(), the diagnostics and the steps are unchanged, and with that fix taken out the old digest returns
  ["fb956bae4327a4700c90365a4a3d0a157521e018be0f841c4c488d85d54e2b3f", "test/fixtures/schedule-sheet.arch"], // net room stamps and basis note (was a79a5b2d); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 2a9bdda5)
  ["4d7cb4fcc705ddc25cb7eab122e88b9b37c5c0cf4e22e63444fe3a2d9d3ebc49", "test/fixtures/star30.arch"], // net room stamps and basis note (was 6ceeddc6)
  ["ab1cb13ff8387d1546d1f8593caa8bc50409746fa4cf70ecb8a1d9382154c593", "test/fixtures/storeys-eaves-overflow.arch"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was c3bd4eda). RM9.438: lint gains W_FURN_CLEARANCE (was b1b2874e). RM9.299: fridge redrawn (was 1084132b). net room stamps and basis note (was a6aa1d11); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; SR7.1b/SR7.1e (was 143ddd7b): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives ce1a0f0c, in which neither storey warns; SR7.1h (was 85737b29): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers, SVG and lint() unchanged; CV11 (was 028d99d6): W_HOB_NO_LANDING registered
  ["5febcfb91b9a3e7bc23705df313a0ac218fb64f35aae5a19b607b313ddca79fb", "test/fixtures/zones-levels.arch"], // RM9.2, see ./byte-identity-baseline.ts
  ["4592bd8d670003f53185fda5fd9c5eeaf4cf707b5487684a38ad1998f2e08a52", "test/fixtures/zones-wings.arch"], // net room stamps and basis note (was ee9f057b)
  ["1ca9cf0446ace1aed8382710b873ae988e806abd546afc0ab3fcbe7821ddb871", "test/walls-from-rooms/relational.arch"], // RM9.551: lint hints name a change that was tried (was a2f304e2). RM9.299: fridge redrawn (was 21acf53f). net room stamps and basis note (was f4434d35); AF9 (was edc62a57): under `accessibility-advisory` (a 450 mm landing) `W_DOORWAY_BLOCKED` gains a maybe-incorrect move of the door; SVG, describe(), the diagnostics, the default lint() and the steps are unchanged, and with that fix taken out the old digest returns; CV11-examples (was 61565f38): example source edited (hob landings added)
  ["fbe184d85f54977318950be02730b8885bfa372573db9943da68026051bf6eef", "test/walls-from-rooms/studio.arch"], // RM9.299: fridge redrawn (was 63266c3e). net room stamps and basis note (was dcd7f821); CV11-examples (was beff13e3): example source edited (hob landings added)
  ["39d6ab77c32a6bd3fe43e66442ed269cefa42d141d424d7c6b2b802047efdd62", "test/walls-from-rooms/two-bed.arch"], // RM9.496: 150 mm gap clears the bed (was 424367cd). RM9.299: fridge redrawn (was fbd89ca4). net room stamps and basis note (was f904d9fa); RM1.4: snapping is now reported (this test plan's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was 73d42f0e); CO.1: +1 W_GRID_SNAPPED (a sizeless `against` piece on a grid), steps +64 = 1 x 64; see the header (was cd33c0b4); CV13 (was 4a1ab38e): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was ede95165): example source edited (hob landings added)
  [
    "6a6e6501730978f54f0712034aea5cc44371ca197c1d25173ab21d4e9ee3968b", // RM1.5b: a printed negative half rounds away from zero (was 87cfb281). net room stamps and basis note (was ef6b4cf5)
    "test/walls-from-rooms/widen-after-authored.arch",
  ],
  ["45bd75bcbe01752b8700914848d864571485c6441b8762e50790b5ee33e5e234", "test/walls-from-rooms/widen.arch"], // net room stamps and basis note (was 218c72e6)
  ["fbe184d85f54977318950be02730b8885bfa372573db9943da68026051bf6eef", "plans:studio-twin"], // RM9.299: fridge redrawn (was 63266c3e). net room stamps and basis note (was dcd7f821); CV11-examples (was beff13e3): example source edited (hob landings added)
  ["39d6ab77c32a6bd3fe43e66442ed269cefa42d141d424d7c6b2b802047efdd62", "plans:two-bed-twin"], // RM9.496: 150 mm gap clears the bed (was 424367cd). RM9.299: fridge redrawn (was fbd89ca4). net room stamps and basis note (was f904d9fa); RM1.4: snapping is now reported (this test plan's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was 73d42f0e); CO.1: +1 W_GRID_SNAPPED (a sizeless `against` piece on a grid), steps +64 = 1 x 64; see the header (was cd33c0b4); CV13 (was 4a1ab38e): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was ede95165): example source edited (hob landings added)
  ["45bd75bcbe01752b8700914848d864571485c6441b8762e50790b5ee33e5e234", "plans:widen-4000"], // net room stamps and basis note (was 218c72e6)
  ["b4c7ce43237fad550d4e8f685371889d81ccc8dc0b68a3e01c80f602223075db", "plans:widen-4500"], // RM1.5b: a printed negative half rounds away from zero (was 0d580023). net room stamps and basis note (was f472897e)
  ["117d128afd99bd70a3db686d3e71e0f63a6af1c2cf187316a54fc914c8a76554", "plans:courtyard"], // net room stamps and basis note (was 0270eae7); CV-F1 (was ebc0bb54): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["b3bc0290ed89ed5feb77ae3f48cd21c97a3906b31e82a16c25b617496ac7f0da", "plans:void-hole"], // RM1.5b: a printed negative half rounds away from zero (was b0ac65fd). net room stamps and basis note (was cfff7f7e); CV-F1 (was bc452991): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["d9207297063971502576c2960bfe1bd67c2498e53f140fb46c2633fb75118ce4", "plans:instances"], // net room stamps and basis note (was 01402210)
  ["26f560b6dbd1ba222126af864802f2c45a0f36c6a6f55223a131a076579613ac", "plans:coexist"], // net room stamps and basis note (was 27fd4888)
  ["7be9dcaea4b587b54406854ef539cadc05716ccb4433818abac8a9b4ba18815d", "plans:refused"], // AF7 (RM-D69): only added related notes (was f48b445c, AF7_MAIN)
  ["50da7255f2ee1077e761237daf0fe2db0b5895f06c9e4cdc1eb5f16e9b3c9094", "plans:open-plan"], // net room stamps and basis note (was 51afd9a7); SR7.1c (was 3aaa811b; SVG only: the 100 thickness figure leaves the boundary `open between a and b` voids whole, which the drawing does not show, for the drawn b|c wall; with that fix off the old digest returns); SR7.38 (was af558fd3; thickness figure outside its unchained wall); SR7.37 (was 3eb57e6f; tag fill); CV-F1 (was 3242407c): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["e68e9eb5d2ac77b637ce4fde5701a5b8f9f2d105bacbf5f7b1e14dc6b2f4486b", "plans:open-width"], // net room stamps and basis note (was fa33d4d5); CV-F1 (was 51d28947): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["adfe00b84d2356bc52d9f682fb768df6c4fc43e1471fd3466478401eb15a6a8b", "plans:open-instances"], // net room stamps and basis note (was 04225c59); CV-F1 (was fc878a60): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["5c13261d26b3e823caca5be0039c06c3b20432086d11afc430f89fc1e2cd2fc4", "plans:clauses-refused"],
  ["a38511f03dea537d4677dab15c1a9a0efcfca2de1844710651838778e8c3e1ee", "inline:issue-hybrid"], // net room stamps and basis note (was f3b8b757)
  ["d9f67885df96b5fd60695e68fb53bd9ecefd88b67c6f5f43bb176d0df310c6ca", "inline:typed-walls"], // net room stamps and basis note (was fe5d6778)
  ["d4e08e4273934c2d1300162ec2d45ddb7446a6e6bef0b0b7c435aca39c3dfe61", "inline:except-slanted"], // net room stamps and basis note (was e140a63b)
  ["0fb6ebc0cd8acfe4815c6b70aee278affd92acc8e7712d0bbba7eb17e5208bf6", "inline:clauses"], // net room stamps and basis note (was 726bee42); CV-F1 (was 6e436733): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["33a2c2190e8e6afdb639030c393a393338283a8496d33654a7fdc42af4ade06c", "inline:door-beside-excepted-L"], // net room stamps and basis note (was ffcbcbe4)
  ["adc92e08be900c14a737228797c23b66ad08c1ce9e71a99154ddb51da15f1ef5", "inline:door-positions"], // RM9.552: door hints offer only what fits (was 661c63e7). net room stamps and basis note (was 9a461091)
  ["b5fc44cd1e1965550c229a17a86e73cbd08d8e1fabf53659616c7a5b1ef7eacd", "inline:door-refusals"], // AF2 (was b699986d): `E_LAYOUT_REF` on room e is spanned on its unknown id `nowhere`, not the statement, and the search for a near room id charges 8 steps (1027 -> 1035); SVG, lint() and every other diagnostic are unchanged, and main's span and steps put back give b699986d; AF9 (was 49ed81b6): `E_OPENING_DATUM` on d4 (no position) and d5 (`at 800`, no datum) gains a has-placeholders fix and `E_OPENING_NIB` on d7 a maybe-incorrect move to `at 600 from start`, in `compile().diagnostics` and `describe().diagnostics`, and the refusal paths' search charges 49 steps (1035 -> 1084); SVG, lint(), every message and hint are unchanged, and with those fixes taken out and main's steps put back the old digest returns
  [
    "3b6e06286e41408591e89a03c10473862aa06476cb343bec7863c0fa496c5b4a", // net room stamps and basis note (was c393511a)
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  [
    "d6a66586ebc7fdb4a2b9dc9b070f48e64a190e05c37a4b6945131c97bc07641d", // net room stamps and basis note (was d64569da)
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  [
    "a9ec90e8c1feb65151e2ca5af715441254d9d914a15eace5a02124999fd0f289", // net room stamps and basis note (was b49e58a3)
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  [
    "b85f26830adc37b40fc92b489b9aa1eb7c9de3f57e177b6b02deca2eaa460e99", // net room stamps and basis note (was 8c03e892)
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  [
    "03eff972aef0a7045ee43e49e759c4cd65a981ebce16de9a1f8854c2b8a0db4e", // RM1.5b: a printed negative half rounds away from zero (was d52316ba). net room stamps and basis note (was eb907cc8)
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  [
    "0108e7f411e6cabee8656d4625bb1e1449f98d9e7062938d139035f831d450a4", // RM1.5b: a printed negative half rounds away from zero (was ab071022). net room stamps and basis note (was 3da79477)
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  [
    "bd9542a3e9f14a0b166dca369e6b75a14220798e182270b6e9d7e0e6bf71a4d0", // net room stamps and basis note (was 4984bbc6)
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  [
    "c9ec6c6af8b905a549f39f83ff433c2630c35aea71cd16def4954c12a5710f99", // net room stamps and basis note (was 892e49d3)
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  [
    "7f1a3224a269dd2e77be8e2209024cf94037eb97dd29c956dec5d9c4a846ee0c", // net room stamps and basis note (was 684112f5); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was a823dc72)
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  [
    "ddc14db77ae347ea4efa41bd39fb9b1a5739b2b67c805826c326fa2a70ef1826", // net room stamps and basis note (was cdb61413); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 7f034ceb)
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  ...TRANSFER_ROWS,
  [
    "68515fdb77c8c3d82cb29f8ce7addae9caeee41f0840e94e3538d24bc5f01b80", // RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was c0047ddd). net room stamps and basis note (was 62fd398e); RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 353f6241)
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  [
    "d997ace8a841e28ef9a0f32890967536ecca187ed328fcccf4e09bfd0e0091d6", // RM9.516: a default sill is marked `sill_default` (was 124139a0). net room stamps and basis note (was 7ed8985e); RM1.2a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 1fe18c7d)
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  [
    "f73ae7077d75d21a40146270e703cb6e3e2b02b9d91394e1ff98bf08497dfe8f", // net room stamps and basis note (was 93b8b328); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 4c04ddec)
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  [
    "0c7ee1b246c086d32c6b535d8368a3f9d185fd27e1fc22066f25afbb512075ef", // net room stamps and basis note (was 8169fd8d); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was ef8de37a)
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  [
    "3c1b14a2d8e8006ac17b28ab7018f14458eab15ef58c5d1bb099f514db0964df", // RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 57574818). net room stamps and basis note (was 548d00e0); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 0f46a66f)
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  [
    "8a43f642cdb34039928210a06576abbfd9bd5170f30c24d16afe822639bdbacc", // RM9.516: a default sill is marked `sill_default` (was c7b0953b). net room stamps and basis note (was 5d44365d); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 7c6caa77)
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  [
    "8e570be00c4e646bfca76dc464a9fdf2a2b021e946b3f71e6960b1ee63d8c934", // net room stamps and basis note (was 8f2476a7)
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  [
    "55eaab5ed5dc7be3515cd7c22f648bddbc03f1daa9d3635e0963e757091a11bd", // net room stamps and basis note (was 735dbe24)
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  [
    "98aa570b74b84039d399117f9f03602936b0700bec7f2c48818701ab09341d83", // net room stamps and basis note (was c3caa0da)
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  [
    "9b900c5d02b50d5fe1db976f3e6590698ab9cc3cda7a3ff326297f2b3c89441d", // net room stamps and basis note (was c287517c)
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  [
    "a6fb64c2c62b93ed13f5b15671d0d35dc89c98a4b5ac32889bc0ccea1368ba17", // net room stamps and basis note (was d290dcee); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 444444d9)
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  [
    "42cc422613651bb2b1f2259290c5cdccb0a75c41aed54eafd2fed8ccb04cbbe3", // net room stamps and basis note (was ef258a64); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: the twin draws its void as the stairwell (was 4d4bfb32)
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  ["1caace9032859e51ae98a6b7d186172286c83bf7cd93cc08a47c6e0e294196df", "inline:stair-words-as-names"], // RM1.5b: a printed negative half rounds away from zero (was 138b1424). net room stamps and basis note (was 80338256)
  ["59b967d7a5281e4e5faaf9e88c5bb2360aa843a6028c783683350db33970d2a7", "inline:stair-square-and-narrow"], // net room stamps and basis note (was f1497554)
  ["374d8f6f1a69c61107a013ede2869ba439a9433a529b5c86632d9276cce3c97a", "inline:stair-placed"], // RM1.5b: a printed negative half rounds away from zero (was d6da2b3d). net room stamps and basis note (was 0ba94606)
  ["298ac64d73eb203b13043aec78d1a876a9805608288a0567d6f995d4c2ab85dc", "inline:stair-arrival"], // RM9.528: what lights a room, stair arrivals and slides that fit (was 7fd37f87). net room stamps and basis note (was 0bb5e184); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 802586e9); ARC2c: its stair messages name the storey once (was 68d65af3); RM9.532: the lift, 400 mm off the wall below it, is stepped out of upwards, so on levels 2 and 3 it is the nearest shaft and the walk is 1900 mm, not 3500 (was baa2327f)
  ["e6eed958e1d4cea68f7981fce9964af4b5a26fa3d09ad3eafebb0992ce5cb727", "inline:stair-refusals"],
  ["1e9d114fa6522be3335f490693d677a052fc7363fd0bbc2b07b2f0849fe16494", "inline:stair-parse-refusals"], // AF4 (was 57879436): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 57879436
  ["c0be632f320b381b620e4455947aa6a5b99f8897413ba8da250ebeae9fb58a4f", "inline:sheet-word-as-names"], // RM1.5b: a printed negative half rounds away from zero (was c7c00c1c). net room stamps and basis note (was b26bc512); AF7 (RM-D69): only added related notes (was 4ee5b0cc, AF7_MAIN) · RM9.67: overlapping rooms counted once in totals (was 28c7d3bc)
  ["761b33233d4e50ffa85e65f8626a87b9dfa4b540a7517ab2b53c8bb505a25d42", "inline:sheet-macro"], // net room stamps and basis note (was 6b7f2d2d); AF7 (RM-D69): only added related notes (was 77ecc92e, AF7_MAIN) · RM9.67: overlapping rooms counted once in totals (was 8f36ee9b)
  ["3e3d674166f4a18d29e04b7aae50181c1e113bfc25b1400874fa14b0704b62f6", "inline:every-table"], // RM1.5b: a printed negative half rounds away from zero (was d1d2a4a8). RM9.528: what lights a room, stair arrivals and slides that fit (was 4b59a1cf). net room stamps and basis note (was e6def61a); SR7.74b (was 082c0a3b): the label placer moves the lawn's label off the 9301 chain's line, so the drawing (SVG, Scene, overlay) and lint() (one W_ANNOTATION_OVERLAP report fewer) move; describe(), the diagnostics and the steps are unchanged, and with the base build's drawing and lint() put back the old digest returns; SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 09bc7adf); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a28a319); SR7.1+SR7.38 (was b07b9ac3; chains off the ground; thickness figure outside); SR7.37 (was 3a10016b; tag fill and label mask); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 9d996ce4)
  ["eb6327f9f08ea75f3e3cfa20cbf6c7a3cc94f06017f37d9c830b8ca7b36a02f4", "inline:fractional-sites"], // RM1.5b: a printed negative half rounds away from zero (was 1dc65d9c). net room stamps and basis note (was bde3783a); SR7.38 (was c3bd0b21; thickness figure outside its unchained wall)
  ["4df881b97667921f10ebabdc0ef5a593c8f5fbc8724a8fba1bd396d9554b8d05", "inline:curve-call-outs"],
  ["b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573", "inline:sheet-near-miss-0"], // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  ["b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573", "inline:sheet-near-miss-1"], // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  ["b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573", "inline:sheet-near-miss-2"], // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  ["b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573", "inline:sheet-near-miss-3"], // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  ["b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573", "inline:sheet-near-miss-4"], // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  ["93c71098bef6e6816ebe9bbc8d464f1ff60b3e7af7c58e675feb08935babc6db", "inline:sheet-near-miss-in-a-level-0"], // AF4 (was 03f61da7): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 03f61da7
  ["93c71098bef6e6816ebe9bbc8d464f1ff60b3e7af7c58e675feb08935babc6db", "inline:sheet-near-miss-in-a-level-1"], // AF4 (was 03f61da7): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 03f61da7
  ["93c71098bef6e6816ebe9bbc8d464f1ff60b3e7af7c58e675feb08935babc6db", "inline:sheet-near-miss-in-a-level-2"], // AF4 (was 03f61da7): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 03f61da7
  ["05a2fb31dcb60bcc856585667e53bed2fbaeaed8fe0329d65bdcec00c2c3307d", "inline:hidden-word-as-names"], // RM1.5b: a printed negative half rounds away from zero (was 0da860ab). net room stamps and basis note (was d4b70387)
  ["fda12b19ce45f94a463846f4eb5c48e14ce8f4c0d8f8f56964232ac5a7d5dd63", "inline:hidden-on-the-next-line"],
  ["de34a387074b7ff67313167dd56887e5d9832645f4ddfd6d4f1667d80d4fe824", "inline:hidden-reassigned"], // net room stamps and basis note (was 5c3bacfa)
  ["dcd7eac05152be82421449546682c87d67ae38414084f42e7f484e3a6cc77aaa", "inline:hidden-near-miss-0"], // AF4 (was d597000a): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives d597000a
  ["331dfaa171e1d333393f6be74240dbe9b9423a14d0ed04f317ceb6cc385ccc88", "inline:hidden-near-miss-1"], // AF4 (was 2df6f722): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 2df6f722
  ["fde0df6d089aec339b4608049b620956138c1e5047c1a21c7bfa16b6d85431e9", "inline:hidden-near-miss-2"], // AF4 (was 6bbdf23e): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 6bbdf23e; RM9.79 (was 1f44eaef): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 1f44eaef; RM9.146 (was f9b1b03f): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives f9b1b03f
  ["1ff1bb21132c148762f588969326814d2b10940d19a723c19b210b450f09e3b2", "inline:hidden-near-miss-3"], // AF4 (was 1f8afe52): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f8afe52
  ["4bbd7521d93aab6c0b978c241e782a30246eafeabbce37ceda3657d6703305bb", "inline:hidden-near-miss-4"], // AF4 (was b805fc52): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives b805fc52
  ["c514ea4ce439a51f44ba78a3841020339805aa8cd29bbc172229c98d393866f1", "inline:hidden-near-miss-5"], // AF4 (was ee1c8d22): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives ee1c8d22
  ["9dfb071e68bac5aadab8de37745df9ba22a20d5cc623187d0da266c7fbcbaf62", "inline:mirror-word-as-names"], // RM1.5b: a printed negative half rounds away from zero (was 44e99951). net room stamps and basis note (was c8abca67)
  ["a4bcb61c3a8084a724b47a6221bc1aed69cb2960fd5702247b1c3c52f8f11e24", "inline:mirror-on-the-next-line"], // net room stamps and basis note (was 83bcd0e4)
  ["feeac3cd1707d1bfb77deec15d83a02f1c9146ce7e72ab721e987ff3c18c29ad", "inline:mirror-macro"], // RM1.5b: a printed negative half rounds away from zero (was 6d0478aa). net room stamps and basis note (was 82835f28)
  ["f8c17e176d9ca0a18d73f2f871939103bd3c5873d010c52819ee8cee0ab09dce", "inline:mirror-place"], // net room stamps and basis note (was da06189e)
  ["24b0e503f9ab2bf6987a00bd07f6f640aee8cb49900f2dc497095f602059a4a2", "inline:floor-word-as-names"], // RM1.5b: a printed negative half rounds away from zero (was e39d2a28). net room stamps and basis note (was b635ccc8)
  ["a1df939c074966d4d7bb734a7176382bc473d23261862f2a0ab16547853686b2", "inline:floor-builtin"], // net room stamps and basis note (was 5e9ce6ca)
  ["73224087b18e623c3fa6378a04ad1f819e2325fdde1e53c581fad327b8e85f56", "inline:floor-on-the-next-line"], // RM1.5b: a printed negative half rounds away from zero (was 83010434). net room stamps and basis note (was 3b98a4cd)
  ["ca2f11f54cbe3911ae422771a72a7267daf4824a02af4f35f41547a04a951915", "inline:floor-macro"],
  ["e12aa02730aa0001ac2b5123c20e964043a10718451ac390ddd5a9ba6819b05a", "inline:hatch-list"], // net room stamps and basis note (was 7de9d7af)
  ["62c512a9c98b122baea072483886d154a5a2c76e0c5fd627c650c02aef8cf344", "inline:overlap-past-the-grid"], // AF7 (RM-D69): only added related notes (was d351b7c1, AF7_MAIN) · RM9.67: overlapping rooms counted once in totals (was 76d15f0a)
  ["4a1fb16cb621e881c39876ba9d7b0fdb5143ab9a8c6c86f7ee126d86c49f7f6c", "inline:overlap-no-grid"], // AF7 (RM-D69): only added related notes (was 5c4c306e, AF7_MAIN) · RM9.67: overlapping rooms counted once in totals (was 6dce1e46)
  ["22af0eca1344a87ae672ad31d512fd91a0d846abafd4925c0e66636fbba0fc23", "inline:void-rectangles"], // RM1.5a: the on-void hint quotes the gap from its room (was 6d40961d). net room stamps and basis note (was ce113645)
  ["7b2938f69a33240da8c1c9db3c55785d8fa4447d77c662377168518cb69a2229", "inline:void-placed"], // net room stamps and basis note (was 5384e5d6)
  ["50ae486a8e7e781151a9a50b5236e5ce9a4c8668b1ea4e65115173166dfb9fcc", "inline:void-in-tiling"], // net room stamps and basis note (was 910eea99)
  ["7247143946cae4015d6b5cf92187b8045a9d6a7256d04588be90cd3d57d6d9e6", "inline:balcony-rails"], // net room stamps and basis note (was 38eeac22)
  ["28dc9253e31f925bb0fdcf54b5289be83055c1dd434bec0c46633a79df7e7019", "inline:void-words-as-names"], // RM1.5b: a printed negative half rounds away from zero (was 9d9a1600). net room stamps and basis note (was 7bf19576)
  ["eb1f68a452587766a267b1ca78df2d4fc27aa43f8ae77007c6a8b5e17eb262c7", "inline:void-refusals"],
  ["8ffff9ee262d84a26645191896892c2f158fb4695f11ee045c662bdb644dcffa", "inline:outdoor-polygon-and-rail-refusals"],
];

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The law's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string, string?][] = [
  ["plans:refused", "f48b445c3d8f3499ece29b70d20c50207c34adc80e430edccc3d9f6cd36eb114"],
  [
    "inline:sheet-word-as-names",
    "27964bc396a63143bdc403347cca2106cab1f00a744f6db1aef9af3802b6c1ab", // RM1.5b: a printed negative half rounds away from zero (was bc453502)
    "f32f6062a3ddec91a34337b6b0cf66bea75e7ed73caec38fa1889dfff498fdf5", // RM1.5b: a printed negative half rounds away from zero (was a4746332)
  ], // net room stamps and basis note (was 4ee5b0cc) · RM9.67: overlapping rooms counted once in totals (was a4746332)
  [
    "inline:sheet-macro",
    "1a15942f3614ff82df0e278c817596e088733925e4c31104a8301f049ce1bb6e",
    "b4b8e8e2644d9288d07f2803f5e3a000b4cd8fbf4d982adfe272ff062aba624a",
  ], // net room stamps and basis note (was 77ecc92e) · RM9.67: overlapping rooms counted once in totals (was b4b8e8e2)
  [
    "inline:overlap-past-the-grid",
    "0749f575513ba90eedcd2bc2b0bb82e63f2b87a34053e86252ce9ddd240305e1",
    "d351b7c1dfda4e1507d1a093def7de5609c3ee1793b457d8b72d702ede7f1415",
  ], // RM9.67: overlapping rooms counted once in totals (was d351b7c1)
  [
    "inline:overlap-no-grid",
    "b5741fd589efe64c7d232be120b9bac0341c27eed6668a7859a3c727d8f7878b",
    "5c4c306eedf487223c5312a498a898c752023c994920234b90c60c9e7705fc22",
  ], // RM9.67: overlapping rooms counted once in totals (was 5c4c306e)
];

suite("void polygon and rail: the byte-identity law", () => {
  it("the table pins every row, and no row reaches a form", () => {
    expect(BASELINE.map((b) => b[1])).toEqual(ROWS.map((r) => r.name));
    expect(ROWS.filter((r) => writesAForm(r.src)).map((r) => r.name)).toEqual([]);
  });

  it("the premise can fail: the same check sees the fixture write the forms", () => {
    expect(writesAForm(VOID_FIXTURE)).toBe(true);
    expect(writesAForm(WITH(`void id=w polygon ${L}`))).toBe(true);
    expect(writesAForm(WITH("void id=w at (1000,1000) size 2000x1000 rail top"))).toBe(true);
    expect(writesAForm(WITH(`component c() {\n    void id=w polygon ${L} rail all\n  }`))).toBe(true);
    expect(writesAForm(WITH("void id=w at (1000,1000) size 2000x1000"))).toBe(false);
  });

  it("the digest can fail: each form on a row moves it", () => {
    const rect = "void id=w at (1000,1000) size 3000x1000";
    const base = stairLawDigest(API, WITH(rect), undefined);
    expect(stairLawDigest(API, WITH(`${rect} rail top`), undefined)).not.toBe(base);
    expect(stairLawDigest(API, WITH(`${rect} rail none`), undefined)).not.toBe(base);
    expect(stairLawDigest(API, WITH(`void id=w polygon ${L}`), undefined)).not.toBe(base);
    expect(stairLawDigest(API, WITH(`void id=w polygon ${L} rail 0`), undefined)).not.toBe(
      stairLawDigest(API, WITH(`void id=w polygon ${L}`), undefined),
    );
  });

  it("AF7: each re-measured row moved by its added related notes alone (strip==old)", () => {
    for (const [name, digest, beforeUnion] of AF7_MAIN) {
      const row = ROWS.find((r) => r.name === name)!;
      expect(stairLawDigest(af7StrippedApi(API), row.src, worldOf(row.dir)), name).toBe(digest);
      if (beforeUnion) {
        const historical = af7StrippedApi({ ...API, describe: describeWithRowSums });
        expect(stairLawDigest(historical, row.src, worldOf(row.dir)), name).toBe(beforeUnion);
      }
    }
  });

  it.each(BASELINE)(
    "%s %s",
    (digest, name) => {
      const row = ROWS.find((r) => r.name === name)!;
      expect(stairLawDigest(API, row.src, worldOf(row.dir))).toBe(digest);
    },
    30_000,
  );
});
