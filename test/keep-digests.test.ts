/**
 * K3 of the `keep` byte-identity law (ADR 0033 decision 7; PS4.3 design §7): SHA-256 over each
 * keep-corpus plan's keep rows in every surface that carries them — `describe().keeps`,
 * `compile().diagnostics` and `validate --json` with its exit code (`k3DigestOf`,
 * `test/helpers/keep-harness.ts`). Pinned in its own commit, after K1 and K2 held, as ADR 0029 §7's relation
 * digests were. A moved row is a finding to explain (`docs/testing.md` §3), never a re-pin; a lint
 * rewording on a corpus plan moves its `validate --json` part, and that row is then re-measured
 * with its reason beside it.
 *
 * Re-measured in PS2.11e: `paper` gains `W_STAIR_NO_LANDING` in its `validate --json` (its upper
 * storeys bring a flight's head 200 mm from the west wall, a true defect of the fixture, which no
 * keep reads); its keep rows are unchanged. The widening drill's stair was moved instead (same bytes,
 * same spans), so `widen-before`/`widen-after` read as before. `paper` re-measured once more in the
 * red-team round, for the warning's hint (a wall named `wall "<id>"`), not its keep rows.
 *
 * Re-measured for #367, `min-clear-arcbbox` and `min-clear-joins`: display drawings of rooms small
 * against their lettering, whose labels now shrink, so `W_ANNOTATION_OVERLAP` in their
 * `validate --json` reads differently: arcbbox 1 report to 0, joins still 6 with its hint and some
 * of its subjects changed. `describe()` and every other lint code are byte-identical on both plans;
 * no keep row moved.
 *
 * Re-measured for AL3b (label-crowding; ADR 0035), `min-clear-joins`: of its six labels that no fit
 * cleared, five are placed again on their own floors and one keeps its place (each room stands in a
 * shell of its own, so no leader can cross the open ground to another), and its `validate --json`
 * carries one `W_ANNOTATION_OVERLAP` where it carried six. The keep rows (`describe().keeps`),
 * `compile().diagnostics`, the exit code and the `validate --json` output with those reports taken
 * out are the same on `main` (`e7083747`) and this branch; `main` gives the old digest exactly.
 *
 * re-measured by AF7 (#977): only added related notes; strip==old proven (RM-D69; the check is the
 * `AF7_MAIN` test below: `k3DigestOf(…, true)` takes the notes out, `test/helpers/af7-notes.ts`). K3b did not move.
 *
 * Re-measured for SR7.71a, `min-clear-joins` (both its K3 row and its `AF7_MAIN` row): the catalogue's Fix text
 * for `W_ANNOTATION_OVERLAP`, which `validate --json` prints as that warning's `fix`, is reworded. The warning
 * itself (code, span, message, hints) and every keep row are unchanged; with the old Fix text both rows give
 * their old digests back. K3b did not move.
 *
 * Re-measured for SR7.71c, `min-clear-joins` (both rows again): that Fix text now gives apart the remedies for
 * a number over an `outdoor` surface's name (alone or with its area figure) and over its area figure alone. The
 * warning (code, span, message, hints) and every keep row are unchanged; with the SR7.71a Fix text back both rows
 * give their old digests. K3b did not move.
 *
 * Re-measured for RM9.42, `min-clear-t45`: partition `o` ends at y = 9000, 900 mm beyond the
 * shell's outer face at y = 8100. The min-clear keep skips this oblique wall and still measures
 * 4800 mm. Removing just `W_WALL_OUTSIDE_SHELL` from the K3 validate view, with the same
 * `describe().keeps`, `compile().diagnostics` and exit code, gives main's old digest
 * `da04ce990baae33b4b2fd03d392030fdfbf90c9e425fefe45620ca2d7a46cc8d`. There is no
 * `AF7_MAIN` row for this plan, and its K3b digest still matches.
 *
 * Re-measured for RM2.3, `refused-placement`: `keep min clear r 2800` in its component `bay` is accepted, so
 * `compile().diagnostics` and the `validate --json` view lose the one `E_KEEP_PLACEMENT` at bytes 100-121, with
 * its hint. The plan's other four refusals, its null `describe().keeps` and its exit code are unchanged (was
 * `7b35c19d`).
 */

// The min-clear-joins drafting warning now quotes the net stamp (5.9 m², previously 6.0 m²).
// RM9.631 (#2515): only the W_STAIR_NO_VOID catalogue fix in validate --json moves paper and the widening drill.
import { describe as suite, expect, it } from "vitest";
import { type ByteRow, expectByteRows } from "./helpers/byte-rows.js";
import { k3bDigestOf, k3DigestOf, keepCorpus } from "./helpers/keep-harness.js";

const K3_DIGESTS: [string, string][] = [
  // RM9.15: W_KEEP_VIOLATED suffix (was fb107b95).
  ["align-equal", "354b1b1954219d611f33c87ad188b25116ff8098334bb344d5b5de74259dc28c"], // AF7 (RM-D69): only added related notes (was 55af8ab0, AF7_MAIN)
  // RM9.15: W_KEEP_VIOLATED suffix (was 228ee2ac).
  ["grid50-cx", "27752da404ac9c6f762f27585fb7acb4cafe3dcae73950cf1a84ea25a51b7824"], // AF7 (RM-D69): only added related notes (was e795fbb0, AF7_MAIN)
  // RM9.15: W_KEEP_VIOLATED suffix (was 23b38922).
  ["instance", "f9b2fa8b334223b0a9801d7f5959a62ef6a0354d01366aab9c7fc2e714252964"], // AF7 (RM-D69): only added related notes (was 90cc05d6, AF7_MAIN); AF7 round 1: `east.shell` and `west.shell` are noted at their two `place` statements, not once at the body (was 663f52ba)
  // RM9.909 (was 30b88405). W_BOUNDARY_NO_WALL measures to end-wall faces.
  ["loops", "3dff3f9593ef05eb5c4ca92c37657d2252c3d50ceea32014985c5b75c058e01c"], // RM9.551: the catalogued fix of W_BOUNDARY_NO_WALL, which `validate --json` carries, says to extend a wall that ends at the gap (was 9e6d4833)
  ["min-clear-arcbbox", "35ac9ad42c2a35f5e902b3839f0ff02eb3c2232922fd3cabf3b3925713cfb22b"], // RM9.510: a free wall end stops on its last point (was 55acb01f). #367, see the header; RM9.568: catalogue Fix text only; lint verdicts unchanged (was 0c2e5d95)
  // RM9.718 (was 50217fb4). W_HABITABLE_NO_WINDOW hint and JSON fix only.
  // RM9.905 (was 311bbe94). W_HABITABLE_NO_WINDOW hint only.
  ["min-clear-derived", "b83a42d9a15386dd8a74286b4bac488c1a597b3362d45100350fa1330f944265"],
  // RM9.15: W_KEEP_VIOLATED suffix (was e2bd5fe2).
  ["min-clear-joins", "9d6306dee8f8e2011bcef78b02615fc912d6a200307c4a862c4d5100e69f77ed"], // overlap warning quotes the net stamp (was 27c1b91a); round 2: the `skipped` reasons; #367 and AL3b, see the header // AF7 (RM-D69): only added related notes (was b3c96b56, AF7_MAIN); SR7.71a: catalogue Fix text for W_ANNOTATION_OVERLAP reworded; lint verdicts unchanged (was 4b5fb812); SR7.71c: the same Fix text gives the remedies for a number over the outdoor name (alone or with the area figure) and over the area figure alone apart; lint verdicts unchanged (was f558bdfa); RM9.568: catalogue Fix text only; lint verdicts unchanged (was 52c4fe0a)
  // RM9.15: W_KEEP_VIOLATED suffix (was 1a329c07).
  ["min-clear-lining300", "39d863068c278f1f493eac8825f77a3738b9e7dc3ecc72e8b8f5c2f2eb4a8fd1"], // AF7 (RM-D69): only added related notes (was 6e792240, AF7_MAIN)
  // RM9.15: W_KEEP_VIOLATED suffix (was d608f87f).
  ["min-clear-nib100", "ad34624f784746c7a69ef2e25d960b1a2f8acaf9f47f73b688b3af89059aff43"], // AF7 (RM-D69): only added related notes (was 4db5ed0e, AF7_MAIN)
  ["min-clear-t45", "ba59d9df18d1acd9be9599080f037b4d3c8ba9ac0677db9c067745086251cb67"],
  // RM9.15: W_KEEP_VIOLATED suffix (was 7c3bc7cf).
  ["min-clear-thick2face", "f28a8303b4df077598de6b42397bb3e0d0be73d7d5e2e382ad60a2f44affcd34"], // AF7 (RM-D69): only added related notes (was a27d860c, AF7_MAIN)
  // RM9.15: W_KEEP_VIOLATED suffix (was 7c3bc7cf).
  ["min-clear-thick2full", "f28a8303b4df077598de6b42397bb3e0d0be73d7d5e2e382ad60a2f44affcd34"], // AF7 (RM-D69): only added related notes (was a27d860c, AF7_MAIN)
  // RM9.15: W_KEEP_VIOLATED suffix (was a675bb57).
  ["min-clear-thick4b", "152eed15314c6ff57176efcbfc51c0a4ddcb7ebe9c1c1249b2c13b5f38a2d69a"], // AF7 (RM-D69): only added related notes (was 9a2208ab, AF7_MAIN)
  ["min-clear", "367f2a9efad686f70a06504e9dbc2b5665195590d8553a4df762f8dc50118c78"], // round 2: the `skipped` reasons beside skipped_walls (round 1: the nib no longer counts in the hall)
  // RM9.15: W_KEEP_VIOLATED suffix (was f8afef10).
  ["offset-fixed", "05f9811f55fdf453d60a96a9abe5c316ae90d10777d913530f809c2fda9af5d0"], // AF7 (RM-D69): only added related notes (was 08450960, AF7_MAIN)
  // RM9.15: W_KEEP_VIOLATED suffix (was fa54ca81).
  // RM9.718 (was fbbed23c). W_HABITABLE_NO_WINDOW hint and JSON fix only.
  // RM9.905 (was 0df505d2). W_HABITABLE_NO_WINDOW hint only.
  ["on-axis", "6c65aa47752223935dc35c42b225e3e06c233391afba62bc3406412d00a27d31"], // AF7 (RM-D69): only added related notes (was 1a2d6ca6, AF7_MAIN)
  // RM9.718 (was e9ae2934). W_HABITABLE_NO_WINDOW hint and JSON fix only.
  // RM9.909 (was e169fb98). W_BOUNDARY_NO_WALL measures to end-wall faces.
  // RM9.905 (was d5009b6b): W_HABITABLE_NO_WINDOW hint and JSON fix only.
  ["paper", "8143a2b53cd2a297129268e09da2b6e7a21a0d00a88a7f723a9c1d14a9da06b3"], // RM9.551: the catalogued fix of W_BOUNDARY_NO_WALL, which `validate --json` carries, says to extend a wall that ends at the gap (was b676836d). RM9.528: what lights a room, stair arrivals and slides that fit (was e9c7b5c4). RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was eb8f3fea). RM9.631: catalogue fix of W_STAIR_NO_VOID (was 84a84bf7)
  ["refused-limit", "8744e79cb97e882640c5f1feda1291407d108e8e1348b5b7075df6a2df182a9f"],
  ["refused-placement", "a54c926667dd5d3c3e815c8150d0ab89373a4ee031be63c8aee78c22f5c356d2"], // RM2.3: a keep in a component is accepted (was 7b35c19d, see the header) // RM9.9: the catalogued fix of E_KEEP_PLACEMENT/TARGET/VALUE also says what a `keep site` needs (was 8f764cae)
  ["refused", "6cef484f7bdc41f15c34025e8e3b10b393a92d47c3581f1a0f51332d87b33cda"], // round 1: numbers through num-format // AF7 (RM-D69): only added related notes (was 99ea1ef2, AF7_MAIN) // RM9.9: the catalogued fix of E_KEEP_PLACEMENT/TARGET/VALUE also says what a `keep site` needs (was b09fe496)
  ["single-storey-stacked", "48276ef85686d15aa6c05f90629dd4df8935276e3208cc394867f8688a05a48e"], // RM9.9: the catalogued fix of E_KEEP_PLACEMENT/TARGET/VALUE also says what a `keep site` needs (was df3b4580)
  // RM9.15: W_KEEP_VIOLATED suffix (was 7ea57d2b).
  // INT-2: RM9.631 changes the W_STAIR_NO_VOID fix in validate. RM9.15 changes the W_KEEP_VIOLATED suffix.
  // Restoring the suffix gives ab12d89b, the fix gives 1a4d91e0, and both give 7ea57d2b.
  // RM9.347: bed-head warning added (was 7ea57d2b).
  // RM9.718 (was 079b614d). W_HABITABLE_NO_WINDOW hint and JSON fix only.
  // RM9.909 (was a0ba690a). W_BOUNDARY_NO_WALL measures to end-wall faces.
  // RM9.905 (was 06d33ca8): W_HABITABLE_NO_WINDOW hint and JSON fix only.
  ["widen-after", "1c2b5ec4d06028c9475cd91e548f4096caaea9bac672f448d391e37f9ba61de1"], // RM9.551: the catalogued fix of W_BOUNDARY_NO_WALL, which `validate --json` carries, says to extend a wall that ends at the gap (was e8f823aa). round 2: the `skipped` reasons, and the hint lists them // AF7 (RM-D69): only added related notes (was 510134f7, AF7_MAIN); RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was e08ae400). RM9.631: catalogue fix of W_STAIR_NO_VOID (was 7ea57d2b)
  // RM9.347: bed-head warning added (was 56eacd44).
  // RM9.718 (was c9d28538). W_HABITABLE_NO_WINDOW hint and JSON fix only.
  // RM9.905 (was 29643d7b). W_HABITABLE_NO_WINDOW hint only.
  ["widen-before", "713c797475d85d1f7723b8d6c774bc3f7686f5de1dec8450efe8fbbac712d870"], // RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was a4620b68). RM9.631: catalogue fix of W_STAIR_NO_VOID (was 56eacd44)
];

/** AF7 (RM-D69): `main`'s K3 digest of each row AF7 re-measured; `k3DigestOf` with AF7's related
 *  notes taken out of every part gives it back. */
const AF7_MAIN: [string, string][] = [
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was 55af8ab0).
  ["align-equal", "0663a6512da5b3bc3d4cbb4618cca6bc4b4aeed1fc34b67e0a7607d91ccde337"],
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was e795fbb0).
  ["grid50-cx", "599ec17d77f75c06b4057b4d84fbc15fecf8f43be7e4d15a6c70e7605f296474"],
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was 90cc05d6).
  ["instance", "9f2625018bd11bf50a7076e7b1041705b3184684f1f45fa18c4cd6d0ded714ce"],
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was 526c3f4a).
  ["min-clear-joins", "274744cff7735734525f89cae08eb0af75c7c83b482f368e992d3e00f1ab34c0"], // overlap warning quotes the net stamp (was 668999c1); SR7.71a: catalogue Fix text for W_ANNOTATION_OVERLAP reworded; lint verdicts unchanged (was b3c96b56); SR7.71c: the same Fix text gives the remedies for a number over the outdoor name (alone or with the area figure) and over the area figure alone apart; lint verdicts unchanged (was f50e0565); RM9.568: catalogue Fix text only; lint verdicts unchanged (was beca1b60)
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was 6e792240).
  ["min-clear-lining300", "ee275e9252c29f75a8b22e573ddec6a4ee9d3235cc52e4173332ec2f6007bd26"],
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was 4db5ed0e).
  ["min-clear-nib100", "0062a1a3b19ccd3e78f82b115ca47e463184e3e596143fe04b60bcd482f56cbe"],
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was a27d860c).
  ["min-clear-thick2face", "9c5235b0a5667c6c9a7849b6bb0894ae997ef3104e29ac5073605f3672c19382"],
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was a27d860c).
  ["min-clear-thick2full", "9c5235b0a5667c6c9a7849b6bb0894ae997ef3104e29ac5073605f3672c19382"],
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was 9a2208ab).
  ["min-clear-thick4b", "7d171e518add5d12fd720603c3f8f2eac247e460cbdb0c0c9261e496a040891a"],
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was 08450960).
  ["offset-fixed", "9001c0e81bdca0ff002bce7bd638fd70ff74aa2900a5ec12fb2dbe406d765f67"],
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was 1a2d6ca6).
  // RM9.718 (was c2e3e82c). W_HABITABLE_NO_WINDOW hint and JSON fix only.
  // RM9.905 (was d6cebdd6). W_HABITABLE_NO_WINDOW hint only.
  ["on-axis", "f7421fea7e07f6bbb730cda16ff79b33e67ab3659396803798d52d0d24808ff6"],
  ["refused", "af0204c4528cc834b8eebbc41a35ba6eff8ea3ce5462ed3f43045f2ae3df9ff3"], // RM9.9: the catalogued fix of E_KEEP_PLACEMENT/TARGET/VALUE also says what a `keep site` needs (was 99ea1ef2)
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was e0aeced7).
  // INT-2: RM9.631 changes the W_STAIR_NO_VOID fix in validate. RM9.15 changes the W_KEEP_VIOLATED suffix.
  // Restoring the suffix gives a4ed4751, the fix gives 061494ce, and both give e0aeced7.
  // RM9.347: bed-head warning added (was e0aeced7).
  // RM9.718 (was acb3ad03). W_HABITABLE_NO_WINDOW hint and JSON fix only.
  // RM9.909 (was 387dcd85). W_BOUNDARY_NO_WALL measures to end-wall faces.
  // RM9.905 (was 42f1dbc5): W_HABITABLE_NO_WINDOW hint and JSON fix only.
  ["widen-after", "5b8d50d495aa4bd76ce2cb35d233f104d33fdf499763a5d39c1b725487d84d36"], // RM9.551: the catalogued fix of W_BOUNDARY_NO_WALL, which `validate --json` carries, says to extend a wall that ends at the gap (was 823939ef). RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 510134f7). RM9.631: catalogue fix of W_STAIR_NO_VOID (was e0aeced7)
];

suite("keep · K3, the keep rows: a digest table over the corpus", () => {
  it("pins every corpus plan", () => {
    expect(K3_DIGESTS.map(([n]) => n)).toEqual(keepCorpus().map(([n]) => n));
  });
  it("AF7: each re-measured row moved by its added related notes alone (strip==old)", () => {
    const rows: ByteRow[] = [];
    for (const [name, digest] of AF7_MAIN) {
      const src = keepCorpus().find(([n]) => n === name)![1];
      rows.push([name, digest, k3DigestOf(name, src, true)]);
    }
    expectByteRows(rows);
  });
  for (const [name, digest] of K3_DIGESTS) {
    it(name, () => {
      const src = keepCorpus().find(([n]) => n === name)![1];
      expect(k3DigestOf(name, src)).toBe(digest);
    });
  }
});

/**
 * K3's second table (PS4.3b): the keep rows of the surfaces PS4.3b added — `depends.keeps` (top
 * level and per storey) and `impact`'s `keeps` (against itself, and with the first top-level
 * numeric `let` raised by 100) — over the same corpus (`k3bDigestOf`, `test/helpers/keep-harness.ts`).
 * Pinned in its own table, after the first held unchanged, so PS4.3a's 23 rows above prove
 * PS4.3b moved none of them. The refused plans share one digest: they resolve to no keeps, so
 * every surface reads `null`.
 */
const K3B_DIGESTS: [string, string][] = [
  ["align-equal", "3af24fabb9d0d5167331571be762e14fbcdffcc74104507aa6b62ebf8d53506c"],
  ["grid50-cx", "85034ad8ae82c46c4eae587ae135f6830823b388c9fceb60d935b75c87f584cf"],
  ["instance", "22935e9be5ac4a9d4785a80f421277979bf93b521597ceb5f0e97b3806cefc0c"],
  ["loops", "58b0d7b2813ad9b72c46405c865c806f99a5c9ea98476cfb96769de16ea64439"], // round 1: constrains read the `for`/`if` conditions (N), so `equal width b1 b2` in `if N > 2` is no longer locked; impact rows carry occurrence and span
  ["min-clear-arcbbox", "1f0a9d44252157bb56a1a7f07675300b157c8e0034033b9772baa0990db2e58d"],
  ["min-clear-derived", "f9ca9ac60336002600ec88e4e3ed61dfc38286d6a9122c8b519c9ba77602997e"],
  ["min-clear-joins", "e3017205ecef37293eca7ab1b5dfe5ecd0480298291ba67d1afd5472b94f87a5"],
  ["min-clear-lining300", "58109f9749f73fec3f9de2df2145657ad646d9efef85a87fd4a853a532790c60"],
  ["min-clear-nib100", "58109f9749f73fec3f9de2df2145657ad646d9efef85a87fd4a853a532790c60"],
  ["min-clear-t45", "f100132436d2c4e3482ec3b32cedb2f7865aff54835d4f696df31d9190529355"],
  ["min-clear-thick2face", "891a16d17fd9f8bddf98dd335724298e07f57cc7b922adfb0031bcc439f9e25e"],
  ["min-clear-thick2full", "891a16d17fd9f8bddf98dd335724298e07f57cc7b922adfb0031bcc439f9e25e"],
  ["min-clear-thick4b", "066b437596134a16bdc45200d2fa559b2d17ba39dd290075080fa92376740697"],
  ["min-clear", "0dbbc038ab51b67e1dddc621440cd5135d9538b587b16c0027f0fbaadd987ebc"], // round 1: a hard keep implied by a weaker one is redundant_by_weaker
  ["offset-fixed", "d2e7edcb0b2df02d961a60d144c2f2a96b77deda5dc07b7ca3a452ed16a8d363"], // round 1: a one-lattice-unit (0.001 mm) gap is claimed neither way, so the 0.001 conflict is gone
  ["on-axis", "745d0acf5bb1fafa3094d7c751297b287ab77fd79832c4aa27f4b1ba7806ba53"], // round 1: implied through a weaker keep: by_weaker, redundant_by_weaker
  ["paper", "443c56121dd80b06026c1e2772f016664efe1ee818c58e5687587f7f5a0248e0"],
  ["refused-limit", "eb53f56c39e1cd5c4d2c64fc65520f87336421f4a1ff29dd3ae7129185ec44f5"],
  ["refused-placement", "eb53f56c39e1cd5c4d2c64fc65520f87336421f4a1ff29dd3ae7129185ec44f5"],
  ["refused", "eb53f56c39e1cd5c4d2c64fc65520f87336421f4a1ff29dd3ae7129185ec44f5"],
  ["single-storey-stacked", "eb53f56c39e1cd5c4d2c64fc65520f87336421f4a1ff29dd3ae7129185ec44f5"],
  ["widen-after", "3e59ba4f517a85c7c6565fb3827873e56ff1c506fad931301e5a8d0f83f7990a"], // round 1: impact rows carry occurrence and span
  ["widen-before", "87319d4750cd8c1bc95f3c6502150c81c5a864d2783692f1255d874dc7fec2b8"], // round 1: impact rows carry occurrence and span
];

suite("keep · K3b, the keep rows PS4.3b added: depends.keeps and impact's keeps", () => {
  it("pins every corpus plan", () => {
    expect(K3B_DIGESTS.map(([n]) => n)).toEqual(keepCorpus().map(([n]) => n));
  });
  for (const [name, digest] of K3B_DIGESTS) {
    it(name, () => {
      const src = keepCorpus().find(([n]) => n === name)![1];
      expect(k3bDigestOf(src)).toBe(digest);
    });
  }
});
