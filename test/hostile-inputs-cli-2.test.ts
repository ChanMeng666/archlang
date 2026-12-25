/** hostile inputs — every CLI flag of the manifest over the table, part 2 of 3. */

import { hostileSuite } from "./helpers/hostile-suite.js";
import { cliPart } from "./tables/hostile-cli.js";
import { noMoveLaw } from "./tables/hostile-subjects.js";

const mine = cliPart(1, 3);
hostileSuite("hostile inputs: CLI flags, part 2 of 3", mine.readers, {
  noAcross: true,
  noMove: noMoveLaw,
  minIdFields: 10,
  withText: mine.withText,
});
