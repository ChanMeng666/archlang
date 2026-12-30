import { clearCache } from "@chanmeng666/archlang";

// A count budget applies before a candidate can be screened or measured.
export const eligible = (r) => r.reasons.length === 0 && r.unknown.length === 0;

// The optional cancellation probe runs between attempts. Only the unspent
// part of the original pass can run through the one-shot continuation.
export function search(
  { inputs, generate = (input) => input, exact, screen },
  budget = inputs.length,
  prefilter = false,
  cancel,
) {
  if (!Number.isSafeInteger(budget) || budget < 0) throw new RangeError("Expected a non-negative candidate count");
  if (typeof generate !== "function" || typeof exact !== "function" || (prefilter && typeof screen !== "function")) {
    throw new TypeError("Missing candidate operation");
  }
  const total = inputs.length;
  const limit = Math.min(total, budget);
  // Replayable inputs are plain data. Keep the order independent of later caller edits.
  const order = cancel ? structuredClone(inputs.slice(0, limit)) : inputs;
  const rows = [];
  let recomputed = 0;
  let elapsedMs = 0;

  function run(cancelled) {
    clearCache();
    const start = performance.now();
    while (rows.length < limit && !cancelled?.(rows.length)) {
      const input = order[rows.length];
      const row = { ...input };
      rows.push(row);
      let stage = "screen";
      try {
        const skip = prefilter && screen(input);
        if (skip) {
          Object.assign(row, { screenedOut: true, reasons: [skip], unknown: [] });
          continue;
        }
        stage = "generate";
        const candidate = generate(input);
        stage = "exact";
        recomputed++;
        const result = exact(candidate);
        if (!Array.isArray(result?.reasons) || !Array.isArray(result.unknown)) throw new Error("Missing verdict");
        Object.assign(row, result);
      } catch (error) {
        const message = error instanceof Error ? error.message : typeof error === "string" ? error : "failed";
        Object.assign(row, { failedAt: stage, reasons: [], unknown: [message.slice(0, 256)] });
      }
    }
    const accepted = [...new Set(rows.filter(eligible).map((r) => r.id))];
    const unresolved = [...new Set(rows.filter((r) => !r.reasons.length && r.unknown.length).map((r) => r.id))];
    const stop =
      rows.length < limit
        ? "cancelled"
        : rows.length < total
          ? "budget-stop"
          : accepted.length
            ? "exhausted"
            : unresolved.length
              ? "unknown"
              : "no-solution";
    elapsedMs += performance.now() - start;
    const report = { budget, total, candidates: rows.length, recomputed, accepted, unresolved, stop, rows, elapsedMs };
    if (stop !== "cancelled") return report;
    let resumed = false;
    return {
      ...report,
      rows: structuredClone(rows),
      nextIndex: rows.length,
      inputs: structuredClone(order),
      resume(nextCancel) {
        if (resumed) throw new Error("Already resumed");
        resumed = true;
        return run(nextCancel);
      },
    };
  }
  return run(cancel);
}

// Direct evaluation is the reference. Separate work that slipped through the screen
// from errors in the final result. Compare identities, not just totals.
export function compare(problem, screenedFirst = false) {
  const first = search(problem, problem.inputs.length, screenedFirst);
  const second = search(problem, problem.inputs.length, !screenedFirst);
  const [direct, screened] = screenedFirst ? [second, first] : [first, second];
  const leaks = [];
  const falseDrops = [];
  const falseAccepts = [];
  for (const [i, row] of direct.rows.entries()) {
    const other = screened.rows[i];
    if (row.id !== other.id) throw new Error("Candidates out of order");
    if (!eligible(row) && !other.screenedOut) leaks.push(row.id);
    if (eligible(row) && !eligible(other)) falseDrops.push(row.id);
    if (!eligible(row) && eligible(other)) falseAccepts.push(row.id);
  }
  return { direct, screened, leaks, falseDrops, falseAccepts };
}

export function hasFailure(pair) {
  return [pair.direct, pair.screened].some((pass) => pass?.rows.some((row) => row.failedAt));
}

// Six pairs balance both orders. Retain the first disagreement for the CLI to report.
export function measure(problem) {
  const timings = [];
  let pair;
  for (let i = 0; i < 6; i++) {
    const screenedFirst = i % 2 === 1;
    pair = compare(problem, screenedFirst);
    timings.push({
      first: screenedFirst ? "screened" : "direct",
      directMs: pair.direct.elapsedMs,
      screenedMs: pair.screened.elapsedMs,
    });
    if (pair.falseDrops.length || pair.falseAccepts.length || hasFailure(pair)) break;
  }
  return { ...pair, timings };
}

// A ranker reads one eligible row and returns a cost to minimise. A tie grants no choice.
export function choose(rows, ranks, delegated = false) {
  const candidates = rows.filter(eligible).map((row) => {
    // Supply the same immutable scalar readings to every external ranker.
    const readings = Object.entries(row).filter(([, value]) => typeof value !== "object");
    return Object.freeze(Object.fromEntries(readings));
  });
  const rankings = [];
  for (const [priority, cost] of Object.entries(ranks)) {
    const scores = candidates.map((row) => ({ id: row.id, cost: cost(row) }));
    const best = Math.min(...scores.map((s) => s.cost));
    if (scores.some((s) => !Number.isFinite(s.cost))) throw new Error(`Unknown cost for ${priority}`);
    const leaders = scores.filter((s) => s.cost === best).map((s) => s.id);
    const behind = scores.filter((s) => s.cost > best).map((s) => ({ ...s, best }));
    rankings.push({ priority, leaders, behind });
  }
  const branches = [...new Set(rankings.flatMap((r) => r.leaders))];
  const decision = !branches.length
    ? "no eligible choice"
    : !delegated
      ? "confirm each draft"
      : branches.length > 1
        ? "retain branches"
        : "selected";
  return { decision, selected: decision === "selected" ? branches[0] : null, branches, rankings, writeBack: false };
}
