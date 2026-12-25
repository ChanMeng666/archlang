/** hostile inputs — every CLI flag of the manifest over the table, part 5 of 6. */

import { hostileSuite } from "./helpers/hostile-suite.js";
import { cliPart } from "./tables/hostile-cli.js";
import { noMoveLaw } from "./tables/hostile-subjects.js";

const mine = cliPart(4, 6);
hostileSuite("hostile inputs: CLI flags, part 5 of 6", mine.readers, {
  noAcross: true,
  noMove: noMoveLaw,
  minIdFields: 10,
  withText: mine.withText,
});
