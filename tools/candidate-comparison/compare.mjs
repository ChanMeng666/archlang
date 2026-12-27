import { clearCache } from "@chanmeng666/archlang";

// A count budget applies before a candidate can be screened or measured.
export const eligible = (r) => r.reasons.length === 0 && r.unknown.length === 0;

export function search({ inputs, exact, screen }, budget = inputs.length, prefilter = false) {
  if (!Number.isSafeInteger(budget) || budget < 0) throw new RangeError("Expected a non-negative candidate count");
  // Clear before each pass, including the first. Reuse within one pass is part of its cost.
  clearCache();
  const start = performance.now();
  const rows = [];
  let recomputed = 0;
  for (const input of inputs) {
    if (rows.length === budget) break;
    const skip = prefilter && screen(input);
    if (skip) rows.push({ ...input, screenedOut: true, reasons: [skip], unknown: [] });
    else {
      recomputed++;
      rows.push({ ...input, ...exact(input) });
    }
  }
  const accepted = rows.filter(eligible).map((r) => r.id);
  const stop =
    rows.length < inputs.length
      ? "budget-stop"
      : accepted.length
        ? "exhausted"
        : rows.some((r) => !r.reasons.length && r.unknown.length)
          ? "unknown"
          : "no-solution";
  return {
    budget,
    total: inputs.length,
    candidates: rows.length,
    recomputed,
    accepted,
    stop,
    rows,
    elapsedMs: performance.now() - start,
  };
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
    if (pair.falseDrops.length || pair.falseAccepts.length) break;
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
