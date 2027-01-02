/**
 * What every corpus plan was written back as (`writtenBackDigest`: Plan JSON and `fmt`) before `furniture <kind> back …`
 * existed, then every output (`everyOutputDigest`) of the programs of `test/tables/back-line-names.ts`. The drawing,
 * `describe()`, `lint()` and the diagnostics of the same corpus are the rows of `test/corpus-digests/whole.ts`, which the form left alone.
 *
 * Measured on a clean checkout of `main` at f8fcc5f40, which has no such form. 145 rows are not what they were at the
 * first measurement (1a4a1ba2): `main` has since added fields to Plan JSON.
 */
export const BEFORE_BACK_LINE: readonly (readonly [digest: string, row: string])[] = [
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  ["811c1deb299802dc134f64b5131dbacdf2d7137426584be25bb2962c2ea7e2f2", "examples/accessible.arch"],

  ["f52b49b736dd7f6400f399b9fe2544b6f4958454120d7e43c2ddbdb98bbb9786", "examples/aquarium.arch"],

  ["90b489991a467316e93bc3ac336e4dea8295b800ee9f8482f5ea4adde44cae01", "examples/attached.arch"],

  ["5256a9fd134f33ef9b592aafae2692ab40701adbf11477458e113b233a9343d9", "examples/bungalow.arch"],

  ["2da3b27a3304522b457b5463f92aedcffc23c884f4c2bcd2930c728c9750382e", "examples/classroom-block.arch"],

  ["6072133a9c50d2eb15de510a757700cdf2fd32c079d84ce00757695d4e3d4d4c", "examples/clinic.arch"],

  ["0b0b6d0224d945744b96e72cc9d07c31514a3f44e787ceac8cc48dbdb50c5370", "examples/corner-cafe.arch"],

  ["2d831d8795a670905e7de8134da85876b0cc23f4bf0981032d37b233c2ea6cbd", "examples/courtyard-family.arch"],

  ["006133d96bda8d4659a6e8d20d17ee42ec1bc7728eb5e202616536b26d79f9f9", "examples/courtyard-house.arch"],

  ["011476cf27846d30b6133ffb4fb21624dd7d8e545e9ed1cd8be70c55c71c1c90", "examples/furnished-flat.arch"],

  ["1acb7bdcf2842690842e6463f7b356a1728e619912627f5d4ba14294b285a336", "examples/gallery-l.arch"],

  ["1b2c4961255e2632d6df23c3ef60480086e885799a1cdc56c133fe7f1174e06f", "examples/garden-house.arch"],

  ["59cccad07ff36a23c651a6930dd4e83a0a768004d30f1ba224c69e22addba490", "examples/garden-loft.arch"],

  // RM9.1103: this example's sliding door writes `slide right` (was f3b7e831).
  ["1d505ee1f6f8fb5f97b3d27dc3ef0214123c68620ef01786d69796b4d8d04f11", "examples/hexagon-pavilion.arch"],

  ["d1582061389d4c8a3415a42004b5df0ca983a8d8466b9c46202703cfcfbbf01c", "examples/hillside-villa.arch"],

  ["7d797925b96a5a052f265bbd4835fb18023404a41d5e722b6706ed0e2101e6f6", "examples/imports.arch"],

  ["a444df8075aeaa36de66943f91c9833099491cb29119ffa2d729667e10a6daa5", "examples/knob-flat.arch"],

  ["1082cce84fafc60fd4206429010d8c0c8cdb1348dcf5b2081bfe54e43e9bc68b", "examples/laneway-house.arch"],

  ["78288d2d376f0b311c93984654b7aadc98b89106bf98b61dfe3e4f2a5bf6a26b", "examples/lib/doors.arch"],

  ["465deb47c8e0ae52bcece6e5b7c8514240a5593d62ff82c900de2327f661a6a6", "examples/lib/fixtures.arch"],

  ["6d55c5f01d3d719032dc64101a5c135785c663c9679c030651bd3149636bc9e5", "examples/lib/furniture.arch"],

  ["01118dc5429f29bab1b8358d49da412882cbec9b441ffb4b7b1bcb351e5e0909", "examples/library.arch"],

  ["190d7ff16e342b2957c837fc578ec8ab5dedf9986e03f26098bc10f3c762cfca", "examples/materials.arch"],

  ["63728142410d1adc662ccf9ef0c4841c0eb171c7c7149f9429ff592b25d8392e", "examples/museum-wing.arch"],

  ["3057cba5bf6f7ed57c2e7866fec8e76ae17b5564490c21b8680a4310188b3546", "examples/museum-wings.arch"],

  ["71637beb000249314cafa0be339d068b8d9b3269185830e28330dd167df05593", "examples/museum.arch"],

  ["3c3793b957daaf5b05d503ce8275f5a8afb8db3b9c8e31dd4ff247d6f2d86398", "examples/one-room.arch"],

  ["1b55cb56b3fbe331a8cb2615b11a86de9daaa18167e7ae3767d6771d856d28b5", "examples/parametric.arch"],

  ["5dd9c3fe6df322d539fbef1b4cbaf7d5720d20656195ec93300ea170ca1b8535", "examples/practice-office.arch"],

  ["8578a4b063045bf3cdee2b1822199003c793cbb971406cc314944394e94ad781", "examples/relational.arch"],

  ["174f729f0f021452482603b3f9771af6d46106fe966d0d33a91acd37ddeb88cf", "examples/remodel.arch"],

  ["276ce3f36ee89cb0555955ad186c2a9e43224ea345640756d3c202726dc09c90", "examples/sheet-notes.arch"],

  ["1dae980a544b527256789a1f67c6eceb2ba594c673bd01c1decc1d9447fd7be9", "examples/showcase/cafe-bakery.arch"],

  ["72bb983ba9ef50867b12fe9b696fe972bb7d2aef0a2e9ad76f15aa681f54e713", "examples/showcase/city-apartment.arch"],

  ["015b9165d7489f4304e14b5e5c267b56e6791c6a444da1b907e20112d0371a82", "examples/showcase/courtyard-home.arch"],

  ["e6fb4b25c188af675ed0e6b52a17fcdd688a1ca70f826cfd3afdecf1a03034a4", "examples/showcase/drafting-sheets.arch"],

  [
    "23b9d84faface807c9f0f4afb0024d7378dbc9df299c11b6f7a233709415f901",
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],

  ["f073bd79acc3511cf4212eae2d7bd53f56acebd410a6d5110a81145cfdbfea05", "examples/showcase/drafting-sheets.dark.arch"],

  [
    "8df1303734ace25b4ac6b8d099b761539d8f34534d8490c76b8f2c49c76f8c0c",
    "examples/showcase/drafting-sheets.materials.arch",
  ],

  ["3133faf3073339bb35c949632b63d0a95452adfede9606298ffc334ab7e21746", "examples/showcase/drafting-sheets.mono.arch"],

  [
    "7d36e9ed5da42524a773899a3b4857a5c1d0ab37d627a35b471df7cbb9360062",
    "examples/showcase/drafting-sheets.presentation.arch",
  ],

  [
    "879271fd697f653498ef31a1fd1d8df788731b44f6a1461c4af13e4aebf3958b",
    "examples/showcase/drafting-sheets.rendered.arch",
  ],

  [
    "bc92f60de79f89f5fcb97143bed003c7a6485e3905d55bbfe1532e3aa4136cf0",
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],

  [
    "f4fe2a2b3111abafcf6a8fd293443e245a4490fb8e9391a51bf49de99569fd28",
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],

  ["e0c93f728a6d58b0c9a7bd3db74bb1b116608f5537bc0d8674eeb08f921a7dc1", "examples/showcase/ferry-terminal.arch"],

  ["6311c4a8c79cbac09940f1aa17127ad8704eadb1e47d9b158053b7a95c55eedf", "examples/showcase/first-room.arch"],

  // RM9.1103: this example's sliding door writes `slide right` (was a929cf0d).
  ["6c6790a0a73ddc83270b156771acd95d9631a1994b94e1d01c29303fdf0980f6", "examples/showcase/garden-cottage.arch"],

  ["c89c8de849fc110d9e528ca0ff25a4a94800d772e6566dae5769cfe0f89bbd1a", "examples/showcase/garden-courtyard.arch"],

  ["1a51084e8d144a1595749b56b20e30a05325e3539a61db4b883959612ade4a91", "examples/showcase/health-centre.arch"],

  ["b1bbe5f829fcb38afab480d00fb0af8b7172184cabe6d4271b3294d14d9e2de0", "examples/showcase/kit-of-parts.arch"],

  ["77694f4d3d41917ece7942a7fb6fbc4d92ccc972dbdbcae25284963513dd928e", "examples/showcase/kit-of-parts.inline.arch"],

  ["339c5ae57734ff22d2c6a125eaae968c9e335a57061cc7ffcc2c41c8282e8af6", "examples/showcase/lib/bathrooms.arch"],

  ["b225478506776a61490a8420f654f89bcda8367e0c091ad490b19ff78d3fcef2", "examples/showcase/lib/furniture-sets.arch"],

  ["59fcd84191e0f7c7a6197b8eedf87e0fe71d8d48cc96da839600917a466bcc12", "examples/showcase/lib/kitchens.arch"],

  ["3ecfb9934d22d7fa6be463e30ca71d5cdf8b85f54fce06239ad7a91b9acdf27c", "examples/showcase/library-pavilion.arch"],

  ["618c39ff82139dc756dfe008b411d05c6a6c43432208c9b407c481cbf670cd01", "examples/showcase/renovation.arch"],

  ["946d9ce4cfc241d4341cb51c406e37ab29c16c330c5bc12389123f2fcd795a9a", "examples/showcase/riverside-house.arch"],

  ["9ccfb2e62f2840e7d050779526638ff17658c1e0b77ec8fe14fa3a2f1ff6055c", "examples/showcase/row-houses.arch"],

  ["265b25fd7b1b50be5d719b895de6cc1d7058b9052541fa2fe49a34575a3794a1", "examples/showcase/studio-office.arch"],

  ["924958811ad0ad449db05ed5b0cbebf459cb5ae23fb28927174c01bc19a2bd58", "examples/studio.arch"],

  ["cb39b06a52dc7a6f620262330f22a8c573eb824cb7ebfcc950555b448eb577e6", "examples/terrace-row.arch"],

  ["880782df9886880dbfdec6d62a7319a2a3ae43c946cb6d3c21b53ee53f4c9177", "examples/themed.arch"],

  ["2e8500413fab84b5ef039bf122c309bf2ce48f6063924553a0c4d6f75466ad64", "examples/tiny-house.arch"],

  ["038f06658a53a3ba9de196dbc736521e48789a7ea24f0156ff3901c51cda7d4d", "examples/townhouse.arch"],

  ["86e184cf3b6a0d341fa22500938e2b624e4fa34d6ec758078df107b8ef56f159", "examples/transit-hall.arch"],

  ["8906415aac31cf4f0ac765abb8e7f3cef47b8a47e3b254b7dc8504aa9c5b01ce", "examples/turning-stair.arch"],

  ["1b2cb1bb68eef0cf39f48dceaa624bb663bab9c91db2540a60e011406802a667", "examples/two-bed.arch"],

  ["8b101fee67e3f688d97bc0c3955db09d87c846d5c4353ae61ea61eca998cd81d", "examples/two-storey.arch"],

  ["e41ba3900f5f2d2c429287db25933ddb1f188cd7a854901a20353e37b822141d", "test/fixtures/axes-grid.arch"],

  ["4d615961384b1f31dd0565246264b8ebe01996daf6675f82e5dfba290ed1978c", "test/fixtures/chain30.arch"],

  [
    "59d9c013d846dd15f1db95c5891d6de054190ce5828cdd99b48e50ccc6d579f4",
    "test/fixtures/corner-window/corner-window.arch",
  ],

  ["6caceb92b06fc8043d5fb3cab57dd20b51f12693197b670f4fe6d845ed1beab6", "test/fixtures/dense-bays.arch"],

  ["fd98ceaa1828d1d6544022e049c519a7d8f617d1c59abbeede850291e10abf77", "test/fixtures/dense-office.arch"],

  ["dd9288e2ad0e8659f19fb8bcb6496448592e18a1dc787ce5ce138a2677181dfc", "test/fixtures/diff-a.arch"],

  ["ad4a5dd89f12fbbe9ab167486c167542e546c706a36b0b918158a8023af2b2cb", "test/fixtures/diff-b.arch"],

  ["fd304eef6c2060e8dc579aaf732b2b95b6a707d40c69a5ede8cc146187ef4089", "test/fixtures/diff-circ-a.arch"],

  ["dd4197ff24d25893313db908a9bee006ea6ab93e927111d7d089769a75cca2ad", "test/fixtures/diff-circ-b.arch"],

  ["e9dd038a4fb7f5439d7fbd20167640a82ea734d6f406aa49dc088b217d322276", "test/fixtures/gaps/gaps.arch"],

  ["1f6ff7b221545c34dcad26e452f9cc0deed2dc59e3cac5131a9c03cf6390ef0c", "test/fixtures/lock-before.arch"],

  ["756372cc6cc63987a40a2757bf594599af4d34326420cb2712d52b2c1745425a", "test/fixtures/lock-partition-moved.arch"],

  ["b9b5ba52c3371e65618662b55b648d4593ee96fa94031efa682ddbbfe9099265", "test/fixtures/lock-window-moved.arch"],

  ["0c3d840669f91cf280020e59aa7bdbe1d1f567f1ed0b0a555b988f47483734cf", "test/fixtures/off-path-bypass.arch"],

  ["d335d2644efe4cdfa94322e2e1ffbf6bf92fbfe9fc39bddd5bc725ef3d48959b", "test/fixtures/roof-planes/entry-canopy.arch"],

  ["76caadc7b8d3b76e912c19f6b76c873ed124dda7f329fa7e5aa6f326586cf75d", "test/fixtures/roof-planes/gable-room.arch"],

  [
    "6694eb6c4115e2350f0f7c6311f11d76d18f62f8b25916069425a856fcf757c3",
    "test/fixtures/roof-planes/measured-living-room.arch",
  ],

  ["6c860e4de7c3a6968b86354baa13b3111a822eacafb20700e4e07a393a0db9c3", "test/fixtures/schedule-sheet.arch"],

  ["829734e49b44fa1f1ba131c2ce8b490b6c19b2c5ea8332cc1a1f18e28d017b31", "test/fixtures/section/marks.arch"],

  ["e1dfefbdae706e21a752d58942c9d80958e7aff8d94a5794f8f68ab617e55a4d", "test/fixtures/shared-grid/shared-grid.arch"],

  ["0018e71737782c5d3c5ff963c78cd7e016ce452cd2e83911c0cc39ad34a554ca", "test/fixtures/sheet-text/sheet-text.arch"],

  ["a01d785c03de7e865b8cd646582c2ea703e213678cbd739aae0050aeccdcf8af", "test/fixtures/slab-clear/levels.arch"],

  ["e4d73027b92c0b2b7fbdcb9e496aa20e256a8e0d79217fa7c8298ea76044bb07", "test/fixtures/slab-clear/single.arch"],

  ["d9c473a32acbe01e31bc710baa76bad6e6629955ffbdfae2d6cb5f2b9f473205", "test/fixtures/star30.arch"],

  ["99e46b2147a038784a16cc63e32fdda4f8dca5f833d1a36bc31813b536c87467", "test/fixtures/storeys-eaves-overflow.arch"],

  ["9fae7fbf46717340d238d17c2c0d0998eaa61eae298eb12f559ceac13f0b6d30", "test/fixtures/wall-closure/annex-garage.arch"],

  ["c5b3c8db1a0d8c307378d8897ee864d6888d91d249d7b4d105b2c1bac3fd6feb", "test/fixtures/wall-closure/annex-porch.arch"],

  [
    "73eacf622682accf99a3b3683d84da2046ed41f0ec812240339d47c7a09886b9",
    "test/fixtures/wall-closure/not-boundary-wall.arch",
  ],

  ["56fba483202b06fe05baa339a72e94fa54e1d5428ce43c88bfe424c86096414a", "test/fixtures/wall-closure/not-fence.arch"],

  [
    "392d067adbd528b71fbe08889406d478f2964a140686808bacd8da410f12348e",
    "test/fixtures/wall-closure/not-free-standing.arch",
  ],

  [
    "33a4183a6ecf43797fdd47f095565447b213e88bae91108cec24479f4e82f21e",
    "test/fixtures/wall-closure/not-garden-wall.arch",
  ],

  ["8d055dae59c1450b06bb0ad1d5a146804324123dde01c4f735bccc47023e0fa1", "test/fixtures/wall-closure/not-parapet.arch"],

  [
    "f868c9749829c32ecaeac57f55a1745c3cd66bbe0a34d91f31b36043b4ec72b0",
    "test/fixtures/wall-closure/not-roof-terrace.arch",
  ],

  ["a1366f8620dedc16eca9f30a2f9b082f647e940ad325f7c5093b9857695cca8d", "test/fixtures/wall-closure/open-ring.arch"],

  ["bf51db00cfa3c72f2753123d561d4c201c1f55c8bc0732fd3b31a5219846a079", "test/fixtures/window-kinds/window-kinds.arch"],

  ["4e528005f41d61c1de29451258396ee4c5fb919fe625638d606dc1b8b6634a79", "test/fixtures/zones-levels.arch"],

  ["733d349bb08dab19b486397c9de3525b78dfa61a4020ec86313d7bf67f2a7fac", "test/fixtures/zones-wings.arch"],

  ["90b489991a467316e93bc3ac336e4dea8295b800ee9f8482f5ea4adde44cae01", "test/recovery-corpus/attached.arch"],

  ["7e440ec633302dafe7ecf9f2cbc7ce5af19e2116ac64a0c7f2b0089c4b475c29", "test/recovery-corpus/clinic.arch"],

  ["ccebb271b047b16251a7af7d873006a1104a879e093bf4aa7c3fc71bb7727811", "test/recovery-corpus/materials.arch"],

  ["69787ee53e9b5e7df63bff499eebe2e2f569b6e5ee4f60e49b3d52d434e9dec9", "test/recovery-corpus/parametric.arch"],

  ["d3f3c40a8388fd05f556b0bc478a114334a4a5e01b53f6b86215ea641a4cb478", "test/recovery-corpus/studio.arch"],

  ["8077b8f9d5c430a44d78b27a76e30d5b433f15e9e6e50d4de96ea78067dc2b66", "test/recovery-corpus/terrace-row.arch"],

  ["424be6275f6cca299496340d06e1ee7fdddaf7b16604cd3f6afa67e1983d6e3b", "test/recovery-corpus/themed.arch"],

  ["f346912df0bfb8ab823675f303c0e8017a176884aa7659632fd136ab3ed61c74", "test/recovery-corpus/two-storey.arch"],

  ["3886937d5d212d852a483647c59dbe69cc6fa55f1fd98e2178b695941f5870e2", "eval/goldens/accessible-bath.arch"],

  ["afd66e6499c8ae0b9f897df9465209e7b8b380a67d36a23f2ae89c12b6e56d34", "eval/goldens/accessible-flat.arch"],

  ["72e38ed5bc4123f27a0b922624af8b4cb531e63c269a452fc4d33262f9e8c214", "eval/goldens/against-wall-bath.arch"],

  ["14cd4f30313b941ea4697ef6ec4480bb1b2c78bcb9fe931b2ecf5d5ea9b75587", "eval/goldens/anchor-furniture.arch"],

  ["0e9fd101b5aed7a873944e81c25995f62e38f17ce22d71f7fbf569988814fd4e", "eval/goldens/attach-openings.arch"],

  ["74fad3c091f5cb1b1540b5d5c28e5f23c3d6fe986095429c94fc687ec708f247", "eval/goldens/bungalow.arch"],

  ["7ab323e835cb3f92fd293c4f3355cde6a2ba95b6afa086bb651f299d45075b30", "eval/goldens/compact-studio.arch"],

  ["523cfd67d2153326ce9b775d4ca0e7e284e2120f1f1f127358f2ed4c664fa33b", "eval/goldens/core-and-shell.arch"],

  ["93aab24a2d84a968d502cb4f88059839acb53af046328630baa4566ab0153171", "eval/goldens/dims-auto-cottage.arch"],

  ["bd1cda1bfd41f424f393e7b2aa4e967f67068e9c848b99cbb3cdbe585993424b", "eval/goldens/galley-kitchen.arch"],

  ["653d6baf4f2c762e51b1631a8465d852e5f2ef470b9162b196804c36a5eadbb3", "eval/goldens/l-shaped-flat.arch"],

  ["bc43b7bbddb95f639d519f14bd2ac71fd6b0e1185ca0420008177decf8a74402", "eval/goldens/office.arch"],

  ["02d32362d6d22b575e43d617521fb3051c2d47cda42fb0039c7d8e1e13e5d08b", "eval/goldens/open-plan-loft.arch"],

  ["baa00a85a7efda9f1af70d95082327b54aae2f3f32fced066852cb6de79f5070", "eval/goldens/reception-suite.arch"],

  ["a40b005800e8180d5a96670407867370f06fc481c562e9107a1ffe793141a1ab", "eval/goldens/relational-studio.arch"],

  ["baf4747337a16f04ae25fb1db2d1e7ac94332451118b7f9dc8668dbee34980b8", "eval/goldens/scripting-units.arch"],

  ["7dd7ed8932727f8b262a7e20b8d90883ac9c4a24feecd13eb659ef23552a427d", "eval/goldens/sized-bedrooms.arch"],

  ["9ed020a97103818a36da9d51eb8b71fe04630c242bc108ff803822fac320628b", "eval/goldens/sized-kitchen-flat.arch"],

  ["f2b20ab675be6015e66c2a71f111a1961be413933650f5384e78aaf85677e2cd", "eval/goldens/sized-office-mix.arch"],

  ["bf267e4427af15d40dce3b1b1d69af80b34af679d740f382fc126d7de48c5a96", "eval/goldens/sized-wet-room.arch"],

  ["0cab149909642b02cb70b1946283fbb9968ac46c54d083193cef61e776acabfc", "eval/goldens/strip-attach-clean.arch"],

  ["fcc020a4c9c1e74e1ed5a42536b63f769af44669fe98dcf5a7887869846954aa", "eval/goldens/strip-corridor.arch"],

  ["26ee1d2806f97c7cf923814ee0b9da83dab0edbda5d15efe993ef05f76e3dbe5", "eval/goldens/three-bed-2bath.arch"],

  ["ec458dca17e2aef508778a2d2ef9e7c4daadd96d0d457616bfd6217d39562798", "eval/goldens/two-bath-flat.arch"],

  ["0e182a3390bebd9e795f2c95b1a4deb6e78de463e49df7fe12c67a867762efc8", "eval/goldens/two-bed-hall.arch"],

  ["535a184230ec9403dc17f2e9b17db744b4e30a1e4b989b4046dddbc7f3063f36", "eval/faults/blocked-doorway.arch"],

  ["bf35deaf78254dd6238cb5966fc98a413e50f1cf41c915fc5a7fa9d7f32911d7", "eval/faults/combined.arch"],

  ["5d567ebaf9177f910735d37d93c0e0795bd50ff529b8d6821cfb7ddaef6bf425", "eval/faults/furniture-through-wall.arch"],

  ["8248599496971ea74b24bc5d6d45bc6cbaf97d771e623e3bf3d3cadd986cc7c4", "eval/faults/off-wall-door.arch"],

  ["152642f6711823ac90a4d4f5fc3213781ab9192d0976837cec9ff6b5e34a6e61", "eval/faults/off-wall-opening.arch"],

  ["363a4bda7ae98068ee7a01034761f05f8c2cc67faf79245f96c657482b653f53", "eval/faults/off-wall-window.arch"],

  [
    "84cc2f317e6a4adf7bd7b196580f6afc9fb9caefec357ca3f5df16ccb97872c5",
    "eval/fidelity-plans/capped-wet-room.laundered.arch",
  ],

  [
    "d33fbe2971b462111843b9ecd167eb57b6d532b1345d32d1fcbeb281cc09e254",
    "eval/fidelity-plans/four-bed-cap.laundered.arch",
  ],

  [
    "b9d840d2634539daa8e1cfc2ff9e5a4ea735399cda378eee6500b7d07b08e0c1",
    "eval/fidelity-plans/min-bedroom-flat.faithful.arch",
  ],

  [
    "86edfe2c18dda5d5eba84e38d813bc96d663db5d2202cecd99c29b1d5284a092",
    "eval/fidelity-plans/min-bedroom-flat.laundered.arch",
  ],

  [
    "ded1477d64beb24ce4eea8e11fc468e427fcfc0e29bc2086478d71f0f0a3e95f",
    "eval/fidelity-plans/over-programmed-flat.laundered.arch",
  ],

  [
    "4ba39cef1d4f9dd056a0cc4c84807eeccf80dcd30a688de942266196efa95cb0",
    "eval/fidelity-plans/two-bed-min-area.faithful.arch",
  ],

  [
    "90087133effe1ea86b63c8d37fc12bf70af8d2a0b2b0d0067de8227e96c4c522",
    "eval/fidelity-plans/two-bed-min-area.laundered.arch",
  ],

  [
    "fd48adb81a2c7a6f65d30b61fc121e8f1629242b83bec981490322e28c35bf64",
    "eval/fidelity-plans/wide-doorways.faithful.arch",
  ],

  [
    "bd1d86eb824ac54c6239cfbc27912e06fb3eeb2626029ab9af86988b2350eb36",
    "eval/fidelity-plans/wide-doorways.laundered.arch",
  ],

  ["b36845a0b7e46c61ca5dbbe39887d81183e5bf401063420ce21aa5242008d081", "bindings back, depth and side in every clause"],

  [
    "42e4c5ac4363f68bec06dd3d7f5e21cca5e57f78b566243fa99d18bf4111334c",
    "bindings back, depth and side set after a piece",
  ],

  ["559d3866a9cec39aa666f74b7bf1555cc2bf48e95d065d2fe1ad9b4111595383", "ids back, depth and side"],

  ["951dfa42587b1dbfc6162c489b428e8ce8b25bb2861a11b07c3a05a623d7be43", "kinds back, depth and side"],

  ["956a83048122f2e9978ffa82d78b8504ebdaed74a3ea16e70b42203d37f54f25", "component back called after a piece"],

  ["484bbc3f80b4f44a6a01a282bb3aba5676bf5f2582f677bd1fdb0d4301d6074f", "component depth and a loop over side"],

  [
    "bbab3bfffeb2785675d9839f50542bdaf0fa0185cb03086073e2629464310c6b",
    "a wall called back, its side and a stool behind",
  ],
];
