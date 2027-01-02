/**
 * The build-time drawing of each live ```arch fence (RM9.1048): a page shows its drawings before any
 * script runs, and the widget compiles a plan only as the reader comes near it. What a browser does
 * with them is docs-site/e2e/archlive.spec.ts's.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { fenceDrawings } from "../docs-site/.vitepress/fence-drawings.js";
import { compile, describe } from "../src/index.js";

const tag = (source: string, level = "") => `<ArchLive b64="${Buffer.from(source).toString("base64")}"${level}>`;
const ATTRS = / drawing="\/(assets\/fence\.[0-9a-f]{16}\.svg)" ratio="auto (\S+) \/ (\S+)" facts="([^"]+)">$/;
const two = 'plan "L" { level 1 { room at (0,0) size 2000x2000 } level 2 { room at (0,0) size 5000x4000 } }';

suite("the build-time drawing of a live fence", () => {
  it("is the compiler's own, with its exact ratio and facts", () => {
    const { withDrawings, files } = fenceDrawings({ compile, describe });
    const source = 'plan "One" { room at (0,0) size 5000x4000 label "客厅" }';
    const html = withDrawings(`<p>before</p>\n${tag(`${source}\n`)}\n<template #fallback></template>\n</ArchLive>\n`);
    const line = html.split("\n")[1]!;
    expect(line.startsWith(tag(`${source}\n`).slice(0, -1)), "the tag itself is unchanged").toBe(true);
    const [, file, w, h, facts] = ATTRS.exec(line)!;
    const { svg } = compile(source, { noCache: true });
    expect(files.get(file!)).toBe(svg);
    expect(svg).toContain(` ${w} ${h}"`);
    expect(facts).toBe("1 room · 0 doors · 0 windows · 20 m² (net)");
  });

  it("draws the storey the fence selects", () => {
    const { withDrawings, files } = fenceDrawings({ compile, describe });
    const pages = compile(two, { noCache: true }).pages!;
    for (const [i, area] of [
      [0, "4 m²"],
      [1, "20 m²"],
    ] as const) {
      const [, file, , , facts] = ATTRS.exec(withDrawings(tag(two, ` level="${pages[i]!.level}"`)))!;
      expect(files.get(file!)).toBe(pages[i]!.svg);
      expect(facts).toContain(area);
    }
    expect(files.size).toBe(2);
  });

  it("leaves a fence it cannot draw to the widget, which says why", () => {
    const { withDrawings, files } = fenceDrawings({ compile, describe });
    for (const bare of [tag("romo"), tag(two, ' level="9"'), tag(two, ' level=""'), '<ArchLive :src="X" />'])
      expect(withDrawings(bare)).toBe(bare);
    expect(files.size).toBe(0);
  });

  it("covers every live fence of the language reference", { timeout: 30_000 }, () => {
    const { withDrawings } = fenceDrawings({ compile, describe });
    const fences = readFileSync("docs/language-reference.md", "utf8")
      .replaceAll("\r\n", "\n")
      .split(/^```/m)
      .filter((block) => /^arch(?: level=\d+)?\n/.test(block));
    expect(fences.length).toBeGreaterThan(40);
    for (const block of fences) {
      const at = block.indexOf("\n");
      const level = /level=(\d+)/.exec(block.slice(0, at))?.[1];
      expect(withDrawings(tag(block.slice(at + 1), level && ` level="${level}"`)), block.slice(0, 120)).toMatch(ATTRS);
    }
  });
});
