/** RM9.846 — the same marked letters and joined emoji at each drawing cut. */
import { expect, it } from "vitest";
import { combineLevels } from "../src/cli/combine-levels.js";
import { echoName, ECHO_NAME_MAX } from "../src/element-name.js";
import { fittedProject } from "../src/finish.js";
import { compile, finish, lint, renderAscii, renderErrorSvg, toDxf } from "../src/index.js";
import { clip, wrapNote } from "../src/sheet-tables.js";
import { clusterEnd } from "../src/text-metrics.js";
import { legendZoneName } from "../src/zone-fill.js";

// Expected copies before the ellipsis in a combined title and on a 24-column text grid.
const cases = [
  ["น้ำ", 13, 9],
  ["نَّ", 26, 19],
  ["שָׁ", 26, 19],
  ["👍🏽", 21, 9],
  ["🇯🇵", 21, 9],
  ["👩🏽‍💻", 21, 9],
  ["क्ष", 13, 9],
  ["क्‍षि", 8, 6],
] as const;

it.each(cases)("keeps %s whole on either side of a cut", (glyph) => {
  expect(clusterEnd(`_${glyph}!`, 1)).toBe(1 + glyph.length);
  for (let i = 1; i <= glyph.length; i++) {
    const prefix = "x".repeat(14 - i);
    const kept = prefix + (i === glyph.length ? glyph : "");
    const name = prefix + glyph + "tail";
    expect(clip(name, 17)).toBe(kept + "...");
    expect(legendZoneName(name)).toBe(kept + "...");
    expect(wrapNote(prefix + glyph, 14)).toEqual(i === glyph.length ? [kept] : [prefix, glyph]);
    expect(fittedProject("a".repeat(10) + name, null)).toBe("a".repeat(10) + kept + "…");
    const lead = "z".repeat(ECHO_NAME_MAX - 14);
    expect(echoName(lead + name)).toBe(lead + kept + "…");
  }
});

it.each(cases)("prints complete prefixes for %s in SVG and DXF", (glyph) => {
  const a = "a".repeat(12);
  const b = "b".repeat(10);
  const src = `plan "P" {
    legend
    schedule outdoor
    zone u "${a}${glyph}tail" fill "#aabbcc" {
      outdoor paving at (0,0) size 2500x2500 label "${b}${glyph}tail"
    }
  }`;
  const r = compile(src);
  expect(r.errors).toEqual([]);
  const dxf = toDxf(r.scene!).split(/\r?\n/);
  for (const prefix of [a, b]) {
    expect(r.svg).toContain(`>${prefix}...</text>`);
    expect(dxf).toContain(prefix + "...");
  }
});

it.each(cases)("fits %s in a combined title and a text plan", (glyph, title, cells) => {
  const room = `room at (0,0) size 4000x2000 label "${glyph.repeat(30)}" walls from rooms exterior 200 partition 100`;
  const r = compile(`plan "T" { level 1 "${glyph.repeat(70)}" { ${room} } level 2 "Top" { ${room} } }`, {
    annotate: true,
  });
  expect(r.errors).toEqual([]);
  const { svg } = combineLevels(r.pages!);
  expect(svg).toContain(`>LEVEL 1 — ${glyph.repeat(title)}…</text>`);
  expect(svg).toContain(">LEVEL 2 — Top</text>");
  const grid = renderAscii(r.pages![0]!.scene, { cols: 24, charset: "ascii" });
  expect(
    grid
      .split("\n")
      .find((line) => line.includes("~"))
      ?.replaceAll(/[\u2068\u2069]/g, ""),
  ).toBe("||" + glyph.repeat(cells) + (cells === 19 ? "~||" : "~ ||"));
});

it("retains the original columns of a conjunct that fits without a cut", () => {
  const r = compile(
    'plan "R" { room at (0,0) size 4000x3000 label "कक्ष" walls from rooms exterior 200 partition 100 }',
    {
      annotate: true,
    },
  );
  expect(r.errors).toEqual([]);
  expect(renderAscii(r.scene!, { cols: 24, charset: "ascii" }).split("\n")).toContain("||         कक्ष        ||");
});

it.each(cases)("the title hint for %s gives a complete prefix that clears the warning", (glyph) => {
  const prefix = "y".repeat(23);
  const name = prefix + glyph + "tail";
  const plan = (field: string) => `plan "${name}" { room at (0,0) size 4000x3000 ${field} }`;
  const titled = (s: string) => plan(`title { project "${s}" }`);
  const overflow = (src: string) => lint(src).filter((d) => d.code === "W_TITLE_OVERFLOW");
  const [d] = overflow(titled(name));
  const count = Number(/to (\d+) characters/.exec(d!.hints![0]!)![1]);
  expect(name.slice(0, count)).toBe(prefix);
  const fixed = titled(name.slice(0, count));
  expect(compile(fixed).errors).toEqual([]);
  expect(overflow(fixed)).toEqual([]);
  const sheet = finish(plan(""), { only: "sheet" }).source;
  expect(sheet).toContain(`title { project "${prefix}…" }`);
  expect(compile(sheet).errors).toEqual([]);
  expect(overflow(sheet)).toEqual([]);
});

it("keeps a marked letter whole at an error card line break", () => {
  const prefix = "x".repeat(90);
  const card = renderErrorSvg("", [{ severity: "error", message: prefix + "น้ำabc" }]);
  expect(card).toContain(`>${prefix}</text>`);
  expect(card).toContain(">น้ำabc</text>");
});

it("preserves the extra title veto for marks outside the drawing set across engines", () => {
  const lead = "x".repeat(23);
  for (const mark of ["\u09be", "\u0897", "\u{1e5ee}"]) {
    expect(fittedProject(lead + "a" + mark + "tail", null)).toBe(lead + "…");
  }
});

it("keeps a word followed by punctuation at the end of the project row", () => {
  const project = "Ground floor dining room";
  expect(fittedProject(project + " & kitchen", null)).toBe(project + "…");
  expect(fittedProject(project + "- kitchen", null)).toBe(project + "…");
});
