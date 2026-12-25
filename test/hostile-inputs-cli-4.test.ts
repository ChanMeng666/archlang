/** hostile inputs — every CLI flag of the manifest over the table, part 4 of 6. */

import { hostileSuite } from "./helpers/hostile-suite.js";
import { cliPart } from "./tables/hostile-cli.js";
import { noMoveLaw } from "./tables/hostile-subjects.js";

const mine = cliPart(3, 6);
hostileSuite("hostile inputs: CLI flags, part 4 of 6", mine.readers, {
  noAcross: true,
  noMove: noMoveLaw,
  minIdFields: 10,
  withText: mine.withText,
});
