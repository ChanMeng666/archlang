// What supplement.mjs and allocation.mjs share: plain decimals, units and the reading of a record.
import { readFileSync, statSync } from "node:fs";
import { check } from "../solver-host/review.mjs";

export const maxText = 262_144;
export const maxShown = 20;
// A figure stays in the unit it was written in. Nothing here converts one into another.
export const units = ["mm", "m", "ft", "mm2", "m2", "ft2", "m3", "piece"];

const digits = /^(0|[1-9]\d{0,11})(?:\.(\d{1,6}))?$/;
const scale = 1_000_000n;

export const isDecimal = (value) => typeof value === "string" && digits.test(value);
/** Millionths, so that sums are exact. */
export function millionths(value) {
  const [whole, part = ""] = value.split(".");
  return BigInt(whole) * scale + BigInt(part.padEnd(6, "0"));
}
/** A sum back as text, with the decimals of the figure among `like` that was written with the most. */
export function decimal(sum, like = []) {
  const size = sum < 0n ? -sum : sum;
  const all = String(size % scale).padStart(6, "0");
  const wanted = like.reduce((most, v) => Math.max(most, (v.split(".")[1] ?? "").length), 0);
  const places = Math.max(wanted, all.replace(/0+$/, "").length);
  return `${sum < 0n ? "-" : ""}${size / scale}${places ? `.${all.slice(0, places)}` : ""}`;
}
export const total = (values) => values.reduce((sum, v) => sum + millionths(v), 0n);

// biome-ignore lint/suspicious/noControlCharactersInRegex: a control character is what this refuses
const control = /[\u0000-\u001f\u007f]/;
export const isText = (v) =>
  typeof v === "string" && v.length > 0 && v.length <= 128 && v === v.trim() && !control.test(v);
/** Two names a reader or a spreadsheet would take for one. */
export const folded = (v) => v.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");

/** One row for each method written in a second way, such as Net beside net. Each way would get its own sum. */
export function respelled(rows) {
  const first = new Map();
  const seen = new Set();
  const found = [];
  for (const row of rows) {
    const k = folded(row.method);
    if (!first.has(k)) first.set(k, row);
    else if (row.method !== first.get(k).method && !seen.has(row.method)) found.push([row, first.get(k)]);
    seen.add(row.method);
  }
  return found;
}

/** A key that would do nothing is refused, not skipped. */
export function fields(object, name, required, optional = []) {
  check(object && typeof object === "object" && !Array.isArray(object), `${name}: expected an object`);
  for (const field of required) check(Object.hasOwn(object, field), `${name}.${field} missing`);
  const extra = Object.keys(object).find((f) => !required.includes(f) && !optional.includes(f));
  check(extra === undefined, `unsupported field on ${name}: ${String(extra).slice(0, 32)}`);
}
export function texts(object, name, names) {
  for (const field of names)
    check(isText(object[field]), `${name}.${field}: expected 1 to 128 characters with no space at either end`);
}
export function list(value, name, most, least = 0) {
  check(Array.isArray(value) && value.length >= least && value.length <= most, `${name}: expected ${least} to ${most}`);
  return value;
}
export function amount(row, name) {
  check(isDecimal(row.value), `${name}.value: expected a plain decimal in quotes, such as "3.60"`);
}
export function unitOf(row, name) {
  check(units.includes(row.unit), `${name}.unit: expected one of ${units.join(", ")}`);
}

export const clip = (name, items) => ({
  [name]: items.slice(0, maxShown),
  ...(items.length > maxShown && { [`${name}LeftOut`]: items.length - maxShown }),
});

export function load(file) {
  check(statSync(file).size <= maxText * 3, "record too large");
  const text = readFileSync(file, "utf8");
  check(text.length <= maxText, "record too large");
  return JSON.parse(text);
}
export function small(record) {
  check(JSON.stringify(record)?.length <= maxText, "record too large");
}
