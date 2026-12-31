/**
 * The home page's first screen (card RM9.872): one small plan and the two changes a visitor can make
 * to it. `home-plan.js` is the string work the page, its raw copy and the build share, run here with
 * the real compiler in every state the controls can reach: 7 widths, with the door and without.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { stripHeaderComments } from "../docs-site/.vitepress/theme/strip-header-comments.js";
// @ts-expect-error plain .js module without declarations
import * as homePlan from "../docs-site/.vitepress/theme/home-plan.js";
// @ts-expect-error a generated .js module without declarations
import { highlightArch } from "../docs-site/.vitepress/theme/arch-highlight.js";

type State = { width: number; door: boolean };
const H = homePlan as {
  WIDTHS: number[];
  shownPlan: (source: string) => string;
  FRAME: { x: number; y: number; width: number; height: number };
  writtenPlan: (source: string) => { width: number; room: string };
  planAt: (source: string, state: State) => string;
  frameDrawing: (svg: string) => string;
  drawnWords: (svg: string) => string[];
  markChanged: (svg: string, written: string[]) => string;
  markRoom: (svg: string, span: { start: number; end: number } | undefined) => string;
  markSize: (html: string, source: string, width: number) => string;
};

const FILE = readFileSync("docs/lessons/jobs/home-plan.arch", "utf8").replace(/\r\n/g, "\n");
const RAW = stripHeaderComments(FILE);
const written = H.writtenPlan(RAW);
const draw = (source: string): string =>
  compile(source, { noCache: true, drawingOnly: true, annotate: true } as Parameters<typeof compile>[1]).svg;
const STATES: State[] = H.WIDTHS.flatMap((width) => [true, false].map((door) => ({ width, door })));
const marked = (svg: string): string[] =>
  [...svg.matchAll(/<text class="is-changed"[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!);

suite("the plan in every state the controls reach", () => {
  it("starts from the plan as written, in even steps", () => {
    expect(H.WIDTHS).toContain(written.width);
    const step = H.WIDTHS[1]! - H.WIDTHS[0]!;
    expect(H.WIDTHS).toEqual(H.WIDTHS.map((_, i) => H.WIDTHS[0]! + i * step));
    expect(H.planAt(RAW, { width: written.width, door: true })).toBe(RAW);
  });

  it.each(STATES)("width $width, door $door: compiles clean, and only a missing door is reported", (state) => {
    const source = H.planAt(RAW, state);
    expect(source.split("\n")).toHaveLength(RAW.split("\n").length);
    expect(H.writtenPlan(H.planAt(RAW, { ...state, door: true })).width).toBe(state.width);
    expect(compile(source, { noCache: true }).diagnostics).toEqual([]);
    const room = describe(source).rooms.find((r) => r.label === written.room)!;
    expect(room.area_m2).toBeCloseTo((state.width * 3200) / 1e6, 2);
    expect(lint(source).map((d) => d.code)).toEqual(state.door ? [] : ["W_ROOM_DISCONNECTED"]);
  });

  // The page shows one finding, taken when the site is built (sync-docs.mjs), at every width.
  it("without the door says the same thing, about the same words, at every width", () => {
    const found = H.WIDTHS.map((width) => lint(H.planAt(RAW, { width, door: false }))[0]!);
    expect(new Set(found.map((d) => JSON.stringify([d.message, d.span!.start, d.span!.end]))).size).toBe(1);
    expect(H.shownPlan(FILE)).toBe(RAW);
  });

  it("takes out the door between the rooms and no other line", () => {
    const [before, after] = [RAW, H.planAt(RAW, { width: written.width, door: false })].map((s) => s.split("\n"));
    const moved = before!.flatMap((line, i) => (line === after![i] ? [] : [[line, after![i]]]));
    expect(moved).toHaveLength(1);
    expect(moved[0]![0]).toMatch(/^ {2}door between living and bedroom /);
    expect(moved[0]![1]).toBe(`  # ${moved[0]![0]!.trimStart()}`);
  });

  it("refuses a plan that lost what the controls edit", () => {
    expect(() => H.writtenPlan(RAW.replace("id=living", "id=lounge"))).toThrow(/living room/);
    expect(() => H.writtenPlan(RAW.replace("  door between", "  # door between"))).toThrow(/door/);
  });
});

suite("what the page marks", () => {
  const words = H.drawnWords(draw(RAW));

  it.each(H.WIDTHS)("at %i the drawing marks the width and the room's area, and nothing else", (width) => {
    const svg = draw(H.planAt(RAW, { width, door: true }));
    const shown = H.markChanged(svg, words);
    if (width === written.width) return expect(shown).toBe(svg);
    const changed = H.drawnWords(svg);
    const area = changed[changed.indexOf(written.room) + 1]!;
    expect(area).toMatch(/ m²$/);
    expect(marked(shown).sort()).toEqual([area, String(width)].sort());
    // Marks only: with them taken out the drawing is the compiler's, byte for byte.
    expect(shown.replaceAll('class="is-changed" ', "")).toBe(svg);
  });

  it("taking the door out marks no number, only the room the message names", () => {
    const source = H.planAt(RAW, { width: written.width, door: false });
    const svg = draw(source);
    expect(H.markChanged(svg, words)).toBe(svg);
    const shown = H.markRoom(svg, lint(source)[0]!.span);
    expect(shown.match(/class="is-flagged"/g)).toHaveLength(1);
    const room = describe(source).rooms.find((r) => r.label === "Bedroom")!;
    const polygon = shown.slice(shown.lastIndexOf("<polygon", shown.indexOf('class="is-flagged"')));
    expect(polygon.slice(0, polygon.indexOf(">"))).toContain(`${room.bbox.x},${room.bbox.y}`);
    expect(H.markRoom(svg, undefined)).toBe(svg);
  });

  it("a new width and no door at once: both marks, and the same finding", () => {
    for (const width of H.WIDTHS.filter((w) => w !== written.width)) {
      const source = H.planAt(RAW, { width, door: false });
      const [finding] = lint(source);
      const shown = H.markRoom(H.markChanged(draw(source), words), finding!.span);
      expect(marked(shown), String(width)).toHaveLength(2);
      expect(marked(shown)).toContain(String(width));
      expect(shown.match(/class="is-flagged"/g)).toHaveLength(1);
      const html = H.markSize((highlightArch as (s: string) => string)(source), source, written.width);
      expect(html).toContain(`<span class="knob is-changed">${width}</span>`);
    }
  });

  it.each(H.WIDTHS)("at %i the text marks the one number the control edits", (width) => {
    const source = H.planAt(RAW, { width, door: true });
    const html = (highlightArch as (s: string) => string)(source);
    const shown = H.markSize(html, source, written.width);
    const cls = width === written.width ? "knob" : "knob is-changed";
    expect(shown).toBe(html.replace(`>${width}x`, `><span class="${cls}">${width}</span>x`));
    expect(shown.split('class="knob').length - 1).toBe(1);
  });

  it("draws every state in one window that holds its walls and dimension lines", () => {
    const { x, y, width, height } = H.FRAME;
    const view = `viewBox="${x} ${y} ${width} ${height}"`;
    for (const state of STATES) {
      const svg = H.frameDrawing(draw(H.planAt(RAW, state)));
      expect(svg.slice(0, svg.indexOf(">"))).toContain(view);
      // Every word of the plan itself; the north arrow and the scale bar are outside, wholly.
      const at = [...svg.matchAll(/<text ([^>]*)>([^<]*)</g)].map(([, attrs, word]) => {
        const n = (name: string) => Number(new RegExp(`(?:^| )${name}="([-\\d.]+)"`).exec(attrs!)![1]);
        return { word, x: n("x"), y: n("y"), half: n("font-size") / 2 };
      });
      const inside = at.filter((t) => t.x > x && t.x < x + width && t.y > y && t.y < y + height);
      expect(inside.map((t) => t.word)).toEqual(H.drawnWords(svg).slice(0, 7));
      for (const t of inside) {
        expect(t.x - t.half).toBeGreaterThan(x);
        expect(t.y + t.half).toBeLessThan(y + height);
      }
      expect(state.width + 2700 + 200).toBeLessThan(x + width);
    }
  });
});
