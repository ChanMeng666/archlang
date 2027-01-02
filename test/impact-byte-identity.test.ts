/** Automatic id reporting preserves impact bytes across unchanged ids. */
import { expect, it } from "vitest";
import { impactDigest, legacyDigest } from "./helpers/impact-digest.js";

// Every example and fixture on main 767fbbb058, measured before changing src/.
// Includes a width edit in the parametric row. The new field must be entirely absent.
// biome-ignore format: keep each digest row on one line for the secret scanner.
const BASELINE: [string, string][] = [
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  ["examples/accessible.arch", "a544941de33d759de8d77db49224ee2fa8ca69bf5e111886d949d9debfb1bc78"],

  ["examples/aquarium.arch", "be728a802baa42e641f69c9b0931bae2fc13dd9a5d00c2c474daeeace182fccb"],

  ["examples/attached.arch", "8319cfb4b9ef0413bcf1ce6959cf08baa7b856fcb04d50ee30da45c29e124750"],

  ["examples/bungalow.arch", "4698ce79f1609feb126cd7252bd6523c4a026509089b0da34a54458f83973afc"],

  ["examples/classroom-block.arch", "52a0fa5a2acab86e9d6ff0b145c815b433449794e3a3f6000ed22245e99983f3"], // RM9.510: a free wall end stops on its last point (was 5906b859).

  ["examples/clinic.arch", "4c7772042f276e43498608c48b4ad89db30b7117be81bdce2203eb3f4df5e5ee"],

  ["examples/corner-cafe.arch", "8336ad725b43cc41a2e188cee01a728c9faa1159020944fc8bce5597d6dae640"],

  ["examples/courtyard-family.arch", "2f58be9d3a52d32ba9d7f101f2312c3210d33c87d56cbfe641c83522bec38e32"],

  ["examples/courtyard-house.arch", "a02a4022e8014c4cac7dd57b6ea16202139d7c94520342600c75d7b99931085d"],

  ["examples/furnished-flat.arch", "5b00b1c781d3a27a886f2c6c00fdd801a626cc68edecad4c93ee9fda1e7e9149"],

  ["examples/gallery-l.arch", "bf64cf6075daeeb2fe445756d344151fb8ec5576a4f6cbc214074e9841876c6f"],

  ["examples/garden-house.arch", "3b4d50cb5ed668e18535543288bd697b1b56d95ec959a5596d5099d175416079"],

  ["examples/garden-loft.arch", "199d39d69d10110383d61291a0cb14298272ce88652c558fad5cd5b2d6d7afe9"],

  ["examples/hexagon-pavilion.arch", "74bf3266b4afd64e80d68a2ec867432daf618837593050f3725a653cf69746e4"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 8c10fc22). RM9.510: a free wall end stops on its last point (was 74bf3266).

  // RM9.936 (RM-D487, was 954cc447): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 2ce11b56).
  ["examples/hillside-villa.arch", "55f4f2223597d2f71b519de04911a22f2b4f96d47398ec52cccd46a8fb29b488"],

  ["examples/imports.arch", "b27dcf11554b8365b27e9637cce4a34bcb44179c411516a023c989e3108198ce"],

  ["examples/knob-flat.arch", "88460bb3d9ceb3cd63d15feb8febd528de532bda468cfbc822faeba81c50bc06"],

  ["examples/laneway-house.arch", "3d9a4024ebdcaa9554432116344d78d460d760511cd7480aa984ed9bb531126f"],

  ["examples/lib/doors.arch", "cd4eefde52b6bc1405818ae860a4683ed69c65beef9c6700d77d8d654780c5b2"],

  ["examples/lib/fixtures.arch", "cd4eefde52b6bc1405818ae860a4683ed69c65beef9c6700d77d8d654780c5b2"],

  ["examples/lib/furniture.arch", "cd4eefde52b6bc1405818ae860a4683ed69c65beef9c6700d77d8d654780c5b2"],

  ["examples/library.arch", "2ba63330c0e37c40939f9588ad58d4daa37e66eaa36742ab06fbe54ed14cc310"],

  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was b824eb41).
  ["examples/materials.arch", "4d2c2cacb555c001aab0dc090f28509f9a1a2465c225b2719420bbc810b2abe5"],

  ["examples/museum-wing.arch", "f352fedb1fe7e0be52bea020b24496d03bfc3cc5c0953f8e59e72e959e84528e"],

  ["examples/museum-wings.arch", "35ae34892ee37119fdb5063fe563d3dd2cb5d79d1a2b7b7a6c372c47b5af8134"],

  ["examples/museum.arch", "2433f0c3b6bad0f67c96af9d52f3d21eec38a5f022c5210f7c5e72470c42ce59"],

  ["examples/one-room.arch", "40766c200b2e608462cb7f0c29abe8d2deb98aefb2178096f9ecf47180399b23"],

  ["examples/parametric.arch", "5d1468f582cb32f2a8547a0c9232ffddac5755db948fe6b4d2fff1612d1dc0df"],

  ["examples/practice-office.arch", "0a58cc74b342a1a9c1725e8573ccbd68378c1f887d0305a8a9f0efe86d7f9aaf"],

  ["examples/relational.arch", "a2fe448d3ea9a409db59640ccac1552c29b798ff3a61e656ede13cdbbcd17218"],

  ["examples/remodel.arch", "57b651e1e89d67da12a82fa3de8d511a18f9f6a25cb49189ba93581599ea7003"],

  ["examples/sheet-notes.arch", "6d740e406448836f9efc769729046087549760a8067cf1727887600f51ebfc14"],

  ["examples/showcase/cafe-bakery.arch", "539ce14b7621348b8e67a473aa8041f46133f56a67076a2ebbf5bfd9b2bcfc15"],

  ["examples/showcase/city-apartment.arch", "510ca73ef2a058ad1bd41e2c5cf0fe68417aede32da316b568a0e3625a7152ab"],

  ["examples/showcase/courtyard-home.arch", "6e25401bd4b915e8a9cfc6732bac9a327b23125784a42d19ca542c30980400dc"],

  ["examples/showcase/drafting-sheets.arch", "d31ef472173b01ab47f8f5d1062360aa5e1a929e28c70056be52d6ce47a186ed"],

  ["examples/showcase/drafting-sheets.blueprint.arch", "d31ef472173b01ab47f8f5d1062360aa5e1a929e28c70056be52d6ce47a186ed"],

  ["examples/showcase/drafting-sheets.dark.arch", "d31ef472173b01ab47f8f5d1062360aa5e1a929e28c70056be52d6ce47a186ed"],

  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was f94fc121).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 6d8cf3ca).
  ["examples/showcase/drafting-sheets.materials.arch", "3d4c02ad2563e461b07b62bbc85432c991415b6539016f2810a46610f3d58a28"],

  ["examples/showcase/drafting-sheets.mono.arch", "d31ef472173b01ab47f8f5d1062360aa5e1a929e28c70056be52d6ce47a186ed"],

  ["examples/showcase/drafting-sheets.presentation.arch", "d31ef472173b01ab47f8f5d1062360aa5e1a929e28c70056be52d6ce47a186ed"],

  ["examples/showcase/drafting-sheets.rendered.arch", "d31ef472173b01ab47f8f5d1062360aa5e1a929e28c70056be52d6ce47a186ed"],

  ["examples/showcase/drafting-sheets.theme-from.arch", "d31ef472173b01ab47f8f5d1062360aa5e1a929e28c70056be52d6ce47a186ed"],

  ["examples/showcase/drafting-sheets.theme-override.arch", "d31ef472173b01ab47f8f5d1062360aa5e1a929e28c70056be52d6ce47a186ed"],

  ["examples/showcase/ferry-terminal.arch", "90b46a616723a966e076bab81ce18e66b55334705b2dd7a8de98f765c400f18a"],

  ["examples/showcase/first-room.arch", "0ac213cd9f5db2d991ee77289fb18f38bb1635523e51133e84667985f8853eed"],

  ["examples/showcase/garden-cottage.arch", "b680445d5539349fb55e0e4bce6f27b5fb02aed06d4ce60a73cf463b1c526139"],

  ["examples/showcase/garden-courtyard.arch", "a276a57c4f4fe0e63b9bd150f78b760a6b0fb928e325e16dac420e60c337b000"],

  ["examples/showcase/health-centre.arch", "08e7ec04002a2a44a724e90e2327c48ed6cf54951586c651b3562645d705531e"],

  // RM9.651: the 4.225 m² net floor rounds to 4.23 and the printed rows add to 90.76 (was b7ee4e5f).
  ["examples/showcase/kit-of-parts.arch", "a62d14d73f525f97f8dc9b536ff4f123937c60559db3fd37a22a6196ae1fa874"],

  // RM9.651: the 4.225 m² net floor rounds to 4.23 and the printed rows add to 90.76 (was b7ee4e5f).
  ["examples/showcase/kit-of-parts.inline.arch", "a62d14d73f525f97f8dc9b536ff4f123937c60559db3fd37a22a6196ae1fa874"],

  ["examples/showcase/lib/bathrooms.arch", "cd4eefde52b6bc1405818ae860a4683ed69c65beef9c6700d77d8d654780c5b2"],

  ["examples/showcase/lib/furniture-sets.arch", "cd4eefde52b6bc1405818ae860a4683ed69c65beef9c6700d77d8d654780c5b2"],

  ["examples/showcase/lib/kitchens.arch", "cd4eefde52b6bc1405818ae860a4683ed69c65beef9c6700d77d8d654780c5b2"],

  ["examples/showcase/library-pavilion.arch", "953eb09126a09bcedcaf5e2bae529cf803d4b6e1d6182f5dc4a3519ede082c47"],

  ["examples/showcase/renovation.arch", "5340a558e0f1a13e46fffbd6ffff2b7ee26b06784c300c7db143872051a451ad"],

  ["examples/showcase/riverside-house.arch", "ddd805c8de11711b3bfbe05fdccf2e72adc95e63cce2a8c25450ba941e1a1fef"],

  ["examples/showcase/row-houses.arch", "548b38fc76c1ea84f885e2590349d1bf026e7d104d57cb6725b06a3dbdfc3874"],

  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was b7dfb037).
  ["examples/showcase/studio-office.arch", "34f0749dddd24ead5708e7452b8c8283367ad15ebe1b2542d73217f10771823a"],

  ["examples/studio.arch", "56629d47091469e8f2bd1d63de3b512e9f02a2ea02a7024b554bec388b574cb1"],

  ["examples/terrace-row.arch", "6f70fbef7fb26300edc0f1412636189b3937c01a3b2acfe99a300282c9537ed2"],

  ["examples/themed.arch", "a6abeaae73c370700bb7c3f92d065d4123b7f5c8f252afd2e9c74cb94e0e4f7e"],

  ["examples/tiny-house.arch", "1bad5b71c13faf43323a2867b0d386123587910e7330deb0cb3a65bd6a17434f"],

  ["examples/townhouse.arch", "c04f07e01fffa828355c4b6679a0c808f0936c1a355d2dc613c73de02037df56"],

  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was d897b3da).
  ["examples/transit-hall.arch", "948969aaf4e1ea4c1952138cc2559a5e202dce39ab205aea113a668e89c205ef"],

  ["examples/turning-stair.arch", "81d65bbac193aaa5e74c3afe8397b5838e2442f74e4455c34d5bdffa5d320fcd"],

  ["examples/two-bed.arch", "2abf70c0bb3d6f82b8df45b1b9d21028358213c044806806b24d794b9c4aca5b"],

  ["examples/two-storey.arch", "eda57809e531f3292683b0323ffc975ba77d802d52bb41d805ba407c61fb641e"],

  ["test/fixtures/axes-grid.arch", "1626eb58f325f38389f0d0b8a0b36305c00e9328b3fcbfa8b2788807ddd6905d"],

  ["test/fixtures/chain30.arch", "3373f25c72186b71474811277990f99e50a352791054fb556cfa8f386188c760"],

  ["test/fixtures/corner-window/corner-window.arch", "9821248b16418a2b7e373d5718892aa2e6b974ebe884f9ad1e270d2623a4bace"],

  ["test/fixtures/dense-bays.arch", "d41410ef7e67a0665a3e721c4161edf455f697b3a7a3ebd0cacf64fec2760e1d"],

  ["test/fixtures/dense-office.arch", "52cb5febb25f996d6d416dcbf1a84b09b7959aa9c140925999600c15c1acdf50"],

  ["test/fixtures/diff-a.arch", "c9e2277a88cf53dd278cf338c29e46ee42695c25df751f5099946cf5b940bd63"],

  ["test/fixtures/diff-b.arch", "80cbac802a55e6ded1509a8383170495282d3221956168dd18a12b2e84286728"],

  ["test/fixtures/diff-circ-a.arch", "3412a47f53f779ca62ea0d6acffd596c66bdb2bd3539fb6536b0d94bc2593187"],

  ["test/fixtures/diff-circ-b.arch", "3412a47f53f779ca62ea0d6acffd596c66bdb2bd3539fb6536b0d94bc2593187"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was 0cdfb409).
  ["test/fixtures/gaps/gaps.arch", "a95d285b2070ae1d1041e120b278b831376a1faa9bad71e93705a4d239e4f790"],

  ["test/fixtures/lock-before.arch", "680e2dec09af4987b908afd24f751f7a518a7ebfc7a350d2808ce9f943cbc3a7"],

  ["test/fixtures/lock-partition-moved.arch", "680e2dec09af4987b908afd24f751f7a518a7ebfc7a350d2808ce9f943cbc3a7"],

  ["test/fixtures/lock-window-moved.arch", "680e2dec09af4987b908afd24f751f7a518a7ebfc7a350d2808ce9f943cbc3a7"],

  ["test/fixtures/off-path-bypass.arch", "9225be65cd83a6ab88ad3e8977c87f0795a8d46660990db96bd95a00238bf0bf"],

  ["test/fixtures/roof-planes/entry-canopy.arch", "cd913241cfd44b438dee4cbed41180d07e0efca96fdedf275240ca745f11be8c"],

  ["test/fixtures/roof-planes/gable-room.arch", "e5fdeabb006d1a30caf7cf598828997e299f4dc4844e6edb0d1f81ca786ad052"],

  ["test/fixtures/roof-planes/measured-living-room.arch", "1765a7063341a22d8d01eef033d4adcf33d89b63812baa9d14ff5d9eaf399402"],

  ["test/fixtures/schedule-sheet.arch", "b5e229d8085f8f28bf04cfc956c09c4d3cc174ab4f9a13b218991f3d53074d06"],

  ["test/fixtures/section/marks.arch", "181bd73815c6f58bf226b82d39d6c7c13cbec8ef340b5782c639ff552b587147"],

  ["test/fixtures/shared-grid/shared-grid.arch", "a91e328b186f942daeae008acb5ddbad237cd800cd0c0243b1262f83e86e6df1"],

  ["test/fixtures/sheet-text/sheet-text.arch", "edcbe81f71bd5b7d4acd6074724f78bda2bc80c19f459ed54074d17c7cedea2b"],

  ["test/fixtures/slab-clear/levels.arch", "a85c5b291a5cea2a52863882598ad832171cadb43704e81e807213c0f0689c35"],

  ["test/fixtures/slab-clear/single.arch", "e19368e82963c17a948b4f033491946d0929babf8d7e1c0031a7a604c9bf55bd"],

  ["test/fixtures/star30.arch", "d156e0ff53eab7c8e46515efea1328493bcf8592eb336593bf18a05182069fee"],

  ["test/fixtures/storeys-eaves-overflow.arch", "7370a615b4c2c0397a3c6e985a349aae2d5edceb7d0e85f3c534e1bf44ebc522"], // RM9.438: lint gains W_FURN_CLEARANCE (was 6562ff9b)

  ["test/fixtures/wall-closure/annex-garage.arch", "bc4e1bee085213f0a611a22dc60b257fcc445c4f027b647b45597bc75a87e04b"], // RM9.510: a free wall end stops on its last point (was a3358719).

  ["test/fixtures/wall-closure/annex-porch.arch", "2eb2bee054bc3f7294b4b8e2d8a5d3cc4b31e730f23efef982e7645e4cf2f80b"], // RM9.510: a free wall end stops on its last point (was 59b8ac22).

  ["test/fixtures/wall-closure/not-boundary-wall.arch", "680e2dec09af4987b908afd24f751f7a518a7ebfc7a350d2808ce9f943cbc3a7"],

  ["test/fixtures/wall-closure/not-fence.arch", "680e2dec09af4987b908afd24f751f7a518a7ebfc7a350d2808ce9f943cbc3a7"],

  ["test/fixtures/wall-closure/not-free-standing.arch", "4888283c48a14ea952e64d2093b511d70447fe0f33766fa1f8c329c7c5aac12f"], // RM9.510: a free wall end stops on its last point (was 81d116c0).

  ["test/fixtures/wall-closure/not-garden-wall.arch", "680e2dec09af4987b908afd24f751f7a518a7ebfc7a350d2808ce9f943cbc3a7"],

  ["test/fixtures/wall-closure/not-parapet.arch", "bec515548514a852925d54e9cc1bd1a559a8e471bca2c375032090da2ca0013e"],

  ["test/fixtures/wall-closure/not-roof-terrace.arch", "bec515548514a852925d54e9cc1bd1a559a8e471bca2c375032090da2ca0013e"],

  ["test/fixtures/wall-closure/open-ring.arch", "d0f3769da0a5c98db37ad041bfdd6d93797c98e24777d89749e65cddce0acf13"], // RM9.510: a free wall end stops on its last point (was 9866df25).

  ["test/fixtures/window-kinds/window-kinds.arch", "32dd79fba6fb4c9a96a3d09227414a360e673cc9a0930559c5cdf37b3f2a79b0"],

  ["test/fixtures/zones-levels.arch", "dcb1493e5dc515bd7b14a4b041528f5f3abc7c8839a98c7ef2892f0e3d3eb076"],

  ["test/fixtures/zones-wings.arch", "8d0817ad25c7e2f682517e5a57d04fee0ae14577b17ab3b20790f29b14bc22ac"],
];

it.each(BASELINE)(
  "%s preserves JSON and human impact bytes when no ids change",
  (path, digest) => {
    expect(impactDigest(path)).toBe(digest);
  },
  60_000,
);

// Measured with the same reader on git archive 767fbbb05 src package.json.
// biome-ignore format: keep each digest row on one line for the secret scanner.
const EDITS: [string,string][] = [
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  ["insert", "9d7f7490a77ccdc874c1d5ef79db36c3efb6ca186f4ebfecdbec039d0b40bf83"],

  ["delete", "b93f2eff492b8a82fbfb73c3f398f950ec709f1e7e54f59795b5f347d2d6b4d2"],

  ["swap", "1192ee0bc7ab04538f71ff70642b92e7b22e77af41b42300fd3a15a4afcf8d48"],

  ["loop-pitch", "f1aa02cd874bf67cfd3c25f46ea3c58fccc2b2065d29b7086a719165d5762d7e"],

  ["loop-insert", "1bdac1af683dc91f5a835809d5b0a8700311d7ba15f88c8833f9f2d464e1075b"],

  ["loop-delete-move", "4e34584b55b4a68831ca916001ac99f3ef52d5c26f72238bcd295dbad944edc6"],

  ["component-delete", "b5fa62fcc8164af17754725c7c02861569cfc94c2b23613c91cab4d00ff88375"], // RM9.801 — neither seat call survives to identify the chair.

  ["component-swap", "0020a401cada3e1b3de5c9f0ba3b768dd7c2a809b6347e496376dbbd3aafd156"],

  ["placed", "7418ffcc9703017ff127183e6c1ba321fdf4bd6ead9dcdbc013caabc7d4f443b"],

  ["resize", "d0ff49740e675acb6f4aac6639f7bc919687ede7a1c11b9683b28aca42468445"],
];

it.each(EDITS)("%s preserves the original impact report through furniture pairing", (name, digest) => {
  expect(legacyDigest(name)).toBe(digest);
});
