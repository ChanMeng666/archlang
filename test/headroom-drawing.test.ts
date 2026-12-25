/**
 * The headroom lines on the floor plan (card RM9.74, owner rulings RM-D188, RM-D241, RM-D242):
 * `compile(src, { overlays: ["headroom"] })` and `archlang compile --overlay headroom` draw, on each storey's page,
 * the lines `describe --facts headroom` reports (`src/overlays/headroom.ts`), each labelled with its clear height.
 *
 * Held here:
 *   - the design's 6 m × 4 m renovation pair (`test/fixtures/roof-planes/gable-room.arch`, and raised 0.50 m),
 *     read back from the SVG, the DXF and the PDF, on a plan without paper and on A4 at 1:50: the 1.00 m and 2.00 m
 *     lines at 0.50/1.50 m in from each inner face before and the 2.00 m line alone at 1.00 m after, their pen, dash
 *     (1.00 m chain, 2.00 m short dashes: told apart without a label), layer and linetype, their labels, and their
 *     distinction from the eaves outline;
 *   - RM-D241, the content unchanged: with the option ON the drawn content is the content without it plus the
 *     headroom lines, their labels and a `ridge x|y` roof's ridge; only the containers' bookkeeping moves. The DXF, handles included, differs only in
 *     `$HANDSEED`, the LAYER table's count and the new rows (its entities and its layer row, numbered after every
 *     other handle); the PDF's page operators are the operators without it plus the headroom run after everything
 *     else, and its other objects differ only in the font subset (the font file, the `/W` widths, the ToUnicode map)
 *     and the cross-reference offsets;
 *   - the drawing law with the option ON, over every row of the headroom byte law (`test/helpers/headroom-law.ts`:
 *     every example, the roof-plane fixtures, the lining plans): each page's Scene is the Scene without it plus
 *     headroom and ridge nodes at its end, every other Scene field equal; the SVG with the `A-CLNG-HGHT` group and the ridge cut out is the
 *     SVG without it, byte for byte; the diagnostics are those without it plus `W_HEADROOM_NOT_DRAWN` alone; and
 *     `describe()`/`lint()` take no such option (the Scene `lint()` reads is the one offered before the lines);
 *   - RM-D242: a room the measurement leaves out is named by one `W_HEADROOM_NOT_DRAWN`, with its id, the reason and
 *     its span, only with the option on;
 *   - where a label goes when its first place is blocked by text, a wall band, the room's edge, a furniture symbol or
 *     another headroom line, and no label rather than one beside the wrong line;
 *   - the drawn lines are describe's lines (one measurement, one storey cap), on every storey of a two-storey plan;
 *   - every drawn point inside a room of the drawing, the page size unchanged; the budget counted (one stroke and at
 *     most one label per line);
 *   - a placed import under every D4 frame: the lines carried by the frame;
 *   - the line budget refusing an adversarial roof × rooms plan with `E_DRAWING_LIMIT`, which the same plan without
 *     the overlay does not raise; and the lines joining the drawing budget's estimate, a plan just under it refused
 *     with the overlay;
 *   - #1734: the ridge of a `ridge x|y` roof, once, on `A-ROOF` in the outline's pen, under every frame;
 *   - the CLI flag.
 * The option OFF is the existing laws: `test/headroom-byte-identity.test.ts` (58 rows, measured before RM9.73) and
 * `test/height-byte-identity.test.ts`, which this change does not touch.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { describe as suite, expect, it } from "vitest";
import {
  clearCache,
  compile,
  describe,
  lint,
  makeVirtualWorld,
  resolvePlan,
  type CompileResult,
  type Scene,
  type SceneNode,
} from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { toDxf } from "../src/export/dxf.js";
import { makeFrame, tp } from "../src/frame.js";
import { HEADROOM_LAYER, headroomLayer, MAX_HEADROOM_LINES } from "../src/overlays/headroom.js";
import { labelPrim } from "../src/elements/route.js";
import { drawUnits, MAX_DRAW_UNITS, storeyPassUnits } from "../src/draw-budget.js";
import { drawnView } from "../src/ir.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { ROOF_LAYER } from "../src/elements/roof.js";
import { memoScene } from "../src/scene-memo-read.js";
import { weightWidth } from "../src/scene.js";
import { fmt2 } from "../src/num-format.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { roomRing } from "../src/geometry/room-ring.js";
import { symbolExtent, textBox } from "../src/text-layout.js";
import { inkWidth } from "../src/text-metrics.js";
import type { RRoom } from "../src/ir.js";
import { dxfDeclaredLayers, dxfEntities, dxfTableRows, groupOf } from "./helpers/dxf.js";
import { headroomLawRows } from "./helpers/headroom-law.js";
import { runArch } from "./helpers/cli.js";
import { STAIRS_ATTIC, WING_ATTIC } from "./tables/roof-storeys-plans.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const GABLE = readFileSync(join(ROOT, "test/fixtures/roof-planes/gable-room.arch"), "utf8").replace(/\r\n/g, "\n");
const RAISED = GABLE.replace("eaves 600 ceiling 500", "eaves 1000 ceiling 1000");
const ON = { overlays: ["headroom"] } as const;
const PAPER = (src: string) => src.replace("  units mm\n", "  units mm\n  paper A4 landscape\n  scale 1:50\n");

const pagesOf = (r: CompileResult): { svg: string; scene: Scene }[] =>
  r.pages ? r.pages.map((p) => ({ svg: p.svg, scene: p.scene })) : [{ svg: r.svg, scene: r.scene! }];
const headroomNodes = (s: Scene): SceneNode[] => s.nodes.filter((n) => n.layerName === HEADROOM_LAYER);
/** The lines themselves; a leader has the `thin` pen. */
const linesOf = (s: Scene) =>
  headroomNodes(s).flatMap((n) =>
    n.prim.t === "line" && n.lineWeight === "extraThin" ? [{ a: n.prim.a, b: n.prim.b, node: n }] : [],
  );
const labelsOf = (s: Scene) =>
  headroomNodes(s).flatMap((n) => (n.prim.t === "text" ? [{ prim: n.prim, node: n }] : []));

const ridgesOf = (s: Scene) =>
  s.nodes.flatMap((n) => (n.overlay && n.prim.t === "line" ? [{ a: n.prim.a, b: n.prim.b, node: n }] : []));

/** The SVG with the headroom layer's group and the last `ridges` elements of the roof layer's cut out (sliced by
 *  index: no lazy regex over compiler output). */
function withoutHeadroomGroup(svg: string, ridges: number): string {
  let out = svg;
  if (ridges > 0) {
    const from = out.indexOf(`<g id="${ROOF_LAYER}" `);
    const to = out.indexOf("</g>\n", from);
    const rows = out.slice(from, to).split("\n").slice(0, -1);
    const cut = rows.splice(-ridges);
    expect(cut.every((l) => l.startsWith("<line "))).toBe(true);
    out = `${out.slice(0, from)}${rows.join("\n")}\n${out.slice(to)}`;
  }
  const at = out.indexOf(`<g id="${HEADROOM_LAYER}" `);
  if (at < 0) return out;
  const end = out.indexOf("</g>\n", at) + "</g>\n".length;
  return out.slice(0, at) + out.slice(end);
}

/** `x1,y1-x2,y2` of each `<line>` in the headroom group, with its dash. */
function svgLines(svg: string): string[] {
  const open = svg.indexOf(`<g id="${HEADROOM_LAYER}" `);
  if (open < 0) return [];
  const group = svg.slice(open, svg.indexOf("</g>\n", open));
  return group
    .split("\n")
    .filter((l) => l.startsWith("<line "))
    .map((l) => {
      const v = (k: string) => new RegExp(` ${k}="([^"]*)"`).exec(l)![1];
      return `${v("x1")},${v("y1")}-${v("x2")},${v("y2")} dash ${v("stroke-dasharray")}`;
    });
}

/** A DXF's records: each group-0 code and the pairs after it, as `[code, value]`. */
function dxfRecords(dxf: string): string[][][] {
  const lines = dxf.split("\n");
  const out: string[][][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    if (lines[i] === "0") out.push([]);
    out[out.length - 1]?.push([lines[i]!, lines[i + 1]!]);
  }
  return out;
}
const groupAt = (r: string[][], code: string): string | undefined => r.find(([c]) => c === code)?.[1];

suite("the 6 m × 4 m renovation pair, read back from the SVG", () => {
  it("existing: the 1.00 m lines 0.50 m and the 2.00 m lines 1.50 m in from each inner face, each labelled", () => {
    const { svg, scene } = pagesOf(compile(GABLE, { ...ON, noCache: true }))[0]!;
    const u = scene.sizes.thin;
    const chain = [12 * u, 3 * u, 3 * u, 3 * u].map(fmt2).join(" ");
    const dash = [3 * u, 3 * u].map(fmt2).join(" ");
    expect(svgLines(svg)).toEqual([
      `500,0-500,4000 dash ${chain}`,
      `5500,0-5500,4000 dash ${chain}`,
      `1500,0-1500,4000 dash ${dash}`,
      `4500,0-4500,4000 dash ${dash}`,
    ]);
    expect(labelsOf(scene).map((l) => l.prim.value)).toEqual(["1.00 m", "1.00 m", "2.00 m", "2.00 m"]);
  });

  it("raised 0.50 m: the 1.00 m line is at the walls, so no line; the 2.00 m lines 1.00 m in", () => {
    const { svg, scene } = pagesOf(compile(RAISED, { ...ON, noCache: true }))[0]!;
    expect(svgLines(svg).map((l) => l.split(" ")[0])).toEqual(["1000,0-1000,4000", "5000,0-5000,4000"]);
    expect(labelsOf(scene).map((l) => l.prim.value)).toEqual(["2.00 m", "2.00 m"]);
  });

  it("each label reads along its line, beside it, inside the room and clear of the room's name", () => {
    const { scene } = pagesOf(compile(GABLE, { ...ON, noCache: true }))[0]!;
    const lines = linesOf(scene);
    const names = scene.nodes.filter((n) => n.prim.t === "text" && n.layerName !== HEADROOM_LAYER);
    labelsOf(scene).forEach(({ prim }, i) => {
      expect(prim.rotate).toBe(90);
      expect(prim.at.y).toBe(2000);
      expect(Math.abs(prim.at.x - lines[i]!.a.x)).toBeGreaterThan(prim.size / 2);
      const box = textBox(prim, inkWidth(prim.value, prim.size)).box;
      for (const n of names) {
        if (n.prim.t !== "text") continue;
        const o = textBox(n.prim).box;
        expect(box.minX < o.maxX && o.minX < box.maxX && box.minY < o.maxY && o.minY < box.maxY).toBe(false);
      }
    });
  });

  it("at print scale (A4, 1:50): a 0.13 mm pen, 1.00 m in chain (2.16/0.54 mm), 2.00 m in 0.54 mm dashes, 2.5 mm text; the eaves line stays thin and long-dashed", () => {
    for (const src of [GABLE, RAISED]) {
      const { svg, scene } = pagesOf(compile(PAPER(src), { ...ON, noCache: true }))[0]!;
      const denom = scene.sheet!.denom;
      expect(denom).toBe(50);
      const lines = linesOf(scene);
      const labels = labelsOf(scene).map((l) => l.prim.value);
      expect(labels).toHaveLength(lines.length);
      lines.forEach(({ node }, i) => {
        expect(node.lineWeight).toBe("extraThin");
        // Unlabelled, a line still says its height by its dash: chain at 1.00 m, short dashes at 2.00 m.
        expect(node.lineType).toBe(labels[i] === "1.00 m" ? "center" : "hidden");
        expect(node.paint.width! / denom).toBeCloseTo(0.13, 10);
        if (node.lineType === "hidden") {
          expect(node.paint.dash).toHaveLength(2);
          for (const d of node.paint.dash!) expect(d / denom).toBeCloseTo(0.54, 10);
        } else expect(node.paint.dash).toBeUndefined();
      });
      for (const { prim } of labelsOf(scene)) expect(prim.size / denom).toBeCloseTo(2.5, 10);
      // The eaves outline: another pen, another dash, another layer.
      const eaves = scene.nodes.find((n) => n.layerName === ROOF_LAYER)!;
      expect([eaves.lineWeight, eaves.lineType]).toEqual(["thin", "dashed"]);
      for (const { node } of lines) {
        expect(eaves.lineType).not.toBe(node.lineType);
        expect(eaves.paint.dash).not.toEqual(node.paint.dash);
        expect(eaves.paint.stroke).not.toBe(node.paint.stroke);
      }
      // The SVG draws what the Scene says, and the page is the page without the lines.
      const two = `dash ${0.54 * denom} ${0.54 * denom}`;
      const one = `dash ${2.16 * denom} ${0.54 * denom} ${0.54 * denom} ${0.54 * denom}`;
      expect(svgLines(svg).map((l) => l.slice(l.indexOf("dash")))).toEqual(
        labels.map((v) => (v === "1.00 m" ? one : two)),
      );
      const drawn = ridgesOf(scene).length;
      expect(drawn).toBeGreaterThan(0);
      expect(withoutHeadroomGroup(svg, drawn)).toBe(compile(PAPER(src), { noCache: true }).svg);
    }
  });

  it("a decimal comma in the sheet text is the labels' too", () => {
    const src = GABLE.replace("  units mm\n", '  units mm\n  sheet text { decimal "," }\n');
    const { scene } = pagesOf(compile(src, { ...ON, noCache: true }))[0]!;
    expect(labelsOf(scene).map((l) => l.prim.value)).toEqual(["1,00 m", "1,00 m", "2,00 m", "2,00 m"]);
  });
});

suite("the pair read back from the DXF", () => {
  for (const [name, src, xs, labels] of [
    ["existing", GABLE, ["500", "5500", "1500", "4500"], ["1.00 m", "1.00 m", "2.00 m", "2.00 m"]],
    ["raised", RAISED, ["1000", "5000"], ["2.00 m", "2.00 m"]],
  ] as const) {
    it(`${name}: LINEs on ${HEADROOM_LAYER}, 1.00 m in CENTER and 2.00 m in HIDDEN, y flipped, a TEXT label each; the layer declared once, HIDDEN`, () => {
      const dxf = toDxf(compile(PAPER(src), { ...ON, noCache: true }).scene!);
      const on = dxfEntities(dxf).filter((e) => e.layer === HEADROOM_LAYER);
      const lines = on.filter((e) => e.type === "LINE");
      const v = (e: (typeof on)[number], c: number) => e.body.find(([k]) => k === c)?.[1];
      expect(lines.map((e) => [v(e, 6), v(e, 10), v(e, 20), v(e, 11), v(e, 21)])).toEqual(
        xs.map((x, i) => [labels[i] === "1.00 m" ? "CENTER" : "HIDDEN", x, "0", x, "-4000"]),
      );
      expect(on.filter((e) => e.type === "TEXT").map((e) => v(e, 1))).toEqual(labels);
      const row = dxfTableRows(dxf, "LAYER").filter((r) => groupOf(r, 2) === HEADROOM_LAYER);
      expect(row).toHaveLength(1);
      expect(groupOf(row[0]!, 6)).toBe("HIDDEN");
      expect(HEADROOM_LAYER).toMatch(/^[ACL]-[A-Z]{4}(-[A-Z]{4})?$/);
    });
  }

  it.each([false, true])(
    "RM-D241, handles included (roomAreas %s): only $HANDSEED, the LAYER count and the new rows differ; the new rows are numbered after every other handle",
    (roomAreas) => {
      // An area note too (`label "36.0 m²"`), the one entity numbered after the layers without the option.
      const NOTE = GABLE.replace('label "Attic"', 'label "36.0 m²"');
      for (const src of [GABLE, RAISED, PAPER(GABLE), NOTE, PAPER(NOTE)]) {
        const options = roomAreas ? { roomAreas } : undefined;
        const off = toDxf(compile(src, { noCache: true }).scene!, options);
        const scene = compile(src, { ...ON, noCache: true }).scene!;
        const on = toDxf(scene, options);
        expect(dxfEntities(off).some((e) => e.layer === "A-AREA")).toBe(roomAreas);
        // Each piece of the ridge by its ends, y flipped: the eaves outline on the same layer is LINEs too.
        const ends = ridgesOf(scene).map(({ a, b }) => [a.x, -a.y, b.x, -b.y].map(fmt2));
        expect(ends.length).toBeGreaterThan(0);
        const coords = (r: string[][]) => ["10", "20", "11", "21"].map((c) => groupAt(r, c));
        expect(dxfDeclaredLayers(off)).not.toContain(HEADROOM_LAYER);
        const added = (r: string[][]) =>
          groupAt(r, "8") === HEADROOM_LAYER ||
          (groupAt(r, "0") === "LAYER" && groupAt(r, "2") === HEADROOM_LAYER) ||
          (groupAt(r, "8") === ROOF_LAYER && ends.some((e) => coords(r).every((v, i) => v === e[i])));
        const rows = dxfRecords(on);
        const kept = rows.filter((r) => !added(r));
        const fresh = rows.filter(added);
        expect(fresh.filter((r) => groupAt(r, "8") === ROOF_LAYER).map(coords)).toEqual(ends);
        expect(fresh.length).toBeGreaterThan(2);
        // Every other record, byte for byte, but the seed and the count.
        const seedText = (dxf: string) => {
          const lines = dxf.split("\n");
          return lines[lines.indexOf("$HANDSEED") + 2]!;
        };
        const seed = (dxf: string) => parseInt(seedText(dxf), 16);
        const layerCount = (r: string[][][]) => {
          const head = r.find((x) => groupAt(x, "0") === "TABLE" && groupAt(x, "2") === "LAYER")!;
          return Number(groupAt(head, "70"));
        };
        expect(layerCount(rows)).toBe(layerCount(dxfRecords(off)) + 1);
        const flat = (r: string[][][]) => r.flat().map(([c, v]) => `${c}\n${v}`);
        const a = flat(kept);
        const b = flat(dxfRecords(off));
        expect(a.length).toBe(b.length);
        const moved = a.flatMap((x, i) => (x === b[i] ? [] : [`${b[i]!.split("\n")[1]} -> ${x.split("\n")[1]}`]));
        expect(moved).toEqual([
          `${seedText(off)} -> ${seedText(on)}`,
          `${layerCount(dxfRecords(off))} -> ${layerCount(rows)}`,
        ]);
        // The new rows take the handles from the old seed on, one each, none reused.
        const handles = fresh.map((r) => parseInt(groupAt(r, "5")!, 16)).sort((x, y) => x - y);
        expect(handles).toEqual(handles.map((_, i) => seed(off) + i));
        expect(seed(on)).toBe(seed(off) + fresh.length);
      }
    },
  );
});

/** The optional `pdfkit` probe, once at collection time (see `test/roof.test.ts`). */
async function hasPdfkit(): Promise<boolean> {
  try {
    await import("pdfkit" as string);
    return true;
  } catch {
    return false;
  }
}
const HAS_PDFKIT = await hasPdfkit();

/** The page's operator stream: the inflated stream that sets the page transform. */
function pageOps(pdf: Uint8Array): string {
  const buf = Buffer.from(pdf);
  const text = buf.toString("latin1");
  const header = /\/Length (\d+)[^>]*>>\s*stream\r?\n/g;
  for (let m = header.exec(text); m; m = header.exec(text)) {
    const start = m.index + m[0].length;
    try {
      const s = inflateSync(buf.subarray(start, start + Number(m[1]))).toString("latin1");
      if (s.includes(" cm\n")) return s;
    } catch {
      /* an uncompressed stream */
    }
  }
  throw new Error("no page content stream found in the PDF");
}

/** A PDF's objects by number and its cross-reference section, sliced by index (no regex over the bytes). */
function pdfObjects(pdf: Uint8Array): { objs: Map<number, string>; xref: string } {
  const t = Buffer.from(pdf).toString("latin1");
  const objs = new Map<number, string>();
  let end = 0;
  for (let at = t.indexOf(" 0 obj\n"); at >= 0; at = t.indexOf(" 0 obj\n", end)) {
    const n = Number(t.slice(t.lastIndexOf("\n", at) + 1, at));
    end = t.indexOf("endobj", at);
    objs.set(n, t.slice(at, end));
  }
  return { objs, xref: t.slice(t.indexOf("\nxref\n", end)) };
}

/** `obj` without its `/W [ … ]` widths array (brackets nest one level: `/W [0 [w w] 5 [w]]`). */
function withoutWidths(obj: string): string {
  const at = obj.indexOf("/W [");
  if (at < 0) return obj;
  let depth = 0;
  let i = at + 3;
  for (; i < obj.length; i++) {
    if (obj[i] === "[") depth++;
    else if (obj[i] === "]" && --depth === 0) break;
  }
  return obj.slice(0, at) + obj.slice(i + 1);
}

/** The object number `key N 0 R` names in any object, or undefined. */
function referenced(objs: Map<number, string>, key: string): number | undefined {
  for (const o of objs.values()) {
    const at = o.indexOf(`${key} `);
    if (at >= 0) return Number(o.slice(at + key.length + 1, o.indexOf(" ", at + key.length + 1)));
  }
  return undefined;
}

suite("the pair read back from the PDF", () => {
  it.skipIf(!HAS_PDFKIT && !process.env.CI)(
    "RM-D241: the page's operators are those without the option plus the headroom run after everything else; the other objects differ only in the font subset and the offsets",
    async () => {
      if (!HAS_PDFKIT) throw new Error("optional dep pdfkit missing in CI — the install step is broken");
      const { toPdf } = await import("../src/export/pdf.js");
      const num = (x: number) => String(Number(x.toFixed(6)));
      for (const [src, xs] of [
        [GABLE, [500, 5500, 1500, 4500]],
        [PAPER(GABLE), [500, 5500, 1500, 4500]],
        [PAPER(RAISED), [1000, 5000]],
      ] as const) {
        const scene = compile(src, { ...ON, noCache: true }).scene!;
        const onPdf = await toPdf(scene);
        const offPdf = await toPdf(compile(src, { noCache: true }).scene!);
        const on = pageOps(onPdf);
        const off = pageOps(offPdf);
        // Drawn content: every operator without the option, in order, then the headroom run, then the closing restore.
        expect(off.endsWith("Q\n")).toBe(true);
        expect(on.endsWith("Q\n")).toBe(true);
        expect(on.startsWith(off.slice(0, -2))).toBe(true);
        const run = on.slice(off.length - 2, -2);
        for (const x of xs) expect(run).toContain(`${x} 0 m\n${x} 4000 l\n`);
        const u = scene.sizes.thin;
        const ones = labelsOf(scene).filter((l) => l.prim.value === "1.00 m").length;
        expect(run.split(`[${num(12 * u)} ${num(3 * u)} ${num(3 * u)} ${num(3 * u)}] 0 d\n`).length - 1).toBe(ones);
        expect(run.split(`[${num(3 * u)} ${num(3 * u)}] 0 d\n`).length - 1).toBe(xs.length - ones);
        // Bookkeeping: the content stream, the font file, the widths and the ToUnicode map may move; nothing else.
        const a = pdfObjects(onPdf);
        const b = pdfObjects(offPdf);
        expect([...a.objs.keys()]).toEqual([...b.objs.keys()]);
        const free = new Set(["/Contents", "/FontFile2", "/ToUnicode"].map((k) => referenced(a.objs, k)));
        expect(free.has(undefined)).toBe(false);
        const moved = [...a.objs.keys()].filter((n) => a.objs.get(n) !== b.objs.get(n) && !free.has(n));
        for (const n of moved) {
          expect(a.objs.get(n)).toContain("/Subtype /CIDFontType2");
          expect(withoutWidths(a.objs.get(n)!)).toBe(withoutWidths(b.objs.get(n)!));
        }
        const offsets = (x: string) =>
          x
            .split("\n")
            .map((l) => (/^\d{10} 00000 n $/.test(l) || /^\d+$/.test(l) ? "#" : l))
            .join("\n");
        expect(offsets(a.xref)).toBe(offsets(b.xref));
      }
    },
    30_000,
  );
});

suite("the drawing law with the option on, over the headroom law's rows", () => {
  for (const row of headroomLawRows(ROOT)) {
    it(`${row.name}: only headroom and ridge nodes are added, at each page's end; the SVG less them is the SVG without them`, () => {
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      const opts = world ? { world, noCache: true } : { noCache: true };
      const off = compile(row.src, opts);
      const on = compile(row.src, { ...opts, ...ON });
      // The one diagnostic the option adds (RM-D242); every other is the plan's own.
      expect(on.diagnostics.filter((d) => d.code !== "W_HEADROOM_NOT_DRAWN")).toEqual(off.diagnostics);
      if (off.errors.length > 0) return;
      const a = pagesOf(on);
      const b = pagesOf(off);
      expect(a.length).toBe(b.length);
      const resolved = resolvePlan(row.src, world ? { world } : {});
      b.forEach((p, i) => {
        const s = a[i]!.scene;
        const n = p.scene.nodes.length;
        expect(s.nodes.slice(n).every((x) => x.layerName === HEADROOM_LAYER || x.overlay)).toBe(true);
        expect({ ...s, nodes: s.nodes.slice(0, n) }).toEqual({ ...p.scene });
        expect(withoutHeadroomGroup(a[i]!.svg, ridgesOf(s).length)).toBe(p.svg);
        // Every drawn point inside a room of the storey's drawing, so inside its bounds; the page is the page.
        const rings = (resolved.levels[i]?.ir ?? resolved.ir!).elements
          .filter((e): e is RRoom => e.kind === "room")
          .map((r) => roomRing(r));
        const inRoom = (p: { x: number; y: number }) => rings.some((r) => pointInPolygon(p.x, p.y, r));
        for (const x of s.nodes.slice(n)) {
          const pts =
            x.prim.t === "line"
              ? [x.prim.a, x.prim.b]
              : x.prim.t === "text"
                ? textBox(x.prim, inkWidth(x.prim.value, x.prim.size)).rect
                : x.prim.t === "circle"
                  ? [x.prim.center]
                  : [];
          for (const q of pts) {
            // A ridge runs to the roof's outline, past the rooms and inside the drawing.
            if (!x.overlay) expect(inRoom(q)).toBe(true);
            expect(q.x >= s.bounds.minX && q.x <= s.bounds.maxX && q.y >= s.bounds.minY && q.y <= s.bounds.maxY).toBe(
              true,
            );
          }
        }
        // The budget: one stroke and at most one label per line.
        expect(labelsOf(s).length).toBeLessThanOrEqual(linesOf(s).length);
        const leaders = headroomNodes(s).filter(
          (x) => x.prim.t === "circle" || (x.prim.t === "line" && x.lineWeight === "thin"),
        );
        expect(s.nodes.length - n).toBe(linesOf(s).length + labelsOf(s).length + leaders.length + ridgesOf(s).length);
      });
    });
  }

  it("the rows draw lines somewhere: the law is not vacuous", () => {
    const drawn = headroomLawRows(ROOT).filter((row) => {
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      const r = compile(row.src, {
        ...(world ? { world } : {}),
        noCache: true,
        ...ON,
      });
      return r.errors.length === 0 && pagesOf(r).some((p) => linesOf(p.scene).length > 0);
    });
    expect(drawn.length).toBeGreaterThanOrEqual(5);
  });

  it("the Scene lint() reads from the memo is the one without the lines", () => {
    clearCache();
    // Ask the memo for the plain key first, so the compile below offers its Scene under it.
    const probe = resolvePlan(RAISED.replace('"Gable room"', '"Probe"')).ir!;
    memoScene(probe, {});
    const on = compile(GABLE, ON);
    expect(linesOf(on.scene!).length).toBe(4);
    const kept = memoScene(resolvePlan(GABLE).ir!, {});
    expect(kept.nodes.some((n) => n.layerName === HEADROOM_LAYER)).toBe(false);
    expect(kept.nodes).toEqual(compile(GABLE, { noCache: true }).scene!.nodes);
    const warm = lint(GABLE);
    clearCache();
    expect(warm).toEqual(lint(GABLE));
    clearCache();
  });

  it("the playground's cardless compile never draws them, and shares no memo entry that would", async () => {
    const { compileWithoutErrorCard } = await import("../src/compile-memo.js");
    clearCache();
    const cardless = compileWithoutErrorCard(GABLE, ON);
    expect(headroomNodes(cardless.scene!)).toEqual([]);
    expect(linesOf(compile(GABLE, ON).scene!).length).toBe(4);
    clearCache();
  });
});

suite("one measurement: the drawn lines are describe's", () => {
  const TWO = `plan "Two" {
  units mm
  level 1 "Ground" height 1900 {
    wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
    room id=hall at (-150,-150) size 5300x4800
    roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300
  }
  level 2 "Attic" slab 200 {
    wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
    room id=attic at (-150,-150) size 5300x4800
    roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300
  }
}
`;
  const key = (t: number, a: { x: number; y: number }, b: { x: number; y: number }) =>
    `${t}@${Number(a.x.toFixed(2))},${Number(a.y.toFixed(2))}-${Number(b.x.toFixed(2))},${Number(b.y.toFixed(2))}`;

  it("on every storey, each under its own cap: the ground floor capped by the storey above, the attic not", () => {
    const d = describe(TWO, { facts: ["headroom"] });
    const pages = pagesOf(compile(TWO, { ...ON, noCache: true }));
    expect(pages).toHaveLength(2);
    pages.forEach((p, i) => {
      const facts = d.levels![i]!.headroom!.rooms.flatMap((r) => r.lines ?? []);
      const drawn = linesOf(p.scene);
      const labels = labelsOf(p.scene).map((l) => l.prim.value);
      expect(drawn.map((l) => key(0, l.a, l.b).slice(2))).toEqual(facts.map((l) => key(0, l.from, l.to).slice(2)));
      for (const v of labels) expect(["1.00 m", "2.00 m"]).toContain(v);
    });
    // The ground floor's lining is capped at its 1.70 m clear height under the attic's slab, so it has the 1.00 m
    // lines alone; the attic has both. Each page draws its own storey's.
    expect(labelsOf(pages[0]!.scene).map((l) => l.prim.value)).toEqual(["1.00 m", "1.00 m"]);
    expect(labelsOf(pages[1]!.scene).map((l) => l.prim.value)).toEqual(["1.00 m", "1.00 m", "2.00 m", "2.00 m"]);
  });

  it("the gable pair: the same lines, in describe's order", () => {
    for (const src of [GABLE, RAISED]) {
      const facts = describe(src, {
        facts: ["headroom"],
      }).headroom!.rooms.flatMap((r) => r.lines ?? []);
      const drawn = linesOf(compile(src, { ...ON, noCache: true }).scene!);
      expect(drawn.map((l) => key(0, l.a, l.b))).toEqual(facts.map((l) => key(0, l.from, l.to)));
      expect(labelsOf(compile(src, ON).scene!).map((l) => l.prim.value)).toEqual(
        facts.map((l) => `${(l.threshold_mm / 1000).toFixed(2)} m`),
      );
    }
  });

  it("describe() and lint() are the same after a headroom compile as before it", () => {
    clearCache();
    const d0 = JSON.stringify(describe(GABLE, { facts: ["headroom"] }));
    const l0 = JSON.stringify(lint(GABLE));
    compile(GABLE, ON);
    expect(JSON.stringify(describe(GABLE, { facts: ["headroom"] }))).toBe(d0);
    expect(JSON.stringify(lint(GABLE))).toBe(l0);
  });
});

suite("RM-D242: a room left out is named, only with the option", () => {
  const SHELL = "  wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }\n";
  const ROOF = "  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500\n";
  const plan = (body: string) => `plan "Left out" {\n  units mm\n${body}}\n`;
  const warned = (src: string) =>
    compile(src, { ...ON, noCache: true }).diagnostics.filter((d) => d.code === "W_HEADROOM_NOT_DRAWN");

  const house = '  room id=living at (-100,-100) size 6200x4200 label "House"\n';
  const wing = '  room id=annex at (6100,-100) size 3000x4200 label "Wing"\n';

  it("names each unmeasured room beside the gable once, even before the measured room in source order", () => {
    const deck = '  room id=outside at (9100,-100) size 2000x4200 label "Shed"\n';
    const src = plan(SHELL + wing + house + deck + ROOF);
    const on = compile(src, ON);
    expect(on.errors).toEqual([]);
    const segments = (svg: string) => svgLines(svg).map((l) => l.split(" ")[0]);
    expect(segments(on.svg)).toEqual(segments(compile(GABLE, ON).svg));
    const w = warned(src);
    expect(w).toHaveLength(2);
    expect(w[0]!.message).toContain('room "Wing"');
    expect(w[0]!.message).toContain("no finished roof lining covers it");
    expect(w[0]!.message).not.toContain("annex");
    expect(w[0]!.hints![0]).toContain('omitted: "no-lining"');
    expect(w[0]!.hints![1]).toMatch(/roof.*ceiling.*unmeasured/);
    expect(w[1]!.message).toContain('room "Shed"');
    expect(w.map((d) => src.slice(d.span!.start, d.span!.end))).toEqual([wing.trim(), deck.trim()]);
    expect(on.diagnostics.filter((d) => d.code !== "W_HEADROOM_NOT_DRAWN")).toEqual(compile(src).diagnostics);
    expect(ridgesOf(on.scene!).length).toBeGreaterThan(0);
    expect(withoutHeadroomGroup(on.svg, ridgesOf(on.scene!).length)).toBe(compile(src).svg);
  });

  it("counts a lining entirely above 2 m even though neither room has a contour", () => {
    const src = plan(SHELL + house + wing + ROOF.replace("600 ceiling 500", "2400 ceiling 2200 flat 2500"));
    expect(describe(src, { facts: ["headroom"] }).headroom!.rooms).toMatchObject([
      { bands: { from_2_m2: 24 }, lines: [] },
      { omitted: "no-lining" },
    ]);
    expect(svgLines(compile(src, ON).svg)).toEqual([]);
    expect(warned(src).map((d) => d.message)).toEqual([expect.stringContaining('room "Wing"')]);
  });

  it("names Wing beside both a carried lining and a carried outer surface, even under Wing's own bare roof", () => {
    const two = (roof: string, bay = "") =>
      plan(
        `level 1 height 2400 {\n${SHELL}${house.replace("House", "Wing")}${roof}}\nlevel 2 {\n${house}${wing}${bay}}\n`,
      );
    const src = two(ROOF);
    const w = warned(src);
    expect(w).toHaveLength(1);
    expect(w[0]!.level).toBe(2);
    expect(w[0]!.message).toContain('room "Wing" on level 2');
    expect(src.slice(w[0]!.span!.start, w[0]!.span!.end)).toBe(wing.trim());
    const flat = ROOF.replace("ceiling 500", "ceiling 500 flat 2200");
    const outer = two(flat);
    expect(describe(outer, { facts: ["headroom"] }).levels![1]!.headroom!.rooms).toMatchObject([
      { unlined: true },
      { omitted: "no-lining" },
    ]);
    const bay =
      "  wall id=bay exterior thickness 200 { (6100,-100) (9100,-100) (9100,4100) (6100,4100) close }\n" +
      "  roof overhang 500 wall bay ridge y pitch 45 eaves 600\n";
    for (const attic of [outer, two(flat, bay)]) {
      expect(compile(attic, ON).diagnostics).toEqual([
        {
          severity: "warning",
          code: "W_HEADROOM_NOT_DRAWN",
          level: 2,
          message:
            'The headroom is not drawn in room "House" on level 2: the roof of a storey below covers it, but no lining of that roof rises above this floor, so only the line where the roof meets the floor can be drawn',
          hints: [
            "The room is `living`; `describe --facts headroom` reports its bands under the roof's outer surface, with `unlined: true`.",
            "Where the lining runs on up past this floor, end the lower storey's flat ceiling with `clear <mm>` on its `level` instead of the roof's `flat <mm>`.",
          ],
          span: { start: 291, end: 349 },
        },
        { ...missing('"Wing" on level 2', "annex", 352, 408), level: 2 },
      ]);
    }
  });

  it("an open-air room misses nothing", () => {
    expect(warned(plan(SHELL + house + wing.replace("Wing", "Roof terrace") + ROOF))).toEqual([]);
  });

  it.each(["Winter garden", "Upper WINTER-GARDEN 2", "冬季花园 / Winter garden", "北翼 Winter Garden 2"])(
    "checks the lining over %s and stops warning once the roof covers it",
    (label) => {
      const annex = wing.replace("Wing", label);
      const src = plan(SHELL + house + annex + ROOF);
      expect(warned(src).map((d) => d.hints?.[0])).toEqual([expect.stringContaining('omitted: "no-lining"')]);
      expect(compile(src).diagnostics).toEqual([]);
      const covered = plan(SHELL.replaceAll("6100", "9100") + house + annex + ROOF);
      expect(compile(covered, ON).diagnostics).toEqual([]);
    },
  );

  it("reads the last words of the id only without a label and keeps genuine gardens quiet", () => {
    const byId = wing.replace("annex", "winter_garden");
    expect(warned(plan(SHELL + house + byId.replace(' label "Wing"', "") + ROOF))).toHaveLength(1);
    for (const label of ["Garden", "Roof garden", "Midwinter garden", "Winter garden terrace"]) {
      expect(warned(plan(SHELL + house + byId.replace("Wing", label) + ROOF))).toEqual([]);
    }
    expect(warned(plan(SHELL + house + wing.replace('"Wing"', '"Garden" uses living') + ROOF))).toHaveLength(1);
  });

  it("leaves the existing open-air reading for floor area alone", () => {
    const src = plan(SHELL + house.replace("House", "Winter garden") + ROOF);
    expect(warned(src)).toEqual([]);
    expect(describe(src, { facts: ["woflv"] }).woflv!.rooms[0]!.withheld_by).toEqual(["open-air"]);
  });

  it("names a round winter garden beyond an unlined roof for its shape", () => {
    const tub = '  room id=tub circle at (7600,2000) radius 1000 label "Winter garden"\n';
    const src = plan(SHELL + tub + ROOF.replace(" ceiling 500", ""));
    expect(warned(src).map((d) => d.hints?.[0])).toEqual([expect.stringContaining('omitted: "curved-room"')]);
    expect(warned(src.replace("Winter garden", "Garden"))).toEqual([]);
  });

  it("a known clear height does not silence the wing, whether written, taken from the slab above, or beside a roof with no ceiling", () => {
    const attic = (src: string) => {
      expect(compile(src, ON).errors).toEqual([]);
      return warned(src).filter((d) => d.level === 2); // the attic above is named for its own reason
    };
    const bare = WING_ATTIC.replace(/\n.*wall wing ridge y.*/, "");
    const open = WING_ATTIC.replace("eaves 2550 ceiling 2100 flat 2240", "eaves 2550");
    for (const [src, clear] of [
      [bare, "2240"],
      [open, "2240"],
      [bare.replace(" clear 2240", ""), "2350"],
    ] as const) {
      expect(src).not.toBe(WING_ATTIC);
      const w = attic(src);
      expect(w.map((d) => d.message)).toEqual([expect.stringContaining('room "Bedroom" on level 2')]);
      expect(w[0]!.hints!.slice(1)).toEqual([
        "If a roof covers the room, write `ceiling <mm>` on it; if none is drawn there, declare one. Otherwise treat its headroom as unmeasured.",
        `The storey's clear height is ${clear} mm: that is the room's headroom only where the storey's flat ceiling covers it.`,
      ]);
    }
    expect(attic(WING_ATTIC)).toEqual([]);
    expect(warned(plan(SHELL + house + wing + ROOF))[0]!.hints).toHaveLength(2);
  });

  const missing = (room: string, id: string, start: number, end: number) => ({
    severity: "warning",
    code: "W_HEADROOM_NOT_DRAWN",
    message: `The headroom is not drawn in room ${room}: no finished roof lining covers it, so its headroom is unmeasured`,
    hints: [
      `The room is \`${id}\`; \`describe --facts headroom\` reports it with \`omitted: "no-lining"\`.`,
      "If a roof covers the room, write `ceiling <mm>` on it; if none is drawn there, declare one. Otherwise treat its headroom as unmeasured.",
    ],
    span: { start, end },
  });

  it("an entry canopy has a plane but no room measured under a lining, so the overlay names Hall", () => {
    const src = readFileSync(join(ROOT, "test/fixtures/roof-planes/entry-canopy.arch"), "utf8").replace(/\r\n/g, "\n");
    expect(describe(src, { facts: ["headroom"] }).headroom!.rooms).toEqual([{ id: "hall", omitted: "no-lining" }]);
    expect(compile(src, ON).errors).toEqual([]);
    expect(compile(src, ON).diagnostics).toEqual([missing('"Hall"', "hall", 406, 467)]);
    expect(compile(src).diagnostics).toEqual([]);
  });

  it("the mono-pitch polygon leaves Main unmeasured", () => {
    const src = headroomLawRows(ROOT).find((r) => r.name === "inline:polygon-rise")!.src;
    expect(compile(src, ON).diagnostics).toEqual([missing('"Main"', "main", 114, 175)]);
    expect(compile(src).diagnostics).toEqual([]);
  });

  it("three stairs: Living gains a warning beside the existing outer-surface warning one level up", () => {
    const living = missing('"Living" on level 2', "living", 194, 259);
    expect(compile(STAIRS_ATTIC, ON).diagnostics).toEqual([
      {
        ...living,
        level: 2,
        hints: [
          ...living.hints,
          "The storey's clear height is 2350 mm: that is the room's headroom only where the storey's flat ceiling covers it.",
        ],
      },
      {
        severity: "warning",
        code: "W_HEADROOM_NOT_DRAWN",
        level: 3,
        message:
          'The headroom is not drawn in room "Attic" on level 3: the roof of a storey below covers it, but no lining of that roof rises above this floor, so only the line where the roof meets the floor can be drawn',
        hints: [
          "The room is `attic`; `describe --facts headroom` reports its bands under the roof's outer surface, with `unlined: true`.",
          "That roof declares no finished lining: where one runs on up past this floor, write its `ceiling <mm>` on the roof.",
        ],
        span: { start: 750, end: 816 },
      },
    ]);
    expect(compile(STAIRS_ATTIC).diagnostics).toEqual([]);
  });

  it("names both rooms on a blank storey and only the wing once the house has a lining", () => {
    const bare = plan(SHELL + house + wing + ROOF.replace(" ceiling 500", ""));
    const lined = plan(SHELL + house + wing + ROOF);
    const rooms = (src: string) => warned(src).map((d) => src.slice(d.span!.start, d.span!.end));
    expect(rooms(bare)).toEqual([house.trim(), wing.trim()]);
    expect(rooms(lined)).toEqual([wing.trim()]);
    expect(rooms(bare.replace("Wing", "Roof terrace"))).toEqual([house.trim()]);
    expect(compile(bare).diagnostics).toEqual([]);
  });

  it("a carried plane reaches a round room but neither room has bands", () => {
    const tub = "  room id=tub circle at (3000,2000) radius 1000\n";
    const src = plan(`level 1 height 2400 {\n${SHELL}${house}${ROOF}}\nlevel 2 {\n${tub}${wing}}\n`);
    expect(compile(src, ON).diagnostics).toEqual([
      {
        ...curved("the room on the left of the plan on level 2", 282, 327),
        level: 2,
      },
      { ...missing('"Wing" on level 2', "annex", 330, 386), level: 2 },
    ]);
    expect(warned(src).map((d) => [d.level, src.slice(d.span!.start, d.span!.end), d.hints![0]])).toEqual([
      [2, tub.trim(), expect.stringContaining('omitted: "curved-room"')],
      [2, wing.trim(), expect.stringContaining('omitted: "no-lining"')],
    ]);
  });

  function curved(room: string, start: number, end: number) {
    return {
      severity: "warning",
      code: "W_HEADROOM_NOT_DRAWN",
      message: `The headroom is not drawn in ${room}: it is round or has an arc edge, which the headroom is not measured over`,
      hints: ['The room is `tub`; `describe --facts headroom` reports it with `omitted: "curved-room"`.'],
      span: { start, end },
    };
  }

  it("names a round room for its shape when no room is measured, even beyond the roof", () => {
    const tub = "  room id=tub circle at (7600,2000) radius 1000\n";
    const rooms = SHELL + house.replace("House", "Living") + tub;
    const bare = plan(rooms + ROOF.replace(" ceiling 500", ""));
    expect(compile(bare, ON).diagnostics).toEqual([
      missing('"Living"', "living", 128, 187),
      curved("the room", 190, 235),
    ]);
    expect(compile(bare).diagnostics).toEqual([]);
    expect(compile(plan(rooms + ROOF), ON).diagnostics).toEqual([]);
    // An open-air round room stays as quiet as an open-air rectangle there.
    const terrace = tub.replace("id=tub", "id=terrace").replace("radius 1000", 'radius 1000 label "Terrace"');
    expect(
      compile(plan(SHELL + house.replace("House", "Living") + terrace + ROOF.replace(" ceiling 500", "")), ON)
        .diagnostics,
    ).toEqual([missing('"Living"', "living", 128, 187)]);
  });

  it("a level height, a plain outline and a demolished roof supply no lining", () => {
    for (const roof of ["", "roof overhang 500\n", ROOF.trimEnd() + " status demolish\n"]) {
      const src = plan(`level 1 height 2600 clear 2300 {\n${SHELL}${house}${wing}${roof}}\n`);
      expect(compile(src, ON).errors).toEqual([]);
      expect(warned(src)).toEqual([]);
    }
    const invalid = plan(SHELL + house + wing + ROOF.replace("ceiling 500", "ceiling 8000"));
    expect(compile(invalid, ON).errors.length).toBeGreaterThan(0);
    expect(warned(invalid)).toEqual([]);
  });

  it("keeps the wing's name and source through a rotated and mirrored placement", () => {
    const part = plan(SHELL + house + wing + ROOF);
    const world = makeVirtualWorld({ "house.arch": part });
    const src = plan('  import "house.arch" as h\n  place h() as g at (1300,-700) rotate 90 mirror x\n');
    const w = compile(src, { ...ON, world }).diagnostics.filter((d) => d.code === "W_HEADROOM_NOT_DRAWN");
    expect(w).toHaveLength(1);
    expect(w[0]!.file).toBe("house.arch");
    expect(w[0]!.message).toContain('room "Wing"');
    expect(part.slice(w[0]!.span!.start, w[0]!.span!.end)).toBe(wing.trim());
  });

  it("a round room under the lining: one warning naming the room, the reason, its id in the hint and its span; none without the option", () => {
    const room = "  room id=tub circle at (3000,2000) radius 1000\n";
    const src = plan(SHELL + room + ROOF);
    const w = warned(src);
    expect(w).toHaveLength(1);
    expect(w[0]!.severity).toBe("warning");
    // Named as the plan names it (PS2.29: a message never quotes an id); the id and the reason ride the hint.
    expect(w[0]!.message).not.toContain("tub");
    expect(w[0]!.message).toMatch(/^The headroom is not drawn in the room\b.*: it is round/);
    expect(w[0]!.hints).toEqual([
      'The room is `tub`; `describe --facts headroom` reports it with `omitted: "curved-room"`.',
    ]);
    expect(src.slice(w[0]!.span!.start, w[0]!.span!.end)).toBe(room.trim());
    expect(compile(src, { noCache: true }).diagnostics.some((d) => d.code === "W_HEADROOM_NOT_DRAWN")).toBe(false);
    // describe() reports the same room as omitted, and neither it nor lint() learns the warning.
    expect(describe(src, { facts: ["headroom"] }).headroom!.rooms).toEqual([{ id: "tub", omitted: "curved-room" }]);
    expect(lint(src).some((d) => d.code === "W_HEADROOM_NOT_DRAWN")).toBe(false);
  });

  it("a curved wall over two rooms: one warning each, the reason named", () => {
    const src = plan(
      SHELL +
        "  wall id=p partition thickness 100 { (-50,2000) (2000,2000) arc (4000,2000) radius 1500 (6050,2000) }\n" +
        '  room id=a at (-100,-100) size 6200x2100 label "North"\n  room id=b at (-100,2000) size 6200x2100 label "South"\n' +
        ROOF,
    );
    const w = warned(src);
    expect(w.map((d) => d.message.slice(0, d.message.indexOf(":")))).toEqual([
      'The headroom is not drawn in room "North"',
      'The headroom is not drawn in room "South"',
    ]);
    for (const d of w) expect(d.message).toContain("curved wall");
    expect(w.map((d) => d.hints![0]!.slice(0, d.hints![0]!.indexOf(";")))).toEqual([
      "The room is `a`",
      "The room is `b`",
    ]);
    for (const d of w) expect(d.hints![0]).toContain('`omitted: "curved-wall"`');
  });

  it("a room placed from an imported file: its span is that file's, and the warning names the file", () => {
    const part = plan(
      SHELL +
        "  wall id=p partition thickness 100 { (-50,2000) (2000,2000) arc (4000,2000) radius 1500 (6050,2000) }\n" +
        '  room id=r at (-100,-100) size 6200x4200 label "Imported"\n' +
        ROOF,
    );
    const world = makeVirtualWorld({ "m.arch": part });
    const src = 'plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300, -700) rotate 90\n}\n';
    const w = compile(src, { ...ON, world, noCache: true }).diagnostics.filter(
      (d) => d.code === "W_HEADROOM_NOT_DRAWN",
    );
    expect(w).toHaveLength(1);
    expect(w[0]!.file).toBe("m.arch");
    expect(part.slice(w[0]!.span!.start, w[0]!.span!.end)).toBe(
      'room id=r at (-100,-100) size 6200x4200 label "Imported"',
    );
    expect(w[0]!.message).toContain('room "Imported"');
    // A room of the compiled file itself carries no `file`.
    const own = warned(plan(SHELL + "  room id=tub circle at (3000,2000) radius 1000\n" + ROOF));
    expect(own[0]!.file).toBeUndefined();
  });

  it('`label ""` draws no name, so the warning names the room as an unlabelled one', () => {
    const w = warned(plan(SHELL + '  room id=tub circle at (3000,2000) radius 1000 label ""\n' + ROOF));
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toMatch(/^The headroom is not drawn in the room\b.*: it is round/);
    expect(w[0]!.message).not.toContain('""');
  });

  it("quiet where nothing is left out: a room with no lining over it, a round room with no roof, the gable", () => {
    expect(warned(plan(SHELL + "  room id=hall at (-100,-100) size 6200x4200\n"))).toEqual([]);
    expect(warned(plan("  room id=tub circle at (3000,2000) radius 1000\n"))).toEqual([]);
    expect(warned(GABLE)).toEqual([]);
  });
});

/** Which of the six places `label` stands at beside `line` (`side,end`, as `labelPrim` takes them), or "none". */
function placeOf(scene: Scene, threshold: string, x: number): string {
  const nodes = headroomNodes(scene);
  const onIt = (n: SceneNode | undefined) =>
    n?.prim.t === "line" && Math.abs(n.prim.a.x - x) < 0.5 && Math.abs(n.prim.b.x - x) < 0.5;
  const from = nodes.findIndex(onIt);
  // A text the line runs through breaks it: its pieces follow one another, then its label.
  let at = from;
  while (onIt(nodes[at + 1])) at++;
  expect(at, `a line at x=${x}`).toBeGreaterThanOrEqual(0);
  const [first, last] = [nodes[from]!.prim, nodes[at]!.prim];
  const line = first.t === "line" && last.t === "line" ? { t: "line", a: first.a, b: last.b } : first;
  const next = nodes[at + 1]?.prim;
  if (!("a" in line) || next?.t !== "text") return "none";
  expect(next.value).toBe(threshold);
  for (const side of [1, -1])
    for (const end of [0, -1, 1]) {
      const p = labelPrim(next.value, line.a, line.b, scene.sizes, side, end);
      if (p.at.x === next.at.x && p.at.y === next.at.y) return `${side},${end}`;
    }
  return "elsewhere";
}

suite("where a label goes when its first place is blocked", () => {
  const scene = (src: string) => compile(src, { ...ON, noCache: true }).scene!;
  const edit = (...pairs: [string, string][]) =>
    pairs.reduce((s, [a, b]) => (s.includes(a) ? s.replace(a, b) : "missing"), GABLE);
  const before = (stmt: string) => edit(["  door id=entry", `${stmt}\n  door id=entry`]);

  it("unblocked, every line of the gable takes its first place: above the line as it reads, centred", () => {
    const s = scene(GABLE);
    expect([500, 5500].map((x) => placeOf(s, "1.00 m", x))).toEqual(["1,0", "1,0"]);
    expect([1500, 4500].map((x) => placeOf(s, "2.00 m", x))).toEqual(["1,0", "1,0"]);
  });

  it("by text (the room's name pinned on it): the same side, at the line's start", () => {
    const s = scene(edit(['label "Attic"', 'label "Attic" at (680,2000)']));
    expect(placeOf(s, "1.00 m", 500)).toBe("1,-1");
    expect(placeOf(s, "1.00 m", 5500)).toBe("1,0");
  });

  it("by a wall band (a partition stub beside the line): the same side, at the line's start", () => {
    const s = scene(before("  wall id=stub partition thickness 100 { (680,1700) (680,2300) }"));
    expect(placeOf(s, "1.00 m", 500)).toBe("1,-1");
  });

  it("by a furniture symbol: the same side, at the line's start", () => {
    const s = scene(before("  furniture desk at (620,1800) size 300x400 in attic"));
    expect(placeOf(s, "1.00 m", 500)).toBe("1,-1");
  });

  it("by the room's edge, with no wall there (the next room starts beside the line): the other side", () => {
    const s = scene(
      edit([
        'room id=attic at (-100,-100) size 6200x4200 label "Attic" uses bedroom',
        'room id=attic at (-100,-100) size 700x4200 label "Attic"\n  room id=rest at (600,-100) size 5500x4200 label "Rest"',
      ]),
    );
    expect(placeOf(s, "1.00 m", 500)).toBe("-1,0");
  });

  it("by another line of its height (a 2.00 m band 100 mm wide): the other side", () => {
    const s = scene(
      edit(
        ["(6100,-100) (6100,4100)", "(3200,-100) (3200,4100)"],
        ['size 6200x4200 label "Attic"', 'size 3300x4200 label "Attic" at (800,3500)'],
        ["door id=entry at (3000,4100)", "door id=entry at (1600,4100)"],
      ),
    );
    expect(placeOf(s, "2.00 m", 1500)).toBe("-1,0");
    expect(placeOf(s, "2.00 m", 1600)).toBe("1,0");
  });

  it("by another height's line (a steep slope): the other side, and none, which is said, where both sides are blocked", () => {
    const s = scene(edit(["pitch 45", "pitch 80"]));
    const xs = linesOf(s).map((l) => l.a.x);
    expect(xs).toHaveLength(4);
    // The 1.00 m lines: the 2.00 m line on one side, the wall on the other. A leader to the free floor would cross
    // the 2.00 m line, and beyond the wall is no floor, so none rather than a wrong one, and it is said.
    expect(placeOf(s, "1.00 m", xs[0]!)).toBe("none");
    expect(placeOf(s, "1.00 m", xs[1]!)).toBe("none");
    expect(
      compile(edit(["pitch 45", "pitch 80"]), { ...ON, noCache: true }).diagnostics.map((d) => [d.code, d.message]),
    ).toEqual([
      [
        "W_HEADROOM_NOT_DRAWN",
        '2 headroom lines (1.00 m) in room "Attic" are drawn without their labels: no clear place was found beside them or on a leader',
      ],
    ]);
    expect(placeOf(s, "2.00 m", xs[2]!)).toBe("1,0");
    expect(placeOf(s, "2.00 m", xs[3]!)).toBe("-1,0");
  });
});

suite("frames: a placed import under every D4 frame", () => {
  it("draws the plain plan's lines carried by the frame", () => {
    const world = makeVirtualWorld({ "m.arch": GABLE });
    const base = linesOf(compile(GABLE, { ...ON, noCache: true }).scene!);
    const key = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      [`${a.x.toFixed(2)},${a.y.toFixed(2)}`, `${b.x.toFixed(2)},${b.y.toFixed(2)}`].sort().join("-");
    for (const rotate of [0, 90, 180, 270] as const)
      for (const mirror of [undefined, "x", "y"] as const) {
        const extra = `${rotate ? ` rotate ${rotate}` : ""}${mirror ? ` mirror ${mirror}` : ""}`;
        const src = `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300, -700)${extra}\n}\n`;
        const f = makeFrame({
          origin: { x: 1300, y: -700 },
          rotate,
          ...(mirror ? { mirror } : {}),
          prefix: "g",
          component: "m",
        });
        const got = compile(src, { ...ON, world, noCache: true });
        expect(got.errors, extra).toEqual([]);
        const drawn = linesOf(got.scene!)
          .map((l) => key(l.a, l.b))
          .sort();
        expect(drawn, extra).toEqual(base.map((l) => key(tp(f, l.a), tp(f, l.b))).sort());
        expect(
          labelsOf(got.scene!)
            .map((l) => l.prim.value)
            .sort(),
          extra,
        ).toEqual(["1.00 m", "1.00 m", "2.00 m", "2.00 m"]);
      }
  });
});

suite("#1734: the ridge is drawn with them", () => {
  const ridge = (src: string, opts = {}) =>
    ridgesOf(compile(src, { ...ON, noCache: true, ...opts }).scene!).map(({ a, b }) => [a, b]);
  const ROOF = "roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500";

  const box = (scene: Scene, value: string) => {
    const p = scene.nodes.find((n) => n.prim.t === "text" && n.prim.value === value)?.prim;
    if (p?.t !== "text") throw new Error(value);
    return textBox(p, symbolExtent(p).w).box;
  };

  it("once per roof, on the roof's layer in the outline's pen, the line its two planes share from wall to wall, broken at the text; never without the option", () => {
    const scene = compile(GABLE, { ...ON, noCache: true }).scene!;
    const eaves = scene.nodes.find((n) => n.layerName === ROOF_LAYER)!;
    // The shell's inner faces are y 0 and 4000. What is left between the name and the area is shorter than a dash.
    expect(ridge(GABLE)).toEqual([
      [
        { x: 3000, y: 0 },
        { x: 3000, y: box(scene, "Attic").minY },
      ],
      [
        { x: 3000, y: box(scene, "24.0 m²").maxY },
        { x: 3000, y: 4000 },
      ],
    ]);
    for (const { node } of ridgesOf(scene))
      expect([node.layerName, node.lineType, node.lineWeight, node.paint]).toEqual([
        ROOF_LAYER,
        eaves.lineType,
        eaves.lineWeight,
        eaves.paint,
      ]);
    expect(ridgesOf(compile(GABLE, { noCache: true }).scene!)).toEqual([]);
  });

  it("with no lining, and on the `polygon` spelling; none on a mono-pitch or a roof without planes", () => {
    expect(ridge(GABLE.replace(" ceiling 500", ""))).toEqual(ridge(GABLE));
    const polygon = GABLE.replace(ROOF, "roof polygon (0,0) (6000,0) (6000,4000) (0,4000) ridge x pitch 30 eaves 2400");
    const name = box(compile(polygon).scene!, "Attic");
    expect(ridge(polygon)).toEqual([
      [
        { x: 0, y: 2000 },
        { x: name.minX, y: 2000 },
      ],
      [
        { x: name.maxX, y: 2000 },
        { x: 6000, y: 2000 },
      ],
    ]);
    expect(ridge(GABLE.replace(ROOF, "roof overhang 500 rise up pitch 20 eaves 2400"))).toEqual([]);
    expect(ridge(GABLE.replace(ROOF, "roof overhang 500"))).toEqual([]);
  });

  it("an `edges` roof keeps the lines it draws without the option, and gains none", () => {
    const src = GABLE.replace(
      ROOF,
      "roof polygon (0,0) (6000,0) (6000,4000) (0,4000) edges eave verge eave verge pitch 30 eaves 2400",
    );
    const roof = (opts: object) =>
      compile(src, { noCache: true, ...opts }).scene!.nodes.filter((n) => n.layerName === ROOF_LAYER);
    expect(roof({}).length).toBe(2);
    expect(roof(ON)).toEqual(roof({}));
  });

  it("no label stands across it: a 2.00 m line beside the ridge takes its label on the other side", () => {
    // The 2.00 m lines stand 198 mm either side of the ridge: the first place of the left one's label is clear of
    // the other line and lies across the ridge.
    const s = compile(GABLE.replace(ROOF, "roof overhang 500 ridge y pitch 20 eaves 1150 ceiling 980"), {
      ...ON,
      noCache: true,
    }).scene!;
    const twos = labelsOf(s).filter((l) => l.prim.value === "2.00 m");
    const [left, right] = twos.map((l) => textBox(l.prim, inkWidth(l.prim.value, l.prim.size)).box);
    // The room's name breaks each line, so a line may be several pieces.
    const pieces = linesOf(s).filter((l) => l.node.lineType === "hidden");
    const at = [...new Set(pieces.map((l) => l.a.x))];
    expect([twos.length, at.length]).toEqual([2, 2]);
    expect(left!.maxX).toBeLessThan(at[0]!);
    expect(right!.minX).toBeGreaterThan(at[1]!);
  });

  it("counts one unit in the drawing budget, with no headroom line or label", () => {
    const units = (src: string) => headroomLayer([{ ir: resolvePlan(src).ir! }], undefined).units;
    expect(units(GABLE.replace(" ceiling 500", ""))).toBe(1);
    expect(units(GABLE)).toBe(9);
    expect(units(GABLE.replace(ROOF, "roof overhang 500"))).toBe(0);
  });

  /** Ridges with no headroom line: a gable with no lining, along y and (the `polygon` spelling) along x. */
  const RIDGE_ONLY = [
    GABLE.replace(" ceiling 500", ""),
    GABLE.replace(ROOF, "roof polygon (0,0) (6000,0) (6000,4000) (0,4000) ridge x pitch 30 eaves 2400"),
  ].flatMap((src) => [src, PAPER(src)]);

  it("alone in the DXF: dashed LINEs on A-ROOF, numbered last; no headroom layer, entity or label, and every other record as without the option", () => {
    for (const src of RIDGE_ONLY) {
      const scene = compile(src, { ...ON, noCache: true }).scene!;
      const off = dxfRecords(toDxf(compile(src, { noCache: true }).scene!));
      const dxf = toDxf(scene);
      const on = dxfRecords(dxf);
      expect(headroomNodes(scene)).toEqual([]);
      expect(dxf).not.toContain(HEADROOM_LAYER);
      const ends = ridgesOf(scene).map(({ a, b }) => [a.x, -a.y, b.x, -b.y].map(fmt2));
      expect(ends).toHaveLength(2);
      const coords = (r: string[][]) => ["10", "20", "11", "21"].map((c) => groupAt(r, c));
      const isRidge = (r: string[][]) =>
        groupAt(r, "8") === ROOF_LAYER && ends.some((e) => coords(r).every((v, i) => v === e[i]));
      expect(off.filter(isRidge)).toEqual([]);
      const fresh = on.filter(isRidge);
      expect(fresh.map(coords)).toEqual(ends);
      const eaves = off.find((r) => groupAt(r, "0") === "LINE" && groupAt(r, "8") === ROOF_LAYER)!;
      for (const r of fresh)
        expect([groupAt(r, "0"), groupAt(r, "6"), groupAt(r, "370")]).toEqual([
          "LINE",
          groupAt(eaves, "6"),
          groupAt(eaves, "370"),
        ]);
      // The LAYER count stands too: the ridge's layer is the outline's. Only the handle seed moves, by the two lines.
      const flat = (r: string[][][]) => r.flat().map(([c, v]) => `${c}:${v}`);
      const [a, b] = [flat(on.filter((r) => !isRidge(r))), flat(off)];
      expect(a.length).toBe(b.length);
      const moved = a.flatMap((x, i) => (x === b[i] ? [] : [[b[i]!, x]]));
      expect(moved).toHaveLength(1);
      const [from, to] = moved[0]!.map((x) => parseInt(x.slice(x.indexOf(":") + 1), 16));
      expect(to).toBe(from! + 2);
      expect(fresh.map((r) => parseInt(groupAt(r, "5")!, 16))).toEqual([from, from! + 1]);
    }
  });

  it.skipIf(!HAS_PDFKIT && !process.env.CI)(
    "alone in the PDF: two dashed strokes after everything else, no text, and no other object moves",
    async () => {
      if (!HAS_PDFKIT) throw new Error("optional dep pdfkit missing in CI — the install step is broken");
      const { toPdf } = await import("../src/export/pdf.js");
      for (const src of RIDGE_ONLY) {
        const scene = compile(src, { ...ON, noCache: true }).scene!;
        const [onPdf, offPdf] = [await toPdf(scene), await toPdf(compile(src, { noCache: true }).scene!)];
        const [on, off] = [pageOps(onPdf), pageOps(offPdf)];
        expect(on.startsWith(off.slice(0, -2))).toBe(true);
        const run = on.slice(off.length - 2, -2);
        const num = (x: number) => String(Number(x.toFixed(6)));
        const strokes = ridgesOf(scene).map(({ a, b }) => `${num(a.x)} ${num(a.y)} m\n${num(b.x)} ${num(b.y)} l\n`);
        expect(strokes).toHaveLength(2);
        for (const s of strokes) expect(run).toContain(s);
        expect(run.split(" l\n").length - 1).toBe(2);
        const dash = ridgesOf(scene)[0]!.node.paint.dash!;
        expect(run.split(`[${dash.map(num).join(" ")}] 0 d\n`).length - 1).toBe(2);
        expect(run).not.toContain("BT\n");
        // No label, so no glyph joins the font subset: only the page's content stream moves.
        const [a, b] = [pdfObjects(onPdf).objs, pdfObjects(offPdf).objs];
        expect([...a.keys()]).toEqual([...b.keys()]);
        expect([...a.keys()].filter((n) => a.get(n) !== b.get(n))).toEqual([referenced(a, "/Contents")]);
      }
    },
    30_000,
  );

  it("turned and mirrored with a placed import", () => {
    const world = makeVirtualWorld({ "m.arch": GABLE });
    for (const rotate of [0, 90, 180, 270] as const)
      for (const mirror of [undefined, "x", "y"] as const) {
        const extra = `${rotate ? ` rotate ${rotate}` : ""}${mirror ? ` mirror ${mirror}` : ""}`;
        const f = makeFrame({
          origin: { x: 1300, y: -700 },
          rotate,
          ...(mirror ? { mirror } : {}),
          prefix: "g",
          component: "m",
        });
        const src = `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300, -700)${extra}\n}\n`;
        // The walls turn with the plan and the text stays upright, so each gap is read on the turned page.
        const base = compile(src, { world, noCache: true }).scene!;
        const [name, area] = [box(base, "Attic"), box(base, "24.0 m²")];
        const [a, b] = [tp(f, { x: 3000, y: 0 }), tp(f, { x: 3000, y: 4000 })];
        const at: [number, number][] = [
          [a.x, a.y],
          [b.x, b.y],
          ...(a.x === b.x
            ? ([
                [a.x, name.minY],
                [a.x, area.maxY],
              ] as [number, number][])
            : ([
                [name.minX, a.y],
                [name.maxX, a.y],
              ] as [number, number][])),
        ];
        const inOrder = (ps: [number, number][]) =>
          ps.sort((p, q) => p[0] - q[0] || p[1] - q[1]).map((p) => p.map(fmt2).join());
        const drawn = ridge(src, { world });
        expect(drawn, extra).toHaveLength(2);
        expect(inOrder(drawn.flat().map((p) => [p!.x, p!.y])), extra).toEqual(inOrder(at));
      }
  });
});

suite("the budget", () => {
  /** Strips 100 mm deep across a 6 m gable: four lines each, `n` of them. */
  const STRIPS = (n: number) => `plan "Strips" {
  units mm
  wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,${n * 100 + 100}) (-100,${n * 100 + 100}) close }
  for i in 0..${n} { room at (-100, i * 100 - 100) size 6200x100 }
  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500
}
`;

  it(`an adversarial roof × rooms plan past ${MAX_HEADROOM_LINES} lines is one E_DRAWING_LIMIT; without the overlay it draws`, () => {
    const src = STRIPS(2600);
    const facts = describe(src, { facts: ["headroom"] }).headroom!.rooms.reduce(
      (n, r) => n + (r.lines?.length ?? 0),
      0,
    );
    expect(facts).toBeGreaterThan(MAX_HEADROOM_LINES);
    const on = compile(src, { ...ON, noCache: true });
    const errs = on.diagnostics.filter((d) => d.severity === "error");
    expect(errs.map((d) => d.code)).toEqual(["E_DRAWING_LIMIT"]);
    expect(errs[0]!.message).toContain(`${facts} segments`);
    expect(errs[0]!.span).toBeDefined();
    expect(on.svg).toBe("");
    expect(compile(src, { noCache: true }).errors).toEqual([]);
  }, 30_000);

  it("the lines join the drawing budget: a plan just under it is refused with the overlay, at the overlay", () => {
    const estimate = (src: string) => {
      const r = resolvePlan(src);
      const storeys = r.levels.length > 0 ? r.levels.map((l) => l.ir) : [r.ir!];
      let n = 0;
      for (const s of storeys) {
        for (const el of drawnView(s).elements) n += drawUnits(el, BUILTIN_REGISTRY);
        n += storeyPassUnits(s, BUILTIN_REGISTRY);
      }
      return n;
    };
    const pad = (k: number, m: number) =>
      GABLE.replace(
        "  roof",
        `  for i in 0..${k} { escalator at (20000, i * 2000) size 300000x1200 dir up }\n` +
          `  for j in 0..${m} { column at (-5000, j * 400) size 100x100 }\n  roof`,
      );
    const base = estimate(pad(0, 0));
    const big = estimate(pad(1, 0)) - base;
    const small = estimate(pad(0, 1)) - base;
    // Four lines, four labels (the ridge makes it nine): eight units. Padded to within a unit of `small` short of the budget less them.
    expect(small).toBeLessThanOrEqual(8);
    const k = Math.floor((MAX_DRAW_UNITS - 8 - base) / big);
    const m = Math.ceil((MAX_DRAW_UNITS - 7 - base - k * big) / small);
    const src = pad(k, m);
    const units = estimate(src);
    expect(units).toBeLessThanOrEqual(MAX_DRAW_UNITS);
    expect(units + 8).toBeGreaterThan(MAX_DRAW_UNITS);
    const on = compile(src, { ...ON, noCache: true });
    const errs = on.diagnostics.filter((d) => d.severity === "error");
    expect(errs.map((d) => d.code)).toEqual(["E_DRAWING_LIMIT"]);
    expect(errs[0]!.message).toContain(`estimated at`);
    expect(errs[0]!.message).toContain("crossed at the overlay");
    expect(on.svg).toBe("");
  }, 30_000);

  it("within it, the same family draws every line, and a short line goes unlabelled rather than overflowing it", () => {
    const s = compile(STRIPS(20), { ...ON, noCache: true }).scene!;
    expect(linesOf(s).length).toBe(76);
    expect(labelsOf(s)).toEqual([]);
    for (const { node } of linesOf(s)) expect(node.paint.width).toBe(weightWidth("extraThin", s.sizes));
  });
});

suite("the CLI", () => {
  it("`compile --overlay headroom` draws the lines; without it the SVG has none", async () => {
    const on = await runArch(["compile", "-", "--overlay", "headroom", "-o", "-"], { input: GABLE });
    const off = await runArch(["compile", "-", "-o", "-"], { input: GABLE });
    expect(on.status).toBe(0);
    expect(svgLines(on.stdout)).toHaveLength(4);
    expect(off.stdout).not.toContain(HEADROOM_LAYER);
    const drawn = ridgesOf(compile(GABLE, ON).scene!).length;
    expect(drawn).toBeGreaterThan(0);
    expect(withoutHeadroomGroup(on.stdout, drawn)).toBe(off.stdout);
  });
});
