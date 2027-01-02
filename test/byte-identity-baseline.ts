// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
/**
 * The measured byte-identity baseline for the shipped example corpus, importable by more
 * than one law.
 *
 * It lives beside the tests rather than inside one because two of them now make the same
 * corpus-wide claim from different directions: `height-byte-identity.test.ts` says a plan
 * that writes no `height` clause is untouched by the vertical datum, and
 * `iso-byte-identity.test.ts` says a compile that passes no `view` is untouched by the
 * axonometric. A second hand-typed copy of thirty hashes would be a second thing to keep
 * true, and the whole point of these tables is that they are measured once and never
 * edited to go green.
 *
 * Both numbers were measured on `f4548db` — the last tree before the datum layer — by a script that
 * imported the digest bodies in `test/helpers/byte-identity-digest.ts`, never a lookalike. See
 * `height-byte-identity.test.ts`'s header for why that matters and what to do if one moves.
 *
 * RM9.41 (base b0c765ebf): nine examples declare scale without paper. Their title row and the
 * new drafting warning move the combined digest. Only the warning moves the semantic digest.
 * The scale bar, describe() and all paper-backed examples retain their original payloads.
 *
 * ## Every row still stands, including the one whose example now authors heights
 *
 * A shipped example gaining a `height` clause looks, at first, like a row that must be
 * retired: the plan's surfaces are no longer what the baseline measured, because `describe()`
 * grows a `heights` block and a `head`/`sill` on every opening. It is not. The row is
 * honoured against that plan's **height-free derivation** (`test/helpers/height-free-source.ts`) —
 * the same file with its datum clauses mechanically removed — which is behaviourally the
 * text that shipped. So the measurement keeps its full force: nothing about the plan moved
 * except what authoring the datum is supposed to move, and no hash was re-measured or
 * re-typed to make room for the new example. {@link AUTHORS_HEIGHT} names the plans read
 * that way.
 *
 * ## The one row that WAS re-measured, and the class it exposed
 *
 * `hillside-villa`'s two rows moved, and the cause is worth knowing before the next red run
 * sends someone hunting a compiler bug: **a `lint()`/`describe()` diagnostic carries a byte
 * `span` into the source, so editing an example's PROSE moves every span below it.** Fixing
 * a wrong sentence in that file's header comment added 251 bytes, and all three of its
 * diagnostics shifted by exactly 251 — `W_BATH_VIA_BEDROOM` 2313→2564 and two
 * `W_ROOM_NOT_EQUATOR_FACING` 12347→12598 and 12513→12764. Every other field of every
 * diagnostic is unchanged and **every storey's SVG is byte-identical**; the digest covers
 * the spans because they are part of the agent-facing surface, and a consumer of
 * `arch lint --json` really does get different numbers.
 *
 * So the rule these tables live by needs one clause it did not have. A moved digest is
 * still a finding to explain before it is a diff to bless, but there are now three sanctioned
 * explanations, and they are distinguishable without trusting anybody:
 *
 *   1. the compiler changed — the SVG moves too, or a non-`span` field moves. Investigate.
 *   2. a shipped example's SOURCE BYTES moved above a diagnostic. The SVG is byte-identical
 *      and the ONLY delta is a uniform shift of every span by the byte count added.
 *   3. a deliberate change to a diagnostic's TEXT — the `message`/`hints` an agent reads to
 *      repair the plan, or a duplicate report of one defect withdrawn. Every storey's SVG,
 *      `describe()` and `compile().diagnostics` are byte-identical, and putting the OLD
 *      `lint()` back into the NEW payload reproduces the old hash; only the rows of plans that
 *      raise a re-worded code move, each named with its reason in the commit and below.
 *
 * Check (2) by diffing the two `lint()` payloads field by field; if the shift is not uniform, it is case (1) wearing case
 * (2)'s clothes. Only `hillside-villa` was affected here, because it is the one example
 * deliberately left with warnings — `aquarium` and `two-storey` had their prose edited in
 * the same branch and did not move, since a plan that lints clean has no spans to shift.
 *
 * ## Other laws read these rows
 *
 * `garage-`, `outdoor-` and `roof-void-byte-identity.test.ts` hold some of these plans too and read
 * their digests from here ({@link drawnDigest}, {@link semanticDigest}; card RM9.579), so a row that
 * moves is changed once. `outdoor-` and `roof-void-` also pin the ground storey under their own body
 * (`test/corpus-digests/ground-storey.ts`). Keep the blank line between two rows: with it, branches
 * that move different plans merge without a conflict.
 *
 * ## The evidence a re-measure needs
 *
 * A re-measure is a finding explained before it is a diff blessed (`docs/testing.md` § 3), and the
 * explanation is proved, not argued:
 *
 *   - Swap-back: put the old part back into the new payload and reproduce every old row. For a
 *     drawing change, the old SVG into the new payload; for case (3), the old `lint()`; for a
 *     change confined to `src/`, the change's `src/` files put back to `main` reproduce every old
 *     row. Only the part the change names may differ.
 *   - Knock-out sweep: hash each payload part (SVG, `describe()`, `lint()`,
 *     `compile().diagnostics`) of every corpus plan against a `git archive` of `main`, and list
 *     every plan whose part moved (`docs/testing.md` § 5). A part the change does not name moves on
 *     no plan.
 *
 * A drawing change moves only the SVG part: it never moves `describe()` or `lint()` over the
 * corpus, except the drafting-layer lint rules and the sheet-fit verdicts, which read the sheet
 * (`docs/agents/iron-laws.md`; ADR 0032; owner ruling SR-D10). Cases (2) and (3), and a drawing
 * change proved by swap-back, are re-measured by the PR that causes them. A case (1) re-measure,
 * the compiler changing a fact or a verdict on a row, needs an owner decision first.
 *
 * ## Recording a re-measure
 *
 * A re-measured row keeps a trailing comment naming the change and the old digest prefix
 * (`SR7.37 (was 825ebce1; tag fill)`); the field-by-field explanation of what moved, which of the
 * cases above it is and the swap-back and sweep evidence go in the commit message, which
 * `git log -- <this file>` keeps; this header keeps only the rules. Row comments and other tests
 * that say "see header" or "see ./byte-identity-baseline.ts § …" (and ADRs 0008 and 0027) cite the
 * per-change log this header carried until it outgrew it: verbatim in
 * `archlang-lab/plans/byte-identity/remeasure-log.md`, and publicly in the last commit that held
 * it, `git show 3d6d0225:test/byte-identity-baseline.ts`.
 *
 * One omission in that log (RM1.2f): its "RM1.2a review round" does not name `inline:stair-arrival`
 * among the plans whose `lint()` moved, though the row was re-pinned then and carries `RM1.2a review`.
 * Its `W_STAIR_RISER_TOO_HIGH` (3000 mm flights, 11 treads, 12 risers of about 229 mm up 2750 mm) had
 * its message and hint reworded with the rest, the log's case (1): text only, the same verdict. The first round
 * ("RM1.2a") does name it.
 */

/** SHA-256 over every storey's SVG + `describe()` + `lint()`, measured on `f4548db`. */
export const BASELINE: [string, string][] = [
  // net room stamps and basis note (was 697c1111)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 63dc593f).
  ["accessible", "7fb607b9aae2178532f3e9efa5abce03f020d754e28bfefccbbb1bebaa1f20ab"],

  // RM9.630: parallel jambs on curved doorways (was 380f9678).
  ["aquarium", "44ea2cd834bf6916690e93e19400016f5800d2e0c6803df5cab1f686eb3251fe"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was b650cf83). Net stamp precision (was b650cf83). net room stamps and basis note (was e16a3e69); re-measured for PS2.4, see header; PS2.10 dims fixed, see header; PS2.11e, see header; ARC-W1, see header. RM9.45 round 4: half-up net rounding (was 5be2a96e)

  ["attached", "a91c27a202b69b1a16da36a4222c804a18e42f78591319c2ff24820ed43d273c"], // net room stamps and basis note (was ab37b900)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 865677df).
  ["bungalow", "de603ab89cebe7e60957d1b1e3fd796c8e7d9a987bf206591866362ff02cead9"], // RM9.949 (was 865677df); RM9.621: the wall-thickness figures leave the floor for one line of words (was fbff4f1c). RM9.299: fridge redrawn (was 87ffab36). net room stamps and basis note (was 92c55f5e); PS2.11e, see header; CV13 (was ee5c6944): example source edited (chairs added); CV11-examples (was 4fd27a7c): example source edited (hob landings added)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was b9e56097).
  ["classroom-block", "9b2eb608ec7d92a20c623c98c61f1f331ba5a3950a8d3a9dd47e16dcdd7de777"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 67150e46). RM9.510: a free wall end stops on its last point (was a501d34d). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 1f194d8d). net room stamps and basis note (was e2d2d19e); SR7.37 (was 825ebce1; tag fill); SR.15 (was aabc5d76); added with the example, re-measured for net area, see header; PS2.11e, see header

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5ee79f7e).
  ["clinic", "1278eeef58d6872cf16c0c364d86cf348ff17bc0ded2f932d7df4e8bb083f972"], // RM9.949 (was 5ee79f7e); RM9.667: round deducted stamps once (was 0b5172cb). RM9.621: the wall-thickness figures leave the floor for one line of words (was 2d22f23d). single rounding of room stamps (was 2d22f23d); net room stamps and basis note (was 8eabaea8); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7be33f5b); SR.15 (was 4da5fef9). RM9.45 round 4: half-up net rounding (was 0cdeffc8)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6639c1e9).
  ["corner-cafe", "560f14c6ed8d483973fc59f2b22d7bd7e555e58fb06292a2c5d02a93b0cf9bbc"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 9fc6f67d). RM9.299: fridge redrawn (was 00629778). net room stamps and basis note (was 774f4094); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cbe4ffdc); added with the example, re-measured for net area, see header; #367, see test/byte-identity-baseline.ts; CV11-examples (was b95b03d2): example source edited (hob landings added)

  // RM9.347: courtyard-family bedroom window moved along the wall (was dbd2aa71).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 46439c58).
  ["courtyard-family", "accc0e682638d77a49c556803a4e77de72dc4fe2c1d895ecdc6d0d86248771ba"], // RM9.949 (was 46439c58); RM9.299: fridge redrawn (was d73871c4). RM9.299: bunk_bed and crib redrawn (was 8f14bd16); net room stamps and basis note (was 4beaa09e); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 44e75b87); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 46b9b737); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was b72ef083); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 68a3d13a); SR7.1 (was 125b20a2; chains stand off the building, not the ground); SR7.37 (was 1b3c5eba; label mask); added with the example (RM8.5), see header; CV11-examples (was d51fc40b): example source edited (hob landings added); RM9.613: a door onto a walled-in court is no entrance (was e4ab91bb)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 99ee5f0e).
  ["courtyard-house", "cf1e16bb5fa00acd9325f1c0b2eb7653ab15d986647ea1c775a902133c227a64"], // RM9.949 (was 99ee5f0e); RM9.621: the wall-thickness figures leave the floor for one line of words (was c6d088d0). RM9.299: fridge redrawn (was ced27f8f). Net stamp precision (was ced27f8f). net room stamps and basis note (was 232671e5); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 15e2bfb0); re-measured for PS2.4, see header; PS2.11e, see header; CV13 (was b9cd8746): example source edited (chairs added); CV11-examples (was 5bdb37b5): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was b59ecf3c)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9a90a85d).
  ["furnished-flat", "8ec355ef809d3286400e4c98ba06d6ddd2a1e4c2807c35d5b9e46081798cae39"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 1529ade5). RM9.299: vanity redrawn (was 6f971ca6); RM9.299: the bidet redrawn (was 39dbfdb7). net room stamps and basis note (was 5417f38a); PS2.11e, see header; CV11-examples (was 52b8bee1): example source edited (hob landings added)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was ed4dec5b).
  ["gallery-l", "49d70911b66a804a9f1a20e129aaeafd2b17c077f58cb94d997bd8ac0bf93975"], // RM9.820: overall size rounded to 0.01 mm (was ed4dec5b). RM9.667: round deducted stamps once (was 341e3e9c). RM9.621: the wall-thickness figures leave the floor for one line of words (was 5a397b28). Net stamp precision (was 5210addc). single rounding of room stamps (was 5a397b28); net room stamps and basis note (was 7ac8620f); PS2.10 dim fixed, see header; PS2.11e, see header

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 47282c42).
  ["garden-house", "c13b08438a88b81a4bce591eaee3e0b497d00301661a961e6a019d5b8e46a096"], // RM9.949 (was 47282c42); RM9.735: pool fence over lawn (was 4c3ed4f8). RM9.667: round deducted stamps once (was b34a31a6). RM9.299: dryer, fridge redrawn (was e9abd885). RM9.299: the bicycle redrawn (was 1459f01b). RM9.133: balcony rail written out on its three free sides, none along the door (was 64aefc79); single rounding of room stamps (was 64aefc79); net room stamps and basis note (was 028e03b9); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was b80766d8); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 5ea27590); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 36030e5f); SR7.73: lounger drawn along its length (was bb2b6f66); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f92cea9f); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 4da33d7d); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was cf804d5a); SR7.1 (was 115bb1a2; chains stand off the building, not the ground); SR7.37 (was 750dce03; label mask); re-measured, see header; RM1.3a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was b364b3a1); CV11-examples (was dc284c37): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was e11229bb)

  ["garden-loft", "ad1fccb6987ccf09cb483e8ec864685d49c34a3212bd5e0ec68bb3fac4b14739"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 9537e8f0). RM9.438: example source edited (was aa7d73a9). RM9.299: fridge redrawn (was 6955fa37). net room stamps and basis note (was d481f363); PS2.11e, see header; CV13 (was 18475d2c): example source edited (chairs added); CV11-examples (was 823ca475): example source edited (hob landings added)

  // RM9.630: parallel jambs on curved doorways (was 42f0b40e).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0ab2508f).
  // RM9.1103: this example's sliding door writes `slide right` (was ecc55d96).
  ["hexagon-pavilion", "248e8d88f57cc0d462ebf926cec55b2e00ba10a3de630b44b90c0c839fe403aa"], // RM9.949 (was 0ab2508f); RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 12451434). RM9.510: a free wall end stops on its last point (was 2cab7c6f). RM9.367: remove duplicate φ6000 (was 06a33184). net room stamps and basis note (was 74639f72); CV13 (was c9feff36): example source edited (chairs added); ARC-W1, see header

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 46c4fbdd).
  // RM9.936 (RM-D487, was 46c4fbdd): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 4dc7f150): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was 4dc7f150): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was d2173939).
  // RM9.1069: the opening over a stair is drawn over it (was 4501acb9).
  // RM-D488: `detourRatio` counts from the door's inner wall face, on the tree joined with the third batch's paint order (RM9.1069) (was 5d764639).
  ["hillside-villa", "5226368142a7e805bddd6aac394dfe49f0ef7cab2a3267abbfd47e72bc6e29e6"], // RM9.1013: a `sofa_l` is checked by the L it draws (was f20b5dab). RM9.621: the wall-thickness figures leave the floor for one line of words (was 712ddbf9). RM9.299: dishwasher, dryer, fridge redrawn (was 511246a5). net room stamps and basis note (was 25e65645); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was d593f75c); SR7.73: lounger drawn along its length (was 8a4f4f27); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 870533b6); SR7.1 (was de7fa287; chains stand off the building, not the ground); SR7.37 (was b8c911bb; label mask); re-measured, see header; PS2.11e, see header; RM1.3a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was 38fbb6c9); ARC-W1, see header; CV11-examples (was 6fddbc9d): example source edited (hob landings added)

  ["imports", "ff289be2b671aa3929e09f2463755f95cb90e95fae51db8d9e3ae461f1743daa"], // net room stamps and basis note (was 0a2968b6); CV11-examples (was 1de644a1): example source edited (hob landings added)

  // RM9.347: knob-flat bedroom window moved to the right wall (was af2faa10).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3c2d3320).
  ["knob-flat", "182230d131207496527a48d68d6349e669c3e3939273a3932a8697b559e3fa8a"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 05629da0). net room stamps and basis note (was d180d4c6); added with the example, see header; CV11-examples (was a99858f7): example source edited (hob landings added)

  ["laneway-house", "9faf16441489058b5c97687fd7b39cf0622ef0e5a0cec094fa31119f92028918"], // RM9.949 (was e589755b); RM9.621: the wall-thickness figures leave the floor for one line of words (was ead85825). RM1.5b: the north arrow's last decimal rounds a half away from zero (was a5241e3b). RM9.299: fridge redrawn (was a75d1945). net room stamps and basis note (was 50a5c5f0); PS2.11e, see header; CV13 (was 8ede769d): example source edited (chairs added); CV11-examples (was eb03b3f2): example source edited (hob landings added)

  // RM9.630: parallel jambs on curved doorways (was 3d3a5e5a).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 65e862ff).
  ["library", "43f5ef6b46193462f3f43339b11c9e8b50753948662883fe1edbb4d64fcf278b"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4427240b). RM9.367: remove duplicate R8000 and φ16000 (was 67543080). RM9.299: fridge redrawn (was ede8e3e7). net room stamps and basis note (was da04838e); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was bae79f2f); SR.15 (was 0da11bfe); PS2.11e, see header; ARC-W1, see header; CV11-examples (was 7e12451d): example source edited (hob landings added)

  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was c98396f3).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8454d0a5).
  ["materials", "406932987935f10c01cb195140a1f3d9308f435fe39c87fc4297c41388a33824"], // RM9.949 (was 8454d0a5); RM9.621: the wall-thickness figures leave the floor for one line of words (was 31206562). net room stamps and basis note (was d04cdf2a); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 26e7ea45); RM9.424: the corner of two walls is mitred (was 4f7a035a); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 952aafe0)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 07f8c94b).
  ["museum-wing", "9da1ecd5959c4ac92a6e4f54b9040484aa7d01e5ddb349b5382ee3b651ff9ba8"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 16df2555). net room stamps and basis note (was 9cd492d6)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 576e8dbd).
  ["museum-wings", "65ccccd8414a35aa74a543c830e8b237244f00861b158afd85890e4a88a2a1fa"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was fe05b979). RM1.3c: museum-wings' two main leaves are one doorway (was c09f064c). net room stamps and basis note (was 951c488f); re-measured, see header; PS2.11e, see header

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 0ba55827).
  ["museum", "9ffbb982a704307a078ffb8a07e03d4934af729649138a2668347051e9f56cad"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was d6bd6ef4). Net stamp precision (was d6bd6ef4). net room stamps and basis note (was e62aeec5); PS2.11e, see header; PS2.74 source edit, see header. RM9.45 round 4: half-up net rounding (was 7075258a)

  ["one-room", "da84766bede3959f93ca432b202bb62a745edb590cfe359f98893585339439d9"], // net room stamps and basis note (was 17b12740)

  ["parametric", "4d335f920491db581b12b54b03e2e8eaded9bf4fc6c50a3ab6be9c37d400d72d"], // net room stamps and basis note (was 529cb37d); RM-D228, RM9.124 (4) B (was 3bc6c11b): the example declares `paper A4 landscape`

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0e66c9e7).
  ["practice-office", "ed0c024140e88ed15e04e78019b4d50cc90fa187affe545dad5f77b0c858daa4"], // RM9.667: round deducted stamps once (was bed2c012). RM9.621: the wall-thickness figures leave the floor for one line of words (was 3c3ddc7b). RM9.299: fridge redrawn (was f5feb1c6). single rounding of room stamps (was f5feb1c6); net room stamps and basis note (was c0621531); SR7.37 (was 385f1b8e; tag fill); SR.15 (was c146a7f2); added with the example, re-measured for net area, see header; PS2.11e, see header; PS2.74 source edit, see header; CV11-examples (was 2932ece4): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 0a9682c3)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was e68921b8).
  ["relational", "58004bb5b063cf670be1cde28d31b1cb1eecc86329b4618e273d20303163f159"], // RM9.299: fridge redrawn (was 37b98206). net room stamps and basis note (was f5566d13); re-measured for PS2.4, see header; PS3.6 source rewrite, see header; PS2.11e, see header; `centreline_at`, see header; CV11-examples (was e159c877): example source edited (hob landings added)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4548c4ea).
  ["remodel", "0aa361062ce62d721c78d149a46be09d6048964a310171ca93c58393e1484b52"], // RM9.299: fridge redrawn (was 24760ac4). net room stamps and basis note (was f5667638); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 15010f39); SR7.32 (was febbfe40); SR.15 (was f76c772b); added with the example, see header; `centreline_at`, see header; CV13 (was ac397a1a): example source edited (chairs added); CV11-examples (was 0347857e): example source edited (hob landings added)

  ["sheet-notes", "53beab66e95b0098275587c2dca1081e2134396b88e99d47875f4b13d088e98f"], // RM9.949 (was 8748661f); RM9.621: the wall-thickness figures leave the floor for one line of words (was 128c2231). issued sheet note (was 309077f2); net room stamps and basis note (was be47513b); SR7.37 (was 3178042f; tag fill); re-measured, see header

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 590b85bc).
  ["studio", "b15f0d6057c337fbc4dfb88407c27956c0e34654bfa4479885b443ffe3d43c4a"], // RM9.299: fridge redrawn (was 6801857b). net room stamps and basis note (was 47a9cb18); PS2.11e, see header; CV11-examples (was c1b79a49): example source edited (hob landings added)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 53b9ad3b).
  ["terrace-row", "66501939e44cdf9160aaaaa04606454bfb44d0af61c59681b37e58b51efcd877"], // RM9.949 (was 53b9ad3b); RM9.667: round deducted stamps once (was b527df91). RM1.5b: the north arrow's last decimal rounds a half away from zero (was d1632874). RM9.299: fridge redrawn (was bda639d4). Net stamp precision (was f9d2379c). single rounding of room stamps (was bda639d4); net room stamps and basis note (was 91d19e70); re-measured, see header; CV08 (was ec839a41): example source edited (sofa turned to face the room); CV11-examples (was 1a7bbcde): example source edited (hob landings added)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 4ddffefc).
  ["themed", "25597d31c41b12dcc54a15afe93b773e526fe27388f1529bf2c1a2eda0785faf"], // RM1.5b: a printed negative half rounds away from zero (was 99bc8fd6). net room stamps and basis note (was eb979813); PS2.11e, see header

  // RM-D488: `detourRatio` counts from the door's inner wall face (was bb8cad94).
  ["tiny-house", "55576040d982bf6d8787bbc828a5560972b54b0a49ee6cc330855ca20de9baff"], // RM9.438: example source edited (was 52f7be13). RM9.299: fridge redrawn (was 3d4e3f0a). net room stamps and basis note (was 7b990338); PS2.11e, see header; CV11-examples (was 8236b2c8): example source edited (hob landings added)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was cae910b3).
  ["townhouse", "9e08a71e10e04fdbf54cd9fdd875cf0a6160f4f0683f484012b8adc2ef450599"], // RM9.949 (was cae910b3); RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 3744503d). RM9.299: fridge redrawn (was 947fbf99). net room stamps and basis note (was 819bd818); SR7.38 (was 7222530b; thickness figure outside its unchained wall); re-measured, see header; PS2.11e, see header; RM1.3a, see header; RM9.2, see header; CV13 (was 65bb836a): example source edited (chairs added); CV08 (was 374746a1): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was 63c9943b); CV11-examples (was f3904d3f): example source edited (hob landings added)

  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 19f0c598).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 79c0d066).
  ["transit-hall", "68c3f8bbed8b1eec50cfa64fed5b28c525b73a265c46029987d7f956f168f8e1"], // RM9.949 (was 79c0d066); RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was b6940b02). net room stamps and basis note (was 84d3e195); PS2.11e, see header

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3160e5ca).
  ["turning-stair", "864076356b57859981936e9473e6de579649ade66be8f34dfeaf98b4dcabe120"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was def15973). net room stamps and basis note (was f7ccfef9); SR7.38 (was dd208e66; thickness figure outside its unchained wall); added with the example, see header; `centreline_at`, see header; RM1.3a, see header; RM1.2a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was f14a63c2)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 06164560).
  ["two-bed", "064a1d176a2e2c1b475a2215ee0fda2efafd74d0b63ee214db11c27c0be0e3f6"], // RM9.299: fridge redrawn (was f3582aed). net room stamps and basis note (was 572b427b); PS3.6 source rewrite, see header; PS2.11e, see header; `centreline_at`, see header; CV13 (was 21101fea): example source edited (chairs added); CV11-examples (was 4235a55f): example source edited (hob landings added)

  ["two-storey", "f67aed7066d5fc71c7a1d45b63577ddcbc65195397d1ead597a7467f12c94167"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 285e2981). RM9.438: example source edited (was 70e94390). RM9.299: fridge redrawn (was 06623ec2). net room stamps and basis note (was ca71f67c); re-measured, see header; RM1.3a, see header; RM1.2a, see header; RM9.2, see header; CV11-examples (was f71d76a6): example source edited (hob landings added)
];

/**
 * The SUMMARY half — `describe()` + `lint()` with the drawing removed.
 *
 * It is blind to the picture, which is what makes it the sharper of the two here: a
 * datum layer has no business moving a drawing, so if this pair ever disagrees — the
 * whole-surface digest moving while this one holds — the change is in the SVG and this
 * file's own claim is what is wrong.
 */
export const SEMANTIC_BASELINE: [string, string][] = [
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 337d9fc2).
  ["accessible", "e5bcf8fc5f048a1a198edff58b3b4fe19173561398a0d982b2e3f64ceb4a08b2"],

  ["aquarium", "323cc760461ca7f9461d99e3cae6d38943e844b31a4308a7830d47cc7d1ae841"], // re-measured for PS2.4, see header; PS2.11e, see header

  ["attached", "ac26cc9877820bd6591a2bb6f2ca6378c9138b5b7a2f1c73d9884c758bacb2dc"],

  // RM-D488: `detourRatio` counts from the door's inner wall face (was cd54c7e9).
  ["bungalow", "ae7759f6f815759379c377964e6affa7adff917460e67e24fcc641d295c121cc"], // RM9.949 (was cd54c7e9); CV13 (was 54cc6ddd): example source edited (chairs added); CV11-examples (was 3460c52b): example source edited (hob landings added)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 35cc3313).
  ["classroom-block", "9cf6586c5859b5ef8be1042523a591a1d66a3837a58c242c9275dc77ea94c03f"], // RM9.510: a free wall end stops on its last point (was b86879c3). added with the example, re-measured for net area, see header; PS2.11e, see header

  // RM-D488: `detourRatio` counts from the door's inner wall face (was c01524dc).
  ["clinic", "ce91cfe52226c4d83157ab4881d569c6ae06634dc4c4297190d721728d465e95"], // RM9.949 (was c01524dc)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4c5872af).
  ["corner-cafe", "fda2bd9eeb5278bb0f816bff4c13703dfb25c6f541687239e29a51db0a6cd6cf"], // added with the example, re-measured for net area, see header; CV11-examples (was 602c1cc6): example source edited (hob landings added)

  // RM9.347: courtyard-family bedroom window moved along the wall (was 94f87371).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 034ce06a).
  ["courtyard-family", "376902e41bbef96299af8fccc99a79ce681726fb1b231302e72df89ac1fcb7d9"], // RM9.949 (was 034ce06a); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 19003ed6); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was b5b8fc16); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 19003ed6); added with the example (RM8.5), see header; CV11-examples (was 9ef08f2e): example source edited (hob landings added); RM9.613: a door onto a walled-in court is no entrance (was 77508996)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5f6ce69e).
  ["courtyard-house", "fcc6da72cc173e9fe4f3256d209e54c754ff83ede1c89848ea9fad891aec861f"], // RM9.949 (was 5f6ce69e); re-measured for PS2.4, see header; CV13 (was cbbeb130): example source edited (chairs added); CV11-examples (was 7bd900ef): example source edited (hob landings added)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 86466c8f).
  ["furnished-flat", "27820017797dd59f77762fedd8462f37c1a6c5fa5b7800464709dbdbe127cd5b"], // CV11-examples (was d4f5194c): example source edited (hob landings added)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 5dec4904).
  ["gallery-l", "f11697db8565232c33537004a3093017795e1208e84666f8ec75c3a701d5732d"], // RM9.820: overall size rounded to 0.01 mm (was 5dec4904). PS2.11e, see header

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 1074fd6a).
  ["garden-house", "359aafcfbae0d7e62f4f8783e909721eecb1508dc6f499be5bfb365a41243fb9"], // RM9.949 (was 1074fd6a); RM9.133: balcony rail written out on its three free sides, none along the door (was 8c30b429); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was d1b11b38); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 8c30b429); SR7.73: lounger drawn along its length (was aef35ca4); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 60159b14); SR7.1 (was aef35ca4; chains stand off the building, not the ground); re-measured, see header; RM1.3a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was 17d99286); CV11-examples (was 8a7d9bce): example source edited (hob landings added)

  ["garden-loft", "d0af52dbb9496416a9d4e28e5d785f624698627b356fb677fcc4010df71f1e87"], // RM9.438: example source edited (was 2d08f840). CV13 (was d37d7f67): example source edited (chairs added); CV11-examples (was 47894469): example source edited (hob landings added); RM9.41 (was 5a31af33): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0abe8e06).
  ["hexagon-pavilion", "07647d99d116c1a6c73478adaef2b46ef9f851f1df1101ff1faabd2a32ab49cb"], // RM9.949 (was 0abe8e06); RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 983f8351). RM9.510: a free wall end stops on its last point (was 0abe8e06). CV13 (was 435b9fb0): example source edited (chairs added); RM9.41 (was 4380bb63): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8fff97e1).
  // RM9.936 (RM-D487, was 8fff97e1): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was ddda0b31): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was ddda0b31): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 65a0ca89).
  ["hillside-villa", "05d398b5110cdb00d5e8448af1edbdb45d8d00ce32a312bc844187e09ba3d9e5"], // RM9.1013: a `sofa_l` is checked by the L it draws (was d529f0d9). SR7.73: lounger drawn along its length (was ef680fdd); re-measured, see header; PS2.11e, see header; RM1.3a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was 3e74b76a); CV11-examples (was 3400f557): example source edited (hob landings added)

  ["imports", "2a5b800f67040f2d55f9daa5ef2ac968488421df8e2fc591f960385088656763"], // CV11-examples (was 85b77c3f): example source edited (hob landings added); RM9.41 (was c1fa3562): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  // RM9.347: knob-flat bedroom window moved to the right wall (was 03dc21e3).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8cee248e).
  ["knob-flat", "7ab3b761b5270405c4637ff9f93933dbe73863d353798a34f41b5bf70f99ce53"], // added with the example, see header; CV11-examples (was 0649d38e): example source edited (hob landings added)

  ["laneway-house", "1f3f8d7d7141345ff5df0f5c61864636d72fe5248d6cc0769e506fce1546d02c"], // RM9.949 (was 2a39a820); CV13 (was 55f68cc6): example source edited (chairs added); CV11-examples (was 505ec5dc): example source edited (hob landings added)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 61cd7e3a).
  ["library", "ef19fbd32fdd6ff6d98a3c32f22a30c47c19da28bae747cbc457f691848fb5c8"], // PS2.11e, see header; CV11-examples (was bb9953f9): example source edited (hob landings added)

  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 8d741bdd).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d6c3a893).
  ["materials", "5d0bd02a4f55c55c994ceceb55274db25d33694610a492f9594d99ee64e79160"], // RM9.949 (was d6c3a893); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 076c820e)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was e185d55c).
  ["museum-wing", "9c7233f605fcafa3d042a53410c55627b1cd47e8e9a678b15570a64cf584e9df"],

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 70a76dbf).
  ["museum-wings", "12adfe7895a64b8d8c716c3f70bb3839858ff9698ab0a2537d4ad747f36bd050"], // RM1.3c: museum-wings' two main leaves are one doorway (was 78c6d81a). re-measured, see header; PS2.11e, see header

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was e01a7d9b).
  ["museum", "2f87ff488dc1dae48d4978af6647ee17c0733dcb805b4f0b5f3c9e0e7de72fea"], // PS2.11e, see header

  ["one-room", "48eb98086894551bb9dddcab954a4e3f3d5a532158da11e38fd711134709605a"],

  ["parametric", "f4c102aba5c0ee8ce10701597d4745b0e885a932aa24c98bde0c0b79f0444129"], // RM9.41 (was 144703a7): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE); RM-D228, RM9.124 (4) B (was d063ee0a): the example declares `paper A4 landscape`

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8f409514).
  ["practice-office", "bc6b0bf218ad0a6cc2019d5a3f5d989cd251021ad71c2ed18efaf728a43155a7"], // added with the example, re-measured for net area, see header; CV11-examples (was bf39a9a4): example source edited (hob landings added)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9424e2e7).
  ["relational", "b8ded171e02f019bfda3b06ca37cf521711e50e2a7e199d3f544aa239ec89a48"], // re-measured for PS2.4, see header; PS3.6 source rewrite, see header; PS2.11e, see header; `centreline_at`, see header; CV11-examples (was 4589a3ee): example source edited (hob landings added); RM9.41 (was b2f278f7): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 199fb7fa).
  ["remodel", "cbf4015bd1e3dc448863b242333a70adf354ed266170ea09ebe6a7e829ade7f4"], // added with the example, see header; `centreline_at`, see header; CV13 (was b6eba3f1): example source edited (chairs added); CV11-examples (was 98186703): example source edited (hob landings added); RM9.41 (was 604515ef): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  ["sheet-notes", "ca2a13c2471694649c160cf1fd1b8e6b4a9e83199fdd67c66276ec4e44aa2727"], // RM9.949 (was 148de5f5); added with the example, see header

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6509e912).
  ["studio", "a05175e882a118f1a17737b7f9793a7f0c1260463876543671eca167d1e6dd88"], // CV11-examples (was 8ec08c91): example source edited (hob landings added); RM9.41 (was b37613ed): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 6de27f39).
  ["terrace-row", "5029fadfa8affd84dc6b1fd0d40938530fa88d5e0a11033c9cc3fdb2f145f50c"], // RM9.949 (was 6de27f39); CV08 (was 0c37d23b): example source edited (sofa turned to face the room); CV11-examples (was 816ee27f): example source edited (hob landings added)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was badd7da1).
  ["themed", "899dd2d8e5c869b5c850ded72424f9e6a18ee85aa625376384a583e14b1209fc"], // RM9.41 (was 7e222ca4): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was e1d41d04).
  ["tiny-house", "80b22347758a4bb0aad11f43053cc404ad9ef4b21715195ac11eb7d6226d5eb0"], // RM9.438: example source edited (was 79d75e8c). PS2.11e, see header; CV11-examples (was 3513ef53): example source edited (hob landings added)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was e514a7df).
  ["townhouse", "25b1743f70ecf1167c9dabb3a5c96e6f96e3277f01992d8de09d9b5ab41e49f3"], // RM9.949 (was e514a7df); re-measured, see header; RM1.3a, see header; RM9.2, see header; CV13 (was 147c8167): example source edited (chairs added); CV08 (was ee07e827): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was d97b1c02); CV11-examples (was 7e355438): example source edited (hob landings added)

  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 4092fd0a).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was f581364c).
  ["transit-hall", "fc336d9fe100489ed4fd9a277d2ed6841c2026dc35aa211abdeff94d12684008"], // RM9.949 (was f581364c); PS2.11e, see header

  // RM-D488: `detourRatio` counts from the door's inner wall face (was f8bdc063).
  ["turning-stair", "42c28457a811dd7dc1b70c771028a0d11139834eace2b8c770dc8afe10c2664d"], // added with the example, see header; `centreline_at`, see header; RM1.3a, see header; RM1.2a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was 95a95623)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 93e0733c).
  ["two-bed", "b82166c5ec091e057850165a64ac553ddae1c724cc621a27997bc24b6ecf5cb4"], // PS3.6 source rewrite, see header; `centreline_at`, see header; CV13 (was 436fadba): example source edited (chairs added); CV11-examples (was 51c6bbc0): example source edited (hob landings added); RM9.41 (was 93211899): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  ["two-storey", "b1fd30373e3cf4e72b3251cdb412dfa1837a79242996cccf6e566a915f6217a3"], // RM9.438: example source edited (was 650b0e85). re-measured, see header; RM1.3a, see header; RM1.2a, see header; RM9.2, see header; CV11-examples (was 9ef96f2f): example source edited (hob landings added)
];

/**
 * The shipped examples that AUTHOR the vertical datum — the second half of the corpus.
 *
 * It is a list, not a scan of the sources, on purpose: it is the declared intent, and the
 * corpus tests cross-check it against an actual scan in BOTH directions, so a plan that
 * quietly grows a `height` without being named here fails the no-height group's vacuity
 * guard, and a name here whose plan authors nothing fails its own.
 *
 * Its rows are read differently from the rest by `height-byte-identity.test.ts` and
 * `iso-byte-identity.test.ts`: their `BASELINE`/`SEMANTIC_BASELINE` hashes are checked
 * against the plan's height-free derivation (see this file's header), and the plan AS
 * WRITTEN is held to a stronger law that needs no measurement at all — its drawing must
 * equal the derivation's, byte for byte, on every storey.
 *
 * **This list must not be empty.** A corpus split where one side has no members makes the
 * stronger law vacuous, which is the failure this whole restructure exists to avoid; the
 * tests assert it.
 */
export const AUTHORS_HEIGHT: readonly string[] = ["turning-stair", "two-storey"];

const digestIn =
  (table: readonly (readonly [string, string])[]) =>
  (name: string): string => {
    const row = table.find(([n]) => n === name);
    if (!row) throw new Error(`byte-identity-baseline: no row is called "${name}"`);
    return row[1];
  };

/** {@link BASELINE}'s digest of one example, for a law that holds only some of them. */
export const drawnDigest = digestIn(BASELINE);
/** {@link SEMANTIC_BASELINE}'s, likewise. */
export const semanticDigest = digestIn(SEMANTIC_BASELINE);
