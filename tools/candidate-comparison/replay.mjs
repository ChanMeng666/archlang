// Run from the checkout after npm run build. Only the caller supplies priorities.
import { fileURLToPath } from "node:url";
import { entrances, inventoryTrials, minGainM2, scan, windows } from "./cases.mjs";
import { choose, compare, search } from "./compare.mjs";

const spareBath = (row) => row.bathLossM2;
const nearTarget = (target) => (row) => Math.abs(target - row.gainM2);

export function decisions(rows) {
  return {
    single: choose(rows, { spareBath }, true),
    agreement: choose(rows, { spareBath, nearHalf: nearTarget(minGainM2) }, true),
    disagreement: choose(rows, { spareBath, nearOne: nearTarget(1) }, true),
    confirmation: choose(rows, { spareBath }),
  };
}

export function replay() {
  const window = compare(windows());
  const hall = compare(entrances());
  const rows = hall.direct.rows;
  const gained = rows.filter((r) => r.gainM2 >= minGainM2);
  const inventory = inventoryTrials();
  const counterexample = inventory.filter((r) => ["keep", "drop-bed", "drop-wardrobe", "unmeasured"].includes(r.id));
  return {
    window: {
      ...window,
      choiceSource: "direct",
      choice: choose(window.direct.rows, { leastMove: (r) => r.moveMm }, true),
    },
    stops: { limited: search(windows(), 1), impossible: search(windows(100)) },
    hall: {
      ...hall,
      gained: gained.length,
      gainedAndStrict: gained.filter((r) => r.strict).length,
      choiceSource: "screened",
      ...decisions(hall.screened.rows),
    },
    inventory: { trials: inventory, choice: choose(counterexample, { penalty: (r) => r.penalty }, true) },
    span: scan(),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 2) {
    console.error("Usage: node tools/candidate-comparison/replay.mjs");
    process.exitCode = 2;
  } else {
    const report = replay();
    console.log(JSON.stringify(report, null, 2));
    if ([report.window, report.hall].some((r) => r.falseDrops.length || r.falseAccepts.length)) process.exitCode = 1;
  }
}
