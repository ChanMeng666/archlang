/**
 * The rows of the byte-identity law of a block stair that ends on winders (card ST.4,
 * `test/block-stair-end-winders-byte-identity.test.ts`), importable WITHOUT vitest so that the digests
 * come from handing these very sources to the compiler of the tree before the form. None writes
 * `turn left` or `turn right` after a landing's `winders`; the last ones use `turn` as a name.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hallPlan, L_STAIR, stairBlock } from "../tables/block-stair-plans.js";
import { winderDrawnRows, winderStairBlock } from "./block-stair-winders-drawn.js";
import { winderLawRows } from "./block-stair-winders-law.js";

/** Plans whose own names spell the new word: it binds, counts winders and names a parameter as before. */
const TURN_NAMES: [string, string][] = [
  [
    "`turn` is a `let`, and the count of the winders",
    hallPlan(winderStairBlock(L_STAIR, [4]).replace("winders 4", "winders turn"), "  let turn = 4\n"),
  ],
  [
    "`turn` is a component and its parameter",
    `plan "Names" {
  units mm
  component turn(left, turn) {
${stairBlock(L_STAIR, "up", "s", "    ").replace("1500", "left")}
    if turn > 1 { room at (0,3200) size turn*1000 x 1000 label "R" }
  }
  place turn(1500, 3) as right at (0,0)
}
`,
  ],
  [
    "a level landing at the end is refused as before",
    hallPlan(
      "    stair id=s dir up width 1000 {\n      flight at (1500,1100) size 1000x1000\n      landing at (1500,100) size 1000x1000\n    }",
    ),
  ],
];

/** `[row name, source]`, in a fixed order. `root` is the repository the example files are read from. */
export function endWinderLawRows(root: string): [string, string][] {
  const files = ["examples", "examples/showcase"].flatMap((dir) =>
    readdirSync(join(root, dir))
      .filter((f) => f.endsWith(".arch"))
      .sort()
      .map((f) => `${dir}/${f}`),
  );
  return [
    ...[...files, "test/stair-facts-fixtures/haus_winders.arch"].map((f): [string, string] => [
      f,
      readFileSync(join(root, f), "utf8"),
    ]),
    ...winderLawRows(root).filter(([name]) => !files.includes(name)),
    ...winderDrawnRows(),
    ...TURN_NAMES,
  ];
}
