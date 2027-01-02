// One row for each position a wall might move to: where it was asked to go, where it landed, which
// openings that touches, why, and which text is still the one to edit. Writes no file.
// The checks are in wall-check.mjs.
import { fileURLToPath } from "node:url";
import { search } from "../candidate-comparison/compare.mjs";
import { plan, RELATIVE } from "./continuation.mjs";
import { digest } from "./digest.mjs";
import { changeOk, changeTable, LIMITS, present, refuse, start, tradeOff } from "./wall-check.mjs";

export { CHANGED, HOLDS, NOT_CHECKED } from "./wall-check.mjs";
export { changeTable, LIMITS, plan, present, RELATIVE };

export const ABSOLUTE = "door id=entry at (9000,7900) width 900 wall exterior swing in";

/** The host's record for that plan: which number may move, what stays put and which rooms each
 *  opening serves. `accept` is the one change the host has agreed to, if any. */
export const record = (source, accept = null) => ({
  source,
  order: {
    parent: digest(source),
    move: { parameter: "split", between: ["bedroom", "living"], axis: "x", sense: 1 },
    keep: ["entry", "east"],
    spaces: { inside: ["bedroom", "living"], entry: ["exterior", "living"], east: ["living"] },
    entrance: "entry",
    accept,
  },
});

/** Three ways out when the wall is wanted at 9000 and the entrance stands at 9000. */
export const waysOut = [
  { id: "stop the wall at 8400", change: { to: 8400 } },
  {
    id: "move the entrance to 9600",
    change: { to: 9000, edits: [{ old: "at 2900 from end", new: "at 2300 from end" }] },
  },
  {
    id: "put the wall at 9600",
    change: {
      to: 9600,
      edits: [
        { old: RELATIVE, new: "door id=entry on bedroom.bottom at 8900 from start width 900 swing into bedroom" },
      ],
    },
  },
];

/**
 * Ways out of a conflict, each checked against one wanted position. Nothing here is chosen: a
 * change that draws may still give up a requirement only the host can waive.
 */
export function tradeOffs(readHost, target, options) {
  const host = structuredClone(readHost());
  const { base, ...stop } = start(host);
  if (!base) return stop;
  if (
    !Number.isFinite(target) ||
    !Array.isArray(options) ||
    options.length > LIMITS.candidates ||
    !options.every((o) => typeof o?.id === "string" && changeOk(o.change))
  )
    return refuse("missing-or-unsupported", "options", host.source);
  const {
    stop: ended,
    accepted,
    rows,
  } = search({
    inputs: structuredClone(options),
    exact({ change }) {
      const result = tradeOff(base, change, target);
      return { ...result, reasons: [...result.relaxes, ...result.unmet] };
    },
  });
  return {
    answer: ended,
    target,
    meetsAll: accepted,
    rows: rows.map(({ reasons: _, ...row }) => ({ ...row, granted: false })),
    next: host.source,
  };
}

const moves = (...to) => to.map((v) => ({ id: String(v), change: { to: v } }));

/** The grid runs, the same move with the door written at a point, and the three ways out. */
export function example() {
  const relative = record(plan(), { to: 8400 });
  const absolute = record(plan({ entry: ABSOLUTE }));
  const fine = record(plan({ grid: 1 }));
  return {
    grid: changeTable(() => relative, moves(8400, 8405, 8410, 9000)),
    absolute: changeTable(() => absolute, moves(9000)),
    waysOut: tradeOffs(() => fine, 9000, waysOut),
  };
}

/** The command: `args` are its arguments, `out`/`err` write text; returns the exit code. */
export function main(args, out, err) {
  if (args.length > 1 || (args.length === 1 && args[0] !== "--json")) {
    err("usage: node wall-move.mjs [--json]\n");
    return 2;
  }
  const reports = example();
  if (args.length) out(`${JSON.stringify(reports, null, 2)}\n`);
  else for (const [name, report] of Object.entries(reports)) out(`${name}\n${present(report)}\n`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = main(
    process.argv.slice(2),
    (t) => process.stdout.write(t),
    (t) => process.stderr.write(t),
  );
