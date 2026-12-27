/**
 * The language reference by topic (card AF43): `spec.llm.md` cut into topics, served by
 * `archlang context --for`, and named by `validate --json`'s `next.see`.
 *
 * - Drift: the committed spec cut with the generated table (`src/spec-topics.ts`) joins back into
 *   the spec byte for byte. Nothing is lost and nothing is repeated: the only bytes outside every
 *   topic are the GENERATED line above the H1 and the Elements block's two fence lines. The element
 *   topics are the Elements block's keywords one-to-one, each line leading with its own. The table
 *   module is what `gen:spec` renders now.
 * - A request is answered as data: unknown, empty and too many names come back with every topic
 *   and the nearest spelling (the CLI exits 3 with them), never as a throw.
 * - `see` is the code's topics, appended last to `next`, and absent for a code with none: over the
 *   defect corpus through `validate --json`, the same key the digest laws strip
 *   (`./helpers/validate-json-run.ts`, `withoutSeeKeys`).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { elementBlockKeywords, renderSpecTopicsModule, SECTION_TOPICS } from "../scripts/gen-llm-spec.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { KEYWORDS } from "../src/grammar/tokens.js";
import {
  lookupReference,
  MAX_REFERENCE_TOPICS,
  REFERENCE_TOPICS,
  renderSignature,
  signatureOf,
  SPEC_TOPIC_TABLE,
  topicsForCode,
  withSee,
} from "../src/spec-reference.js";
import { joinSpecTopics, SPEC_ELEMENT_FENCE, splitSpecTopics } from "../src/spec-slice.js";
import { CODE_TOPICS, SPEC_ELEMENT_TOPICS } from "../src/spec-topics.js";
import { runArch } from "./helpers/cli.js";
import { runValidate, withoutSeeKeys } from "./helpers/validate-json-run.js";

const SPEC = readFileSync(resolve("spec.llm.md"), "utf8").replace(/\r\n/g, "\n");

describe("spec.llm.md cut into topics", () => {
  const cut = splitSpecTopics(SPEC, SPEC_TOPIC_TABLE);

  it("joins back into the spec byte for byte, the GENERATED line and the fence lines the only bytes outside a topic", () => {
    expect(cut).not.toBeNull();
    const { header, topics } = cut!;
    expect(header).toMatch(/^<!-- GENERATED [^\n]*-->\n\n$/);
    expect(joinSpecTopics(header, topics, SPEC_TOPIC_TABLE)).toBe(SPEC);
    // Spelled out, so the join helper cannot hide a loss: header, the sections up to `clauses`,
    // the block's opening fence, every element line, the closing fence and its blank line, the rest.
    const at = topics.findIndex((t) => t.topic === SPEC_ELEMENT_TOPICS[0]);
    const end = at + SPEC_ELEMENT_TOPICS.length;
    const text = (from: number, to: number): string =>
      topics
        .slice(from, to)
        .map((t) => t.text)
        .join("");
    expect(
      header +
        text(0, at) +
        SPEC_ELEMENT_FENCE.open +
        text(at, end) +
        SPEC_ELEMENT_FENCE.close +
        "\n" +
        text(end, topics.length),
    ).toBe(SPEC);
    const sizes = topics.reduce((n, t) => n + t.text.length, 0);
    expect(sizes + header.length + SPEC_ELEMENT_FENCE.open.length + SPEC_ELEMENT_FENCE.close.length + 1).toBe(
      SPEC.length,
    );
    for (const t of topics) expect(t.text.trim(), t.topic).not.toBe("");
  });

  it("has every topic once, in page order, and the element topics are the Elements keywords one-to-one", () => {
    const names = cut!.topics.map((t) => t.topic);
    expect(names).toEqual([...REFERENCE_TOPICS]);
    expect(new Set(names).size).toBe(names.length);
    expect([...SPEC_ELEMENT_TOPICS]).toEqual(elementBlockKeywords());
    // Every element keyword, then only drawing statements (control keywords), none twice.
    expect(SPEC_ELEMENT_TOPICS.slice(0, KEYWORDS.element.length)).toEqual([...KEYWORDS.element]);
    for (const k of SPEC_ELEMENT_TOPICS.slice(KEYWORDS.element.length)) expect(KEYWORDS.control).toContain(k);
    for (const t of cut!.topics.filter((x) => SPEC_ELEMENT_TOPICS.includes(x.topic)))
      expect(t.text.startsWith(`${t.topic} `) && t.text.indexOf("\n") === t.text.length - 1, t.topic).toBe(true);
    // Every `## ` heading opens a section topic.
    const headings = SPEC.split("\n").filter((l) => l.startsWith("## "));
    expect(headings).toEqual(SECTION_TOPICS.map(([, h]) => h));
  });

  it("the committed topic table is what gen:spec renders", () => {
    expect(readFileSync(resolve("src/spec-topics.ts"), "utf8").replace(/\r\n/g, "\n")).toBe(renderSpecTopicsModule());
  });

  it("a page out of the table's layout is refused, not sliced wrong", () => {
    expect(splitSpecTopics(SPEC.replace("\n## Scripting\n", "\n## Scripts\n"), SPEC_TOPIC_TABLE)).toBeNull();
    expect(splitSpecTopics(SPEC.replace("\ncolumn [", "\ncolumns ["), SPEC_TOPIC_TABLE)).toBeNull();
    expect(
      splitSpecTopics(SPEC.replace("```\n\n## Scripting", "```\n\nprose\n\n## Scripting"), SPEC_TOPIC_TABLE),
    ).toBeNull();
    expect(lookupReference("# nothing\n", ["door"], "w")).toMatchObject({ ok: false, reason: "layout" });
  });
});

describe("lookupReference", () => {
  it("serves an element line inside the page's fence and a section as it is, each once, in the order named", () => {
    const r = lookupReference(SPEC, ["door", " DOOR", "structure"], "the spec");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.topics.map((t) => t.topic)).toEqual(["door", "structure"]);
    const doorLine = SPEC.split("\n").find((l) => l.startsWith("door "))!;
    expect(r.topics[0]!.text).toBe(`${SPEC_ELEMENT_FENCE.open}${doorLine}\n${SPEC_ELEMENT_FENCE.close}`);
    expect(r.topics[1]!.text.startsWith("## Structure\n")).toBe(true);
  });

  it("refuses no topic, an unknown one and too many as data, with every topic", () => {
    expect(lookupReference(SPEC, [], "w")).toMatchObject({
      ok: false,
      reason: "empty",
      topics_available: REFERENCE_TOPICS,
    });
    expect(lookupReference(SPEC, ["", " "], "w")).toMatchObject({ ok: false, reason: "empty" });
    const unknown = lookupReference(SPEC, ["furnture", "qqqqqq"], "w");
    expect(unknown).toMatchObject({
      ok: false,
      reason: "unknown",
      unknown: [{ topic: "furnture", did_you_mean: "furniture" }, { topic: "qqqqqq" }],
    });
    const many = lookupReference(SPEC, REFERENCE_TOPICS.slice(0, MAX_REFERENCE_TOPICS + 1), "the whole spec");
    expect(many).toMatchObject({ ok: false, reason: "too_many" });
    // The count is refused before any name is spelled, so unknown names are never echoed past the cap.
    const strays = lookupReference(
      SPEC,
      Array.from({ length: MAX_REFERENCE_TOPICS + 1 }, (_, i) => `nope${i}`),
      "w",
    );
    expect(strays).toMatchObject({ ok: false, reason: "too_many" });
    expect(strays.ok === false && strays.unknown).toBeUndefined();
    expect(!many.ok && many.hint).toContain("the whole spec");
    expect(lookupReference(SPEC, REFERENCE_TOPICS.slice(0, MAX_REFERENCE_TOPICS), "w").ok).toBe(true);
  });
});

describe("CODE_TOPICS and withSee", () => {
  it("maps only catalogued codes, only to element topics", () => {
    for (const [code, topics] of Object.entries(CODE_TOPICS)) {
      expect(ERROR_CATALOG, code).toHaveProperty(code);
      // Never empty: `withoutSeeKeys` (the K1/K3 digest view) matches only a multi-line list.
      expect(topics.length, code).toBeGreaterThan(0);
      for (const t of topics) expect(SPEC_ELEMENT_TOPICS, `${code} → ${t}`).toContain(t);
    }
    expect(topicsForCode("E_DOOR_WIDTH")).toEqual(["door"]);
    expect(topicsForCode("E_FURN_SIZE")).toEqual(["furniture"]);
    expect(topicsForCode("W_STAIR_NO_VOID")).toEqual(["stair"]);
    expect(topicsForCode("E_PARSE")).toBeUndefined();
    expect(topicsForCode("constructor")).toBeUndefined();
    expect(topicsForCode(null)).toBeUndefined();
  });

  it("appends see last, and leaves an item with no topic, null and undefined as they were", () => {
    const item = { tier: "error", code: "E_DOOR_WIDTH", message: "m" };
    expect(Object.keys(withSee(item)!)).toEqual(["tier", "code", "message", "see"]);
    const plain = { tier: "error", code: "E_PARSE", message: "m" };
    expect(withSee(plain)).toBe(plain);
    expect(withSee(null)).toBeNull();
    expect(withSee(undefined)).toBeUndefined();
  });

  it("validate --json: next.see is the code's topics, last, over the defect corpus", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir)
        .sort()
        .flatMap((f) => {
          const p = `${dir}/${f}`;
          return statSync(p).isDirectory() ? walk(p) : f.endsWith(".arch") ? [p] : [];
        });
    let seen = 0;
    for (const f of walk("test/defect-corpus")) {
      const { stdout } = runValidate([f, "--json"]);
      const next = JSON.parse(stdout).next as { code: string | null; see?: string[] } | null;
      const want = next ? topicsForCode(next.code) : undefined;
      if (want === undefined) {
        expect(next ?? {}, f).not.toHaveProperty("see");
        expect(withoutSeeKeys(stdout), f).toBe(stdout);
        continue;
      }
      seen++;
      expect(next!.see, f).toEqual([...want]);
      expect(Object.keys(next!).at(-1), f).toBe("see");
      expect(stdout).toMatch(/\n {4}\]\n {2}\}\n\}\n$/);
    }
    expect(seen).toBeGreaterThan(0);
  }, 120_000);
});

describe("archlang context --for", () => {
  it("prints the named topics, an element line in the page's fence", async () => {
    const r = await runArch(["context", "--for", "door,furniture"]);
    expect(r.status).toBe(0);
    const doorLine = SPEC.split("\n").find((l) => l.startsWith("door "))!;
    const furnitureLine = SPEC.split("\n").find((l) => l.startsWith("furniture "))!;
    // Each line as on the page, then its typed signature (AF18, `./spec-signatures.test.ts`).
    const signed = (t: string): string => renderSignature(t, signatureOf(t)!);
    expect(r.stdout).toBe(
      `\`\`\`text\n${doorLine}\n\`\`\`\n\n${signed("door")}\n\`\`\`text\n${furnitureLine}\n\`\`\`\n\n${signed("furniture")}`,
    );
    // A topic with no signature prints its line alone.
    const wallLine = SPEC.split("\n").find((l) => l.startsWith("wall "))!;
    expect((await runArch(["context", "--for", "wall"])).stdout).toBe(`\`\`\`text\n${wallLine}\n\`\`\`\n`);
  });

  it.each(["rules,start", " START ,rules,start"])("ends %s with one optional review", async (topics) => {
    const r = await runArch(["context", "--for", topics]);
    expect(r.status).toBe(0);
    const lines = r.stdout.trimEnd().split("\n");
    expect(lines.at(-1)).toBe(
      "For multi-storey or residential plans, consider running `archlang score --taste generic plan.arch --json` " +
        "once after `lint` is clean and before delivery, and report its advice; " +
        "it never gates, so do not iterate on it.",
    );
    expect(lines.slice(0, -1).join("\n")).not.toContain("--taste");
  });

  it.each(["rules", "start", "rules,door", "rules,start,door"])("keeps the review out of %s", async (topics) => {
    const r = await runArch(["context", "--for", topics]);
    expect(r.status).toBe(0);
    expect(r.stdout).not.toContain("--taste");
  });

  it("explains the plain-text exception in context help", async () => {
    const r = await runArch(["context", "--help"]);
    expect(r.status).toBe(0);
    expect(r.stdout.replaceAll(/\s+/g, " ")).toContain(
      "For rules,start alone, plain text adds a final score --taste tip. JSON omits it.",
    );
  });

  it("--json returns the topics as lookupReference does", async () => {
    const r = await runArch(["context", "--for", "rules,start", "--json"]);
    expect(r.status).toBe(0);
    const want = lookupReference(SPEC, ["rules", "start"], "w");
    expect(JSON.parse(r.stdout)).toEqual({ ok: true, topics: want.ok ? want.topics : [] });
  });

  it.each([
    ["an unknown topic", ["--for", "dorr"], 'did you mean "door"'],
    ["no value", ["--for"], "name at least one topic"],
    ["an empty value", ["--for", ","], "name at least one topic"],
    ["too many", ["--for", REFERENCE_TOPICS.slice(0, MAX_REFERENCE_TOPICS + 1).join(",")], "at most"],
  ])("%s exits 3 with every topic listed", async (_, flags, said) => {
    const r = await runArch(["context", ...flags]);
    expect(r.status).toBe(3);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain(said);
    for (const t of REFERENCE_TOPICS) expect(r.stderr).toContain(t);
    const j = await runArch(["context", "--json", ...flags]);
    expect(j.status).toBe(3);
    expect(JSON.parse(j.stdout)).toMatchObject({ ok: false, topics_available: [...REFERENCE_TOPICS] });
  });

  it("refuses --for beside --section or --level", async () => {
    for (const other of [
      ["--section", "spec"],
      ["--level", "starter"],
    ]) {
      const r = await runArch(["context", "--for", "door", ...other]);
      expect(r.status).toBe(3);
      expect(r.stderr).toContain("--for");
    }
  });
});
