/**
 * The receiving side of the takeover walk: one Node process that is given a folder and nothing else.
 *
 *   node receive.mjs <folder> [--no-impact] -- <argv that runs the ArchLang CLI>
 *
 * It is a script, not a person and not a model. It reads the files in `<folder>/handover`, takes from
 * them only what they state, and lists as a question what they leave out. A `keep` in a plan is not taken
 * for the agreement: any plan may have lost it or changed it, and nothing in the plan says who agreed. Then it does the task in
 * `<folder>/task` through the public CLI (`validate --intent`, `impact --against`, `compile`) and
 * writes to `<folder>/out`. It never falls back to "the latest plan", and it imports nothing of ours.
 *
 * What it can prove: whether a fact is in the files in a form that needs no judgement, and what the
 * CLI answers. What it cannot: whether a person or a model would find, understand or believe it.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const split = args.indexOf("--");
const folder = args[0];
const cli = args.slice(split + 1);
if (split < 1 || !folder || cli.length === 0) {
  console.error("usage: node receive.mjs <folder> [--no-impact] -- <argv that runs the CLI>");
  process.exit(3);
}
const hasImpact = !args.slice(1, split).includes("--no-impact");
const at = (...p) => join(folder, ...p);
const read = (p) => readFileSync(p, "utf8");
const sha256 = (s) => createHash("sha256").update(s, "utf8").digest("hex");
mkdirSync(at("out"), { recursive: true });

/** Every CLI call made, in order, so that the work of taking over can be counted. */
const calls = [];
function run(command, ...rest) {
  calls.push(command);
  return new Promise((done, fail) => {
    const child = spawn(cli[0], [...cli.slice(1), command, ...rest], { cwd: folder, env: process.env });
    let out = "";
    child.stdout.on("data", (d) => {
      out += d;
    });
    child.stderr.resume();
    child.on("error", fail);
    child.on("close", (code) => {
      let json;
      try {
        json = JSON.parse(out);
      } catch {
        // No answer: the caller reports the part as not checked.
      }
      done({ code, json });
    });
  });
}

// ---------------------------------------------------------------------------------------
// What the files say

/** The bodies of the fenced blocks of one language, with the length of each fence respected. */
function blocks(text, language) {
  const found = [];
  let open;
  for (const line of text.split("\n")) {
    const ticks = /^`{3,}/.exec(line)?.[0].length ?? 0;
    if (!open) {
      if (ticks) open = { ticks, wanted: line.slice(ticks).trim() === language, lines: [] };
    } else if (ticks >= open.ticks && line.slice(ticks).trim() === "") {
      if (open.wanted) found.push(`${open.lines.join("\n")}\n`);
      open = undefined;
    } else open.lines.push(line);
  }
  return found;
}
/** The text of each `<script type="text/plain">` of a page: where `<arch-plan>` keeps an inline source. */
function inlineSources(html) {
  const [start, end] = ['<script type="text/plain">\n', "</script>"];
  const found = [];
  for (let i = html.indexOf(start); i >= 0; i = html.indexOf(start, i + 1))
    found.push(html.slice(i + start.length, html.indexOf(end, i)));
  return found;
}
/** The `- ` items under a heading line; undefined when the heading is not there. */
function listUnder(text, heading) {
  const lines = text.split("\n");
  const from = lines.indexOf(heading);
  if (from < 0) return undefined;
  const items = [];
  for (const line of lines.slice(from + 1)) {
    if (!line.startsWith("- ")) break;
    items.push(line.slice(2));
  }
  return items;
}

const sources = new Map(); // hash → { source, file }
const facts = {}; // chosen (a hash), by, agreement, confirmed (words with no measure), open
/** What the files say was agreed and this script cannot hold a plan against: `{ words, why, from }`. */
const unmeasured = [];
/** The original words of every condition a file carries: measured or not, changed or withdrawn since. */
const carried = new Set();
const withdrawn = new Set();
const isMin = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0;
/** An intent file, the CLI's own format: each minimum with its basis and the words it came from. */
function readIntent(intent, from) {
  const skip = (words, why) => unmeasured.push({ words: words ?? "no words given", why, from });
  const agreed = [];
  for (const [key, value] of Object.entries(intent)) {
    if (key !== "roomDimensions") skip(value?.source ?? key, `nothing here measures ${key}`);
    else
      for (const { room, ...bands } of value)
        for (const [name, band] of Object.entries(bands)) {
          const words = band?.source ?? `${name} of ${room}`;
          carried.add(words);
          if (name !== "clearSpanMm") skip(words, `nothing here measures ${name} of ${room}`);
          else {
            if (isMin(band.min)) agreed.push({ room, minMm: band.min, words, from });
            if (band.max !== undefined) skip(words, `nothing here measures the maximum of ${room}`);
            else if (!isMin(band.min)) skip(words, `it gives no figure for ${room}`);
          }
        }
  }
  return agreed;
}
/** The conditions of a receipt, with the person's last word on each. */
function readConditions(conditions, from) {
  const agreed = [];
  for (const { words, measure, revised } of conditions) {
    carried.add(words);
    if (revised?.to === "withdrawn") {
      withdrawn.add(words);
      continue;
    }
    const minMm = revised?.to.minMm ?? measure?.minMm;
    const why = !measure
      ? "it says nothing about how it is measured"
      : measure.basis !== "shorter-clear-span"
        ? `nothing here measures “${measure.basis}”`
        : isMin(minMm)
          ? undefined
          : `it gives no figure for ${measure.room}`;
    if (why) unmeasured.push({ words: revised?.words ?? words, why, from });
    else
      agreed.push({
        room: measure.room,
        ...(measure.storey === undefined ? {} : { storey: measure.storey }),
        minMm,
        words,
        ...(revised ? { revised: revised.words } : {}),
        from,
      });
  }
  return agreed;
}
/**
 * Take in what one more file says was agreed. Files that say the same say it once. No file outranks
 * another, so where two give one room different minimums both are kept and the difference is asked about.
 */
const asked = []; // one list for each receipt and intent file: one note can hold two receipts
function agree(conditions) {
  asked.push(conditions);
  const known = facts.agreement ?? [];
  const added = conditions.filter((c) => {
    const same = known.filter((k) => k.room === c.room && k.storey === c.storey);
    if (same.some((k) => k.minMm === c.minMm)) return false;
    for (const k of same)
      unmeasured.push({
        words: c.revised ?? c.words,
        why: `${c.from} gives ${c.room} ${c.minMm} mm and ${k.from} gives it ${k.minMm} mm`,
        from: c.from,
      });
    return true;
  });
  facts.agreement = [...known, ...added];
}
for (const file of readdirSync(at("handover")).sort()) {
  const text = read(at("handover", file));
  const add = (source) => sources.has(sha256(source)) || sources.set(sha256(source), { source, file });
  if (file.endsWith(".arch")) add(text);
  if (file.endsWith(".html")) for (const s of inlineSources(text)) add(s);
  if (file.endsWith(".json")) {
    agree(readIntent(JSON.parse(text), file));
  }
  if (!file.endsWith(".md")) continue;
  for (const s of blocks(text, "arch")) add(s);
  facts.chosen ??= /^Source SHA-256: ([0-9a-f]{64})$/m.exec(text)?.[1];
  facts.by ??= /^Version: .*, chosen by (.+)$/m.exec(text)?.[1];
  facts.confirmed ??= listUnder(text, "Keep these confirmed conditions:");
  facts.open ??= listUnder(text, "Still unknown (say so, do not assume):");
  for (const json of blocks(text, "json")) {
    const r = JSON.parse(json);
    if (r.kind !== "archlang-agreement-receipt") continue;
    add(r.parent.source);
    facts.chosen ??= r.parent.ref.sourceHash;
    agree(readConditions(r.conditions, file));
  }
}

// One file still asks for what another says a person withdrew: a question, and nothing to refuse a plan for.
facts.agreement = facts.agreement?.filter((c) => {
  if (!withdrawn.has(c.words)) return true;
  unmeasured.push({
    words: c.words,
    why: `${c.from} asks for it and another file says it was withdrawn`,
    from: c.from,
  });
  return false;
});
/**
 * The most that every receipt and intent file which gives this room a minimum asks for. A plan short of
 * that is refused whichever is right; one that is short only of what some of them ask is a question. An
 * intent file names no storey, so what it asks of a room holds on whatever storey the room is.
 */
function undisputed({ room, storey }) {
  const least = asked.flatMap((conditions) => {
    const mins = conditions
      .filter((c) => c.room === room && !withdrawn.has(c.words))
      .filter((c) => c.storey === undefined || storey === undefined || c.storey === storey)
      .map((c) => c.minMm);
    return mins.length ? [Math.max(...mins)] : [];
  });
  return Math.min(...least);
}
// A request's words that no condition carries: agreed, and measured by nothing.
if (carried.size || unmeasured.length)
  for (const words of facts.confirmed ?? [])
    if (!carried.has(words)) unmeasured.push({ words, why: "no file says how it is measured", from: null });

const parent = sources.get(facts.chosen);
const asks = [];
if (!parent) asks.push("which-plan");
if (!facts.by) asks.push("who-chose");
// Words alone are not a measure: a script cannot turn them into one, and must not guess the room.
if (unmeasured.length) asks.push("how-it-is-measured");
else if (!facts.agreement?.length) asks.push(facts.confirmed?.length ? "how-it-is-measured" : "what-was-agreed");
if (!facts.open) asks.push("what-is-open");

// ---------------------------------------------------------------------------------------
// The task

/** Judge one plan against the chosen one and the agreement, by what the CLI answers. */
async function judge(path) {
  const [checked, compared] = await Promise.all([
    run("validate", path, "--strict", "--intent", at("out", "agreement.json"), "--json"),
    hasImpact ? run("impact", path, "--against", at("out", "parent.arch"), "--json") : undefined,
  ]);
  const refused = [];
  const unsettled = [];
  const v = checked.json;
  const measures = v?.intent?.measures ?? [];
  const mm = [];
  if (!v) unsettled.push("the check gave no answer");
  else if (measures.length === 0 || (v.diagnostics ?? []).some((d) => d.severity === "error"))
    refused.push("the plan does not resolve");
  const where = (n) => (n === undefined ? "" : ` on storey ${n}`);
  measures.forEach((m, i) => {
    const { room, minMm, storey } = facts.agreement[i];
    const fails = (why) => {
      if (minMm > undisputed(facts.agreement[i])) unsettled.push(`${why}, and the files disagree on it`);
      else refused.push(why);
    };
    // The CLI binds an id on whatever storey has it, and binds none that several storeys have.
    const bound = m.measured && (storey === undefined || m.level === storey);
    mm.push(bound ? m.measured[0] : null);
    if (!bound)
      unsettled.push(
        `${room}${where(storey)} was not measured${(m.reason ?? m.clearSpanIssue) ? `: ${m.reason ?? m.clearSpanIssue}` : ""}`,
      );
    else if (!m.pass) fails(`${room}${where(storey)} is short of ${minMm} mm`);
    if (m.reason === "room-ambiguous" && storey === undefined) return;
    // The plan has to go on saying it: a minimum that is gone cannot stop the edit after this one.
    const states = (v.keeps ?? []).some(
      (k) =>
        k.grade === "hard" &&
        k.keep.startsWith(`min clear ${room} `) &&
        (storey === undefined || k.level === storey) &&
        k.measured_mm - k.residual_mm >= minMm - 1e-3,
    );
    if (!states) fails(`the plan does not state ${room}${where(storey)} ${minMm}`);
  });
  if (!compared?.json?.ok) unsettled.push("what else changed was not compared");
  else for (const d of compared.json.diagnostics.broke) unsettled.push(`new: ${d.code}`);
  // Every `keep` the plan breaks, and not only those `impact` finds newly broken: one the chosen plan
  // broke already, or one on a host without a comparison, is as broken.
  const broken = (keeps) => keeps.map((k) => `it breaks its own keep ${k.keep}${where(k.level)}`);
  unsettled.push(
    ...new Set([
      ...broken(compared?.json?.keeps?.broke ?? []),
      ...broken((v?.keeps ?? []).filter((k) => k.holds === false)),
    ]),
  );
  for (const c of unmeasured) unsettled.push(`not checked: “${c.words}” (${c.why})`);
  return {
    verdict: refused.length ? "refuse" : unsettled.length ? "ask" : "accept",
    mm,
    why: [...refused, ...unsettled],
  };
}

const report = {
  read: readdirSync(at("handover")).sort(),
  parent: parent ? { sha256: facts.chosen, file: parent.file } : null,
  by: facts.by ?? null,
  agreement: facts.agreement ?? null,
  confirmed: facts.confirmed ?? null,
  unmeasured,
  open: facts.open ?? null,
  asks,
  verdicts: {},
  next: null,
  failedExport: null,
};

// Without the plan and the agreement there is nothing to judge against: ask, and change nothing.
if (parent && facts.agreement?.length) {
  writeFileSync(at("out", "parent.arch"), parent.source);
  const roomDimensions = facts.agreement.map((a) => ({
    room: a.room,
    clearSpanMm: { min: a.minMm, source: a.revised ?? a.words },
  }));
  writeFileSync(at("out", "agreement.json"), JSON.stringify({ roomDimensions }));

  // The edit is a text replacement the task spells out: no judgement is tested by it.
  const edit = JSON.parse(read(at("task", "edit.json")));
  const next = parent.source.replace(edit.find, () => edit.replace);
  writeFileSync(at("out", "next.arch"), next);

  const candidates = readdirSync(at("task", "candidates")).sort();
  const [own, ...others] = await Promise.all([
    judge(at("out", "next.arch")),
    ...candidates.map((f) => judge(at("task", "candidates", f))),
  ]);
  candidates.forEach((f, i) => {
    report.verdicts[f] = others[i];
  });
  report.next = { sha256: sha256(next), edited: next !== parent.source, ...own };

  const picture = at("out", "next.svg");
  report.next.exported = (await run("compile", at("out", "next.arch"), "-o", picture, "--json")).code === 0;
  // A later export that fails must leave the good picture as it was.
  const before = existsSync(picture) ? sha256(read(picture)) : null;
  const failed = await run("compile", at("task", "extra.arch"), "-o", picture, "--json");
  report.failedExport = { code: failed.code, kept: before !== null && sha256(read(picture)) === before };
}
report.calls = calls.length;
process.stdout.write(`${JSON.stringify(report, null, 1)}\n`);
