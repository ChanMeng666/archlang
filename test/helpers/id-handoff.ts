/** The receiver sees only the result for this request, transported as JSON. */
import { impact, type IdDeltas, type ImpactReport } from "../../src/index.js";
import { resolvePlan } from "../../src/analyze.js";
import { marker, type kinds, sweep } from "../tables/id-deltas.js";

export function wire(r: ImpactReport) {
  return JSON.stringify({ ok: r.ok, id_deltas: r.id_deltas });
}
export function translate(json: string, allowed: string[], level: number | null = null) {
  const { ok, id_deltas: ids }: { ok: boolean; id_deltas?: IdDeltas } = JSON.parse(json);
  if (!ok || (ids && !Array.isArray(ids))) return null;
  const result: string[] = [];
  for (const id of allowed) {
    const d = ids?.find((r) => r.level === level && r.before === id);
    if (d && d.status !== "matched") return null;
    result.push(d?.after ?? id);
  }
  return result;
}

export function measure(kind: (typeof kinds)[number]) {
  const counts = { pairs: 0, rejected: 0, matched: 0, removed: 0, undecided: 0, silent: 0 };
  for (const { name, edit, form, truth, a, b, error } of sweep(kind)) {
    const r = impact(a, b, { plugins: [marker] });
    const fail = (why: string) => {
      throw new Error(name + " " + why + "\n" + r.summary.join("\n"));
    };
    if (error) {
      if (
        r.ok ||
        !resolvePlan(b).diagnostics.some((d) => d.code === error) ||
        translate(wire(r), [truth[0]![0]]) !== null
      )
        fail(error);
      counts.rejected++;
      continue;
    }
    counts.pairs++;
    if (!r.ok || (r.id_deltas && !Array.isArray(r.id_deltas))) fail("unresolved");
    const json = wire(r);
    if ((edit === "pitch" || edit === "coordinate") && r.id_deltas) fail("unexpected rows");
    if (Array.isArray(r.id_deltas) && r.id_deltas.some((d) => !truth.some(([id]) => id === d.before)))
      fail("unknown old id");
    for (const [before, expected] of truth) {
      const row = Array.isArray(r.id_deltas) ? r.id_deltas.find((d) => d.before === before) : undefined;
      counts[row?.status ?? "silent"]++;
      const result = translate(json, [before]);
      if (result && result[0] !== expected) fail(before + " expected " + expected);
      if (row?.status === "removed" && expected !== null) fail("false removal " + before);
      if ((edit === "pitch" || edit === "coordinate") && row) fail("ordinary edit " + before);
      if (form === "plain" && edit === "swap" && before !== expected && !result) fail("missed permutation");
    }
  }
  return counts;
}
