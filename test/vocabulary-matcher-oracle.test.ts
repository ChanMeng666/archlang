/**
 * The label classifier (`src/vocabulary.ts`) against the form it replaced, kept here VERBATIM
 * as the oracle (`docs/backlog.md` M.19).
 *
 * The old matcher re-normalised and re-split the label for every one of the 26 words
 * `classifyLabelUses` tries, and built a `new RegExp` per label token for the fused
 * numeric-suffix test: a 500,003-character label cost `lint` about 10 s. The new one splits
 * the label once per classification, prepares the table's words once, and reads the suffix by
 * UTF-16 code unit. The gate is that no answer moves: the same uses and aliases in the same
 * order, the same `matchVocabulary` result, the same `synonymMatchesLabel` boolean.
 *
 * The old suffix test is `^<syn>[0-9]+$` with no flags, so it reads code units, `[0-9]` is the
 * ASCII digits only and `$` is the end of the input. The code-unit sweep below appends EVERY
 * UTF-16 code unit to a word, so the char-code test is shown equal on all of them, not only
 * ASCII. Labels come from every room of the corpus, the synonym tables' own entries, and
 * generated text (mixed scripts, digits of other scripts, suffixes, punctuation, regex
 * metacharacters, empty, whitespace-only and very long).
 *
 * The oracle's only addition to the replaced code is the `tally` counter, which reads and changes
 * nothing.
 *
 * ## Deliberately advanced on 2026-10-18 for plan-soundness PS0.7
 *
 * The classifier's BEHAVIOUR changed once since the oracle was copied: it now emits `living` and
 * `dining` (the vocabulary's `living` row split in two), appended after `garage`, and a living
 * ALIAS word is dropped when the label matched any other kind but `dining`, canonical or alias.
 * The oracle was advanced by
 * exactly that, written in its own per-word style (the `old*` matcher answers every word), and
 * `oldMatchesLivingDining` now reads its classification, as the new `matchesLivingDining` does.
 * Every other kind's lines are untouched, so the gate on them is as strong as it was.
 *
 * ## Advanced again on 2026-10-20 for plan-soundness PS2.19
 *
 * The classifier gained a fallback vocabulary (`FALLBACK_USE_VOCABULARY`: storage, office,
 * utility, a nursery and a water closet), read only when every kind above left the label
 * empty. `oldClassifyLabelUses` is NOT edited for it: it stays the pre-PS2.19 code, and
 * `compareLabel` asserts the new answer equals it wherever it is non-empty, which is the
 * byte-identity claim itself. Where it is empty, the new answer must be the per-word reading
 * of the fallback rows (`oldFallback`, in the oracle's own style; "day nursery" keeps "nursery"
 * from giving a bedroom), so those lines are gated too.
 *
 * ## Advanced again on 2026-10-20 for plan-soundness PS2.18
 *
 * The fallback gained a `living` row (great room, reception room, drawing room; snug and den as
 * aliases), read last and only when no other fallback row matched, and the `bedroom` row gained
 * guest room, kids room, children's room and master suite, with a bare "master" as an alias that
 * gives way to any other fallback row. `oldFallback` mirrors exactly that, per word; the new
 * words reach the generated labels through `USE_WORDS`.
 *
 * ## Advanced again on 2026-11-20 for NR.16 (product-roadmap RM-D68)
 *
 * The use classifier (`classifyLabelUses`) alone now compares without accents: it folds the
 * label's normal form and its tables' words (NFD, then the combining marks U+0300 to U+036F
 * dropped) before splitting them. The oracle's two classification functions gained exactly that,
 * as a `folded` argument to their per-word matches (`fold`, written without the new code's ASCII
 * fast path). `synonymMatchesLabel` and `matchVocabulary` do not fold, and the oracle compares them
 * unfolded, so the code-unit sweep is unchanged. The tables gained Spanish and Portuguese words,
 * which reach the oracle through the shared tables and `USE_WORDS`, and one guard: "quarto" gives
 * no bedroom when every "quarto" of the label starts a phrase that names another room, read as
 * consecutive tokens (`oldEveryQuartoGuarded`, in the oracle's own per-word style). The guard
 * phrases reach the generated labels through `FRAGMENTS`.
 */

import { resolveAll } from "../src/resolve-full.js";
import { walkFiles as walk } from "./helpers/corpus.js";
import { worldFor } from "./helpers/world.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve as resolvePath, dirname } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { UseKind } from "../src/ast.js";
import { link } from "../src/import.js";
import { CONCEPTS } from "../src/intent-concepts.js";
import type { RRoom } from "../src/ir.js";
import { extractArchBlocks } from "../src/markdown.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import {
  FALLBACK_USE_VOCABULARY,
  USE_VOCABULARY,
  type VocabEntry,
  type VocabMatch,
  classifyLabelUses,
} from "../src/vocabulary.js";
import { matchesLivingDining } from "../src/analyze/room-uses.js";
import { matchVocabulary, synonymMatchesLabel } from "../src/vocabulary-words.js";
import type { World } from "../src/world.js";
import { NULL_WORLD } from "../src/world.js";
import { floorAt, runs } from "./setup/fast-check.js";

const ROOT = resolvePath(__dirname, "..");

/* ---------------------------------------------------------------------------
 * The oracle: the replaced code, verbatim
 * ------------------------------------------------------------------------- */

const tally = { suffix: 0 };

function normalizeLabel(s: string): string {
  return s.toLowerCase().replace(/[-_/]/g, " ").replace(/\s+/g, " ").trim();
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function tokenEq(synTok: string, labTok: string): boolean {
  if (labTok === synTok) return true;
  const hit = /^[a-z]+$/.test(synTok) && new RegExp(`^${escapeRegExp(synTok)}[0-9]+$`).test(labTok);
  if (hit) tally.suffix++;
  return hit;
}

/** NR.16: the use classifier's accent fold (canonical decomposition, then the combining marks
 *  U+0300 to U+036F dropped), written without the new code's ASCII fast path. */
const MARKS = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, "g");
const fold = (s: string): string => s.normalize("NFD").replace(MARKS, "");

/** The split tokens of `s`; folded when `folded` (NR.16: the use classifier only). */
const oldTokens = (s: string, folded: boolean): string[] =>
  (folded ? fold(normalizeLabel(s)) : normalizeLabel(s)).split(" ").filter(Boolean);

function oldSynonymMatchesLabel(syn: string, label: string, folded = false): boolean {
  const synToks = oldTokens(syn, folded);
  const labToks = oldTokens(label, folded);
  if (synToks.length === 0) return false;
  let i = 0;
  for (const lt of labToks) {
    const st = synToks[i];
    if (st !== undefined && tokenEq(st, lt)) i++;
  }
  return i === synToks.length;
}

function oldMatchVocabulary(label: string, vocab: VocabEntry, folded = false): VocabMatch | null {
  for (const word of vocab.canonical) if (oldSynonymMatchesLabel(word, label, folded)) return { word, canonical: true };
  for (const word of vocab.aliases) if (oldSynonymMatchesLabel(word, label, folded)) return { word, canonical: false };
  return null;
}

/** NR.16: the phrases in which "quarto" is not a bedroom. */
const QUARTO_PHRASES = [
  "quarto de banho",
  "quarto de banhos",
  "quarto de arrumos",
  "quarto de arrumação",
  "quarto de despejo",
  "quarto de vestir",
  "quarto de lavar",
  "quarto de costura",
  "quarto escuro",
  "quarto andar",
];

/** NR.16: does EVERY "quarto" token of the label start one of the phrases, as CONSECUTIVE tokens
 *  (folded)? Per word, as above; false when the label has no "quarto". */
function oldEveryQuartoGuarded(label: string): boolean {
  const l = oldTokens(label, true);
  const starts = l.map((_, i) => i).filter((i) => tokenEq("quarto", l[i]!));
  const phraseAt = (i: number, phrase: string): boolean =>
    oldTokens(phrase, true).every((t, k) => l[i + k] !== undefined && tokenEq(t, l[i + k]!));
  return starts.length > 0 && starts.every((i) => QUARTO_PHRASES.some((p) => phraseAt(i, p)));
}

interface AliasMatch {
  kind: UseKind;
  word: string;
}

function oldClassifyLabelUses(text: string): { uses: UseKind[]; aliases: AliasMatch[] } {
  const uses: UseKind[] = [];
  const aliases: AliasMatch[] = [];
  const add = (kind: UseKind, m: VocabMatch): void => {
    uses.push(kind);
    if (!m.canonical) aliases.push({ kind, word: m.word });
  };

  // NR.16: "quarto" gives no bedroom inside a consecutive phrase naming another room.
  const bedroomHit = oldMatchVocabulary(text, USE_VOCABULARY.bedroom, true);
  const guarded = bedroomHit?.word === "quarto" && oldEveryQuartoGuarded(text);
  const bedroom = guarded ? null : bedroomHit;
  if (bedroom) add("bedroom", bedroom);

  const bath = oldMatchVocabulary(text, USE_VOCABULARY.bath, true);
  const wc = oldMatchVocabulary(text, USE_VOCABULARY.wc, true);
  if (wc) add("wc", wc);
  else if (bath) add("bath", bath);

  const kitchen = oldMatchVocabulary(text, USE_VOCABULARY.kitchen, true);
  if (kitchen) add("kitchen", kitchen);

  const entry = oldMatchVocabulary(text, USE_VOCABULARY.entry, true);
  if (entry) add("entry", entry);
  else {
    const hall = oldMatchVocabulary(text, USE_VOCABULARY.hall, true);
    if (hall) add("hall", hall);
  }

  const garage = oldMatchVocabulary(text, USE_VOCABULARY.garage, true);
  if (garage) add("garage", garage);

  // PS0.7 (2026-10-18): living, then dining, appended; a living alias yields to any earlier kind.
  const others = [bedroom, wc ?? bath, kitchen, entry ?? oldMatchVocabulary(text, USE_VOCABULARY.hall, true), garage];
  const living = oldMatchVocabulary(text, USE_VOCABULARY.living, true);
  if (living && (living.canonical || others.every((m) => m === null))) add("living", living);
  const dining = oldMatchVocabulary(text, USE_VOCABULARY.dining, true);
  if (dining) add("dining", dining);

  return { uses, aliases };
}

/** PS2.19: the fallback rows, read only for a label the classification above left empty. */
function oldFallback(text: string): { uses: UseKind[]; aliases: AliasMatch[] } {
  const uses: UseKind[] = [];
  const aliases: AliasMatch[] = [];
  const add = (kind: UseKind, m: VocabMatch): void => {
    uses.push(kind);
    if (!m.canonical) aliases.push({ kind, word: m.word });
  };
  const wc = oldMatchVocabulary(text, FALLBACK_USE_VOCABULARY.wc, true);
  const storage = wc ? null : oldMatchVocabulary(text, FALLBACK_USE_VOCABULARY.storage, true);
  const office = oldMatchVocabulary(text, FALLBACK_USE_VOCABULARY.office, true);
  const utility = oldMatchVocabulary(text, FALLBACK_USE_VOCABULARY.utility, true);
  // PS2.18: a bare "master" gives way to any other fallback row; living is read last, alone.
  const other = [wc, storage, office, utility].some((m) => m !== null);
  const bed = oldMatchVocabulary(text, FALLBACK_USE_VOCABULARY.bedroom, true);
  if (bed && !oldSynonymMatchesLabel("day nursery", text, true) && !(bed.word === "master" && other))
    add("bedroom", bed);
  if (wc) add("wc", wc);
  if (storage) add("storage", storage);
  if (office) add("office", office);
  if (utility) add("utility", utility);
  const living = uses.length === 0 && !other ? oldMatchVocabulary(text, FALLBACK_USE_VOCABULARY.living, true) : null;
  if (living) add("living", living);
  return { uses, aliases };
}

function oldMatchesLivingDining(text: string): boolean {
  // PS2.18: the fallback's `living` row is part of the classification this reads.
  const pre = oldClassifyLabelUses(text);
  const { uses } = pre.uses.length > 0 ? pre : oldFallback(text);
  return uses.includes("living") || uses.includes("dining");
}

/* ---------------------------------------------------------------------------
 * Harness
 * ------------------------------------------------------------------------- */

const ENTRIES = [...Object.entries(USE_VOCABULARY), ...Object.entries(FALLBACK_USE_VOCABULARY)] as [
  string,
  VocabEntry,
][];
const USE_WORDS = ENTRIES.flatMap(([, v]) => [...v.canonical, ...v.aliases]);
const CONCEPT_WORDS = [...Object.keys(CONCEPTS), ...Object.values(CONCEPTS).flatMap((c) => c.labels)];

/** Every public answer for one label, old against new. Returns the classification. */
function compareLabel(label: string, entries = true): { uses: UseKind[]; aliases: AliasMatch[] } {
  const now = classifyLabelUses(label);
  const pre = oldClassifyLabelUses(label);
  // PS2.19: identical wherever the pre-fallback answer is non-empty; the fallback's otherwise.
  const before = pre.uses.length > 0 ? pre : oldFallback(label);
  expect(now, label.slice(0, 80)).toStrictEqual(before);
  expect(matchesLivingDining(label)).toBe(oldMatchesLivingDining(label));
  if (entries)
    for (const [, v] of ENTRIES) expect(matchVocabulary(label, v)).toStrictEqual(oldMatchVocabulary(label, v));
  return now;
}

/** `synonymMatchesLabel` for every synonym against `label`; returns how many matched. */
function compareSynonyms(syns: readonly string[], label: string): number {
  let hits = 0;
  for (const s of syns) {
    const now = synonymMatchesLabel(s, label);
    expect(now, `${s} / ${label.slice(0, 80)}`).toBe(oldSynonymMatchesLabel(s, label));
    if (now) hits++;
  }
  return hits;
}

/** Every room label and id of every storey of the corpus (the room-overlap oracle's corpus). */
// EH3.4: not CORPUS_DIRS (test/helpers/corpus.ts): this oracle walks the whole of eval/, not just goldens, faults and fidelity-plans.
function corpusLabels(): string[] {
  const sources: { src: string; world: World }[] = [];
  for (const d of ["examples", "test/fixtures", "test/recovery-corpus", "eval"])
    for (const p of walk(join(ROOT, d), (f) => f.endsWith(".arch")))
      sources.push({ src: readFileSync(p, "utf8"), world: worldFor(dirname(p)) });
  const md = [
    ...walk(join(ROOT, "docs"), (f) => f.endsWith(".md")),
    ...readdirSync(ROOT)
      .filter((f) => f.endsWith(".md"))
      .map((f) => join(ROOT, f)),
  ];
  for (const p of md)
    for (const b of extractArchBlocks(readFileSync(p, "utf8"))) sources.push({ src: b.source, world: NULL_WORLD });
  const out = new Set<string>();
  for (const s of sources) {
    const { plan: ast } = parse(s.src, BUILTIN_REGISTRY);
    if (!ast) continue;
    const res = resolveAll(link(ast, s.world, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, s.world);
    const irs = res.levels.length > 0 ? res.levels.map((l) => l.ir) : [res.ir];
    for (const ir of irs)
      for (const e of ir?.elements ?? []) {
        if (e.kind !== "room") continue;
        const r = e as RRoom;
        out.add(r.id);
        if (r.label !== undefined) out.add(r.label);
      }
  }
  return [...out];
}

/** Fragments generated labels are built from: words, digits of several scripts, separators,
 *  other scripts, combining marks, case-changing letters, surrogates and regex metacharacters. */
const FRAGMENTS: readonly string[] = [
  ...USE_WORDS,
  "Bedroom",
  "BATH",
  "WC",
  "En-Suite",
  "Car_Port",
  "living/dining",
  "Day Nursery",
  "day-nursery",
  "Night nursery",
  ...QUARTO_PHRASES,
  "Quarto de casal",
  "Quarto 2",
  "Hallmark",
  "bedrooms",
  "2",
  "12",
  "0",
  "007",
  "\uff12", // full-width 2
  "\uff10\uff11",
  "\u0663", // Arabic-Indic 3
  "\u06f5", // extended Arabic-Indic 5
  "\u0969", // Devanagari 3
  "\u00b2", // superscript 2
  "\u2082", // subscript 2
  "\u2167", // Roman numeral eight
  "\ud835\udfd0", // mathematical bold 2 (a surrogate pair)
  "\u0301", // combining acute
  "e\u0301",
  "\u20dd",
  " ",
  "  ",
  "-",
  "_",
  "/",
  "\t",
  "\n",
  "\r\n",
  "\u3000", // ideographic space
  "\u00a0",
  "\u2028",
  "\ufeff",
  "\u200b", // zero-width space: not \s
  "主卧",
  "卫生间",
  "厨房",
  "玄関",
  "욕실",
  "Küche",
  "salle de bain",
  "İ", // capital I with dot above: lowercases to two code units
  "\u212a", // Kelvin sign: lowercases to k
  "ß",
  "ﬁ", // the fi ligature
  "Σ",
  "Ｂｅｄ", // full-width Bed
  "ＷＣ",
  "🛁",
  "\ud800", // lone high surrogate
  "\udc00",
  ".",
  ",",
  "(",
  ")",
  "[",
  "]",
  "{",
  "}",
  "*",
  "+",
  "?",
  "^",
  "$",
  "|",
  "\\",
  "#",
  "'",
  '"',
  "&",
  ":",
];

/** The 100,000-deep array of M.19, printed: `[[…[1], 2]…, 2]`, 500,003 characters. */
function deepArrayLabel(): string {
  return `${"[".repeat(100_000)}[1]${", 2]".repeat(100_000)}`;
}

describe("label classification: the one-split matcher against the per-word one", () => {
  it("every room label and id of the corpus, and every synonym against each", () => {
    const labels = corpusLabels();
    const syns = [...new Set([...USE_WORDS, ...CONCEPT_WORDS])];
    let classified = 0;
    let withAlias = 0;
    let synHits = 0;
    let nonAscii = 0;
    tally.suffix = 0;
    for (const l of labels) {
      const c = compareLabel(l);
      if (c.uses.length > 0) classified++;
      if (c.aliases.length > 0) withAlias++;
      if ([...l].some((ch) => ch.charCodeAt(0) > 0x7f)) nonAscii++;
      synHits += compareSynonyms(syns, l);
    }
    // Not vacuous (when this was written: 307 distinct labels and ids, 62 classified, 7
    // through an alias, 2 non-ASCII, 169 synonym hits, 26 fused-suffix hits).
    expect(labels.length).toBeGreaterThan(250);
    expect(classified).toBeGreaterThan(50);
    expect(withAlias).toBeGreaterThanOrEqual(5);
    expect(nonAscii).toBeGreaterThanOrEqual(2);
    expect(synHits).toBeGreaterThan(130);
    expect(tally.suffix).toBeGreaterThan(20);
  }, 120_000);

  it("the fallback's guard phrase: a day nursery is not a bedroom, a night nursery is", () => {
    // PS2.19 review 2: without these the oracle never met the phrase, and dropping the guard
    // from the classifier left this file green.
    for (const l of ["Day Nursery", "day-nursery", "Day_Nursery 2", "Night nursery", "Nursery"]) compareLabel(l);
    expect(classifyLabelUses("Day Nursery").uses).toEqual([]);
    expect(classifyLabelUses("day-nursery").uses).toEqual([]);
    expect(classifyLabelUses("Night nursery").uses).toEqual(["bedroom"]);
  });

  it("the synonym tables' own entries, as labels and against each other", () => {
    const syns = [...new Set([...USE_WORDS, ...CONCEPT_WORDS])];
    let hits = 0;
    for (const s of syns) {
      compareLabel(s);
      compareLabel(s.toUpperCase());
      compareLabel(`${s}2`);
      compareLabel(`${s} 2`);
      hits += compareSynonyms(syns, s);
    }
    expect(syns.length).toBeGreaterThan(100);
    // At least every synonym matches itself.
    expect(hits).toBeGreaterThanOrEqual(syns.length);
  }, 120_000);

  it("every UTF-16 code unit as a fused suffix: only the ten ASCII digits extend a word", () => {
    // "bed" and "en suite" are suffixable ([a-z]+); "b2" and "bé" are not, so a suffix
    // after them must never match whatever the code unit is. "b" + the code unit is
    // suffixable exactly when the old `/^[a-z]+$/` says so.
    const pairs = (ch: string): [string, string][] => [
      ["bed", `bed${ch}`],
      ["bed", `bed2${ch}`],
      ["bed", `bed${ch}2`],
      ["en suite", `En Suite${ch}`],
      ["b2", `b2${ch}`],
      ["bé", `bé${ch}`],
      // The code unit inside the synonym token: suffixable only when it lowercases into a-z.
      [`b${ch}`, `b${ch}2`],
    ];
    const extended: number[] = [];
    for (let c = 0; c <= 0xffff; c++) {
      const ch = String.fromCharCode(c);
      for (const [syn, label] of pairs(ch)) compareSynonyms([syn], label);
      if (synonymMatchesLabel("bed", `bed${ch}`)) extended.push(c);
    }
    // "bed" + one code unit: the ten digits, and the code units that normalise away (the
    // separators `-_/` and whitespace, which leave the token "bed").
    const digits = extended.filter((c) => c >= 0x30 && c <= 0x39);
    expect(digits).toHaveLength(10);
    expect(extended.every((c) => (c >= 0x30 && c <= 0x39) || /[-_/\s]/.test(String.fromCharCode(c)))).toBe(true);
  }, 120_000);

  it("property: labels assembled from mixed scripts, digits, separators and punctuation", () => {
    const syns = [...new Set([...USE_WORDS, ...CONCEPT_WORDS])];
    // Words and digits weighted up, so that matches and fused suffixes are common.
    const fragment = fc.oneof(
      { weight: 3, arbitrary: fc.constantFrom(...USE_WORDS, "Bedroom", "BATH", "WC", "En-Suite", "Car_Port") },
      { weight: 2, arbitrary: fc.constantFrom("2", "12", "0", "\uff12", "\u0663", "\u00b2", "\ud835\udfd0", " ", "-") },
      { weight: 3, arbitrary: fc.constantFrom(...FRAGMENTS) },
    );
    const label = fc.array(fragment, { maxLength: 12 }).map((fs) => fs.join(""));
    const spaced = fc.array(fragment, { maxLength: 8 }).map((fs) => fs.join(" "));
    // A synonym drawn from the label's own fragments (often a hit), and one from the tables.
    const pair = fc
      .tuple(fc.array(fragment, { minLength: 1, maxLength: 8 }), fc.nat(), fc.boolean())
      .map(([fs, k, fused]) => ({ l: fs.join(fused ? "" : " "), s: fs[k % fs.length]! }));
    let classified = 0;
    let generatedSynHits = 0;
    tally.suffix = 0;
    fc.assert(
      fc.property(fc.oneof(label, spaced, fc.string(), fc.string({ unit: "binary" })), pair, (l, p) => {
        if (compareLabel(l).uses.length > 0) classified++;
        compareSynonyms(syns, l);
        if (compareLabel(p.l).uses.length > 0) classified++;
        generatedSynHits += compareSynonyms([p.s, `${p.s}2`, `${p.s} x`], p.l);
      }),
      { numRuns: runs(1500), seed: 1922 },
    );
    // 1,071 classified, 808 generated-synonym hits, 52 fused-suffix hits when written.
    expect(classified).toBeGreaterThan(floorAt(800));
    expect(generatedSynHits).toBeGreaterThan(floorAt(600));
    expect(tally.suffix).toBeGreaterThan(floorAt(40));
  }, 120_000);

  it("empty, whitespace-only and separator-only labels", () => {
    for (const l of ["", " ", "   ", "\t\n", "\u3000", "\u00a0\u2028", "-", "_/-", " - _ / ", "\u200b", "\ufeff"]) {
      expect(compareLabel(l).uses).toEqual([]);
      compareSynonyms([...USE_WORDS, "", " ", "-"], l);
    }
  });

  it("very long labels: M.19's 500,003-character array, and a long suffix-heavy one", async () => {
    await settleWorkerRpc();
    const deep = deepArrayLabel();
    expect(deep.length).toBe(500_003);
    expect(compareLabel(deep, false).uses).toEqual([]);
    await yieldToEventLoop();
    // 60,000 tokens, most of them a word with a fused suffix, the matching words at the end.
    const parts: string[] = [];
    for (let k = 0; k < 60_000; k++) parts.push(k % 3 === 0 ? `hall${k}` : k % 3 === 1 ? `x${k}` : `\uff12${k}`);
    parts.push("Bedroom12", "En-Suite3", "Powder", "Garage 2");
    const long = parts.join(" ");
    tally.suffix = 0;
    // "En-Suite3" is a bath word, but "Powder" makes the wet room a WC.
    expect(compareLabel(long, false)).toStrictEqual({
      uses: ["bedroom", "wc", "hall", "garage"],
      aliases: [{ kind: "wc", word: "powder" }],
    });
    expect(tally.suffix).toBeGreaterThan(0);
  }, 120_000);
});
