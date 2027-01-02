/**
 * The PDF export backend (`src/export/pdf.ts`) — a PUBLISHED output format (`arch compile
 * -f pdf`), and until now 294 lines behind four assertions on one rectangle.
 *
 * Two things this suite exists to hold down.
 *
 * **1. The optional dep may not fail SILENTLY.** `pdfkit` is an `optionalDependency`, and
 * this suite used to open with `describe.skipIf(!available)`. That is not vacuous — vitest
 * reports a skip, so it never claimed to have asserted — but it does not FAIL in CI either,
 * so an install that quietly stopped pulling `optionalDependencies` would silently stop
 * testing a published output format and nothing would go red. `skipIf` has nowhere to hang
 * the CI throw, so the gate is restructured the way `test/png.test.ts` does it, under the
 * optional-dep rule: **required in CI** (a missing dep is the broken-install bug
 * it is), a **visible named skip** locally.
 *
 * **2. What the drawing actually contains.** Assertions go through the inflated page
 * CONTENT STREAM — the vector ops a reader sees — not the container's byte length, and
 * every expectation is DERIVED from the Scene under test (its theme colours, its title-block
 * rows, its primitive mix) rather than retyped, so a fixture that stops exercising a path
 * fails instead of quietly passing.
 *
 * ## Two shipped defects, now fixed and pinned the other way up
 *
 * **(a) `toPdf` is byte-deterministic** — as of the fix, and it was not before. pdfkit
 * defaults `Info /CreationDate` to `new Date()` (second granularity) and derives the trailer
 * `/ID` as an MD5 over the info dict including that timestamp in MILLISECONDS, so two renders
 * of the same Scene differed. Measured at the time: those were the ONLY two differing fields
 * — every content-stream byte, the whole xref table and `startxref` were already identical.
 * `toPdf` now passes a fixed `info.CreationDate` (the Unix epoch, `(D:19700101000000Z)` — an
 * obvious sentinel, not a plausible-looking date), which makes both fields constant. The two
 * tests below used to be "the drawn page is identical" plus "every differing byte lies inside
 * one of two recognised spans"; **there is no mask any more**, so the honest assertion is
 * whole-file byte identity across two renders separated by a forced wall-clock second — which
 * is precisely what used to fail, and which by construction also catches a NEW variable field
 * (a `ModDate`, a random `/ID`) rather than tolerating it. A second test pins the sentinel
 * literal so a pdfkit upgrade that stopped honouring `info.CreationDate` names itself.
 *
 * **(b) Poché reaches the PDF** — also as of the fix, and it did not before. `drawNode`'s
 * switch handled polygon/line/region/arc/circle/text with no `hatch` case and no `default`,
 * and the `wallFill` layer is exactly one `hatch` primitive, so every PDF this project had
 * ever exported drew hollow walls while the module header of `src/export/pdf.ts` promised the
 * opposite. A `hatch` is the same multi-loop nonzero path a `region` is, so the two now share
 * one `case`, and `fillColor`'s `url(…) → theme.pocheBase` branch — dead code for as long as
 * the gap existed — is what gives it its colour. The characterisation test below is inverted,
 * keeping its shape: the same colour formatter is still shown to find a colour that is drawn,
 * so a passing assertion cannot be a mis-formatted needle that happens to match.
 *
 * **(c) The `layoutChrome` fallback is wrong for a sheet.** `toPdf` and `drawChrome` both fall
 * back to recomputing the chrome when a Scene carries none. On the historical (no-`paper`)
 * path that reproduces the stored layout byte-for-byte — asserted below. With a `paper` it
 * does not: `toScene` positions the chrome against the PAGE rectangle and the fallback
 * re-derives it against the drawing BOUNDS, so the scale bar and title block move tens of
 * metres. Unreachable today (every `toScene` Scene carries `chrome`), so it is a latent trap
 * in a documented hand-built-Scene path rather than a shipped bug — pinned, and flipped when
 * fixed.
 *
 * **(d) Text is embedded, not Helvetica.** The backend drew with pdfkit's default
 * standard-14 Helvetica (`/Encoding /WinAnsiEncoding`) and never registered a face, so every
 * glyph outside Windows-1252 was silently dropped or remapped — Polish, Czech, Turkish,
 * Greek and Cyrillic labels came out as mojibake. It now embeds the same bundled Roboto
 * face the PNG backend uses (`doc.registerFont` + `doc.font`). That also means the content
 * stream carries `/Identity-H` glyph IDs resolved through a `/ToUnicode` CMap — which is why
 * {@link pdfStrings} decodes through that CMap rather than reading the hex back as character
 * codes.
 */

import { resolve } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { historicalNorth, layoutChrome } from "../src/chrome-layout.js";
import { compile } from "../src/index.js";
import { parse } from "../src/parser.js";
import { toScene } from "../src/to-scene.js";
import { toPdf } from "../src/export/pdf.js";
import { EXTRA_THIN_RATIO, RENDER_PASSES, type Scene, type SceneNode } from "../src/scene.js";
import { OUTDOOR_KINDS } from "../src/ast.js";
import { FLOOR_MATERIALS, FLOOR_PATTERNS, GROUND_MATERIALS, isFloorPattern, KNOWN_MATERIALS } from "../src/hatches.js";
import { knockoutMasks } from "../src/backends/svg.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { FLOOR_TINT_MATERIAL, roomFloorFill } from "../src/elements/room.js";
import { groundMaterial, groundTintUnder } from "../src/elements/outdoor.js";
import { isGroundSurfacePattern } from "../src/export/ground-pattern.js";
import { tintUnderPattern } from "../src/sheet-table-nodes.js";
import { DEFAULT_THEME, mergeTheme, THEMES, type Theme } from "../src/theme.js";
import { examples } from "./helpers/corpus.js";
import { readPdf } from "./helpers/pdf-content.js";
import { curveDimCases } from "./tables/curve-dims.js";
import { worldFor } from "./helpers/world.js";

async function hasPdfkit(): Promise<boolean> {
  try {
    await import("pdfkit" as string);
    return true;
  } catch {
    return false;
  }
}

const HAS_PDFKIT = await hasPdfkit();
const PDFKIT_REQUIRED = !!process.env.CI;

const sceneOf = (src: string) => toScene(resolve(parse(src).plan!).ir);

/** Parse-clean or the fixture is lying about what it exercises. */
function planOf(src: string) {
  const p = parse(src);
  const errors = p.diagnostics.filter((d) => d.severity === "error");
  if (errors.length) throw new Error(`fixture does not parse: ${errors.map((d) => d.message).join("; ")}`);
  return toScene(resolve(p.plan!).ir);
}

// ---------------------------------------------------------------------------
// Reading a PDF back: the drawing lives in a Flate-compressed content stream.

/** Every `stream … endstream` payload, inflated; undecompressable ones are dropped. */
function inflatedStreams(pdf: Uint8Array): string[] {
  const buf = Buffer.from(pdf);
  const out: string[] = [];
  const bytes = buf.toString("latin1");
  // PDFKit writes a direct /Length on every stream. A compressed payload may itself
  // end in CR or LF (or contain "endstream"), so only that byte count delimits it.
  const header = /\/Length\s+(\d+)\b[^<>]*>>\r?\nstream\r?\n/g;
  for (let m = header.exec(bytes); m; m = header.exec(bytes)) {
    const start = header.lastIndex;
    const end = start + Number(m[1]);
    if (!/^\r?\nendstream\b/.test(bytes.slice(end, end + 12))) throw new Error("invalid PDF stream length");
    header.lastIndex = end;
    try {
      out.push(inflateSync(buf.subarray(start, end)).toString("latin1"));
    } catch {
      /* an uncompressed stream */
    }
  }
  return out;
}

/** The page's vector operator stream — what a reader actually sees drawn. */
function pageOps(pdf: Uint8Array): string {
  const ops = inflatedStreams(pdf).find((s) => s.includes(" cm\n"));
  if (ops === undefined) throw new Error("no page content stream found in the PDF");
  return ops;
}

/** Decode a PDF hex string of UTF-16BE code units to text. */
const uni = (hex: string) => {
  let s = "";
  for (let i = 0; i + 3 < hex.length; i += 4) s += String.fromCharCode(Number.parseInt(hex.slice(i, i + 4), 16));
  return s;
};

/**
 * The embedded font's `/ToUnicode` CMap, code point → text. An embedded TrueType
 * face uses `/Encoding /Identity-H`, so a content-stream code is a GLYPH ID, not a
 * character code; this map (written by pdfkit) is the only way back to the label.
 * Handles both `beginbfchar` (`<src> <dst>`) and `beginbfrange` (`<lo> <hi> <dst>`
 * plus the `<lo> <hi> [<dst> …]` array form the subset face emits).
 */
function toUnicodeMap(pdf: Uint8Array): Map<number, string> {
  const map = new Map<number, string>();
  for (const stream of inflatedStreams(pdf)) {
    for (const block of stream.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const m of block[1]!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        map.set(Number.parseInt(m[1]!, 16), uni(m[2]!));
      }
    }
    for (const block of stream.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      const body = block[1]!;
      for (const m of body.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\[([\s\S]*?)\]/g)) {
        const lo = Number.parseInt(m[1]!, 16);
        // A glyph may map to several Unicode code units (e.g. the fi ligature).
        [...m[3]!.matchAll(/<([0-9a-fA-F\s]+)>/g)].forEach((x, i) => {
          map.set(lo + i, uni(x[1]!.replace(/\s/g, "")));
        });
      }
      const scalar = body.replace(/\[[\s\S]*?\]/g, "");
      for (const m of scalar.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        const lo = Number.parseInt(m[1]!, 16);
        const hi = Number.parseInt(m[2]!, 16);
        const dst = Number.parseInt(m[3]!, 16);
        for (let c = lo; c <= hi; c++) map.set(c, String.fromCharCode(dst + (c - lo)));
      }
    }
  }
  return map;
}

/**
 * Every string drawn on the page, in draw order. pdfkit emits text as hex glyph-ID
 * runs inside one `TJ` array (`[<0001…> 0] TJ`); the codes resolve through the
 * embedded font's `/ToUnicode` CMap (see {@link toUnicodeMap}). The runs of ONE
 * array must be joined — kerning splits a word across several of them, which is why
 * "Left" is not a single `<…>`.
 */
function pdfStrings(pdf: Uint8Array): string[] {
  const cmap = toUnicodeMap(pdf);
  const decode = (hex: string) => {
    let s = "";
    for (let i = 0; i + 3 < hex.length; i += 4) {
      s += cmap.get(Number.parseInt(hex.slice(i, i + 4), 16)) ?? "";
    }
    return s;
  };
  const out: string[] = [];
  for (const m of pageOps(pdf).matchAll(/\[([^\]]*)\]\s*TJ/g)) {
    out.push([...m[1]!.matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => decode(h[1]!)).join(""));
  }
  return out;
}

/** `#rrggbb` as the exact `r g b` operand pdfkit writes for a `scn` colour op. */
const rgbOp = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).join(" ");

/** Every tiling-pattern paint on the page, in draw order: the pattern's resource name per `… /Pn scn`. */
const patternPaints = (ops: string): string[] => [...ops.matchAll(/ \/(P\d+) scn$/gm)].map((m) => m[1]!);

/**
 * Every tiling pattern a PDF paints with, by its resource name: its `/BBox`, `/Matrix` and inflated
 * cell. The names come from the page's `/Pattern` resources, each an indirect object.
 */
function tilingPatterns(pdf: Uint8Array): Map<string, { bbox: number[]; matrix: number[]; cell: string }> {
  const buf = Buffer.from(pdf);
  const text = buf.toString("latin1");
  const out = new Map<string, { bbox: number[]; matrix: number[]; cell: string }>();
  const res = text.indexOf("/Pattern <<");
  if (res < 0) return out;
  const nums = (dict: string, key: string) => {
    const at = dict.indexOf(`/${key} [`) + key.length + 3;
    return dict.slice(at, dict.indexOf("]", at)).split(" ").map(Number);
  };
  for (const m of text.slice(res, text.indexOf(">>", res)).matchAll(/\/(P\d+) (\d+) 0 R/g)) {
    const at = text.indexOf(`\n${m[2]} 0 obj\n`);
    const open = text.indexOf("\nstream\n", at);
    const dict = text.slice(at, open);
    const length = Number(/\/Length (\d+)/.exec(dict)![1]);
    const cell = inflateSync(buf.subarray(open + 8, open + 8 + length)).toString("latin1");
    out.set(m[1]!, {
      bbox: nums(dict, "BBox"),
      matrix: nums(dict, "Matrix"),
      cell,
    });
  }
  return out;
}

/** `/MediaBox [0 0 w h]` of the first page, in PostScript points. */
function mediaBox(pdf: Uint8Array): [number, number] {
  const m = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(new TextDecoder("latin1").decode(pdf));
  if (!m) throw new Error("no MediaBox in the PDF");
  return [Number(m[1]), Number(m[2])];
}

/**
 * The whole file as comparable text. There is deliberately no masking helper here any
 * more — see finding (a): the two wall-clock fields this suite used to mask are now
 * constant, so every byte is compared and a NEW variable field cannot hide.
 */
const pdfBytes = (pdf: Uint8Array) => new TextDecoder("latin1").decode(pdf);

/**
 * Run `f` with `Date` frozen at `iso`: two renders at distinct instants without waiting for a
 * clock to move (pdfkit's default CreationDate has second granularity, so a second apart is the
 * separation that used to make two renders differ in the Info dict as well as /ID).
 */
async function atInstant<T>(iso: string, f: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
  try {
    return await f();
  } finally {
    vi.useRealTimers();
  }
}

// ---------------------------------------------------------------------------
// Fixtures. Built inline (not read from examples/) so a change to the gallery can
// never silently change what this suite exercises.

const ROOM = 'plan "P" { room id=r at (0,0) size 4000x3000 label "Room" }';

/** Arcs, a circle, a dashed opening, rotated dimension text, poché, a mitre cap. */
const RICH = `plan "Rich" {
  wall exterior thickness 200 { (0,0) (6000,0) arc (6000,4000) radius 3600 (0,4000) close }
  wall partition thickness 100 { (3000,0) (3000,4000) }
  room id=a at (0,0) size 3000x4000 label "Left"
  room id=b circle at (4300,2000) radius 1200 label "Drum"
  door at (3000,2000) width 900 wall partition hinge left swing in
  opening at (1500,0) width 900 wall exterior
  door pocket at (4500,0) width 700 wall exterior slide right
  dims auto
}`;

const SHEET = `plan "Sheet Demo" {
  paper A2
  scale 1:100
  wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "Hall"
}`;

const TWO_STOREY = `plan "Tower" {
  level 1 {
    wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=g at (0,0) size 6000x4000 label "Ground"
  }
  level 2 {
    wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=u at (0,0) size 6000x4000 label "Upper"
  }
}`;

const THEMED = `plan "Themed" {
  theme { background: "#1e2127" room: "#272b33" wallFill: "#3a3f4b" }
  wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=a at (0,0) size 6000x4000 label "Living"
}`;

describe("PDF export", () => {
  if (!HAS_PDFKIT) {
    const gate = "optional dep pdfkit is installed";
    if (PDFKIT_REQUIRED) {
      it(gate, () => {
        throw new Error(
          "optional dep pdfkit missing in CI — install step is broken. The PDF backend was " +
            "NOT exercised (format, determinism, multi-page fan-out, the sheet page, the title " +
            "block, themes and poche all went unasserted) even though `arch compile -f pdf` is a " +
            "published output format. Check that the install step still pulls optionalDependencies " +
            "(npm ci without --omit=optional).",
        );
      });
    } else {
      // Visible in the reporter as a skip, with the reason in the name.
      it.skip(`${gate} (absent locally — PDF backend not exercised)`, () => {});
    }
    return;
  }

  it("prints complete prefixes before marked letters and emoji in the zone legend", async () => {
    const names = [
      "น้ำ",
      "نَّ",
      "שָׁ",
      "👍🏽",
      "🇯🇵",
      "क्ष",
      "\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}",
    ];
    const prefixes = names.map((_, i) => String.fromCharCode(65 + i).repeat(12));
    const zones = names.map(
      (glyph, i) => `zone z${i} "${prefixes[i]}${glyph}tail" fill "#aabbcc" {
        outdoor paving at (${i * 2500},0) size 2500x2500
      }`,
    );
    const scene = sceneOf(`plan "P" { legend\n${zones.join("\n")} }`);
    const printed = pdfStrings(await toPdf(scene));
    for (const prefix of prefixes) expect(printed).toContain(prefix + "...");
  });

  it.each(curveDimCases)(
    "prints each curve call-out once or less ($name, $mode)",
    async ({ src, labels, count }) => {
      const out = compile(src);
      expect(out.errors).toEqual([]);
      const strings = pdfStrings(await toPdf(out.scene!));
      for (const label of labels) expect(strings.filter((s) => s === label)).toHaveLength(count);
    },
    30_000,
  );

  const scene = sceneOf(ROOM);

  for (const file of examples()) {
    const source = readFileSync(file, "utf8");
    const plan = parse(source).plan;
    if (!plan?.scale) continue;
    const scale = plan.scale;
    it(`prints an accurate scale on every page of ${file}`, async () => {
      const result = compile(source, { world: worldFor(dirname(file)) });
      expect(result.errors).toEqual([]);
      for (const page of result.pages?.map((p) => p.scene) ?? [result.scene!]) {
        const pdf = await toPdf(page);
        const strings = pdfStrings(pdf);
        const row = strings.indexOf("SCALE");
        expect(row).toBeGreaterThanOrEqual(0);
        expect(strings[row + 1]).toBe(plan.paper ? scale : "NOT TO SCALE");
        if (plan.paper) {
          const [width, height] = mediaBox(pdf);
          const pointsPerMm = 72 / 25.4 / Number(scale.split(":")[1]);
          for (const measured of [width / page.width, height / page.height]) {
            expect(Math.abs(measured / pointsPerMm - 1)).toBeLessThanOrEqual(0.001);
          }
        }
      }
    });
  }

  it("produces a valid PDF (magic header + EOF trailer)", async () => {
    const pdf = await toPdf(scene);
    expect(pdf).toBeInstanceOf(Uint8Array);
    expect(pdf.length).toBeGreaterThan(100);
    const head = new TextDecoder().decode(pdf.slice(0, 5));
    expect(head).toBe("%PDF-");
    const tail = new TextDecoder().decode(pdf.slice(-6));
    expect(tail).toContain("EOF");
  });

  it("neutralises control characters and unpaired surrogates in labels", async () => {
    // The lexer admits any raw character except newline inside "…", so NUL, ESC
    // and a lone surrogate can reach the backend. plainText() must blank them
    // before pdfkit's string encoder sees them (identity on well-formed text).
    // Built via fromCharCode so this test file stays pure ASCII.
    const hostileLabel = [
      "a",
      String.fromCharCode(0),
      "b",
      String.fromCharCode(27),
      "c",
      String.fromCharCode(0xd800),
      "d",
    ].join("");
    const hostile = sceneOf(`plan "P" { room id=r at (0,0) size 4000x3000 label "${hostileLabel}" }`);
    const pdf = await toPdf(hostile);
    const head = new TextDecoder().decode(pdf.slice(0, 5));
    expect(head).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(100);
  });

  it("collapses spaces before measuring centred room labels and right-aligned title values", async () => {
    const sheet = (label: string, project: string) =>
      compile(`plan "A" {
        paper A4 scale 1:100
        room id=r at (0,0) size 6000x3000 label "${label}"
        title { project "${project}" }
      }`);
    const spaced = sheet(" A          B ", "  C  D  ");
    const control = sheet("A B", "C D");
    expect(spaced.errors).toEqual([]);
    expect(control.errors).toEqual([]);
    const pdf = await toPdf(spaced.scene!);
    expect(pdfStrings(pdf)).toEqual(expect.arrayContaining(["A B", "C D"]));
    // The same glyphs must also start at the same positions.
    expect(pdf).toEqual(await toPdf(control.scene!));
    expect(spaced.svg).toContain("> A          B </text>");
    expect(spaced.svg).toContain(">  C  D  </text>");
  });

  it.each([
    ["3000          mm", "3000 mm"],
    [" 3000 \t mm ", "3000 mm"],
    ["   ", ""],
    ["\u00a0A\u00a0\u00a0B  C\u00a0", "\u00a0A\u00a0\u00a0B C\u00a0"],
  ])("uses SVG spacing for dimension text %j", async (raw, expected) => {
    const result = compile(`plan "A" { north hidden scale hidden dim (0,0)->(0,3000) text "${raw}" }`);
    expect(result.errors).toEqual([]);
    const strings = pdfStrings(await toPdf(result.scene!));
    expect(strings).toEqual(expected ? [expected] : []);
  });

  it("emits vector content with selectable text (no rasterized image)", async () => {
    const pdf = await toPdf(scene);
    const bytes = new TextDecoder("latin1").decode(pdf);
    // A real, EMBEDDED text font (selectable text), and no image XObject (true
    // vector). The bundled Unicode face replaces pdfkit's standard-14 Helvetica,
    // which could not represent any label outside Windows-1252.
    expect(bytes).toContain("Roboto");
    expect(bytes).toContain("/FontFile2");
    expect(bytes).toContain("/Identity-H");
    expect(bytes).not.toContain("/Subtype /Image");
    // …and the label really is text, not outlined into paths.
    expect(pdfStrings(pdf)).toContain("Room");
  });

  it("draws a sheet table's hairline row rule at the extraThin width, as the SVG does", async () => {
    // The PDF reads `paint.width`; the SVG follows `lineWeight`. A schedule's row rule carried
    // `thin × 0.5` beside `extraThin` (`thin × 13/18`), so the two exports disagreed. No `paper`,
    // so no title block: nothing else on this page is drawn at half the thin pen.
    const src = `plan "T" {\n  units mm\n  schedule rooms\n  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,3000) (0,3000) close }\n  room id=a at (0,0) size 4000x3000 label "A"\n  room id=b at (4000,0) size 4000x3000 label "B"\n}\n`;
    const { svg, scene: s } = compile(src, { noCache: true });
    const thin = s!.sizes.thin;
    const hair = (thin * EXTRA_THIN_RATIO[0]) / EXTRA_THIN_RATIO[1];
    const rules = s!.nodes.filter((n) => n.layer === "annotations" && n.lineWeight === "extraThin");
    expect(rules.length, "the fixture must draw a hairline row rule").toBeGreaterThan(0);
    const widths = [...pageOps(await toPdf(s!)).matchAll(/^([\d.]+) w$/gm)].map((m) => Number(m[1]));
    const near = (w: number) => widths.filter((x) => Math.abs(x - w) < thin * 0.01).length;
    expect(near(hair)).toBeGreaterThan(0);
    expect(near(thin * 0.5)).toBe(0);
    // …and the SVG strokes its lines at that width too, and none at half the thin pen.
    const svgWidths = [...svg.matchAll(/<line [^<>]*stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(svgWidths.filter((x) => Math.abs(x - hair) < 0.01).length).toBeGreaterThan(0);
    expect(svgWidths.filter((x) => Math.abs(x - thin * 0.5) < 0.01).length).toBe(0);
  });

  it("embeds a Unicode font so labels outside WinAnsiEncoding survive", async () => {
    // The shipped bug: the PDF backend used pdfkit's default Helvetica
    // (`/Encoding /WinAnsiEncoding`), so every glyph outside Windows-1252 was
    // dropped or remapped — Polish came out as mojibake. The same bundled face the
    // PNG backend uses now carries the text; this is the round-trip through the
    // embedded subset's `/ToUnicode` CMap. Built from a string literal so the
    // fixture itself proves the encoder, not an ASCII escape.
    const label = "Łazienka ĄĆĘŁŃÓŚŹŻ ąćęłńóśźż";
    const s = sceneOf(`plan "P" { room id=r at (0,0) size 4000x3000 label "${label}" }`);
    const pdf = await toPdf(s);
    expect(pdfStrings(pdf)).toContain(label);
  });

  // -------------------------------------------------------------------------
  // Determinism — finding (a) in the header.

  describe("determinism", () => {
    it("the WHOLE FILE is byte-identical across two renders, over a wall-clock second", async () => {
      const a = await atInstant("2024-03-05T10:00:00.400Z", () => toPdf(scene));
      // The separation that used to break this: pdfkit's default `Info /CreationDate`
      // has second granularity, so two renders inside one second differed only in the
      // ms-derived trailer `/ID`. Crossing the boundary moves BOTH fields.
      const b = await atInstant("2024-03-05T10:00:01.700Z", () => toPdf(scene));

      expect(a.length).toBe(b.length);
      const differing: number[] = [];
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) differing.push(i);
      expect(
        differing.slice(0, 16).map((i) => [i, pdfBytes(a).slice(Math.max(0, i - 24), i + 24)]),
        "toPdf() is not byte-reproducible. Every byte — the vector ops, the Info dict, the xref " +
          "table, startxref — must be a pure function of the Scene; `info.CreationDate` is pinned " +
          "to a fixed epoch precisely so no wall-clock value can reach the file. A difference here " +
          "is a real nondeterminism to fix at the source, never a field to start masking.",
      ).toEqual([]);
      expect(pdfBytes(a)).toBe(pdfBytes(b));

      // Non-vacuity: this really is a drawn page, not two identical empty ones.
      expect(pageOps(a)).toContain(" re\n");
      expect(pageOps(a).length).toBeGreaterThan(200);
    });

    it("stamps the fixed sentinel CreationDate, not a wall-clock one", async () => {
      // The identity test above would also pass if pdfkit stopped writing a date at all,
      // so pin the actual value: an obviously-unreal epoch that no reader mistakes for a
      // creation time. This is the assertion that names a pdfkit upgrade which quietly
      // stopped honouring `info.CreationDate`.
      const text = pdfBytes(await toPdf(scene));
      const dates = [...text.matchAll(/\(D:\d{14}Z\)/g)].map((m) => m[0]);
      expect(dates).toEqual(["(D:19700101000000Z)"]);
      // …and nothing else in the container carries a date-shaped field.
      expect(text).not.toContain("/ModDate");
      // Producer/Creator are pdfkit's own constant strings — not a version we vary.
      expect(text).toContain("/Producer");
    });

    it("the same source re-resolved from scratch renders the same FILE", async () => {
      // A stronger statement than re-rendering one Scene object: the whole
      // parse → resolve → toScene → toPdf pipeline is reproducible, bytes included.
      expect(pdfBytes(await toPdf(sceneOf(RICH)))).toBe(pdfBytes(await toPdf(sceneOf(RICH))));
    });
  });

  // -------------------------------------------------------------------------
  // The page is the SVG's drawing (card RM9.535).

  describe("line types, unpainted shapes and the page limit (card RM9.535)", () => {
    const REMODEL = `plan "P1" {
  units mm
  legend
  axes {
    x at 0, 8000
  }
  room id=a at (0,0) size 4000x3000 label "A"
  room id=b at (4000,0) size 4000x3000 label "B"
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,3000) (0,3000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,3000) }
  wall id=old partition thickness 100 status demolish { (2000,0) (2000,3000) }
  opening id=o on p at 1500 width 1200
  door id=d on w at 1000 width 900 hinge left swing in
}`;

    type Path = { pts: number[][]; paint: string; dash: number[] };
    /** Every path the page draws: its points, the operator that ends it and the dash it is drawn with. */
    const drawnPaths = (ops: string): Path[] => {
      const out: Path[] = [];
      let dash: number[] = [];
      let pts: number[][] = [];
      for (const line of ops.split("\n")) {
        const words = line.split(" ");
        const op = words.at(-1)!;
        if (op === "d") dash = line.slice(1, line.indexOf("]")).split(" ").filter(Boolean).map(Number);
        else if (op === "m" || op === "l") pts.push(words.slice(0, 2).map(Number));
        else if (["S", "s", "f", "f*", "B", "B*", "b", "b*", "n"].includes(op)) {
          out.push({ pts, paint: op, dash });
          pts = [];
        }
      }
      return out;
    };
    const near = (a: readonly number[], b: readonly number[]): boolean =>
      a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) < 0.006);
    const xy = (p: { x: number; y: number }): number[] => [p.x, p.y];
    const isRing = (path: Path, ring: readonly { x: number; y: number }[]): boolean =>
      near(path.pts.flat(), ring.flatMap(xy));

    it("draws every line type with the dash the SVG gives it: a demolished wall, its swatch, an axis", async () => {
      const { svg, errors, scene: s } = compile(REMODEL, { noCache: true });
      expect(errors).toEqual([]);
      const paths = drawnPaths(pageOps(await toPdf(s!)));
      const inSvg = [...svg.matchAll(/stroke-dasharray="([^"]*)"/g)].map((m) => m[1]!.split(" ").map(Number));
      const typed = s!.nodes.filter((n) => n.lineType && n.lineType !== "continuous");
      for (const layer of ["wallFill", "annotations", "axes"]) expect(typed.map((n) => n.layer)).toContain(layer);
      expect(inSvg).toHaveLength(typed.length);
      const dashed = paths.filter((q) => q.dash.length > 0 && q.paint === "S");
      expect(dashed).toHaveLength(typed.length);
      // As many paths of each dash on the page as in the SVG.
      const sorted = (d: number[][]) => d.map((v) => v.map((x) => x.toFixed(1)).join(" ")).sort();
      expect(sorted(dashed.map((q) => q.dash))).toEqual(sorted(inSvg));
      // The demolished wall itself, by its own outline.
      const wall = typed.find((n) => n.layer === "wallFill")!.prim as { loops: { x: number; y: number }[][] };
      expect(dashed.some((q) => near(q.pts[0]!, xy(wall.loops[0]![0]!)))).toBe(true);
    });

    it("omits zero-width axes and keeps both dash patterns at positive width", async () => {
      for (const [body, dashes] of [
        ["theme { lineWeight 0 }\n  axes { x at 0, 4000 }", 0],
        ["axes { x at 0, 4000 }", 2],
      ] as const) {
        const src = `plan "Z" {\n  ${body}\n  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n}`;
        const { scene: s, errors } = compile(src, { noCache: true });
        expect(errors).toEqual([]);
        const paths = drawnPaths(pageOps(await toPdf(s!)));
        expect(paths.length).toBeGreaterThan(2);
        expect(paths.filter((q) => q.dash.length > 0)).toHaveLength(dashes);
      }
    });

    it.each([
      ["a door, a cased opening and straight walls", REMODEL],
      ["a pocket door and a curved wall", RICH],
    ])("draws nothing for a shape neither filled nor stroked: no box across a doorway (%s)", async (_, src) => {
      const s = compile(src, { noCache: true }).scene!;
      const rings = (painted: boolean) =>
        s.nodes.flatMap((n) =>
          (n.layer === "doors" || n.layer === "openings") &&
          n.prim.t === "polygon" &&
          (n.paint.stroke !== undefined || n.paint.fill !== "none") === painted
            ? [n.prim.pts]
            : [],
        );
      expect(rings(false).length).toBeGreaterThan(1);
      expect(rings(true).length).toBeGreaterThan(0);
      const paths = drawnPaths(pageOps(await toPdf(s)));
      const stroked = paths.filter((q) => q.paint !== "n");
      for (const ring of rings(false)) expect(stroked.filter((q) => isRing(q, ring))).toEqual([]);
      // A leaf, which is painted, is still there.
      for (const ring of rings(true)) expect(stroked.some((q) => isRing(q, ring))).toBe(true);
    });

    it.each([100_000, 112_977])("prints a 20 km edge at its stamped A4 scale 1:%i", async (denom) => {
      const src = `plan "P" { paper A4 scale 1:${denom} room at (0,0) size 20000000x10000000 }`;
      const { scene, errors } = compile(src);
      expect(errors).toEqual([]);
      const pdf = await toPdf(scene!);
      expect(pdfStrings(pdf)).toContain(`1:${denom}`);
      const [width, height] = mediaBox(pdf);
      expect((width * 25.4) / 72).toBeCloseTo(297, 4);
      expect((height * 25.4) / 72).toBeCloseTo(210, 4);
      const ops = pageOps(pdf);
      const edge = /^0 0 m\n(\d+) 0 l$/m.exec(ops)!;
      expect(Number(edge[1])).toBe(20_000_000);
      const scales = ops.slice(0, edge.index).matchAll(/^([\d.]+) 0 0 \1 0 0 cm$/gm);
      const k = [...scales].reduce((product, m) => product * Number(m[1]), 1);
      expect(Math.abs((Number(edge[1]) * k * 25.4) / 72 - 20_000_000 / denom)).toBeLessThan(0.01);
    });

    it("uses the sheet's not_to_scale wording only in the generated scale row", async () => {
      for (const [words, stamp] of [
        ["", "NOT TO SCALE"],
        ['sheet text { not_to_scale "SIN ESCALA" }', "SIN ESCALA"],
      ]) {
        const src = `plan "Large" {
          paper A0 scale 1:50
          ${words}
          title { project "1:50" }
          wall exterior thickness 200 { (0,0) (260000,0) }
        }`;
        const scene = planOf(src);
        const printed = pdfStrings(await toPdf(scene));
        expect(printed).toContain(stamp);
        expect(printed.filter((s) => s === "1:50")).toHaveLength(1);
        expect(scene.chrome!.titleBlock!.rows.filter((row) => row.v === "1:50")).toHaveLength(2);
      }
    });

    it("shrinks a scaled sheet and its drawing together, and warns only past 14,400 pt", async () => {
      const src = `plan "Large" {
        paper A0 scale 1:50
        wall exterior thickness 200 { (0,0) (260000,0) }
      }`;
      const { scene, errors } = compile(src);
      expect(errors).toEqual([]);
      const s = scene!;
      const warnings: string[] = [];
      const render = (scene: Scene) => toPdf(scene, { onDiagnostic: (d) => warnings.push(d.message) });
      const pdf = await render(s);
      const [w, h] = mediaBox(pdf);
      expect(w).toBe(14_400);
      expect(h).toBeCloseTo((14_400 * 841) / 5230, 3);
      expect(pageOps(pdf)).toContain("260000 100 l");
      const scales = [...pageOps(pdf).matchAll(/^(\S+) 0 0 \1 0 0 cm$/gm)];
      expect(scales.map((m) => Number(m[1]))).toContainEqual(expect.closeTo(14_400 / 261500, 5));
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(/scale.*1:50/i);
      expect(pdfStrings(pdf)).not.toContain("1:50");
      warnings.length = 0;
      // 200 inches at 1:50 is 254000 model mm.
      for (const width of [253999, 254000]) {
        const same = await render({ ...s, width });
        expect(mediaBox(same)[0]).toBeCloseTo((width * 72) / 25.4 / 50, 4);
        expect(pdfStrings(same)).toContain("1:50");
      }
      expect(warnings).toEqual([]);
      expect(mediaBox(await render({ ...s, width: s.height, height: 254001 }))[1]).toBe(14400);
      expect(warnings).toHaveLength(1);
      const normal = compile(src.replace("1:50", "1:100")).scene!;
      warnings.length = 0;
      expect(mediaBox(await render(normal))[0]).toBeLessThan(14400);
      expect(warnings).toEqual([]);
    });

    it("leaves zero-width demolition strokes invisible without losing the fills, labels or positive pens", async () => {
      const source = (w: number) => `plan "P" {
        theme { lineWeight: ${w} }
        title { project "Zero" }
        wall partition thickness 200 status demolish { (0,0) (4000,0) }
      }`;
      const scene = planOf(source(0));
      const node: SceneNode = {
        layer: "doors",
        prim: {
          t: "polygon",
          pts: [
            { x: 11, y: 0 },
            { x: 55, y: 0 },
            { x: 55, y: 55 },
          ],
        },
        paint: { fill: "#abcdef", stroke: "#123456", width: 0 },
      };
      const pdf = await toPdf({ ...scene, nodes: [...scene.nodes, node] });
      const ops = pageOps(pdf);
      expect(ops).not.toMatch(/^0 w$/m);
      expect(ops).not.toMatch(/^[SsBb]\*?$/m);
      expect(drawnPaths(ops).some((p) => p.paint === "f" && p.pts[0]?.[0] === 11)).toBe(true);
      expect(pdfStrings(pdf)).toContain("Zero");
      expect(pageOps(await toPdf(planOf(source(1))))).toContain("[38.4 25.6] 0 d");
    });

    it("shrinks a page past 14,400 pt whole, and leaves one at the limit as it was", async () => {
      const big = compile(`plan "Big" { room id=r at (0,0) size 30000x12000 label "Hall" }`, { noCache: true }).scene!;
      expect(big.width).toBeGreaterThan(14_400);
      const pdf = await toPdf(big);
      const [w, h] = mediaBox(pdf);
      expect(Math.max(w, h)).toBeCloseTo(14_400, 3);
      expect(w / h).toBeCloseTo(big.width / big.height, 6);
      // The drawing shrinks with its page: one scale under everything.
      const scales = [...pageOps(pdf).matchAll(/^(\S+) 0 0 (\S+) 0 0 cm$/gm)].map((m) => Number(m[1]));
      expect(scales).toContainEqual(expect.closeTo(14_400 / big.width, 5));

      // One point under, at and over the limit, on the same drawing.
      const s = sceneOf(ROOM);
      const sized = async (width: number) => mediaBox(await toPdf({ ...s, width }));
      expect(await sized(14_399)).toEqual([14_399, s.height]);
      expect(await sized(14_400)).toEqual([14_400, s.height]);
      expect((await sized(14_401))[0]).toBeCloseTo(14_400, 3);
    });
  });

  // -------------------------------------------------------------------------
  // Multi-page / `level` fan-out.

  // -------------------------------------------------------------------------
  // The north arrow is drawn where the SVG draws it (card AL1).

  describe("north arrow", () => {
    /** Every closed four-point path of the page, as its vertex list: the arrow is one. */
    const quads = (ops: string): number[][][] => {
      const lines = ops.split("\n");
      const out: number[][][] = [];
      lines.forEach((l, k) => {
        if (!l.endsWith(" m") || !/ l$/.test(lines[k + 3] ?? "") || lines[k + 4] !== "h") return;
        out.push([l, lines[k + 1]!, lines[k + 2]!, lines[k + 3]!].map((op) => op.split(" ").slice(0, 2).map(Number)));
      });
      return out;
    };
    const near = (a: number[][], b: number[][]): boolean =>
      a.every((p, i) => Math.abs(p[0]! - b[i]![0]!) < 0.01 && Math.abs(p[1]! - b[i]![1]!) < 0.01);

    it("on a plan whose arrow moved (the dense-office witness), at the SVG's spot, not the old one", async () => {
      const r = compile(readFileSync("test/fixtures/dense-office.arch", "utf8"), { noCache: true });
      const scene = r.scene!;
      const north = scene.chrome?.north;
      expect(north, "the witness's arrow moves off the top chains").toBeDefined();
      const line = r.svg.split("\n").find((l) => l.startsWith("<g><polygon "))!;
      const at = line.indexOf('points="') + 'points="'.length;
      const svgPts = line
        .slice(at, line.indexOf('"', at))
        .split(" ")
        .map((p) => p.split(",").map(Number));
      const drawn = quads(pageOps(await toPdf(scene)));
      expect(drawn.some((q) => near(q, svgPts))).toBe(true);
      // Where it stood before: the same shape moved back to the historical centre is not drawn.
      const was = historicalNorth(scene.bounds, scene.sizes.margin, scene.sizes.refDim);
      const old = svgPts.map(([x, y]) => [x! - north!.cx + was.cx, y! - north!.cy + was.cy]);
      expect(drawn.some((q) => near(q, old))).toBe(false);
    });
  });

  describe("multi-storey", () => {
    it("fans out to one single-page PDF per storey, each carrying ITS OWN drawing", async () => {
      const r = compile(TWO_STOREY, { noCache: true });
      expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(r.pages).toHaveLength(2);

      const pages = r.pages!;
      const pdfs = await Promise.all(pages.map((p) => toPdf(p.scene)));

      for (const pdf of pdfs) {
        expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
        // toPdf is one Scene → one page; the fan-out is per FILE, never extra pages.
        expect(new TextDecoder("latin1").decode(pdf)).toContain("/Count 1");
      }

      // Each file is the storey it claims to be — the ground floor twice would pass a
      // "two valid PDFs" check and be exactly the multi-storey bug worth catching.
      for (const [i, page] of pages.entries()) {
        const strings = pdfStrings(pdfs[i]!);
        const label = page.scene.nodes.find((n) => n.prim.t === "text" && n.layer === "labels");
        expect(label, "the storey fixture must draw a room label to identify it by").toBeDefined();
        expect(strings).toContain((label!.prim as { t: "text"; value: string }).value);
        expect(strings).toContain(String(page.level));
      }
      expect(pdfStrings(pdfs[0]!)).toContain("Ground");
      expect(pdfStrings(pdfs[1]!)).toContain("Upper");
      expect(pageOps(pdfs[0]!)).not.toBe(pageOps(pdfs[1]!));
    });
  });

  // -------------------------------------------------------------------------
  // The sheet frame and the title block.

  describe("sheet", () => {
    it("prints a `paper` plan at the TRUE ISO page size, with every title-block row", async () => {
      const s = planOf(SHEET);
      expect(s.sheet, "the sheet fixture must actually declare a paper size").toBeDefined();

      const PT_PER_MM = 72 / 25.4;
      const [w, h] = mediaBox(await toPdf(s));
      expect(w).toBeCloseTo(594 * PT_PER_MM, 1); // A2 landscape
      expect(h).toBeCloseTo(420 * PT_PER_MM, 1);

      // Rows are DERIVED from the Scene's own chrome, never retyped here.
      const rows = s.chrome?.titleBlock?.rows ?? [];
      expect(rows.length, "the sheet fixture must produce a title block to assert about").toBeGreaterThan(0);
      const strings = pdfStrings(await toPdf(s));
      for (const row of rows) {
        expect(strings).toContain(row.k);
        expect(strings).toContain(row.v);
      }
    });

    it("keeps the historical 1 mm = 1 pt page, and no title block, without `paper`", async () => {
      const s = planOf(ROOM);
      expect(s.sheet).toBeUndefined();
      expect(s.chrome?.titleBlock).toBeNull();
      const [w, h] = mediaBox(await toPdf(s));
      expect(w).toBeCloseTo(s.width, 1);
      expect(h).toBeCloseTo(s.height, 1);
    });

    it("recomputes an identical chrome layout for a hand-built Scene that carries none", async () => {
      // `toPdf` and `drawChrome` both fall back to `layoutChrome(...)` when a Scene was
      // assembled by hand rather than by `toScene`. On the historical (no-`paper`) path
      // that fallback lands in exactly the same place as the stored layout, where the north arrow
      // stands at its usual spot: a layout that holds none says so. RICH's overall dimensions reach
      // past its curved wall into that spot and move the arrow, so they are left out.
      const s = planOf(RICH.replace("  dims auto\n", ""));
      expect(s.sheet).toBeUndefined();
      expect(s.chrome?.north).toBeUndefined();
      expect(pdfBytes(await toPdf({ ...s, chrome: undefined }))).toBe(pdfBytes(await toPdf(s)));
    });

    /**
     * KNOWN GAP — the same fallback is WRONG once a sheet exists.
     *
     * `toScene` positions a sheet plan's chrome against the PAGE rectangle, but the
     * `layoutChrome(...)` call both `toPdf` and `drawChrome` fall back to is not given the
     * sheet, so it re-derives the chrome against the drawing BOUNDS — placing the scale bar
     * and title block tens of metres from where they belong. Unreachable today (every Scene
     * `toScene` builds carries `chrome`), so this is a latent trap in a documented
     * hand-built-Scene path, not a shipped bug.
     *
     * **When it is fixed, this test flips** — the two layouts become equal.
     */
    it("KNOWN GAP: the chrome fallback ignores the sheet page and misplaces the chrome", () => {
      const s = planOf(SHEET);
      const stored = s.chrome!;
      const fallback = layoutChrome({
        bounds: s.bounds,
        refDim: s.sizes.refDim,
        baseMargin: s.sizes.margin,
        nodes: s.nodes,
        title: s.title,
        scale: s.scale,
        hasPaper: !!s.sheet,
      });
      // Same content, wrong place — which is exactly what makes it easy to miss.
      expect(fallback.titleBlock?.rows).toEqual(stored.titleBlock?.rows);
      expect(
        [fallback.scaleBar.x0, fallback.scaleBar.y0],
        "the chrome fallback now agrees with the stored sheet layout, so the gap is closed. " +
          "Invert this into an equality assertion and drop the KNOWN GAP framing here and in " +
          "this file's header.",
      ).not.toEqual([stored.scaleBar.x0, stored.scaleBar.y0]);
    });
  });

  // -------------------------------------------------------------------------
  // Themes.

  describe("theme", () => {
    it.each([
      ["#000f", "#000000"],
      ["#123F", "#112233"],
      ["#aabbcc88", "#aabbcc"],
    ])("keeps the RGB channels of %s in wall strokes and room fills", async (colour, rgb) => {
      const s = planOf(`plan "RGBA" {
        theme from "${colour}"
        theme { room: "${colour}" }
        wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
        room id=r at (0,0) size 4000x3000 label ""
      }`);
      const pdf = await toPdf(s);
      // Read through the graphics state: the path now stands between a colour and its paint (RM9.899).
      const { paints } = readPdf(pdf);
      expect(paints.some((p) => p.op === "S" && p.stroke === rgbOp(rgb))).toBe(true);
      expect(paints.some((p) => p.op === "f" && p.fill === rgbOp(rgb))).toBe(true);
      if (colour === "#aabbcc88") {
        const text = Buffer.from(pdf).toString("latin1");
        expect(text.startsWith("%PDF-1.4")).toBe(true);
        expect(text).toContain("/CA 0.533333\n");
        expect(text).toContain("/ca 0.533333\n");
      }
    });

    it("scopes distinct fill and stroke alpha to one path, including zero opacity", async () => {
      const triangle: SceneNode = {
        layer: "floor",
        prim: {
          t: "polygon",
          pts: [
            { x: 0, y: 0 },
            { x: 400, y: 0 },
            { x: 400, y: 500 },
          ],
        },
        paint: { fill: "#AbC8", stroke: "#1230", width: 10 },
      };
      const solid = { ...triangle, paint: { fill: "#abcdef", stroke: "#456789", width: 10 } };
      const pdf = await toPdf({ ...scene, nodes: [triangle, solid] });
      const text = Buffer.from(pdf).toString("latin1");
      expect(text).toContain("/ca 0.533333\n");
      expect(text).toContain("/CA 0\n");
      const ops = pageOps(pdf);
      // The path stands between its colours and the paint, and nothing else does (RM9.899).
      const path = "0 0 m\n400 0 l\n400 500 l\nh\n";
      const translucent = `${rgbOp("#aabbcc")} scn\n/DeviceRGB CS\n${rgbOp("#112233")} SCN\n${path}B\n`;
      expect(ops).toContain(`\n${translucent}Q\n`);
      expect(ops).toContain(`\n${rgbOp("#abcdef")} scn\n/DeviceRGB CS\n${rgbOp("#456789")} SCN\n${path}B\n`);
      expect(ops).toMatch(/\nq\n(?:\/Gs\d+ gs\n){2}\/DeviceRGB cs\n/);
      expect(ops.match(/^\/Gs\d+ gs$/gm)).toHaveLength(2);
    });

    it("uses the RGB part for the page, lettering and pattern ink too", async () => {
      const s = planOf(`plan "Legend" {
        legend
        theme { background: "#1234" annotation: "#5678" pocheHatch: "#abCDeF88" }
        wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
      }`);
      const pdf = await toPdf(s);
      const ops = pageOps(pdf);
      const page = readPdf(pdf).paints[0]!;
      expect([page.op, page.fill]).toEqual(["f", rgbOp("#112233")]);
      expect(ops).toContain(`\n${rgbOp("#556677")} scn\nq\n`);
      expect(ops).toContain(`\n${rgbOp("#556677")} SCN\n`);
      expect(ops).toContain(`\n${rgbOp("#abcdef")} /P1 scn\n`);
    });

    it("keeps the original PDF when an alpha colour has nothing to paint", async () => {
      const unused = planOf(`plan "P" {
        theme { wall: "#1234" wallFill: "#abcd" wallHatch: "#12345678" annotationMuted: "#fff0" }
        room id=r at (0,0) size 4000x3000 label "Room"
      }`);
      const pdf = await toPdf(unused);
      expect(Buffer.from(pdf).toString("latin1", 0, 8)).toBe("%PDF-1.3");
      expect(pdf).toEqual(await toPdf(scene));
    });

    it("keeps empty page and scale colours distinct from an unpainted path", async () => {
      const s = planOf('plan "Page" { theme { background: "" annotation: "" } room at (0,0) size 3000x3000 }');
      const ops = pageOps(await toPdf(s));
      expect(ops.match(/ re\nf\n/g)).toHaveLength(2);
      expect(ops).toContain(" re\nS\n");
    });

    it("writes the plan's own theme colours as PDF colour ops", async () => {
      const s = planOf(THEMED);
      const ops = pageOps(await toPdf(s));
      for (const colour of [s.theme.bg, s.theme.roomFill]) {
        expect(ops, `theme colour ${colour} never reached the PDF`).toContain(`${rgbOp(colour)} scn`);
      }
      // …and it is the PLAN's theme, not the default one leaking through.
      const dflt = planOf(ROOM).theme;
      expect(s.theme.bg).not.toBe(dflt.bg);
      expect(ops).not.toContain(`${rgbOp(dflt.bg)} scn`);
    });
  });

  // -------------------------------------------------------------------------
  // Every Scene primitive the backend claims to serialize.

  describe("primitives", () => {
    it("lowers arcs, circles, dashes, mitre limits and square caps to vector ops", async () => {
      const s = planOf(RICH);
      const kinds = new Set(s.nodes.map((n) => n.prim.t));
      // Non-vacuity: assert the FIXTURE exercises the paths before asserting the output.
      // `path` where this used to say `region`: RICH's exterior wall carries an `arc`, and
      // a wall set with any curve in it is one `path` outline rather than a
      // straight-edged `region` plus loose per-segment arcs. `region` has not gone away —
      // it is still what an ALL-STRAIGHT plan emits, which the SHEET check below proves,
      // so this backend keeps a witness for both.
      for (const k of ["polygon", "line", "path", "arc", "circle", "text"]) {
        expect(kinds, `the rich fixture stopped producing a \`${k}\` primitive`).toContain(k);
      }
      const straightKinds = new Set(planOf(SHEET).nodes.map((n) => n.prim.t));
      expect(straightKinds, "a rectilinear plan must still lower to a `region`").toContain("region");
      expect(s.nodes.some((n) => n.paint.dash)).toBe(true);
      expect(s.nodes.some((n) => n.paint.miterLimit !== undefined)).toBe(true);
      expect(s.nodes.some((n) => n.prim.t === "text" && n.prim.rotate !== undefined)).toBe(true);
      // The square line CAP moved fixtures with the joinery rewrite. It used to ride on the per-segment
      // wall face lines, which had free ends that a round cap would visibly shorten; a
      // joined outline is closed loops, where a cap has nothing to do. The one primitive
      // still asking for it is the opt-in circulation overlay's dashed route, so that is
      // what has to reach the page for `2 J` to be tested at all.
      const capped = toScene(resolve(parse(RICH).plan!).ir, { overlays: ["circulation"] });
      expect(capped.nodes.some((n) => n.paint.linecap === "square")).toBe(true);

      const ops = pageOps(await toPdf(s));
      expect(ops, "no Bezier op — the arc/circle/path primitives did not reach the page").toMatch(/ c\n/);
      expect(ops, "no dash array — a dashed (hidden) pocket cavity was drawn solid").toMatch(/\[[\d.]+ [\d.]+\] 0 d/);
      expect(ops, "no mitre-limit op — an acute wall joint can spike in print").toMatch(/[\d.]+ M\n/);
      expect(pageOps(await toPdf(capped)), "no square line cap").toContain("2 J");
      expect(pdfStrings(await toPdf(s))).toEqual(expect.arrayContaining(["Left", "Drum"]));
    });

    it("rotates the north arrow with the plan's bearing", async () => {
      const drawn = await Promise.all(
        (["up", "down", "left", "right"] as const).map(async (dir) =>
          pageOps(await toPdf(planOf(`plan "N" { north ${dir} room id=r at (0,0) size 4000x3000 label "R" }`))),
        ),
      );
      // Four bearings, four distinct drawings — `northDegrees` is not a no-op.
      expect(new Set(drawn).size).toBe(4);
    });

    /**
     * Finding (b) in the header, inverted now that it is fixed.
     *
     * `drawNode`'s switch handled polygon/line/region/arc/circle/text with no `hatch`
     * case and no `default`, and the `wallFill` layer is a single `hatch` primitive — so
     * every PDF ArchLang once exported had hollow walls, contradicting its own
     * module header, and `fillColor`'s `url(…) → theme.pocheBase` branch was dead code.
     * `hatch` now shares the `region` case and that branch is what colours it.
     *
     * The shape of the old characterisation test is kept deliberately: the same colour
     * formatter is still shown to find a colour that IS drawn, so this cannot pass (or
     * fail) on a mis-formatted needle.
     */
    it("fills a poche (hatch) region with the solid poche base colour", async () => {
      const s = planOf(SHEET);
      const hatches = s.nodes.filter((n) => n.prim.t === "hatch");
      expect(hatches.length, "the fixture must contain poche for this to say anything").toBeGreaterThan(0);
      for (const h of hatches) expect(h.paint.fill).toMatch(/^url\(#/);

      const ops = pageOps(await toPdf(s));
      // The needle-finding control: a colour that IS drawn, through the same formatter.
      expect(ops).toContain(`${rgbOp(s.theme.roomFill)} scn`);
      expect(
        ops.includes(`${rgbOp(s.theme.pocheBase)} scn`),
        "The poche base colour is missing from the PDF again — `drawNode` is dropping the " +
          "`hatch` primitive, so every wall prints as a hollow outline. This is a shipped bug " +
          "that was fixed; do not re-pin it as a known gap.",
      ).toBe(true);
    });

    it("draws the poche region as the same multi-loop nonzero path a `region` gets", async () => {
      // The wall poche and the wall FACE outline are the same loops (`emitRegion` emits a
      // `hatch` on wallFill and a `region` on wallFace from one `loops` array), so the fix
      // must not have invented a second geometry: the fill path and the outline path have
      // the same number of subpaths.
      const s = planOf(SHEET);
      const hatch = s.nodes.find((n) => n.prim.t === "hatch")!;
      const region = s.nodes.find((n) => n.prim.t === "region")!;
      const loops = (hatch.prim as { t: "hatch"; region: unknown[] }).region.length;
      expect(loops).toBe((region.prim as { t: "region"; loops: unknown[] }).loops.length);

      const ops = pageOps(await toPdf(s));
      const poche = `${rgbOp(s.theme.pocheBase)} scn`;
      const at = ops.indexOf(poche);
      // The colour is selected, then the whole path, then the fill (RM9.914) — so the poche path
      // is every path op straight after this colour op.
      const path = /^\n((?:\S+ \S+ [ml]\n|h\n)+)(.*)\n/.exec(ops.slice(at + poche.length))!;
      expect((path[1]!.match(/ m\n/g) ?? []).length, "one moveto per poche loop").toBe(loops);
      // `f`, the NONZERO fill — an even-odd `f*` would punch the wall's own outline out.
      expect(path[2]).toBe("f");
    });
  });

  // -------------------------------------------------------------------------
  // Card RM8.7b: a flat poché fill used to cover the `rendered` floor wash of the three floor-only
  // words and the ground tint of `sand` and `soil`, on the plan and in the legend swatch alike.

  describe("the floor wash and the ground tint under the five newer patterns (card RM8.7b)", () => {
    const RENDERED = mergeTheme(THEMES.rendered);
    const both = (t: Theme) => ({ room: t, outdoor: t });
    const ALL = [...new Set<string>([...FLOOR_MATERIALS, ...GROUND_MATERIALS])];
    /** The patterns whose stand-ins show a colour under `t`, read from the drawing's own sources. */
    const showing = (t: Theme) => ALL.filter((m) => tintUnderPattern(m, both(t)) !== undefined).sort();
    const FIVE = showing(RENDERED);

    it("are the five words of card RM8.7 under `rendered`, and only the grounds elsewhere", () => {
      expect(FIVE).toEqual(["carpeting", "sand", "soil", "stone", "timber"]);
      // Every word `roomFloorFill` washes is among them, so a sixth washed word cannot drift.
      for (const word of Object.keys(FLOOR_TINT_MATERIAL)) expect(FIVE, word).toContain(word);
      // The floor half needs a real wash (ADR 0023's 2026-11-12 amendment: `rendered` only); the
      // ground half is the tint `outdoor` paints under its pattern in every theme.
      expect(showing(DEFAULT_THEME)).toEqual(["sand", "soil"]);
      for (const [name, layer] of Object.entries(THEMES)) {
        if (name !== "rendered") expect(showing(mergeTheme(layer)), name).toEqual(["sand", "soil"]);
      }
    });

    const sheet = (body: string, theme = "  theme rendered\n") =>
      `plan "T" {\n${theme}  paper A2 landscape\n  scale 1:100\n  legend\n` +
      `  wall exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\n${body}\n}`;
    /** A plan that writes `material` (a floor word, or the kind filling with it), and the same plan without it. */
    const pair = (material: string, theme?: string): [string, string] => {
      if (isFloorPattern(material)) {
        const room = (floor: string) => `  room id=a at (0,0) size 8000x5000 label "A"${floor}`;
        return [sheet(room(` floor ${material}`), theme), sheet(room(""), theme)];
      }
      const kind = OUTDOOR_KINDS.find((k) => groundMaterial(k) === material)!;
      const room = `  room id=a at (0,0) size 8000x5000 label "A"`;
      return [sheet(`${room}\n  outdoor ${kind} at (0,6000) size 4000x3000`, theme), sheet(room, theme)];
    };
    const fills = (ops: string, hex: string) => ops.split(`${rgbOp(hex)} scn`).length - 1;

    for (const material of FIVE) {
      it(`${material}: the PDF paints its tint, on the plan and in the legend, with no poché over it`, async () => {
        const [withIt, without] = pair(material).map(planOf) as [ReturnType<typeof planOf>, ReturnType<typeof planOf>];
        const theme = withIt.theme;
        // The tint, from the source the drawing reads: the room's `roomFloorFill`, the ground's tint.
        const tint = isFloorPattern(material) ? roomFloorFill(theme, material) : groundTintUnder(theme, material)!;
        expect(tintUnderPattern(material, both(theme))).toBe(tint);
        if (isFloorPattern(material))
          expect(tint, "under `rendered` a floor-only word's tint is its wash").not.toBe(theme.roomFill);
        // Non-vacuity: the plan draws the pattern on the plan and in its legend swatch.
        const hatches = withIt.nodes.filter((n) => n.prim.t === "hatch" && n.prim.material === material);
        expect(hatches.map((n) => n.layer === "annotations")).toEqual([false, true]);

        const ops = pageOps(await toPdf(withIt));
        const base = pageOps(await toPdf(without));
        expect(fills(base, tint), "the plan without the word has no such tint").toBe(0);
        expect(fills(ops, tint), "the tint is painted twice: the plan's surface and the legend swatch").toBe(2);
        expect(fills(ops, theme.pocheBase), "the pattern adds no flat poché fill over its tint").toBe(
          fills(base, theme.pocheBase),
        );
        // Its pattern is drawn over the tint, on the plan and in the swatch (cards RM9.114 (2), RM9.122 (1)).
        expect(patternPaints(ops).length - patternPaints(base).length, "the pattern over the tint").toBe(2);
      });
    }

    it("paints a wash written with alpha digits in the SVG's colour and opacity (RM9.999)", async () => {
      const room = `  room id=a at (0,0) size 8000x5000 label "A" floor timber`;
      const themed = (c: string) => `  theme rendered\n  style room { fill: "${c}" }\n`;
      const [clear, solid] = [planOf(sheet(room, themed("#aabbcc88"))), planOf(sheet(room, themed("#aabbcc")))];
      const fillOf = (s: ReturnType<typeof planOf>) =>
        s.nodes.find((n) => n.layer === "floor" && n.prim.t === "polygon")!.paint.fill!;
      const wash = fillOf(solid);
      expect(wash).not.toBe("#aabbcc");
      expect(fillOf(clear)).toBe(`${wash}88`);
      const pdf = await toPdf(clear);
      // The room and its legend swatch, as the opaque room's sheet paints them.
      expect(fills(pageOps(pdf), wash)).toBe(2);
      expect(fills(pageOps(await toPdf(solid)), wash)).toBe(2);
      expect(Buffer.from(pdf).toString("latin1")).toContain("/ca 0.533333\n");
    });

    it("an older floor word, and a floor-only word with no wash, draw their pattern, never a flat poché fill", async () => {
      const room = `  room id=a at (0,0) size 8000x5000 label "A"`;
      const cases: [string, string | undefined][] = [
        [`${room} floor tile`, undefined],
        // A room's `floor paving` / `floor deck` share a ground's pattern but are no ground surface
        // (`isGroundSurfacePattern`): a `floor`-pass pattern all the same, drawn as the SVG draws it.
        [`${room} floor paving`, undefined],
        [`${room} floor deck`, undefined],
        // No wash outside `rendered`: a `timber` room draws its pattern on the room's own fill.
        ...FLOOR_PATTERNS.map((w): [string, string] => [`${room} floor ${w}`, ""]),
        ...FLOOR_PATTERNS.map((w): [string, string] => [`${room} floor ${w}`, "  theme blueprint\n"]),
      ];
      for (const [body, theme] of cases) {
        const withIt = planOf(sheet(body, theme));
        const without = planOf(sheet(room, theme));
        const poche = withIt.theme.pocheBase;
        const [ops, base] = [pageOps(await toPdf(withIt)), pageOps(await toPdf(without))];
        // Card RM9.122 (1): the plan's floor, once a flat poché fill (RM9.114 (2) kept it), now
        // draws the SVG's pattern, as its legend swatch already did: two pattern paints, no poché.
        expect(fills(ops, poche), `${theme} ${body}`).toBe(fills(base, poche));
        expect(patternPaints(ops).length - patternPaints(base).length, `${theme} ${body}`).toBe(2);
      }
    });

    it("a room's floor pattern stops short of its name and area, as the SVG's knock-out does (card RM9.122 (1))", async () => {
      const s = planOf(sheet(`  room id=a at (0,0) size 8000x5000 label "A" floor timber`, ""));
      const hatch = s.nodes.find((n) => n.layer === "floor" && n.prim.t === "hatch")!;
      const { defs, maskOf } = knockoutMasks(s.nodes, "t");
      const id = maskOf.get(hatch);
      expect(id, "the SVG masks the room's floor round its label").toBeDefined();
      const body = defs.slice(
        defs.indexOf(`<mask id="${id}"`),
        defs.indexOf("</mask>", defs.indexOf(`<mask id="${id}"`)),
      );
      const d = body.slice(body.indexOf(' d="', body.indexOf("<path ")) + 4);
      const holes = d
        .slice(0, d.indexOf('"'))
        .split("M ")
        .filter((h) => h.trim() !== "").length;
      expect(holes, "the name and the area figure").toBe(2);
      const ops = pageOps(await toPdf(s));
      // One even-odd clip (the mask's frame less one hole) per hole; nothing else in the plan is masked.
      expect(ops.split("\nW* n\n").length - 1).toBe(holes);
      // Three pattern paints: the plan's floor, and the legend's swatches for the walls and for `timber`.
      expect(patternPaints(ops)).toHaveLength(3);
    });

    // Issue #1198 (card RM8.7c item 1): an older ground kind's tint was painted and then covered by
    // the poché base its pattern collapsed to, so every lawn and driveway printed the same beige.
    describe("every ground kind's tint shows on the plan (issue #1198)", () => {
      const KINDS = OUTDOOR_KINDS.filter((k) => groundMaterial(k) !== null);
      const THEME_LINES: [string, string][] = [
        ["default", ""],
        ...Object.keys(THEMES).map((n): [string, string] => [n, `  theme ${n}\n`]),
      ];
      const room = `  room id=a at (0,0) size 8000x5000 label "A"`;

      for (const kind of KINDS) {
        it(`${kind}: no flat poché covers its tint on the plan, under every theme`, async () => {
          const material = groundMaterial(kind)!;
          let checked = 0;
          for (const [name, line] of THEME_LINES) {
            const withIt = planOf(sheet(`${room}\n  outdoor ${kind} at (0,6000) size 4000x3000`, line));
            const without = planOf(sheet(room, line));
            const { theme } = withIt;
            // The tint the plan paints under the pattern, read off the Scene the PDF draws.
            const at = withIt.nodes.findIndex(
              (n) => isGroundSurfacePattern(n) && n.prim.t === "hatch" && n.prim.material === material,
            );
            expect(at, `${kind} under ${name}: its pattern is drawn`).toBeGreaterThan(0);
            const under = withIt.nodes[at - 1]!;
            expect(under.prim.t, "a flat tint polygon right under the pattern").toBe("polygon");
            const tint = under.paint.fill!;
            // Where the tint IS the poché base, or the page's white, the counts below cannot tell.
            if (tint === theme.pocheBase || tint === "#ffffff") continue;
            checked++;
            const ops = pageOps(await toPdf(withIt));
            const base = pageOps(await toPdf(without));
            expect(fills(ops, tint) - fills(base, tint), `${kind} under ${name}: tint painted`).toBeGreaterThan(0);
            // Neither the plan's surface nor its legend swatch adds a poché fill: the swatch, which an
            // older kind once filled flat (RM8.7b), now draws the pattern (card RM9.114 (2)), as the
            // surface does: two pattern paints.
            expect(fills(ops, theme.pocheBase) - fills(base, theme.pocheBase), `${kind} under ${name}`).toBe(0);
            expect(patternPaints(ops).length - patternPaints(base).length, `${kind} under ${name}`).toBe(2);
          }
          expect(checked, "non-vacuity: some theme tells the tint from the poché base").toBeGreaterThan(0);
        });
      }

      it("the issue's repro: lawn green, driveway in the themed paving tint, no poché anywhere", async () => {
        const s = planOf(
          `plan "PDF ground tint repro" {\n  units mm\n  paper A4 landscape\n  theme { paving: "#cdccc8" }\n` +
            `  outdoor lawn at (0,0) size 6000x4000 label "lawn"\n` +
            `  outdoor driveway at (6000,0) size 4000x4000 label "driveway"\n` +
            `  outdoor soil at (10000,0) size 3000x4000 label "soil"\n}`,
        );
        const ops = pageOps(await toPdf(s));
        expect(fills(ops, DEFAULT_THEME.lawn), "the lawn").toBe(1);
        expect(fills(ops, "#cdccc8"), "the driveway and the soil").toBe(2);
        expect(fills(ops, s.theme.pocheBase), "nothing collapses to the poché base").toBe(0);
      });

      it("a legend swatch, a wall's poché and a hatch with no CAD layer are no ground surface", () => {
        const s = planOf(sheet(`${room}\n  outdoor lawn at (0,6000) size 4000x3000`));
        const grass = s.nodes.filter((n) => n.prim.t === "hatch" && n.prim.material === "grass");
        expect(grass.map((n) => [n.layer, isGroundSurfacePattern(n)])).toEqual([
          ["floor", true],
          ["annotations", false],
        ]);
        const { layerName: _, ...bare } = grass[0]!;
        expect(isGroundSurfacePattern(bare)).toBe(false);
        const others = s.nodes.filter((n) => n.prim.t === "hatch" && n.prim.material !== "grass");
        expect(others.length, "non-vacuity: the wall's poché is a hatch").toBeGreaterThan(0);
        for (const n of others) expect(isGroundSurfacePattern(n)).toBe(false);
      });
    });

    it("sand and soil show their tint under the default theme too", async () => {
      for (const material of ["sand", "soil"]) {
        const [withIt, without] = pair(material, "").map(planOf) as [
          ReturnType<typeof planOf>,
          ReturnType<typeof planOf>,
        ];
        const tint = groundTintUnder(withIt.theme, material)!;
        expect(tint).toBe(DEFAULT_THEME.paving);
        // The SVG plan draws that tint under the pattern in the default theme: the stand-in shows what is there.
        const surface = withIt.nodes.find(
          (n) => n.layer === "floor" && n.prim.t === "polygon" && n.paint.fill === tint,
        );
        expect(surface, `${material} draws its tint on the plan`).toBeDefined();
        const ops = pageOps(await toPdf(withIt));
        const base = pageOps(await toPdf(without));
        expect(fills(ops, tint) - fills(base, tint), material).toBe(2);
        expect(fills(ops, withIt.theme.pocheBase), material).toBe(fills(base, withIt.theme.pocheBase));
      }
    });

    it("a stroked hatch of one of them keeps its stroke and drops only its fill", async () => {
      // No built-in element strokes a hatch, but a Scene is public input (an extension element's
      // nodes, a hand-built Scene), so the branch is driven here by one hand-made node.
      const s = planOf(sheet(`  room id=a at (0,0) size 8000x5000 label "A"`));
      const ring = [
        { x: 0, y: 6000 },
        { x: 4000, y: 6000 },
        { x: 4000, y: 9000 },
        { x: 0, y: 9000 },
      ];
      const stroked = (fill: string): typeof s => ({
        ...s,
        nodes: [
          ...s.nodes,
          {
            layer: "floor",
            prim: { t: "hatch", region: [ring], material: "sand", scale: 1, angle: 0 },
            paint: { fill, stroke: "#123456", width: 10 },
          },
        ],
      });
      const ops = pageOps(await toPdf(stroked("url(#hatch-sand)")));
      const base = pageOps(await toPdf(s));
      expect(ops, "the stroke is drawn").toContain(`${rgbOp("#123456")} SCN`);
      expect(fills(ops, s.theme.pocheBase), "no poché fill for it").toBe(fills(base, s.theme.pocheBase));
      // A solid fill is the extension's own colour, not a pattern: it is drawn as given.
      const solid = pageOps(await toPdf(stroked("#abcdef")));
      expect(fills(solid, "#abcdef")).toBe(1);
    });
  });

  // -------------------------------------------------------------------------
  // Card RM9.114 (2): at 1:500 the paving, poché and tarmac legend swatches printed as one flat
  // `pocheBase` rectangle each, and every ground surface as its bare tint. An `outdoor` surface's
  // pattern and every legend swatch now draw the SVG's own `<pattern>`, read back as a PDF tiling
  // pattern; a room's `floor` does too since card RM9.122 (1), and only the walls keep their flat stand-in.

  describe("ground and legend patterns are the SVG's own (card RM9.114 (2))", () => {
    const PARKING = readFileSync("test/site-fixtures/parking-1383.arch", "utf8");
    const parking = () => compile(PARKING, { noCache: true }).scene!;
    const fills = (ops: string, hex: string) => ops.split(`\n${rgbOp(hex)} scn\n`).length - 1;
    /** The `<pattern id="…">…</pattern>` element of the SVG. */
    const svgPattern = (svg: string, id: string): string => {
      const at = svg.indexOf(`<pattern id="${id}" `);
      expect(at, `the SVG defines ${id}`).toBeGreaterThanOrEqual(0);
      return svg.slice(at, svg.indexOf("</pattern>", at));
    };
    const attr = (markup: string, name: string): number => {
      const at = markup.indexOf(` ${name}="`) + name.length + 3;
      return Number(markup.slice(at, markup.indexOf('"', at)));
    };
    /** The marks a `<pattern>` draws: every element but a filled base rectangle. */
    const svgMarks = (p: string): number =>
      p.split(/<(?:line|circle|path) /).length -
      1 +
      p
        .split("<rect ")
        .slice(1)
        .filter((r) => / stroke="/.test(r.slice(0, r.indexOf(">")))).length;
    /** The marks a PDF cell draws: one stroke or fill operator each. */
    const pdfMarks = (cell: string): number => cell.split("\n").filter((l) => l === "S" || l === "f").length;
    /** The hatches the PDF fills with a pattern, in the order it paints them (pass by pass). */
    const patterned = (s: Scene): SceneNode[] =>
      RENDER_PASSES.flatMap((pass) =>
        s.nodes.filter(
          (n) =>
            n.layer === pass &&
            n.prim.t === "hatch" &&
            n.paint.fill?.startsWith("url(#") === true &&
            (n.layer === "floor" || n.layer === "annotations" || n.layer === "wallFill"),
        ),
      );

    it("the issue's sheet: the three swatches are three different patterns, the bays and the aisle two", async () => {
      const s = parking();
      expect(s.sheet?.denom, "the plan auto-fits A3 at 1:500").toBe(500);
      const swatches = s.nodes.filter((n) => n.layer === "annotations" && n.prim.t === "hatch");
      expect(swatches.map((n) => (n.prim as { material: string }).material)).toEqual(["paving", "poche", "tarmac"]);
      const ground = s.nodes.filter(isGroundSurfacePattern);
      expect(ground.length, "the bays, the strip and the aisle").toBeGreaterThan(0);

      const pdf = await toPdf(s);
      const ops = pageOps(pdf);
      const paints = patternPaints(ops);
      expect(paints.length, "one pattern paint per ground surface and per swatch").toBe(
        ground.length + swatches.length,
      );
      const cells = tilingPatterns(pdf);
      // The swatches are painted last, on the annotation pass, in row order.
      const named = paints.slice(-swatches.length);
      expect(new Set(named).size, "three swatches, three patterns").toBe(3);
      expect(new Set(named.map((n) => cells.get(n)!.cell)).size, "…of three different cells").toBe(3);
      // Paving and tarmac on the plan: one pattern each, and not the same one.
      const kinds = new Set(ground.map((n) => (n.prim as { material: string }).material));
      expect(new Set(paints.slice(0, ground.length)).size).toBe(kinds.size);
      expect(kinds.size).toBe(2);
      // Only the poché swatch keeps the flat base (under its stripes), beside the walls' own poché.
      const walls = s.nodes.filter((n) => n.layer === "wallFill" && n.prim.t === "hatch").length;
      expect(walls).toBeGreaterThan(0);
      expect(fills(ops, s.theme.pocheBase)).toBe(walls + 1);
      // Deterministic, patterns and all.
      expect(pdfBytes(await toPdf(parking()))).toBe(pdfBytes(pdf));
    });

    /** The SVG knock-out's holes for each masked ground surface: each hole a closed point list. */
    const svgHoles = (s: Scene): Map<SceneNode, { x: number; y: number }[][]> => {
      const { defs, maskOf } = knockoutMasks(s.nodes, "t");
      const out = new Map<SceneNode, { x: number; y: number }[][]>();
      for (const [node, id] of maskOf) {
        if (!isGroundSurfacePattern(node)) continue;
        const body = defs.slice(
          defs.indexOf(`<mask id="${id}"`),
          defs.indexOf("</mask>", defs.indexOf(`<mask id="${id}"`)),
        );
        const d = body.slice(body.indexOf(' d="', body.indexOf("<path ")) + 4);
        const holes = d
          .slice(0, d.indexOf('"'))
          .split("M ")
          .filter((h) => h.trim() !== "")
          .map((h) => {
            const n = h.replace(/[LZ,]/g, " ").trim().split(/\s+/).map(Number);
            return Array.from({ length: n.length / 2 }, (_, k) => ({ x: n[2 * k]!, y: n[2 * k + 1]! }));
          });
        out.set(node, holes);
      }
      return out;
    };
    /**
     * The clip paths a pattern paint is made through, per `q … Q` block that paints one: each path's
     * subpaths as point lists (the clips come before the block's first `cm`, so in drawing space).
     */
    const clipBlocks = (ops: string): { x: number; y: number }[][][][] =>
      ops
        .split("\nq\n")
        .slice(1)
        .map((block) => block.slice(0, block.indexOf("\nQ\n")))
        .filter((block) => / \/P\d+ scn\n/.test(block))
        .map((block) => {
          const clips: { x: number; y: number }[][][] = [];
          let path: { x: number; y: number }[][] = [];
          for (const line of block.split("\n")) {
            if (line.endsWith(" cm") || line.endsWith(" re")) break;
            if (line === "W n" || line === "W* n") {
              clips.push(path);
              path = [];
            } else if (line.endsWith(" m") || line.endsWith(" l")) {
              const [x, y] = line.split(" ").map(Number);
              if (line.endsWith(" m")) path.push([]);
              path[path.length - 1]!.push({ x: x!, y: y! });
            }
          }
          return clips;
        });
    /** Even-odd inside test over every subpath of one clip path (a single loop reads the same nonzero). */
    const insideClip = (clip: { x: number; y: number }[][], p: { x: number; y: number }): boolean =>
      clip.reduce((k, loop) => (pointInPolygon(p.x, p.y, loop) ? k + 1 : k), 0) % 2 === 1;

    it("clips a tiled room to its nonzero region, including a hole or a twice-traced rim", async () => {
      const { scene, errors } = compile('plan "Floor" { room id=r at (0,0) size 6000x4000 label "" floor tile }');
      expect(errors).toEqual([]);
      const tile = scene!.nodes.find((n) => n.layer === "floor" && n.prim.t === "hatch");
      if (tile?.prim.t !== "hatch") throw new Error("Missing tiled floor");
      // The room grammar accepts simple polygons. Exercise the exporter's multi-loop
      // Scene input directly. The inner loop runs against the outer one. A second
      // traversal of the outer loop must still paint the floor (winding number 2).
      const rim = [
        { x: 0, y: 0 },
        { x: 6000, y: 0 },
        { x: 6000, y: 4000 },
        { x: 0, y: 4000 },
      ];
      const hole = [
        { x: 1000, y: 1000 },
        { x: 1000, y: 1800 },
        { x: 1800, y: 1800 },
        { x: 1800, y: 1000 },
      ];
      for (const region of [[rim, hole], [[...rim, ...rim]]]) {
        const nodes = [{ ...tile, prim: { ...tile.prim, region } }];
        const pdf = await toPdf({ ...scene!, nodes });
        const ops = pageOps(pdf);
        const paints = patternPaints(ops);
        expect(paints).toHaveLength(1);
        expect(tilingPatterns(pdf).get(paints[0]!)?.cell.split("\n")).toContain("S");
        expect(clipBlocks(ops)).toEqual([[region]]);
        expect(ops).toContain("\nh\nW n\n");
        expect(ops).not.toContain("\nW* n\n");
      }
    });

    it("a ground surface's pattern stops short of the labels in it, as the SVG's knock-out does", async () => {
      const s = parking();
      const holes = svgHoles(s);
      expect(holes.size, "the bay names and areas stand in their bays").toBeGreaterThan(0);
      const ops = pageOps(await toPdf(s));
      // One even-odd clip (the mask's frame less one hole) per hole of every knocked-out surface.
      const count = [...holes.values()].reduce((k, h) => k + h.length, 0);
      expect(ops.split("\nW* n\n").length - 1).toBe(count);
    });

    it("a point under two overlapping label boxes stays knocked out: the clips leave the frame less their UNION", async () => {
      // The SVG's mask is black over every hole, so a point two holes share is masked. One even-odd
      // path of the frame and both holes would count it inside again (three crossings) and print the
      // pattern there; a bay's name box and its area box overlap (1.4 em boxes at 1.2 em pitch).
      const s = parking();
      const holes = svgHoles(s);
      const ops = pageOps(await toPdf(s));
      const blocks = clipBlocks(ops);
      let checked = 0;
      for (const [node, boxes] of holes) {
        const ring = (node.prim as { region: { x: number; y: number }[][] }).region[0]!;
        // The point both of a pair of holes cover: the middle of their boxes' overlap, if inside both.
        let both: { x: number; y: number } | undefined;
        for (let i = 0; i < boxes.length && !both; i++)
          for (let j = i + 1; j < boxes.length && !both; j++) {
            const xs = (b: { x: number }[]) => b.map((q) => q.x);
            const ys = (b: { y: number }[]) => b.map((q) => q.y);
            const x0 = Math.max(Math.min(...xs(boxes[i]!)), Math.min(...xs(boxes[j]!)));
            const x1 = Math.min(Math.max(...xs(boxes[i]!)), Math.max(...xs(boxes[j]!)));
            const y0 = Math.max(Math.min(...ys(boxes[i]!)), Math.min(...ys(boxes[j]!)));
            const y1 = Math.min(Math.max(...ys(boxes[i]!)), Math.max(...ys(boxes[j]!)));
            const p = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
            if (x0 < x1 && y0 < y1 && pointInPolygon(p.x, p.y, boxes[i]!) && pointInPolygon(p.x, p.y, boxes[j]!))
              if (pointInPolygon(p.x, p.y, ring)) both = p;
          }
        if (!both) continue;
        // The block that paints this surface: its first clip is the surface's ring.
        const block = blocks.find(
          (b) =>
            b[0]?.length === 1 &&
            b[0][0]!.length === ring.length &&
            b[0][0]!.every((q, k) => Math.abs(q.x - ring[k]!.x) < 1e-6 && Math.abs(q.y - ring[k]!.y) < 1e-6),
        );
        expect(block, "the surface's pattern is painted through its ring").toBeDefined();
        const painted = (p: { x: number; y: number }) => block!.every((clip) => insideClip(clip, p));
        expect(painted(both), "a point under two holes is not painted").toBe(false);
        // Non-vacuity: a point of the ring under no hole IS painted (a corner pulled in 2 %).
        const c = ring.reduce((a, q) => ({ x: a.x + q.x / ring.length, y: a.y + q.y / ring.length }), { x: 0, y: 0 });
        const clear = ring
          .map((q) => ({ x: q.x + (c.x - q.x) * 0.02, y: q.y + (c.y - q.y) * 0.02 }))
          .find((p) => boxes.every((b) => !pointInPolygon(p.x, p.y, b)));
        expect(clear, "some corner of the bay is clear of its labels").toBeDefined();
        expect(painted(clear!), "a point under no hole is painted").toBe(true);
        checked++;
      }
      expect(checked, "the parking bays have overlapping label boxes").toBeGreaterThan(0);
    });

    it("a hand-built Scene whose theme string breaks the pattern markup keeps the flat stand-ins", async () => {
      // `toPdf` is public and takes any Scene; a quote in a theme colour breaks the `<pattern>`
      // markup the reader reads back. `main` drew these hatches flat, and so does this, never a throw.
      const s = parking();
      const walls = s.nodes.filter((n) => n.layer === "wallFill" && n.prim.t === "hatch").length;
      const odd = { ...s, theme: { ...s.theme, pocheHatch: 'x" fill="#f00' } };
      await expect(toPdf(odd)).resolves.toBeInstanceOf(Uint8Array);
      // An element the reader has no form for, in every cell: every pattern declines.
      const broken = { ...s, theme: { ...s.theme, pocheHatch: '#000"><foo a="' } };
      const ops = pageOps(await toPdf(broken));
      expect(patternPaints(ops)).toEqual([]);
      // The three swatches are flat poché again, as on `main`, beside the walls' own.
      expect(fills(ops, s.theme.pocheBase)).toBe(walls + 3);
    });

    it("draws each cell in page points, so its matrix keeps its precision on a 1:500 sheet", async () => {
      // pdfkit writes a pattern's /Matrix to five decimals. In drawing units at 1:500 that is
      // 0.00567 (three figures), and the tiling would drift across the sheet.
      const cells = tilingPatterns(await toPdf(parking()));
      expect(cells.size).toBeGreaterThan(0);
      for (const [name, { matrix }] of cells) expect(Math.hypot(matrix[0]!, matrix[1]!), name).toBeCloseTo(1, 4);
    });

    it("a pattern ink pdfkit cannot write keeps the stand-in instead of failing the export", async () => {
      // pdfkit throws on a pattern colour it cannot read; a flat fill of that colour it skips.
      const src = (ink: string) =>
        `plan "C" {\n  paper A3 landscape\n  scale 1:100\n  legend\n  theme { pocheHatch: "${ink}" }\n` +
        `  wall exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\n` +
        `  outdoor paving at (0,6000) size 4000x3000\n}`;
      const odd = planOf(src("oklch(0.2 0.02 250)"));
      expect(odd.theme.pocheHatch).toBe("oklch(0.2 0.02 250)");
      expect(patternPaints(pageOps(await toPdf(odd)))).toEqual([]);
      // RM9.940: `rgb()` paints its pattern as its hex twin does (was `[]`); the unreadable ink is now `oklch()`.
      // The same plan with an ink it can, hex or `rgb()`, paints the surface and both swatches.
      for (const ink of ["#0a141e", "rgb(10,20,30)"])
        expect(patternPaints(pageOps(await toPdf(planOf(src(ink)))))).toEqual(["P1", "P2", "P3"]);
    });

    it("every material's cell is its SVG <pattern>: the tile, the turn, one PDF mark per SVG mark", async () => {
      const at = (i: number, row: number) => `(${i * 3000},${row * 3000})`;
      const src = [
        `plan "Every pattern" {`,
        `  paper A1 landscape`,
        `  scale 1:100`,
        `  legend`,
        ...KNOWN_MATERIALS.map(
          (m, i) => `  wall partition thickness 200 material ${m} { ${at(i, 0)} (${i * 3000},2000) }`,
        ),
        ...FLOOR_MATERIALS.map((m, i) => `  room id=f${i} at ${at(i, 1)} size 2000x2000 label "F${i}" floor ${m}`),
        ...OUTDOOR_KINDS.filter((k) => groundMaterial(k) !== null).map(
          (k, i) => `  outdoor ${k} at ${at(i, 2)} size 2000x2000`,
        ),
        `}`,
      ].join("\n");
      const { svg, scene: s, errors } = compile(src, { noCache: true });
      expect(errors).toEqual([]);
      const pdf = await toPdf(s!);
      const paints = patternPaints(pageOps(pdf));
      const cells = tilingPatterns(pdf);
      // A pattern with no mark (a solid `none` wall's base alone) is painted flat, never as a pattern.
      const nodes = patterned(s!).filter((n) => svgMarks(svgPattern(svg, n.paint.fill!.slice(5, -1))) > 0);
      expect(paints).toHaveLength(nodes.length);
      const unit = 72 / 25.4 / s!.sheet!.denom;
      const drawn = new Set<string>();
      const compared = new Set<string>();
      nodes.forEach((n, i) => {
        const id = n.paint.fill!.slice(5, -1);
        const p = svgPattern(svg, id);
        const { bbox, matrix, cell } = cells.get(paints[i]!)!;
        const m = unit * ((n.prim as { zoom?: number }).zoom ?? 1);
        expect(bbox[2]! / (attr(p, "width") * m), id).toBeCloseTo(1, 5);
        expect(bbox[3]! / (attr(p, "height") * m), id).toBeCloseTo(1, 5);
        expect(pdfMarks(cell), id).toBe(svgMarks(p));
        // Where every mark is a line or a circle, each one starts where the SVG's does, scaled into
        // the cell's points (a line at its first end, a circle at its rightmost point), with its pen.
        if (!/<(?:path|rect) /.test(p)) {
          const svgEls = [...p.matchAll(/<(line|circle) ([^>]*)>/g)].map(([, tag, a]) => {
            const v = (k: string) => attr(` ${a}`, k);
            return {
              at: tag === "line" ? [v("x1") * m, v("y1") * m] : [(v("cx") + v("r")) * m, v("cy") * m],
              pen: / stroke-width="/.test(` ${a}`) ? v("stroke-width") * m : undefined,
            };
          });
          const starts = cell
            .split("\n")
            .filter((l) => l.endsWith(" m"))
            .map((l) => l.split(" ").slice(0, 2).map(Number));
          const pens = cell
            .split("\n")
            .filter((l) => l.endsWith(" w") && l !== "4 M")
            .map((l) => Number(l.split(" ")[0]));
          expect(starts, id).toHaveLength(svgEls.length);
          svgEls.forEach((e, k) => {
            expect(starts[k]![0]!, `${id} mark ${k} x`).toBeCloseTo(e.at[0]!, 3);
            expect(starts[k]![1]!, `${id} mark ${k} y`).toBeCloseTo(e.at[1]!, 3);
          });
          const want = svgEls.flatMap((e) => (e.pen === undefined ? [] : [e.pen]));
          expect(pens, id).toHaveLength(want.length);
          want.forEach((w, k) => {
            expect(pens[k]!, `${id} pen ${k}`).toBeCloseTo(w, 3);
          });
          if (svgEls.length > 0) compared.add((n.prim as { material: string }).material);
        }
        // The turn: the page's flip times `rotate(a)` is [cos a, -sin a, -sin a, -cos a].
        const turn = p.includes("patternTransform") ? Number(/rotate\(([-\d.]+)\)/.exec(p)![1]) : 0;
        expect((Math.atan2(-matrix[1]!, matrix[0]!) * 180) / Math.PI, id).toBeCloseTo(turn, 2);
        drawn.add((n.prim as { material: string }).material);
      });
      // Non-vacuity: the mark-by-mark comparison saw the issue's two (paving's lines, tarmac's specks).
      expect(compared).toContain("paving");
      expect(compared).toContain("tarmac");
      // Non-vacuity: every material with marks went through the reader, on a swatch at least.
      for (const m of new Set([...KNOWN_MATERIALS, ...FLOOR_MATERIALS, ...GROUND_MATERIALS])) {
        const node = s!.nodes.find(
          (n) => n.prim.t === "hatch" && n.prim.material === m && n.paint.fill?.startsWith("url(#"),
        );
        expect(node, `the fixture draws ${m}`).toBeDefined();
        if (svgMarks(svgPattern(svg, node!.paint.fill!.slice(5, -1))) > 0) expect(drawn, m).toContain(m);
      }
    });
  });
});

describe("PDF export — contract", () => {
  it("the backend is an async function consuming a Scene (not part of compile)", () => {
    expect(typeof toPdf).toBe("function");
    expect(toPdf.constructor.name).toBe("AsyncFunction");
  });
});

// Backlog U.18: a caller with no Node (the playground) hands `toPdf` pdfkit's browser build and the
// bundled face's bytes. Skipped by name where pdfkit is absent; the suite above fails CI for that.
describe.skipIf(!HAS_PDFKIT)("toPdf with a host: pdfkit's browser build and the face's bytes", () => {
  const hostOf = async () => {
    const { createRequire } = await import("node:module");
    const { readFileSync } = await import("node:fs");
    const { dirname, join } = await import("node:path");
    const { pathToFileURL } = await import("node:url");
    // The build a browser bundler takes for `pdfkit` (its `default` export condition), by its file.
    const root = dirname(dirname(createRequire(import.meta.url).resolve("pdfkit")));
    const PDFDocument = (await import(pathToFileURL(join(root, "js", "pdfkit.browser.mjs")).href)).default;
    return { PDFDocument, font: new Uint8Array(readFileSync(join("assets", "fonts", "Roboto-Regular.ttf"))) };
  };
  const SHEET = `plan "Host" {
  units mm
  paper A3 landscape
  scale 1:100
  legend
  wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=a at (0,0) size 6000x4000 label "Żółć Living" floor tile
  outdoor lawn at (0,4200) size 6000x2000 label "Lawn"
  door id=d at (3000,0) width 900
  dims auto all
}`;

  it("draws the page the Node path draws: the same operators, but for the face's resource name", async () => {
    const host = await hostOf();
    for (const src of [SHEET, THEMED]) {
      const scene = planOf(src);
      const node = pageOps(await toPdf(scene));
      const browser = pageOps(await toPdf(scene, { host }));
      // The Node build starts on Helvetica (`F1`), so the bundled face is its `F2`; the browser
      // build carries no standard face, and the bundled one is its first.
      expect(node).toContain("/F2 ");
      expect(browser.replaceAll("/F1 ", "/F2 ")).toBe(node);
    }
  }, 30_000);

  it("is a pure function of the Scene, at the paper's size, with the face embedded", async () => {
    const host = await hostOf();
    const scene = planOf(SHEET);
    const a = await toPdf(scene, { host });
    const b = await toPdf(scene, { host });
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    const text = Buffer.from(a).toString("latin1");
    const box = /MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(text);
    expect(Number(box?.[1])).toBeCloseTo((420 / 25.4) * 72, 1);
    expect(Number(box?.[2])).toBeCloseTo((297 / 25.4) * 72, 1);
    expect(text).toContain("/FontFile2");
    expect(text).not.toMatch(/\/Subtype\s*\/Image/);
    expect(text).not.toContain("Helvetica");
  }, 30_000);

  it("reports a character the bundled face lacks, and never looks for a font on disk", async () => {
    const host = await hostOf();
    const codes: string[] = [];
    const scene = planOf(`plan "CJK" {\n  units mm\n  room id=a at (0,0) size 6000x4000 label "厨房"\n}`);
    const pdf = await toPdf(scene, { host, onDiagnostic: (d) => codes.push(d.code ?? "") });
    expect(Buffer.from(pdf).subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(codes.length).toBeGreaterThan(0);
    expect(codes.every((c) => c === "W_CJK_FONT_MISSING" || c === "W_GLYPH_UNSUPPORTED")).toBe(true);
    // A plan Roboto covers reports nothing.
    const quiet: string[] = [];
    await toPdf(planOf(THEMED), { host, onDiagnostic: (d) => quiet.push(d.code ?? "") });
    expect(quiet).toEqual([]);
  }, 30_000);

  it("refuses a font that is not one, rather than drawing with none", async () => {
    const host = await hostOf();
    await expect(toPdf(planOf(THEMED), { host: { ...host, font: new Uint8Array(8) } })).rejects.toThrow(/font/);
  });
});
