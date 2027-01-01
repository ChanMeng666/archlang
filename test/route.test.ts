/**
 * `route [id=…] <ped|veh|fire|service> (x,y) (x,y) … [label "…"]` and `show route <kind>` (RM9.79,
 * the first slice of DS16, #1382): what `describe().routes` reports, what a shown route draws (the
 * line per kind, the arrows, the label on the longest segment and the page it grows, the legend row
 * and its `sheet text` words, the DXF layer), that a hidden one draws nothing and stays out of the
 * extent, a route inside a `level`, the parse refusals, the printer, the range check and the drawing
 * budget. The corpus law is `test/route-byte-identity.test.ts`.
 */

import { resolveAll } from "../src/resolve-full.js";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, format, lint, toDxf } from "../src/index.js";
import type { SceneNode } from "../src/scene.js";
import { drawUnits, storeyPassUnits } from "../src/draw-budget.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD } from "../src/world.js";
import { KEYWORDS, UNRESERVED_KEYWORDS } from "../src/grammar/tokens.js";
import { ROUTE_KINDS } from "../src/ast.js";
import { ROUTE_LAYERS, ROUTE_STYLES, routeSegmentNodes, swatchArrow } from "../src/elements/route.js";
import { MODEL_RANGE_MM } from "../src/num-format.js";
import { legendSwatchBox, sheetTableNodes } from "../src/sheet-table-nodes.js";
import { PLAIN_SHEET_TEXT, SHEET_WORDS } from "../src/sheet-text.js";
import { DEFAULT_THEME } from "../src/theme.js";
import { inkExtent, textBox } from "../src/text-layout.js";
import { sheetExtents } from "../src/ir/sheet.js";

/** The reporter's trench (#1382), on a site with the garage it leaves and the house it reaches. */
const TRENCH = `route id=trench service (60900,9000) (60900,13500) (57400,13500) (57400,15230) label "Water, sewage, power, Ethernet (planned)"`;
const SITE = `  paper A3 landscape
  scale 1:200
  wall id=house exterior thickness 300 { (54000,15230) (62000,15230) (62000,21000) (54000,21000) close }
  room id=living at (54000,15230) size 8000x5770 label "House"
  door id=front on house at 2000 width 1000
  wall id=garage exterior thickness 240 { (58000,3000) (64000,3000) (64000,9000) (58000,9000) close }
  room id=garage_r at (58000,3000) size 6000x6000 label "Garage"
  door id=gd on garage at 3000 width 900`;
const plan = (body: string, head = SITE): string => `plan "P" {\n  units mm\n${head}\n${body}\n}\n`;

/** A plan with one route of every kind, two of its segments tied for the longest. */
const KINDS = plan(
  `  route id=walk ped (-1500,6500) (-1500,-1500) (6500,-1500) label "Path to door"
  route id=drive veh (12000,8000) (12000,-3000) label "Drive"
  route id=lane fire (-3000,9000) (11000,9000) label "Fire lane"
  route id=pipe service (8000,3000) (11000,3000)`,
  `  paper A3 landscape
  scale 1:200
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=hall at (0,0) size 8000x6000 label "Hall"
  door id=front on shell at 4000 width 900`,
);
const showing = (src: string, ...kinds: string[]): string =>
  src.replace(/\n}\n$/, `\n${kinds.map((k) => `  show route ${k}\n`).join("")}}\n`);

const errorsOf = (src: string): string[] =>
  compile(src, { noCache: true })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code ?? "");
const sceneOf = (src: string) => compile(src, { noCache: true }).scene!;
const onLayer = (nodes: readonly SceneNode[], layer: string): SceneNode[] => nodes.filter((n) => n.layerName === layer);

suite("describe().routes: every route, shown or not", () => {
  it("the reporter's trench is 9730 mm, with its kind, label and points as written", () => {
    const d = describe(plan(`  ${TRENCH}`));
    expect(d.routes).toEqual([
      {
        id: "trench",
        kind: "service",
        label: "Water, sewage, power, Ethernet (planned)",
        points: [
          { x: 60900, y: 9000 },
          { x: 60900, y: 13500 },
          { x: 57400, y: 13500 },
          { x: 57400, y: 15230 },
        ],
        length_mm: 9730,
      },
    ]);
  });

  it("is absent from a plan that writes no route", () => {
    expect(Object.keys(describe(plan("")))).not.toContain("routes");
  });

  it("lists every kind, the label only when written; `show` changes neither describe() nor lint()", () => {
    const hidden = describe(KINDS);
    expect(hidden.routes?.map((r) => [r.id, r.kind, r.label ?? null, r.length_mm])).toEqual([
      ["walk", "ped", "Path to door", 16000],
      ["drive", "veh", "Drive", 11000],
      ["lane", "fire", "Fire lane", 14000],
      ["pipe", "service", null, 3000],
    ]);
    // The `show` lines come after every route, so every span before them is unchanged.
    const shown = showing(KINDS, ...ROUTE_KINDS);
    expect(errorsOf(shown)).toEqual([]);
    expect(describe(shown)).toEqual(hidden);
    expect(lint(shown)).toEqual(lint(KINDS));
  });

  it("points are taken as written, never grid-snapped", () => {
    const d = describe(plan(`  route id=r ped (10,10) (1013,10)`, `  grid 100`));
    expect(d.routes?.[0]?.points).toEqual([
      { x: 10, y: 10 },
      { x: 1013, y: 10 },
    ]);
    expect(d.routes?.[0]?.length_mm).toBe(1003);
  });
});

suite("a hidden route draws nothing and leaves the page alone", () => {
  it("the drawing of a plan with a hidden route is the drawing without it", () => {
    // No paper: the page is sized from the drawing's extent, so a route in that extent would move it.
    const bare = plan('  room id=a at (0,0) size 4000x3000 label "A"', "");
    const withRoute = bare.replace(/\n}\n$/, "\n  route id=far fire (-90000,-90000) (90000,90000)\n}\n");
    expect(errorsOf(withRoute)).toEqual([]);
    expect(compile(withRoute, { noCache: true }).svg).toBe(compile(bare, { noCache: true }).svg);
    // Shown, it grows the page.
    expect(compile(showing(withRoute, "fire"), { noCache: true }).svg).not.toBe(compile(bare, { noCache: true }).svg);
  });

  it("no route layer and no legend row for a kind the plan does not show", () => {
    const src = showing(KINDS.replace(/\n}\n$/, "\n  legend\n}\n"), "ped");
    const s = sceneOf(src);
    expect(ROUTE_LAYERS.filter((l) => onLayer(s.nodes, l).length > 0)).toEqual(["L-SITE-PEDS"]);
    const dxf = toDxf(s);
    expect(dxf).toContain("L-SITE-PEDS");
    for (const l of ["L-SITE-VEHS", "L-SITE-FIRE", "L-SITE-SERV"]) expect(dxf).not.toContain(l);
    const texts = s.nodes.flatMap((n) => (n.prim.t === "text" ? [n.prim.value] : []));
    expect(texts).toContain("pedestrian route");
    expect(texts).not.toContain("vehicle route");
  });
});

suite("a shown route draws by its kind", () => {
  it("service: a dashed line per segment, no arrows, the label on the longest segment", () => {
    const s = sceneOf(showing(plan(`  ${TRENCH}`), "service"));
    const nodes = onLayer(s.nodes, "L-SITE-SERV");
    const lines = nodes.filter((n) => n.prim.t === "line");
    expect(lines.map((n) => n.prim)).toEqual([
      { t: "line", a: { x: 60900, y: 9000 }, b: { x: 60900, y: 13500 } },
      { t: "line", a: { x: 60900, y: 13500 }, b: { x: 57400, y: 13500 } },
      { t: "line", a: { x: 57400, y: 13500 }, b: { x: 57400, y: 15230 } },
    ]);
    for (const n of lines) {
      expect(n.lineType).toBe("dashed");
      expect(n.paint.dash).toBeDefined();
    }
    const label = nodes.find((n) => n.prim.t === "text")!;
    expect(label.prim).toMatchObject({ value: "Water, sewage, power, Ethernet (planned)", rotate: 90 });
    // Beside the middle of the 4500 mm first segment, not on it.
    const at = (label.prim as { at: { x: number; y: number } }).at;
    expect(at.y).toBe(11250);
    expect(at.x).toBeGreaterThan(60900);
  });

  it("ped, veh, fire: a solid line in the kind's pen and an arrowhead along each segment", () => {
    const s = sceneOf(showing(KINDS, "ped", "veh", "fire"));
    for (const [layer, segments] of [
      ["L-SITE-PEDS", 2],
      ["L-SITE-VEHS", 1],
      ["L-SITE-FIRE", 1],
    ] as const) {
      const lines = onLayer(s.nodes, layer).filter((n) => n.prim.t === "line");
      // Each segment: its line and the arrowhead's two strokes, none dashed.
      expect(lines).toHaveLength(segments * 3);
      for (const n of lines) expect(n.lineType).toBeUndefined();
    }
    expect(onLayer(s.nodes, "L-SITE-VEHS")[0]!.lineWeight).toBe("medium");
    expect(onLayer(s.nodes, "L-SITE-FIRE")[0]!.lineWeight).toBe("heavy");
    // The veh arrowhead points the way the points run: (12000,8000) → (12000,-3000), up the page.
    const veh = onLayer(s.nodes, "L-SITE-VEHS").filter((n) => n.prim.t === "line");
    const tip = (veh[1]!.prim as { a: { y: number } }).a;
    const wing = (veh[1]!.prim as { b: { y: number } }).b;
    expect(tip.y).toBeLessThan(wing.y);
  });

  it("the label takes the FIRST of two equal longest segments", () => {
    const s = sceneOf(showing(KINDS, "ped"));
    const label = onLayer(s.nodes, "L-SITE-PEDS").find((n) => n.prim.t === "text")!.prim as {
      at: { x: number; y: number };
      rotate?: number;
    };
    // walk: (-1500,6500)→(-1500,-1500) and (-1500,-1500)→(6500,-1500), both 8000 mm: the vertical one.
    expect(label.at.y).toBe(2500);
    expect(label.at.x).toBeLessThan(-1500);
    expect(label.rotate).toBe(-90);
  });

  it("the LEGEND has one row per kind shown, in kind order, each with its swatch", () => {
    const src = showing(KINDS.replace(/\n}\n$/, "\n  legend\n}\n"), "fire", "ped", "veh", "ped");
    const texts = sceneOf(src).nodes.flatMap((n) => (n.prim.t === "text" ? [n.prim.value] : []));
    expect(texts.filter((t) => t.endsWith(" route"))).toEqual([
      "pedestrian route",
      "vehicle route",
      "fire access route",
    ]);
  });

  it("each LEGEND swatch is its kind's line: an arrowhead sized to the swatch, `service` dashed and bare", () => {
    const src = showing(KINDS.replace(/\n}\n$/, "\n  legend\n}\n"), "ped", "service");
    const s = sceneOf(src);
    const legend = s.chrome!.tables!.legend!;
    // The shell's `poche` row first, then the two route rows.
    expect(legend.entries.map((e) => e.key)).toEqual(["poche", "route_ped", "route_service"]);
    const inSwatch = (x: number) => x >= legend.x0 && x <= legend.x0 + legend.swatchW;
    const swatch = sheetTableNodes(s.chrome!.tables!, DEFAULT_THEME, s.sizes, PLAIN_SHEET_TEXT, {
      room: DEFAULT_THEME,
      outdoor: DEFAULT_THEME,
      furniture: DEFAULT_THEME,
    }).filter((n) => n.prim.t === "line" && n.lineWeight !== undefined && inSwatch(n.prim.a.x) && inSwatch(n.prim.b.x));
    const lines = swatch.map((n) => n.prim as { a: { y: number }; b: { y: number } });
    // ped: its line and the arrowhead's two (slanted) strokes; service: one dashed line.
    expect(swatch).toHaveLength(4);
    expect(lines.filter((l) => l.a.y !== l.b.y)).toHaveLength(2);
    expect(swatch.filter((n) => n.lineType === "dashed")).toHaveLength(1);
  });

  it("each arrowed kind's LEGEND swatch draws both arrowhead wings, inside the swatch box, on every sheet", () => {
    const arrowed = ROUTE_KINDS.filter((k) => ROUTE_STYLES[k].arrows);
    expect(arrowed).toEqual(["ped", "veh", "fire"]);
    // A fixed sheet at two scales, and no paper (the sizes then follow the drawing's extent).
    for (const head of ["  paper A3 landscape\n  scale 1:200", "  paper A4 portrait\n  scale 1:50", ""]) {
      const src = KINDS.replace("  paper A3 landscape\n  scale 1:200\n", head ? `${head}\n` : "");
      const s = sceneOf(showing(src.replace(/\n}\n$/, "\n  legend\n}\n"), ...ROUTE_KINDS));
      const legend = s.chrome!.tables!.legend!;
      const nodes = sheetTableNodes(s.chrome!.tables!, DEFAULT_THEME, s.sizes, PLAIN_SHEET_TEXT, {
        room: DEFAULT_THEME,
        outdoor: DEFAULT_THEME,
        furniture: DEFAULT_THEME,
      });
      const inBox = (p: { x: number; y: number }, b: { x: number; y: number; w: number; h: number }) =>
        p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
      let rows = 0;
      legend.entries.forEach((e, i) => {
        if (e.kind !== "route" || !ROUTE_STYLES[e.routeKind!].arrows) return;
        rows++;
        const box = legendSwatchBox(legend, i);
        const row = { x: legend.x0, y: legend.y0 + legend.rowH * (1 + i), w: legend.w, h: legend.rowH };
        // A wing is a slanted stroke in a route pen; this row's are the ones that start in its band.
        const wings = nodes
          .filter((n) => n.lineWeight === ROUTE_STYLES[e.routeKind!].weight && n.prim.t === "line")
          .map((n) => n.prim as { a: { x: number; y: number }; b: { x: number; y: number } })
          .filter((l) => l.a.x !== l.b.x && l.a.y !== l.b.y && inBox(l.a, row));
        expect(wings, `${head || "no paper"}: ${e.routeKind}`).toHaveLength(2);
        for (const l of wings) {
          expect(inBox(l.a, box), `${head || "no paper"}: ${e.routeKind} tip in its swatch`).toBe(true);
          expect(inBox(l.b, box), `${head || "no paper"}: ${e.routeKind} wing end in its swatch`).toBe(true);
        }
      });
      expect(rows).toBe(arrowed.length);
    }
  });

  it("each cap of `swatchArrow` binds alone, and the wings it sizes stay in a swatch of that size", () => {
    const base = sceneOf(showing(KINDS, "ped")).sizes;
    // [dimFont, swatch w, swatch h, the cap that binds, the arrow it gives]
    for (const [font, w, h, cap, arrow] of [
      [100, 1000, 1000, "font", 100],
      [1000, 400, 1000, "width", 200],
      [1000, 1000, 150, "height", 150],
    ] as const) {
      const sizes = { ...base, dimFont: font };
      expect(swatchArrow(sizes, w, h), cap).toBe(arrow);
      for (const k of ROUTE_KINDS.filter((kind) => ROUTE_STYLES[kind].arrows)) {
        const lines = routeSegmentNodes(k, { x: 0, y: h / 2 }, { x: w, y: h / 2 }, DEFAULT_THEME, sizes, arrow).map(
          (n) => n.prim as { a: { x: number; y: number }; b: { x: number; y: number } },
        );
        // The line and both wings, every end inside the w × h swatch.
        expect(lines, `${cap}: ${k}`).toHaveLength(3);
        for (const p of lines.flatMap((l) => [l.a, l.b])) {
          expect(p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h, `${cap}: ${k} (${p.x}, ${p.y})`).toBe(true);
        }
      }
    }
  });

  it("the legend rows are `sheet text` words: the English by default, the plan's when written", () => {
    expect([SHEET_WORDS.route_ped, SHEET_WORDS.route_veh, SHEET_WORDS.route_fire, SHEET_WORDS.route_service]).toEqual([
      "pedestrian route",
      "vehicle route",
      "fire access route",
      "service route",
    ]);
    const src = showing(
      KINDS.replace(/\n}\n$/, '\n  legend\n  sheet text { route_ped "Fußweg" route_service "Leitungsgraben" }\n}\n'),
      "ped",
      "service",
    );
    expect(errorsOf(src)).toEqual([]);
    const rows = sceneOf(src).chrome!.tables!.legend!.entries.filter((e) => e.kind === "route");
    expect(rows.map((e) => e.name)).toEqual(["Fußweg", "Leitungsgraben"]);
  });

  it("a label longer than its segment grows the page to hold its ink; hidden, it adds nothing", () => {
    const body = `  room id=a at (0,0) size 4000x3000
  route id=r ped (4000,-100) (4600,-100) label "A very long label for a very short segment of route"`;
    const src = plan(body, "");
    const right = (svg: string): number => {
      const [x, , w] = svg
        .match(/viewBox="([^"]+)"/)![1]!
        .split(" ")
        .map(Number);
      return x! + w!;
    };
    const shown = compile(showing(src, "ped"), { noCache: true });
    const label = onLayer(shown.scene!.nodes, "L-SITE-PEDS").find((n) => n.prim.t === "text")!;
    expect(label.marginInk).toBe(true);
    const ink = textBox(label.prim as Extract<SceneNode["prim"], { t: "text" }>, inkExtent(label.prim as never).w).box;
    // The route's points end at x = 4600; the label's ink runs well past them, and the page holds it.
    expect(ink.maxX).toBeGreaterThan(5000);
    expect(right(shown.svg)).toBeGreaterThan(ink.maxX);
    // Hidden, the page is the page without the route.
    const bare = plan("  room id=a at (0,0) size 4000x3000", "");
    expect(compile(src, { noCache: true }).svg).toBe(compile(bare, { noCache: true }).svg);
  });

  it("the sheet fit measures the label's ink as the page does, only when shown", () => {
    const body = `  room id=a at (0,0) size 4000x3000
  route id=r ped (4000,-100) (4600,-100) label "A very long label for a very short segment of route"`;
    for (const [src, shown] of [
      [plan(body, ""), false],
      [showing(plan(body, ""), "ped"), true],
    ] as const) {
      const ir = (() => {
        const { plan: ast } = parse(src, BUILTIN_REGISTRY);
        return resolveAll(link(ast!, NULL_WORLD, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, NULL_WORLD).ir;
      })();
      const fit = sheetExtents(ir.elements, ir.walls, undefined, BUILTIN_REGISTRY, undefined, undefined, undefined);
      const drawn = fit.drawn(100);
      if (shown) expect(drawn.ink.right).toBeGreaterThan(0);
      else expect(drawn.ink.right).toBe(0);
    }
  });

  it("DXF: one layer per kind shown, `service` on the DASHED linetype", () => {
    const dxf = toDxf(sceneOf(showing(KINDS, ...ROUTE_KINDS)));
    for (const k of ROUTE_KINDS) expect(dxf).toContain(`\n2\n${ROUTE_STYLES[k].layer}\n`);
    const row = dxf.slice(dxf.indexOf("\n2\nL-SITE-SERV\n"), dxf.indexOf("\n2\nL-SITE-SERV\n") + 60);
    expect(row).toContain("\n6\nDASHED\n");
    const ped = dxf.slice(dxf.indexOf("\n2\nL-SITE-PEDS\n"), dxf.indexOf("\n2\nL-SITE-PEDS\n") + 60);
    expect(ped).toContain("\n6\nCONTINUOUS\n");
  });

  it("showing a route inside the extent moves nothing else on the sheet", () => {
    const hidden = sceneOf(KINDS.replace(/route id=(drive|lane|pipe)[^\n]*\n/g, ""));
    const shown = sceneOf(showing(KINDS.replace(/route id=(drive|lane|pipe)[^\n]*\n/g, ""), "ped"));
    const others = (nodes: readonly SceneNode[]) =>
      nodes.filter((n) => !(n.layerName !== undefined && ROUTE_LAYERS.includes(n.layerName)));
    expect(others(shown.nodes)).toEqual(others(hidden.nodes));
  });
});

suite("the drawing budget and the modelling range", () => {
  function storeys(src: string) {
    const { plan: ast } = parse(src, BUILTIN_REGISTRY);
    const linked = link(ast!, NULL_WORLD, BUILTIN_REGISTRY);
    const res = resolveAll(linked.plan, BUILTIN_REGISTRY, NULL_WORLD);
    return res.levels.length > 0 ? res.levels.map((l) => l.ir) : [res.ir];
  }

  it("drawCost bounds what each route draws: nothing when hidden", () => {
    for (const src of [KINDS, showing(KINDS, ...ROUTE_KINDS), showing(plan(`  ${TRENCH}`), "service")]) {
      const nodes = sceneOf(src).nodes;
      for (const el of storeys(src)[0]!.elements) {
        if (el.kind !== "route") continue;
        const def = BUILTIN_REGISTRY.byKind.get("route")!;
        const drawn = onLayer(nodes, ROUTE_STYLES[(el as { routeKind: "ped" }).routeKind].layer).length;
        const units = drawUnits(el, BUILTIN_REGISTRY) - def.bounds(el).length;
        if ((el as { _shown?: true })._shown) expect(units).toBeGreaterThanOrEqual(drawn);
        else expect([units, def.bounds(el).length]).toEqual([0, 0]);
      }
    }
  });

  it("the whole sheet, legend rows included, stays within its estimate", () => {
    const src = showing(KINDS.replace(/\n}\n$/, "\n  legend\n}\n"), ...ROUTE_KINDS);
    const s = storeys(src)[0]!;
    let estimate = storeyPassUnits(s, BUILTIN_REGISTRY);
    for (const el of s.elements) estimate += drawUnits(el, BUILTIN_REGISTRY);
    expect(estimate).toBeGreaterThanOrEqual(sceneOf(src).nodes.length);
  });

  it("a point past the modelling range is E_OUT_OF_RANGE, in one wording shown or hidden", () => {
    const far = plan(`  route id=r veh (0,0) (${MODEL_RANGE_MM * 2},0)`, "");
    const hidden = compile(far, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
    const shown = compile(showing(far, "veh"), { noCache: true }).diagnostics.filter((d) => d.severity === "error");
    expect(hidden.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
    expect(shown.map((d) => [d.code, d.message])).toEqual(hidden.map((d) => [d.code, d.message]));
  });

  it("a non-finite point is E_NON_FINITE, in one wording shown or hidden", () => {
    const big = Array.from({ length: 36 }, () => "b").join(" * ");
    const inf = plan(`  let b = 1000000000\n  route id=r veh (0,0) (${big},0)`, "");
    const hidden = compile(inf, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
    const shown = compile(showing(inf, "veh"), { noCache: true }).diagnostics.filter((d) => d.severity === "error");
    expect(hidden.map((d) => d.code)).toEqual(["E_NON_FINITE"]);
    expect(shown.map((d) => [d.code, d.message])).toEqual(hidden.map((d) => [d.code, d.message]));
  });
});

suite("a zero-length segment or route is W_ROUTE_ZERO_LENGTH, shown or hidden", () => {
  const warningsOf = (src: string) =>
    compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "W_ROUTE_ZERO_LENGTH");

  it("a repeated point: one warning per zero-length segment, on the point that repeats", () => {
    const line = "  route id=r ped (0,0) (1000,0) (1000, 0) (1000,2000) (1000,2000)";
    const src = plan(line, "");
    const w = warningsOf(src);
    expect(w.map((d) => [d.severity, d.message])).toEqual([
      ["warning", 'Route "r" repeats the point (1000, 0): its points 2 and 3 coincide, a segment of zero length'],
      ["warning", 'Route "r" repeats the point (1000, 2000): its points 4 and 5 coincide, a segment of zero length'],
    ]);
    const at = (text: string, from = 0) => ({
      start: src.indexOf(text, from),
      end: src.indexOf(text, from) + text.length,
    });
    expect(w.map((d) => d.span)).toEqual([at("(1000, 0)"), at("(1000,2000)", src.indexOf("(1000,2000)") + 1)]);
    // Still a route: its length is the polyline's.
    expect(describe(src).routes?.[0]?.length_mm).toBe(3000);
  });

  it("a route of zero length: one warning on the whole statement, not one per point", () => {
    for (const line of ["  route id=r veh (500,500) (500,500)", "  route id=r veh (500,500) (500,500) (500,500)"]) {
      const src = plan(line, "");
      const w = warningsOf(src);
      expect(w.map((d) => d.message)).toEqual([
        'Route "r" has zero length: every one of its points is (500, 500), so it has no line to draw',
      ]);
      expect(w[0]!.span).toEqual({
        start: src.indexOf("route id=r"),
        end: src.indexOf("route id=r") + line.length - 2,
      });
      expect(describe(src).routes?.[0]?.length_mm).toBe(0);
    }
  });

  it("is reported whether or not the kind is shown, and `show` changes neither describe() nor lint()", () => {
    const src = plan(`  ${TRENCH}\n  route id=z fire (0,0) (0,0) (0,4000)`);
    for (const kinds of [["fire"], ["service", "fire"], ROUTE_KINDS]) {
      const shown = showing(src, ...kinds);
      expect(warningsOf(shown)).toEqual(warningsOf(src));
      expect(lint(shown)).toEqual(lint(src));
      expect(describe(shown)).toEqual(describe(src));
    }
    expect(warningsOf(src)).toHaveLength(1);
  });

  it("a route with no repeated point has none, and neither does a non-finite one (E_NON_FINITE says it)", () => {
    expect(warningsOf(plan(`  ${TRENCH}`))).toEqual([]);
    expect(warningsOf(KINDS)).toEqual([]);
    const big = Array.from({ length: 36 }, () => "b").join(" * ");
    expect(warningsOf(plan(`  let b = 1000000000\n  route id=r veh (${big},0) (${big},0)`, ""))).toEqual([]);
  });

  it("a placed component's route: one warning per placement, at the body's point, stamped with its instance", () => {
    const src = plan(
      `  component path() { route id=p ped (0,0) (1000,0) (1000,0) }
  place path() as a at (5000,2000) rotate 90
  place path() as b at (9000,2000)`,
      "",
    );
    const third = src.indexOf("(1000,0)", src.indexOf("(1000,0)") + 1);
    const span = { start: third, end: third + "(1000,0)".length };
    // The point as the body writes it: the instance frame is applied after resolve.
    const message = 'Route "p" repeats the point (1000, 0): its points 2 and 3 coincide, a segment of zero length';
    expect(warningsOf(src).map((d) => [d.instance, d.component, d.span, d.message])).toEqual([
      ["a", "path", span, message],
      ["b", "path", span, message],
    ]);
  });
});

suite("parsing, the words, the printer", () => {
  it("`route`, `show` and the kinds stay free as names", () => {
    const src = plan(
      `  let route = 1000
  let show = 2000
  let service = 3000
  room id=route at (0,0) size 4000x3000 label "R"
  room id=fire at (show + service, 0) size 3000x3000 label "F"`,
      "",
    );
    expect(errorsOf(src)).toEqual([]);
    for (const w of ["route", "show", ...ROUTE_KINDS]) {
      expect((Object.values(KEYWORDS).flat() as string[]).includes(w), w).toBe(true);
      expect(UNRESERVED_KEYWORDS).toContain(w);
    }
  });

  it("refuses an unknown kind, a single point, an unknown shown kind and `show route` in a block", () => {
    expect(errorsOf(plan("  route id=r pedestrian (0,0) (1000,0)", ""))).toEqual(["E_PARSE"]);
    expect(errorsOf(plan("  route ped (0,0)", ""))).toEqual(["E_PARSE"]);
    const unknown = compile(plan("  show route servic", ""), { noCache: true }).diagnostics.filter(
      (d) => d.severity === "error",
    );
    expect(unknown.map((d) => d.code)).toEqual(["E_PARSE"]);
    expect(unknown[0]!.message).toContain('did you mean "service"');
    const inLevel = plan('  level 1 {\n    room id=a at (0,0) size 4000x3000 label "A"\n    show route ped\n  }', "");
    const d = compile(inLevel, { noCache: true }).diagnostics.filter((x) => x.severity === "error");
    expect(d.map((x) => x.code)).toEqual(["E_PARSE"]);
    expect(d[0]!.message).toContain("plan-level");
  });

  it("formats to a fixed point that keeps every route and every shown kind", () => {
    const src = showing(plan(`  ${TRENCH}\n  route ped (0,0) (100,0)`), "service", "ped");
    const once = format(src);
    expect(once).toContain(
      'route id=trench service (60900, 9000) (60900, 13500) (57400, 13500) (57400, 15230) label "Water, sewage, power, Ethernet (planned)"\n',
    );
    expect(once).toContain("route ped (0, 0) (100, 0)\n");
    expect(once).toContain("show route service\n");
    expect(once).toContain("show route ped\n");
    expect(format(once)).toBe(once);
    expect(describe(once).routes).toEqual(describe(src).routes);
  });

  it("a route inside a `level` is drawn on that storey by the plan-level `show route`", () => {
    const src = plan(
      `  level 1 {
    room id=a at (0,0) size 4000x3000 label "A"
    route id=w ped (0,-1000) (4000,-1000) label "Walk"
  }
  level 2 {
    room id=b at (0,0) size 4000x3000 label "B"
  }`,
      "",
    );
    const shown = showing(src, "ped");
    expect(errorsOf(shown)).toEqual([]);
    const pages = compile(shown, { noCache: true }).pages!;
    expect(onLayer(pages[0]!.scene.nodes, "L-SITE-PEDS").length).toBe(4);
    expect(onLayer(pages[1]!.scene.nodes, "L-SITE-PEDS")).toEqual([]);
    const hiddenPages = compile(src, { noCache: true }).pages!;
    expect(onLayer(hiddenPages[0]!.scene.nodes, "L-SITE-PEDS")).toEqual([]);
    const d = describe(shown);
    expect(d.levels?.[0]?.routes?.map((r) => [r.id, r.length_mm])).toEqual([["w", 4000]]);
    expect(d).toEqual(describe(src));
    expect(lint(shown)).toEqual(lint(src));
  });

  it("a route in a placed component is carried into plan coordinates", () => {
    const src = plan(
      `  component path() { route id=p ped (0,0) (1000,0) }
  place path() as a at (5000,2000) rotate 90`,
      "",
    );
    expect(errorsOf(src)).toEqual([]);
    const r = describe(src).routes?.[0];
    expect(r?.id).toBe("a.p");
    expect(r?.length_mm).toBe(1000);
  });
});
