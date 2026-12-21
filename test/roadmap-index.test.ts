/**
 * The product roadmap keeps a card's status only in its heading, from a closed vocabulary, and its two
 * generated indexes (`cards-index.md`, `rulings-index.md`) list exactly the cards and RM-D rulings, each
 * linked to an `<a id>` anchor that exists (context-governance cards KS4, KS5). Staleness of the indexes is
 * also `check:drift`'s job; this suite proves the grammar guards are not vacuous and that every link into
 * `cards.md` or `rulings.md` from `docs/plans/` lands on an anchor or a heading.
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { describe, expect, it } from "vitest";
import { parseEntries } from "../scripts/gen-backlog-index.js";
import {
  CARD_STATUSES,
  CARDS,
  CARDS_INDEX,
  CARDS_JSON,
  cardAnchor,
  parseCards,
  parseRulings,
  RULINGS,
  RULINGS_INDEX,
  RULINGS_JSON,
  renderCardsIndex,
  renderCardsJson,
  renderRulingsIndex,
  renderRulingsJson,
  withAnchors,
} from "../scripts/gen-roadmap-index.js";
import { records } from "../scripts/lookup.js";

const read = (p: string): string =>
  readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const cards = read(CARDS);
const rulings = read(RULINGS);

describe("on-demand roadmap lookup", () => {
  const index = records(read);

  it("finds every indexed id in the right source, including archived cards", () => {
    const { cards: active, tombstones } = parseCards(cards);
    for (const [file, entries] of [
      [CARDS, [...active, ...tombstones]],
      [RULINGS, parseRulings(rulings)],
      ["docs/backlog.md", parseEntries(read("docs/backlog.md"))],
    ] as const) {
      for (const { id } of entries) {
        const hits = index.get(id.toUpperCase()) ?? [];
        expect(
          hits.filter((hit) => hit.startsWith(`${file}:`)),
          id,
        ).toHaveLength(1);
      }
    }
  });

  it("keeps continuation rows and heading decisions, stopping before the next record", () => {
    const table = index.get("RM-D49")?.join("");
    expect(table).toContain("RM-D49 ⑥");
    expect(table).not.toContain('id="rm-d50"');
    expect(index.get("RM-D188")?.join("")).toContain("### 6.77");
    expect(index.get("RM-D188")?.join("")).not.toContain("### 6.78");
    expect(index.get("NEXT")?.join("")).not.toContain("## 3.");
    expect(index.get("ORDER")?.join("")).not.toContain("## 4.");
  });

  it("matches whole ids, ignores fenced headings and returns both sources for a collision", () => {
    const fixture = [
      "### ZZ1 · one",
      "```",
      "### ZZ2 · text",
      "```",
      "### ZZ10 · ten",
    ].join("\r\n");
    const results = records((file) =>
      file === CARDS || file === "docs/backlog.md" ? fixture : read(file),
    );
    expect(results.get("ZZ1")).toHaveLength(2);
    expect(results.get("ZZ1")?.[0]).toBe(
      `${CARDS}:1\n### ZZ1 · one\n\`\`\`\n### ZZ2 · text\n\`\`\``,
    );
    expect(results.has("ZZ2")).toBe(false);
  });
});

/** One well-formed card, for the negative cases. */
const card = (heading: string, id = "ZZ9.1"): string =>
  `\n<a id="${cardAnchor(id)}"></a>\n\n${heading}\n\nbody\n`;

describe("cards.md headings", () => {
  const parsed = parseCards(cards);

  it("parse: every `### ` line is a card with a status from the closed vocabulary", () => {
    const h3 = cards.split("\n").filter((l) => l.startsWith("### "));
    expect(parsed.cards.length).toBeGreaterThan(100);
    expect(parsed.cards).toHaveLength(h3.length);
    for (const c of parsed.cards)
      expect(CARD_STATUSES as readonly string[], c.id).toContain(c.status);
  });

  it("refuses a status outside the vocabulary, a heading with no status, and a group heading at `### `", () => {
    expect(() =>
      parseCards(cards + card("### ZZ9.1 · A thing — `基线已记录`")),
    ).toThrow(/status/);
    expect(() =>
      parseCards(cards + card("### ZZ9.1 · A thing — `blocked` · 1 日")),
    ).toThrow(/status/);
    expect(() =>
      parseCards(cards + card("### ZZ9.1 · A thing — 见 `../x.md`，`todo`")),
    ).toThrow(/is a card/);
    expect(() => parseCards(`${cards}\n### 第 8 轨（视觉）· 阶段 Z\n`)).toThrow(
      /####/,
    );
    expect(() =>
      parseCards(
        cards + card("### ZZ9.1 · A thing — 第一步 `done`，第二步 `todo`"),
      ),
    ).toThrow();
    expect(() =>
      parseCards(cards + card("### ZZ9.1 · A thing — `todo` 第二步 · 1 日")),
    ).toThrow(/note/);
    expect(() =>
      parseCards(`${cards}\n#### 第 8 轨（视觉）· 阶段 Z\n`),
    ).not.toThrow();
    expect(
      parseCards(
        cards +
          card(
            "### ZZ9.1 · A thing — `todo`（1a 已做） · 1 日 · opus · 依赖 RM9.8",
          ),
      ).cards.at(-1),
    ).toMatchObject({ id: "ZZ9.1", status: "todo", depends: "依赖 RM9.8" });
  });

  it("links retained anchors, accepts older unanchored records and guards closed ids against reuse", () => {
    const record = "- ZZ1 · Old → done (lab)";
    const src = `<a id="zz1"></a>\n\n${record}\n- ZZ2 · Earlier → done (lab)`;
    const index = renderCardsIndex(parseCards(src));
    expect(index).toContain("[done](cards.md#zz1)");
    expect(index).not.toContain("cards.md#zz2");
    expect(() => parseCards(`${src}\n${record}`)).toThrow(/duplicate/);
    expect(() =>
      parseCards(src + card("### ZZ2 · Again — `todo`", "ZZ2")),
    ).toThrow(/duplicate/);
  });

  it("refuses a card with no anchor, a wrong anchor, or an id seen before", () => {
    expect(() =>
      parseCards(`${cards}\n### ZZ9.1 · A thing — \`todo\`\n`),
    ).toThrow(/<a id="zz9-1">/);
    expect(() =>
      parseCards(
        `${cards}\n<a id="zz9-2"></a>\n\n### ZZ9.1 · A thing — \`todo\`\n`,
      ),
    ).toThrow(/zz9-1/);
    const first = parsed.cards[0]?.id as string;
    expect(() =>
      parseCards(cards + card(`### ${first} · Again — \`todo\``, first)),
    ).toThrow(/anchor|duplicate/);
  });

  it("files a card under its section and the `####` group above it, and a `---` break ends the group", () => {
    const src = [
      "## S",
      "",
      "#### G",
      card("### ZZ9.1 · In the group — `todo`"),
      "---",
      card("### ZZ9.2 · After the break — `todo`", "ZZ9.2"),
    ].join("\n");
    expect(parseCards(src).cards.map((c) => [c.id, c.topic])).toEqual([
      ["ZZ9.1", "S / G"],
      ["ZZ9.2", "S"],
    ]);
  });

  it("derives anchors from ids the way the existing links spell them", () => {
    expect(
      ["RM9.49a", "PS-F1", "EMB.4", "CR11b + RM3.2"].map(cardAnchor),
    ).toEqual(["rm9-49a", "ps-f1", "emb-4", "cr11b-rm3-2"]);
  });

  it("`--anchors` adds exactly the missing anchors and is idempotent on the committed files", () => {
    expect(withAnchors(cards, rulings)).toEqual({ cards, rulings });
    const bare = `${cards}\n### ZZ9.1 · A thing — \`todo\`\n`;
    const fixed = withAnchors(bare, rulings).cards;
    expect(fixed).toBe(
      `${cards}\n<a id="zz9-1"></a>\n\n### ZZ9.1 · A thing — \`todo\`\n`,
    );
    expect(() => parseCards(fixed)).not.toThrow();
  });
});

describe("rulings.md anchors", () => {
  const parsed = parseRulings(rulings);

  it("anchor every RM-D id from 1 to the highest, once", () => {
    const max = Math.max(
      ...[...rulings.matchAll(/RM-D(\d+)/g)].map((m) => Number(m[1])),
    );
    expect(max).toBeGreaterThan(200);
    expect(parsed.map((r) => r.id)).toEqual(
      Array.from({ length: max }, (_, i) => `RM-D${i + 1}`),
    );
  });

  it("refuses a ruling row without its anchor, and a second anchor", () => {
    expect(() =>
      parseRulings(rulings.replace('<a id="rm-d129"></a>', "")),
    ).toThrow(/RM-D129/);
    expect(() =>
      parseRulings(
        `${rulings}\n| <a id="rm-d1"></a>RM-D1 | again | **no** |\n`,
      ),
    ).toThrow(/second anchor/);
    expect(() =>
      parseRulings(`${rulings}\n| ZZ | a row that names RM-D999 | **x** |\n`),
    ).toThrow(/RM-D999/);
    expect(() => parseRulings(`${rulings}\n<a name="rm-d187"></a>\n`)).toThrow(
      /<a id="rm-d187">/,
    );
  });

  it("reads supersession only from a ruling's own row, both ways", () => {
    const src = [
      "### 6.1 t",
      "",
      "| # | 问题 | 裁定 |",
      "|---|---|---|",
      '| <a id="rm-d1"></a>RM-D1 | q1 | **yes**（已由 RM-D3 推翻） |',
      '| <a id="rm-d2"></a>RM-D2 | q2 | **no**，一句话可推翻 |',
      '| <a id="rm-d3"></a>RM-D3 | q3 | **推翻 RM-D1**，不推翻 RM-D2 |',
      "",
    ].join("\n");
    const r = parseRulings(src);
    expect(
      r.map((x) => [x.id, x.ruling, x.supersedes, x.supersededBy]),
    ).toEqual([
      ["RM-D1", "yes", [], ["RM-D3"]],
      ["RM-D2", "no", [], []],
      ["RM-D3", "推翻 RM-D1", ["RM-D1"], []],
    ]);
  });
});

describe("the generated indexes", () => {
  it("equal the generator output (run `npm run gen:roadmap-index`)", () => {
    expect(read(CARDS_INDEX)).toBe(renderCardsIndex(parseCards(cards)));
    expect(read(RULINGS_INDEX)).toBe(renderRulingsIndex(parseRulings(rulings)));
    expect(read(CARDS_JSON)).toBe(renderCardsJson(parseCards(cards)));
    expect(read(RULINGS_JSON)).toBe(renderRulingsJson(parseRulings(rulings)));
  });

  it("carry the same ids as JSON as the tables, each id once", () => {
    const parsed = parseCards(cards);
    const json = JSON.parse(read(CARDS_JSON)) as { cards: { id: string }[] };
    const ids = json.cards.map((c) => c.id);
    expect(ids).toEqual(
      [...parsed.cards, ...parsed.tombstones].map((c) => c.id),
    );
    expect(new Set(ids).size).toBe(ids.length);
    const r = JSON.parse(read(RULINGS_JSON)) as { rulings: { id: string }[] };
    expect(r.rulings.map((x) => x.id)).toEqual(
      parseRulings(rulings).map((x) => x.id),
    );
  });

  it("link every row to an anchor the source carries", () => {
    for (const [index, src, file] of [
      [CARDS_INDEX, cards, "cards.md"],
      [RULINGS_INDEX, rulings, "rulings.md"],
    ] as const) {
      const targets = [
        ...read(index).matchAll(
          new RegExp(`\\]\\(${file.replace(".", "\\.")}#([^)]+)\\)`, "g"),
        ),
      ].map((m) => m[1] as string);
      expect(targets.length, index).toBeGreaterThan(100);
      for (const t of targets)
        expect(src, `${index} → ${file}#${t}`).toContain(`<a id="${t}"></a>`);
    }
  });
});

/** GitHub's heading anchor: markdown stripped, lower-cased, punctuation dropped, spaces to hyphens. */
const slug = (h: string): string =>
  h
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M} _-]/gu, "")
    .replace(/ /g, "-");

describe("links into cards.md and rulings.md", () => {
  it("land on an `<a id>` anchor or a heading", () => {
    const dir = join("docs", "plans", "product-roadmap");
    const targets = new Map<string, Set<string>>();
    for (const f of [CARDS, RULINGS]) {
      const text = read(f);
      const ids = new Set(
        [...text.matchAll(/<a id="([^"]+)"><\/a>/g)].map((m) => m[1] as string),
      );
      for (const l of text.split("\n"))
        if (/^#{1,6} /.test(l)) ids.add(slug(l.replace(/^#+ /, "")));
      targets.set(posix.normalize(f), ids);
    }
    const md: string[] = [];
    const walk = (d: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".md")) md.push(p);
      }
    };
    walk(join("docs", "plans"));
    expect(md).toContain(join(dir, "handoff.md"));
    const dead: string[] = [];
    let seen = 0;
    for (const f of md) {
      for (const m of read(f).matchAll(/\]\(([^)\s#]*\.md)#([^)\s]+)\)/g)) {
        const target = posix.normalize(
          posix.join(dirname(f).replace(/\\/g, "/"), m[1] as string),
        );
        const ids = targets.get(target);
        if (!ids) continue;
        seen++;
        if (!ids.has(decodeURIComponent(m[2] as string)))
          dead.push(`${f}: ${m[1]}#${m[2]}`);
      }
    }
    expect(seen).toBeGreaterThan(10);
    expect(dead).toEqual([]);
  });
});
