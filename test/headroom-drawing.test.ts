/**
 * The headroom lines on the floor plan (card RM9.74, owner ruling RM-D188): `compile(src, { overlays: ["headroom"] })`
 * and `archlang compile --overlay headroom` draw, on each storey's page, the lines `describe --facts headroom`
 * reports (`src/overlays/headroom.ts`), each labelled with its clear height.
 *
 * Held here:
 *   - the design's 6 m × 4 m renovation pair (`test/fixtures/roof-planes/gable-room.arch`, and raised 0.50 m),
 *     read back from the SVG, the DXF and the PDF, on a plan without paper and on A4 at 1:50: the 1.00 m and 2.00 m
 *     lines at 0.50/1.50 m in from each inner face before and the 2.00 m line alone at 1.00 m after, their pen, dash,
 *     layer and linetype, their labels, and their distinction from the eaves outline;
 *   - the drawing law with the option ON, over every row of the headroom byte law (`test/helpers/headroom-law.ts`:
 *     every example, the roof-plane fixtures, the lining plans): each page's Scene is the Scene without it plus
 *     headroom nodes at its end, every other Scene field equal; the SVG with the `A-CLNG-HGHT` group cut out is the
 *     SVG without it, byte for byte; the DXF's entities less those on the layer are the DXF's without it; and
 *     `describe()`/`lint()` take no such option (the Scene `lint()` reads is the one offered before the lines);
 *   - the drawn lines are describe's lines (one measurement, one storey cap), on every storey of a two-storey plan;
 *   - every drawn point inside a room of the drawing, the page size unchanged; the budget counted (one stroke and at
 *     most one label per line);
 *   - a placed import under every D4 frame: the lines carried by the frame;
 *   - the line budget refusing an adversarial roof × rooms plan with `E_DRAWING_LIMIT`, which the same plan without
 *     the overlay does not raise;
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
import { HEADROOM_LAYER, MAX_HEADROOM_LINES } from "../src/overlays/headroom.js";
import { ROOF_LAYER } from "../src/elements/roof.js";
import { memoScene } from "../src/scene-memo.js";
import { weightWidth } from "../src/scene.js";
import { fmt2 } from "../src/num-format.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { roomRing } from "../src/geometry/room-ring.js";
import { textBox } from "../src/text-layout.js";
import { inkWidth } from "../src/text-metrics.js";
import type { RRoom } from "../src/ir.js";
import { dxfDeclaredLayers, dxfEntities, dxfTableRows, groupOf } from "./helpers/dxf.js";
import { headroomLawRows } from "./helpers/headroom-law.js";
import { runArch } from "./helpers/cli.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const GABLE = readFileSync(join(ROOT, "test/fixtures/roof-planes/gable-room.arch"), "utf8").replace(/\r\n/g, "\n");
const RAISED = GABLE.replace("eaves 600 ceiling 500", "eaves 1000 ceiling 1000");
const ON = { overlays: ["headroom"] } as const;
const PAPER = (src: string) => src.replace("  units mm\n", "  units mm\n  paper A4 landscape\n  scale 1:50\n");

const pagesOf = (r: CompileResult): { svg: string; scene: Scene }[] =>
  r.pages ? r.pages.map((p) => ({ svg: p.svg, scene: p.scene })) : [{ svg: r.svg, scene: r.scene! }];
const headroomNodes = (s: Scene): SceneNode[] => s.nodes.filter((n) => n.layerName === HEADROOM_LAYER);
const linesOf = (s: Scene) =>
  headroomNodes(s).flatMap((n) => (n.prim.t === "line" ? [{ a: n.prim.a, b: n.prim.b, node: n }] : []));
const labelsOf = (s: Scene) =>
  headroomNodes(s).flatMap((n) => (n.prim.t === "text" ? [{ prim: n.prim, node: n }] : []));

/** The SVG with the headroom layer's group cut out (sliced by index: no lazy regex over compiler output). */
function withoutHeadroomGroup(svg: string): string {
  const open = `<g id="${HEADROOM_LAYER}" `;
  const at = svg.indexOf(open);
  if (at < 0) return svg;
  const end = svg.indexOf("</g>\n", at) + "</g>\n".length;
  return svg.slice(0, at) + svg.slice(end);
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

suite("the 6 m × 4 m renovation pair, read back from the SVG", () => {
  it("existing: the 1.00 m lines 0.50 m and the 2.00 m lines 1.50 m in from each inner face, each labelled", () => {
    const { svg, scene } = pagesOf(compile(GABLE, { ...ON, noCache: true }))[0]!;
    const dash = `${fmt2(scene.sizes.thin * 3)} ${fmt2(scene.sizes.thin * 3)}`;
    expect(svgLines(svg)).toEqual([
      `500,0-500,4000 dash ${dash}`,
      `5500,0-5500,4000 dash ${dash}`,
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

  it("at print scale (A4, 1:50): a 0.13 mm pen, 0.54 mm dashes and 2.5 mm text; the eaves line stays thin and long-dashed", () => {
    for (const src of [GABLE, RAISED]) {
      const { svg, scene } = pagesOf(compile(PAPER(src), { ...ON, noCache: true }))[0]!;
      const denom = scene.sheet!.denom;
      expect(denom).toBe(50);
      for (const { node } of linesOf(scene)) {
        expect(node.lineWeight).toBe("extraThin");
        expect(node.lineType).toBe("hidden");
        expect(node.paint.width! / denom).toBeCloseTo(0.13, 10);
        expect(node.paint.dash).toHaveLength(2);
        for (const d of node.paint.dash!) expect(d / denom).toBeCloseTo(0.54, 10);
      }
      for (const { prim } of labelsOf(scene)) expect(prim.size / denom).toBeCloseTo(2.5, 10);
      // The eaves outline: another pen, another dash, another layer.
      const eaves = scene.nodes.find((n) => n.layerName === ROOF_LAYER)!;
      expect([eaves.lineWeight, eaves.lineType]).toEqual(["thin", "dashed"]);
      expect(eaves.paint.dash).not.toEqual(linesOf(scene)[0]!.node.paint.dash);
      expect(eaves.paint.stroke).not.toBe(linesOf(scene)[0]!.node.paint.stroke);
      // The SVG draws what the Scene says, and the page is the page without the lines.
      expect(svgLines(svg)[0]).toContain(`dash ${0.54 * denom} ${0.54 * denom}`);
      expect(withoutHeadroomGroup(svg)).toBe(compile(PAPER(src), { noCache: true }).svg);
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
    it(`${name}: LINEs on ${HEADROOM_LAYER} in HIDDEN, y flipped, a TEXT label each; the layer declared once, HIDDEN`, () => {
      const dxf = toDxf(compile(PAPER(src), { ...ON, noCache: true }).scene!);
      const on = dxfEntities(dxf).filter((e) => e.layer === HEADROOM_LAYER);
      const lines = on.filter((e) => e.type === "LINE");
      const v = (e: (typeof on)[number], c: number) => e.body.find(([k]) => k === c)?.[1];
      expect(lines.map((e) => [v(e, 6), v(e, 10), v(e, 20), v(e, 11), v(e, 21)])).toEqual(
        xs.map((x) => ["HIDDEN", x, "0", x, "-4000"]),
      );
      expect(on.filter((e) => e.type === "TEXT").map((e) => v(e, 1))).toEqual(labels);
      const row = dxfTableRows(dxf, "LAYER").filter((r) => groupOf(r, 2) === HEADROOM_LAYER);
      expect(row).toHaveLength(1);
      expect(groupOf(row[0]!, 6)).toBe("HIDDEN");
      expect(HEADROOM_LAYER).toMatch(/^[ACL]-[A-Z]{4}(-[A-Z]{4})?$/);
    });
  }

  it("without the option the DXF declares no such layer, and with it nothing else in the DXF moves", () => {
    for (const src of [GABLE, RAISED, PAPER(GABLE)]) {
      const off = toDxf(compile(src, { noCache: true }).scene!);
      const on = toDxf(compile(src, { ...ON, noCache: true }).scene!);
      expect(dxfDeclaredLayers(off)).not.toContain(HEADROOM_LAYER);
      expect(dxfDeclaredLayers(on).filter((l) => l !== HEADROOM_LAYER)).toEqual(dxfDeclaredLayers(off));
      expect(dxfEntities(on).filter((e) => e.layer !== HEADROOM_LAYER)).toEqual(dxfEntities(off));
    }
  });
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

suite("the pair read back from the PDF", () => {
  it.skipIf(!HAS_PDFKIT && !process.env.CI)(
    "each line stroked with its dash, in plan millimetres; outside the lines and labels only the font subset's glyph numbers move",
    async () => {
      if (!HAS_PDFKIT) throw new Error("optional dep pdfkit missing in CI — the install step is broken");
      const { toPdf } = await import("../src/export/pdf.js");
      for (const [src, xs] of [
        [PAPER(GABLE), [500, 5500, 1500, 4500]],
        [PAPER(RAISED), [1000, 5000]],
      ] as const) {
        const scene = compile(src, { ...ON, noCache: true }).scene!;
        const on = pageOps(await toPdf(scene));
        const off = pageOps(await toPdf(compile(src, { noCache: true }).scene!));
        const d = scene.sizes.thin * 3;
        for (const x of xs) expect(on).toContain(`${x} 0 m\n${x} 4000 l\n`);
        expect(on.split(`[${d} ${d}] 0 d\n`).length - 1).toBe(xs.length);
        // The headroom ops are one run inserted into the stream; the rest is the stream without them, but for
        // the subset glyph numbers of text drawn after them (the new labels' characters join the subset first).
        let i = 0;
        while (i < off.length && on[i] === off[i]) i++;
        const tail = on.slice(i + on.length - off.length);
        const glyphless = (s: string) => s.replace(/\[<[0-9a-f]+> [^\]]*\] TJ/g, "TJ");
        expect(glyphless(tail)).toBe(glyphless(off.slice(i)));
        expect(on.slice(0, i)).toBe(off.slice(0, i));
      }
    },
    30_000,
  );
});

suite("the drawing law with the option on, over the headroom law's rows", () => {
  for (const row of headroomLawRows(ROOT)) {
    it(`${row.name}: only headroom nodes are added, at each page's end; the SVG less their group is the SVG without them`, () => {
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      const opts = world ? { world, noCache: true } : { noCache: true };
      const off = compile(row.src, opts);
      const on = compile(row.src, { ...opts, ...ON });
      expect(on.diagnostics).toEqual(off.diagnostics);
      if (off.errors.length > 0) return;
      const a = pagesOf(on);
      const b = pagesOf(off);
      expect(a.length).toBe(b.length);
      const resolved = resolvePlan(row.src, world ? { world } : {});
      b.forEach((p, i) => {
        const s = a[i]!.scene;
        const n = p.scene.nodes.length;
        expect(s.nodes.slice(n).every((x) => x.layerName === HEADROOM_LAYER)).toBe(true);
        expect({ ...s, nodes: s.nodes.slice(0, n) }).toEqual({ ...p.scene });
        expect(withoutHeadroomGroup(a[i]!.svg)).toBe(p.svg);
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
                : [];
          for (const q of pts) {
            expect(inRoom(q)).toBe(true);
            expect(q.x >= s.bounds.minX && q.x <= s.bounds.maxX && q.y >= s.bounds.minY && q.y <= s.bounds.maxY).toBe(
              true,
            );
          }
        }
        // The budget: one stroke and at most one label per line.
        expect(labelsOf(s).length).toBeLessThanOrEqual(linesOf(s).length);
        expect(s.nodes.length - n).toBe(linesOf(s).length + labelsOf(s).length);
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
    expect(withoutHeadroomGroup(on.stdout)).toBe(off.stdout);
  });
});
