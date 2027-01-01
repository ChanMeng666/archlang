/**
 * Multi-storey `level` blocks: one drawing per storey.
 *
 * The contract this suite pins:
 *  - a plan with NO `level` block compiles byte-identically (the whole shipped corpus);
 *  - a plan is either single-storey or entirely levels (`E_LEVEL_MIX`), numbers are unique
 *    (`E_LEVEL_DUP`), and a nested `level` is `E_LEVEL_NEST`;
 *  - settings/`let`/`set`/components outside the levels apply to EVERY level, and one
 *    building gets ONE sheet + one scale;
 *  - ids are unique per level, so the same id on two storeys is legal (vertical identity);
 *  - `compile().pages` is append-only, ascending, and `svg === pages[0].svg`;
 *  - `describe()`'s top-level facts are the LOWEST storey, with `levels[]` appended;
 *  - diagnostics aggregate across storeys, each tagged with its `level`;
 *  - `repair()` recurses into level bodies (a fault on the top floor is never silent).
 */

import { exampleNames } from "./helpers/corpus.js";
import { runArch } from "./helpers/cli.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, repair, resolve, resolveAll, levelBlocks } from "../src/index.js";
import { parse } from "../src/parser.js";
import { LEVEL_MIX_STAYS_OUTSIDE, LEVEL_SHARED_KINDS, PLAN_SETTING_KEYWORDS } from "../src/ast.js";
import { BUILTIN_DEFS } from "../src/elements/defs.js";

const TWO_STOREY = readFileSync("examples/two-storey.arch", "utf8");

/** A minimal two-level plan: same shell on both floors, one room each. */
const shell = (label: string) =>
  `wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n` +
  `room id=r at (0,0) size 4000x3000 label "${label}"`;
const TWO_LEVELS = `plan "P" {
  units mm
  level 1 "Ground" { ${shell("Down")} }
  level 2 "Upper" { ${shell("Up")} }
}`;

suite("v1.21 levels — parsing + the either/or shape", () => {
  it('parses `level <n> ["Name"] { … }` into ascending storeys', () => {
    const { plan, diagnostics } = parse(`plan "P" {\n  level 2 "Upper" { }\n  level 1 "Ground" { }\n}`);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    // Source order in the AST, drawing order from `levelBlocks`.
    expect(plan!.body.map((s) => s.kind)).toEqual(["level", "level"]);
    expect(levelBlocks(plan!).map((l) => [l.level, l.name])).toEqual([
      [1, "Ground"],
      [2, "Upper"],
    ]);
  });

  it("accepts 0 and negative storeys (basements), and rejects a fractional one", () => {
    const ok = parse(`plan "P" {\n  level -1 "Basement" { }\n  level 0 { }\n}`);
    expect(ok.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(levelBlocks(ok.plan!).map((l) => l.level)).toEqual([-1, 0]);

    const bad = compile(`plan "P" { level 1.5 { } }`, { noCache: true });
    expect(bad.errors.length).toBeGreaterThan(0);
    expect(bad.diagnostics[0]!.message).toMatch(/whole number/);
  });

  it("E_LEVEL_MIX: a drawable statement beside a level block, spanned on the offender", () => {
    const src = `plan "P" {\n  room at (0,0) size 3000x3000\n  level 1 { ${shell("A")} }\n}`;
    const r = compile(src, { noCache: true });
    const mix = r.diagnostics.filter((d) => d.code === "E_LEVEL_MIX");
    expect(mix).toHaveLength(1);
    expect(src.slice(mix[0]!.span!.start, mix[0]!.span!.end)).toBe("room at (0,0) size 3000x3000");
    expect(r.svg).toBe("");
  });

  it("E_LEVEL_MIX also covers scripting that DRAWS (for/strip/component call)", () => {
    for (const stmt of [
      "for i in 0..2 { room at (0,0) size 100x100 }",
      "strip right at (0,0) gap 0 height 100 { room size 100 }",
      "box()",
    ]) {
      const src = `plan "P" {\n  component box() { room at (0,0) size 100x100 }\n  ${stmt}\n  level 1 { ${shell("A")} }\n}`;
      expect(compile(src, { noCache: true }).diagnostics.some((d) => d.code === "E_LEVEL_MIX")).toBe(true);
    }
  });

  it("no E_LEVEL_MIX for the plan-global scope (`let`/`set`) or the settings", () => {
    const src = `plan "P" {
      units mm
      grid 50
      paper A4 landscape
      north up
      dims auto overall
      let T = 200
      set door(swing: out)
      component box(x) { room at (x,0) size 1000x1000 }
      title { project "P" }
      level 1 { wall exterior thickness T { (0,0) (4000,0) (4000,3000) (0,3000) close } box(0) }
    }`;
    const r = compile(src, { noCache: true });
    expect(r.diagnostics.filter((d) => d.code === "E_LEVEL_MIX")).toEqual([]);
    expect(r.errors).toEqual([]);
  });

  it("`notes` is a plan-level setting beside the levels, and E_LEVEL_MIX's remedy names it", () => {
    const src = `plan "P" {
      notes "Do not scale."
      level 1 { wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close } }
    }`;
    const r = compile(src, { noCache: true });
    expect(r.diagnostics.filter((d) => d.code === "E_LEVEL_MIX")).toEqual([]);
    expect(r.errors).toEqual([]);
    expect(ERROR_CATALOG.E_LEVEL_MIX?.fix).toContain("`notes`");
  });

  // RR.3: the remedy's list of what stays outside the levels is derived, not typed. The parser's
  // plan-body switch is the source of truth for the settings: a new `case` that is not a body
  // statement and not named in `PLAN_SETTING_KEYWORDS` fails here, as does a shared kind or a
  // plan-level-only element the remedy does not name.
  it("E_LEVEL_MIX's remedy names every plan-level form the parser lets sit beside the levels", () => {
    const parser = readFileSync("src/parser.ts", "utf8").replace(/\r\n/g, "\n");
    const from = parser.indexOf("plan.sheetText = this.#parseSheetText(plan, start);");
    const to = parser.indexOf("plan.body.push(this.#parseOneBodyStatement(plan.components));", from);
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    const cases = [...parser.slice(from, to).matchAll(/case "([A-Za-z]+)":/g)].map((m) => m[1]!);
    // Declarations and body statements the switch reads, which the remedy names apart or which draw.
    const notSettings = new Set(["component", "import", "strip", "level"]);
    const settings = cases.filter((c) => !notSettings.has(c));
    expect(settings.length).toBeGreaterThan(10);
    // `sheet text` and `datum level` are two words, read before the switch.
    expect([...settings, "sheet text", "datum level"].sort()).toEqual([...PLAN_SETTING_KEYWORDS].sort());

    // RR.11: the parser's message, the catalogue remedy and the language reference's § Levels list
    // each name every form; the first two read one phrase, the docs list is checked here.
    const message = compile(`plan "P" {\n  room at (0,0) size 1000x1000\n  level 1 { ${shell("A")} }\n}`, {
      noCache: true,
    }).diagnostics.find((d) => d.code === "E_LEVEL_MIX")?.message;
    expect(message).toBeDefined();
    const ref = readFileSync("docs/language-reference.md", "utf8").replace(/\r\n/g, "\n");
    const levels = ref.indexOf("\n## Levels");
    const listFrom = ref.indexOf("stays outside (and applies to **every** level):", levels);
    const listTo = ref.indexOf("\n\n", ref.indexOf("\n- ", listFrom));
    expect(levels).toBeGreaterThan(0);
    expect(listFrom).toBeGreaterThan(levels);
    expect(listTo).toBeGreaterThan(listFrom);
    const docsList = ref.slice(listFrom, listTo);

    const planLevelOnly = BUILTIN_DEFS.filter((d) => d.planLevelOnly).map((d) => d.kind);
    expect(planLevelOnly.length).toBeGreaterThan(0);
    // `assign` is `set`'s re-binding, `error` an already-reported parse error, `level` the storey itself.
    const shared = LEVEL_SHARED_KINDS.filter((k) => !["assign", "error", "level"].includes(k));
    const forms = [...PLAN_SETTING_KEYWORDS, "component", "import", ...shared, ...planLevelOnly];
    for (const [where, text] of [
      ["the shared phrase", LEVEL_MIX_STAYS_OUTSIDE],
      ["the catalogue remedy", ERROR_CATALOG.E_LEVEL_MIX?.fix ?? ""],
      ["the parser message", message ?? ""],
      ["the language reference's § Levels list", docsList],
    ] as const) {
      for (const k of forms) {
        // `keep` is named as `keep stacked`, the only form allowed there.
        const named = k === "keep" ? "`keep stacked`" : `\`${k}\``;
        expect(text.includes(named), `${where} does not name ${named}`).toBe(true);
      }
    }
    expect(ERROR_CATALOG.E_LEVEL_MIX?.fix).toContain(LEVEL_MIX_STAYS_OUTSIDE);
    expect(message).toContain(LEVEL_MIX_STAYS_OUTSIDE);
  });

  it("E_LEVEL_DUP: the same storey number twice (the second one is flagged)", () => {
    const r = compile(`plan "P" {\n  level 1 { ${shell("A")} }\n  level 1 { ${shell("B")} }\n}`, { noCache: true });
    const dup = r.diagnostics.filter((d) => d.code === "E_LEVEL_DUP");
    expect(dup).toHaveLength(1);
    expect(dup[0]!.relatedSpans?.[0]?.message).toMatch(/first declared here/);
  });

  it("E_LEVEL_NEST: a `level` inside a block or a component", () => {
    for (const src of [
      `plan "P" { level 1 { level 2 { } } }`,
      `plan "P" { component c() { level 1 { } } level 1 { ${shell("A")} } }`,
      `plan "P" { if true { level 1 { } } level 1 { ${shell("A")} } }`,
    ]) {
      expect(compile(src, { noCache: true }).diagnostics.some((d) => d.code === "E_LEVEL_NEST")).toBe(true);
    }
  });
});

suite("v1.21 levels — per-level resolution", () => {
  it("shared settings and plan-global bindings apply to EVERY level", () => {
    const src = `plan "P" {
      grid 50
      paper A3 landscape
      scale 1:100
      let W = 4000
      level 1 { wall exterior thickness 200 { (0,0) (W,0) (W,3000) (0,3000) close } room id=r at (0,0) size W x 3000 }
      level 2 { wall exterior thickness 200 { (0,0) (W,0) (W,3000) (0,3000) close } room id=r at (0,0) size W x 3000 }
    }`;
    const { levels } = resolveAll(parse(src).plan!);
    expect(levels).toHaveLength(2);
    for (const l of levels) {
      expect(l.ir.grid).toBe(50);
      expect(l.ir.scale).toBe("1:100");
      expect(l.ir.sheet?.size).toBe("A3");
      // `let W` reached the level body.
      expect(l.ir.elements.find((e) => e.kind === "room")).toMatchObject({ size: { w: 4000 } });
    }
  });

  it("one building = one sheet: auto-fit picks ONE scale for every storey", () => {
    // A big ground floor and a small upper floor. Resolved separately, auto-fit would give
    // the small floor a finer scale; the shared sheet must not let that happen.
    const src = `plan "P" {
      paper A4 landscape
      level 1 { wall exterior thickness 200 { (0,0) (18000,0) (18000,12000) (0,12000) close } room at (0,0) size 18000x12000 }
      level 2 { wall exterior thickness 200 { (0,0) (3000,0) (3000,2000) (0,2000) close } room at (0,0) size 3000x2000 }
    }`;
    const { levels } = resolveAll(parse(src).plan!);
    const denoms = levels.map((l) => l.ir.sheet!.denom);
    expect(new Set(denoms).size).toBe(1);
    expect(levels.map((l) => l.ir.scale)).toEqual([`1:${denoms[0]}`, `1:${denoms[0]}`]);
  });

  it("W_SCALE_OVERFLOW is raised ONCE for the building, not once per page", () => {
    const src = `plan "P" {
      paper A4 landscape
      scale 1:20
      level 1 { wall exterior thickness 200 { (0,0) (18000,0) (18000,12000) (0,12000) close } room at (0,0) size 18000x12000 }
      level 2 { wall exterior thickness 200 { (0,0) (18000,0) (18000,12000) (0,12000) close } room at (0,0) size 18000x12000 }
    }`;
    const over = compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "W_SCALE_OVERFLOW");
    expect(over).toHaveLength(1);
    // It describes the BUILDING, so it carries no storey.
    expect(over[0]!.level).toBeUndefined();
  });

  it("ids are unique per level: the same id on two storeys is legal (vertical identity)", () => {
    const r = compile(TWO_LEVELS, { noCache: true });
    expect(r.errors).toEqual([]);
    expect(r.diagnostics.filter((d) => d.code === "E_DUP_ID")).toEqual([]);
    for (const p of r.pages!) expect(p.scene).toBeDefined();
    // …and a duplicate WITHIN one level is still an error.
    const dup = compile(`plan "P" { level 1 { room id=r at (0,0) size 100x100 room id=r at (0,0) size 100x100 } }`, {
      noCache: true,
    });
    expect(dup.diagnostics.some((d) => d.code === "E_DUP_ID")).toBe(true);
  });

  it("auto-id counters restart per level", () => {
    const { levels } = resolveAll(parse(TWO_LEVELS).plan!);
    const wallIds = levels.map((l) => l.ir.walls.map((w) => w.id));
    expect(wallIds[0]).toEqual(wallIds[1]);
  });

  it("`resolve()` on a multi-storey AST yields the LOWEST storey plus every diagnostic", () => {
    const { plan } = parse(TWO_LEVELS);
    const one = resolve(plan!);
    const all = resolveAll(plan!);
    expect(one.ir).toBe(all.levels[0]!.ir);
    expect(one.diagnostics).toEqual(all.diagnostics);
  });
});

suite("v1.21 levels — compile().pages", () => {
  it("pages are ascending, carry name + scene, and page 1 IS `svg`/`scene`", () => {
    const r = compile(TWO_LEVELS, { noCache: true });
    expect(r.errors).toEqual([]);
    expect(r.pages!.map((p) => p.level)).toEqual([1, 2]);
    expect(r.pages!.map((p) => p.name)).toEqual(["Ground", "Upper"]);
    expect(r.svg).toBe(r.pages![0]!.svg);
    expect(r.scene).toBe(r.pages![0]!.scene);
    // The storeys really are different drawings.
    expect(r.pages![1]!.svg).not.toBe(r.pages![0]!.svg);
  });

  it("`pages` is absent for a single-storey plan and for a broken one", () => {
    expect(compile(`plan "P" { ${shell("A")} }`, { noCache: true })).not.toHaveProperty("pages");
    expect(compile(`plan "P" { level 1 { room at (0,0) size 0x0 } }`, { noCache: true }).pages).toBeUndefined();
  });

  it("every page carries a LEVEL row in its title block", () => {
    const r = compile(TWO_LEVELS, { noCache: true });
    const rows = r.pages!.map((p) => p.scene.chrome!.titleBlock!.rows.find((x) => x.k === "LEVEL")!.v);
    expect(rows).toEqual(["1 — Ground", "2 — Upper"]);
    // A single-storey plan gets no LEVEL row (and, with no title, no title block at all).
    const single = compile(`plan "P" { ${shell("A")} }`, { noCache: true });
    expect(single.scene!.chrome!.titleBlock).toBeNull();
  });

  it("is deterministic: two compiles are byte-equal, page for page", () => {
    const a = compile(TWO_STOREY, { noCache: true });
    const b = compile(TWO_STOREY, { noCache: true });
    expect(a.pages!.map((p) => p.svg)).toEqual(b.pages!.map((p) => p.svg));
  });
});

suite("v1.21 levels — describe()/lint() per storey", () => {
  it("top-level facts are the lowest storey; `levels[]` carries every one", () => {
    const s = describePlan(TWO_STOREY);
    expect(s.ok).toBe(true);
    expect(s.levels!.map((l) => [l.level, l.name])).toEqual([
      [1, "Ground floor"],
      [2, "First floor"],
    ]);
    const first = s.levels![0]!;
    expect(s.rooms).toEqual(first.rooms);
    // The top-level totals are the lowest storey's, plus the BUILDING figures no storey
    // carries: the gross internal area (PS4.4) and the floor area (RM9.2) over every storey.
    const { gross_internal_area_all_levels_m2: building, floor_area_all_levels_m2: floorAll, ...storey } = s.totals;
    expect(storey).toEqual(first.totals);
    expect(floorAll).toBe(Math.round(s.levels!.reduce((n, l) => n + l.totals.floor_area_m2, 0) * 100) / 100);
    expect(building).toBe(
      Math.round(s.levels!.reduce((n, l) => n + (l.totals.gross_internal_area_m2 ?? 0), 0) * 100) / 100,
    );
    expect(s.input_graph).toEqual(first.input_graph);
    // Each storey is summarized with the full single-plan shape.
    const upper = s.levels![1]!;
    expect(upper.rooms.map((r) => r.id)).toEqual(["landing", "bath", "bed1", "bed2"]);
    // The upper storey has NO exterior door of its own — its own door access graph says
    // so, honestly — and is reached by the stair instead. `access` stays a
    // per-storey fact; the cross-storey answer lives in the building's `vertical` block.
    expect(upper.access.hasEntrance).toBe(false);
    expect(s.vertical!.reachable_levels).toEqual([1, 2]);
    expect(upper.caption).toContain("Bedroom 1");
  });

  it("RM9.2: on three storeys the caption, every page's <desc> and the text header state the building's total", async () => {
    // Three storeys with different room counts, areas, openings and names (24 + 12 + 18 m²), so a
    // figure taken from the wrong storey, or one storey's repeated, cannot pass.
    const wall = "wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
    const THREE = `plan "P" {
  units mm
  level 1 "Ground" {
    ${wall}
    room id=a at (0,0) size 3000x4000 label "Hall"
    room id=b at (3000,0) size 3000x4000 label "Living"
    door id=front on s at 1500 width 900
    window id=w1 on s at 4500 width 1200
  }
  level 2 {
    ${wall}
    room id=c at (0,0) size 6000x2000 label "Studio"
  }
  level 3 "Attic" {
    ${wall}
    room id=d at (0,0) size 2000x3000 label "Store"
    room id=e at (2000,0) size 2000x3000 label "Den"
    room id=f at (4000,0) size 2000x3000 label "Nook"
    window id=w3 on s at 1000 width 900
    window id=w4 on s at 5000 width 900
  }
}`;
    const s = describePlan(THREE);
    expect(s.totals.floor_area_m2).toBe(24);
    expect(s.totals.floor_area_all_levels_m2).toBe(54);
    // The key follows the building's gross internal area, and is only on the whole-plan totals.
    expect(Object.keys(s.totals).slice(3, 7)).toEqual([
      "floor_area_m2",
      "gross_internal_area_m2",
      "gross_internal_area_all_levels_m2",
      "floor_area_all_levels_m2",
    ]);
    for (const l of s.levels!) expect(l.totals).not.toHaveProperty("floor_area_all_levels_m2");
    // Every figure of a storey (rooms, area, doors, windows, entrance) is inside its level's clause.
    const head = `"P" — a 3-level floor plan, 6 rooms, 54 m² total`;
    expect(s.levels!.map((l) => l.caption)).toEqual([
      `${head}; level 1 "Ground" (2 rooms, 24 m², 1 door, 1 window; entrance via front): Hall (12 m²), Living (12 m²).`,
      `${head}; level 2 (1 room, 12 m²): Studio (12 m²).`,
      `${head}; level 3 "Attic" (3 rooms, 18 m², 2 windows): Store (6 m²), Den (6 m²), Nook (6 m²).`,
    ]);
    expect(s.caption).toBe(s.levels![0]!.caption);
    // Each page's accessible <desc> is that storey's caption, its way in said in words (backlog
    // A.3: it is read aloud, so `front` is "the door to Hall"); `svg` is page 1.
    const c = compile(THREE, { noCache: true, accessible: true });
    const desc = (svg: string) => svg.slice(svg.indexOf('<desc id="arch-desc">') + 21, svg.indexOf("</desc>"));
    const captions = describePlan(THREE, { captionAreaBasis: true }).levels!.map((l) => l.caption);
    expect(captions[0]).toContain("entrance via front)");
    expect(c.pages!.map((p) => desc(p.svg))).toEqual(
      captions.map((t) => t.replace("entrance via front)", "entrance via the door to Hall)").replaceAll('"', "&quot;")),
    );
    expect(desc(c.svg)).toBe(desc(c.pages![0]!.svg));
    // `arch describe`: the building first, then the storey in view, by its number and name.
    const building = "P — 3 levels, 6 room(s), 54 m²";
    expect((await runArch(["describe", "-"], { input: THREE })).stdout.split("\n")[0]).toBe(
      `${building}; level 1 "Ground": 2 room(s), 24 m²`,
    );
    const at = async (n: number) =>
      (await runArch(["describe", "-", "--level", String(n)], { input: THREE })).stdout.split("\n")[0];
    expect(await at(2)).toBe(`${building}; level 2: 1 room(s), 12 m² (showing 1)`);
    expect(await at(3)).toBe(`${building}; level 3 "Attic": 3 room(s), 18 m² (showing 3)`);
  });

  it("RM9.2: a single-storey plan's caption, <desc> (its way in in words, backlog A.3), totals and header are as before", async () => {
    const one =
      `plan "P" { ${shell("Only")}\n  door id=front on w at 1000 width 900\n  window id=w1 on w at 3000 width 900 }`.replace(
        "wall exterior",
        "wall id=w exterior",
      );
    const s = describePlan(one);
    expect(s.caption).toBe(
      `"P" — a 1-room floor plan, 12 m² total: Only (12 m²); 1 door, 1 window, entrance via front.`,
    );
    expect(s.totals).not.toHaveProperty("floor_area_all_levels_m2");
    expect(compile(one, { noCache: true, accessible: true }).svg).toContain(
      `<desc id="arch-desc">&quot;P&quot; — a 1-room floor plan, 12 m² to wall centrelines total: Only (10.64 m² net); 1 door, 1 window, entrance via the door to Only.</desc>`,
    );
    expect((await runArch(["describe", "-"], { input: one })).stdout.split("\n")[0]).toBe("P — 1 room(s), 12 m²");
    // One `level` block is one storey: its building is it, so nothing is added either.
    const lone = `plan "P" { level 1 "Only" { ${shell("Only")} } }`;
    const l = describePlan(lone);
    expect(l.caption).toBe(`"P" — a 1-room floor plan, 12 m² total: Only (12 m²).`);
    expect(l.totals).not.toHaveProperty("floor_area_all_levels_m2");
  });

  it("`levels` is absent for a single-storey plan (append-only)", () => {
    expect(describePlan(`plan "P" { ${shell("A")} }`)).not.toHaveProperty("levels");
  });

  it("lint runs per storey and tags each warning with its level", () => {
    // A windowless bedroom upstairs only: the warning must exist AND say `level 2`.
    const src = `plan "P" {
      level 1 { ${shell("Living")} }
      level 2 { wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close } room id=b at (0,0) size 4000x3000 label "Bedroom" }
    }`;
    const w = lint(src).filter((d) => d.code === "W_BEDROOM_NO_WINDOW");
    expect(w).toHaveLength(1);
    expect(w[0]!.level).toBe(2);
  });

  it("an error on an UPPER storey still fails the whole plan", () => {
    const src = `plan "P" {\n  level 1 { ${shell("A")} }\n  level 2 { room at (0,0) size 0x3000 }\n}`;
    const r = compile(src, { noCache: true });
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.diagnostics.find((d) => d.code === "E_ROOM_SIZE")!.level).toBe(2);
    expect(describePlan(src).ok).toBe(false);
  });
});

suite("v1.21 levels — repair recurses into storeys", () => {
  it("a fixture buried in a wall on level 2 gets a change entry (never silence)", () => {
    const src = `plan "P" {
  level 1 {
    wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
    room id=r at (0,0) size 4000x3000 label "Living"
    door id=d at (2000,0) width 900
  }
  level 2 {
    wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
    room id=r at (0,0) size 4000x3000 label "Living"
    door id=d at (2000,0) width 900
    furniture id=stuck sofa at (-100,1000) size 900x600
  }
}`;
    const out = repair(src);
    const touched = [...out.changes, ...out.unresolved].filter((c) => c.id === "stuck");
    expect(touched.length).toBeGreaterThan(0);
    // Whatever it did, it must attribute it to the storey it happened on.
    for (const c of out.changes) expect(c.level).toBe(2);
    expect(out.source).not.toBe(src);
    // The level structure survives the rewrite (both storeys still compile).
    expect(compile(out.source, { noCache: true }).pages).toHaveLength(2);
  });

  it("is idempotent across storeys (repairing twice is a fixpoint)", () => {
    const once = repair(TWO_STOREY);
    expect(once.changed).toBe(false);
    expect(once.source).toBe(TWO_STOREY);
  });
});

/**
 * Which examples are multi-storey is DERIVED from their source, not from a filename
 * list. The sweep below used to exclude `two-storey.arch` by name, which meant a second
 * multi-storey example could neither silently join the level-free sweep (and fail it for
 * the right reason but the wrong test) nor silently dodge it — both are the same hazard,
 * a hand-maintained list of what the corpus contains. `townhouse.arch` is that second
 * example; the predicate is why nothing had to be edited for it.
 */
const HAS_LEVEL = /^\s*level\s+-?\d+/m;

const ALL_EXAMPLES = exampleNames();

suite("v1.21 levels — the level-free corpus is byte-identical", () => {
  const EXAMPLES = ALL_EXAMPLES.filter((f) => !HAS_LEVEL.test(readFileSync(`examples/${f}`, "utf8")));
  const world = {
    read: (p: string): string | null => {
      try {
        return readFileSync(`examples/${p}`, "utf8");
      } catch {
        return null;
      }
    },
  };
  for (const name of EXAMPLES) {
    it(`${name} still compiles with no pages and no level fields`, () => {
      const r = compile(readFileSync(`examples/${name}`, "utf8"), { noCache: true, world });
      expect(r.pages).toBeUndefined();
      expect(r.scene?.chrome?.titleBlock?.rows.some((x) => x.k === "LEVEL") ?? false).toBe(false);
      expect(r.diagnostics.every((d) => d.level === undefined)).toBe(true);
    });
  }

  it("the split is non-vacuous — both sides of the predicate have members", () => {
    expect(EXAMPLES.length).toBeGreaterThan(0);
    expect(ALL_EXAMPLES.length).toBeGreaterThan(EXAMPLES.length);
  });
});

suite("v1.21 levels — every multi-storey example really does page", () => {
  const LEVELLED = ALL_EXAMPLES.filter((f) => HAS_LEVEL.test(readFileSync(`examples/${f}`, "utf8")));
  const world = {
    read: (p: string): string | null => {
      try {
        return readFileSync(`examples/${p}`, "utf8");
      } catch {
        return null;
      }
    },
  };
  for (const name of LEVELLED) {
    it(`${name} compiles to more than one page`, () => {
      const r = compile(readFileSync(`examples/${name}`, "utf8"), { noCache: true, world });
      expect(r.errors).toEqual([]);
      expect(r.pages?.length ?? 1).toBeGreaterThan(1);
    });
  }
});
