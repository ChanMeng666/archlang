/**
 * Generate `docs/plans/product-roadmap/cards-index.md` and `rulings-index.md` (plus the same rows as
 * `cards-index.json` and `rulings-index.json`): one row per card of
 * `cards.md` and per ruling (RM-D) of `rulings.md`, each linked to the stable `<a id>` anchor its source
 * carries, so an agent finds what is open and what governs it without paging ~470 KB of prose.
 * No totals or counts: a row comes from its own heading or table row, as in `gen-backlog-index.ts`.
 *
 * The card heading is the only home of a card's status:
 * `### <id> · <title> — \`<status>\`[（note）][ · size · model · 依赖 …]`, with the status from
 * {@link CARD_STATUSES}; the line before it (blank lines skipped) is `<a id="<cardAnchor(id)>"></a>`.
 * Every `### ` line is a card, so a group heading inside a section is written `#### `. A closed card may
 * leave a tombstone bullet, `- <id> · <title> → done …`. A ruling is anchored where it is defined:
 * `<a id="rm-dN"></a>` opens the first cell of its table row, or stands on the line above the `### `
 * heading that states it. Anything else (an unknown status, a missing or wrong anchor, a repeated id,
 * an RM-D id with no anchor) throws, so `check:drift` fails on it. `npm run gen:roadmap-index -- --anchors`
 * first writes the missing anchors into the two sources. The parsers and renderers are pure so
 * `test/roadmap-index.test.ts` can regenerate in memory. Run `npm run gen:roadmap-index`.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDirectRun } from "./direct-run.js";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const DIR = "docs/plans/product-roadmap";
export const CARDS = `${DIR}/cards.md`;
export const RULINGS = `${DIR}/rulings.md`;
export const CARDS_INDEX = `${DIR}/cards-index.md`;
export const RULINGS_INDEX = `${DIR}/rulings-index.md`;
/** The same rows as JSON, one record per line, for `jq` and scripts (agents query these, not the tables). */
export const CARDS_JSON = `${DIR}/cards-index.json`;
export const RULINGS_JSON = `${DIR}/rulings-index.json`;

/**
 * The closed status vocabulary of a card heading. `todo`: not started, or some parts done and nobody on
 * the rest (the note names the done parts). `doing`: in progress. `done`: finished. `parked`: shelved
 * until a named trigger or owner word. `dropped`: closed without being done (withdrawn, or folded into
 * another card; the note says which ruling or card).
 */
export const CARD_STATUSES = [
  "todo",
  "doing",
  "done",
  "parked",
  "dropped",
] as const;
export type CardStatus = (typeof CARD_STATUSES)[number];

export interface Card {
  id: string;
  title: string;
  status: CardStatus;
  /** The heading's `依赖 …` segments, verbatim. */
  depends: string;
  /** RM-D ids the heading and body cite, ascending. */
  rulings: string[];
  topic: string;
  anchor: string;
}

export interface Tombstone {
  id: string;
  title: string;
  closed: string;
  anchor?: string;
}

export interface Ruling {
  id: string;
  /** The question cell, or the heading text for a ruling stated by its heading. */
  question: string;
  /** The first bold run of the row's later cells ("" for a heading-stated ruling). */
  ruling: string;
  section: string;
  anchor: string;
  supersedes: string[];
  supersededBy: string[];
}

/** A card id's anchor: lower case, every run outside letters and digits a hyphen (`RM9.49a` → `rm9-49a`). */
export function cardAnchor(id: string): string {
  return id
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
}

export const rulingAnchor = (n: number): string => `rm-d${n}`;

const ANCHOR_LINE = /^<a id="([^"]+)"><\/a>$/;
const CARD_HEADING = /^### (.+?) · (.+?) — `([^`]+)`(.*)$/;
const CARD_ID = /^[A-Z][\w.-]*(?: \+ [A-Z][\w.-]*| [^\s·—]+)?$/;
const TOMBSTONE = /^- ([A-Z][\w.-]*) · (.+?) → (done\b.*)$/;

/** Markdown links to their text, emphasis markers dropped, backticks kept. */
function plain(s: string): string {
  return s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|~~/g, "")
    .trim();
}

/** At most `n` code points, an ellipsis marking a cut; an inline code span the cut opened is dropped. */
function short(s: string, n: number): string {
  const cps = Array.from(s);
  if (cps.length <= n) return s;
  let out = `${cps.slice(0, n - 1).join("")}`;
  if ((out.match(/`/g) ?? []).length % 2 === 1)
    out = out.slice(0, out.lastIndexOf("`"));
  return `${out.trimEnd()}…`;
}

const cell = (s: string): string => s.replace(/[\\|]/g, "\\$&");

/** The text after a leading full-width parenthesised note (nesting respected), and the note itself. */
function splitNote(rest: string): { note: string; after: string } {
  if (!rest.startsWith("（")) return { note: "", after: rest };
  let depth = 0;
  for (let i = 0; i < rest.length; i++) {
    const c = rest.charAt(i);
    if (c === "（") depth++;
    else if (c === "）" && --depth === 0)
      return { note: rest.slice(0, i + 1), after: rest.slice(i + 1) };
  }
  return { note: rest, after: "" };
}

const rulingIds = (text: string): string[] =>
  [...new Set([...text.matchAll(/RM-D(\d+)/g)].map((m) => Number(m[1])))]
    .sort((a, b) => a - b)
    .map((n) => `RM-D${n}`);

/** The previous non-blank line before index `i`, or "". */
function prevNonBlank(lines: readonly string[], i: number): string {
  for (let j = i - 1; j >= 0; j--)
    if ((lines[j] ?? "").trim() !== "") return lines[j] ?? "";
  return "";
}

const linesOf = (src: string): string[] =>
  src.replace(/\r\n/g, "\n").split("\n");

/** Every card and tombstone of `cards.md`, in file order; throws on a malformed heading or anchor. */
export function parseCards(src: string): {
  cards: Card[];
  tombstones: Tombstone[];
} {
  const lines = linesOf(src);
  const cards: Card[] = [];
  const tombstones: Tombstone[] = [];
  const ids = new Set<string>();
  const anchors = new Set<string>();
  let section = "";
  let group = "";
  let fenced = false;
  let body: string[] | null = null;
  const topic = () =>
    [short(plain(section), 40), group ? short(plain(group), 40) : ""]
      .filter(Boolean)
      .join(" / ");
  const closeBody = () => {
    const card = cards[cards.length - 1];
    if (body && card) card.rulings = rulingIds(body.join("\n"));
    body = null;
  };
  lines.forEach((line, i) => {
    if (/^```/.test(line)) fenced = !fenced;
    if (fenced) {
      body?.push(line);
      return;
    }
    const a = ANCHOR_LINE.exec(line);
    if (a) {
      if (anchors.has(a[1] as string))
        throw new Error(`${CARDS}:${i + 1}: anchor ${a[1]} repeats`);
      anchors.add(a[1] as string);
      return;
    }
    if (/^#{1,2} /.test(line)) {
      closeBody();
      if (line.startsWith("## ")) section = line.slice(3);
      group = "";
      return;
    }
    if (line.startsWith("#### ")) {
      closeBody();
      group = line.slice(5);
      return;
    }
    // A thematic break ends a group: the cards after it sit in the section itself.
    if (/^-{3,}\s*$/.test(line)) group = "";
    if (line.startsWith("### ")) {
      closeBody();
      const m = CARD_HEADING.exec(line);
      if (!m) {
        throw new Error(
          `${CARDS}:${i + 1}: a \`### \` line is a card and reads \`### <id> · <title> — \`<status>\` …\`; write a group heading as \`#### \`: ${line}`,
        );
      }
      const [, id, title, status, rest] = m as unknown as [
        string,
        string,
        string,
        string,
        string,
      ];
      if (!CARD_ID.test(id))
        throw new Error(
          `${CARDS}:${i + 1}: \`${id}\` is not a card id: ${line}`,
        );
      if (!(CARD_STATUSES as readonly string[]).includes(status)) {
        throw new Error(
          `${CARDS}:${i + 1}: ${id} has status \`${status}\`; allowed: ${CARD_STATUSES.join(", ")}`,
        );
      }
      const { after } = splitNote(rest);
      if (after !== "" && !/^ ?·/.test(after)) {
        throw new Error(
          `${CARDS}:${i + 1}: ${id}: after the status comes a （note） or \` · \`, not \`${short(after, 30)}\``,
        );
      }
      if (ids.has(id))
        throw new Error(`${CARDS}:${i + 1}: duplicate card id ${id}`);
      ids.add(id);
      const anchor = cardAnchor(id);
      if (prevNonBlank(lines, i) !== `<a id="${anchor}"></a>`) {
        throw new Error(
          `${CARDS}:${i + 1}: ${id} needs \`<a id="${anchor}"></a>\` on the line above its heading`,
        );
      }
      const depends = after
        .split("·")
        .map((s) => s.trim())
        .filter((s) => s.startsWith("依赖"))
        .join("; ");
      cards.push({
        id,
        title,
        status: status as CardStatus,
        depends,
        rulings: [],
        topic: topic(),
        anchor,
      });
      body = [line];
      return;
    }
    const t = TOMBSTONE.exec(line);
    if (t) {
      const [, id, title, closed] = t as unknown as [
        string,
        string,
        string,
        string,
      ];
      if (ids.has(id))
        throw new Error(`${CARDS}:${i + 1}: duplicate card id ${id}`);
      ids.add(id);
      const anchor = cardAnchor(id);
      const linked = prevNonBlank(lines, i) === `<a id="${anchor}"></a>`;
      tombstones.push({ id, title, closed, ...(linked ? { anchor } : {}) });
      return;
    }
    body?.push(line);
  });
  closeBody();
  return { cards, tombstones };
}

/** The cells of a table row, the `\|` escape undone. */
function cells(row: string): string[] {
  return row
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.replace(/\\\|/g, "|").trim());
}

const SUPERSEDES =
  /(?<![不可])(?:推翻|取代|作废)了?\s*(?:所有者的\s*)?RM-D(\d+)/g;
const SUPERSEDED_BY =
  /(?:已由|已被|由|被)\s*(?:所有者的\s*)?RM-D(\d+)(?:（[^）]*）)?\s*(?:推翻|取代|作废)/g;

/** Every ruling of `rulings.md`, ascending; throws unless RM-D1…RM-Dmax each have exactly one anchor. */
export function parseRulings(src: string): Ruling[] {
  const lines = linesOf(src);
  const byId = new Map<number, Ruling & { text: string }>();
  let section = "";
  let header: string[] = [];
  let fenced = false;
  lines.forEach((line, i) => {
    if (/^```/.test(line)) fenced = !fenced;
    if (fenced) return;
    if (/^#{2,3} /.test(line)) {
      section = line.replace(/^#+ /, "");
      return;
    }
    const own = ANCHOR_LINE.exec(line);
    if (own) {
      const n = /^rm-d(\d+)$/.exec(own[1] as string);
      if (!n) return;
      const next = lines.slice(i + 1).find((l) => l.trim() !== "") ?? "";
      if (!next.startsWith("### "))
        throw new Error(
          `${RULINGS}:${i + 1}: ${own[1]} stands above no \`### \` heading`,
        );
      add(
        Number(n[1]),
        plain(next.slice(4).replace(/^\d+(?:\.\d+)? /, "")),
        "",
        next.slice(4),
        "",
        i,
      );
      return;
    }
    const legacy = /<a name="(rm-d\d+)">/.exec(line);
    if (legacy)
      throw new Error(
        `${RULINGS}:${i + 1}: write ${legacy[1]} as \`<a id="${legacy[1]}"></a>\`, once`,
      );
    if (!line.startsWith("|")) {
      const stray = /<a id="(rm-d\d+)"><\/a>/.exec(line);
      if (stray)
        throw new Error(
          `${RULINGS}:${i + 1}: anchor ${stray[1]} is neither a table row's first cell nor its own line`,
        );
      return;
    }
    const cs = cells(line);
    if (/^\|\s*:?-{3,}/.test(lines[i + 1] ?? "")) {
      header = cs;
      return;
    }
    if (/^\|\s*:?-{3,}/.test(line)) return;
    const first = cs[0] ?? "";
    const anchored = [...first.matchAll(/<a id="rm-d(\d+)"><\/a>/g)].map((m) =>
      Number(m[1]),
    );
    const named = [...first.matchAll(/RM-D(\d+)/g)].map((m) => Number(m[1]));
    for (const n of named) {
      const r = byId.get(n);
      if (anchored.includes(n)) continue;
      if (r) {
        r.text += `\n${line}`;
        continue;
      }
      throw new Error(
        `${RULINGS}:${i + 1}: RM-D${n} is defined here without \`<a id="${rulingAnchor(n)}"></a>\``,
      );
    }
    // The question is the 问题 (or 依据, 内容) column; the ruling is the 裁定 or 决定 column, cut to its
    // first bold phrase. A table with no such column (`| # | 内容 | 状态 |`) states the ruling as its 内容.
    const col = (re: RegExp) => header.findIndex((h) => re.test(h));
    const q = col(/^(问题|依据|内容)/) === -1 ? 1 : col(/^(问题|依据|内容)/);
    const r = col(/^(裁定|决定)/);
    const decision = r === -1 ? "" : (cs[r] ?? "");
    const ruling = /\*\*(.+?)\*\*/.exec(decision)?.[1] ?? decision;
    for (const n of anchored)
      add(n, plain(cs[q] ?? ""), plain(ruling), section, line, i);
  });

  function add(
    n: number,
    question: string,
    ruling: string,
    sec: string,
    text: string,
    i: number,
  ): void {
    if (byId.has(n))
      throw new Error(`${RULINGS}:${i + 1}: RM-D${n} has a second anchor`);
    const s = /^(\d+(?:\.\d+)?)\.? /.exec(sec)?.[1];
    byId.set(n, {
      id: `RM-D${n}`,
      question,
      ruling,
      section: s ? `§${s}` : short(plain(sec), 30),
      anchor: rulingAnchor(n),
      supersedes: [],
      supersededBy: [],
      text,
    });
  }

  const max = Math.max(
    0,
    ...[...src.matchAll(/RM-D(\d+)/g)].map((m) => Number(m[1])),
  );
  const missing: string[] = [];
  for (let n = 1; n <= max; n++) if (!byId.has(n)) missing.push(`RM-D${n}`);
  if (missing.length > 0) {
    throw new Error(
      `${RULINGS}: no \`<a id="rm-dN"></a>\` anchor for ${missing.join(", ")} (\`npm run gen:roadmap-index -- --anchors\`)`,
    );
  }
  const link = (from: number, to: number) => {
    if (from === to || !byId.has(to)) return;
    const a = byId.get(from) as Ruling;
    const b = byId.get(to) as Ruling;
    if (!a.supersedes.includes(b.id)) a.supersedes.push(b.id);
    if (!b.supersededBy.includes(a.id)) b.supersededBy.push(a.id);
  };
  for (const [n, r] of byId) {
    for (const m of r.text.matchAll(SUPERSEDES)) link(n, Number(m[1]));
    for (const m of r.text.matchAll(SUPERSEDED_BY)) link(Number(m[1]), n);
  }
  const num = (id: string) => Number(id.slice(4));
  return [...byId.keys()]
    .sort((a, b) => a - b)
    .map((n) => {
      const { text: _text, ...r } = byId.get(n) as Ruling & { text: string };
      r.supersedes.sort((a, b) => num(a) - num(b));
      r.supersededBy.sort((a, b) => num(a) - num(b));
      return r;
    });
}

const HEADER = (src: string) =>
  `<!-- GENERATED by \`npm run gen:roadmap-index\` from ${src}; do not edit -->`;

export function renderCardsIndex({
  cards,
  tombstones,
}: {
  cards: Card[];
  tombstones: Tombstone[];
}): string {
  return [
    "# Card index (product roadmap)",
    "",
    HEADER("docs/plans/product-roadmap/cards.md"),
    "",
    "One row per card, in source order within each table. Closed records are grouped at the end.",
    `A card's status lives only in its heading (${CARD_STATUSES.map((s) => `\`${s}\``).join(", ")}); the order of work is \`v3.md\` §3.`,
    "Depends is the heading's `依赖` text; Rulings are the RM-D ids the card cites ([rulings-index.md](rulings-index.md)).",
    "",
    "| Id | Title | Status | Depends | Rulings | Topic | Card |",
    "|---|---|---|---|---|---|---|",
    ...cards.map(
      (c) =>
        `| ${cell(c.id)} | ${cell(c.title)} | \`${c.status}\` | ${cell(c.depends)} | ${c.rulings.join(" ")} | ${cell(c.topic)} | [↗](cards.md#${c.anchor}) |`,
    ),
    "",
    "## Closed cards (tombstones)",
    "",
    "A closed card's body moved to the private lab; its tombstone line stays in `cards.md`.",
    "",
    "| Id | Title | Closed |",
    "|---|---|---|",
    ...tombstones.map((t) => {
      const evidence = plain(t.closed).match(/#\d+|`[0-9a-f]{7,40}`/g) ?? [];
      const note = t.anchor
        ? [`[done](cards.md#${t.anchor})`, ...evidence].join(" ")
        : cell(short(plain(t.closed), 70));
      return `| ${cell(t.id)} | ${cell(t.title)} | ${note} |`;
    }),
    "",
  ].join("\n");
}

/** A JSON array with one record per line: valid for `jq`, readable by line, and diffable. */
function jsonLines(note: string, key: string, rows: readonly object[]): string {
  const body = rows.map((r) => `    ${JSON.stringify(r)}`).join(",\n");
  return `{\n  "generated": ${JSON.stringify(note)},\n  "${key}": [\n${body}\n  ]\n}\n`;
}

/** The card index as JSON. A tombstone is a `done` record with `archived: true` (its body is in the lab). */
export function renderCardsJson({
  cards,
  tombstones,
}: {
  cards: Card[];
  tombstones: Tombstone[];
}): string {
  return jsonLines(
    "npm run gen:roadmap-index from docs/plans/product-roadmap/cards.md; do not edit",
    "cards",
    [
      ...cards.map((c) => ({
        id: c.id,
        title: c.title,
        status: c.status,
        depends: c.depends,
        rulings: c.rulings,
        topic: c.topic,
        anchor: c.anchor,
      })),
      ...tombstones.map((t) => ({
        id: t.id,
        title: t.title,
        status: "done",
        archived: true,
        closed: t.closed,
        ...(t.anchor ? { anchor: t.anchor } : {}),
      })),
    ],
  );
}

export function renderRulingsJson(rulings: readonly Ruling[]): string {
  return jsonLines(
    "npm run gen:roadmap-index from docs/plans/product-roadmap/rulings.md; do not edit",
    "rulings",
    rulings,
  );
}

export function renderRulingsIndex(rulings: readonly Ruling[]): string {
  return [
    "# Ruling index (RM-D)",
    "",
    HEADER("docs/plans/product-roadmap/rulings.md"),
    "",
    "One row per ruling, by number. Question and Ruling are cut from the ruling's table row (the ruling is its",
    "first bold phrase); a ruling stated by its section heading shows that heading. Supersedes and Superseded by",
    "list only what a ruling's own row says with 推翻, 取代 or 作废 and an RM-D id; most of them are partial, so read",
    "the row. Who ruled (owner or delegated) is in the section heading.",
    "",
    "| Id | Question | Ruling | Section | Supersedes | Superseded by | Row |",
    "|---|---|---|---|---|---|---|",
    ...rulings.map(
      (r) =>
        `| ${r.id} | ${cell(short(r.question, 70))} | ${cell(short(r.ruling, 70))} | ${cell(r.section)} | ${r.supersedes.join(" ")} | ${r.supersededBy.join(" ")} | [↗](rulings.md#${r.anchor}) |`,
    ),
    "",
  ].join("\n");
}

/**
 * Write the missing anchors into the sources: `<a id>` above each `### ` card heading of `cards.md`;
 * in `rulings.md`, into the first cell of the first table row naming an unanchored RM-D id, or above the
 * first `### ` heading naming one that no row defines. Returns the new texts (unchanged when complete).
 */
export function withAnchors(
  cardsSrc: string,
  rulingsSrc: string,
): { cards: string; rulings: string } {
  const eol = cardsSrc.includes("\r\n") ? "\r\n" : "\n";
  const out: string[] = [];
  const cl = linesOf(cardsSrc);
  let fenced = false;
  cl.forEach((line, i) => {
    if (/^```/.test(line)) fenced = !fenced;
    const m =
      !fenced && line.startsWith("### ") ? /^### (.+?) · /.exec(line) : null;
    if (m) {
      const want = `<a id="${cardAnchor(m[1] as string)}"></a>`;
      if (prevNonBlank(cl, i) !== want) out.push(want, "");
    }
    out.push(line);
  });

  const rl = linesOf(rulingsSrc);
  const has = new Set(
    [...rulingsSrc.matchAll(/<a id="rm-d(\d+)"><\/a>/g)].map((m) =>
      Number(m[1]),
    ),
  );
  const rows = new Set<number>();
  for (const l of rl)
    if (l.startsWith("|"))
      for (const m of (cells(l)[0] ?? "").matchAll(/RM-D(\d+)/g))
        rows.add(Number(m[1]));
  const rout: string[] = [];
  for (const line of rl) {
    if (line.startsWith("|")) {
      const first = cells(line)[0] ?? "";
      const add = [
        ...new Set([...first.matchAll(/RM-D(\d+)/g)].map((m) => Number(m[1]))),
      ].filter((n) => !has.has(n));
      if (add.length > 0) {
        for (const n of add) has.add(n);
        rout.push(
          line.replace(
            /^\| ?/,
            `| ${add.map((n) => `<a id="${rulingAnchor(n)}"></a>`).join("")}`,
          ),
        );
        continue;
      }
    } else if (line.startsWith("### ")) {
      const add = [
        ...new Set([...line.matchAll(/RM-D(\d+)/g)].map((m) => Number(m[1]))),
      ].filter((n) => !has.has(n) && !rows.has(n));
      for (const n of add) {
        has.add(n);
        rout.push(`<a id="${rulingAnchor(n)}"></a>`, "");
      }
    }
    rout.push(line);
  }
  const reol = rulingsSrc.includes("\r\n") ? "\r\n" : "\n";
  return { cards: out.join(eol), rulings: rout.join(reol) };
}

export function main(argv: readonly string[] = []): void {
  const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
  if (argv.includes("--anchors")) {
    const r = withAnchors(read(CARDS), read(RULINGS));
    writeFileSync(resolve(ROOT, CARDS), r.cards);
    writeFileSync(resolve(ROOT, RULINGS), r.rulings);
  }
  const parsed = parseCards(read(CARDS));
  const rulings = parseRulings(read(RULINGS));
  writeFileSync(resolve(ROOT, CARDS_INDEX), renderCardsIndex(parsed));
  writeFileSync(resolve(ROOT, RULINGS_INDEX), renderRulingsIndex(rulings));
  writeFileSync(resolve(ROOT, CARDS_JSON), renderCardsJson(parsed));
  writeFileSync(resolve(ROOT, RULINGS_JSON), renderRulingsJson(rulings));
  process.stdout.write(
    `✓ generated ${parsed.cards.length + parsed.tombstones.length} rows in ${CARDS_INDEX}, ${rulings.length} in ${RULINGS_INDEX}\n`,
  );
}

// Run only when invoked directly (not when imported by check:drift or the test).
if (isDirectRun(import.meta.url)) main(process.argv.slice(2));
