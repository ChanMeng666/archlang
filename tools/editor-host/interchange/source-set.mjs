// node tools/editor-host/interchange/source-set.mjs collect <project> <release.json> <new folder> > order.json
// node tools/editor-host/interchange/source-set.mjs receive <folder> <order.json>
// A drawing may travel with its sources, as a plain folder. pack() lets out only what was cleared. receive()
// says apart whether the sources came back, whether they redraw the same files, and how they take the next edit.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import { compile, isOptionalDepError, parse, toDxf, toPdf } from "@chanmeng666/archlang";
import { isMain } from "../../solver-host/native.mjs";
import { check } from "../../solver-host/review.mjs";
import { installedVersion } from "../handoff.mjs";
import { nextEdits, read, samePlace } from "./next-edit.mjs";

const FORMAT = "interchange-source-set/1";
const LIST = "set.json";
const MAX_FILES = 64;
const MAX_PATH = 200;
const MAX_JSON = 262_144;
const MAX_SOURCE = 65_536;
const MAX_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL = 2 * MAX_BYTES;

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const show = (v) => String(v).slice(0, MAX_PATH);

// ---- Paths and files ----

/** What is wrong with a path in a set, or null. Written so that it means the same file on every system. */
export function badPath(path) {
  if (typeof path !== "string" || !path || path.length > MAX_PATH) return "path-not-plain";
  if (/^[\\/]|^[a-z]:/i.test(path) || path.split(/[\\/]/).includes("..")) return "path-leaves-folder";
  const plain = (part) =>
    /^[^\\:*?"<>|\p{C}]+$/u.test(part) && !/[. ]$/.test(part) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part);
  return path.split("/").every(plain) ? null : "path-not-plain";
}
/** Two spellings with one key are one file or folder on some system. */
const pathKey = (path) => path.normalize("NFC").toLowerCase();

/** Asks of each path in turn whether it, or a folder above it, is one seen before in another spelling or kind. */
function clashes() {
  const files = new Set([LIST]);
  const folders = new Map();
  return (path) => {
    let clash = false;
    for (let at = path.indexOf("/"); at >= 0; at = path.indexOf("/", at + 1)) {
      const folder = path.slice(0, at);
      const key = pathKey(folder);
      if (files.has(key) || (folders.get(key) ?? folder) !== folder) clash = true;
      if (!folders.has(key)) folders.set(key, folder);
    }
    const key = pathKey(path);
    if (files.has(key) || folders.has(key)) clash = true;
    files.add(key);
    return clash;
  };
}

/** The bytes of a real file under `root`. No folder on the way may be a link. */
function bytesOf(root, path, max = MAX_BYTES) {
  const parts = path.split("/");
  let at = root;
  for (const [i, part] of parts.entries()) {
    at = join(at, part);
    const stat = lstatSync(at, { throwIfNoEntry: false });
    if (!stat) return { code: "missing" };
    if (stat.isSymbolicLink()) return { code: "link" };
    if (i < parts.length - 1 ? !stat.isDirectory() : !stat.isFile()) return { code: "missing" };
    if (i === parts.length - 1 && stat.size > max) return { code: "too-large" };
  }
  return { bytes: readFileSync(at) };
}

function textOf(bytes) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return text.length <= MAX_SOURCE ? text : undefined;
  } catch {
    return undefined;
  }
}

function jsonFile(path) {
  check(lstatSync(path).size <= MAX_JSON, "the JSON file is too large");
  return JSON.parse(readFileSync(path, "utf8"));
}

// ---- Drawing ----

const FORMATS = ["svg", "dxf", "pdf"];
const OPTIONS = ["width", "overlays", "drawingOnly"];

/** Every storey by its number, or the one page of a plan without storeys under null. */
function pagesOf(source, world, options) {
  const drawing = compile(source, { ...options, world });
  const error = drawing.diagnostics.find((d) => d.severity === "error");
  if (error || !drawing.scene) return { error: error?.code ?? "no drawing" };
  return { pages: new Map((drawing.pages ?? [{ ...drawing, level: null }]).map((p) => [p.level, p])) };
}

/** One drawing file. Only the PDF holds the font itself. */
async function draw(page, format, font) {
  if (format === "svg") return Buffer.from(page.svg);
  if (format === "dxf") return Buffer.from(toDxf(page.scene));
  const problems = [];
  const options = { onDiagnostic: (d) => problems.push(d.code) };
  if (font) {
    try {
      options.host = { PDFDocument: (await import("pdfkit")).default, font };
    } catch {
      throw new Error("the optional dependency pdfkit is not installed");
    }
  }
  const bytes = Buffer.from(await toPdf(page.scene, options));
  check(bytes.length && !problems.length, `the PDF is not whole: ${problems[0] ?? "no bytes"}`);
  return bytes;
}

// ---- Packing ----

const RELEASE = ["entry", "sources", "comments", "levels", "resources", "font", "options", "products", "next"];

function readRelease(release) {
  check(isObject(release), "the release must be an object");
  for (const field of RELEASE) check(release[field] !== undefined, `the release does not say ${field}`);
  const extra = Object.keys(release).find((field) => !RELEASE.includes(field));
  check(extra === undefined, `unknown field in the release: ${show(extra)}`);
  const { entry, sources, comments, levels, resources, font, options, products, next } = release;
  for (const [name, list] of Object.entries({ sources, resources, levels, products }))
    check(Array.isArray(list) && list.length < MAX_FILES, `${name} must be a list of under ${MAX_FILES}`);
  check(typeof comments === "boolean", "comments must be true or false");
  check(levels.every(Number.isInteger) && new Set(levels).size === levels.length, "levels must be storey numbers");
  check(
    products.length > 0 && products.every((f) => FORMATS.includes(f)) && new Set(products).size === products.length,
    `products must name one or more of ${FORMATS.join(", ")}, each once`,
  );
  check(isObject(options) && Object.keys(options).every((k) => OPTIONS.includes(k)), `options: ${OPTIONS.join(", ")}`);
  check(isObject(next) && Object.keys(next).join() === "width" && Number.isFinite(next.width), "next needs a width");
  for (const path of [entry, ...sources, ...resources, ...(font === null ? [] : [font])])
    check(!badPath(path), `${show(path)} is not a plain path inside the project`);
  check(!entry.includes("/"), "the project is the folder of the entry, so the entry is a file name");
  check(
    [...resources, font ?? ""].every((path) => !/\.arch$/i.test(path)),
    "an .arch file is a source, not a resource or a font",
  );
  return release;
}

/** What in one source was not cleared. A file is the smallest part that is let out, and none is rewritten. */
function notCleared(path, text, { sources, comments, levels }) {
  const out = [];
  if (!sources.includes(path)) out.push({ path, reason: "file" });
  const { plan } = parse(text);
  if (!plan) return [...out, { path, reason: "unreadable" }];
  const notes = plan.comments ?? [];
  if (!comments && notes.length)
    out.push({
      path,
      reason: "comments",
      count: notes.length,
      line: text.slice(0, notes[0].span.start).split("\n").length,
    });
  const held = plan.body.filter((node) => node.kind === "level" && !levels.includes(node.level));
  if (held.length) out.push({ path, reason: "levels", levels: held.map((node) => node.level).slice(0, MAX_FILES) });
  return out;
}

/** What the source itself says should follow the next edit. AF146 works it out from the words alone. */
function agreement(source, world, width) {
  try {
    const plan = read(source, world);
    check(plan.openings.size, "there is no opening to follow the edit");
    check(width > plan.box.east - plan.box.west, "the next width is not wider than the plan");
    const edits = nextEdits(plan, plan, width).map(({ side, to, refused, openings }) => {
      check(!refused, refused);
      check(
        openings.every((o) => o.agrees !== false),
        "an opening does not stand where its words put it",
      );
      return { side, to, openings: openings.map((o) => ({ id: o.id, centre: o.expected })) };
    });
    return { width, edits };
  } catch (error) {
    return { width, edits: null, reason: error.message };
  }
}

/**
 * The files to hand over, and the order to send apart from them. `stopped` is for the sender alone:
 * it names what was held back, which neither the set nor the order does.
 */
export async function pack(project, given, { installed = installedVersion() } = {}) {
  const release = readRelease(given);
  const { entry, options, font } = release;
  const files = new Map();
  let total = 0;
  const load = (path, max) => {
    const { bytes, code } = bytesOf(project, path, max);
    check(bytes, `${path}: ${code}`);
    total += bytes.length;
    check(total <= MAX_TOTAL, "the set is too large");
    return bytes;
  };
  const texts = new Map();
  const originals = new Map();
  const readSource = (path) => {
    if (texts.has(path)) return texts.get(path);
    check(!badPath(path), `an import leaves the project: ${show(path)}`);
    check(texts.size < MAX_FILES, `more than ${MAX_FILES} sources`);
    const bytes = load(path, MAX_SOURCE * 4);
    const text = textOf(bytes);
    check(text !== undefined, `${path} is not UTF-8 of up to ${MAX_SOURCE} characters`);
    originals.set(path, bytes);
    texts.set(path, text);
    return text;
  };
  const world = { entry, read: readSource };
  const source = readSource(entry);
  const { pages, error } = pagesOf(source, world, options);
  check(pages, `the plan does not compile: ${error}`);
  if (!pages.has(null)) for (const level of release.levels) check(pages.has(level), `the plan has no storey ${level}`);
  const levels = pages.has(null) ? [null] : release.levels;
  check(levels.length, "no storey is cleared, so there is nothing to draw");

  const stopped = [...texts].flatMap(([path, text]) => notCleared(path, text, release));
  const listed = [];
  const clash = clashes();
  const add = (path, use, bytes, more = {}) => {
    check(!clash(path), `${path} is named twice, or a name in it is used in another spelling or for a file`);
    files.set(path, bytes);
    listed.push({ path, use, ...more, size: bytes.length, digest: sha(bytes) });
  };
  // A file the plan imports may have any ending. It does not leave under another name for its use.
  const imported = new Set([...texts.keys()].map(pathKey));
  for (const path of [...release.resources, font ?? ""])
    check(!imported.has(pathKey(path)), `${path} is a source of the plan, not a resource or a font`);
  if (!stopped.length) for (const [path, bytes] of originals) add(path, "source", bytes);
  for (const path of release.resources) add(path, "resource", load(path));
  if (font !== null) add(font, "font", load(font));
  for (const level of levels)
    for (const format of release.products) {
      const path = `drawing${level === null ? "" : `.L${level}`}.${format}`;
      add(path, "product", await draw(pages.get(level), format, files.get(font)), { format, level });
    }
  check(files.size <= MAX_FILES, `more than ${MAX_FILES} files`);
  const list = {
    format: FORMAT,
    tool: installed,
    // Another zlib can press the same PDF into other bytes.
    zlib: process.versions.zlib,
    entry: stopped.length ? null : entry,
    options,
    files: listed,
    withheld: [...new Set(stopped.map((s) => s.reason))].map((reason) => ({ use: "source", reason })),
  };
  const next = stopped.length
    ? { width: release.next.width, edits: null, reason: "the source was held back" }
    : agreement(source, world, release.next.width);
  const unused = release.sources.filter((path) => !texts.has(path));
  return { files, list, order: structuredClone({ ...list, next }), stopped, unused };
}

/** Write a set into a folder that does not exist yet. */
export function write(folder, { files, list }) {
  mkdirSync(folder);
  for (const [path, bytes] of files) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), bytes, { flag: "wx" });
  }
  writeFileSync(join(folder, LIST), `${JSON.stringify(list, null, 2)}\n`, { flag: "wx" });
}

// ---- Receiving ----

const USES = ["source", "resource", "font", "product"];

/** Every problem with the paths of a list. Nothing is opened while there is one. */
function listProblems(files) {
  if (!Array.isArray(files) || !files.every(isObject)) return [{ code: "list-unreadable", path: LIST }];
  if (files.length > MAX_FILES) return [{ code: "too-many-files", path: LIST }];
  const clash = clashes();
  return files.flatMap(({ path }) => {
    const code = badPath(path) ?? (clash(path) ? "path-twice" : null);
    return code ? [{ code, path: show(path) }] : [];
  });
}

/** Every file and link that is really there. Undefined when there are far more than a set holds. */
function walk(root) {
  const found = [];
  const open = [""];
  let count = 0;
  while (open.length) {
    const folder = open.pop();
    for (const item of readdirSync(join(root, folder), { withFileTypes: true })) {
      if (++count > 4 * MAX_FILES) return undefined;
      const path = folder + item.name;
      if (item.isDirectory()) open.push(`${path}/`);
      else found.push({ path, link: item.isSymbolicLink() });
    }
  }
  return found;
}

function readOrder(order) {
  check(isObject(order) && order.format === FORMAT, `the order is not ${FORMAT}`);
  const [problem] = listProblems(order.files);
  check(!problem, `the order's own list: ${problem?.code} ${problem?.path}`);
  check(
    order.files.every((f) => USES.includes(f.use) && /^[0-9a-f]{64}$/.test(f.digest)),
    "the order names a file without its use or digest",
  );
  check(isObject(order.options) && Array.isArray(order.withheld) && isObject(order.next), "the order has a gap");
  const sources = order.files.filter((f) => f.use === "source").map((f) => f.path);
  check(order.withheld.length ? !sources.length : sources.includes(order.entry), "the order does not hold its entry");
  check(order.next.edits === null || Array.isArray(order.next.edits), "the order has no next edit");
  return order;
}

/** What the set's own list says otherwise than the order. The order counts. */
function listDiffers(list, order) {
  const out = [];
  const codes = { tool: "wrong-tool", entry: "wrong-entry", options: "wrong-options", withheld: "gaps-changed" };
  for (const field of new Set([...Object.keys(order), ...Object.keys(list)]))
    if (field !== "files" && field !== "next" && !same(list[field], order[field]))
      out.push({ code: codes[field] ?? "list-differs", path: LIST });
  if (Object.hasOwn(list, "next")) out.push({ code: "list-differs", path: LIST });
  const wanted = new Map(order.files.map((f) => [f.path, f]));
  const listed = new Map(list.files.map((f) => [f.path, f]));
  for (const [path, want] of wanted) {
    const { use, level } = want;
    const row = listed.get(path);
    if (!row) out.push({ code: "not-listed", path, use });
    else if (row.use !== use) out.push({ code: "wrong-use", path, use });
    else if (!same(row.level, level)) out.push({ code: "wrong-storey", path, use, level });
    else if (row.digest !== want.digest) out.push({ code: "wrong-digest", path, use });
    else if (row.size !== want.size) out.push({ code: "wrong-size", path, use });
    else if (!same(row, want)) out.push({ code: "list-differs", path, use });
  }
  for (const path of listed.keys()) if (!wanted.has(path)) out.push({ code: "not-in-order", path });
  return out;
}

async function redraw(order, bytes, sources, installed) {
  const products = order.files.filter((f) => f.use === "product");
  const all = (status, reason) => ({
    status: "unknown",
    products: products.map(({ path }) => ({ path, status, reason })),
  });
  if (order.withheld.length) return all("not run", "the source was held back");
  if (installed !== order.tool) return all("not run", `drawn with ${show(order.tool)}, and this is ${installed}`);
  const font = order.files.find((f) => f.use === "font")?.path;
  const { pages, error } = sources.pages(order.options);
  if (!pages) return all("not run", `the source does not compile: ${error}`);
  const rows = [];
  for (const { path, format, level } of products) {
    const row = (status, more) => rows.push({ path, status, ...more });
    const page = pages.get(level);
    if (!bytes.has(path)) row("not run", { reason: "the file is missing" });
    else if (font && format === "pdf" && !bytes.has(font)) row("not run", { reason: "the font is missing" });
    else if (!page) row("different", { reason: `the source has no storey ${level}` });
    else {
      try {
        const received = bytes.get(path);
        const write = (p) => draw(p, format, bytes.get(font));
        if (received.equals(await write(page))) row("same");
        else if (format === "pdf" && process.versions.zlib !== order.zlib)
          row("not run", { reason: "this Node presses a PDF into other bytes" });
        else {
          // Another storey's sheet under this name is worth more than "different".
          let shows;
          for (const [other, p] of pages) if (p !== page && received.equals(await write(p))) shows = other;
          row("different", shows === undefined ? {} : { level, shows });
        }
      } catch (failure) {
        row(isOptionalDepError(failure) ? "not run" : "failed", { reason: show(failure.message) });
      }
    }
  }
  const is = (...list) => rows.some((r) => list.includes(r.status));
  return {
    status: is("different", "failed") ? "no" : is("not run") || !rows.length ? "unknown" : "yes",
    products: rows,
  };
}

function followed(order, sources) {
  const { width, edits, reason } = order.next;
  if (!edits) return { status: "unknown", reason };
  let now;
  try {
    const plan = read(sources.entry(), sources.world);
    now = nextEdits(plan, plan, width);
  } catch (error) {
    return { status: "unknown", reason: show(error.message) };
  }
  const openings = now.flatMap(({ side, refused, openings: got }, i) => {
    const agreed = new Map((edits[i]?.side === side ? edits[i].openings : []).map((o) => [o.id, o.centre]));
    const ids = [...new Set([...agreed.keys(), ...got.map((o) => o.id)])];
    return ids.map((id) => {
      const [want, have] = [agreed.get(id), got.find((o) => o.id === id)?.got ?? null];
      const status =
        want === null ? "no agreement" : want === undefined || !have || !samePlace(want, have) ? "no" : "yes";
      return { id, side, agreed: want ?? null, got: have, status, ...(refused && { reason: show(refused) }) };
    });
  });
  const is = (status) => openings.some((o) => o.status === status);
  return { status: is("no") ? "no" : is("no agreement") || !openings.length ? "unknown" : "yes", openings };
}

/** The received sources as the compiler asks for them. It gets nothing that is not in the set. */
function reader(order, bytes) {
  const texts = new Map();
  const problems = new Map();
  for (const { path, use } of order.files) {
    if (use !== "source" || !bytes.has(path)) continue;
    const text = textOf(bytes.get(path));
    if (text === undefined) problems.set(path, { code: "not-readable", path, use });
    else texts.set(path, text);
  }
  const read = (path) => {
    if (texts.has(path)) return texts.get(path);
    if (!problems.has(path) && problems.size < MAX_FILES)
      problems.set(path, { code: badPath(path) ?? "module-missing", path: show(path), use: "source" });
    return null;
  };
  const world = { entry: order.entry, read };
  const entry = () => {
    const text = texts.get(order.entry);
    check(text !== undefined, "the entry is missing");
    return text;
  };
  const pages = (options) => {
    if (!texts.has(order.entry)) return { error: "the entry is missing" };
    return pagesOf(entry(), world, options);
  };
  return { world, entry, pages, problems };
}

/**
 * Read a set against the order that came another way. The three questions have answers of their own:
 * `sources` came back, `redraw` gives the same files, `nextEdit` goes as agreed. Each is yes, no or unknown.
 */
export async function receive(folder, sent, { installed = installedVersion() } = {}) {
  const order = readOrder(sent);
  const open = (code) => ({ status: "unknown", reason: code });
  const stop = (findings) => ({
    answer: "refused",
    findings,
    sources: open("not opened"),
    redraw: open("not opened"),
    nextEdit: open("not opened"),
    withheld: order.withheld,
  });
  const held = bytesOf(folder, LIST, MAX_JSON);
  if (!held.bytes) return stop([{ code: held.code, path: LIST }]);
  let list;
  try {
    list = JSON.parse(held.bytes.toString("utf8"));
  } catch {
    // Not JSON: answered below.
  }
  if (!isObject(list) || list.format !== FORMAT) return stop([{ code: "list-unreadable", path: LIST }]);
  const unsafe = listProblems(list.files);
  if (unsafe.length) return stop(unsafe);
  const there = walk(folder);
  if (!there) return stop([{ code: "too-many-files", path: "." }]);
  const names = new Set([LIST, ...list.files.map((f) => f.path)]);
  const said = listDiffers(list, order);
  const findings = [];
  for (const { path, link } of there)
    if (link || !names.has(path)) findings.push({ code: link ? "link" : "file-not-listed", path: show(path) });

  const bytes = new Map();
  let total = 0;
  for (const { path, use, digest } of order.files) {
    const { bytes: got, code } = bytesOf(folder, path, use === "source" ? MAX_SOURCE * 4 : MAX_BYTES);
    total += got?.length ?? 0;
    if (!got || total > MAX_TOTAL) {
      if (code !== "link") findings.push({ code: code ?? "too-large", path, use });
      continue;
    }
    bytes.set(path, got);
    // A list whose digests were worked out again agrees with its own files. That is said, and counts for nothing.
    if (sha(got) !== digest) {
      const row = list.files.find((f) => f.path === path);
      const own = row?.digest === sha(got) && row.size === got.length;
      findings.push({ code: "differs-from-order", path, use, listAgrees: own });
    }
  }
  const sources = reader(order, bytes);
  const drawn = await redraw(order, bytes, sources, installed);
  const nextEdit = order.withheld.length ? open("the source was held back") : followed(order, sources);
  for (const problem of sources.problems.values())
    if (!findings.some((f) => f.path === problem.path && f.code === "missing")) findings.push(problem);

  // What the list says wrongly leaves the files themselves as they are.
  const lost = findings.some((f) => f.use && f.use !== "product");
  // A digest worked out again is told once, with the file it was worked out from.
  const again = new Set(findings.filter((f) => f.listAgrees).map((f) => f.path));
  findings.unshift(...said.filter((f) => f.code !== "wrong-digest" || !again.has(f.path)));
  const original = order.withheld.length ? open("the source was held back") : { status: lost ? "no" : "yes" };
  const parts = [original, drawn, nextEdit].map((p) => p.status);
  const answer =
    findings.length || parts.includes("no")
      ? "refused"
      : order.withheld.length
        ? "drawings only"
        : parts.includes("unknown")
          ? "unknown"
          : "complete";
  return { answer, findings, sources: original, redraw: drawn, nextEdit, withheld: order.withheld };
}

/** Receive in a new process that has the folder, the order on a pipe and none of this one's variables. */
export function handTo(folder, order, { cwd, execArgv = [] } = {}) {
  const child = spawnSync(process.execPath, [...execArgv, fileURLToPath(import.meta.url), "receive", folder, "-"], {
    input: JSON.stringify(order),
    cwd,
    // Windows needs its own root to start Node.
    env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
    encoding: "utf8",
    timeout: 60_000,
    maxBuffer: MAX_BYTES,
  });
  try {
    return JSON.parse(child.stdout);
  } catch {
    return { answer: "unknown", reason: "no answer", found: child.error?.code ?? child.status, stderr: child.stderr };
  }
}

const USAGE = "usage: source-set.mjs collect <project> <release.json> <new folder> | receive <folder> <order.json>";

/** Exit 0 when nothing is wrong or open, 1 when something is, 2 when the command cannot run. */
export async function main(args, out = console.log, err = console.error, host) {
  try {
    const [command, folder, file, target] = args;
    if (command === "collect" && args.length === 4) {
      const set = await pack(folder, jsonFile(file), host);
      write(target, set);
      for (const s of set.stopped) err(`held back: ${JSON.stringify(s)}`);
      for (const path of set.unused) err(`cleared but not imported, so not sent: ${path}`);
      if (set.order.next.reason) err(`no next edit to check: ${set.order.next.reason}`);
      out(JSON.stringify(set.order, null, 2));
      return set.stopped.length ? 1 : 0;
    }
    check(command === "receive" && args.length === 3, USAGE);
    if (file !== "-") {
      const inside = relative(realpathSync(folder), realpathSync(file));
      check(inside.split(sep)[0] === ".." || /^[a-z]:/i.test(inside), "the order has to come from outside the set");
    }
    const report = await receive(folder, file === "-" ? JSON.parse(readFileSync(0, "utf8")) : jsonFile(file), host);
    out(JSON.stringify(report, null, 2));
    return report.answer === "complete" ? 0 : 1;
  } catch (error) {
    err(error.message);
    return 2;
  }
}

if (isMain(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
