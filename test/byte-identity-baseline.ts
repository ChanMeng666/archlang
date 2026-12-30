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
  ["accessible", "63dc593f76e635558b755bcc4f3506ac237c4dca1d82ef39c5c1316c38ab79ea"], // net room stamps and basis note (was 697c1111)

  // RM9.630: parallel jambs on curved doorways (was 380f9678).
  ["aquarium", "44ea2cd834bf6916690e93e19400016f5800d2e0c6803df5cab1f686eb3251fe"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was b650cf83). Net stamp precision (was b650cf83). net room stamps and basis note (was e16a3e69); re-measured for PS2.4, see header; PS2.10 dims fixed, see header; PS2.11e, see header; ARC-W1, see header. RM9.45 round 4: half-up net rounding (was 5be2a96e)

  ["attached", "a91c27a202b69b1a16da36a4222c804a18e42f78591319c2ff24820ed43d273c"], // net room stamps and basis note (was ab37b900)

  ["bungalow", "865677df107766a1132c228050d8f7657f66fdc2cba14d6e0db860fd8ec60c50"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was fbff4f1c). RM9.299: fridge redrawn (was 87ffab36). net room stamps and basis note (was 92c55f5e); PS2.11e, see header; CV13 (was ee5c6944): example source edited (chairs added); CV11-examples (was 4fd27a7c): example source edited (hob landings added)

  ["classroom-block", "b9e56097380c169a2a96a3d1705b1c5f21b4343e75ae63fd003bdeeb5fbefd8a"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 67150e46). RM9.510: a free wall end stops on its last point (was a501d34d). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 1f194d8d). net room stamps and basis note (was e2d2d19e); SR7.37 (was 825ebce1; tag fill); SR.15 (was aabc5d76); added with the example, re-measured for net area, see header; PS2.11e, see header

  ["clinic", "5ee79f7e4cc3f14a519583fb611a211373d2c28fd41c34f8500937d5b4f31f4d"], // RM9.667: round deducted stamps once (was 0b5172cb). RM9.621: the wall-thickness figures leave the floor for one line of words (was 2d22f23d). single rounding of room stamps (was 2d22f23d); net room stamps and basis note (was 8eabaea8); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7be33f5b); SR.15 (was 4da5fef9). RM9.45 round 4: half-up net rounding (was 0cdeffc8)

  ["corner-cafe", "6639c1e90078d85f8471b72e0d6436afff32bc88c07a1a5e2daefee2d191790e"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 9fc6f67d). RM9.299: fridge redrawn (was 00629778). net room stamps and basis note (was 774f4094); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cbe4ffdc); added with the example, re-measured for net area, see header; #367, see test/byte-identity-baseline.ts; CV11-examples (was b95b03d2): example source edited (hob landings added)

  // RM9.347: courtyard-family bedroom window moved along the wall (was dbd2aa71).
  ["courtyard-family", "46439c585e59cba3c1dd10569fac2ee802d5a30881b3ab5275bf7eb95e1bc156"], // RM9.299: fridge redrawn (was d73871c4). RM9.299: bunk_bed and crib redrawn (was 8f14bd16); net room stamps and basis note (was 4beaa09e); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 44e75b87); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 46b9b737); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was b72ef083); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 68a3d13a); SR7.1 (was 125b20a2; chains stand off the building, not the ground); SR7.37 (was 1b3c5eba; label mask); added with the example (RM8.5), see header; CV11-examples (was d51fc40b): example source edited (hob landings added); RM9.613: a door onto a walled-in court is no entrance (was e4ab91bb)

  ["courtyard-house", "99ee5f0eea4209693ce3e04bd05ce0f1c7cc75a2d0c6054011ff3772a05b723e"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was c6d088d0). RM9.299: fridge redrawn (was ced27f8f). Net stamp precision (was ced27f8f). net room stamps and basis note (was 232671e5); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 15e2bfb0); re-measured for PS2.4, see header; PS2.11e, see header; CV13 (was b9cd8746): example source edited (chairs added); CV11-examples (was 5bdb37b5): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was b59ecf3c)

  ["furnished-flat", "9a90a85d2a02c1b76e813578071fd33d3123582e2bece54999acb70648aefffa"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 1529ade5). RM9.299: vanity redrawn (was 6f971ca6); RM9.299: the bidet redrawn (was 39dbfdb7). net room stamps and basis note (was 5417f38a); PS2.11e, see header; CV11-examples (was 52b8bee1): example source edited (hob landings added)

  ["gallery-l", "ed4dec5b88250bab7309bc68f7bd9878bec0b74ec5b44bf1fde8f7d4fd9acd39"], // RM9.667: round deducted stamps once (was 341e3e9c). RM9.621: the wall-thickness figures leave the floor for one line of words (was 5a397b28). Net stamp precision (was 5210addc). single rounding of room stamps (was 5a397b28); net room stamps and basis note (was 7ac8620f); PS2.10 dim fixed, see header; PS2.11e, see header

  ["garden-house", "4c3ed4f8173386de271dcbcef5e915d732f72f9532b73d864df81976faf8015a"], // RM9.667: round deducted stamps once (was b34a31a6). RM9.299: dryer, fridge redrawn (was e9abd885). RM9.299: the bicycle redrawn (was 1459f01b). RM9.133: balcony rail written out on its three free sides, none along the door (was 64aefc79); single rounding of room stamps (was 64aefc79); net room stamps and basis note (was 028e03b9); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was b80766d8); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 5ea27590); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 36030e5f); SR7.73: lounger drawn along its length (was bb2b6f66); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f92cea9f); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 4da33d7d); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was cf804d5a); SR7.1 (was 115bb1a2; chains stand off the building, not the ground); SR7.37 (was 750dce03; label mask); re-measured, see header; RM1.3a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was b364b3a1); CV11-examples (was dc284c37): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was e11229bb)

  ["garden-loft", "ad1fccb6987ccf09cb483e8ec864685d49c34a3212bd5e0ec68bb3fac4b14739"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 9537e8f0). RM9.438: example source edited (was aa7d73a9). RM9.299: fridge redrawn (was 6955fa37). net room stamps and basis note (was d481f363); PS2.11e, see header; CV13 (was 18475d2c): example source edited (chairs added); CV11-examples (was 823ca475): example source edited (hob landings added)

  // RM9.630: parallel jambs on curved doorways (was 42f0b40e).
  ["hexagon-pavilion", "0ab2508f61164cbdc9d044b5d04629e9482bbb31e574e1beddcab2a54da67832"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 12451434). RM9.510: a free wall end stops on its last point (was 2cab7c6f). RM9.367: remove duplicate φ6000 (was 06a33184). net room stamps and basis note (was 74639f72); CV13 (was c9feff36): example source edited (chairs added); ARC-W1, see header

  ["hillside-villa", "46c4fbdddd17ea4a9fe8098a908713eb4ee779942e1868843e0bd8147c18f9d8"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 712ddbf9). RM9.299: dishwasher, dryer, fridge redrawn (was 511246a5). net room stamps and basis note (was 25e65645); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was d593f75c); SR7.73: lounger drawn along its length (was 8a4f4f27); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 870533b6); SR7.1 (was de7fa287; chains stand off the building, not the ground); SR7.37 (was b8c911bb; label mask); re-measured, see header; PS2.11e, see header; RM1.3a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was 38fbb6c9); ARC-W1, see header; CV11-examples (was 6fddbc9d): example source edited (hob landings added)

  ["imports", "ff289be2b671aa3929e09f2463755f95cb90e95fae51db8d9e3ae461f1743daa"], // net room stamps and basis note (was 0a2968b6); CV11-examples (was 1de644a1): example source edited (hob landings added)

  // RM9.347: knob-flat bedroom window moved to the right wall (was af2faa10).
  ["knob-flat", "3c2d3320f4667b91571f861adaebddecb607239f7b102c67c1bc8e9d288ad2ac"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 05629da0). net room stamps and basis note (was d180d4c6); added with the example, see header; CV11-examples (was a99858f7): example source edited (hob landings added)

  ["laneway-house", "e589755b1ffa4635a2814e3a31a1d5e8946651527942f7bbb21fd0a1ff096711"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was ead85825). RM1.5b: the north arrow's last decimal rounds a half away from zero (was a5241e3b). RM9.299: fridge redrawn (was a75d1945). net room stamps and basis note (was 50a5c5f0); PS2.11e, see header; CV13 (was 8ede769d): example source edited (chairs added); CV11-examples (was eb03b3f2): example source edited (hob landings added)

  // RM9.630: parallel jambs on curved doorways (was 3d3a5e5a).
  ["library", "65e862ff9602502a6376d5cc97e481f087fb6e89a9d21de9b4f6e273e31e968d"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4427240b). RM9.367: remove duplicate R8000 and φ16000 (was 67543080). RM9.299: fridge redrawn (was ede8e3e7). net room stamps and basis note (was da04838e); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was bae79f2f); SR.15 (was 0da11bfe); PS2.11e, see header; ARC-W1, see header; CV11-examples (was 7e12451d): example source edited (hob landings added)

  ["materials", "8454d0a5d98013688f88796a063a8f901f4992d0759e3e3d98de6435bc1f6b98"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 31206562). net room stamps and basis note (was d04cdf2a); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 26e7ea45); RM9.424: the corner of two walls is mitred (was 4f7a035a); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 952aafe0)

  ["museum-wing", "07f8c94b5ba7cc8d7ab6d90b0d2d522027206ccb845c519bbdfe328945d73e4c"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 16df2555). net room stamps and basis note (was 9cd492d6)

  ["museum-wings", "576e8dbd1bec6c2cb8f63703bc73149d255eb0bf57518dbcf528c487e03080b8"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was fe05b979). RM1.3c: museum-wings' two main leaves are one doorway (was c09f064c). net room stamps and basis note (was 951c488f); re-measured, see header; PS2.11e, see header

  ["museum", "0ba558276b05596083968fc5093ffa6ee6d97dbfbd404569a33b6103b1351ad6"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was d6bd6ef4). Net stamp precision (was d6bd6ef4). net room stamps and basis note (was e62aeec5); PS2.11e, see header; PS2.74 source edit, see header. RM9.45 round 4: half-up net rounding (was 7075258a)

  ["one-room", "da84766bede3959f93ca432b202bb62a745edb590cfe359f98893585339439d9"], // net room stamps and basis note (was 17b12740)

  ["parametric", "4d335f920491db581b12b54b03e2e8eaded9bf4fc6c50a3ab6be9c37d400d72d"], // net room stamps and basis note (was 529cb37d); RM-D228, RM9.124 (4) B (was 3bc6c11b): the example declares `paper A4 landscape`

  ["practice-office", "0e66c9e789870e75dd1631a3c277f7668e92c64dcc865cf50e97c29add7fd004"], // RM9.667: round deducted stamps once (was bed2c012). RM9.621: the wall-thickness figures leave the floor for one line of words (was 3c3ddc7b). RM9.299: fridge redrawn (was f5feb1c6). single rounding of room stamps (was f5feb1c6); net room stamps and basis note (was c0621531); SR7.37 (was 385f1b8e; tag fill); SR.15 (was c146a7f2); added with the example, re-measured for net area, see header; PS2.11e, see header; PS2.74 source edit, see header; CV11-examples (was 2932ece4): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 0a9682c3)

  ["relational", "e68921b8dfcbd2bb827484b870bed291349889c4230575665a576744adef51e5"], // RM9.299: fridge redrawn (was 37b98206). net room stamps and basis note (was f5566d13); re-measured for PS2.4, see header; PS3.6 source rewrite, see header; PS2.11e, see header; `centreline_at`, see header; CV11-examples (was e159c877): example source edited (hob landings added)

  ["remodel", "4548c4ea37a6f04ea4065826f33bc1d38ce32078aec7081fb69f29bdd79f1b0f"], // RM9.299: fridge redrawn (was 24760ac4). net room stamps and basis note (was f5667638); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 15010f39); SR7.32 (was febbfe40); SR.15 (was f76c772b); added with the example, see header; `centreline_at`, see header; CV13 (was ac397a1a): example source edited (chairs added); CV11-examples (was 0347857e): example source edited (hob landings added)

  ["sheet-notes", "8748661f30b27471a0b67f7e425a6fbf17a60481170a24835936b3483057800f"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 128c2231). issued sheet note (was 309077f2); net room stamps and basis note (was be47513b); SR7.37 (was 3178042f; tag fill); re-measured, see header

  ["split-level-house", "e265c27ecf384b44638e92b40ae0e502c67e1e0176e72dc8102201f7e6ad2719"], // added with the example; AUTHORS_HEIGHT, so this is the height-free derivation

  ["studio", "590b85bc1e34382abafec99e5ce473e5e3dac6e0365d04480773108bd8c9c21c"], // RM9.299: fridge redrawn (was 6801857b). net room stamps and basis note (was 47a9cb18); PS2.11e, see header; CV11-examples (was c1b79a49): example source edited (hob landings added)

  ["terrace-row", "53b9ad3b13354d6cdfe93420ac39023682324af6d428227b78b9a253b9c25ec6"], // RM9.667: round deducted stamps once (was b527df91). RM1.5b: the north arrow's last decimal rounds a half away from zero (was d1632874). RM9.299: fridge redrawn (was bda639d4). Net stamp precision (was f9d2379c). single rounding of room stamps (was bda639d4); net room stamps and basis note (was 91d19e70); re-measured, see header; CV08 (was ec839a41): example source edited (sofa turned to face the room); CV11-examples (was 1a7bbcde): example source edited (hob landings added)

  ["themed", "4ddffefcf7241f49b23616b578009f94132819ea8849fe2dde38c1e8840165e5"], // RM1.5b: a printed negative half rounds away from zero (was 99bc8fd6). net room stamps and basis note (was eb979813); PS2.11e, see header

  ["tiny-house", "bb8cad94f67435f3b21a383fb489319062b00d5789e0f91788e29aca2e41233f"], // RM9.438: example source edited (was 52f7be13). RM9.299: fridge redrawn (was 3d4e3f0a). net room stamps and basis note (was 7b990338); PS2.11e, see header; CV11-examples (was 8236b2c8): example source edited (hob landings added)

  ["townhouse", "cae910b33eb5d41e342ad8a6096abc10eec481abba39306d3c9bc931d8fa8a94"], // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 3744503d). RM9.299: fridge redrawn (was 947fbf99). net room stamps and basis note (was 819bd818); SR7.38 (was 7222530b; thickness figure outside its unchained wall); re-measured, see header; PS2.11e, see header; RM1.3a, see header; RM9.2, see header; CV13 (was 65bb836a): example source edited (chairs added); CV08 (was 374746a1): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was 63c9943b); CV11-examples (was f3904d3f): example source edited (hob landings added)

  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 19f0c598).
  ["transit-hall", "79c0d06692f4fa59654cf236c0b71a354ca7c1e250adce30f6567b48514e0d24"], // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was b6940b02). net room stamps and basis note (was 84d3e195); PS2.11e, see header

  ["turning-stair", "3160e5caa94b1fb4d746794d3780c975c1c3ccb8f13283c098def6a4877ac064"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was def15973). net room stamps and basis note (was f7ccfef9); SR7.38 (was dd208e66; thickness figure outside its unchained wall); added with the example, see header; `centreline_at`, see header; RM1.3a, see header; RM1.2a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was f14a63c2)

  ["two-bed", "0616456043c084f2270299c3471ec3397b8ffa9b6ca9f45d34cffab61bc88ff3"], // RM9.299: fridge redrawn (was f3582aed). net room stamps and basis note (was 572b427b); PS3.6 source rewrite, see header; PS2.11e, see header; `centreline_at`, see header; CV13 (was 21101fea): example source edited (chairs added); CV11-examples (was 4235a55f): example source edited (hob landings added)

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
  ["accessible", "337d9fc2cd8075fb8c3cacb6511df291e35c5419528e9070e5348a0bc56d6d45"],

  ["aquarium", "323cc760461ca7f9461d99e3cae6d38943e844b31a4308a7830d47cc7d1ae841"], // re-measured for PS2.4, see header; PS2.11e, see header

  ["attached", "ac26cc9877820bd6591a2bb6f2ca6378c9138b5b7a2f1c73d9884c758bacb2dc"],

  ["bungalow", "cd54c7e9af68c1fa969297dc5cd827ff5a88d058f1bfd634021aa64ddacf4602"], // CV13 (was 54cc6ddd): example source edited (chairs added); CV11-examples (was 3460c52b): example source edited (hob landings added)

  ["classroom-block", "35cc331361d1f7eefa646b348ae761abdc754f92445c6be5a318bece14bcb712"], // RM9.510: a free wall end stops on its last point (was b86879c3). added with the example, re-measured for net area, see header; PS2.11e, see header

  ["clinic", "c01524dcae509c38f6eae88980c9ba715efe947991247b5494bbd51cc57e6381"],

  ["corner-cafe", "4c5872aff341f803f9c5f7150c1786c754854acddffea0f328ef5a70257feb69"], // added with the example, re-measured for net area, see header; CV11-examples (was 602c1cc6): example source edited (hob landings added)

  // RM9.347: courtyard-family bedroom window moved along the wall (was 94f87371).
  ["courtyard-family", "034ce06a09d1420bfc2eff63608dfd6e63a3c02333a9e06f0bd4e641eb9124c9"], // SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 19003ed6); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was b5b8fc16); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 19003ed6); added with the example (RM8.5), see header; CV11-examples (was 9ef08f2e): example source edited (hob landings added); RM9.613: a door onto a walled-in court is no entrance (was 77508996)

  ["courtyard-house", "5f6ce69e037ea0a581777070b22f634a5512742749c77096df3a3c9506763ba5"], // re-measured for PS2.4, see header; CV13 (was cbbeb130): example source edited (chairs added); CV11-examples (was 7bd900ef): example source edited (hob landings added)

  ["furnished-flat", "86466c8f99ed79d6c9a91caa4fb262ef7da9da538783030ba710505f50b839e7"], // CV11-examples (was d4f5194c): example source edited (hob landings added)

  ["gallery-l", "5dec4904ac00c1d5a20747336ec0acaa4b6682f40b02008aad554ccfa87f0025"], // PS2.11e, see header

  ["garden-house", "1074fd6a1ce0e38af82e4e139d98a8a370dd2e3f578f2ed39c791b8aa78046fb"], // RM9.133: balcony rail written out on its three free sides, none along the door (was 8c30b429); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was d1b11b38); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 8c30b429); SR7.73: lounger drawn along its length (was aef35ca4); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 60159b14); SR7.1 (was aef35ca4; chains stand off the building, not the ground); re-measured, see header; RM1.3a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was 17d99286); CV11-examples (was 8a7d9bce): example source edited (hob landings added)

  ["garden-loft", "d0af52dbb9496416a9d4e28e5d785f624698627b356fb677fcc4010df71f1e87"], // RM9.438: example source edited (was 2d08f840). CV13 (was d37d7f67): example source edited (chairs added); CV11-examples (was 47894469): example source edited (hob landings added); RM9.41 (was 5a31af33): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  ["hexagon-pavilion", "0abe8e065b3cc39b5b202e231e50833e79108f9bd810f21b42f01d6c59730bc5"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 983f8351). RM9.510: a free wall end stops on its last point (was 0abe8e06). CV13 (was 435b9fb0): example source edited (chairs added); RM9.41 (was 4380bb63): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  ["hillside-villa", "8fff97e19c6d417026aa16d0dc1eb24d503e2bb1c3789b4ddd2ee12cb13d884d"], // SR7.73: lounger drawn along its length (was ef680fdd); re-measured, see header; PS2.11e, see header; RM1.3a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was 3e74b76a); CV11-examples (was 3400f557): example source edited (hob landings added)

  ["imports", "2a5b800f67040f2d55f9daa5ef2ac968488421df8e2fc591f960385088656763"], // CV11-examples (was 85b77c3f): example source edited (hob landings added); RM9.41 (was c1fa3562): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  // RM9.347: knob-flat bedroom window moved to the right wall (was 03dc21e3).
  ["knob-flat", "8cee248e23f11e9e6fc943c62eed88958300d5a0a9c899ed3a742a8bf992d20c"], // added with the example, see header; CV11-examples (was 0649d38e): example source edited (hob landings added)

  ["laneway-house", "2a39a820248883d090b38472ec9821a0aef85ae7d38c0861dce24f847ddc9b38"], // CV13 (was 55f68cc6): example source edited (chairs added); CV11-examples (was 505ec5dc): example source edited (hob landings added)

  ["library", "61cd7e3a20175381dd95f3e323fa9aa2d6d9264a91f6bf0e9a8ebb3fdfe379b7"], // PS2.11e, see header; CV11-examples (was bb9953f9): example source edited (hob landings added)

  ["materials", "d6c3a8933067b9d508883c500fcddca69084064f99a128707d4228a5f686926f"], // RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 076c820e)

  ["museum-wing", "e185d55c240c1c3df463aed1665aec2b33159838277d65d2246e984bd58aed1b"],

  ["museum-wings", "70a76dbfa32156d44cd681629020bd21954ecd41c145bcda20eda1027c180ca2"], // RM1.3c: museum-wings' two main leaves are one doorway (was 78c6d81a). re-measured, see header; PS2.11e, see header

  ["museum", "e01a7d9b9b26ed3d22f200ad386bd49235253b61cdc83fde90743e0df4575eeb"], // PS2.11e, see header

  ["one-room", "48eb98086894551bb9dddcab954a4e3f3d5a532158da11e38fd711134709605a"],

  ["parametric", "f4c102aba5c0ee8ce10701597d4745b0e885a932aa24c98bde0c0b79f0444129"], // RM9.41 (was 144703a7): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE); RM-D228, RM9.124 (4) B (was d063ee0a): the example declares `paper A4 landscape`

  ["practice-office", "8f409514774f8f57488db1e1147f2a31eeface2fbd2193e3a335ce80ad5b1eba"], // added with the example, re-measured for net area, see header; CV11-examples (was bf39a9a4): example source edited (hob landings added)

  ["relational", "9424e2e762050c7d663b4e81dbf507db5df2bdfd4400d5e77aca31e082e6f62f"], // re-measured for PS2.4, see header; PS3.6 source rewrite, see header; PS2.11e, see header; `centreline_at`, see header; CV11-examples (was 4589a3ee): example source edited (hob landings added); RM9.41 (was b2f278f7): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  ["remodel", "199fb7fa695068f4dcfc6aa701cb75721c466b0547668064e717ee43f9944a9b"], // added with the example, see header; `centreline_at`, see header; CV13 (was b6eba3f1): example source edited (chairs added); CV11-examples (was 98186703): example source edited (hob landings added); RM9.41 (was 604515ef): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  ["sheet-notes", "148de5f5a58fb9533999df816a742074ec901216e3b9fb78eff338b91633a4b8"], // added with the example, see header

  ["split-level-house", "3b220c504f093ee3138e1011bc963644d86e469e3383a3039635d11265b24ccb"], // added with the example; AUTHORS_HEIGHT, so this is the height-free derivation

  ["studio", "6509e91238c9700df2f7f66be02dff2a62421390d53f2e28ca77a172c725dcdb"], // CV11-examples (was 8ec08c91): example source edited (hob landings added); RM9.41 (was b37613ed): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  ["terrace-row", "6de27f3939bd72477df9cbf9a6581384f3ae3795834d667ecc808e33d1990f83"], // CV08 (was 0c37d23b): example source edited (sofa turned to face the room); CV11-examples (was 816ee27f): example source edited (hob landings added)

  ["themed", "badd7da1156da0237a55a8e055c3891dba7f798c34855deab1cbc8a151e5644a"], // RM9.41 (was 7e222ca4): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

  ["tiny-house", "e1d41d04a1c06b296cbdabee114fcc9d1742d530e82af017f8f7660ea4d6ee84"], // RM9.438: example source edited (was 79d75e8c). PS2.11e, see header; CV11-examples (was 3513ef53): example source edited (hob landings added)

  ["townhouse", "e514a7dfe162419943aafc7acb126e727fbce1eabb5d1096091a41f9d0b434f9"], // re-measured, see header; RM1.3a, see header; RM9.2, see header; CV13 (was 147c8167): example source edited (chairs added); CV08 (was ee07e827): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was d97b1c02); CV11-examples (was 7e355438): example source edited (hob landings added)

  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 4092fd0a).
  ["transit-hall", "f581364c937c7be7a5a9281ac08c78fe22c9407b719a2a9d140ab38e586c8fea"], // PS2.11e, see header

  ["turning-stair", "f8bdc06303120e15484b7a570c47f6ae7ce4783e4f93bd8d9e102e1b596f9911"], // added with the example, see header; `centreline_at`, see header; RM1.3a, see header; RM1.2a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was 95a95623)

  ["two-bed", "93e0733cee217e74061257ca7223510031dce878d94b0d534ce9ef150ca88103"], // PS3.6 source rewrite, see header; `centreline_at`, see header; CV13 (was 436fadba): example source edited (chairs added); CV11-examples (was 51c6bbc0): example source edited (hob landings added); RM9.41 (was 93211899): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)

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
export const AUTHORS_HEIGHT: readonly string[] = ["split-level-house", "turning-stair", "two-storey"];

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
