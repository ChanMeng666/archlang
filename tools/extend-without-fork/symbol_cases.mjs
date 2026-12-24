// Copy with author_check.mjs, installed_proof.mjs and survey_marker.mjs.
// These are local, trusted examples. All expected vertices are in millimetres.
import { check, samples } from "./author_check.mjs";
import { installation, isDirectRun, loadHost } from "./installed_proof.mjs";
import { surveyMarker } from "./survey_marker.mjs";

const plan = (body) => `plan "测量图" { units mm ${body} }`;
const desk = samples[0];
const width = (p) => plan(`let P = ${p} deskpad id=mine at (60cm,800mm) wide P deep 0.7m`);

export const rectangle = {
  name: "width",
  id: desk.id,
  points: desk.points,
  moved: desk.moved,
  placed: desk.placed,
  turned: desk.turned,
  error: desk.error,
  element: { ...desk.element, reads: (n) => ({ exprs: [n.at.x, n.at.y, n.wide, n.deep] }) },
  success: width("1.4m"),
  edit: width("1.6m"),
  changedParam: "P",
  refusal: width("0mm"),
  refusedText: "deskpad id=mine at (60cm,800mm) wide P deep 0.7m",
  plain: plan("let P = 1.4m"),
  placedId: "a.mine",
};

export const marker = {
  name: "survey",
  element: surveyMarker,
  // The marker's id is automatic. No edit or lock is requested.
  edit: null,
  id: "marker_1",
  success: plan("marker (1m,500mm) r 20cm"),
  points: ["1000,300 1200,500 1000,700 800,500", "1000,300 1000,700", "1200,500 800,500"],
  refusal: plan("marker (1m,500mm) r -20cm"),
  refusedText: "marker (1m,500mm) r -20cm",
  error: "MARKER_R",
  plain: plan(""),
  placed: plan("component pin() { marker (1000,500) r 200 } place pin() as a at (5000,0) mirror x"),
  placedId: "a.marker_1",
  turned: ["4000,300 4200,500 4000,700 3800,500", "4000,300 4000,700", "4200,500 3800,500"],
};

// The same width edit with three different defects. Each still draws and trips the lock.
export const negatives = [
  { name: "undeclared", element: desk.element },
  { name: "omitted", element: { ...desk.element, reads: (n) => ({ exprs: [n.at.x, n.at.y, n.deep] }) } },
  { name: "malformed", element: { ...desk.element, reads: () => ({ exprs: [{ t: "ref" }] }) } },
].map((variant) => ({ ...rectangle, ...variant }));

export function runCases(host, cases) {
  const results = Array.from(cases, (sample, index) => {
    let name = "case " + (index + 1);
    try {
      if (typeof sample?.name === "string") name = sample.name;
      const rows = check(host, sample, { measure: true });
      const ok = rows.every((row) => row.status === "verified");
      const { element, id, placedId } = sample;
      const omitted = rows.some((r) => r.check === "edit")
        ? undefined
        : {
            checks: [
              "edit",
              "edit object",
              "edit bounds",
              "edit drawCost",
              "reads",
              "reads after edit",
              "lock",
              "explanation",
            ],
            status: "not run",
            reason: "drawing-only case (edit: null)",
          };
      const result = { name, kind: element.kind, id, placedId, ok, rows, omitted };
      // Keep a circular expectation or a BigInt from breaking the entire JSON report.
      JSON.stringify(result);
      return result;
    } catch (error) {
      return { name, ok: false, rows: [{ check: "case", status: "failed", reason: String(error) }] };
    }
  });
  return { ok: results.length > 0 && results.every((r) => r.ok), results };
}

if (isDirectRun(import.meta.url)) {
  try {
    const examples = [marker, rectangle];
    if (process.argv.includes("--negative")) examples.push(...negatives);
    const report = runCases(await loadHost(), examples);
    const info = installation();
    console.log(JSON.stringify({ ...info, version: info.version ?? null, ...report }, null, 2));
    process.exitCode = report.ok ? 0 : 1;
  } catch (error) {
    console.log(JSON.stringify({ ok: false, reason: String(error) }));
    process.exitCode = 2;
  }
}
