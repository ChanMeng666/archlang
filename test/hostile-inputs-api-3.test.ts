/** hostile inputs — the public functions of src/index.ts over the table, part 3 of 3. */

import { hostileSuite } from "./helpers/hostile-suite.js";
import { BARREN, noMoveLaw, readerPart } from "./tables/hostile-subjects.js";

hostileSuite("hostile inputs: public functions, part 3 of 3", readerPart(2, 3), {
  noMove: noMoveLaw,
  minIdFields: 10,
  barren: BARREN,
});
