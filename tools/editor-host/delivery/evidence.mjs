// What the delivery examples share: the supplied records, one JSON object per line, and the example's revisions.
import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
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
/** The same without rounding, for a figure that others are still worked out from: only binary noise goes. */
export const exact = (n) => Math.round(n * 1e9) / 1e9 || 0;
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

/** The first key an object of this valid JSON line writes twice. JSON.parse() would silently keep the last one. */
export function keyTwice(line) {
  const open = [];
  let word;
  for (const [token] of line.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\]:]/g)) {
    if (token === "{" || token === "[") open.push(new Set());
    else if (token === "}" || token === "]") open.pop();
    else if (token !== ":") word = JSON.parse(token);
    else if (open.at(-1).has(word)) return word;
    else open.at(-1).add(word);
  }
  return undefined;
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
      const twice = keyTwice(line);
      if (twice !== undefined) fail(`${cite(at)} writes the key ${JSON.stringify(twice.slice(0, 40))} twice`);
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

/** A whole UTF-8 file of at most `max` bytes, without the mark some editors put in front. */
export function readText(path, max = 4 * MAX_PLAN) {
  const name = basename(path);
  let bytes;
  try {
    const stat = statSync(path);
    if (!stat.isFile() || stat.size > max) fail(`${name} must be a file of at most ${max} bytes`);
    bytes = readFileSync(path);
  } catch (error) {
    fail(error instanceof RangeError ? error.message : `${name} cannot be read`);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return fail(`${name} is not UTF-8`);
  }
}

/** A plan file as a revision. Without a name it is called after its file. */
export function planFile(path, id) {
  const file = basename(path);
  return { id: id ?? file.replace(/\.arch$/i, ""), file, source: readText(path) };
}

/** Record files as evidence. A file says no version, so the start of its digest stands for one. */
export const recordFiles = (paths) =>
  paths.map((path) => {
    const body = readText(path);
    return { file: basename(path), version: digest(body).slice(0, 12), text: body };
  });

/** Split a command line into files and options. `known` gives how each option is read: flag, one value or many.
 *  An option of many is written again for each value, so a file straight after one is refused, not read elsewhere. */
export function commandLine(args, known, usage) {
  const files = [];
  const options = {};
  let last;
  for (let i = 0; i < args.length; i++) {
    const name = args[i];
    if (!name.startsWith("--")) {
      if (known[last] === "many")
        fail(
          `${basename(name)} follows the value of ${last}, which takes one file. Write ${last} before each of its files, and put the other files first`,
        );
      files.push(name);
      continue;
    }
    const kind = Object.hasOwn(known, name) ? known[name] : fail(usage);
    last = name;
    if (kind !== "many" && options[name] !== undefined) fail(usage);
    if (kind === "flag") options[name] = true;
    else {
      const value = args[++i];
      if (value === undefined || value.startsWith("--")) fail(usage);
      options[name] = kind === "many" ? [...(options[name] ?? []), value] : value;
    }
  }
  return { files, options };
}

/** Print what `main` returns. Exit 2 is a bad command, file or record. */
export function runCommand(main) {
  try {
    const { output, code } = main(process.argv.slice(2));
    console.log(output);
    process.exitCode = code;
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    console.error(error.message);
    process.exitCode = 2;
  }
}
