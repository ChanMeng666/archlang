/** hostile inputs — every MCP tool parameter over the core's hostile-input table, part 2 of 2. */
import { hostileSuite } from "../../../test/helpers/hostile-suite.js";
import { noMoveLaw } from "../../../test/tables/hostile-subjects.js";
import { BARREN, mcpFruitful, part } from "./hostile-readers.js";

hostileSuite("hostile inputs: MCP tool parameters, part 2 of 2", part(1, 2).readers, {
  noAcross: true,
  noMove: noMoveLaw,
  minIdFields: 10,
  withText: part(1, 2).withText,
  fruitful: mcpFruitful,
  barren: BARREN,
});
