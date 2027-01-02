/**
 * The issued-sheet statements: `notes "…"`, the title block's `number`/`revision` fields, and
 * `schedule openings` (door/window tags + the DOOR & WINDOW SCHEDULE).
 *
 * What carries the weight:
 *
 * 1. **The byte-identity law, both halves.** A plan that writes none of the forms is
 *    untouched — pinned for the whole corpus by the existing law tables
 *    (`byte-identity-baseline.ts`, `while-byte-identity-baseline.ts`), which this branch only
 *    ADDED rows to. And a plan that writes them changes its DRAWING only: `describe()`,
 *    `lint()` and `compile().diagnostics` are byte-identical to the same source with every
 *    new statement removed (`examples/sheet-notes.arch` below), which is what "draws only"
 *    means.
 * 2. **The tags are derived from the shape.** A tag sits off a wall face with floor on it,
 *    beside a door's jamb and outside its leaf's quarter-disc, never in front of the doorway.
 * 3. **The schedule is derived from the plan**: rooms by the same derivation as
 *    `describe().doors[].between` / `windows[].room`, the hand read off the drawn leaf.
 */

import { resolve, resolveAll } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { clearCache, compile, describe as describePlan, finish, lint } from "../src/index.js";
import { completion } from "../src/lsp.js";
import { format } from "../src/format.js";
import { parse } from "../src/parser.js";
import { extrasKey, openingTagsOf } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import type { RDoor, ResolvedElement } from "../src/ir.js";
import { chargeOpeningTagSetup, doorHand, openingTagFrames } from "../src/opening-schedule.js";
import { openingRows } from "../src/sheet-table-nodes.js";
import { chargeSteps, MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";
import { AUTO_SCALE_DENOMINATORS, sizesAtScale } from "../src/sheet.js";
import { type codesOf, sheetStage } from "../src/finish.js";
import { PLAIN_SHEET_TEXT } from "../src/sheet-text.js";
import { doorSwing, segmentDirAt } from "../src/geometry.js";
import { planFromJson, planToJson } from "../src/plan-json.js";
import { drawBudgetDiagnostic, storeyPassUnits } from "../src/draw-budget.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { MAX_NOTE_LINES, NOTE_LINE_CHARS, noteLineCount, wrapNote } from "../src/sheet-tables.js";
import { fmtWidthCm, MODEL_RANGE_MM, WIDTH_CM_FLOOR } from "../src/num-format.js";
import type { Scene, SceneNode } from "../src/scene.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const EXAMPLE = readFileSync(join(HERE, "..", "examples", "sheet-notes.arch"), "utf8");

const sceneOf = (src: string): Scene => {
  const { scene, errors } = compile(src, { noCache: true });
  expect(errors).toEqual([]);
  return scene!;
};
const elementsOf = (src: string): ResolvedElement[] => resolve(parse(src).plan!).ir.elements;
const texts = (nodes: readonly SceneNode[]): string[] =>
  nodes.flatMap((n) => (n.prim.t === "text" ? [n.prim.value] : []));

/** The new statements, stripped line by line — the source the example "would be" without them. */
const withoutSheetAnnotations = (src: string): string =>
  src
    .split("\n")
    .filter((l) => !/^\s*(notes\b|schedule openings\b)/.test(l))
    .map((l) => l.replace(/ number "[^"]*"/, "").replace(/ revision "[^"]*"/, ""))
    .join("\n");

const box = (body: string): string =>
  `plan "P" {\n  units mm\n  paper A3\n  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n` +
  `  room id=r at (0,0) size 6000x4000 label "Hall"\n${body}}\n`;

describe("parsing — the three forms", () => {
  it("`notes` takes one or more strings and repeats append, in source order", () => {
    const p = parse(box(`  notes "a" "b"\n  notes "c"\n`)).plan!;
    expect(p.notes).toEqual(["a", "b", "c"]);
  });

  it("`notes` with no string is a parse error, never a silent no-op", () => {
    const out = parse(box(`  notes\n`));
    expect(out.diagnostics.map((d) => d.code)).toContain("E_PARSE");
  });

  it("title takes `number` and `revision`", () => {
    const p = parse(box(`  title { project "X" number "A-101" revision "B" }\n`)).plan!;
    expect(p.title).toMatchObject({ project: "X", number: "A-101", revision: "B" });
  });

  it("`schedule rooms` and `schedule openings` compose; neither overwrites the other", () => {
    const p = parse(box(`  schedule openings\n  schedule rooms\n`)).plan!;
    expect(p.schedule).toBe("rooms");
    expect(p.openingSchedule).toBe(true);
    const q = parse(box(`  schedule rooms\n`)).plan!;
    expect(q.openingSchedule).toBeUndefined();
  });

  it("an unknown subject still fails, naming both subjects", () => {
    const out = parse(box(`  schedule doors\n`));
    const d = out.diagnostics.find((x) => x.code === "E_PARSE")!;
    expect(d.message).toMatch(/available: rooms, openings/);
  });

  it("the formatter is a fixed point and keeps every note, number and revision", () => {
    const src = box(
      `  schedule openings\n  notes "One \\"quoted\\" {brace}" "Two"\n  title { project "X" number "A-1" revision "C" }\n`,
    );
    const once = format(src);
    expect(format(once)).toBe(once);
    const p = parse(once).plan!;
    expect(p.notes).toEqual(['One "quoted" {brace}', "Two"]);
    expect(p.title).toMatchObject({ number: "A-1", revision: "C" });
    expect(p.openingSchedule).toBe(true);
  });
});

describe("schedule openings sizes", () => {
  const openings =
    "  door on w at 1000 width 900 head 2050\n" + "  window on w at 3500 width 1510 sill 900 head 2135\n";

  it("adds width in centimetres without renaming schedule rows", () => {
    const plain = box("  schedule openings\n" + openings);
    const sized = plain.replace("schedule openings", "schedule openings sizes");
    const labels = texts(sceneOf(sized).nodes);
    expect(labels).toContain("D01 90");
    expect(labels).toContain("W01 151");
    expect(labels).toContain("D01");
    expect(labels).toContain("W01");
    expect(texts(sceneOf(plain).nodes)).not.toContain("W01 151");
    expect(describePlan(sized)).toEqual(describePlan(plain));
    expect(lint(sized)).toEqual(lint(plain));
  });

  it("formats the resolved width in cm with the sheet decimal mark", () => {
    const source = box('  sheet text { decimal "," }\n  schedule openings sizes\n' + openings);
    expect(
      texts(sceneOf(source.replace('decimal ","', 'decimal "."').replace("width 900", "width 3ft")).nodes),
    ).toContain("D01 91.4");
    expect(
      texts(sceneOf(source.replace('decimal ","', 'decimal "."').replace("width 900", "width 1001.05")).nodes),
    ).toContain("D01 100.11");
    for (const [width, cm] of [
      ["3ft", "91,4"],
      ["1001.25", "100,13"],
      ["1001.05", "100,11"],
      ["1001.049", "100,1"],
    ]) {
      expect(texts(sceneOf(source.replace("width 900", `width ${width}`)).nodes)).toContain(`D01 ${cm}`);
    }
  });

  it("keeps every tag byte when head and sill change", () => {
    const source = box("  schedule openings sizes\n" + openings);
    const taller = source.replace("2050", "2250").replace("2135", "2300").replace("sill 900", "sill 800");
    expect(sceneOf(taller).nodes).toEqual(sceneOf(source).nodes);
    expect(compile(taller).svg).toBe(compile(source).svg);
  });

  it.each([
    [6, 14],
    [1, 85],
  ])("meters real grid visits for %i storeys with %i windows each", (levels, windows) => {
    // Space the 85 windows around the perimeter, clear of the corners.
    const positions: number[] = [];
    if (windows === 14) {
      for (let i = 0; i < windows; i++) positions.push(1000 + 1600 * i);
    } else {
      let offset = 0;
      for (const [length, n] of [
        [24000, 28],
        [12000, 14],
        [24000, 29],
        [12000, 14],
      ] as const) {
        for (let i = 0; i < n; i++) positions.push(offset + Math.floor(((i + 0.5) * length) / n));
        offset += length;
      }
    }
    const floor = `wall id=w exterior thickness 200 { (0,0) (24000,0) (24000,12000) (0,12000) close }
      room id=r at (0,0) size 24000x12000
      ${positions.map((at) => `window on w at ${at} width 600`).join("\n")}`;
    const body =
      levels === 1 ? floor : Array.from({ length: levels }, (_, i) => `level ${i + 1} { ${floor} }`).join("\n");
    // Put the switch last so even the source spans of lint diagnostics must match.
    const plain = `plan "Meter" { paper A1 landscape\n${body}\nschedule openings\n}`;
    const sized = plain.replace("schedule openings", "schedule openings sizes");
    for (const source of [plain, sized]) expect(compile(source).errors).toEqual([]);
    expect(describePlan(sized).ok).toBe(true);
    expect(describePlan(sized)).toEqual(describePlan(plain));
    expect(lint(sized)).toEqual(lint(plain));

    const resolved = resolveAll(parse(sized).plan!);
    const baseline = resolveAll(parse(plain).plan!);
    for (const r of [baseline, resolved]) expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const storeys = resolved.levels.length ? resolved.levels.map((l) => l.ir) : [resolved.ir];
    expect(storeys).toHaveLength(levels);
    let gridSteps = 0;
    for (const ir of storeys) {
      const visits = { cells: 0, entries: 0 };
      const run = withStepMeter(0, () =>
        openingTagFrames(ir.elements, sizesAtScale(ir.sheet!.denom, 1), () => undefined, PLAIN_SHEET_TEXT, {
          work: { charge: chargeSteps, visits },
        }),
      );
      if (!("value" in run)) throw new Error("nominal placement exhausted the meter");
      expect(run.value).toHaveLength(windows);
      expect(run.value).toEqual(openingTagsOf(ir)!.frames);
      expect(visits.cells).toBeGreaterThan(0);
      expect(visits.entries).toBeGreaterThan(0);
      expect(run.used).toBeGreaterThanOrEqual(visits.cells + visits.entries);
      gridSteps += run.used;
    }
    expect(evaluationSteps(resolved) - evaluationSteps(baseline)).toBeGreaterThanOrEqual(gridSteps);
  });

  it("recomputes the paper frames when a slot belongs to a different opening", () => {
    const ir = resolve(parse(box(openings + "  schedule openings sizes\n")).plan!).ir;
    const sheet = openingTagsOf(ir)!;
    const sizes = sizesAtScale(ir.sheet!.denom, 1);
    const place = (frames: typeof sheet.frames) =>
      openingTagFrames(ir.elements, sizes, () => undefined, PLAIN_SHEET_TEXT, { sheet: { ...sheet, frames } });
    expect(sheet.frames.map((f) => f.id)).toEqual(
      ir.elements.filter((e) => e.kind === "door" || e.kind === "window").map((e) => e.id),
    );
    expect(place([...sheet.frames].reverse())).toEqual(place(sheet.frames));
  });

  it.each(["both", "left", "right"])(
    "measures no tag over the end of an open barn panel, `slide %s` (RM9.276)",
    (slide) => {
      // A second door slid along the wall past each parked panel's end: a panel is longer than its leaf, so it
      // ends past the track. The measured frames know the openings alone, the drawn panels are the truth.
      const plan = (x: number, swing: string) => `plan "T" {
  units mm
  wall id=w interior thickness 200 { (-4000,0) (12000,0) }
  room id=a at (-4000,-3000) size 16000x3000
  room id=b at (-4000,0) size 16000x3000
  door id=d barn at (4000,0) width 2000 wall w slide ${slide} swing ${swing} open 1
  door id=e pocket at (${x},0) width 700 wall w slide ${x > 4000 ? "right" : "left"}
}`;
      let near = 0;
      for (let off = 2000; off <= 4400; off += 20)
        for (const x of [4000 - off, 4000 + off])
          for (const swing of ["in", "out"]) {
            const src = plan(x, swing);
            const panels = compile(src, { annotate: true, noCache: true })
              .scene!.nodes.filter((n) => n.elementId === "d")
              .slice(1) // the opening cover
              .flatMap((n) => (n.prim.t === "polygon" ? [n.prim.pts] : []));
            expect(panels.length).toBe(slide === "both" ? 2 : 1);
            const frame = openingTagFrames(elementsOf(src), sizesAtScale(50, 1), () => undefined).find(
              (f) => f.id === "e",
            )!;
            for (const pts of panels) {
              const [x0, x1] = [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x))];
              const [y0, y1] = [Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y))];
              const dx = Math.max(x0 - frame.at.x, frame.at.x - x1) - frame.hw;
              const dy = Math.max(y0 - frame.at.y, frame.at.y - y1) - frame.hh;
              expect(dx < -1e-6 && dy < -1e-6, `x ${x} swing ${swing}`).toBe(false);
              if (dy < 0 && dx < 40) near++;
            }
          }
      // The sweep does pass close by a panel's end on its own face.
      expect(near).toBeGreaterThan(0);
    },
    30_000,
  );

  it.each([
    ["left", 1],
    ["right", -1],
  ] as const)("measures no tag over the other end of a shut barn leaf, `slide %s` (RM9.276)", (slide, away) => {
    // The leaf is 3300 long on a 3000 opening: 150 past the jamb it does not park at.
    const jamb = away * 1500;
    let near = 0;
    for (let off = 0; off <= 900; off += 10)
      for (const swing of ["in", "out"] as const) {
        const src = `plan "T" {
  units mm
  wall id=w interior thickness 200 { (-8000,0) (8000,0) }
  room id=a at (-8000,-3000) size 16000x3000
  room id=b at (-8000,0) size 16000x3000
  door id=d barn at (0,0) width 3000 wall w slide ${slide} swing ${swing} open 0
  door id=e pocket at (${jamb + away * (350 + off)},0) width 700 wall w slide ${slide === "left" ? "right" : "left"}
}`;
        const f = openingTagFrames(elementsOf(src), sizesAtScale(50, 1), () => undefined).find((t) => t.id === "e")!;
        // The panel's depth: 0.35 of the wall, 0.1 of it off the face.
        const s = swing === "in" ? 1 : -1;
        const over = s * f.at.y - f.hh < 190 && s * f.at.y + f.hh > 120;
        const clear = away * f.at.x - f.hw - 1650;
        expect(over && clear < -1e-6, `off ${off} swing ${swing}`).toBe(false);
        if (over && clear < 40) near++;
      }
    expect(near).toBeGreaterThan(0);
  });

  it("stops before the first grid insertion when the meter has no steps left", () => {
    const elements = elementsOf(box(openings));
    const visits = { cells: 0, entries: 0 };
    const run = withStepMeter(MAX_EVAL_STEPS, () =>
      openingTagFrames(elements, sizesAtScale(50, 1), () => undefined, PLAIN_SHEET_TEXT, {
        work: { charge: chargeSteps, visits },
      }),
    );
    expect(run).toHaveProperty("signal");
    expect(visits).toEqual({ cells: 0, entries: 0 });
  });

  it("reports the authored schedule clause in Plan JSON", () => {
    const plain = box("  schedule openings\n" + openings);
    expect(planToJson(plain).dropped).toContainEqual({ clause: "schedule openings", count: 1 });
    expect(planToJson(plain.replace("schedule openings", "schedule openings sizes")).dropped).toContainEqual({
      clause: "schedule openings",
      count: 1,
      text: "schedule openings sizes",
    });
  });

  it("keeps a following sizes() call or sizes assignment as a statement", () => {
    for (const [decl, statement] of [
      ["component sizes() {}", "sizes()"],
      ["let sizes = 1", "sizes = 2"],
    ]) {
      const parsed = parse(box(`${decl}\nschedule openings\n${statement}\n`));
      expect(parsed.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(parsed.plan!.openingScheduleSizes).toBeUndefined();
    }
    expect(parse(box("schedule openings\nschedule openings sizes\n")).plan!.openingScheduleSizes).toBe(true);
  });

  it("completes the modifier for its subject, including a partially typed word", () => {
    for (const [subject, prefix, modifier] of [
      ["openings", "", "sizes"],
      ["openings", "si", "sizes"],
      ["rooms", "", "net"],
    ] as const) {
      const before = `plan "P" { schedule ${subject} ${prefix}`;
      const items = completion(before + " }", before.length).map((item) => item.label);
      expect(items).toContain(modifier);
      expect(items).not.toContain(modifier === "sizes" ? "net" : "sizes");
    }
  });

  it("reserves the protruding frame in both the paper verdict and the left page margin", () => {
    const plain = `plan "Edge" { paper A4 landscape scale 1:50
      north hidden title hidden scale hidden
      wall id=w exterior thickness 200 { (-100,0) (12950,0) }
      door on w at 605 width 1001.25 hinge left
      schedule openings
    }`;
    const sized = compile(plain.replace("schedule openings", "schedule openings sizes"));
    const scene = sized.scene!;
    expect(sceneOf(plain).sheet).toMatchObject({ fits: true, drawingFits: true, grown: false });
    expect(scene.sheet).toMatchObject({ fits: true, drawingFits: false, grown: true });
    expect(sized.diagnostics.map((d) => d.code)).toContain("W_DRAWING_OVERFLOW");
    const frame = scene.nodes.find((n) => n.sizedTagFrame)!.prim;
    if (frame.t !== "polygon") throw new Error("missing rectangular opening tag");
    const left = Math.min(...frame.pts.map((p) => p.x));
    expect(scene.chrome!.margin.left).toBeGreaterThan(scene.sizes.margin);
    expect(scene.sheet!.page.x).toBeLessThan(left);
    expect(scene.width - 297 * 50).toBeCloseTo(8.125);
  });

  it.each([false, true])("keeps a displaced door tag inside the paper fit (shared sheet: %s)", (shared) => {
    const page = (pin: string) => {
      const floor = `wall exterior thickness 100 { (0,0) (12900,0) }
        wall exterior thickness 100 { (0,4000) (12900,4000) }
        wall id=w partition thickness 100 { (0,2000) (12900,2000) }
        room id=r at (0,0) size 12900x4000 label "Hall" ${pin}
        door on w at 12399 width 1001.25 hinge left`;
      const src = `plan "Reach" { paper A4 landscape scale 1:50
        north hidden title hidden scale hidden
        schedule openings sizes
        ${shared ? `level 0 { room at (0,0) size 3000x3000 } level 1 { ${floor} }` : floor}
      }`;
      const result = compile(src);
      expect(result.errors).toEqual([]);
      const resolved = resolveAll(parse(src).plan!);
      const ir = shared ? resolved.levels[1]!.ir : resolved.ir;
      return { scene: shared ? result.pages![1]!.scene : result.scene!, reserved: openingTagsOf(ir)! };
    };
    const frame = (scene: Scene) => {
      const polygon = scene.nodes.find((n) => n.sizedTagFrame)!.prim;
      if (polygon.t !== "polygon") throw new Error("missing sized door frame");
      return polygon.pts;
    };
    const nominal = page("");
    const tag = nominal.scene.nodes.find((n) => n.prim.t === "text" && n.prim.value === "D01 100.13")!.prim;
    if (tag.t !== "text") throw new Error("missing sized door text");
    expect(nominal.reserved.frames).toMatchObject([{ at: tag.at, value: tag.value }]);
    const moved = page(`at (${tag.at.x},${tag.at.y})`);
    expect(moved.reserved).toEqual(nominal.reserved);
    expect(frame(moved.scene)).not.toEqual(frame(nominal.scene));
    expect(moved.scene.sheet!.drawingFits).toBe(true);
    expect(moved.scene.sheet!.grown).toBe(!moved.scene.sheet!.drawingFits);
    // The measured first choice is wholly inside the building, so all four reserved reaches are zero.
    for (const p of [...frame(nominal.scene), ...frame(moved.scene)]) {
      expect(p.x).toBeGreaterThanOrEqual(nominal.reserved.bounds.minX);
      expect(p.x).toBeLessThanOrEqual(nominal.reserved.bounds.maxX);
      expect(p.y).toBeGreaterThanOrEqual(nominal.reserved.bounds.minY);
      expect(p.y).toBeLessThanOrEqual(nominal.reserved.bounds.maxY);
    }
  });

  it("keeps the opt-in when formatting and accepts repeated schedules", () => {
    const src = box("  schedule openings sizes\n  schedule openings\n" + openings);
    const formatted = format(src);
    expect(formatted).toContain("schedule openings sizes");
    expect(format(formatted)).toBe(formatted);
    expect(texts(sceneOf(formatted).nodes)).toContain("W01 151");
  });

  it("moves an unhosted sized tag off a pinned name within the room on paper", () => {
    const plan = (pin: string) => `plan "Room only" {
      paper A4 landscape scale 1:50
      room at (0,0) size 6000x4000 label "Hall" ${pin}
      door at (3000,1000) width 900
      schedule openings sizes
    }`;
    const anchor = { x: 3000, y: 1000 };
    const at = (scene: Scene) =>
      scene.nodes.flatMap((n) => (n.prim.t === "text" && n.prim.value === "D01 90" ? [n.prim.at] : []));
    expect(at(sceneOf(plan("")))).toEqual([anchor]);
    const moved = sceneOf(plan("at (3000,1000)"));
    expect(at(moved)).toHaveLength(1);
    expect(at(moved)[0]).not.toEqual(anchor);
    const frame = moved.nodes.find((n) => n.sizedTagFrame)!.prim;
    if (frame.t !== "polygon") throw new Error("missing sized door frame");
    for (const p of frame.pts) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(6000);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(4000);
    }
    expect(moved.sheet).toMatchObject({ drawingFits: true, grown: false });
  });

  // RM9.93 (1): `finish` places the sized tags again at each scale its fit rule tries.
  describe("finish meters the tags it places at each scale", () => {
    // 1500 windows on a 6 m wall: dense enough that the tags crowd one another at every scale.
    // No `paper`, so compile places no tag and spends almost no step; finish chooses the sheet.
    const positions = Array.from({ length: 1500 }, (_, i) => Math.floor(((i + 0.5) * 6000) / 1500));
    const crowded = `plan "Crowded" {
      wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,3000) (0,3000) close }
      room id=r at (0,0) size 6000x3000
      ${positions.map((at) => `window on w at ${at} width 10`).join("\n")}
      schedule openings sizes
    }`;
    const noCodes = (): ReturnType<typeof codesOf> => ({ errors: false, codes: new Map(), profiles: new Map() });

    it("would cross the step budget at the scales finish tries, so the sheet stage chooses no sheet and notes E_STEP_LIMIT", () => {
      const resolved = resolveAll(parse(crowded).plan!);
      expect(resolved.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(resolved.ir.sheet).toBeUndefined();
      expect(evaluationSteps(resolved)).toBeLessThan(MAX_EVAL_STEPS / 100);
      // The work count: what one placement charges at each candidate scale, in the order the fit
      // rule tries them (the same charges `tagsAt` makes), until the total passes the budget.
      let total = 0;
      let placements = 0;
      for (const denom of AUTO_SCALE_DENOMINATORS) {
        if (total > MAX_EVAL_STEPS) break;
        const run = withStepMeter(0, () => {
          chargeOpeningTagSetup(resolved.ir.elements, resolved.ir.walls);
          return openingTagFrames(resolved.ir.elements, sizesAtScale(denom, 1), () => undefined, PLAIN_SHEET_TEXT, {
            work: { charge: chargeSteps },
          });
        });
        total += run.used;
        placements++;
      }
      expect(total).toBeGreaterThan(MAX_EVAL_STEPS);
      expect(placements).toBeLessThan(AUTO_SCALE_DENOMINATORS.length);

      // No sheet is chosen, as when none holds the drawing; every other statement is still written.
      const first = sheetStage(crowded, {}, false, noCodes);
      expect(first.changed).toBe(true);
      expect(first.changes.map((c) => c.statement).sort()).toEqual(["dims", "legend", "schedule", "title"]);
      expect(first.source).not.toMatch(/\b(paper|scale) /);
      expect(first.unresolved).toEqual([
        expect.objectContaining({ stage: "sheet", statement: "paper", codes: ["E_STEP_LIMIT"] }),
      ]);
      // A count, never a clock: the same input stops at the same place every time.
      expect(sheetStage(crowded, {}, false, noCodes)).toEqual(first);
    }, 30_000);

    it("names only what the author left unwritten, at the span of the `scale` they wrote (RM9.124 (3))", () => {
      const note = (src: string) =>
        sheetStage(src, {}, false, noCodes).unresolved.find((n) => n.codes?.includes("E_STEP_LIMIT"))!;
      const at = (src: string, n: { span?: { start: number; end: number } }) => src.slice(n.span!.start, n.span!.end);
      const neither = note(crowded);
      expect(neither.reason).toMatch(/`paper` and `scale` were not added$/);
      expect(neither.span).toBeUndefined();
      const withScale = crowded.replace("room id=r", "scale 1:500\n      room id=r");
      const sc = note(withScale);
      expect(sc.reason).toMatch(/— `paper` was not added$/);
      expect(at(withScale, sc)).toBe("scale 1:500");
    }, 30_000);

    // 900 windows: `paper` alone still compiles, yet the fit search crosses the budget.
    const crowded900 = (header: string): string => {
      const at = Array.from({ length: 900 }, (_, i) => Math.floor(((i + 0.5) * 6000) / 900));
      return `plan "Crowded" {
      wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,3000) (0,3000) close }
      room id=r at (0,0) size 6000x3000
      ${header}
      ${at.map((x) => `window on w at ${x} width 10`).join("\n")}
      schedule openings sizes
    }`;
    };
    const limitNote = (src: string, reissue: boolean) =>
      sheetStage(src, {}, reissue, noCodes).unresolved.find((n) => n.codes?.includes("E_STEP_LIMIT"))!;
    const bytesOf = (src: string, n: { span?: { start: number; end: number } }) =>
      src.slice(n.span!.start, n.span!.end);

    it("a written `paper` alone: only `scale` was not added, at the `paper` span (RM9.124 (3))", () => {
      const src = crowded900("paper A3 landscape");
      expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      const note = limitNote(src, false);
      expect(note.reason).toMatch(/at each scale the sheet fit tried crossed .* — `scale` was not added$/);
      expect(bytesOf(src, note)).toBe("paper A3 landscape");
    }, 30_000);

    it("both written under `reissue`: the sheet is kept, the rest is written, and the note says so (RM9.124 (3))", async ({
      annotate,
    }) => {
      await settleWorkerRpc();
      const src = crowded900("paper A4 portrait\n      scale 1:5");
      const note = limitNote(src, true);
      await yieldToEventLoop();
      expect(note.reason).toMatch(/at the authored scale crossed .* — the authored `paper` and `scale` were kept$/);
      expect(bytesOf(src, note)).toBe("paper A4 portrait");
      // This one finish() can occupy the worker for over a minute. Vitest 3 awaits
      // finishSendTasksUpdate before reporting an annotation, so even a slow reply
      // to the test-start update has arrived before we enter the synchronous call.
      await annotate("Reissuing the 900-window sheet in one finish() call");
      const done = finish(src, { reissue: true });
      await yieldToEventLoop();
      expect(done.changes.map((c) => c.statement)).toEqual(
        expect.arrayContaining(["dims", "schedule", "legend", "title"]),
      );
      expect(compile(done.source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    }, 600_000);

    it("hands out a fresh note each time, so a caller's edit never reaches the next run", () => {
      const first = sheetStage(crowded, {}, false, noCodes);
      const note = first.unresolved.find((n) => n.codes?.includes("E_STEP_LIMIT"))!;
      const clean = structuredClone(note);
      note.codes!.push("W_EDITED");
      note.reason = "edited";
      const again = sheetStage(crowded, {}, false, noCodes);
      expect(again.unresolved.find((n) => n.statement === "paper")).toEqual(clean);
    }, 30_000);

    it("stays within the budget on an ordinary sized plan and still chooses the sheet", () => {
      const source = box("  schedule openings sizes\n" + openings).replace("  paper A3\n", "");
      const done = finish(source);
      expect(done.changed).toBe(true);
      expect(done.source).toMatch(/paper A\d (landscape|portrait)/);
      expect(done.unresolved.flatMap((n) => n.codes ?? [])).not.toContain("E_STEP_LIMIT");
      expect(finish(source)).toEqual(done);
    });
  });

  // RM9.93 (2): the measured frames live beside the IR, never on it.
  it.each([false, true])("keeps the measured frames off the IR (multi-storey: %s)", (levels) => {
    const floor = `wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=r at (0,0) size 6000x4000
      ${openings}`;
    const src = `plan "Side" { paper A3\n${levels ? `level 1 { ${floor} } level 2 { ${floor} }` : floor}\nschedule openings sizes\n}`;
    const resolved = resolveAll(parse(src).plan!);
    const storeys = levels ? resolved.levels.map((l) => l.ir) : [resolved.ir];
    expect(storeys).toHaveLength(levels ? 2 : 1);
    for (const ir of storeys) {
      expect(Object.keys(ir)).not.toContain("_openingTags");
      expect(openingTagsOf(ir)?.frames.map((f) => f.id)).toEqual(
        ir.elements.filter((e) => e.kind === "door" || e.kind === "window").map((e) => e.id),
      );
    }
  });

  // RM9.93 (3): a width under the tag's resolution is not drawn as `0`.
  it("prints a width under 0.05 mm as the readable floor, never 0", () => {
    expect(fmtWidthCm(0.04)).toBe(WIDTH_CM_FLOOR);
    expect(fmtWidthCm(0.0004)).toBe(WIDTH_CM_FLOOR);
    expect(fmtWidthCm(0.05)).toBe("0.01");
    const source = box("  schedule openings sizes\n" + openings);
    for (const [width, tag] of [
      ["0.04", "D01 <0.01"],
      ["0.05", "D01 0.01"],
    ]) {
      const labels = texts(sceneOf(source.replace("width 900", `width ${width}`)).nodes);
      expect(labels).toContain(tag);
      expect(labels).not.toContain("D01 0");
    }
    const comma = source.replace("schedule openings sizes", 'sheet text { decimal "," }\n  schedule openings sizes');
    expect(texts(sceneOf(comma.replace("width 900", "width 0.04")).nodes)).toContain("D01 <0,01");
    expect(compile(source.replace("width 900", "width 0.04")).svg).toContain(">D01 &lt;0.01<");
    // The switch goes last so the openings' lint spans are the same bytes in both sources.
    const tiny = box(openings.replace("width 900", "width 0.04") + "  schedule openings sizes\n");
    const plain = tiny.replace("schedule openings sizes", "schedule openings");
    expect(describePlan(tiny)).toEqual(describePlan(plain));
    expect(lint(tiny)).toEqual(lint(plain));
  });

  // RM9.93 (4): the resolve memo keys the sized frames a storey adopts.
  it("keys the adopted tag frames in the resolve memo: different switch, no cache cross-talk", () => {
    const floor = `wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=r at (0,0) size 6000x4000
      ${openings}`;
    const plain = `plan "Memo" { paper A3\nlevel 1 { ${floor} } level 2 { ${floor} }\nschedule openings\n}`;
    const sized = plain.replace("schedule openings", "schedule openings sizes");
    const ir = resolveAll(parse(sized).plan!).levels[0]!.ir;
    const level = { level: 1 };
    const without = extrasKey({ level, sheet: ir.sheet!, stepsBefore: 0 });
    const withTags = extrasKey({ level, sheet: ir.sheet!, stepsBefore: 0, openingTags: openingTagsOf(ir)! });
    expect(withTags).not.toBe(without);
    expect(extrasKey({ level, sheet: ir.sheet!, stepsBefore: 0, openingTags: openingTagsOf(ir)! })).toBe(withTags);
    // Through the memos, in both orders, each result is the cold one.
    const cold = (src: string) => {
      clearCache();
      return compile(src, { noCache: true });
    };
    const want = { plain: cold(plain), sized: cold(sized) };
    clearCache();
    for (const order of [
      ["plain", "sized"],
      ["sized", "plain"],
    ] as const) {
      for (const name of order) {
        const got = compile(name === "plain" ? plain : sized);
        expect(got.pages!.map((p) => p.svg)).toEqual(want[name].pages!.map((p) => p.svg));
      }
    }
  });
});

describe("the byte-identity law — the forms draw, and only draw", () => {
  it("the example's describe(), lint() and diagnostics equal the same plan without the forms", () => {
    const bare = withoutSheetAnnotations(EXAMPLE);
    expect(bare).not.toBe(EXAMPLE);
    const code = bare
      .split("\n")
      .filter((l) => !/^\s*#/.test(l))
      .join("\n");
    expect(code).not.toMatch(/\bnotes\b|schedule openings|\bnumber "|\brevision "/);
    expect(JSON.stringify(describePlan(EXAMPLE))).toBe(JSON.stringify(describePlan(bare)));
    expect(JSON.stringify(lint(EXAMPLE))).toBe(JSON.stringify(lint(bare)));
    expect(JSON.stringify(compile(EXAMPLE, { noCache: true }).diagnostics)).toBe(
      JSON.stringify(compile(bare, { noCache: true }).diagnostics),
    );
    // …and the drawing DID change, so the comparison above is not vacuous.
    expect(compile(EXAMPLE, { noCache: true }).svg).not.toBe(compile(bare, { noCache: true }).svg);
  });

  it("a plan with none of the forms draws no tag, no NOTES and no new title row", () => {
    const s = sceneOf(box(`  door on w at 1000 width 900\n  window on w at 3000 width 1200\n`));
    const all = texts(s.nodes);
    expect(all.some((t) => /^[DW]\d\d$/.test(t))).toBe(false);
    expect(all).not.toContain("NOTES");
    expect(all).not.toContain("DOOR & WINDOW SCHEDULE");
    expect(s.chrome?.titleBlock?.rows.map((r) => r.k) ?? []).not.toContain("DRAWING NO.");
    expect(s.chrome?.tables).toBeUndefined();
  });
});

describe("what the sheet draws", () => {
  it("the title block gains DRAWING NO. and REVISION rows, before SCALE", () => {
    const s = sceneOf(EXAMPLE);
    expect(s.chrome?.titleBlock?.rows).toEqual([
      { k: "PROJECT", v: "Sheet Notes Flat" },
      { k: "DRAWN BY", v: "ArchLang" },
      { k: "DATE", v: "2026-10-13" },
      { k: "DRAWING NO.", v: "A-101" },
      { k: "REVISION", v: "B" },
      { k: "SCALE", v: "1:50" },
    ]);
  });

  it("NOTES draws a numbered row per note, and a `\\n` note continues unnumbered", () => {
    const s = sceneOf(box(`  notes "First" "Second\\nwraps"\n`));
    const t = s.chrome!.tables!.notes!;
    expect(t.lines).toEqual([
      { no: "1.", text: "First" },
      { no: "2.", text: "Second" },
      { no: "", text: "wraps" },
    ]);
    expect(texts(s.nodes)).toEqual(expect.arrayContaining(["NOTES", "1.", "First", "2.", "Second", "wraps"]));
  });

  it("the DOOR & WINDOW SCHEDULE rows are the example's openings, derived", () => {
    expect(openingRows(elementsOf(EXAMPLE)).map(({ id: _id, ...r }) => r)).toEqual([
      { tag: "D01", kind: "door", rooms: "exterior / Living Room", width: "1000", type: "hinged", hand: "left" },
      { tag: "D02", kind: "door", rooms: "Living Room / Bedroom", width: "900", type: "hinged", hand: "left" },
      { tag: "D03", kind: "door", rooms: "Living Room / Study", width: "2000", type: "sliding", hand: "-" },
      { tag: "W01", kind: "window", rooms: "Living Room", width: "1800", type: "window", hand: "-" },
      { tag: "W02", kind: "window", rooms: "Bedroom", width: "1400", type: "window", hand: "-" },
      { tag: "W03", kind: "window", rooms: "Study", width: "1400", type: "window", hand: "-" },
    ]);
  });

  it("the rooms column is describe()'s own answer, room id for room id", () => {
    const d = describePlan(EXAMPLE);
    const name = new Map(d.rooms.map((r) => [r.id, r.label ?? r.id]));
    const rows = openingRows(elementsOf(EXAMPLE));
    for (const door of d.doors) {
      const row = rows.find((r) => r.id === door.id)!;
      expect(row.rooms).toBe(door.between.map((id) => name.get(id) ?? id).join(" / "));
    }
    for (const w of d.windows) {
      const row = rows.find((r) => r.id === w.id)!;
      expect(row.rooms).toBe(w.room === null ? "-" : name.get(w.room));
    }
  });

  it("a window on a wall between two rooms lists both, the one describe() names first", () => {
    const src =
      `plan "W" {\n  units mm\n  wall id=p partition thickness 100 { (0,2000) (4000,2000) }\n` +
      `  room id=a at (0,0) size 4000x2000 label "Office"\n  room id=b at (0,2000) size 4000x2000 label "Lab"\n` +
      `  window id=w on p at 2000 width 1200\n}\n`;
    expect(describePlan(src).windows[0]!.room).toBe("a");
    expect(openingRows(elementsOf(src))[0]!.rooms).toBe("Office / Lab");
  });

  it("a ROOM(S) cell is clipped to its column; a long name never widens the table", () => {
    const long = "A Very Long Room Name That Goes On And On";
    const sOf = (label: string) =>
      sceneOf(box(`  schedule openings\n  door on w at 1000 width 900\n`).replace('label "Hall"', `label "${label}"`));
    const t = sOf(long).chrome!.tables!.openings!;
    const cell = t.rows[0]!.rooms;
    expect(cell.endsWith("...")).toBe(true);
    expect(cell.length).toBeLessThan(`exterior / ${long}`.length);
    expect(t.w).toBe(sOf("Hall").chrome!.tables!.openings!.w);
  });

  it("the sheet fit reserves the new rows: the example's A3 page is not grown", () => {
    const s = sceneOf(EXAMPLE);
    expect(s.sheet?.grown).toBe(false);
    expect(describePlan(EXAMPLE).sheet?.fits).toBe(true);
  });
});

describe("tags — placed from the opening's own shape", () => {
  const tagNodes = (src: string): { tag: string; at: { x: number; y: number }; frame: SceneNode }[] => {
    const nodes = sceneOf(src).nodes;
    const out: { tag: string; at: { x: number; y: number }; frame: SceneNode }[] = [];
    nodes.forEach((n, i) => {
      // A tag's text follows its frame (a circle, or a box); a table's TAG cell follows text.
      const prev = nodes[i - 1];
      const framed = prev !== undefined && (prev.prim.t === "circle" || prev.prim.t === "polygon");
      if (n.layer === "annotations" && n.prim.t === "text" && /^[DW]\d\d$/.test(n.prim.value) && framed)
        out.push({ tag: n.prim.value, at: n.prim.at, frame: prev });
    });
    return out;
  };

  it("every door and window gets exactly one tag, a frame then its text", () => {
    const tags = tagNodes(EXAMPLE);
    expect(tags.map((t) => t.tag)).toEqual(["D01", "D02", "D03", "W01", "W02", "W03"]);
    for (const t of tags.filter((x) => x.tag.startsWith("D"))) expect(t.frame.prim.t).toBe("circle");
    for (const t of tags.filter((x) => x.tag.startsWith("W"))) expect(t.frame.prim.t).toBe("polygon");
  });

  it("a door tag sits past a jamb (never in front of the doorway) and outside its leaf's quarter-disc", () => {
    const els = elementsOf(EXAMPLE);
    const doors = els.filter((e): e is RDoor => e.kind === "door");
    const tags = tagNodes(EXAMPLE).filter((t) => t.tag.startsWith("D"));
    doors.forEach((d, i) => {
      const c = tags[i]!.frame.prim as { t: "circle"; center: { x: number; y: number }; r: number };
      const dir = segmentDirAt(d.host!, d.at);
      const along = (c.center.x - d.at.x) * dir.x + (c.center.y - d.at.y) * dir.y;
      // The whole circle lies beyond a jamb, so it is clear of the passage.
      expect(Math.abs(along) - c.r).toBeGreaterThan(d.width / 2);
      const s = doorSwing(d);
      if (s) {
        // Outside the disc of radius `width` about the hinge, or behind the hinge.
        const hx = c.center.x - s.hinge.x;
        const hy = c.center.y - s.hinge.y;
        const toFar = { x: s.farJamb.x - s.hinge.x, y: s.farJamb.y - s.hinge.y };
        const behind = hx * toFar.x + hy * toFar.y < 0;
        expect(behind || Math.hypot(hx, hy) - c.r > d.width).toBe(true);
      }
    });
  });

  it("a window tag sits on the face with floor — inside the building, away from the dims", () => {
    for (const t of tagNodes(EXAMPLE).filter((x) => x.tag.startsWith("W"))) {
      expect(t.at.x).toBeGreaterThan(0);
      expect(t.at.x).toBeLessThan(9000);
      expect(t.at.y).toBeGreaterThan(0);
      expect(t.at.y).toBeLessThan(6000);
    }
    // The exterior front door swings IN, so its tag is inside too (the free face is outside).
    const d01 = tagNodes(EXAMPLE).find((t) => t.tag === "D01")!;
    expect(d01.at.y).toBeGreaterThan(0);
  });
});

describe("hand — read off the drawn leaf, not the traversal word", () => {
  const door = (wall: string, hinge: string, swing: string): RDoor =>
    elementsOf(
      `plan "H" {\n  units mm\n  wall id=w partition thickness 100 { ${wall} }\n` +
        `  room id=a at (0,0) size 4000x2000\n  room id=b at (0,2000) size 4000x2000\n` +
        `  door id=d at (2000,2000) width 900 wall w hinge ${hinge} swing ${swing}\n}\n`,
    ).find((e): e is RDoor => e.kind === "door")!;

  it("reversing the wall's points with the hinge word flipped draws the same door, and reads the same hand", () => {
    const fwd = door("(0,2000) (4000,2000)", "left", "in");
    const rev = door("(4000,2000) (0,2000)", "right", "out");
    expect(doorSwing(fwd)).toEqual(doorSwing(rev));
    expect(doorHand(fwd)).toBe(doorHand(rev));
  });

  it("the other hinge is the other hand", () => {
    expect(doorHand(door("(0,2000) (4000,2000)", "left", "in"))).not.toBe(
      doorHand(door("(0,2000) (4000,2000)", "right", "in")),
    );
  });

  it("a mirrored `place` swaps the hand; a quarter-turn does not", () => {
    const placed = (frame: string): string =>
      openingRows(
        elementsOf(
          `plan "M" {\n  units mm\n  component c() {\n` +
            `    wall id=w partition thickness 100 { (0,2000) (4000,2000) }\n` +
            `    room id=a at (0,0) size 4000x2000\n    room id=b at (0,2000) size 4000x2000\n` +
            `    door id=d at (2000,2000) width 900 wall w hinge left swing in\n  }\n` +
            `  place c() as u at (0,0)${frame}\n}\n`,
        ),
      )[0]!.hand;
    const base = placed("");
    expect(base).toMatch(/^(left|right)$/);
    expect(placed(" rotate 90")).toBe(base);
    expect(placed(" mirror x")).not.toBe(base);
  });

  it("a non-hinged door has no hand", () => {
    const els = elementsOf(box(`  door sliding on w at 1000 width 900\n`));
    expect(openingRows(els)[0]!.hand).toBe("-");
  });
});

describe("budgets and round-trips", () => {
  it("the drawing budget counts at least what the tags and tables draw", () => {
    const src = EXAMPLE;
    const ir = resolve(parse(src).plan!).ir;
    const withForms = storeyPassUnits(ir, BUILTIN_REGISTRY);
    const bareIr = resolve(parse(withoutSheetAnnotations(src)).plan!).ir;
    const without = storeyPassUnits(bareIr, BUILTIN_REGISTRY);
    const drawn = sceneOf(src).nodes.length - sceneOf(withoutSheetAnnotations(src)).nodes.length;
    expect(withForms - without).toBeGreaterThanOrEqual(drawn);
    expect(drawBudgetDiagnostic([{ ir }], BUILTIN_REGISTRY, undefined)).toBeUndefined();
  });

  it("a huge NOTES list is refused by the drawing budget, not drawn", () => {
    const many = Array.from({ length: 2000 }, (_, i) => `"n${i}"`).join(" ");
    const src = box(`  notes ${Array.from({ length: 100 }, () => many).join("\n  notes ")}\n`);
    const out = compile(src, { noCache: true });
    expect(out.diagnostics.map((d) => d.code)).toContain("E_DRAWING_LIMIT");
  });

  it("Plan JSON round-trips the title block's number and revision", () => {
    const src = `plan "J" {\n  units mm\n  room id=r at (0,0) size 3000x3000\n  title { project "J" number "A-7" revision "C" }\n}\n`;
    const { json } = planToJson(src);
    expect(json?.title).toEqual({ project: "J", number: "A-7", revision: "C" });
    const back = planFromJson(json);
    expect(back.diagnostics).toEqual([]);
    expect(back.ast?.title).toMatchObject({ project: "J", number: "A-7", revision: "C" });
  });
});

describe("NOTES — a fixed column: text adds rows, never width", () => {
  const viewBox = (svg: string): number[] => /viewBox="([^"]+)"/.exec(svg)![1]!.split(" ").map(Number);
  const withNote = (note: string): string => EXAMPLE.replace(/(\n {2}notes "Door hand[^\n]*)/, `$1\n  notes "${note}"`);

  it("wrapNote breaks at spaces, keeps `\\n` breaks, cuts an over-long word, never splits a surrogate pair", () => {
    expect(wrapNote("aa bb cc dd", 5)).toEqual(["aa bb", "cc dd"]);
    expect(wrapNote("aa  bb\ncc", 10)).toEqual(["aa bb", "cc"]);
    expect(wrapNote("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
    for (const line of wrapNote("😀😀😀😀😀", 3)) expect(line).not.toMatch(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
    expect(wrapNote("", 5)).toEqual([""]);
  });

  it("a cut never starts a line with a combining mark (it stays on its base letter)", () => {
    const lines = wrapNote("é".repeat(20), 5);
    expect(lines.join("")).toBe("é".repeat(20));
    for (const line of lines) expect(line).not.toMatch(/^[̀-ͯ]/);
  });

  it("a run of combining marks or lone low surrogates is still cut at the width — no line is ever unbounded", () => {
    const W = NOTE_LINE_CHARS;
    const mark = "́";
    const cases = [mark.repeat(10_000), `ab${mark.repeat(300)} cd`, "\udc00".repeat(500), `x${"\udc00".repeat(130)}`];
    for (const note of cases) {
      const lines = wrapNote(note);
      for (const l of lines) expect(l.length).toBeLessThanOrEqual(W);
      // Nothing lost (spaces aside), and no phantom empty line after a word cut at the width.
      expect(lines.join("").replace(/ /g, "")).toBe(note.replace(/ /g, ""));
      expect(lines.every((l) => l !== "")).toBe(true);
    }
    expect(wrapNote(mark.repeat(10_000)).length).toBe(Math.ceil(10_000 / W));
    expect(wrapNote("x".repeat(2 * W))).toEqual(["x".repeat(W), "x".repeat(W)]);
    // A real surrogate pair is still never split, even inside a run of marks.
    for (const l of wrapNote(`${mark.repeat(W - 1)}😀${mark.repeat(W)}`))
      expect(l).not.toMatch(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
  });

  it("the count is wrapNote's line count, over generated notes with mark runs, pairs and lone surrogates", () => {
    // A fixed-seed generator (no randomness in a test): spaces, newlines, letters, combining
    // marks, emoji pairs, lone low surrogates, in runs of every length.
    let seed = 12345;
    const next = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const pieces = [" ", "\n", "a", "word", "́", "́".repeat(80), "😀", "\udc00", "\udc00".repeat(70), "x".repeat(120)];
    for (let k = 0; k < 300; k++) {
      let note = "";
      for (let j = next(40); j > 0; j--) note += pieces[next(pieces.length)];
      const lines = wrapNote(note);
      expect(noteLineCount([note], Number.POSITIVE_INFINITY)).toBe(lines.length);
      for (const l of lines) expect(l.length).toBeLessThanOrEqual(NOTE_LINE_CHARS);
    }
  });

  it("a note of 2,000,000 combining marks is refused like any note past the cap", () => {
    const out = compile(box(`  notes "${"́".repeat(2_000_000)}"\n`), { noCache: true });
    expect(out.diagnostics.map((d) => d.code)).toContain("E_DRAWING_LIMIT");
    expect(out.svg).toBe("");
  });

  it("counting stops at the cap: a 2,000,000-character note costs one past the cap to count", () => {
    expect(noteLineCount(["z".repeat(2_000_000)])).toBe(MAX_NOTE_LINES + 1);
    expect(noteLineCount(["a b"], 1)).toBe(1);
    // …and the count agrees with the drawn lines below the cap.
    const note = "word ".repeat(300);
    expect(noteLineCount([note])).toBe(wrapNote(note).length);
  });

  it("a 254-character note on the example sheet wraps, is counted by the fit, and does not grow the A3 page", () => {
    const note = Array.from({ length: 40 }, (_, i) => `word${i}`)
      .join(" ")
      .slice(0, 254);
    const src = withNote(note);
    const s = sceneOf(src);
    expect(s.chrome!.tables!.notes!.lines.length).toBeGreaterThan(5);
    expect(s.sheet?.grown).toBe(false);
    expect(describePlan(src).sheet?.fits).toBe(true);
    // The table is exactly as wide as with the short notes alone.
    expect(s.chrome!.tables!.notes!.w).toBe(sceneOf(EXAMPLE).chrome!.tables!.notes!.w);
  });

  it("a note at the line cap draws a page no wider than the example's, inside the modelling range", () => {
    const note = "x".repeat(NOTE_LINE_CHARS * (MAX_NOTE_LINES - 10));
    const out = compile(withNote(note), { noCache: true });
    expect(out.errors).toEqual([]);
    const [, , w, h] = viewBox(out.svg);
    expect(w).toBe(viewBox(compile(EXAMPLE, { noCache: true }).svg)[2]);
    expect(h).toBeLessThan(MODEL_RANGE_MM);
  });

  it("a 2,000,000-character note is a Diagnostic, never a drawing (and a 20 KB one too)", () => {
    for (const n of [2_000_000, 20_000]) {
      const out = compile(withNote("y".repeat(n)), { noCache: true });
      expect(out.diagnostics.map((d) => d.code)).toContain("E_DRAWING_LIMIT");
      expect(out.svg).not.toMatch(/viewBox="[^"]*\d{9}/);
    }
    expect(noteLineCount(["y".repeat(20_000)])).toBeGreaterThan(MAX_NOTE_LINES);
  });
});

describe("tags — clear of every other opening on the wall", () => {
  // The red-team repro: two 800 mm doors 200 mm apart on one partition.
  const ADJ = `plan "Adj" {
  units mm
  schedule openings
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (0,2000) (6000,2000) }
  room id=a at (0,0) size 6000x2000 label "Hall"
  room id=b at (0,2000) size 6000x2000 label "Bed 1"
  door id=d1 on p at 2400 width 800 hinge right swing in
  door id=d2 on p at 3400 width 800 hinge left swing out
  window on s at 1000 width 1200
  window on s at 5000 width 1200
}
`;

  /** Axis-aligned bounds of what one element draws, from the annotated scene. */
  const drawnBox = (nodes: readonly SceneNode[], id: string) => {
    const pts: { x: number; y: number }[] = [];
    for (const n of nodes) {
      if (n.elementId !== id) continue;
      const p = n.prim;
      if (p.t === "polygon") pts.push(...p.pts);
      else if (p.t === "line") pts.push(p.a, p.b);
      else if (p.t === "arc") pts.push(p.start, p.end, p.center);
    }
    const xs = pts.map((q) => q.x);
    const ys = pts.map((q) => q.y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };

  it("neither door's tag lands on the other door's leaf, swing or doorway, nor on the other tag", () => {
    const { scene, errors } = compile(ADJ, { noCache: true, annotate: true });
    expect(errors).toEqual([]);
    const nodes = scene!.nodes;
    const circles = nodes.filter((n) => n.layer === "annotations" && n.prim.t === "circle");
    expect(circles).toHaveLength(2);
    const [c1, c2] = circles.map((n) => n.prim as { t: "circle"; center: { x: number; y: number }; r: number });
    const tagBox = (c: { center: { x: number; y: number }; r: number }) => ({
      x0: c.center.x - c.r,
      x1: c.center.x + c.r,
      y0: c.center.y - c.r,
      y1: c.center.y + c.r,
    });
    const overlaps = (a: ReturnType<typeof tagBox>, b: ReturnType<typeof tagBox>) =>
      a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    expect(overlaps(tagBox(c1!), drawnBox(nodes, "d2"))).toBe(false);
    expect(overlaps(tagBox(c2!), drawnBox(nodes, "d1"))).toBe(false);
    expect(overlaps(tagBox(c1!), tagBox(c2!))).toBe(false);
  });

  it("three 900 doors at 1000 pitch, mixed hands: no tag on another door's ink or on another tag", () => {
    // The red-team round-2 case: every first-row place conflicts somewhere, and the tag must
    // still find an ink-free place rather than trade one conflict for another.
    const src = ADJ.replace(
      /\n {2}door id=d1[^\n]*\n {2}door id=d2[^\n]*/,
      "\n  door id=d1 on p at 1500 width 900 hinge right swing in\n  door id=d2 on p at 2500 width 900 hinge left swing out\n  door id=d3 on p at 3500 width 900 hinge right swing in",
    );
    const { scene, errors } = compile(src, { noCache: true, annotate: true });
    expect(errors).toEqual([]);
    const nodes = scene!.nodes;
    const tags = nodes
      .filter((n) => n.layer === "annotations" && n.prim.t === "circle")
      .map((n) => n.prim as { center: { x: number; y: number }; r: number })
      .map((c) => ({ x0: c.center.x - c.r, x1: c.center.x + c.r, y0: c.center.y - c.r, y1: c.center.y + c.r }));
    expect(tags).toHaveLength(3);
    const overlaps = (a: (typeof tags)[number], b: (typeof tags)[number]) =>
      a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    const ids = ["d1", "d2", "d3"];
    tags.forEach((t, i) => {
      for (const [j, id] of ids.entries())
        if (j !== i) expect(overlaps(t, drawnBox(nodes, id)), `D0${i + 1} on ${id}`).toBe(false);
      for (const [j, o] of tags.entries()) if (j !== i) expect(overlaps(t, o)).toBe(false);
    });
  });

  it("with the neighbour removed, D01 keeps its first choice — the avoidance only moves a tag that must move", () => {
    const alone = ADJ.replace(/\n {2}door id=d2[^\n]*/, "");
    const at = (src: string) =>
      (
        sceneOf(src).nodes.find((n) => n.layer === "annotations" && n.prim.t === "circle")!.prim as {
          center: { x: number; y: number };
        }
      ).center;
    const first = at(alone);
    // Beside the hinge jamb (d1 hinges right, so toward +x of 2400 + 400), off the free face.
    expect(first.x).toBeGreaterThan(2800);
    expect(at(ADJ)).not.toEqual(first);
  });
});
