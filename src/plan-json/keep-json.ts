/**
 * A `keep` (ADR 0033) in Plan JSON (plan-soundness PS4.10): which keeps the document can hold, the
 * row each one becomes, and the statement it prints as. No parser is loaded here: the projector reads
 * this file, and the check of a row on the way in is `./keep-json-read.ts`.
 *
 * The document holds a keep whose targets it holds: `align`, `equal`, `offset`, `min clear` and
 * `fixed` on rooms, walls, openings and pieces. One that reads a positioning axis, another storey
 * or the lot reads what the document has no field for, so it stays a dropped clause.
 */

import type { KeepRef } from "../ast.js";
import { refsOf, type KeepResult } from "../keep.js";
import { keepRefText } from "../statement-print-placed.js";
import { num } from "./source-tokens.js";
import type { KeepJson } from "./types.js";

export const KEEP_JSON_FORMS = ["align", "equal", "offset", "min clear", "fixed"] as const;
export const KEEP_JSON_MEASURES = ["width", "depth"] as const;
export const KEEP_JSON_GRADES = ["hard", "soft", "advisory"] as const;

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
