/**
 * The DXF digest each row of `test/woflv-table-byte-identity.test.ts` held before card RM9.536 (no line across
 * a doorway, the extents and the opening view). `test/dxf-pin-projection.test.ts` undoes that change on
 * today's file and gets every one of them back.
 */
export const DXF_BEFORE_RM9_536: ReadonlyArray<readonly [row: string, digest: string]> = [
  ["examples/accessible.arch", "a4129468e4aef62a1a4661fcd6c35e2993a3aa5274ae51542538c2087a3ca10e"],
  // RM9.630: parallel jambs on curved doorways (was ab51ef2a).
  ["examples/aquarium.arch", "ba3a4854c86b884504aa88a9a9bb83cc7fcfb83dd2ff9e006d1fb736cb691f62"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 13c2b005). RM9.520: two openings on arcs move 21 mm onto them (was d8653a51)
  ["examples/attached.arch", "856a7a69e036bed60e0297f2e48bdb53a8a2bf27a6a790a2fe80d05aafa35324"],
  ["examples/bungalow.arch", "d203d5cb6c1c0b2bddf1553c4ae435a3e73614c9e35561a7156d631ef9248e0b"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was f79a98bc)
  ["examples/classroom-block.arch", "7715883100a23d3b7f1acd415aa79d7f01d740485569c813f079cf50389f73c2"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was f15d5ccb). RM9.510: a free wall end stops on its last point (was 605d276f). RM9.542: its first pupil pan stands 25 mm along its wall (was 3f4240d6)
  ["examples/clinic.arch", "b8a36885ff4617b5bcf81c9e057cf85f904903ea48518365a6e58506786fd38c"], // RM9.949 (was 30c85ba2); RM9.621: the wall-thickness figures leave the floor for one line of words (was bb0307e8)
  ["examples/corner-cafe.arch", "ae390c072d7f1547da0243c47edb70bea1399fafcc4864270c45eda6b550d87d"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8714677b)
  // RM9.347: courtyard-family bedroom window moved along the wall (was 23d176ce).
  ["examples/courtyard-family.arch", "d54b6eddb448bc4527f8c736d3d3cc5ef0dc2f695be7ec6f9954eb445a4c6a89"], // RM9.949 (was 0daaad5d)
  ["examples/courtyard-house.arch", "eb5946f4355c130b7d87b263f10a30d8aaf35ac05d1287fe454b60b28ac23339"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was d2b9ae69)
  ["examples/furnished-flat.arch", "ccdebc3ed03f83d03b18bedd40cf10de7e2d2d5125d405d5011558eee70a5863"],
  ["examples/gallery-l.arch", "733ec50ecd116daf3f26609d5dbb5407da286355f9a3de812183f55632df6700"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 26e63719)
  ["examples/garden-house.arch", "983c190e11dc8d67adaecc0d843e4b27596dce4d8ecd4d5b5660778ee9600e5a"], // RM1.5b: -12395.01675 prints -12395.0168, away from zero (was ad9ad0a7)
  ["examples/garden-loft.arch", "0202405e4fd3256130cc18c76537c8962690275246f8786b19f3a1e8f888473f"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3741f49d)
  // RM9.630: parallel jambs on curved doorways (was 35ab3267).
  // RM9.1120: hexagon-pavilion's witness lines start at its corners (was 7f51ece8).
  ["examples/hexagon-pavilion.arch", "344e890f1049e63004be50b56af707c5dd04fb96b14986940638694d41630860"], // RM9.949 (was f2637ca9); RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 0a46c758). RM9.510: a free wall end stops on its last point (was 62e33d1d).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 7ae608d0).
  ["examples/hillside-villa.arch", "e849655645e0c874fa784a7cb12b0faf7a18c13d4713df8a7c1e0b4d39b4e8b9"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 9e3ee8b3). RM9.520: window_10 moves 28.3 mm onto its arc (was e738f4c9)
  ["examples/imports.arch", "e37d05c493d28710f71d5ceda0f3ff0415555c310f495461398e787eb081de96"],
  // RM9.347: knob-flat bedroom window moved to the right wall (was 93331658).
  ["examples/knob-flat.arch", "e2a26d9e165ef02cedd5049c4796ac9997a6e41df116c32aa6275564282b1ab0"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6e320719)
  ["examples/laneway-house.arch", "33bcf6e882bf7357e66df856dd40e45fcdf38da2656ecedc9aec9f46dfe45853"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2b51d133)
  // RM9.630: parallel jambs on curved doorways (was 6a423c8d).
  ["examples/library.arch", "12c4331ad9baee57790a9ba48ae2af28cab12ee33afab7705204c4738eee4473"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 85ab7bee)
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 9bb04997).
  ["examples/materials.arch", "c908d53cd28fdac22f64969ced48b7ae861e53bf472858034b90ea090b4a1dbf"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was dc163494)
  ["examples/museum-wing.arch", "519084189e6162a8330041465c14e1f5a60a732963f679d9e0b765bca710f052"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was dc855079)
  ["examples/museum-wings.arch", "52111c074823f7c60690872cbae75bf8e9afe9ecc856043f55fbd3e594c388f3"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 1d234ef9)
  ["examples/museum.arch", "150a9a9d7782318646b3b4ce0361c604a9fbf92e5f83af94a685f65f2f89fc04"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was cd1321f0)
  ["examples/one-room.arch", "a266f59d6733dd89f53beda1304ccf619da0c32db784d9af307d3eb2cc65b9b1"],
  ["examples/parametric.arch", "b85b038419632e5c9b125542bdda486b1cda0eb18ecb3a146fe044dc788896bc"],
  ["examples/practice-office.arch", "4deaeff1bd39f789fc44473f73c23d796df9d4b97d32ecc8e302a871c9c9af57"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was d3314251)
  ["examples/relational.arch", "bd380d0bfd98f5699861effed7caadd9bbcfb4f28f182af2c10fd9688be0f20b"],
  ["examples/remodel.arch", "9bc9c03d142820cb74d51aab7df91333005facfe3520b3277acc535f8a8704a5"],
  ["examples/sheet-notes.arch", "56f0af3e4b64c169a395047b482e4a690709880438992603d7ee3211e621f98a"], // RM9.949 (was ea1cf9b2); RM9.621: the wall-thickness figures leave the floor for one line of words (was 4369e301)
  ["examples/studio.arch", "d65e6bc45cdef1ce8f6f17407a679bfa57ae1f09db33f934348e61a81c2157e9"],
  ["examples/terrace-row.arch", "1beaa0371ac33df7edd07f40b8e3b739dab7bc8515c768405b5baaacf759930f"],
  ["examples/themed.arch", "9e4d8403096d85c2409837c8390efadf5cdd5fffacc7014aba7a588acaba91cd"],
  ["examples/tiny-house.arch", "5bcc005520f83275eab67ecd74cc8507f6fc1a50a1f6f3ec6b855aa77bc8b72e"],
  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was d4179a71)
  ["examples/townhouse.arch", "01a4424a9486085091f10a32f56a121d8a1a89d43f883a4902f0fd6bd2f91a23"], // RM9.949 (was e5db60a6)
  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was f9348ac0)
  ["examples/transit-hall.arch", "4c84e86bf9d61e4af08c838d7ccba1a085f50cbdf628fe319855d2ab5a90609a"],
  ["examples/turning-stair.arch", "136e18ea2f0e097899f0ba42e13be68c0482d1a9426de51097a9e75069f4cbf7"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 680f5ac4)
  ["examples/two-bed.arch", "22963798c6c6ac22c27ac563dbfd0c258212687435c7a5115f7b7dff8da15f3c"],
  ["examples/two-storey.arch", "5812f588cbcfa1a3ddfd03966676db6d4aa2304df32a0f1f13dc4f466fb10907"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was fddd7b21)
  ["test/fixtures/roof-planes/entry-canopy.arch", "eaf6a4909aa8e586bccec1b00822824caa586f47827388c8f1d73438b8a5409f"],
  ["test/fixtures/roof-planes/gable-room.arch", "b8acfde6ae92e98418b13029501ec095a5266180a1a65144e3f45a6a8e5fa411"],
  [
    "test/fixtures/roof-planes/measured-living-room.arch",
    "dad4a40be2e3344f6d6ec3b43d2e5a33a9be9558f849ce49e0c9bb1628aba4d3",
  ],
  ["inline:gable-ceiling", "1b6f4727a16bb71dfc19229d6340e98475d698a271ed7d9528caab4929fd7d7c"],
  ["inline:gable-ceiling-flat", "1b6f4727a16bb71dfc19229d6340e98475d698a271ed7d9528caab4929fd7d7c"],
  ["inline:mono-ceiling-flat", "5b59f182bde7c6118b0bc83b6ff1961fb21209d425b3c23ea059f85c3d52c256"],
  ["inline:constructed-section-degrees", "193af53032c5f63a97e12689fc8eeadfc0461f240ec899298bc0fb120033455c"],
  ["inline:polygon-rise", "2d2b98dd692ad7fcb92b21c3e5ed298fdd9b773b7885858c5a965ad10988a868"],
  ["inline:refused-kneewall", "066fc24ccedae4f7faff925aa42f7087821fb58a4ce5ebfe21a99debfc403d51"],
  ["inline:refused-collar", "066fc24ccedae4f7faff925aa42f7087821fb58a4ce5ebfe21a99debfc403d51"],
  ["inline:slope-as-names", "9af2a948242e0bd83af747d7653c187d51c26c193603a3f74517ecdac084de77"],
  ["inline:slope-reassigned-after-roof", "61247eaba5e09ba964be0d866fdbd6cbe24ea563bb85681c2f4e552948c983ec"],
  ["inline:slope-called-after-roof", "abc4a0ba4b329a33024466082e5708bfeee2d63e76292e8ca33b077d5dce803b"],
  ["inline:slope-after-flat", "b578cdb1fc15fedd9b679fed997781bb2a4ae4516b68b1e5d16f2765ff107faa"],
  ["inline:malformed-after-ceiling", "b578cdb1fc15fedd9b679fed997781bb2a4ae4516b68b1e5d16f2765ff107faa"],
  ["inline:placed-gable-turned", "0db77e98c6f4c0d986dae286476314ab584c880490e0e50393863099f00d611f"],
  ["inline:collar-edge-snap", "0d7493886e6db279ad7196bf890bc121c11d73b6edba9f312a41b6ec7f976430"],
  ["inline:attic-before", "193af53032c5f63a97e12689fc8eeadfc0461f240ec899298bc0fb120033455c"],
  ["inline:attic-flat-2000", "193af53032c5f63a97e12689fc8eeadfc0461f240ec899298bc0fb120033455c"],
  ["inline:attic-partition-void", "c14ce5b2cb4f93436d6a591422e8d1b92b40c6721dcd1de4a6038ccf44077680"], // RM9.510: a free wall end stops on its last point (was 99393791).
  ["inline:attic-partly-covered", "2cb9b7c577b7a60f60532a2430e3a2dbb307b6da33276c50a21b25f5e087c96b"],
  ["inline:woflv-no-use", "a1aae37002393e6c59787599b3b73fb01d5c55d180ae239735488da938c6e530"],
  ["inline:woflv-storage", "b8acfde6ae92e98418b13029501ec095a5266180a1a65144e3f45a6a8e5fa411"],
  ["inline:woflv-terrace", "edf2016367e3f877f9ab67aefdb010e80b6ed3b3a5588036e8ba4306531d807f"],
  ["inline:woflv-stair", "af67df8b1f16fab1f41d922eef50210cda5ebe566a4e64c4d2dc7ececb98e8f4"],
  ["inline:woflv-column", "73c8af95dc8891d75f67d16090712f9fc43416fa320b1161a8f6b1f0805ada81"],
  ["inline:woflv-fireplace", "075467e8a5a3ad08a3e2b8a4e27ea230ff32567289d4353e1804a253da519c77"],
  ["inline:woflv-raised", "b8acfde6ae92e98418b13029501ec095a5266180a1a65144e3f45a6a8e5fa411"],
  ["inline:woflv-attic-before", "563998d948324da789a1058ac12e38c5de6bbbdc6e482ec0821813df9a1e17ca"],
  ["inline:woflv-attic-after", "563998d948324da789a1058ac12e38c5de6bbbdc6e482ec0821813df9a1e17ca"],
  ["inline:woflv-partition", "ee251def41f41a3c6cdd510bd708c997d235605d2abe3886b71020b3d4b311ef"],
  ["inline:woflv-partly-covered", "e753dc6bc77c7ae8a50fff76739c161d84b0e1803f289daaa9caf338107e38b0"],
  ["inline:woflv-round-room", "be5b59d99755a5094d1a91b8b7d74c8884aba907b5ba289124ba371364c182ae"],
  ["inline:woflv-overlap", "6e77116963385321178f4d5dea96f20d1bf2c36d47a7efc2297784b40ac17694"],
  ["inline:woflv-lift", "2dfbcaa1c1f42dc582d40261db9551a2b7b7ad1ced6a3fa098d8e4ef3dcf6864"],
  ["inline:woflv-escalator", "9f70f19cf4cd3600b891e988916240449a0fa38ebd0081837820b1c669b1fa0a"],
  ["inline:woflv-sliver", "06772c60208996c53e08fb57d5adce5aba00fcadb93e7707af6b5334f6fc5213"],
  ["inline:woflv-l-stair", "1af62f10d7529199dc3090905943b5b4e6c7a0debd3ead7862c2d622e7c0c4e2"],
  ["inline:woflv-column-in-wall", "3a58978ff1b1e9b6a2f5ebff5ebc2fcce5530c1a26ff8970d963623f25fce6a5"],
  ["inline:woflv-column-in-partition", "032eca920a5db7a746a56e94972a2336e997bc538a6e1f303115e267a934b31b"],
  ["inline:woflv-stair-in-partition", "408050173a8a9cd4d4e3fe863d5f4afc43477abcdcf3ffe2ffd6f33c207ce552"],
  ["inline:woflv-column-on-floor", "06cb9c665e5a37d70164695bcf5747ebcca136edee348235d01c014fccd4708f"],
  ["inline:woflv-pile-400", "306de29a3df16315aaffd501c6f27e0faa5702c7f9becf851cdd5e69f7a930ef"],
  ["inline:woflv-pile-720", "090c967ddbda16b783e5fbac41f95da6eee3cde626a4e55eb30fd5c34ee6b195"],
  ["inline:woflv-turning-stair-roof", "136e18ea2f0e097899f0ba42e13be68c0482d1a9426de51097a9e75069f4cbf7"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 680f5ac4)
];
