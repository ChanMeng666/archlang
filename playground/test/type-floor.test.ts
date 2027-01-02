/**
 * No text under 12 px on a phone (ruling MP-D2), read off the stylesheets. The browser check is
 * `e2e/layout.spec.ts`, which CI runs on the views it opens; this one reads every rule, so
 * `npm run check:quick` stops a size that check would refuse:
 *
 * - A size relative to the text around it (`0.94em`, `85%`, `smaller`) lands under 12 px inside a
 *   12 px line, whatever the rule itself says: one that shrinks must read `max(12px, …)`.
 * - A fixed size under 12 px, which the desktop chrome uses for its micro-labels, needs its selector
 *   in a later `@media (max-width: 900px)` rule of the same file, at 12 px or more.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FLOOR = 12;
const PLAYGROUND = new URL("../", import.meta.url);
const read = (rel: string): string => readFileSync(new URL(rel, PLAYGROUND), "utf8");

/** What is no text of the page: the map's SVG labels, sized in the map's own units, and the two
 *  disclosures' arrows. */
const DRAWN = new Set([".walk-map text", ".tools-links > summary::after", ".mo-more > summary::after"]);
/** The embed page's own sheet: its caption, not the playground's panels (`embed.html` loads no other). */
const OTHER_PAGE = new Set(["embed.css"]);

interface Decl {
  at: string[];
  selectors: string[];
  size: string;
}

/** Every `font-size` (or `font` shorthand) of a stylesheet, with its selectors and the at-rules round it. */
function sizes(source: string): Decl[] {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const open: string[] = [];
  const out: Decl[] = [];
  let from = 0;
  for (const m of css.matchAll(/[{};]/g)) {
    const text = css.slice(from, m.index).trim().replace(/\s+/g, " ");
    from = m.index + 1;
    if (m[0] === "{") {
      open.push(text);
      continue;
    }
    const size = /^font(?:-size)?\s*:\s*(.+)$/.exec(text)?.[1];
    if (size) {
      out.push({ at: open.filter((o) => o.startsWith("@")), selectors: splitList(open.at(-1) ?? ""), size });
    }
    if (m[0] === "}") open.pop();
  }
  return out;
}

/** A selector list split at its top-level commas. */
function splitList(list: string): string[] {
  const out = [""];
  let depth = 0;
  for (const c of list) {
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if (c === "," && depth === 0) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim());
}

/** Whether a size shrinks the text around it with nothing to stop it at the floor. */
function shrinks(size: string): boolean {
  const floor = /\bmax\(\s*([\d.]+)px\s*,/.exec(size);
  if (floor && Number(floor[1]) >= FLOOR) return false;
  if (/^smaller\b/.test(size)) return true;
  // The first length of a `font` shorthand is its size; what follows a `/` is the line height.
  const m = /(?<![\w.-])(\d*\.?\d+)(r?em|%)/.exec(size.split("/")[0]!);
  if (!m) return false;
  const px = m[2] === "rem" ? Number(m[1]) * 16 : (Number(m[1]) / (m[2] === "%" ? 100 : 1)) * FLOOR;
  return px < FLOOR;
}

const fixedPx = (size: string): number | undefined => {
  const m = /^(?:[\w-]+ )*?([\d.]+)px\b/.exec(size);
  return m ? Number(m[1]) : undefined;
};
const onPhone = (d: Decl): boolean => d.at.length === 1 && /^@media \(max-width: 900px\)(?:,|$)/.test(d.at[0]!);

/** What a stylesheet draws under the floor on a phone, one line each. */
function underFloor(css: string): string[] {
  const all = sizes(css);
  const out: string[] = [];
  all.forEach((d, i) => {
    const text = d.selectors.filter((s) => !DRAWN.has(s));
    if (text.length > 0 && shrinks(d.size)) out.push(`${text.join(", ")}: ${d.size}`);
    const px = fixedPx(d.size);
    if (px === undefined || px >= FLOOR) return;
    for (const s of text) {
      const raised = all
        .slice(i + 1)
        .some((r) => onPhone(r) && r.selectors.includes(s) && (fixedPx(r.size) ?? 0) >= FLOOR);
      if (!raised) out.push(`${s}: ${d.size}`);
    }
  });
  return out;
}

const SHEETS = readdirSync(new URL("src/styles/", PLAYGROUND)).filter((f) => f.endsWith(".css") && !OTHER_PAGE.has(f));

describe("no text under 12 px on a phone (ruling MP-D2)", () => {
  it.each(SHEETS)("%s", (file) => {
    expect(underFloor(read(`src/styles/${file}`))).toEqual([]);
  });

  it("index.html's own styles", () => {
    const html = read("index.html");
    const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]!);
    expect(styles.length).toBeGreaterThan(0);
    expect(styles.flatMap(underFloor)).toEqual([]);
  });

  it("reads the rules it is about", () => {
    const panels = sizes(read("src/styles/panels.css"));
    expect(panels.find((d) => d.selectors.includes(".lang-word"))?.size).toBe("max(12px, 0.94em)");
    expect(panels.filter(onPhone).length).toBeGreaterThan(1);
  });

  it("refuses a shrinking size and a small one no phone rule raises", () => {
    expect(underFloor(".a { font-size: 0.94em; }")).toEqual([".a: 0.94em"]);
    expect(underFloor(".a { font: 500 85%/1.2 serif; }")).toHaveLength(1);
    expect(underFloor(".a { font-size: 0.7rem }")).toHaveLength(1);
    expect(underFloor(".a { font-size: max(10px, 0.9em); }")).toHaveLength(1);
    expect(underFloor(".a { font-size: max(12px, 0.94em); } .b { font: 1em/0.9 serif; }")).toEqual([]);
    const small = ".a, .b:is(.c, .d) { font-size: 11px; }";
    expect(underFloor(small)).toEqual([".a: 11px", ".b:is(.c, .d): 11px"]);
    const phone = "@media (max-width: 900px) { .b:is(.c, .d) { font-size: 12px; } }";
    expect(underFloor(`${small} ${phone}`)).toEqual([".a: 11px"]);
    // A phone rule before the small one loses to it.
    expect(underFloor(`${phone} .b:is(.c, .d) { font-size: 11px; }`)).toHaveLength(1);
  });
});

it("the Suggest panel's note is smaller than its heading, and a muted colour (RM9.1056)", () => {
  const css = read("src/styles/panels.css");
  const px = (selector: string) =>
    Number.parseFloat(sizes(css).find((d) => d.selectors.includes(selector))?.size ?? "Infinity");
  expect(px(".repair-note")).toBeLessThan(px(".repair-head strong"));
  expect(/^\.repair-note \{([^}]*)\}/m.exec(css)?.[1]).toContain("color: var(--ink-muted)");
});
