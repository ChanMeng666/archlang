// Run from the checkout after npm run build. Only the caller supplies priorities.
import { fileURLToPath } from "node:url";
import { areaTrials, entrances, inventoryTrials, minGainM2, scan, windows } from "./cases.mjs";
import { choose, hasFailure, measure, search } from "./compare.mjs";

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
  const window = measure(windows());
  const hall = measure(entrances());
  const rows = hall.direct.rows;
  const gained = rows.filter((r) => r.gainM2 >= minGainM2);
  const inventory = inventoryTrials();
  const counterexample = inventory.filter((r) => ["keep", "drop-bed", "drop-wardrobe", "unmeasured"].includes(r.id));
  return {
    window: {
      ...window,
      choiceSource: "screened",
      choice: choose(window.screened.rows, { leastMove: (r) => r.moveMm }, true),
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
    area: areaTrials(),
  };
}

export function main(args, out, err, run = replay) {
  if (args.length) {
    err("Usage: node tools/candidate-comparison/replay.mjs");
    return 2;
  }
  const report = run();
  out(JSON.stringify(report, null, 2));
  const disagreement = [report.window, report.hall].some(
    (r) => r.falseDrops.length || r.falseAccepts.length || hasFailure(r),
  );
  const areaGap = Object.values(report.area ?? {}).some((trial) => trial.unknown.length > 0);
  return disagreement || areaGap ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2), console.log, console.error);
}
