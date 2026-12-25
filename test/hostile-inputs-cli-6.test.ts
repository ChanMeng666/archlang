/** hostile inputs — every CLI flag of the manifest over the table, part 6 of 8. */

import { hostileSuite } from "./helpers/hostile-suite.js";
import { BARREN, cliFruitful, cliPart } from "./tables/hostile-cli.js";
import { noMoveLaw } from "./tables/hostile-subjects.js";

// No floor on id fields here: an eighth of the flags can print no id at all. The API and MCP suites hold the floor.
const mine = cliPart(5, 8);
hostileSuite("hostile inputs: CLI flags, part 6 of 8", mine.readers, {
  noAcross: true,
  noMove: noMoveLaw,
  minIdFields: 0,
  withText: mine.withText,
  fruitful: cliFruitful,
  barren: BARREN,
});
