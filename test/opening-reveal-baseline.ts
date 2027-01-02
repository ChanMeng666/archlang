/**
 * The digest of each corpus plan's Plan JSON and `arch fmt` text (`planJsonFmtDigest`,
 * `test/helpers/plan-json-fmt-digest.ts`), for `test/opening-reveal-byte-identity.test.ts`. A row moves only as
 * `docs/testing.md` § 3 says, its reason in a comment above it ("was" is the digest before).
 *
 * Measured against `src/` at `dc4a7fdf` (`main` without a window's `reveal` and `frame` clauses, RM9.1112), extracted
 * by `git archive`, by that very body. The rows that say RM9.995 were measured again, by the same body, on the batch tree
 * the clauses were merged into, just before that merge: no row moved with it.
 */

/** Digest first: a row keyed by a path reads as a credential to the secret scanner. */
export const PLAN_JSON_FMT: readonly (readonly [digest: string, plan: string])[] = [
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was bec187e3).
  ["f7f7c733d50e9d5b21cb8bbfea945dececfd8c12e31ec12b1885fc4a0562f160", "eval/faults/blocked-doorway.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was a52363b2).
  ["4a3d6102fdcd5c130a04024d8dfb586a476208dd9880b088f5d12128930c5d2e", "eval/faults/combined.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 9ecc5332).
  ["dae5fa11ce5b7b4ddbcf0d91af20c3efca3d025e568517af4571612f8022e7f8", "eval/faults/furniture-through-wall.arch"],
  ["630b3e7b1c1134a5159d243ae25295562982ac6874720cd297382ee18511a33b", "eval/faults/off-wall-door.arch"],
  ["be08b103e63f125e47075aae4117858ee0827ddd0fd87cbe656b3c94c0b99d03", "eval/faults/off-wall-opening.arch"],
  ["adcbe637a0c987ed345d347cc990bec4e86729a8b794933a1107aa63028bbf6f", "eval/faults/off-wall-window.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 4c038066).
  [
    "45bc1d045e5063634bc8f7d48dd78e27d34807184102417161a698bdf19af382",
    "eval/fidelity-plans/capped-wet-room.laundered.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 72690e50).
  [
    "6f0e50c83ae028dcac24cf02bd9e9b499d5bcd9bbce4054e81f068382c09a54f",
    "eval/fidelity-plans/four-bed-cap.laundered.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 793f562f).
  [
    "7450e1ecab9f4f8aec34e0fd917094e311c31f66578af91127fc4e6cf765fd51",
    "eval/fidelity-plans/min-bedroom-flat.faithful.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was b470b42f).
  [
    "6596576dd1fdd8964241d965288dc75e26202441c10abb89a03d038a15b6b8c3",
    "eval/fidelity-plans/min-bedroom-flat.laundered.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 4ac3987c).
  [
    "c43d41f77d11e4cdd02b970f5626c7ef2695cd7540a1f6e6cf0ad630569d16dd",
    "eval/fidelity-plans/over-programmed-flat.laundered.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was c6f2c0f3).
  [
    "1888ac1614fdc906ae138a17bc5af52818716972f2c3657c8ada72b2e761c3d7",
    "eval/fidelity-plans/two-bed-min-area.faithful.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 12b0ac01).
  [
    "3d93692899a87bfad5fe80eb8bbde9e3de04ae9ca488b6151332a5e554579cca",
    "eval/fidelity-plans/two-bed-min-area.laundered.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 2df095fd).
  [
    "0c5c03773f67996f7eba2b43892356020ae27d574354718f910e27c68c428972",
    "eval/fidelity-plans/wide-doorways.faithful.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was ea1ec08a).
  [
    "3b546e8c8b1080fbbf40aa177fa37a2502d5b35f93a81d6acf25e4734613f514",
    "eval/fidelity-plans/wide-doorways.laundered.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 93290503).
  ["daa6f850fc657e7bf00404ba160cbebcadea90d0809d914545a145707c18d9b4", "eval/goldens/accessible-bath.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 9c5631e2).
  ["b52d7c51b988ac7df08216060428424cccd5cefec0737060b2c44de7892ff100", "eval/goldens/accessible-flat.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 70d044e8).
  ["17ba6ba7eca4a7ec47dd40fcc0780c7e52cf42eb4601668ede084fa3801c2080", "eval/goldens/against-wall-bath.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 297fef95).
  ["acac8cf9c65c4f3f3116cdb8e44ca7f72894ce868c663b6f8ad8f3c21466a957", "eval/goldens/anchor-furniture.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 72274649).
  ["a13c0ca01f5499c36c5147fac05279b7e6d70d776f4a985eb54a0816923df9ff", "eval/goldens/attach-openings.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 35a6982e).
  ["6395fdcdc0520aa81692b45cb720c211e7155ece617b229e6a62d91afeb259fa", "eval/goldens/bungalow.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 87905b2d).
  ["dadf1c1b7bee170682ac2a87daf5a5bd663cf5a3e9463a0b9a3781c1a2f336b9", "eval/goldens/compact-studio.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 5d0c7a2d).
  ["746d39402167db0df4119663f41e5f429ae1891fb86eef36b55e11d30a889aa8", "eval/goldens/core-and-shell.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 39a11c59).
  ["f708628a2463674e6ebdb3e0a798a35605ac6dad8dbacdd7797c734511cc0e36", "eval/goldens/dims-auto-cottage.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was c906daa7).
  ["381fdd834ab09541af508b2a7787159a1449fd912ca2684a7c4f557a5ab1d3b3", "eval/goldens/galley-kitchen.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 33ca146f).
  ["175a52aa986c9e8f5dd7d47aa786b7b49e4fa26c8b4704a592ce502f16d21f09", "eval/goldens/l-shaped-flat.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 7f8dba19).
  ["b0d6c0d31ba0e93cc443b71b6801c4bd4ca9dc4b90c095b9f9659911bd6e8a42", "eval/goldens/office.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 4dc17db1).
  ["67e9d4e2503a99f2d230b04a88d104f25b5ae9124434f1a1f632af388f752fae", "eval/goldens/open-plan-loft.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 8764143b).
  ["9d88a8e9831d1cddf279cf6ad9e7b75b3ba7b9b34492624e1f81ed141b41fc42", "eval/goldens/reception-suite.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 240ce869).
  ["23e0461c3e7cef71dbbebe2b51064e7b9ced673143c2fe98942be93cf90ad55b", "eval/goldens/relational-studio.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was d75f67b8).
  ["f64ddfd0185b1c6ba2d3fdbb3f67408ad63c9ebd442c849b6bd3264ad1dd2f6d", "eval/goldens/scripting-units.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was a2c716dd).
  ["6e57f4bd9db90585fa391c3c5d61075be9c0abb972884101f3fa62854f0aa600", "eval/goldens/sized-bedrooms.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 95daf674).
  ["2e5824d66e667f4e340cb2c6201cbb8be56e2fc5de3082d3fbb3d88ec74cfe10", "eval/goldens/sized-kitchen-flat.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 0997186c).
  ["3956d68f61241f5b8a9b73a2666f35f876a71ff5d44f472a5d297a275199af05", "eval/goldens/sized-office-mix.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was abcb88c3).
  ["7818d22e1a3e40fadcc48c6c06ba091cbd898d4ba65eefc6f9d73704e2252856", "eval/goldens/sized-wet-room.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was f97fae4c).
  ["d1c4481ccd6f32ccf1e35fac3adfc56ec15437116ef2aa262dfffa3d3ffbb917", "eval/goldens/strip-attach-clean.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was a5fdb2d6).
  ["b269d4c1b38a66c2335ec8959caa6eaa7e4964f5ac353fa6a0801a7150080071", "eval/goldens/strip-corridor.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 696b1138).
  ["6ddea5210682389bc1655231bc1c105b4ee399bc10356a0df9512be39577701a", "eval/goldens/three-bed-2bath.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 4689ddb7).
  ["5cea76f688514b6017c648a59ddec01b0c1b785f9c713ffdfe42ffa763a9beb4", "eval/goldens/two-bath-flat.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 7e6445c2).
  ["669cc7a7234da8ee96a58f5b8330a397fee518adfffb8a7e5971e53adefe68a5", "eval/goldens/two-bed-hall.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 72f42b0e).
  ["5545ea7330757ff2168487b563a5930be393bb685a3dcecce4cca0f183d852c0", "examples/accessible.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 4faa20a6).
  ["be610e3b63aec46af62c9ac96cfa081bf8f2b3f1796d03db86f9b66901ae881d", "examples/aquarium.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 8d0d3287).
  ["fb4b82fac9e80b0dd563c0e83f16d8d9002584c63d13b2e2301b3c301ae1e27a", "examples/attached.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was b3e4cc19).
  ["9060ccd9c311251ddeda545ba2cce0649423eefb8ce9b444e99c65beb3cc214e", "examples/bungalow.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was cdbced5e).
  ["b2491349894fb6133bc825a17cb94ddf02d51df9bb0d1dc6bc7eaf58d65609a7", "examples/classroom-block.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 75deee91).
  ["8658f4101d883e328e25ca46a213d1a6bfaa4fd003213bda3b9611f04a5688d2", "examples/clinic.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 8f1bd890).
  ["a2327f7ffb975a8e48c51c1733f6a3dfd4643ec7efbc73e70ea45cc7bcf20be0", "examples/corner-cafe.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 1f17b47c).
  ["9128ceadc8e5956eff67b949295a07c0fbbff806c6a863b92524a2473877f124", "examples/courtyard-family.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 33b419f0).
  ["cf193b5a1766e2476479d212b278fa87bf33dea5328d30742744084109bf2eb9", "examples/courtyard-house.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was cacd52ee).
  ["654726f2d1d2a6e961e082c436c78cf0199577c1a5889f3931c040532d1aeedf", "examples/furnished-flat.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was ba438062).
  ["e74bb71ae9965cbb637cc65f0c61705cd4f953283cdd14ec342bf0c3193cd199", "examples/gallery-l.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 0f7e00ab).
  ["8467abd7b7a47e01ae9bb8dc9c05ba74a84e9c60dfb0de26891b18e99e5cb886", "examples/garden-house.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was a109df3e).
  ["75f14161b398dbc03eff50c7b922d0845dde9e86799a0ad36b23508512692fdb", "examples/garden-loft.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 9472a2c7).
  // RM9.1103: this example's sliding door writes `slide right` (was 0a9d45ff).
  ["2986f853cd5d21d3309a500f2a0c74dce261893f4ba49568effe6eb235a08fe8", "examples/hexagon-pavilion.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was a9a20d6d).
  ["3af263ef90fda1f7968e3369062f9500d74555384ffd6bf6d75eb4c3fbb0ebdf", "examples/hillside-villa.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 1bf08719).
  ["27cf811bfb6b7b9df5d80669b897d2f4b20e0f01f54378d65d648b087b906258", "examples/imports.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 8f6d000e).
  ["72eea1fcf5497663e76814a408d627dba0ef9e676943cb2019c54db99f8f9e0c", "examples/knob-flat.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was a371d63e).
  ["7a2a6221b8b137dc26d8075c797d1ad5aa47834e160e950cd0928ed134dfb987", "examples/laneway-house.arch"],
  ["f6af28d15870b540e295e987b663eeee40975a73ab25d97f74a00b2f6e08063d", "examples/lib/doors.arch"],
  ["59857dc10d88f2945a599d0643dfb2d4736076219249c9276800084cf68690cf", "examples/lib/fixtures.arch"],
  ["bc231dc0d0fbcaaf501e03464ec2d3137938b05cea837f0ba7f77e0e1dd13b2c", "examples/lib/furniture.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 10a2f672).
  ["a5c1011f816371bd3dcfe1934cb31650cd82efd810aeaee6130c02f1aa062184", "examples/library.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 1c53df6a).
  ["4eed6a7577d07d61dcceefacd7cbbfbbfd83e8d943a54a48120732123adcf937", "examples/materials.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 89e227ce).
  ["626fc877601fbf57abccadda7746e9ea04a8fe3ec886494b0a0719d4bab9dd48", "examples/museum-wing.arch"],
  ["42615eb5a30d924089723e7b34066c5408ccbe5a040e987061abc24ab31a892c", "examples/museum-wings.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 25f615bd).
  ["586d8c15c1dafe0de967899066d1f7a626fcf5113b3bb823e1f2b2d1031d81eb", "examples/museum.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was c50fc2d5).
  ["939091f9aff17790b7001621cb477aa06fbc9a79033515b74b7f8b093cf65123", "examples/one-room.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 49037660).
  ["8d44ad661896617b2a1d1f2227ea4029b12511829ee504af19866413ac8fc50a", "examples/parametric.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 65958e61).
  ["6027a281d461e74f1a59c078b14f4b557a964e0126608ae174d778ef6d65c52e", "examples/practice-office.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 24720999).
  ["44f83a382de819c10808b02958697836ab636c95cfb856e345ef13fa11ee46cc", "examples/relational.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was b718b637).
  ["e4c90b6ace06553c7a36aafeff9a44440919e205173bb0667cc4c79d547b4a66", "examples/remodel.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was d78e5638).
  ["7b200f8dbae0b5ed46f6c902054d75aecf5838e857490c8a52656bfb944e998a", "examples/sheet-notes.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 40781933).
  ["8307dd73bdb4fd6c46de99614427ea6bcd6865405760c0fc7bced71e65048317", "examples/showcase/cafe-bakery.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 9ed35622).
  ["d5676e28ae4116632497e25089d1a498503a3c23c313059ecf476b68b79cfaec", "examples/showcase/city-apartment.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 717d522f).
  ["240ac4286041f4b5a350f14f8c4058f7e4c8303b3606ad19e8729ded9aa455a3", "examples/showcase/courtyard-home.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 7dd5dee5).
  ["da3645a99f57105a620091f3434cb778d4898c2159a9120f3568e82366693147", "examples/showcase/drafting-sheets.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was c597e800).
  [
    "ab4af45db59e4477f05b8556f70d5752e673d0bf19be943e436c6827bf2e2cf0",
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 6207ee54).
  ["81109ce77c9b0a045e7d0473076fbec23964a2ed201fd3b27d1323c1ac140e2f", "examples/showcase/drafting-sheets.dark.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 896511e7).
  [
    "ca6b17b0cb857d597fe22f7e9b00ce5ff98a19893a93e1e4256dc45bef025744",
    "examples/showcase/drafting-sheets.materials.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 6cc4d37c).
  ["730a1d45cc25bfa768c977052548bfe30d2965fb02f28813338873f691a7c62c", "examples/showcase/drafting-sheets.mono.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was eed43d48).
  [
    "0ce446e46165da8def703c11a88b1c414de69f06e83d2172914c0611b13f9503",
    "examples/showcase/drafting-sheets.presentation.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 314dd723).
  [
    "88da7db32015ab97f4936fc7d935642abc0b77f3dbb8d09383fdc1be4df7f919",
    "examples/showcase/drafting-sheets.rendered.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 7079405b).
  [
    "1af981631755d44cb438acab3e0bd53f965dad13f8d25bdc7e7b9382e320cafb",
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 40e718ed).
  [
    "f6ac1f4ca45e6c1c8c4f71a16dc552005ff6351ca3ee33a1664d7b4e5715b79e",
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 425017b0).
  ["2ae2fd19035960a6240f932d4bef84200194d6c804e20ee2f621d7b3f5a64622", "examples/showcase/ferry-terminal.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 64688cf1).
  ["bf408d4b26a0907e77e8f3c1ce8b1437c8c9e3cb7c382fa76e25e655400f8282", "examples/showcase/first-room.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 9b81d593).
  // RM9.1103: this example's sliding door writes `slide right` (was dafcf7ab).
  ["186a31398644bca078e357faa4dbdf8c1e61cadd430c66fe4392664ce5789ec9", "examples/showcase/garden-cottage.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 461af91d).
  ["020ebb7f9ba2a0ae00a887058cbe3e34160ab6afbea838137a817a071fe9c84f", "examples/showcase/garden-courtyard.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 6d85cd17).
  ["4afdab9bc08f525af89f07d510e21eddc3baf4e43c654491cdb84935cff262a3", "examples/showcase/health-centre.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 7dcd8ddd).
  ["d5831e08519e2f891a253dc2276c3d70f62ad97cd18c195d58f0c656b87cd50d", "examples/showcase/kit-of-parts.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 75e1f23c).
  ["58f9c3f53c35ec4e2e65eb3f129d4b686adba8a500519d7bf0803a0c16478e45", "examples/showcase/kit-of-parts.inline.arch"],
  ["ff229bd80e7b30f125162d61b1d75469d031843635b145ccc9bdb19e5c7b56d6", "examples/showcase/lib/bathrooms.arch"],
  ["1ae3b362c2551b9534412880cc31c1a8ba5f9e4730e4f19d328463ff14290684", "examples/showcase/lib/furniture-sets.arch"],
  ["a5b0145109be6d02839cb4f43e6ba0aec252c07b8219ac43a7b2af5af3421de0", "examples/showcase/lib/kitchens.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was cb24ee2d).
  ["406322461a6932b038630a6ab366a4de57de2a6347743441d9c4d73ef8ca8076", "examples/showcase/library-pavilion.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 8b1b438c).
  ["335d02f62bb4aa71dec97a07141b92612efec624353f9f751fd32f57a0a340be", "examples/showcase/renovation.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 722c3be4).
  ["6f56b30c15e9d87c71dc69f4d95e5f57e9e3c760936c632cfeab674a94d9baf1", "examples/showcase/riverside-house.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 0790b2f8).
  ["caac70848b4819f7ca2dc7cefad62e6021ea00b1c4b86802a5fb54387d31c444", "examples/showcase/row-houses.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was f6860376).
  ["7983c4d97e1dc7a25270b7f5be6834c118140ba55205ba0d32229dc85cd97a90", "examples/showcase/studio-office.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was ac846624).
  ["d235e85071c43230893283b20fccdc1f935236f89c6445ab411d6661b3d65874", "examples/studio.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 4034ac4d).
  ["e2b4ec7df2f4482935e36ae36e12acf7df11138a01bed77ec2d0e32a05c16b21", "examples/terrace-row.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was bd7f5211).
  ["5b5c3931a4e4b57871e3090ef2272b467ed98baf8bae08145f9058394f05fb6e", "examples/themed.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 023aab26).
  ["e28cf89f2962a70e21bf3df451be1f5c3b9bc063a933455f12165fe4d3e42b1d", "examples/tiny-house.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was da716b71).
  ["22e01f9ab16d9e822545d564f73eecc29ddd696fa966eba35e5ee7f3c0c2c990", "examples/townhouse.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 2cbe9fc5).
  ["c13665ff2bb4eda856ccb50c593e7a4ebfd2b84244cdae3fccd64693fb1f003f", "examples/transit-hall.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 7ec8693a).
  ["b9cd4babafdbb1cec6bfa904e1eced3ec1724f790f7c0ed090606fc41dc2c4f5", "examples/turning-stair.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was fbf27589).
  ["c438a1f71ec0987669d0738dd642e6d8c6ea96a2591ffb487c923804877fec22", "examples/two-bed.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 23bb228a).
  ["4bd4d12fe76ad9520f99a2fe77e663deafab272575188fd42ea70305a2d6ae83", "examples/two-storey.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 0ac0ab60).
  ["0cbb0969d689e4a3329ca8ff3c4deaf4dfffcaa472a4c691cf48d34e6d8b3308", "test/fixtures/axes-grid.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was df4aa8ae).
  ["4d28e1428ca122eb7ecc25e1f7b8fdc3e82a881c9f4e66bd5762db752e6aa3b3", "test/fixtures/chain30.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was a7736ee8).
  [
    "80607815eef0a461afb58f0357f64ca72cd8dcf209bbe006ef9521c28071a7fe",
    "test/fixtures/corner-window/corner-window.arch",
  ],
  ["c462b3bb4cbd94000b505e0319902302f763ae43c9febaf843ca99fc55102805", "test/fixtures/dense-bays.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was b71e302a).
  ["e7bbdcdbb96f5117d56b743205b48cfc995afabb1e38be1c7a389712b16b83bb", "test/fixtures/dense-office.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 51f72ccc).
  ["b50316121e36434ec78c6038683c46543050a253412e4209c4d237807719bf84", "test/fixtures/diff-a.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was d99a1449).
  ["d1e4227a953b6f3c271a828fe8b80bf68fe31c161e71291f28f59d28cc67fbdc", "test/fixtures/diff-b.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 1b50cbd8).
  ["109b3c021bb25fb853b94e4fae3c7258f003641ab37d668cd09fca6070e71339", "test/fixtures/diff-circ-a.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was f8402b1b).
  ["6d040a0b0a86bb391264325df6ed93afe36ec60fb124cb901897f92f2817221a", "test/fixtures/diff-circ-b.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was ad7a7134).
  ["c6e7beca5abd4a94cff361775331e72573380c88c8ff964add35f08baaa60bc8", "test/fixtures/gaps/gaps.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 21461d0d).
  ["584bbdb245a1885d007a2cf9d01b77a661b965d769b9c295a4b16686014b3360", "test/fixtures/lock-before.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 6a041859).
  ["e5bcf94dc1fe4d32f6a0c490533382f007695422e4beb72b743285e6fff9fd77", "test/fixtures/lock-partition-moved.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 7d319c57).
  ["af0a1b6f6cb2ac4a1e36ea47bcd45bce40a50abc6e4829974858919da8f7a474", "test/fixtures/lock-window-moved.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 2b61a0c4).
  ["ea02ebb22dc2b9b67551ca88bac8bbd1718bb078519f837a57eba5bf01c998da", "test/fixtures/off-path-bypass.arch"],
  ["4a95d70025ff7e9d4e8ff719d58fbe9feeac843fb741317f38bde0472e4f92c0", "test/fixtures/roof-planes/entry-canopy.arch"],
  ["7e6418d6651a811c8d64071e76c7f587a705da659556cb14cb7543e92a63bbe3", "test/fixtures/roof-planes/gable-room.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 023e8874).
  [
    "1063235a225ed78448ded2397b5db47d61baf1cd2d3ccd4bb8bb2415ed653867",
    "test/fixtures/roof-planes/measured-living-room.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 1ce3ecd7).
  ["fbd33b6776b33fa89070689858df08606eb123787356489beb7f5b40395802ed", "test/fixtures/schedule-sheet.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was f5e5042a).
  ["0bd7de0f5bb6af67abc833bdaf606fa99a827c4a9ca47061066a6a36e2fdb069", "test/fixtures/section/marks.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 41d3c331).
  ["b2a151256bbd207f7d9921aa7a3258effe8a6f6407137bf2b7a9380f570cbaac", "test/fixtures/shared-grid/shared-grid.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was b2bedc29).
  ["d4a7346bcbd26e08bad4ddf5955aa2126b96e8f1b55b44e52ff6d7feff2d10f0", "test/fixtures/sheet-text/sheet-text.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 3e8e8a2a).
  ["663f1a381270297f166ef41672386160e715079da0bc9c644fec076559813e94", "test/fixtures/slab-clear/levels.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 39b78c7a).
  ["68b29305561f0c11d0a2172c64547da1c44e5f8035be620a05377cea5822e049", "test/fixtures/slab-clear/single.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was ee1501bc).
  ["24d750ef0ae6a63e74cc69219dd2016ebf0cdd4c7982dda0cb53cf0a96c284c1", "test/fixtures/star30.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was bf87024c).
  ["1273440d085e08c12e0b47d58ad8429534a2bd2861f15a99fd81bd5fd89439bb", "test/fixtures/storeys-eaves-overflow.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 137c8ebd).
  ["87ffe121cad6486b627d7917a741b983ca102fd8ba549c36042d46c1dbeca396", "test/fixtures/wall-closure/annex-garage.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 67194579).
  ["26b18bb602ccfee2bb18bfd25ef25b7d131240c8da2d748506ee873327567bf2", "test/fixtures/wall-closure/annex-porch.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was d8fde131).
  [
    "d54f5051b62ff06947e1b974f3ed28568725b89c8d5b24e365041536c4f264a1",
    "test/fixtures/wall-closure/not-boundary-wall.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was db8ccc4c).
  ["4067902271948bdec44973c6edf7541486d3f603eeda40cae7b2fc02d198d74d", "test/fixtures/wall-closure/not-fence.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was c82799a8).
  [
    "debb55c06e777a337d99a8e7c14868ed12af150d1ce193a08f38b30bb07ea661",
    "test/fixtures/wall-closure/not-free-standing.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 9163887e).
  [
    "4f59132b163ad09b1c2398bc15cb05cd0d4bd08c5f5f789b5eb4822d0f0e879c",
    "test/fixtures/wall-closure/not-garden-wall.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was dd24fd64).
  ["d0098faa5b39164de4d999d445d6e9b430184a1c4ba2a44970c6a56bca9e1354", "test/fixtures/wall-closure/not-parapet.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 9e3f8845).
  [
    "6ce18463c681d811d404ae09b660b6d456dc81078db7671cee468c2f7ba0c865",
    "test/fixtures/wall-closure/not-roof-terrace.arch",
  ],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 838f4d32).
  ["4277d875f3c234b8b41f1f3587c13a09161084223ae112dbf7605646c4f07247", "test/fixtures/wall-closure/open-ring.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 4652b988).
  ["497d99dc218e27c90ce14a6d6ebc26a22482f7f452cb5a89e404baa70cb5f89c", "test/fixtures/window-kinds/window-kinds.arch"],
  ["5b94b9359ac693cc78e5da61d5534dd50e12edb060967a23b6e52e8704a20f1b", "test/fixtures/zones-levels.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 359f9f02).
  ["517d521d884c17d9ccdd39195abe9060852145004ccca563b292fbf17b371f49", "test/fixtures/zones-wings.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 8d0d3287).
  ["fb4b82fac9e80b0dd563c0e83f16d8d9002584c63d13b2e2301b3c301ae1e27a", "test/recovery-corpus/attached.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was dc7534cb).
  ["21380e25a8be4a5318139dcd88a5f4d32cce546902b86573071c62654fe57b95", "test/recovery-corpus/clinic.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 38f09203).
  ["e001ac646cfe568c5344d6f04e05b5d08104a846cf6bc2deb9b38c6bb34d4df0", "test/recovery-corpus/materials.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 7780fc0f).
  ["8083be59c6a030d3fb4900cc3dfefb3441adf87985820ce1d594206373874f3b", "test/recovery-corpus/parametric.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was ca799951).
  ["f25b33860f295ab21139d9a7fd8244d41ff30edd9639fc1c09968cb2853f71c3", "test/recovery-corpus/studio.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 82605e42).
  ["4e31a6ec55d6d15a38a7af400738cd065042b99d630f3f602d5653c7166f00d0", "test/recovery-corpus/terrace-row.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was e1b46eab).
  ["5cf2d4eff2223be6dbf85bdfd69f9008410076f460fc10faa90b4070fd54b29a", "test/recovery-corpus/themed.arch"],
  // RM9.995: Plan JSON marks what the plan did not write, and keeps `on` and `circle` (was 3f6dcb73).
  ["c9058ce880c326432b29e89808f3178a994f358033540919bac1a232d6af01c5", "test/recovery-corpus/two-storey.arch"],
];
