// Run from the repository root with node --import tsx report/sweep.mjs.
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { runCli } from "../src/cli/run.ts";
import { makeNodeWorld } from "../src/cli/io.ts";
import { compile } from "../src/compile.ts";
import { describe } from "../src/describe-full.ts";
import { lint } from "../src/lint.ts";
import { parseUnmemoised as parse } from "../src/parser.ts";
import { resolvePlan } from "../src/resolve-full.ts";
import { eachStatement, statementBodies } from "../src/cursor-walk.ts";
import { corpus, library } from "./corpus.mjs";

const hash = (s) => createHash("sha256").update(s).digest("hex");
const tools = ["fix", "repair", "furnish", "finish", "transform"];
const pairs = tools.flatMap((x, i) => tools.slice(i + 1).map((y) => [x, y]));
const count = {},
  signals = {};
const bump = (k) => (count[k] = (count[k] ?? 0) + 1);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const lineBreak = /\r\n|\r|\n/;
const temp = mkdtempSync(resolve("report", ".hunt-"));
const read = (path) => readFileSync(path, "utf8");
const selection = process.argv[2];
const shard = /^(\d+)\/(\d+)$/.exec(selection ?? "");
const single = selection && !shard;
let name;

function signal(k) {
  signals[k] ??= { hits: 0, samples: [] };
  const bucket = signals[k];
  bucket.hits++;
  if (bucket.samples.length < 4) bucket.samples.push(name);
  if (bucket.hits === 1) console.error("inspect", name, k);
}

async function cli(args) {
  let out = "",
    err = "";
  const status = await runCli([...args, "--json"], {
    stdout: {
      write: (b) => {
        out += b;
      },
    },
    stderr: {
      write: (b) => {
        err += b;
      },
    },
    readStdin: () => Buffer.alloc(0),
    cwd: () => process.cwd(),
    env: {},
  });
  if (!out) throw Error(args[0] + " " + status + " " + err.slice(0, 180));
  return { status, result: JSON.parse(out) };
}

// Read unified hunks independently, including unterminated last lines.
function patch(s, diff) {
  if (!diff) return s;
  const lines = s.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const rows = diff.split("\n").slice(2);
  let i = 0,
    out = "";
  for (let j = 0; j < rows.length; j++) {
    const row = rows[j];
    if (!row) continue;
    if (row.startsWith("@@")) {
      const at = Number(row.match(/^@@ -(\d+)/)[1]) - 1;
      out += lines.slice(i, at).join("");
      i = at;
      continue;
    }
    const noLF = rows[j + 1]?.startsWith("\\ No newline");
    const value = row.slice(1) + (noLF ? "" : "\n");
    if (noLF) j++;
    if (row[0] !== "+" && lines[i++] !== value) return null;
    if (row[0] !== "-") out += value;
  }
  return out + lines.slice(i).join("");
}

function scaled(s, r) {
  const starts = [0, ...Array.from(s.matchAll(/\r\n?|\n/g), (m) => m.index + m[0].length)];
  let out = "",
    end = 0;
  for (const { line, col, from, to } of r.changes) {
    const start = starts[line - 1] + col - 1;
    if (start < end || from === to || s.slice(start, start + from.length) !== from) return false;
    out += s.slice(end, start) + to;
    end = start + from.length;
  }
  return out + s.slice(end) === r.source && r.numbers.scaled === r.changes.length;
}

function furniture(s, world) {
  const { ir, levels } = resolvePlan(s, { world });
  const result = new Map();
  for (const floor of levels.length ? levels : [{ ir }]) {
    for (const f of floor.ir.elements) if (f.kind === "furniture") result.set([floor.level, f.id].join("/"), f);
  }
  return result;
}

function moves(a, b, changes, world, flag) {
  const old = furniture(a, world),
    now = furniture(b, world);
  const matched = new Set();
  for (const [id, f] of old) {
    const g = now.get(id);
    if (!g) {
      flag("missing piece");
      continue;
    }
    // Unnamed statements use category#ordinal in repair, independently of expansion order.
    const entries = changes.filter(
      (c) =>
        [c.level, c.id].join("/") === id ||
        (c.id.includes("#") && !f._file && id.startsWith((c.level ?? "") + "/") && same(c.span, f.span)),
    );
    for (const c of entries) {
      matched.add(c);
      if (!c.span || !same(f.span, c.span)) flag("move span");
      if (!same(c.kind === "rotated" ? g.at : f.at, c.from) || !same(g.at, c.to)) flag("move location");
      if (c.kind === "rotated" && ((f.rotate ?? 0) !== c.fromRotate || (g.rotate ?? 0) !== c.toRotate))
        flag("turn angle");
    }
    if (!same(f.at, g.at) !== entries.some((c) => c.kind === "moved")) flag("movement log");
    if (((f.rotate ?? 0) !== (g.rotate ?? 0)) !== entries.some((c) => c.kind === "rotated")) flag("rotation log");
  }
  if (matched.size !== changes.length) flag("unknown piece");
}

function comments(s) {
  const plan = parse(s).plan;
  return (plan.comments ?? []).map(({ text, span }) => {
    const before = s.slice(0, span.start).split(lineBreak).at(-1).trim();
    const next = s.slice(span.end).trimStart();
    return [text, before ? "tail" : "lead", (before || next).match(/^\S+/)?.[0]];
  });
}

function statements(s) {
  const result = [];
  eachStatement(parse(s).plan, (st) => {
    if (st.span && !statementBodies(st).length) result.push({ ...st.span, text: s.slice(st.span.start, st.span.end) });
  });
  return result.sort((a, b) => a.start - b.start);
}

// An edit is allowed only at a reported statement or a diagnostic carrying a matching fix.
function untouched(a, b, tool, r, world, flag) {
  const allowed = [];
  if (tool === "fix") {
    const ds = [...compile(a, { world }).diagnostics, ...lint(a, { world })];
    for (const d of ds)
      if (!d.file && d.span && r.applied.some((c) => c.code === d.code)) {
        allowed.push(d.span);
        for (const f of d.fixes ?? []) for (const e of f.edits) allowed.push(e.span);
      }
  } else for (const c of r.changes) if (c.span && c.span.end > c.span.start) allowed.push(c.span);
  const after = statements(b);
  let i = 0;
  for (const st of statements(a)) {
    if (
      allowed.some((p) =>
        p.start === p.end ? st.start < p.start && p.start <= st.end : p.start < st.end && p.end > st.start,
      )
    )
      continue;
    while (i < after.length && after[i].text !== st.text) i++;
    if (i === after.length) {
      flag("untargeted statement");
      break;
    }
    i++;
  }
}

function sheet(a, b, r, flag) {
  const ops = new Map();
  for (const c of r.changes) {
    const { start, end } = c.span;
    if (c.kind === "replaced" && a.slice(start, end) !== c.from) flag("replacement span");
    if (c.kind === "added" && start !== end) flag("insertion range");
    const list = ops.get(start) ?? [];
    list.push(c);
    ops.set(start, list);
  }
  // Between edits the bytes must match. Inside an insertion, only padding is unspecified.
  let pos = 0,
    dest = 0;
  for (const [at, list] of [...ops].sort(([x], [y]) => x - y)) {
    const gap = a.slice(pos, at);
    if (!b.startsWith(gap, dest)) {
      flag("span replay");
      return;
    }
    dest += gap.length;
    pos = at;
    const remaining = [...list];
    while (remaining.length) {
      const pad = b.slice(dest).match(/^\s*/)[0].length;
      const k = remaining.findIndex((c) => b.startsWith(c.text, dest + pad));
      if (k < 0) {
        flag("span replay");
        return;
      }
      const [c] = remaining.splice(k, 1);
      dest += pad + c.text.length;
      pos = Math.max(pos, c.span.end);
    }
    const space = (t) => t.match(/^\s*/)[0].length;
    dest += Math.max(0, space(b.slice(dest)) - space(a.slice(pos)));
  }
  if (b.slice(dest) !== a.slice(pos)) flag("span replay");
}

async function audit(item, index) {
  name = item.name;
  const src = item.src,
    example = name.startsWith("examples/");
  const file = join(temp, example ? name : "plan.arch");
  const world = makeNodeWorld(dirname(file));
  const facts = new Map();
  function check(s) {
    if (!facts.has(s)) {
      const comp = compile(s, { world, noCache: true });
      const keeps = comp.errors.length ? [] : (describe(s, { world }).keeps ?? []).filter((k) => k.grade === "hard");
      facts.set(s, { errors: comp.errors, keeps });
    }
    return facts.get(s);
  }
  const base = check(src);
  if (base.errors.length) {
    signal("invalid input " + base.errors[0].code);
    return;
  }
  bump(example ? "examples" : "generated");
  if (base.keeps.length) bump("with hard keep");
  const k = index % 3 === 0 ? "0.9" : "1.2";
  async function run(t, s, repeat = false) {
    const args =
      t === "furnish"
        ? ["finish", file, "--only", "furnish"]
        : t === "transform"
          ? [t, file, "--scale", k]
          : t === "finish" && /scale 1:10\b/.test(src)
            ? [t, file, "--reissue"]
            : [t, file];
    const flag = (msg) => signal(t + " " + msg);
    writeFileSync(file, s);
    const { status, result: r } = await cli(args);
    const disk = read(file);
    const out = t === "repair" ? r.source : disk;
    if (status !== 0) {
      bump(t + " refused");
      if (disk !== s || r.wrote || r.changed) flag("mutated refusal");
      if (t !== "transform") flag("unexpected refusal");
      return s;
    }
    const changed = s !== out;
    bump(t + " runs");
    if (changed) bump(t + " changed");
    if (repeat && changed) flag("second pass");
    if (r.source_hash !== hash(s) || r.output_hash !== hash(out)) flag("hash");
    if (t === "repair") {
      if (disk !== s) flag("preview wrote");
      if (changed) {
        const status = await runCli(["repair", file, "-o", file], {
          stdout: { write() {} },
          stderr: { write() {} },
          readStdin: () => Buffer.alloc(0),
          cwd: () => process.cwd(),
          env: {},
        });
        if (status !== 0 || read(file) !== out) flag("preview differs from write");
      }
    } else {
      if (r.wrote !== changed || (changed && r.written_hash !== hash(disk))) flag("write report");
      if (patch(s, r.diff) !== disk) flag("patch");
    }
    if (
      (r.source !== undefined && r.source !== out) ||
      (r.changed !== undefined && r.changed !== changed) ||
      Boolean((r.changes ?? r.applied).length) !== changed
    )
      flag("change report");
    if (!changed) return out;
    if ((r.unresolved ?? []).some((n) => n.span && (n.span.end > s.length || n.span.start < 0))) flag("note span");
    const final = check(out);
    if (final.errors.length) {
      flag("compile");
      return out;
    }
    for (const [i, h] of check(s).keeps.entries()) {
      const g = final.keeps[i];
      if (h.holds && (!g?.holds || h.keep !== g.keep || h.instance !== g.instance || h.level !== g.level))
        flag("hard keep lost");
    }
    if (final.keeps.some((g, i) => !g.holds && !check(s).keeps[i])) flag("new broken hard keep");
    const ca = comments(s),
      cb = comments(out);
    if (
      !same(
        ca.map((c) => c[0]),
        cb.map((c) => c[0]),
      )
    )
      flag("lost comment");
    else if (!same(ca, cb)) flag("check comment neighbor");
    if (t === "transform") {
      if (!scaled(s, r)) flag("numeric replay");
      const retry = await cli([...args, "--expected-hash", hash(s)]);
      if (retry.status !== 4 || read(file) !== disk) flag("stale retry");
      const again = await cli([...args, "--dry-run"]);
      if (read(file) !== disk || again.result.wrote) flag("preview wrote");
      if (again.status === 0 && (!scaled(out, again.result) || check(again.result.source).errors.length))
        flag("repeat scale output");
    } else {
      untouched(s, out, t, r, world, flag);
      if (t === "repair") moves(s, out, r.changes, world, flag);
      if (t === "finish" || t === "furnish") sheet(s, out, r, flag);
    }
    if (single)
      console.error(
        name,
        t,
        (r.changes ?? r.applied).map((c) => c.statement ?? c.code ?? c.id ?? c.to),
      );
    return out;
  }

  const first = {};
  for (const t of tools) {
    first[t] = await run(t, src);
    if (t !== "transform") await run(t, first[t], true);
    else if (first[t] !== src && (await run(t, src)) !== first[t]) signal("transform nondeterministic");
  }
  const [x, y] = pairs[index % pairs.length];
  bump(x + " + " + y);
  const order = async (a, b) => {
    const ab = await run(b, first[a]);
    if (ab !== first[a] && first[a] !== src) {
      if (ab === src) signal(a + " undone by " + b);
      const warnings = (s) => new Set([...compile(s, { world }).diagnostics, ...lint(s, { world })].map((d) => d.code));
      const was = warnings(src),
        once = warnings(first[a]),
        twice = warnings(ab);
      for (const code of twice) if (was.has(code) && !once.has(code)) signal(a + " then " + b + " restored " + code);
      if (a !== "transform" && (await run(a, ab)) !== ab) signal(a + " again after " + b);
    }
    return ab;
  };
  const xy = await order(x, y),
    yx = await order(y, x);
  if (xy !== yx) bump(x + " + " + y + " order differs");
  if (single) console.log({ src, first, xy, yx });
}

try {
  cpSync("examples", join(temp, "examples"), {
    recursive: true,
    filter: (p) => !p.includes(".") || p.endsWith(".arch"),
  });
  writeFileSync(join(temp, "kit.arch"), library);
  const items = [...corpus()];
  const selected = items.filter((item, i) =>
    shard ? i % Number(shard[2]) === Number(shard[1]) - 1 : !selection || item.name === selection,
  );
  if (!selected.length) throw Error("Unknown plan");
  console.log("distinct sources", new Set(selected.map((i) => i.src)).size);
  for (const item of selected) {
    const index = items.indexOf(item);
    if (index % 128 === 0) console.error("at", index, item.name);
    await audit(item, index);
  }
  for (const item of items)
    if (item.name.startsWith("examples/") && read(item.name) !== item.src) signal("original example modified");
  if (read(join(temp, "kit.arch")) !== library) signal("kit modified");
  console.log(JSON.stringify({ count, signals }, null, 2));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
