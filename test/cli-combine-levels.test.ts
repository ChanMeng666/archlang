/** `--combine-levels` (card RM9.346): every storey of a plan in one picture, at one scale, no two overlapping; without the flag nothing moves. */

import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import {
  COMBINE_MAX_LEVELS,
  COMBINE_PNG_MAX_SIDE,
  type CombinedLayout,
  combineLevels,
} from "../src/cli/combine-levels.js";
import { buildManifest, compile, PNG_PREVIEW_WIDTH } from "../src/index.js";
import { inkWidth } from "../src/text-metrics.js";
import { runArch } from "./helpers/cli.js";

const HOUSE = "examples/two-storey.arch";
const STUDIO = "examples/studio.arch";
const MULTI = ["garden-house", "hillside-villa", "townhouse", "turning-stair", "two-storey"].map(
  (n) => `examples/${n}.arch`,
);
const dir = (): string => mkdtempSync(join(tmpdir(), "archlang-combine-"));
const pagesOf = (source: string) => compile(source, { noCache: true }).pages!;
const combine = (source: string) => combineLevels(pagesOf(source));

/** A room per storey: `[level, x, y, w, d]`, with `extra` plan-level lines. */
const storeys = (rows: number[][], extra = ""): string =>
  `plan "T" {\n${extra}\n${rows
    .map(([n, x, y, w, d]) => `level ${n} "Floor ${n}" { room id=r at (${x},${y}) size ${w}x${d} label "R" }`)
    .join("\n")}\n}\n`;

const tower = (n: number): string => storeys(Array.from({ length: n }, (_, i) => [i + 1, 0, 0, 4000, 3000]));

/** Every nested drawing as the SVG itself places it, read back from the markup, not from the layout. */
const nested = (svg: string) =>
  [
    ...svg.matchAll(
      /<svg x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" viewBox="([^ ]+) ([^ ]+) ([^ ]+) ([^"]+)"/g,
    ),
  ].map((m) => {
    const [x, y, w, h, vx, vy, vw, vh] = m.slice(1).map(Number) as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    return { x, y, w, h, vx, vy, vw, vh };
  });

/** A storey's title: x, y, font size and text of the text that stands just before a nested drawing. */
const TITLE = /<text x="([^"]+)" y="([^"]+)" font-size="([^"]+)" font-weight="700"[^>]*>([^<]*)<\/text>\n<svg x=/g;
const unescaped = (s: string): string => s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

/** One scale, nothing outside the picture, no two storeys meeting, and every title clear of every storey. */
function checkPicture(svg: string, layout: CombinedLayout): void {
  const at = nested(svg);
  expect(at.map((b) => [b.x, b.y, b.w, b.h])).toEqual(layout.levels.map((l) => [l.x, l.y, l.width, l.height]));
  // Each title is the text just before its storey's drawing; its box is one font size high, on its centre line.
  const titles = [...svg.matchAll(TITLE)].map((m) => {
    const [x, y, size] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return { x0: x, x1: x + inkWidth(unescaped(m[4]!), size), y0: y - size / 2, y1: y + size / 2 };
  });
  expect(titles).toHaveLength(at.length);
  for (const [i, t] of titles.entries()) {
    expect(t.y0).toBeGreaterThanOrEqual(0);
    expect(t.y1).toBeLessThanOrEqual(at[i]!.y);
    expect(t.x0 >= 0 && t.x1 <= layout.width).toBe(true);
    for (const b of at) expect(t.x1 <= b.x || b.x + b.w <= t.x0 || t.y1 <= b.y || b.y + b.h <= t.y0).toBe(true);
  }
  for (const [i, a] of at.entries()) {
    // The scale is width over viewBox width: 1 on both axes of every storey.
    expect([a.w / a.vw, a.h / a.vh]).toEqual([1, 1]);
    expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= layout.width && a.y + a.h <= layout.height).toBe(true);
    for (const b of at.slice(i + 1))
      expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
  }
}

/** The titles as drawn: the texts between two nested drawings. */
const titlesOf = (svg: string): string[] => [...svg.matchAll(TITLE)].map((m) => m[4]!);

describe("the picture", () => {
  it.each(MULTI)("%s: one scale, no overlap, every storey's drawing embedded whole", (file) => {
    const pages = pagesOf(readFileSync(file, "utf8"));
    const { svg, layout } = combineLevels(pages);
    checkPicture(svg, layout);
    expect(layout.levels.map((l) => l.level)).toEqual(pages.map((p) => p.level));
    for (const p of pages) {
      // Undo the id prefix, and the storey's own drawing is there byte for byte.
      const inner = p.svg.slice(p.svg.indexOf(">") + 1, p.svg.lastIndexOf("</svg>"));
      expect(svg.replaceAll(` id="L${p.level}-`, ' id="').replaceAll(`="url(#L${p.level}-`, '="url(#')).toContain(
        inner,
      );
    }
  });

  it.each(MULTI)("%s: every id is unique, and every reference reaches one in its own storey", (file) => {
    const { svg } = combine(readFileSync(file, "utf8"));
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!);
    expect(new Set(ids).size).toBe(ids.length);
    const refs = [...svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]!);
    expect(refs.length).toBeGreaterThan(0);
    expect(refs.filter((r) => !ids.includes(r))).toEqual([]);
  });

  it("puts one point of the plan at one place in every cell", () => {
    const { svg, layout } = combine(readFileSync("examples/townhouse.arch", "utf8"));
    expect([layout.aligned, layout.columns, layout.rows]).toEqual([true, 2, 2]);
    // Where the plan's origin falls, less the cell's own corner: the title's x, and the row's pitch.
    const titleX = [...svg.matchAll(/<text x="([^"]+)"[^>]*font-weight="700"[^>]*>[^<]*<\/text>\n<svg x=/g)].map((m) =>
      Number(m[1]),
    );
    const at = nested(svg);
    const dx = at.map((b, i) => b.x - b.vx - titleX[i]!);
    for (const d of dx) expect(d).toBeCloseTo(dx[0]!, 1);
    expect(at[0]!.y - at[0]!.vy).toBeCloseTo(at[1]!.y - at[1]!.vy, 1);
  });

  it("centres storeys drawn far apart instead of sharing one frame", () => {
    const { svg, layout } = combine(
      storeys([
        [1, 0, 0, 4000, 3000],
        [2, 900000, 0, 8000, 6000],
      ]),
    );
    expect(layout.aligned).toBe(false);
    checkPicture(svg, layout);
    expect(layout.width).toBeLessThan(100000);
  });

  it.each([
    ["wide", 90000, 3000, 1],
    // 5 until card RM9.715: each page is now wider, to stand its title block beside its scale bar.
    ["tall", 3000, 90000, 3],
  ])("lays a %s plan of five storeys out nearest to square", (_, w, d, columns) => {
    const { svg, layout } = combine(storeys([1, 2, 3, 4, 5].map((n) => [n, 0, 0, w, d])));
    expect(layout.columns).toBe(columns);
    checkPicture(svg, layout);
  });

  it("draws a basement, one storey alone, and a storey smaller than the rest", () => {
    const basement = combine(
      storeys([
        [-1, 0, 0, 4000, 3000],
        [0, 0, 0, 9000, 7000],
        [1, 2000, 1000, 3000, 3000],
      ]),
    );
    checkPicture(basement.svg, basement.layout);
    expect(titlesOf(basement.svg)).toEqual(["LEVEL -1 — Floor -1", "LEVEL 0 — Floor 0", "LEVEL 1 — Floor 1"]);
    const one = combine(storeys([[3, 0, 0, 4000, 3000]]));
    checkPicture(one.svg, one.layout);
    expect([one.layout.columns, one.layout.rows]).toEqual([1, 1]);
  });

  it("titles a storey in the plan's own words, and cuts a name wider than its cell", () => {
    const words = combine(storeys([[1, 0, 0, 4000, 3000]], 'sheet text { level "Etage" }'));
    expect(titlesOf(words.svg)).toEqual(["Etage 1 — Floor 1"]);
    const hidden = combine(storeys([[1, 0, 0, 4000, 3000]], "title hidden"));
    expect(titlesOf(hidden.svg)).toEqual(["LEVEL 1 — Floor 1"]);
    const long = combine(`plan "T" { level 1 "${"W & <x> ".repeat(500)}" { room at (0,0) size 4000x3000 } }`);
    const [title] = titlesOf(long.svg);
    expect(title).toMatch(/^LEVEL 1 — W &amp; &lt;x&gt; .*…$/);
    expect(title!.length).toBeLessThan(150);
  });

  it("leaves a label that looks like an id or a reference alone", () => {
    const label = " id= url(#poche)";
    const { svg } = combine(`plan "T" { level 1 { room at (0,0) size 9000x9000 label "${label}" } }`);
    expect(svg).toContain(`${label}<`);
  });

  it("sizes a PNG so each storey is as wide as `preview` draws one, up to a longest side", () => {
    const two = combine(readFileSync(HOUSE, "utf8"));
    const cell = two.layout.levels[0]!.width;
    expect((two.pngWidth * cell) / two.layout.width).toBeCloseTo(PNG_PREVIEW_WIDTH, -1);
    const many = combine(tower(COMBINE_MAX_LEVELS));
    const height = (many.pngWidth * many.layout.height) / many.layout.width;
    expect(Math.max(many.pngWidth, height)).toBeLessThanOrEqual(COMBINE_PNG_MAX_SIDE + 1);
    checkPicture(many.svg, many.layout);
  });
});

/** What each command can write, in the words its help and its refusal use. */
const OUTPUT: Record<string, string> = { compile: "SVG or PNG", preview: "PNG" };

describe("the commands", () => {
  it("compile writes one SVG to the -o file and reports the layout", async () => {
    const d = dir();
    const r = await runArch(["compile", HOUSE, "--combine-levels", "-o", join(d, "h.svg"), "--json"]);
    expect(r.status).toBe(0);
    expect(readdirSync(d)).toEqual(["h.svg"]);
    const out = JSON.parse(r.stdout);
    const svg = readFileSync(join(d, "h.svg"), "utf8");
    checkPicture(svg, out.combined);
    expect(out.combined.levels.map((l: { name: string }) => l.name)).toEqual(["Ground floor", "First floor"]);
    expect(titlesOf(svg)).toEqual(["LEVEL 1 — Ground floor", "LEVEL 2 — First floor"]);
    // Its storeys are drawn on a sheet; the joined picture is not one.
    expect(out.summary.scale_true).toBe(false);
    expect(/^<svg [^>]*>/.exec(svg)![0]).not.toMatch(/ width=/);

    const streamed = await runArch(["compile", HOUSE, "--combine-levels", "-o", "-"]);
    expect([streamed.status, streamed.stdout]).toEqual([0, svg]);
    const wide = await runArch(["compile", HOUSE, "--combine-levels", "--width", "800", "-o", "-"]);
    expect(wide.stdout).toMatch(/^<svg [^>]* width="800" height="[\d.]+" /);
    const check = JSON.parse((await runArch(["compile", HOUSE, "--combine-levels", "--json"])).stdout);
    expect([check.written, check.bytes]).toEqual([false, Buffer.byteLength(svg)]);
  });

  it("preview and compile -f png write one PNG of the reported width", async () => {
    const d = dir();
    const size = (f: string): number[] => {
      const b = readFileSync(join(d, f));
      return [b.readUInt32BE(16), b.readUInt32BE(20)];
    };
    const p = await runArch(["preview", HOUSE, "--combine-levels", "-o", join(d, "p.png"), "--json"]);
    const out = JSON.parse(p.stdout);
    expect(size("p.png")[0]).toBe(out.width);
    expect(size("p.png")[1]! / size("p.png")[0]!).toBeCloseTo(out.combined.height / out.combined.width, 2);
    await runArch(["compile", HOUSE, "--combine-levels", "-o", join(d, "c.png")]);
    expect(readFileSync(join(d, "c.png")).equals(readFileSync(join(d, "p.png")))).toBe(true);
    await runArch(["preview", HOUSE, "--combine-levels", "-w", "300", "-o", join(d, "w.png")]);
    expect(size("w.png")[0]).toBe(300);
    await runArch(["preview", HOUSE, "--combine-levels", "-w", "300", "-s", "2", "-o", join(d, "s.png")]);
    expect(size("s.png")[0]).toBe(600);
  }, 30_000);

  it("paints every storey's own box in the PNG", async () => {
    const target = join(dir(), "t.png");
    const r = await runArch([
      "preview",
      "examples/townhouse.arch",
      "--combine-levels",
      "-w",
      "900",
      "-o",
      target,
      "--json",
    ]);
    const { combined } = JSON.parse(r.stdout) as { combined: CombinedLayout };
    const png = PNG.sync.read(readFileSync(target));
    const k = png.width / combined.width;
    const pixel = (x: number, y: number): number => png.data.readUInt32BE((y * png.width + x) * 4);
    const background = pixel(0, 0);
    expect(combined.levels).toHaveLength(3);
    for (const b of combined.levels) {
      let drawn = 0;
      for (let y = Math.ceil(b.y * k); y < Math.floor((b.y + b.height) * k); y++)
        for (let x = Math.ceil(b.x * k); x < Math.floor((b.x + b.width) * k); x++)
          if (pixel(x, y) !== background) drawn++;
      expect(drawn, `level ${b.level}`).toBeGreaterThan(1000);
    }
  }, 30_000);

  it("--accessible names the picture and each storey, with ids that resolve", async () => {
    const r = await runArch(["compile", HOUSE, "--combine-levels", "--accessible", "--acc-id-prefix", "h", "-o", "-"]);
    const svg = r.stdout;
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!);
    expect(new Set(ids).size).toBe(ids.length);
    const named = [...svg.matchAll(/role="(\w+)" aria-labelledby="([^"]+)"/g)].map((m) => [m[1], m[2]!.split(" ")]);
    expect(named).toEqual([
      ["group", ["h-title", "h-desc"]],
      ["img", ["L1.h.h-title", "L1.h.h-desc"]],
      ["img", ["L2.h.h-title", "L2.h.h-desc"]],
    ]);
    for (const [, refs] of named) for (const ref of refs as string[]) expect(ids).toContain(ref);
  });

  it("keeps ids and local references distinct across two inline drawings with different prefixes", () => {
    const room = 'room at (0,0) size 3000x2000 label "Hall" floor timber';
    const draw = (idPrefix: string, levels: number) => {
      const storeys = Array.from({ length: levels }, (_, i) => `level ${i + 1} { ${room} }`).join("\n");
      const src = levels ? `plan "A" { ${storeys} }` : `plan "B" { ${room} }`;
      const result = compile(src, { accessible: { idPrefix }, noCache: true });
      expect(result.errors).toEqual([]);
      return levels ? combineLevels(result.pages!).svg : result.svg;
    };
    const check = (a: string, b: string) => {
      const ids = (svg: string) => Array.from(svg.matchAll(/ id="([^"]+)"/g), (m) => m[1]!);
      const page = ids(a + b);
      expect(new Set(page).size).toBe(page.length);
      for (const drawing of [a, b]) {
        const own = new Set(ids(drawing));
        const names = [...drawing.matchAll(/aria-labelledby="([^"]+)"/g)];
        expect(names.length).toBeGreaterThan(0);
        for (const m of names) for (const ref of m[1]!.split(" ")) expect(own.has(ref)).toBe(true);
        for (const m of drawing.matchAll(/url\(#([^)]+)\)/g)) expect(own.has(m[1]!)).toBe(true);
      }
    };
    check(draw("a", 2), draw("L1-a", 0));
    const unit = fc.constantFrom(..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-");
    // Leave room for two copies of the prefix in a storey id before the 64-character limit.
    const prefixes = fc.sample(fc.string({ unit, minLength: 1, maxLength: 25 }), { seed: 9836, numRuns: 200 });
    for (const [i, p] of prefixes.entries()) {
      const levels = 2 + (i % 2);
      const first = draw(`${p}_${i}`, levels);
      // Skip the grid title. Try to claim a storey's actual title id as the second grid's
      // outer title, whatever separator the compiler uses. Let compile clean the prefix.
      const inner = Array.from(first.matchAll(/<title id="([^"]+)-title">/g), (m) => m[1]!).slice(1);
      expect(inner).toHaveLength(levels);
      check(first, draw(inner[Math.floor(i / 2) % levels]!, 5 - levels));
    }
    const end = "z".repeat(63);
    check(draw(`${end}a`, 2), draw(`${end}b`, 3));
  });

  it("a plan with no `level` blocks is drawn as without the flag", async () => {
    const d = dir();
    for (const [cmd, ext] of [
      ["compile", "svg"],
      ["preview", "png"],
    ] as const) {
      const run = async (name: string, flags: string[]) => {
        const target = join(d, `${name}.${ext}`);
        const r = await runArch([cmd, STUDIO, ...flags, "-o", target, "--json"]);
        return [r.status, r.stdout.replaceAll(name, ""), readFileSync(target)];
      };
      expect(await run("joined", ["--combine-levels"])).toEqual(await run("plain", []));
    }
  }, 60_000);

  it("without the flag a multi-storey plan writes each storey's own drawing, as it did", async () => {
    const d = dir();
    const r = await runArch(["compile", HOUSE, "-o", join(d, "h.svg"), "--json"]);
    expect(JSON.parse(r.stdout).combined).toBeUndefined();
    expect(readdirSync(d).sort()).toEqual(["h.L1.svg", "h.L2.svg"]);
    for (const p of pagesOf(readFileSync(HOUSE, "utf8")))
      expect(readFileSync(join(d, `h.L${p.level}.svg`), "utf8")).toBe(p.svg);
  });

  it.each([
    ["compile", ["--level", "1"], "--level"],
    ["compile", ["--view", "iso"], "--view"],
    ["compile", ["-f", "pdf"], "-f pdf"],
    ["compile", ["-f", "dxf"], "-f dxf"],
    ["compile", ["-f", "txt"], "-f txt"],
    ["compile", ["-f", "json"], "-f json"],
    ["compile", ["-o", "x.pdf"], "-f pdf"],
    ["compile", ["-o", "s-{level}.svg"], "{level} in -o"],
    ["preview", ["--level", "1"], "--level"],
    ["preview", ["--view", "axon"], "--view"],
    ["preview", ["--review"], "--review"],
    ["preview", ["--ascii"], "--ascii"],
  ])("%s refuses it with %j", async (cmd, flags, named) => {
    const r = await runArch([cmd, HOUSE, "--combine-levels", ...flags]);
    expect([r.status, r.stdout]).toEqual([3, ""]);
    expect(r.stderr).toContain(
      `--combine-levels cannot be combined with ${named}: it draws every storey's plan in one ${OUTPUT[cmd]} file`,
    );
  });

  it("draws up to the limit and refuses one storey more, writing nothing", async () => {
    const d = dir();
    const run = (n: number, cmd: string) => {
      writeFileSync(join(d, "t.arch"), tower(n));
      return runArch([
        cmd,
        join(d, "t.arch"),
        "--combine-levels",
        "--json",
        ...(cmd === "preview" ? ["-w", "200"] : []),
      ]);
    };
    expect((await run(COMBINE_MAX_LEVELS, "compile")).status).toBe(0);
    for (const cmd of ["compile", "preview"]) {
      const r = await run(COMBINE_MAX_LEVELS + 1, cmd);
      expect(r.status).toBe(3);
      expect(r.stderr).toContain(`at most ${COMBINE_MAX_LEVELS} storeys`);
    }
    expect(readdirSync(d)).toEqual(["t.arch"]);
    const flags = buildManifest("0.0.0").commands.flatMap((c) =>
      c.flags.filter((f) => f.flag === "--combine-levels").map((f) => [c.name, f.description] as const),
    );
    expect(flags.map(([name]) => name).sort()).toEqual(["compile", "preview"]);
    for (const [name, description] of flags) {
      expect(description).toContain(`at most ${COMBINE_MAX_LEVELS} storeys`);
      expect(description).toContain(`multi-storey plan in one ${OUTPUT[name]}, each under its title`);
    }
  });

  it("a broken plan and a --strict warning fail as they do without the flag", async () => {
    const d = dir();
    const bad = join(d, "bad.arch");
    writeFileSync(bad, 'plan "B" { level 1 { room at (0,0) size @ } }\n');
    const target = join(d, "b.svg");
    const [a, b] = [
      await runArch(["compile", bad, "-o", target, "--json"]),
      await runArch(["compile", bad, "-o", target, "--json", "--combine-levels"]),
    ];
    expect(b).toEqual(a);
    expect(b.status).toBe(2);
    writeFileSync(bad, tower(2));
    expect((await runArch(["compile", bad, "-o", target, "--strict", "--combine-levels"])).status).toBe(2);
    expect(readdirSync(d)).toEqual(["bad.arch"]);
  });
});

it("scopes paint and accessibility references while preserving literal url(#…) text and source labels", async () => {
  const room =
    'room id=a at (0,0) size 3000x4000 label "url(#卧室)" floor timber\nwalls from rooms exterior 200 partition 100';
  const plan = (body: string) => `plan "url(#P)" {
    accTitle "url(#标题)"
    accDescr "url(#说明)"
    ${body}
  }`;
  const draw = async (body: string, combine: boolean) => {
    const args = ["compile", "-", "--annotate", "--accessible", "-o", "-"];
    const r = await runArch(combine ? [...args, "--combine-levels"] : args, { input: plan(body) });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout;
  };
  const single = await draw(room, false);
  expect(await draw(room, true)).toBe(single);
  expect(single).toContain('data-arch-label="url(#卧室)"');
  const svg = await draw(`level 0 { ${room} }\nlevel 1 { ${room} }`, true);
  const labels = [...svg.matchAll(/data-arch-label="([^"]+)"/g)].map((m) => m[1]);
  expect(labels.length).toBeGreaterThanOrEqual(2);
  expect(new Set(labels)).toEqual(new Set(["url(#卧室)"]));
  const masks = [...svg.matchAll(/ mask="url\(#([^)]+)\)"/g)].map((m) => m[1]!);
  expect(masks).toHaveLength(2);
  for (const n of [0, 1]) {
    expect(svg).toContain(`<title id="L${n}.arch.arch-title">url(#标题)</title>`);
    expect(svg).toContain(`<desc id="L${n}.arch.arch-desc">url(#说明)</desc>`);
    expect(svg).toContain(`aria-labelledby="L${n}.arch.arch-title L${n}.arch.arch-desc"`);
    expect(svg).toContain(` id="L${n}.arch.poche"`);
    expect(svg).toContain(` fill="url(#L${n}.arch.poche)"`);
    expect(masks[n]).toContain(`L${n}.arch.arch-knockout-`);
    expect(svg).toContain(`<mask id="${masks[n]}"`);
  }
});
