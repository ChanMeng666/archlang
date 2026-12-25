/**
 * Two invented office conventions and the one function that reads measured facts against them.
 * Both offices are fictional. Neither convention is a standard, a regulation or a compliance test.
 * Four fixed questions only: layers, pen widths, text heights and the title block. Not a rule engine.
 */
import type { Facts } from "./sheet.js";

export interface Convention {
  name: string;
  version: string;
  layers: { required: string[]; basis: string };
  pen: { minMm: number; basis: string };
  text: { minMm: number; basis: string };
  titleBlock: { fields: string[]; basis: string };
}

function frozen<T>(value: T): T {
  if (value && typeof value === "object") for (const v of Object.values(value)) frozen(v);
  return Object.freeze(value);
}

export const alderFinch: Convention = frozen({
  name: "Alder & Finch drafting notes (fictional office)",
  version: "2026.2",
  layers: { required: ["A-WALL", "A-DOOR", "A-GLAZ", "A-ANNO-DIMS"], basis: "§2 Layers we always ask for" },
  pen: { minMm: 0.09, basis: "§3 Thinnest pen on paper" },
  text: { minMm: 1.5, basis: "§4 Smallest text on paper" },
  titleBlock: { fields: ["PROJECT", "DRAWING NO.", "REVISION", "DATE", "SCALE"], basis: "§5 Title block rows" },
});

export const kestrelYard: Convention = frozen({
  name: "Kestrel Yard sheet habits (fictional office)",
  version: "4.1",
  layers: { required: ["A-WALL", "A-ANNO-DIMS", "A-ANNO-TEXT"], basis: "Sheet habits 1.2" },
  pen: { minMm: 0.13, basis: "Sheet habits 2.1" },
  text: { minMm: 1.8, basis: "Sheet habits 2.4" },
  titleBlock: { fields: ["PROJECT", "DRAWING NO.", "REVISION", "CHECKED BY"], basis: "Sheet habits 3.1" },
});

/** `note` is a difference from the office's preference. It is never an error in the drawing. */
export type Status = "pass" | "note" | "missing field";
export interface Finding {
  rule: "layers" | "pen" | "text" | "titleBlock";
  status: Status;
  basis: string;
  /** What was measured, with the line of the delivered file it was read from. */
  measured: unknown;
}
export interface Reading {
  convention: { name: string; version: string };
  drawing: string;
  findings: Finding[];
}

// Compare whole micrometres, so a pen written exactly at the limit is at the limit.
const um = (mm: number) => Math.round(mm * 1000);
const mm = (model: number, denom: number) => um(model / denom) / 1000;

/** Pure: reads `facts` and `convention`, writes neither, and keeps nothing between calls. */
export function interpret(facts: Facts, convention: Convention): Reading {
  const findings: Finding[] = [];
  const add = (rule: Finding["rule"], status: Status, measured: unknown) =>
    findings.push({ rule, status, basis: convention[rule].basis, measured });
  const { denom, reason } = facts.sheet;

  const absent = convention.layers.required.filter((id) => !facts.layers.includes(id));
  add("layers", absent.length ? "missing field" : "pass", { absent, present: facts.layers });

  if (denom === null) {
    add("pen", "missing field", { sheet: reason });
    add("text", "missing field", { sheet: reason });
  } else {
    const unstated = facts.pens.filter((p) => p.model === null);
    const pens = facts.pens.flatMap((p) => (p.model === null ? [] : [{ ...p, paperMm: mm(p.model, denom) }]));
    const thin = pens.filter((p) => um(p.paperMm) < um(convention.pen.minMm));
    const least = pens.reduce((a, p) => Math.min(a, p.paperMm), Number.POSITIVE_INFINITY);
    const scale = facts.sheet.confirmedBy;
    if (pens.length) {
      add("pen", thin.length ? "note" : "pass", {
        minMm: convention.pen.minMm,
        thinnestMm: least,
        below: thin,
        scale,
      });
    }
    // A stroke that states no width cannot be checked, however many others pass.
    if (unstated.length || !pens.length) add("pen", "missing field", { withoutWidth: unstated });

    const unsized = facts.texts.filter((t) => t.size === null);
    const sized = facts.texts.flatMap((t) => (t.size === null ? [] : [{ ...t, paperMm: mm(t.size, denom) }]));
    const small = sized.filter((t) => um(t.paperMm) < um(convention.text.minMm));
    const smallest = sized.reduce((a, t) => Math.min(a, t.paperMm), Number.POSITIVE_INFINITY);
    if (sized.length) {
      add("text", small.length ? "note" : "pass", {
        minMm: convention.text.minMm,
        smallestMm: smallest,
        below: small,
        scale,
      });
    }
    if (unsized.length || !sized.length) add("text", "missing field", { withoutHeight: unsized });
  }

  if (!facts.titleBlock) add("titleBlock", "missing field", { titleBlock: "not recognised" });
  else {
    const block = facts.titleBlock;
    // A row that is printed with nothing in it is a different fact from a row that is not there.
    const lacking = convention.titleBlock.fields.filter((f) => !(f in block));
    const empty = convention.titleBlock.fields.filter((f) => block[f] === "");
    add("titleBlock", lacking.length || empty.length ? "missing field" : "pass", {
      absent: lacking,
      empty,
      rows: block,
    });
  }
  return { convention: { name: convention.name, version: convention.version }, drawing: facts.svgSha256, findings };
}
