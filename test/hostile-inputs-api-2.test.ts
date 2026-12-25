/** hostile inputs — the public functions of src/index.ts over the table, part 2 of 3. */

import { hostileSuite } from "./helpers/hostile-suite.js";
import { BARREN, noMoveLaw, readerPart } from "./tables/hostile-subjects.js";

hostileSuite("hostile inputs: public functions, part 2 of 3", readerPart(1, 3), {
  noMove: noMoveLaw,
  minIdFields: 10,
  barren: BARREN,
});
