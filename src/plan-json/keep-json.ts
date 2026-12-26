/**
 * A `keep` (ADR 0033) in Plan JSON (plan-soundness PS4.10): which keeps the document can hold, the
 * row each one becomes, the check of a row on the way in, and the statement it prints as.
 *
 * The document holds a keep whose targets it holds: `align`, `equal`, `offset`, `min clear` and
 * `fixed` on rooms, walls, openings and pieces. One that reads a positioning axis, another storey
 * or the lot reads what the document has no field for, so it stays a dropped clause.
 *
 * Invariant: a row is printed only once the real parser has read its statement back as exactly that
 * keep, so no target string carries a second clause or statement in. The work is linear in the rows
 * and targets given; it charges nothing to the step meter, as the rest of the validator does not.
 */

import type { KeepNode, KeepRef } from "../ast.js";
import { refsOf, type KeepResult } from "../keep.js";
import { parseUnmemoised } from "../parser.js";
import { keepRefText } from "../statement-print-placed.js";
import { isLexWord } from "../lex-word.js";
import { enumList } from "../grammar/tokens.js";
import type { Validator } from "./from-json.js";
import { num } from "./source-tokens.js";
import type { KeepJson } from "./types.js";

export const KEEP_JSON_FORMS = ["align", "equal", "offset", "min clear", "fixed"] as const;
export const KEEP_JSON_MEASURES = ["width", "depth"] as const;
export const KEEP_JSON_GRADES = ["hard", "soft", "advisory"] as const;

/** Whether each form reads a length, and the least and most targets it names. */
const SHAPE: Record<KeepJson["form"], { mm: boolean; min: number; max: number }> = {
  align: { mm: false, min: 2, max: Infinity },
  equal: { mm: false, min: 2, max: Infinity },
  offset: { mm: true, min: 2, max: 2 },
  "min clear": { mm: true, min: 1, max: 1 },
  fixed: { mm: true, min: 1, max: 1 },
};

/** The row of a measured keep, or `undefined` for one the document cannot hold. `dotted`: the document
 *  carries the instances a dotted target (`west.shell`) names. */
export function keepToJson(r: KeepResult, dotted: boolean): KeepJson | undefined {
  const { node } = r;
  const refs = refsOf(node);
  const idOf = (x: KeepRef): string => (x.t === "room" ? x.room : x.t === "el" ? x.id : "");
  if (refs.some((x) => x.t === "axis" || (!dotted && idOf(x).includes(".")))) return undefined;
  const form = node.form === "min-clear" ? "min clear" : node.form;
  if (form !== "align" && form !== "equal" && form !== "offset" && form !== "min clear" && form !== "fixed")
    return undefined;
  return {
    form,
    ...(node.form === "equal" ? { measure: node.measure } : {}),
    targets: refs.map(keepRefText),
    ...(r.value !== undefined ? { mm: r.value } : {}),
    ...(node.grade !== undefined ? { grade: node.grade } : {}),
  };
}

/** The statement a row prints as. */
export function keepSource(k: KeepJson): string {
  const [a, b] = k.targets;
  const mm = num(k.mm ?? 0);
  const body = {
    align: () => `align ${k.targets.join(" ")}`,
    equal: () => `equal ${k.measure} ${k.targets.join(" ")}`,
    offset: () => `offset ${a} from ${b} ${mm}`,
    "min clear": () => `min clear ${a} ${mm}`,
    fixed: () => `fixed ${a} at ${mm}`,
  }[k.form]();
  return `keep ${body}${k.grade !== undefined ? ` ${k.grade}` : ""}`;
}

/** A target as it is written: a datum or an id, and for a wall of several segments which one. */
function isTargetText(t: unknown): t is string {
  if (typeof t !== "string") return false;
  const m = /^(\S+)(?: segment \d+)?$/.exec(t);
  return m !== null && isLexWord(m[1]!);
}

/** Whether the parser reads `k`'s statement back as `k` and nothing else. A target spelt like a word of
 *  the statement (`axis`, `soft`) is what this catches. */
function readsBack(k: KeepJson): boolean {
  const { plan, diagnostics } = parseUnmemoised(`plan "" {\n  ${keepSource(k)}\n}\n`);
  if (!plan || diagnostics.some((d) => d.severity === "error") || plan.body.length !== 1) return false;
  const n = plan.body[0]!;
  if (n.kind !== "keep" || n.grade !== k.grade) return false;
  const back = refsOf(n as KeepNode);
  return back.length === k.targets.length && back.every((r, i) => r.t !== "axis" && keepRefText(r) === k.targets[i]);
}

/** Check one row of `keeps`. */
export function validateKeep(k: unknown, path: string, val: Validator): void {
  if (typeof k !== "object" || k === null || Array.isArray(k)) {
    val.err(path, "expected an object");
    return;
  }
  const row = k as Record<string, unknown>;
  const word = (key: string, words: readonly string[]): boolean => {
    const ok = typeof row[key] === "string" && words.includes(row[key]);
    if (!ok) val.err(`${path}/${key}`, `expected ${enumList(words)}`);
    return ok;
  };
  let ok = word("form", KEEP_JSON_FORMS);
  if (row.grade !== undefined) ok = word("grade", KEEP_JSON_GRADES) && ok;
  if (!Array.isArray(row.targets)) {
    val.err(`${path}/targets`, "expected an array of targets");
    return;
  }
  row.targets.forEach((t, i) => {
    if (isTargetText(t)) return;
    ok = false;
    val.err(
      `${path}/targets/${i}`,
      "expected a target as a `keep` writes it: a room's edge or centre line (`a.right`, `a.cx`), an id, or `<wall> segment <n>`",
    );
  });
  if (!ok) return;
  const form = row.form as KeepJson["form"];
  const shape = SHAPE[form];
  if (form === "equal") ok = word("measure", KEEP_JSON_MEASURES);
  else if (row.measure !== undefined) {
    ok = false;
    val.err(`${path}/measure`, "only `equal` compares a `measure`");
  }
  if (row.targets.length < shape.min || row.targets.length > shape.max) {
    ok = false;
    val.err(
      `${path}/targets`,
      `\`${form}\` names ${shape.max === Infinity ? "two targets or more" : shape.max === 1 ? "one target" : "two targets: what is held, then what it is measured from"}`,
    );
  }
  if (shape.mm ? !Number.isFinite(row.mm) : row.mm !== undefined) {
    ok = false;
    val.err(`${path}/mm`, shape.mm ? "expected a number" : `\`${form}\` compares its targets and takes no length`);
  }
  if (ok && !readsBack(row as unknown as KeepJson))
    val.err(`${path}/targets`, `\`${form}\` does not read these targets as written: name edges and ids of the plan`);
}
