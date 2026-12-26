/**
 * `npx tsx scripts/digest-moves.ts --old <dir>`: says, for every pinned digest row this tree moves,
 * WHAT moved in the text the digest stands for, and whether that is only the printed rounding of a
 * negative half (cards RM1.5a/b, backlog M.9, RM-D135: a half rounds away from zero, so `-896.565`
 * prints `-896.57` where it printed `-896.56`).
 *
 * How: `digest:preview` is run on this tree and on `--old` (a checkout of the tree the pins were
 * taken on) with `scripts/digest-moves/record-payloads.mjs` loaded, which keeps the text behind
 * every SHA-256 the tests take. A moved row's pinned digest is then the old tree's text and its
 * measured digest the new tree's. The two texts are cut into numbers, 64-hex digests and the rest:
 *
 *  - the rest must be the same, character for character;
 *  - a digest that differs is opened and compared the same way (a digest of digests);
 *  - a number that differs must be NEGATIVE in both, differ by exactly ONE in its last printed
 *    place, lie FURTHER from zero in the new text, and stand in drawing output: inside a markup
 *    tag (SVG), alone on a line (DXF), or in a PDF content stream.
 *
 * Anything else makes the row NOT ELIGIBLE, with the first reason found. A number that changes in
 * `describe()`, `lint()` or a diagnostic is JSON, not drawing output, so it is not eligible either.
 * What the texts cannot show is that the unrounded value was exactly on a half: the rule above is
 * its whole printed trace, and the only formatter change on the branch is how a half rounds.
 *
 * Output: a tab-separated list on stdout or `--out <file>` (row, pinned, now, numbers moved, largest
 * difference, verdict, reason), eligible rows first. Exit 0 when every moved row is eligible, 1 when
 * one is not, 2 when the preview could not run. Flags: `--old <dir>` (required), `--new <dir>`
 * (default this checkout), `--jobs <n>` (default 1), `--store <dir>` (where the texts are kept;
 * default a fresh temporary directory, which is left in place), `--only <substring>` (passed on),
 * `--reuse-old` (the old tree's texts are in the store already), `--reuse` (both are: judge again),
 * `--pairs <file>` (a JSON list of [name, old digest, new digest] to judge as well: a law that holds its
 * digests in a table and fails as one assertion is a failure in the preview, not rows).
 */

import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const values = (name: string): string[] => argv.flatMap((a, i) => (argv[i - 1] === name ? [a] : []));
const OLD = values("--old")[0];
if (!OLD) {
  console.error("digest-moves: --old <dir> is required (a checkout of the tree the pins were taken on)");
  process.exit(2);
}
const NEW = resolve(values("--new")[0] ?? join(HERE, ".."));
const STORE = resolve(values("--store")[0] ?? mkdtempSync(join(tmpdir(), "digest-moves-")));
const JOBS = values("--jobs")[0] ?? "1";
const HOOK = pathToFileURL(join(HERE, "digest-moves", "record-payloads.mjs")).href;

const oldStore = join(STORE, "old");
const newStore = join(STORE, "new");

interface Moved {
  file: string;
  test: string;
  where?: string;
  pinned: string;
  now: string;
}

/** Run `digest:preview --json --no-replay` on `root`, keeping the hashed texts under `store`; its moved rows. */
function preview(root: string, store: string): Moved[] {
  const args = [
    "tsx",
    join(NEW, "scripts", "digest-preview.ts"),
    "--json",
    "--no-replay",
    "--jobs",
    JOBS,
    "--root",
    root,
  ];
  for (const only of values("--only")) args.push("--only", only);
  // The report goes to a file: a pipe can lose the end of a long line when the preview exits.
  const report = join(STORE, `preview-${store === oldStore ? "old" : "new"}.json`);
  const fd = openSync(report, "w");
  const run = spawnSync("npx", args, {
    cwd: NEW,
    stdio: ["ignore", fd, "inherit"],
    env: {
      ...process.env,
      DIGEST_PAYLOAD_DIR: store,
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import ${HOOK}`,
    },
  });
  closeSync(fd);
  if (run.status === 2 || run.status === null) {
    console.error(`digest-moves: digest:preview could not run on ${root} (exit ${run.status})`);
    process.exit(2);
  }
  const line = readFileSync(report, "utf8").trim().split("\n").at(-1) ?? "";
  return (JSON.parse(line) as { moved: Moved[] }).moved;
}

if (!argv.includes("--reuse") && !argv.includes("--reuse-old")) preview(resolve(OLD), oldStore);
const moved = argv.includes("--reuse")
  ? (JSON.parse(readFileSync(join(STORE, "moved.json"), "utf8")) as Moved[])
  : preview(NEW, newStore);
if (!argv.includes("--reuse")) writeFileSync(join(STORE, "moved.json"), JSON.stringify(moved));

const textOf = (store: string, hex: string): string | undefined => {
  const file = join(store, `${hex}.gz`);
  return existsSync(file) ? gunzipSync(readFileSync(file)).toString("latin1") : undefined;
};

const TOKEN = /[0-9a-f]{64}|-?\d+(?:\.\d+)?/g;
interface Token {
  text: string;
  at: number;
}
const tokens = (s: string): Token[] => [...s.matchAll(TOKEN)].map((m) => ({ text: m[0], at: m.index }));
const skeleton = (s: string): string => s.replace(TOKEN, (m) => (m.length === 64 ? "@" : "#"));

/** `a` and `b` as integers of their last printed place, with that place's number of decimals. */
function scaled(a: string, b: string): { a: bigint; b: bigint; places: number } {
  const dec = (s: string) => (s.includes(".") ? s.length - s.indexOf(".") - 1 : 0);
  const places = Math.max(dec(a), dec(b));
  const int = (s: string) => BigInt(s.replace(".", "") + "0".repeat(places - dec(s)));
  return { a: int(a), b: int(b), places };
}

/** Is the number at `at` in drawing output: inside a markup tag, alone on a line, or in a PDF stream? */
function drawn(text: string, at: number, length: number): boolean {
  if (text.lastIndexOf("<", at) > text.lastIndexOf(">", at)) return true; // an SVG attribute or tag
  const before = text.slice(Math.max(0, at - 2), at);
  const after = text.slice(at + length, at + length + 2);
  const breaks = (s: string, end: boolean) => (end ? /^(\r?\n|\\n|\\r)/.test(s) || s === "" : /(\n|\\n)$/.test(s));
  if (breaks(before, false) && breaks(after, true)) return true; // a DXF group value
  const stream = text.lastIndexOf("stream", at);
  return stream >= 0 && stream > text.lastIndexOf("endstream", at) && text.lastIndexOf("%PDF", at) >= 0;
}

interface Verdict {
  numbers: number;
  largest: number;
  reason?: string;
}

function compare(oldHex: string, newHex: string, depth = 0): Verdict {
  const a = textOf(oldStore, oldHex);
  const b = textOf(newStore, newHex);
  if (a === undefined)
    return { numbers: 0, largest: 0, reason: `the old tree never took the digest ${oldHex.slice(0, 8)}` };
  if (b === undefined)
    return { numbers: 0, largest: 0, reason: `the new tree never took the digest ${newHex.slice(0, 8)}` };
  if (skeleton(a) !== skeleton(b)) {
    const [sa, sb] = [skeleton(a), skeleton(b)];
    let i = 0;
    while (i < sa.length && sa[i] === sb[i]) i++;
    const cut = (s: string) => JSON.stringify(s.slice(Math.max(0, i - 40), i + 40));
    return { numbers: 0, largest: 0, reason: `text other than a number differs: ${cut(sa)} became ${cut(sb)}` };
  }
  const [ta, tb] = [tokens(a), tokens(b)];
  const out: Verdict = { numbers: 0, largest: 0 };
  for (let i = 0; i < ta.length; i++) {
    const [x, y] = [ta[i]!, tb[i]!];
    if (x.text === y.text) continue;
    if (x.text.length === 64) {
      if (depth > 6) return { ...out, reason: "digests nest deeper than six" };
      const inner = compare(x.text, y.text, depth + 1);
      out.numbers += inner.numbers;
      out.largest = Math.max(out.largest, inner.largest);
      if (inner.reason) return { ...out, reason: inner.reason };
      continue;
    }
    out.numbers++;
    const n = scaled(x.text, y.text);
    const diff = Math.abs(Number(y.text) - Number(x.text));
    out.largest = Math.max(out.largest, diff);
    const where = JSON.stringify(a.slice(Math.max(0, x.at - 30), x.at + x.text.length + 10));
    const says = `${x.text} became ${y.text}`;
    if (out.reason) continue;
    if (!(n.a < 0n && n.b < 0n)) out.reason = `${says}: not negative in both (${where})`;
    else if (n.b - n.a !== -1n) out.reason = `${says}: not one in the last place, away from zero (${where})`;
    else if (!drawn(a, x.at, x.text.length)) out.reason = `${says}: outside drawing output (${where})`;
  }
  return out;
}

// Further pairs to judge, for a law that holds its digests in a table and fails as one assertion
// (so the preview reports a failure, not rows): `--pairs <file>`, a JSON list of [name, old, new].
const pairs = values("--pairs").flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as [string, string, string][]);
for (const [test, pinned, now] of pairs) moved.push({ file: "(pair)", test, pinned, now });

const rows = moved.map((m) => {
  const v = compare(m.pinned, m.now);
  const reason = v.reason ?? (v.numbers === 0 ? "the two texts are the same" : undefined);
  return { name: `${m.file} > ${m.test}${m.where ? ` ${m.where}` : ""}`, ...m, ...v, reason };
});
rows.sort((p, q) => Number(p.reason !== undefined) - Number(q.reason !== undefined));
const lines = [
  "row\tpinned\tnow\tnumbers moved\tlargest difference\tverdict\treason",
  ...rows.map((r) =>
    [
      r.name.replace(/\s+/g, " "),
      r.pinned,
      r.now,
      r.numbers,
      r.largest.toFixed(4),
      r.reason ? "NOT ELIGIBLE" : "eligible",
      (r.reason ?? "").replace(/\s+/g, " "),
    ].join("\t"),
  ),
];
const outFile = values("--out")[0];
if (outFile) writeFileSync(outFile, `${lines.join("\n")}\n`);
else console.log(lines.join("\n"));
const bad = rows.filter((r) => r.reason !== undefined).length;
console.error(
  `digest-moves: ${rows.length} moved rows, ${rows.length - bad} eligible, ${bad} not eligible (texts kept in ${STORE})`,
);
process.exit(bad > 0 ? 1 : 0);
