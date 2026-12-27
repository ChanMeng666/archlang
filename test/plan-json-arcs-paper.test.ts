/** Cases: writes the arc on the point it arrives at, and the paper beside the scale; comes back byte for byte, `bbox_outer` and `sheet` included; does the same thr… */

import Ajv2020 from "ajv/dist/2020.js";
import { exampleNames } from "./helpers/corpus.js";
import { readFileSync } from "node:fs";
import { describe as group, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  lint,
  PLAN_JSON_SCHEMA,
  planFromJson,
  planJsonToArch,
  planToJson,
  type PlanJson,
} from "../src/index.js";
import { type Args, makeNodeWorld, sourceFromJson } from "../src/cli/io.js";
import { renderArtifact } from "../src/cli/serialize.js";
import { flattened } from "./helpers/plan-json-flat.js";

/**
 * Issue #366's second half: a wall's `arc` and the plan's `paper` travel through Plan JSON, so the
 * issue's plan comes back byte for byte. The arc is a member of the point it arrives at, as the
 * `.arch` clause is; the paper a member beside `scale`. A plan with neither writes what it always
 * wrote, and an old document still loads.
 */

const ARGS: Args = { _: [] };

/** The reproduction in the issue, verbatim. */
const ISSUE_PLAN = `plan "arc round trip" {
  units mm
  paper A4 landscape
  scale 1:50
  wall id=w exterior thickness 300 { (0,0) (6000,0) (6000,4000) arc (0,4000) radius 4000 cw (0,0) close }
}
`;

const plan = (body: string): string => `plan "p" {\n  units mm\n  ${body}\n}\n`;

/** The source's drawing and facts against the same plan once through the document. */
function roundTrip(source: string): { doc: PlanJson; back: string } {
  const { json, dropped } = planToJson(source);
  expect(dropped).toBeUndefined();
  const { source: back, diagnostics } = planJsonToArch(json);
  expect(diagnostics).toEqual([]);
  expect(back).toBeDefined();
  expect(compile(back!, { noCache: true }).svg).toBe(compile(source, { noCache: true }).svg);
  const facts = (s: string): object => {
    const { freedom: _f, diagnostics: _d, ...rest } = describePlan(s) as unknown as Record<string, unknown>;
    return rest;
  };
  expect(facts(back!)).toEqual(facts(source));
  expect(lint(back!).map((d) => d.code)).toEqual(lint(source).map((d) => d.code));
  return { doc: json!, back: back! };
}

/**
 * The drawing of a flattened `place` row, re-solved from the document. A dotted id does not parse,
 * so the row goes back under a plain one, without its `instance` record: the arc is what is under test.
 * The document as exported, which carries the `place` (RM3.1), draws the same.
 */
function rowDraws(source: string): string {
  const exported = planToJson(source).json!;
  expect(compile(planJsonToArch(exported).source!, { noCache: true }).svg).toBe(compile(source, { noCache: true }).svg);
  const doc = flattened(exported);
  const walls = doc.walls.map((w) => ({ ...w, id: "row" }));
  return compile(planJsonToArch({ ...doc, walls }).source!, { noCache: true }).svg;
}

group("the issue's plan", () => {
  it("writes the arc on the point it arrives at, and the paper beside the scale", () => {
    const { json, dropped } = planToJson(ISSUE_PLAN);
    expect(dropped).toBeUndefined();
    expect(json?.paper).toEqual({ size: "A4", orientation: "landscape" });
    expect(json?.scale).toBe("1:50");
    expect(json?.walls[0]?.points).toEqual([
      { x: 0, y: 0 },
      { x: 6000, y: 0 },
      { x: 6000, y: 4000 },
      { x: 0, y: 4000, arc: { radius: 4000, dir: "cw" } },
      { x: 0, y: 0 },
    ]);
  });

  it("comes back byte for byte, `bbox_outer` and `sheet` included", () => {
    const { back } = roundTrip(ISSUE_PLAN);
    expect(back).toContain("arc (0,4000) radius 4000 cw");
    expect(back).toContain("paper A4 landscape");
    const want = describePlan(ISSUE_PLAN);
    const got = describePlan(back);
    expect(got.bbox_outer).toEqual(want.bbox_outer);
    expect(got.bbox_outer?.h).toBeCloseTo(5654.25, 2);
    expect(got.sheet).toEqual(want.sheet);
    expect(got.sheet).toMatchObject({
      paper: "A4",
      orientation: "landscape",
      scale_denominator: 50,
      scale_auto: false,
    });
  });

  it("does the same through the CLI's own seam, with no note", async () => {
    const out = await renderArtifact(ISSUE_PLAN, "json", ARGS, ".", "all");
    expect(out.notes).toBeUndefined();
    expect(out.dropped).toBeUndefined();
    const conv = sourceFromJson(out.bytes as string);
    if ("error" in conv) throw new Error("--from-json refused the document");
    const back = await renderArtifact(conv.source, "svg", ARGS, ".", "first");
    const direct = await renderArtifact(ISSUE_PLAN, "svg", ARGS, ".", "first");
    expect(back.bytes).toBe(direct.bytes);
  });
});

group("an arc carries its clause", () => {
  it.each([
    ["no word: ccw, the default", "arc (2000,2000) radius 1500", { radius: 1500, dir: "ccw" }],
    ["cw", "arc (2000,2000) radius 1500 cw", { radius: 1500, dir: "cw" }],
    ["major", "arc (2000,2000) radius 1500 major", { radius: 1500, dir: "ccw", major: true }],
    ["cw major", "arc (2000,2000) radius 1500 cw major", { radius: 1500, dir: "cw", major: true }],
    // An exact tie, so a semicircle: `major` adds nothing to it, and the drawing says so.
    ["a semicircle", "arc (2000,2000) radius 1000", { radius: 1000, dir: "ccw" }],
    ["a semicircle written major", "arc (2000,2000) radius 1000 major", { radius: 1000, dir: "ccw" }],
    ["a fractional radius", "arc (2000,2000) radius 1234.5678", { radius: 1234.5678, dir: "ccw" }],
  ])("%s", (_, clause, arc) => {
    const { doc } = roundTrip(plan(`wall id=w exterior thickness 200 { (0,0) (2000,0) ${clause} (0,2000) }`));
    expect(doc.walls[0]?.points[2]).toEqual({ x: 2000, y: 2000, arc });
  });

  it("every arc of a wall, on a demolished wall too", () => {
    const a = plan(
      "wall id=w exterior thickness 200 { (0,0) (2000,0) arc (2000,2000) radius 1000 arc (0,2000) radius 1000 }",
    );
    expect(roundTrip(a).doc.walls[0]?.points.filter((p) => p.arc)).toHaveLength(2);
    const b = plan("wall id=w exterior thickness 200 status demolish { (0,0) (2000,0) arc (2000,2000) radius 1000 }");
    expect(roundTrip(b).doc.walls[0]).toMatchObject({ status: "demolish" });
  });

  it("a radius the grid moved is written as the grid left it", () => {
    const { doc } = roundTrip(
      `plan "p" {\n  units mm\n  grid 100\n  wall id=w exterior thickness 200 { (0,0) (2000,0) arc (2000,2000) radius 1520 }\n}\n`,
    );
    expect(doc.walls[0]?.points[2]?.arc?.radius).toBe(1500);
  });

  it("a door and a window on the curve, and `dim radius`, stay on it", () => {
    roundTrip(
      plan(`wall id=w exterior thickness 200 { (0,0) (4000,0) arc (4000,4000) radius 2200 cw (0,4000) close }
  door id=d on w at 7000 width 900
  window id=v on w at 5300 width 1200
  dim radius w`),
    );
  });

  it("read off the arc, not the clause: a reflecting frame turns it the other way", () => {
    const local = "wall id=w exterior thickness 200 { (0,0) (2000,0) arc (2000,2000) radius 1500 cw }";
    const source = plan(`component c() { ${local} }\n  place c() as a at (0,0) mirror x`);
    const point = planToJson(source).json?.walls[0]?.points[2];
    expect(point?.arc).toEqual({ radius: 1500, dir: "ccw" });
    expect(rowDraws(source)).toBe(compile(source, { noCache: true }).svg);
  });

  it("a quarter-turned `place` keeps the sense", () => {
    const source = plan(
      "component c() { wall id=w exterior thickness 200 { (0,0) (2000,0) arc (2000,2000) radius 1500 cw } }\n  place c() as a at (0,0) rotate 90",
    );
    expect(planToJson(source).json?.walls[0]?.points[2]?.arc).toEqual({ radius: 1500, dir: "cw" });
    expect(rowDraws(source)).toBe(compile(source, { noCache: true }).svg);
  });

  it("a curved wall inside a carried component body travels with it", () => {
    const source = plan(`component c() {
    room id=r at (0,0) size 3000x3000 label "R"
    walls from rooms exterior 200 partition 100
    wall id=w exterior thickness 200 { (0,3000) arc (3000,3000) radius 2000 cw }
  }
  place c() as a at (0,0)`);
    const { json } = planToJson(source);
    expect(json?.components?.[0]?.body.walls[0]?.points[1]?.arc).toEqual({ radius: 2000, dir: "cw" });
    expect(compile(planJsonToArch(json).source!, { noCache: true }).svg).toBe(compile(source, { noCache: true }).svg);
  });
});

group("the sheet", () => {
  const valid = new Ajv2020({ strict: false }).compile(PLAN_JSON_SCHEMA);
  const sheet = {
    plan: "p",
    paper: { size: "A4" },
    rooms: [{ id: "r", x: 0, y: 0, width: 4000, height: 3000 }],
    walls: [],
    openings: [],
    furniture: [],
  };

  it.each([
    ["1:50", 50],
    ["1:50.5", 50.5],
    ["1.5:75", 50],
    ["1.5:75.75", 50.5],
    ["1:50.123456", 50.123456],
    ["3:100", 100 / 3],
    ["11:1", 1 / 11],
  ] as const)("keeps an authored scale %s on paper", (scale, denominator) => {
    const doc = { ...sheet, scale };
    expect(valid(doc)).toBe(true);
    const { source, diagnostics } = planFromJson(doc);
    expect(diagnostics).toEqual([]);
    expect(source).toContain(`  scale ${scale}\n`);
    expect(describePlan(source!).sheet).toMatchObject({ scale_denominator: denominator, scale_auto: false });
    const direct = plan(`paper A4\n  scale ${scale}\n  room id=r at (0,0) size 4000x3000`);
    const trip = roundTrip(direct);
    expect(trip.doc.scale).toBe(`1:${denominator}`);
    expect(valid(trip.doc)).toBe(true);
    expect(compile(source!).svg).toBe(compile(direct).svg);
  });

  it("writes a tiny denominator as ordinary digits on every storey, separate from the rounded stamp", () => {
    const source = plan(
      "paper A4\n  scale 6000000:1\n  level 1 { room at (0,0) size 40x30 }\n  level 2 { room at (0,0) size 30x20 }",
    );
    const { pages } = planToJson(source);
    expect(pages).toHaveLength(2);
    for (const { json } of pages!) {
      expect(valid(json)).toBe(true);
      expect(json.scale).toBe("1:0.00000016666666666666668");
      const back = planFromJson(json);
      expect(back.diagnostics).toEqual([]);
      expect(describePlan(back.source!)).toMatchObject({
        ok: true,
        scale: "1:0.000000166667",
        sheet: { scale_denominator: 1 / 6000000, scale_auto: false },
      });
    }
  });

  it("applies the A4 drawing limit to a fractional scale instead of silently auto-fitting", () => {
    // A4's long edge is 297 mm. The sheet can be at most 112977 times as long in model space.
    for (const denominator of [112976.5, 112977.5]) {
      const doc = { ...sheet, scale: `1:${denominator}` };
      expect(valid(doc)).toBe(true);
      const { source, diagnostics } = planFromJson(doc);
      expect(diagnostics).toEqual([]);
      const drawn = compile(source!);
      if (denominator < 112977) {
        expect(drawn.svg).toContain("<svg");
        expect(describePlan(source!).sheet).toMatchObject({ scale_denominator: denominator, scale_auto: false });
      } else {
        expect(drawn.diagnostics.map((d) => d.code)).toContain("E_OUT_OF_RANGE");
      }
    }
  });

  it.each(["1/50", "1:50.", "1:2:3", "1:50\nroom", 50])("refuses scale %j before emission", (scale) => {
    const doc = { ...sheet, scale };
    expect(valid(doc)).toBe(false);
    const r = planJsonToArch(doc);
    expect(r.source).toBeUndefined();
    expect(r.diagnostics).toMatchObject([
      { code: "E_JSON_SCHEMA", message: expect.stringMatching(/^plan JSON \/scale:/) },
    ]);
  });

  it("leaves a zero ratio on an unsheeted drawing and reports auto-fit on paper", () => {
    const { paper: _paper, ...plain } = sheet;
    for (const scale of ["0:50", "1:0"]) {
      const annotation = { ...plain, scale };
      expect(valid(annotation)).toBe(true);
      const bare = planFromJson(annotation);
      expect(bare.diagnostics).toEqual([]);
      expect(bare.source).toContain(`  scale ${scale}\n`);
      expect(compile(bare.source!).svg).toContain("<svg");
      const doc = { ...sheet, scale };
      expect(valid(doc)).toBe(true);
      const { source, diagnostics } = planFromJson(doc);
      expect(diagnostics).toEqual([
        {
          code: "W_JSON_IGNORED_FIELD",
          severity: "warning",
          message: expect.stringMatching(/^plan JSON \/scale: .*zero.*positive ratio/),
        },
      ]);
      expect(source).not.toMatch(/^\s*scale /m);
      expect(describePlan(source!).sheet?.scale_auto).toBe(true);
      const omitted = planFromJson(sheet);
      expect(omitted.diagnostics).toEqual([]);
      expect(compile(source!).svg).toBe(compile(omitted.source!).svg);
    }
  });

  it("reports automatic fitting when a paper scale exceeds the finite range", () => {
    const doc = { ...sheet, scale: `1:${"9".repeat(309)}` };
    expect(valid(doc)).toBe(true);
    const { source, diagnostics } = planFromJson(doc);
    expect(diagnostics).toEqual([
      {
        code: "W_JSON_IGNORED_FIELD",
        severity: "warning",
        message: expect.stringMatching(/^plan JSON \/scale: .*non-finite.*positive ratio.*automatic fitting/),
      },
    ]);
    expect(source).toBe(planFromJson(sheet).source);
    expect(describePlan(source!).sheet?.scale_auto).toBe(true);
  });

  it("omits a null scale and never reads the reported ratio on an auto-fitted sheet", () => {
    const base = planFromJson(sheet).source;
    for (const scale of [null, "1:0", "1:75", "1/50", 50, "1:2\nroom", {}]) {
      const doc = { ...sheet, scale, paper: { ...sheet.paper, scale_auto: true } };
      expect(valid(doc)).toBe(scale === "1:0" || scale === "1:75");
      const back = planFromJson(doc);
      expect(back.diagnostics).toEqual([]);
      expect(back.source).toBe(base);
    }
    const plain = { ...sheet, scale: null, paper: { size: "A4", scale_auto: null } };
    expect(valid(plain)).toBe(false);
    expect(planFromJson(plain)).toEqual(planFromJson(sheet));
  });

  it("refuses a zero scale on paper at the written ratio without exporting a document", () => {
    const source = plan('paper A4\n  scale 1:0\n  room id=r at (0,0) size 4000x3000 label "客厅"');
    const { json, pages, diagnostics } = planToJson(source);
    expect(json).toBeUndefined();
    expect(pages).toBeUndefined();
    expect(diagnostics).toMatchObject([{ code: "E_NON_FINITE", severity: "error" }]);
    const span = diagnostics[0]!.span!;
    expect(source.slice(span.start, span.end)).toBe("scale 1:0");
  });

  it("reads back exported edge cases, including zero annotations and fractional sheet scales", () => {
    const room = 'room id=r at (0,0) size 4000x3000 label "客厅"';
    for (const [head, scale, accepted] of [
      ["scale 1:0", "1:0", true],
      ["scale 0:50", "0:50", true],
      ["scale 1.5:75", "1.5:75", true],
      ["paper A4\n  scale 1:50.5", "1:50.5", true],
      ["paper A4\n  scale 1:50.123456", "1:50.123456", true],
    ] as const) {
      const original = plan(`${head}\n  ${room}`);
      const { json } = planToJson(original);
      expect(json?.scale).toBe(scale);
      expect(valid(json)).toBe(accepted);
      const back = planFromJson(json);
      expect(back.diagnostics).toEqual([]);
      expect(compile(back.source!).svg).toContain("<svg");
    }
  });

  it.each(["paper A3 portrait", "paper A1 landscape", "paper A0"])("%s, no scale: auto-fitted both ways", (line) => {
    const source = plan(`${line}\n  wall id=w exterior thickness 200 { (0,0) (9000,0) }`);
    const { doc, back } = roundTrip(source);
    expect(valid(doc)).toBe(true);
    expect(doc.paper?.scale_auto).toBe(true);
    // The document reports the fit, and the way back fits again rather than writing it down.
    expect(doc.scale).toBe(describePlan(source).scale);
    expect(back).not.toMatch(/^\s*scale /m);
    expect(describePlan(back).sheet?.scale_auto).toBe(true);
  });

  it("an authored scale stays authored, even one that does not fit", () => {
    const source = plan("paper A4\n  scale 1:10\n  wall id=w exterior thickness 200 { (0,0) (90000,0) }");
    const { doc, back } = roundTrip(source);
    expect(doc.paper).toEqual({ size: "A4", orientation: "landscape" });
    expect(back).toContain("scale 1:10");
    expect(compile(back, { noCache: true }).diagnostics.map((d) => d.code)).toContain("W_SCALE_OVERFLOW");
  });

  it("every storey's document carries the one sheet", () => {
    const source = `plan "t" {
  units mm
  paper A3
  level 1 { wall id=a exterior thickness 200 { (0,0) (2000,0) } }
  level 2 { wall id=b exterior thickness 200 { (0,0) (3000,0) } }
}
`;
    const { pages, json } = planToJson(source);
    expect(json?.paper?.size).toBe("A3");
    expect(pages?.map((p) => p.json.paper?.size)).toEqual(["A3", "A3"]);
  });

  it("a hand-written document may leave out the orientation, as `.arch` does", () => {
    const { source } = planJsonToArch({
      plan: "p",
      paper: { size: "A2" },
      rooms: [],
      walls: [],
      openings: [],
      furniture: [],
    });
    expect(source).toContain("paper A2 landscape");
  });
});

group("what was there before stays", () => {
  const world = makeNodeWorld("examples");

  const valid = new Ajv2020({ strict: false }).compile(PLAN_JSON_SCHEMA);
  it.each(exampleNames())("reads every exported page of %s, checking the documented import gap", (name) => {
    const out = planToJson(readFileSync(`examples/${name}`, "utf8"), { world });
    const docs = out.pages?.map((page) => page.json) ?? [out.json];
    expect(docs.length).toBeGreaterThan(0);
    for (const doc of docs) {
      expect(doc).toBeDefined();
      expect(valid(doc)).toBe(true);
      const back = planFromJson(doc);
      expect(back.diagnostics.map((d) => d.code)).not.toContain("W_JSON_IGNORED_FIELD");
      const errors = back.diagnostics.filter((d) => d.severity === "error");
      if (name === "museum-wings.arch") {
        // test/tables/plan-json-gaps.ts: imported placements flatten into dotted declarations.
        expect(back.source).toBeUndefined();
        expect(errors[0]).toMatchObject({
          code: "E_JSON_SCHEMA",
          message: expect.stringMatching(/\/rooms\/0\/id: .*dotted/),
        });
      } else {
        expect(errors).toEqual([]);
        expect(back.ast).toBeDefined();
        expect(compile(back.source!).svg).toContain("<svg");
      }
    }
  });

  it("no document gains a key unless the plan has an arc or a paper", () => {
    for (const name of exampleNames()) {
      const src = readFileSync(`examples/${name}`, "utf8");
      const curved = /\barc\s*\(/.test(src);
      const sheet = /^\s*paper\b/m.test(src);
      const r = planToJson(src, { world });
      for (const doc of [r.json, ...(r.pages ?? []).map((p) => p.json)]) {
        if (!doc) continue;
        if (!sheet) expect(doc, name).not.toHaveProperty("paper");
        if (!curved) expect(JSON.stringify(doc.walls), name).not.toContain('"arc"');
      }
    }
  });

  it("an old document loads: bare points, no paper, a bare scale", () => {
    const old = {
      version: 1,
      plan: "old",
      units: "mm",
      scale: "1:50",
      rooms: [{ id: "r", x: 0, y: 0, width: 4000, height: 3000, room_type: "LivingRoom" }],
      walls: [
        {
          id: "w",
          category: "exterior",
          points: [
            { x: 0, y: 0 },
            { x: 4000, y: 0 },
          ],
          thickness: 200,
          closed: false,
        },
      ],
      openings: [],
      furniture: [],
    };
    const { source, diagnostics } = planFromJson(old);
    expect(diagnostics).toEqual([]);
    expect(source).toContain("scale 1:50");
    expect(source).not.toContain("paper");
    expect(source).toContain("{ (0,0) (4000,0) }");
  });
});

group("a bad member is a diagnostic with its path, never a throw", () => {
  const wall = (points: unknown[]): unknown => ({
    plan: "p",
    rooms: [],
    walls: [{ points, thickness: 200 }],
    openings: [],
    furniture: [],
  });
  const refused = (json: unknown): string[] => {
    const { source, diagnostics } = planJsonToArch(json);
    expect(source).toBeUndefined();
    return diagnostics.map((d) => `${d.code} ${d.message}`);
  };
  const A = { x: 0, y: 0 };

  it.each([
    ["on the first point", { ...A, arc: { radius: 100 } }, A, "/walls/0/points/0/arc"],
    ["no radius", A, { x: 9, y: 0, arc: { dir: "cw" } }, "/walls/0/points/1/arc/radius"],
    ["a zero radius", A, { x: 9, y: 0, arc: { radius: 0 } }, "/walls/0/points/1/arc/radius"],
    ["a text radius", A, { x: 9, y: 0, arc: { radius: "5" } }, "/walls/0/points/1/arc/radius"],
    ["a bad dir", A, { x: 9, y: 0, arc: { radius: 5, dir: "left" } }, "/walls/0/points/1/arc/dir"],
    ["a bad major", A, { x: 9, y: 0, arc: { radius: 5, major: 1 } }, "/walls/0/points/1/arc/major"],
    ["an unknown key", A, { x: 9, y: 0, arc: { radius: 5, side: "cw" } }, "/walls/0/points/1/arc/side"],
    ["not an object", A, { x: 9, y: 0, arc: 5 }, "/walls/0/points/1/arc"],
  ])("arc: %s", (_, a, b, path) => {
    const out = refused(wall([a, b]));
    expect(out[0]).toContain(`E_JSON_SCHEMA plan JSON ${path}:`);
  });

  it.each([
    ["no size", {}, "/paper/size"],
    ["a bad size", { size: "B5" }, "/paper/size"],
    ["a bad orientation", { size: "A4", orientation: "sideways" }, "/paper/orientation"],
    ["a bad flag", { size: "A4", scale_auto: "yes" }, "/paper/scale_auto"],
    ["an unknown key", { size: "A4", margin: 5 }, "/paper/margin"],
  ])("paper: %s", (_, paper, path) => {
    const out = refused({ plan: "p", paper, rooms: [], walls: [], openings: [], furniture: [] });
    expect(out[0]).toContain(`E_JSON_SCHEMA plan JSON ${path}:`);
  });

  it("a radius too small for its chord reaches the arc's own error, with its fix", () => {
    const { source } = planJsonToArch(wall([A, { x: 4000, y: 0, arc: { radius: 100 } }]));
    const c = compile(source!, { noCache: true });
    expect(c.diagnostics.map((d) => d.code)).toContain("E_ARC_RADIUS");
  });
});

group("the schema says so", () => {
  const props = PLAN_JSON_SCHEMA.properties;

  it("names the new members, and derives their words from the language", () => {
    expect(props.paper.properties.size.enum).toEqual(["A4", "A3", "A2", "A1", "A0"]);
    expect(props.paper.properties.orientation.enum).toEqual(["landscape", "portrait"]);
    const point = props.walls.items.properties.points.items;
    expect(point.properties.arc.properties.dir.enum).toEqual(["cw", "ccw"]);
    expect(point.required).toEqual(["x", "y"]);
  });

  it("every other point stays a bare point", () => {
    expect(props.rooms.items.properties.polygon.items.properties).not.toHaveProperty("arc");
  });
});
