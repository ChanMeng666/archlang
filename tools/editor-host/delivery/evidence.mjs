// What the delivery examples share: the supplied records, one JSON object per line, and the example's revisions.
import { readFileSync } from "node:fs";
import { resolvePlan } from "@chanmeng666/archlang";
import { plan } from "../continuation.mjs";
import { digest } from "../handoff.mjs";

export const MAX_PLAN = 65536;
export const MAX_TEXT = 256;
const MAX_FILE = 65536;
const MAX_FILES = 8;
const MAX_LINES = 400;
const MAX_STOREYS = 50;

export function fail(message) {
  throw new RangeError(message);
}

/** Lengths and areas keep a thousandth, which removes only what binary fractions leave behind. */
export const round = (n) => Math.round(n * 1000) / 1000 || 0;
export const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** One short printable line. Anything longer would also be printed again in every row that cites it. */
export function text(value, what) {
  if (typeof value !== "string" || !value.trim() || value.length > MAX_TEXT || /\p{C}/u.test(value))
    fail(`${what} must be 1 to ${MAX_TEXT} printable characters`);
  return value;
}

export function onlyKeys(row, allowed, what) {
  if (!isObject(row)) fail(`${what} must be an object`);
  const extra = Object.keys(row).find((k) => !allowed.includes(k));
  if (extra !== undefined) fail(`${what} has an unknown key ${JSON.stringify(extra.slice(0, 40))}`);
}

export function length(value, what, ok = (n) => n >= 0) {
  if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > 1e6 || !ok(value))
    fail(`${what} is out of range`);
  return value;
}

/** Every record with the file, version and line it stands on. A blank line is skipped and still counted. */
export function readRecords(files = []) {
  if (!Array.isArray(files) || files.length > MAX_FILES) fail(`Supply at most ${MAX_FILES} evidence files`);
  const names = new Set();
  const documents = [];
  const records = [];
  for (const [i, doc] of files.entries()) {
    onlyKeys(doc, ["file", "version", "text"], `evidence[${i}]`);
    const file = text(doc.file, `evidence[${i}].file`);
    const version = text(doc.version, `evidence[${i}].version`);
    if (names.has(file)) fail(`${file} is supplied twice`);
    names.add(file);
    if (typeof doc.text !== "string" || doc.text.length > MAX_FILE) fail(`${file} is over ${MAX_FILE} characters`);
    documents.push({ file, version, digest: digest(doc.text) });
    for (const [n, line] of doc.text.split(/\r?\n/).entries()) {
      if (!line.trim()) continue;
      const at = { file, version, line: n + 1 };
      if (records.length >= MAX_LINES) fail(`The evidence has over ${MAX_LINES} records`);
      let value;
      try {
        value = JSON.parse(line);
      } catch {
        fail(`${cite(at)} is not JSON`);
      }
      if (!isObject(value)) fail(`${cite(at)} must be an object`);
      records.push({ at, value });
    }
  }
  return { documents, records };
}

export const cite = (at) => `${at.file}:${at.line}`;

/** The storeys of a plan that fits in one file, by the same numbers `describe()` gives them. */
export function readPlan(revision) {
  onlyKeys(revision, ["id", "file", "source"], "The revision");
  const { source } = revision;
  const id = text(revision.id, "The revision's id");
  const file = text(revision.file, "The revision's file");
  if (typeof source !== "string" || source.length > MAX_PLAN) fail(`The plan is over ${MAX_PLAN} characters`);
  const { ir, levels, diagnostics } = resolvePlan(source);
  const code = diagnostics.find((d) => d.severity === "error")?.code;
  const storeys = levels.length ? levels.map((l) => ({ level: l.level, ir: l.ir })) : [{ level: 1, ir }];
  if (code || storeys.some((s) => !s.ir)) fail(`Revision ${id} does not resolve: ${code ?? "no plan"}`);
  if (storeys.length > MAX_STOREYS) fail(`The plan has over ${MAX_STOREYS} storeys`);
  const starts = [0];
  for (let at = source.indexOf("\n"); at >= 0; at = source.indexOf("\n", at + 1)) starts.push(at + 1);
  /** Where a statement stands. A door made by a component stands on its line inside the component. */
  const place = (span) => {
    let [low, high] = [0, starts.length];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (starts[middle] <= span.start) low = middle;
      else high = middle;
    }
    return { file, version: id, line: low + 1 };
  };
  return { revision: { id, file, digest: digest(source) }, source, storeys, place };
}

/** The three drafts of the worked example: the inner door is widened, then the partition goes back. */
export const revisions = {
  A: { id: "A", file: "two-doors.arch", source: plan({ split: 5000, width: 900, grid: 1 }) },
  B: { id: "B", file: "two-doors.arch", source: plan({ split: 5000, width: 1049, grid: 1 }) },
  C: { id: "C", file: "two-doors.arch", source: plan({ split: 4500, width: 1049, grid: 1 }) },
};

/** One supplied file of the example, as its text stands beside this script. */
export const supplied = (file, version = "1") => ({
  file,
  version,
  text: readFileSync(new URL(`example/${file}`, import.meta.url), "utf8"),
});
