/**
 * What the playground's counts can and cannot answer (card RM9.223): the readings
 * `telemetry.test.ts` runs over synthetic page loads, and the check that names the step at which a
 * misreading leaves what was counted. Test-only: the page and its Worker import nothing from here.
 * The table people read is in `docs/hosting-and-domains.md`; the test holds it to this file.
 */

/** A stored point: the dataset it is in and its blobs. It names no load, person or visit. */
export interface Point {
  dataset: "EVENTS" | "LANDINGS";
  blobs: readonly string[];
}

/**
 * One step of a replay and the points it sent (often none). `load` and `did` are the replay's own
 * knowledge, which no stored point has: a check may use them to say where a reading goes wrong, a
 * reading of the counts may not.
 */
export interface Step {
  load: string;
  did: "land" | "open" | "set" | "type" | "undo" | "compile" | "leave";
  points: readonly Point[];
}

/** The points of some steps, as the datasets hold them: all a weekly reading has. */
export const pointsOf = (steps: readonly Step[]): Point[] => steps.flatMap((s) => s.points);

/** Where a first edit started, as `edit_ok` carries it. */
export type Source = "example" | "share" | "blank";

const isEvent = (p: Point, name: string): boolean => p.dataset === "EVENTS" && p.blobs[0] === name;
/** `example_open` carries `share` or a bundled plan's name; nothing opens as `blank`. */
const openedAs = (p: Point): Source => (p.blobs[1] === "share" ? "share" : "example");

/**
 * The first-edit ratio of one source: its `edit_ok` over its own `example_open`. With no opens to
 * divide by it is `missing`, never 0; `blank` never has any.
 */
export function loadRatio(points: readonly Point[], source: Source): number | "missing" {
  const opens = points.filter((p) => isEvent(p, "example_open") && openedAs(p) === source).length;
  const edits = points.filter((p) => isEvent(p, "edit_ok") && p.blobs[1] === source).length;
  return opens === 0 ? "missing" : edits / opens;
}

/** The three questions no count answers, as the table asks them. */
export const UNANSWERABLE = {
  return: "Did the same person come back?",
  funnel: "Did the load that opened a plan go on to edit that plan?",
  delivery: "Did a followed link deliver a plan?",
} as const;
export type Claim = keyof typeof UNANSWERABLE;

/** The step at which a claim stops being what was counted, and why. */
export interface Fault {
  step: number;
  why: string;
}

/**
 * Where reading `steps` as `claim` goes wrong, or null when these steps hold no such fault:
 * - `return`: the first step of another page load, which nothing joins to the one before;
 * - `funnel`: the first step after the open, up to the edit, that is another load or a document set
 *   from outside, so the edit is not of the plan that was opened;
 * - `delivery`: the landing, counted as the redirect is sent and before any page has loaded.
 */
export function misread(claim: Claim, steps: readonly Step[]): Fault | null {
  const at = (step: number, why: string): Fault | null => (step < 0 ? null : { step, why });
  if (claim === "return")
    return at(
      steps.findIndex((s) => s.load !== steps[0]!.load),
      "another page load: no count joins two loads",
    );
  if (claim === "delivery")
    return at(
      steps.findIndex((s) => s.points.some((p) => p.dataset === "LANDINGS")),
      "a landing counts the redirect, not a page or a plan",
    );
  const open = steps.findIndex((s) => s.points.some((p) => isEvent(p, "example_open")));
  const edit = steps.findIndex((s) => s.points.some((p) => isEvent(p, "edit_ok")));
  if (open < 0 || edit < 0) return null; // no edit is being read as the end of an open
  return at(
    steps.findIndex((s, i) => i > open && i <= edit && (s.load !== steps[open]!.load || s.did === "set")),
    "the plan opened is no longer the one edited",
  );
}
