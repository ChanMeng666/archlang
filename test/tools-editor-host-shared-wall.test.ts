/**
 * The editor-host shared wall compares every compiled position with the two inside
 * faces worked out on paper. Changing the drawing must not change the request.
 * 23 + 23 positions, ten single faults, one position off the whole millimetre, one unsupported measure. Each check calls
 * compile once and impact once (two more compiles, one per side).
 */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { describe, impact } from "../src/index.js";
import { settleWorkerRpc } from "./helpers/event-loop.js";
import {
  candidate,
  check,
  present,
  request,
  run,
  startingPlan,
  // @ts-expect-error a plain .mjs recipe outside the TypeScript program
} from "../tools/editor-host/shared-wall.mjs";

type Row = {
  x: number;
  spans: { living: number | null; study: number | null };
  centre: { measured: number[] }[];
  nominal: boolean;
  sourceHolds: boolean;
  qualifies: boolean;
  faults: string[];
  reasons: string[];
  lock: { ok: boolean; checked: boolean; locked: string[] };
  diagnostics: { code: string; severity: string }[];
  hand: { living: number; study: number; nominal: boolean; qualifies: boolean };
};
type Session = {
  original: string;
  candidates: { x: number; source: string }[];
  results: Row[];
};

function verify(session: Session, width: number, inset: number, nominal: number[], qualified: number[]) {
  const { original, candidates, results } = session;
  expect(candidates).toHaveLength(23);
  expect(results).toHaveLength(23);
  for (const [i, row] of results.entries()) {
    const x = 3700 + 50 * i;
    const draft = candidates[i]!;
    expect(draft.x).toBe(x);
    expect(draft.source).toBe(original.replace("let wall_x = 4300", `let wall_x = ${x}`));
    const plan = describe(draft.source);
    expect(plan.doors.find((d) => d.id === "inner")?.centreline_at).toEqual({ x, y: 2500 });
    expect(row.x).toBe(x);
    expect(row.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(row.faults).toEqual([]);
    expect(row.lock).toMatchObject({ ok: true, checked: true, locked: ["entry", "west", "east"] });
    expect(row.centre.map((m) => m.measured)).toEqual([[x], [width - x]]);
    const spans = { living: x - inset, study: width - inset - x };
    expect(row.spans).toEqual(spans);
    expect(row.hand).toEqual({ ...spans, nominal: nominal.includes(x), qualifies: qualified.includes(x) });
    expect(row.nominal).toBe(nominal.includes(x));
    expect(row.qualifies).toBe(qualified.includes(x));
    if (qualified.includes(x)) expect(row.reasons).toEqual([]);
    else {
      const room = x < qualified[0]! ? "living" : "study";
      expect(row.reasons).toEqual([`${room} ${spans[room]} < ${request[room].minMm}`]);
    }
  }
}

it("shows all positions, including three centreline passes short of the study minimum", async () => {
  await settleWorkerRpc();
  const original = startingPlan();
  const session: Session = run();
  expect(session.original).toBe(original);
  expect(describe(original).keeps?.map((k) => [k.keep, k.measured_mm])).toEqual([
    ["min clear living 3800", 4150],
    ["min clear study 3300", 3550],
  ]);
  const qualified = [3950, 4000, 4050, 4100, 4150, 4200];
  verify(session, 8000, 150, [...qualified, 4250, 4300, 4350], qualified);
  expect(session.results.filter((r) => r.nominal && !r.qualifies).map((r) => r.reasons)).toEqual([
    ["study 3600 < 3650"],
    ["study 3550 < 3650"],
    ["study 3500 < 3650"],
  ]);
  const output: string = present(session);
  expect(output).toContain("Clear spans in intent: not checked");
  expect(output).toContain("Centrelines + source limits (9): 3950, 4000, 4050, 4100, 4150, 4200, 4250, 4300, 4350");
  expect(output).toContain("Kept request (6): 3950, 4000, 4050, 4100, 4150, 4200");
  expect(output).toContain("Refused on clear span: 4250, 4300, 4350");
  for (const r of session.results)
    expect(output).toContain(`${r.x}  ${r.spans.living}    ${r.spans.study}   ${r.reasons[0] ?? "qualifies"}`);
}, 60_000);

it("moves both ends with a wider shell and thicker walls", async () => {
  await settleWorkerRpc();
  // Faces take 120 + 60. Living needs x >= 3980. Study allows x <= 4370 clear, 4550 nominal.
  const session: Session = run({ width: 8200, exterior: 240, partition: 120 });
  const qualified = [4000, 4050, 4100, 4150, 4200, 4250, 4300, 4350];
  verify(session, 8200, 180, [...qualified, 4400, 4450, 4500, 4550], qualified);
}, 60_000);

function plant(x: number, from: string, to: string): Row {
  const original = startingPlan();
  const draft = candidate(original, x);
  const source = draft.source.replace(from, to);
  expect(source).not.toBe(draft.source);
  const row: Row = check(original, { ...draft, source });
  expect(row.diagnostics.filter((d) => d.severity === "error" || d.code === "W_KEEP_VIOLATED")).toEqual([]);
  expect(row.nominal).toBe(true);
  expect(row.qualifies).toBe(false);
  expect(original).toBe(startingPlan());
  expect(request.living.minMm).toBe(3800);
  expect(request.study.minMm).toBe(3650);
  return row;
}

it("a lowered living limit passes locally but still misses the request by 50 mm", () => {
  const row = plant(3900, "min clear living 3800", "min clear living 3700");
  expect(row.faults).toEqual(["living limit changed from 3800 to 3700 (hard)"]);
  expect(row.reasons).toContain("living 3750 < 3800");
}, 15_000);

it("deleting the limit removes its reading and cannot earn a pass", () => {
  const row = plant(3900, "keep min clear living 3800", "");
  expect(row.faults).toEqual(["living limit missing or ambiguous"]);
  expect(row.spans.living).toBeNull();
  expect(row.reasons).toContain("living shorter clear span between wall faces not checked");
}, 15_000);

it("moving the entrance trips just its lock", () => {
  const row = plant(4100, "1200 from start", "1400 from start");
  expect(row.faults).toEqual(["entry E_LOCKED_ELEMENT_CHANGED"]);
  expect(row.reasons).toEqual(row.faults);
}, 15_000);

it("deleting the inner door disconnects the study", () => {
  const row = plant(4100, "door id=inner between living and study at center width 900 swing into study", "");
  expect(row.faults).toEqual(["inner door: W_ROOM_DISCONNECTED"]);
  expect(row.reasons).toEqual(row.faults);
}, 15_000);

it("an inner door moved to an outside wall leaves the two rooms unconnected", () => {
  const [from, to] = ["id=inner between living and study at center", "id=inner on study.bottom at center"];
  const row = plant(4100, from, to);
  // lint() finds a disconnected room and compile() never does, so ask impact(), as the host does.
  const broke = (source: string) => impact(startingPlan(), source).diagnostics.broke.map((d) => d.code);
  const draft: string = candidate(startingPlan(), 4100).source;
  expect(broke(draft.replace(from, to))).not.toContain("W_ROOM_DISCONNECTED");
  expect(broke(draft.replace(/ {2}door id=inner.*\n/, ""))).toContain("W_ROOM_DISCONNECTED");
  expect(row.faults).toEqual(["inner door: no connection"]);
  expect(row.reasons).toEqual(row.faults);
}, 15_000);

it("softening a limit trips its own check though the number stays", () => {
  const row = plant(4100, "min clear study 3300", "min clear study 3300 soft");
  expect(row.faults).toEqual(["study limit changed from 3300 to 3300 (soft)"]);
  expect(row.reasons).toEqual(row.faults);
}, 15_000);

it("a wall that stops inside the study leaves its clear span unchecked", () => {
  const stub = "  wall id=stub partition thickness 100 { (6000,0) (6000,3000) }\n";
  const row = plant(4100, "  keep min clear living", `${stub}  keep min clear living`);
  expect(row.faults).toEqual([]);
  expect(row.spans).toEqual({ living: 3950, study: null });
  expect(row.reasons).toEqual(["study shorter clear span between wall faces not checked"]);
}, 15_000);

it("a repeated limit is ambiguous, though both copies hold", () => {
  const keep = "keep min clear study 3300";
  const row = plant(4100, keep, `${keep}\n  ${keep}`);
  expect(row.faults).toEqual(["study limit missing or ambiguous"]);
  expect(row.spans).toEqual({ living: 3950, study: null });
}, 15_000);

it("an outside wall left open gives no clear span, though the keeps still read one", () => {
  const shell = "wall id=shell exterior thickness 200 { (0,5000) (0,0) (8000,0) (8000,5000) }";
  const original = (startingPlan() as string)
    .replace(
      "walls from rooms exterior 200 partition 100",
      `${shell}\n  wall id=mid partition thickness 100 { (wall_x,0) (wall_x,5000) }`,
    )
    .replace("id=entry on living.bottom", "id=entry on living.top");
  const draft = candidate(original, 4100);
  const plan = describe(draft.source);
  expect(plan.totals.gross_internal_area_m2).toBeUndefined();
  expect(plan.keeps?.map((k) => k.measured_mm)).toEqual([3950, 3750]);
  const row: Row = check(original, draft);
  expect(row.faults).toEqual([]);
  expect(row.spans).toEqual({ living: null, study: null });
  expect(row.qualifies).toBe(false);
}, 15_000);

it("a request below the drawing's own limit does not lower that limit", () => {
  const original = startingPlan();
  const study = { ...request.study, minMm: 3000 };
  const row: Row = check(original, candidate(original, 4600), { ...request, study });
  expect(row.faults).toEqual([]);
  expect(row.spans.study).toBe(3250);
  expect(row.reasons).toEqual(["study 3250 < original 3300"]);
}, 15_000);

it("a position off the whole millimetre does not read as a changed limit", () => {
  const original = startingPlan({ width: 8200, exterior: 240, partition: 120 });
  const row: Row = check(original, candidate(original, 4280.1));
  expect(row.faults).toEqual([]);
  expect(row.qualifies).toBe(true);
}, 15_000);

it("a short side cannot stand in for a requested direction", () => {
  const original = startingPlan();
  const study = { minMm: 3650, measure: "clear width along x" };
  const row: Row = check(original, candidate(original, 4100), { ...request, study });
  expect(row.faults).toEqual([]);
  expect(row.spans.study).toBeNull();
  expect(row.reasons).toEqual(["study clear width along x not checked"]);
  expect(row.qualifies).toBe(false);
}, 15_000);

it("uses the public package and keeps the arithmetic independent", () => {
  const dir = new URL("../tools/editor-host/", import.meta.url);
  const host = readFileSync(new URL("shared-wall.mjs", dir), "utf8");
  const hand = readFileSync(new URL("by-hand.mjs", dir), "utf8");
  expect(hand).not.toMatch(/\bimport\b|\brequire\b|^export[^\n]*\bfrom\b/m);
  expect(host).not.toMatch(/\bimport\s*\(|^export[^\n]*\bfrom\b|\brequire\s*\(/m);
  expect([...host.matchAll(/^import[^"]*"([^"]+)"/gm)].map((m) => m[1]).sort()).toEqual([
    "./by-hand.mjs",
    "@chanmeng666/archlang",
    "node:url",
  ]);
});
