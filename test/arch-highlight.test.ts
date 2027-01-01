/**
 * The docs site's ArchLang highlighter — the vocabulary weld and the three properties
 * that make it safe to render through `v-html`.
 *
 * Why this file exists: `docs-site/.vitepress/theme/arch-highlight.js` REPLACED a
 * hand-typed ~200-word keyword Set inside `CompileSeam.vue` that carried a "keep this in
 * step with src/grammar/tokens.ts" comment — and was already behind it. The generator is
 * the fix; this is the gate that stops the same thing growing back. `grammar-drift.test.ts`
 * welds the committed artifact to `renderHighlighter()`; this welds `renderHighlighter()`
 * to `KEYWORDS`, and pins the behaviour its two call sites depend on.
 *
 * NB it loads the GENERATOR's output rather than importing the generated `.js`. A
 * static import would drag a `docs-site` module into the ROOT tsconfig program — where
 * `allowJs` is off — and fail `typecheck:all` with a TS2307 (`exclude` cannot
 * hold a file out of a program it was imported into). So the output is written to a scratch
 * file and imported as a real ES module (`importSource`, `test/helpers/tmp.ts`), which also
 * keeps the repository free of runtime-built functions (`test/no-dynamic-code.test.ts`).
 * `test/share-codec.test.ts` loads `ArchLive.vue`'s inline codec the same way for the same reason.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderHighlighter, renderPlayground } from "../scripts/gen-grammars.js";
import { KEYWORDS } from "../src/grammar/tokens.js";
import { importSource } from "./helpers/tmp.js";

const ARTIFACT = "docs-site/.vitepress/theme/arch-highlight.js";
const STYLE_CSS = "docs-site/.vitepress/theme/style.css";

const GENERATED = renderHighlighter();

/** The generated module, loaded as written: it imports nothing, so it loads on its own. */
const mod = await importSource<{
  highlightArch: (s: string) => string;
  TOKEN_CLASSES: string[];
}>(GENERATED);

/** The `new Set([...])` literal the generator wrote for a category, as a string list. */
function emittedSet(name: string): string[] {
  const m = new RegExp(`const ${name} = new Set\\(\\[([^\\]]*)\\]\\)`).exec(GENERATED);
  expect(m, `the generator no longer emits \`const ${name} = new Set([…])\``).toBeTruthy();
  return [...(m?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((x) => x[1] as string);
}

/** Strip the spans and un-escape, recovering the plain text a highlighted run came from. */
function plain(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

describe("the docs highlighter's vocabulary IS src/grammar/tokens.ts", () => {
  it.each([
    ["CONTROL", KEYWORDS.control],
    ["ELEMENT", KEYWORDS.element],
    ["ATTR", KEYWORDS.attribute],
    ["ENUM", KEYWORDS.enum],
  ])("%s equals its KEYWORDS category, in order", (name, expected) => {
    expect(
      emittedSet(name),
      `${ARTIFACT} carries a keyword list that is not src/grammar/tokens.ts's. This module ` +
        `REPLACED a hand-typed Set in CompileSeam.vue precisely so the docs site could not ` +
        `colour a vocabulary the parser does not have; it must never grow one of its own. ` +
        `Regenerate with \`npm run gen:grammars\`.`,
    ).toEqual([...expected]);
  });

  it("classifies each category into the role the playground gives it", () => {
    const role = (word: string): string | null => {
      const m = /class="ahl-([a-z]+)"/.exec(mod.highlightArch(word));
      return m?.[1] ?? null;
    };
    expect(role(KEYWORDS.control[0] as string)).toBe("keyword");
    expect(role(KEYWORDS.element[0] as string)).toBe("typename");
    expect(role(KEYWORDS.attribute[0] as string)).toBe("propertyname");
    expect(role(KEYWORDS.enum[0] as string)).toBe("atom");
    // A word in no category stays ground-coloured — the same as CodeMirror's
    // `variableName`, which its HighlightStyle deliberately gives no colour.
    expect(role("some_room_id")).toBeNull();
  });
});

describe("the word after `id=` is a name, not a keyword (RM6.1d item 3)", () => {
  /** Words from each category, the contextual three the card names among them. */
  const WORDS = ["section", "slab", "look", "sheet", "strip", "wall", "living", "id"];

  /** The playground's StreamLanguage, its imports and its editor half cut off, run over one source. */
  async function playgroundTokens(source: string): Promise<Array<[string, string | null]>> {
    const text = renderPlayground();
    const from = text.indexOf("const CONTROL");
    const to = text.indexOf("// Colours are CSS vars");
    expect(from > 0 && to > from).toBe(true);
    type Stream = { sol(): boolean; eatSpace(): boolean; peek(): string | undefined; next(): string | undefined };
    type Spec = {
      startState(): unknown;
      token(s: Stream & { match(re: RegExp): unknown }, state: unknown): string | null;
    };
    const { archStream } = await importSource<{ archStream: Spec }>(
      `const StreamLanguage = { define: (spec) => spec };\n${text.slice(from, to)}\nexport { archStream };\n`,
    );
    const out: Array<[string, string | null]> = [];
    const state = archStream.startState();
    for (const line of source.split("\n")) {
      let pos = 0;
      const stream = {
        sol: () => pos === 0,
        peek: () => line[pos],
        next: () => line[pos++],
        eatSpace: () => {
          const at = pos;
          while (line[pos] === " ") pos++;
          return pos > at;
        },
        match: (re: RegExp) => {
          const m = re.exec(line.slice(pos));
          if (m) pos += m[0].length;
          return m;
        },
      };
      while (pos < line.length) {
        const at = pos;
        const role = archStream.token(stream, state);
        out.push([line.slice(at, pos), role]);
      }
    }
    return out;
  }

  it("the docs highlighter leaves it uncoloured, and colours the same word elsewhere", () => {
    for (const w of WORDS) {
      expect(mod.highlightArch(`room id=${w} at`), w).toContain(`=</span>${w} <span`);
      expect(mod.highlightArch(`room id = ${w}`), w).toMatch(new RegExp(`=</span> ${w}$`));
      expect(mod.highlightArch(w), w).toContain(`>${w}</span>`);
    }
    // Only a binding: a comparison, another key and a line end leave the word its colour.
    expect(mod.highlightArch("id==wall")).toContain(">wall</span>");
    expect(mod.highlightArch("width=wall")).toContain(">wall</span>");
    expect(mod.highlightArch("id=\nwall")).toContain(">wall</span>");
    expect(mod.highlightArch("room id=section wall")).toContain(">wall</span>");
  });

  it("colours the near-jamb phrase but leaves its words available for names", async () => {
    const src = "window id=jamb on to at 600 from face a.top to jamb width 800";
    for (const word of ["face", "to jamb"]) {
      expect(mod.highlightArch(src)).toContain(`ahl-propertyname">${word}</span>`);
      expect(await playgroundTokens(src)).toContainEqual([word, "propertyName"]);
    }
    for (const id of ["door.start", "face.end"]) {
      const ref = src.replace("face a.top", id);
      expect(mod.highlightArch(ref)).toContain(`${id} <span class="ahl-propertyname">to jamb</span>`);
      expect(await playgroundTokens(ref)).toContainEqual([id, "variableName"]);
    }
    for (const word of ["jamb", "face", "to"])
      expect(await playgroundTokens(`room id=${word}`)).toContainEqual([word, "variableName"]);
  });

  it("so does the playground's editor", async () => {
    for (const w of WORDS) {
      expect(await playgroundTokens(`room id=${w}`), w).toContainEqual([w, "variableName"]);
      expect(await playgroundTokens(`room id = ${w}`), w).toContainEqual([w, "variableName"]);
      expect((await playgroundTokens(w))[0]![1], w).not.toBe("variableName");
    }
    for (const src of ["id==wall", "width=wall", "id=\nwall", "room id=section wall"])
      expect(await playgroundTokens(src), src).toContainEqual(["wall", "typeName"]);
  });
});

describe("the tokenizer is total, lossless and injection-proof", () => {
  const plan = readFileSync("examples/laneway-house.arch", "utf8").replace(/\r\n/g, "\n");

  it("every PREFIX round-trips to itself", { timeout: 60_000 }, () => {
    // ArchLive re-highlights the text on every keystroke, half-written lines included, so
    // "lossless on a complete file" is not the property that matters — this is.
    // It is also a de-facto performance gate: ~2.7 KB x ~2 700 prefixes is millions
    // of characters, which a backtracking tokenizer would not get through.
    for (let i = 0; i <= plan.length; i++) {
      expect(plain(mod.highlightArch(plan.slice(0, i)))).toBe(plan.slice(0, i));
    }
  });

  it("a truncated string stays a string and a truncated comment stays a comment", () => {
    // Without this, a half-typed `label "Livi` flickers between "string" and
    // "stray quote + identifier" as a reader edits a plan on the page (ArchLive).
    expect(mod.highlightArch('room label "Livi')).toContain('class="ahl-string"');
    expect(mod.highlightArch("# a plan for")).toContain('class="ahl-comment"');
  });

  it("hostile source reaches the page as text, never as markup", () => {
    // Both call sites render this through `v-html`, which is unescaped by construction.
    const out = mod.highlightArch('# <img src=x onerror="alert(1)">\nroom label "<script>"');
    expect(out).not.toContain("<img");
    expect(out).not.toContain("<script");
    expect(out).toContain("&lt;img");
    // …including the runs BETWEEN tokens, which is the easy half to forget.
    expect(mod.highlightArch("<b>&</b>")).not.toContain("<b>");
  });

  it("is deterministic — the module-level /g regex carries no cursor between calls", () => {
    expect(mod.highlightArch(plan)).toBe(mod.highlightArch(plan));
    // Interleaving two sources must not corrupt either.
    const a = mod.highlightArch(plan);
    mod.highlightArch('plan "other" { units mm }');
    expect(mod.highlightArch(plan)).toBe(a);
  });
});

describe("every class the tokenizer can emit has exactly one colour rule", () => {
  it("style.css declares `.ahl-<n> { color: var(--syn-<n>) }` for each, and no others", () => {
    const css = readFileSync(STYLE_CSS, "utf8");
    const declared = [...css.matchAll(/\.ahl-([a-z]+)\s*\{\s*color:\s*var\(--syn-([a-z]+)\)/g)];
    expect(
      declared.map((m) => m[1] as string).sort(),
      `${STYLE_CSS}'s .ahl-* rules are not the set the tokenizer can emit. An unstyled token ` +
        `renders as flat --src-fg with no error anywhere — the exact failure this whole change ` +
        `was made to remove.`,
    ).toEqual([...mod.TOKEN_CLASSES].sort());
    for (const m of declared) {
      expect(m[1], "an .ahl-* class must be coloured by the --syn-* token of the SAME name").toBe(m[2]);
    }
  });

  it("colours only through var(--syn-*) — no hex may appear beside the classes", () => {
    // The palette lives in the shared token block (duplicated byte-identically in
    // playground/src/styles/tokens.css) plus gen-grammars.ts's CodeMirror fallbacks and
    // config.ts's Shiki theme. This file must never become a fifth copy.
    expect(GENERATED, `${ARTIFACT} must not contain a colour literal`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
