/** RM3.1: the Plan JSON round-trip law (`-f json` → `--from-json` → SVG + describe() + lint()) over every in-scope example and the ground/floor/sill fixtures; the scope table held to `dropped`. */

import { exampleNames } from "./helpers/corpus.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  compile,
  type Diagnostic,
  describe as describePlan,
  type FreedomReport,
  lint,
  type PlanJson,
  planToJson,
  type SceneSummary,
} from "../src/index.js";
import { KEYWORDS, STATEMENT_STARTS } from "../src/grammar/tokens.js";
import { type Args, makeNodeWorld, sourceFromJson } from "../src/cli/io.js";
import { DROPPED_WORDS, renderArtifact } from "../src/cli/serialize.js";
import { CANNOT_ROUND_TRIP, CLI_CLOSES, GAP_REPORTS, LOSS_SHOWS } from "./tables/plan-json-gaps.js";
import { PLAN_JSON_SCOPE } from "./tables/plan-json-scope.js";

/**
 * The law. For every shipped example in scope — every example that is not a listed gap of the CLI
 * path (`CANNOT_ROUND_TRIP` minus `CLI_CLOSES`) — the plan `-f json` writes, read back by
 * `--from-json`, compiles to byte-identical SVG, a byte-identical `describe()` and a byte-identical
 * `lint()`, storey by storey. What the format does not carry is out of scope, and an out-of-scope
 * form is reported in `dropped` (the scope table, `test/tables/plan-json-scope.ts`, says which word).
 *
 * Byte-identical, compared as `JSON.stringify` (key order included), with these exceptions, each
 * because it is not a fact of the plan the document could carry:
 *
 * - `describe()`'s run wrapper (`ok`, `diagnostics`): the run, not the plan.
 * - `describe().freedom`, which reports which positions the SOURCE wrote as a relation and which
 *   as a number, is compared whole on a plan whose every element sits at a literal position and
 *   whose walls are typed as points. Elsewhere Plan JSON writes a relational position as its
 *   result (the `by-result` rows of the table), so only what that leaves standing is compared: the
 *   totals of each family and the set of elements it names. The positions themselves are held by
 *   the SVG bytes and every other fact.
 * - a `lint()` diagnostic's `span` and the `span` of each fix edit: UTF-16 offsets into the source
 *   text, and the way back's text is the canonical emission, not the author's. Everything else
 *   (code, severity, message, hints, each fix's `title`, `applicability` and every edit's
 *   `newText`, and the order) is compared.
 *
 * Every in-scope example is single-storey (a multi-storey plan is a `level` gap), and the test says
 * so rather than compare per-storey slices it cannot check whole.
 */

const ARGS: Args = { _: [] };
const EXAMPLES = exampleNames().sort();
const GAPS = new Set(Object.keys(CANNOT_ROUND_TRIP).filter((n) => !(n in CLI_CLOSES)));
const IN_SCOPE = EXAMPLES.filter((n) => !GAPS.has(n));

const NOT_FACTS = new Set(["ok", "diagnostics", "freedom"]);
const factsText = (s: SceneSummary): string =>
  JSON.stringify(Object.fromEntries(Object.entries(s).filter(([k]) => !NOT_FACTS.has(k))));

/** Every element at a literal position, every wall typed as points: nothing written as a result. */
const literal = (f: FreedomReport): boolean =>
  f.elements.every((e) => e.placement === "absolute") && (f.walls?.relational ?? 0) === 0;
/** What survives a relational position written as its result: the totals and the elements named. */
const freedomShape = (f: FreedomReport): string =>
  JSON.stringify({
    rooms: f.rooms.total,
    openings: f.openings.total,
    furniture: f.furniture.total,
    walls: f.walls?.total,
    elements: f.elements.map((e) => `${e.kind}:${e.id}`).sort(),
  });
const freedomText = (direct: FreedomReport, f: FreedomReport): string =>
  literal(direct) ? JSON.stringify(f) : freedomShape(f);

const lintText = (ds: Diagnostic[]): string =>
  JSON.stringify(
    ds.map(({ span: _span, fixes, ...rest }) => ({
      ...rest,
      ...(fixes ? { fixes: fixes.map((x) => ({ ...x, edits: x.edits.map((e) => e.newText) })) } : {}),
    })),
  );

interface Run {
  svg: string;
  facts: SceneSummary;
  lint: Diagnostic[];
}

/** What differs between a direct plan and its way back: `[]` when the law holds. */
function differs(want: Run, back: Run): string[] {
  const what: string[] = [];
  if (back.svg !== want.svg) what.push("svg");
  if (factsText(back.facts) !== factsText(want.facts)) what.push("describe");
  if (freedomText(want.facts.freedom, back.facts.freedom) !== freedomText(want.facts.freedom, want.facts.freedom))
    what.push("freedom");
  if (lintText(back.lint) !== lintText(want.lint)) what.push("lint");
  return what;
}

describe("the law over the shipped examples", () => {
  it("keeps a non-vacuous in-scope set, and every gap is named", () => {
    expect(IN_SCOPE.length).toBeGreaterThanOrEqual(10);
    for (const must of ["studio.arch", "one-room.arch", "garden-loft.arch", "imports.arch", "relational.arch"])
      expect(IN_SCOPE).toContain(must);
  });

  it("compares `freedom` whole on some in-scope examples, not only its shape", () => {
    const whole = IN_SCOPE.filter((n) => literal(describePlan(readFileSync(`examples/${n}`, "utf8")).freedom));
    expect(whole.length).toBeGreaterThan(0);
  });

  it.each(IN_SCOPE)("examples/%s comes back with the same SVG, describe() and lint()", async (name) => {
    const src = readFileSync(`examples/${name}`, "utf8");
    const world = makeNodeWorld("examples");
    const direct = await renderArtifact(src, "svg", ARGS, "examples", "all");
    const json = await renderArtifact(src, "json", ARGS, "examples", "all");
    expect(json.error, `${name}: -f json failed`).toBeUndefined();
    expect(json.pages, `${name} is in scope, so single-storey`).toBeUndefined();
    const conv = sourceFromJson(json.bytes as string);
    if ("error" in conv)
      throw new Error(`${name}: --from-json refused it: ${conv.error.map((d) => d.code).join(", ")}`);
    const back = await renderArtifact(conv.source, "svg", ARGS, process.cwd(), "first");
    const want: Run = { svg: direct.bytes as string, facts: describePlan(src, { world }), lint: lint(src, { world }) };
    const got: Run = { svg: back.bytes as string, facts: describePlan(conv.source), lint: lint(conv.source) };
    expect(differs(want, got), name).toEqual([]);
  });
});

/**
 * RM3.1c item 1. A gap may differ on the way back only in what a clause it reported can change
 * (`LOSS_SHOWS`), storey by storey. That bounds which PARTS may differ, never which clause made the
 * difference: one row that can change the SVG excuses every SVG difference. So the rows themselves are
 * pinned too (`GAP_REPORTS`), and one that vanishes fails there.
 */
describe("every gap is accounted for", () => {
  /** What differs between storey `i` of the plan and its own document's way back, or its refusal. */
  function storeyDiffers(src: string, i: number, doc: PlanJson, level?: number): string[] {
    const world = makeNodeWorld("examples");
    const conv = sourceFromJson(JSON.stringify(doc));
    if ("error" in conv) return conv.error.map((d) => `refused: ${d.message}`);
    const drawn = compile(src, { world });
    const facts = describePlan(src, { world });
    const want = (level === undefined ? facts : facts.levels![i]!) as unknown as Record<string, unknown>;
    const got = describePlan(conv.source) as unknown as Record<string, unknown>;
    const what: string[] = [];
    if (compile(conv.source).svg !== (level === undefined ? drawn.svg : drawn.pages![i]!.svg)) what.push("svg");
    for (const k of new Set([...Object.keys(want), ...Object.keys(got)])) {
      // `level` and `levels` are the storey's place in the building, which no document names.
      if (NOT_FACTS.has(k) || k === "level" || k === "levels") continue;
      if (JSON.stringify(want[k]) !== JSON.stringify(got[k])) what.push(k);
    }
    if (freedomShape(want.freedom as FreedomReport) !== freedomShape(got.freedom as FreedomReport))
      what.push("freedom");
    const own = lint(src, { world })
      .filter((d) => d.level === level)
      .map(({ level: _level, ...d }) => d);
    if (lintText(own) !== lintText(lint(conv.source))) what.push("lint");
    return what;
  }

  it.each([...GAPS].sort())(
    "examples/%s differs only in what its report can change",
    (name) => {
      const src = readFileSync(`examples/${name}`, "utf8");
      const out = planToJson(src, { world: makeNodeWorld("examples") });
      const pages: Array<{ level?: number; json: PlanJson }> = out.pages ?? [{ json: out.json! }];
      const explained = new Set<string>();
      pages.forEach((p, i) => {
        const rows = (out.dropped ?? []).filter((r) => r.level === undefined || r.level === p.level);
        const clauses = [...new Set<string>(rows.map((r) => r.clause))];
        for (const what of storeyDiffers(src, i, p.json, p.level)) {
          const by = clauses.filter((c) =>
            what.startsWith("refused: ")
              ? c === "place" && /not dotted|`place` frame/.test(what)
              : LOSS_SHOWS[c]?.includes(what),
          );
          expect(
            by,
            `${name}, level ${p.level}: \`${what}\` differs and no reported clause accounts for it`,
          ).not.toEqual([]);
          for (const c of by) explained.add(c);
        }
      });
      expect(explained.size).toBeGreaterThan(0);
    },
    30_000,
  );

  it("every gap reports exactly its pinned rows, `auto id` aside", () => {
    const got = [...GAPS].map((name) => {
      const rows = planToJson(readFileSync(`examples/${name}`, "utf8"), { world: makeNodeWorld("examples") }).dropped;
      const said = (rows ?? []).filter((r) => r.clause !== "auto id");
      return [name, said.map((r) => (r.level === undefined ? r.clause : `${r.level} ${r.clause}`))];
    });
    expect(Object.fromEntries(got)).toEqual(GAP_REPORTS);
  });

  it("`LOSS_SHOWS` names only clauses the report has", () => {
    expect(Object.keys(LOSS_SHOWS).filter((c) => !(c in DROPPED_WORDS))).toEqual([]);
  });
});

/**
 * The forms RM3.1 moved into scope, and the round-trip cases the design asked the law to answer
 * (`plan-json-scope.md` §2.2, §3): each plan drops nothing, and comes back the same.
 */
const WALL = "wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }";
const plan = (head: string, body: string): string => `plan "law" {\n  units mm\n${head}  ${WALL}\n${body}}\n`;
const FIXTURES: Record<string, string> = {
  // PS0.21: every outdoor spelling — a rectangle, a ring, a label, a derived rail, written rails.
  outdoor: plan(
    "",
    `  room id=r1 at (0,0) size 8000x5000 label "Hall"
  door id=d on w1 at 50% width 900
  outdoor id=g lawn at (-3000,-3000) size 16000x13000 label "Garden"
  outdoor id=pv paving polygon (0,5000) (4000,5000) (4000,7000)
  outdoor id=b1 balcony at (2000,5000) size 3000x1500
  outdoor id=b2 balcony at (8000,1000) size 1500x3000 rail right top
  outdoor id=b3 balcony at (-1500,1000) size 1500x3000 rail none
  outdoor id=pond water at (9500,6000) size 2000x1500
`,
  ),
  // PS0.21: each fence style, open and closed, after the furniture.
  fence: plan(
    "",
    `  room id=r1 at (0,0) size 8000x5000 label "Hall"
  door id=d on w1 at 50% width 900
  furniture id=b bed at (500,500) size 1600x2000
  fence id=f1 picket { (-4000,-4000) (14000,-4000) }
  fence id=f2 panel { (-4000,-3000) (-4000,9000) (12000,9000) close }
  fence id=f3 post { (13000,0) (13000,6000) }
`,
  ),
  // RM3.1: `floor`, before and with `uses`.
  floor: plan(
    "",
    `  wall id=w2 partition thickness 100 { (4000,0) (4000,5000) }
  room id=r1 at (0,0) size 4000x5000 label "Kitchen" floor tile
  room id=r2 at (4000,0) size 4000x5000 label "Living" floor timber uses living
  door id=d on w1 at 25% width 900
`,
  ),
  // J16: under the heights gate a default sill comes back a default, so the balcony rule that
  // reads only a WRITTEN sill (`W_BALCONY_NO_DOOR`) says the same thing both ways.
  "default sill": plan(
    "  height 2800\n",
    `  room id=r1 at (0,0) size 8000x5000 label "Living"
  door id=d on w1 at 10% width 900
  window id=win at (3500,5000) width 1500
  window id=low at (6500,5000) width 1000 sill 0
  window id=high at (4000,0) width 1000 sill 1200 head 2200
  outdoor id=bal balcony at (2000,5000) size 3000x1500
`,
  ),
  // PS0.18: a room whose use comes from its label "Hall" comes back with no `uses`.
  "label Hall": plan(
    "",
    `  wall id=w2 partition thickness 100 { (4000,0) (4000,5000) }
  room id=hall at (0,0) size 4000x5000 label "Hall"
  room id=r2 at (4000,0) size 4000x5000 label "Bedroom"
  door id=d on w1 at 25% width 900
  door id=d2 on w2 at 50% width 800
`,
  ),
  // Design §2.2: the `dim` variants written as their resolved ends (`by-result`).
  "dim faces": plan(
    "",
    `  wall id=w2 partition thickness 100 { (4000,0) (4000,5000) }
  room id=r1 at (0,0) size 4000x5000 label "A"
  room id=r2 at (4000,0) size 4000x5000 label "B"
  door id=d on w1 at 25% width 900
  dim faces (0,2500)->(4000,2500) offset 600
  dim clear (4000,2500)->(8000,2500) offset 0 text "clear"
`,
  ),
  // The new keys together, beside furniture, a column and a written `floor` (review M3): a lawn and
  // two balconies (a derived rail and a written one) written before the pieces, whose rails share
  // the `furniture` pass with them, and a fence after them all.
  "ground with furniture": plan(
    "",
    `  wall id=w2 partition thickness 100 { (4000,0) (4000,5000) }
  room id=r1 at (0,0) size 4000x5000 label "Kitchen" floor tile
  room id=r2 at (4000,0) size 4000x5000 label "Living" floor timber
  door id=d on w1 at 25% width 900
  door id=d2 on w2 at 50% width 800
  outdoor id=g lawn at (-3000,-3000) size 16000x13000 label "Garden"
  outdoor id=b1 balcony at (1000,5000) size 2500x1500
  outdoor id=b2 balcony at (8000,1000) size 1500x3000 rail right
  furniture id=t dining_table at (1000,1500) size 1600x900 label "Table"
  furniture id=s sofa at (5000,300) size 2000x900
  column id=k at (3800,4700) size 300x300
  fence id=f panel { (-3000,10500) (13000,10500) }
`,
  ),
  "dim radius": `plan "law" {
  units mm
  wall id=cw exterior thickness 200 { (0,0) (6000,0) arc (6000,6000) radius 3000 cw (0,6000) close }
  room id=r at (0,0) size 6000x6000 label "R"
  door id=d on cw at 10% width 900
  dim radius cw segment 1
}
`,
};

describe("the forms RM3.1 carries, and the cases the design asked about", () => {
  it.each(Object.keys(FIXTURES))("%s: drops nothing, and comes back the same", (name) => {
    const src = FIXTURES[name]!;
    const out = planToJson(src);
    expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(out.dropped, name).toBeUndefined();
    const conv = sourceFromJson(JSON.stringify(out.json));
    if ("error" in conv) throw new Error(`${name}: refused: ${conv.error.map((d) => d.message).join(" | ")}`);
    const want = { svg: compile(src).svg, facts: describePlan(src), lint: lint(src) };
    const back = { svg: compile(conv.source).svg, facts: describePlan(conv.source), lint: lint(conv.source) };
    expect(differs(want, back), name).toEqual([]);
  });

  const json = (name: string): PlanJson => planToJson(FIXTURES[name]!).json!;

  it("carries `outdoor` as written: a ring, a label, and a rail only where the source wrote one", () => {
    const rows = json("outdoor").outdoor!;
    expect(rows.map((o) => [o.id, o.kind, o.rail])).toEqual([
      ["g", "lawn", undefined],
      ["pv", "paving", undefined],
      ["b1", "balcony", undefined],
      ["b2", "balcony", ["top", "right"]],
      ["b3", "balcony", []],
      ["pond", "water", undefined],
    ]);
    expect(rows[1]!.polygon).toEqual([
      { x: 0, y: 5000 },
      { x: 4000, y: 5000 },
      { x: 4000, y: 7000 },
    ]);
    expect(rows[0]!.label).toBe("Garden");
  });

  it("carries `fences` with their style and closure", () => {
    expect(json("fence").fences!.map((f) => [f.id, f.style, f.points.length, f.closed])).toEqual([
      ["f1", "picket", 2, false],
      ["f2", "panel", 3, true],
      ["f3", "post", 2, false],
    ]);
  });

  it("carries a room's `floor` only where it was written", () => {
    expect(json("floor").rooms.map((r) => r.floor)).toEqual(["tile", "timber"]);
    expect(json("label Hall").rooms.some((r) => "floor" in r)).toBe(false);
  });

  it("J16: writes a window's `sill` only when the statement wrote it", () => {
    const windows = json("default sill").openings.filter((o) => o.kind === "window");
    expect(windows.map((o) => [o.id, o.sill, o.head])).toEqual([
      ["win", undefined, 2100],
      ["low", 0, 2100],
      ["high", 1200, 2200],
    ]);
  });

  it("a plan with no ground and no floor has none of the new keys", () => {
    const doc = json("label Hall");
    expect("outdoor" in doc || "fences" in doc).toBe(false);
  });
});

describe("what does not come back is reported, never silent", () => {
  it("an outdoor surface before a room, or a fence before a piece, reports its order", () => {
    const early = plan(
      "",
      `  outdoor id=g lawn at (-3000,-3000) size 16000x13000\n  room id=r1 at (0,0) size 8000x5000\n`,
    );
    expect(planToJson(early).dropped).toEqual([{ clause: "outdoor order", count: 1, ids: ["g"] }]);
    const fence = plan(
      "",
      `  room id=r1 at (0,0) size 8000x5000\n  fence id=f { (-1000,-1000) (9000,-1000) }\n  furniture id=b bed at (500,500) size 1600x2000\n`,
    );
    expect(planToJson(fence).dropped).toEqual([{ clause: "fence order", count: 1, ids: ["f"] }]);
    // Both reports are not idle: each way back draws another SVG (its layer groups reorder).
    expect(sameBack(early)).toContain("svg");
    expect(sameBack(fence)).toContain("svg");
  });

  /**
   * A balcony's drawn rail is on the `furniture` pass with the pieces, the columns and the fences,
   * and the document writes `outdoor` before them all (review B2). It moves no byte: the SVG groups
   * its nodes by CAD layer in first-appearance order, and the rail's layer, `A-FLOR-BALC`, opens at
   * the balcony's tint on the `floor` pass, before any piece's `A-FURN` or fence's `L-SITE`. So
   * both orders come back the same, the plan with a written rail and the one with a derived rail,
   * and nothing is reported. (A fence written before a piece does move bytes: `L-SITE` then opens
   * before `A-FURN`. That is `fence order`, above.)
   */
  const ROOM = `  room id=r1 at (0,0) size 8000x5000 label "Hall"\n  door id=d on w1 at 50% width 900\n`;
  const BALCONIES: Record<string, string> = {
    "derived rail": "  outdoor id=bal balcony at (2000,5000) size 3000x1500\n",
    "written rail": "  outdoor id=bal balcony at (2000,5000) size 3000x1500 rail left right bottom\n",
  };
  const BEFORE: Record<string, string> = {
    furniture: "  furniture id=b bed at (2500,3000) size 1600x2000\n",
    fence: "  fence id=f { (-1000,7000) (9000,7000) }\n",
  };
  const sameBack = (src: string): string[] => {
    const conv = sourceFromJson(JSON.stringify(planToJson(src).json));
    if ("error" in conv) throw new Error(conv.error.map((d) => d.message).join(" | "));
    const run = (s: string): Run => ({ svg: compile(s).svg, facts: describePlan(s), lint: lint(s) });
    return differs(run(src), run(conv.source));
  };
  const ORDERS = Object.keys(BEFORE).flatMap((k) => Object.keys(BALCONIES).map((b) => `${k}|${b}`));
  it.each(ORDERS)(
    "a balcony after or before a piece or a fence (%s) comes back the same, and nothing is reported",
    (c) => {
      const [kind, rail] = c.split("|") as [string, string];
      for (const src of [
        plan("", `${ROOM}${BEFORE[kind]}${BALCONIES[rail]}`),
        plan("", `${ROOM}${BALCONIES[rail]}${BEFORE[kind]}`),
      ]) {
        expect(planToJson(src).dropped, src).toBeUndefined();
        expect(sameBack(src), src).toEqual([]);
      }
    },
  );

  // RM9.1024: was reported as `auto id`, and its hint came back naming `window_1`.
  it("an element with no `id=` comes back with none, and the hint names it by size both ways", () => {
    const src = plan(
      "  height 2800\n",
      `  room id=r1 at (0,0) size 8000x5000 label "Living"\n  window at (3500,5000) width 1500 sill 900\n  outdoor id=bal balcony at (2000,5000) size 3000x1500\n`,
    );
    const out = planToJson(src);
    expect(out.dropped).toBeUndefined();
    expect(out.json!.openings.map((o) => [o.id, o.defaults])).toEqual([["window_1", ["head", "id"]]]);
    const hint = (s: string): string | undefined => lint(s).find((d) => d.code === "W_BALCONY_NO_DOOR")?.hints?.[0];
    const conv = sourceFromJson(JSON.stringify(out.json));
    if ("error" in conv) throw new Error("refused");
    expect(hint(src)).toContain("the 1500 mm window");
    expect(hint(conv.source)).toBe(hint(src));
    expect(hint(conv.source)).not.toContain("window_1");
  });

  // RM3.1c item 2. The circle room is lost and reported; its call-out is not: the same two ends and
  // text, drawn once, whether or not `dims auto` letters the circle too.
  it("a `dim diameter` comes back whole, beside the `circle` its room reports", () => {
    const room = `  room id=c circle at (3000,3000) radius 2500 label "Hall"\n`;
    const figures = (svg: string): number => svg.split(">φ5000<").length - 1;
    for (const head of ["", "  dims auto all\n"]) {
      const src = `plan "law" {\n  units mm\n${head}${room}  dim diameter c\n}\n`;
      const out = planToJson(src);
      expect(out.dropped).toEqual([{ clause: "circle", count: 1, ids: ["c"] }]);
      expect(out.json!.dims).toEqual([
        { from: { x: 500, y: 3000 }, to: { x: 5500, y: 3000 }, offset: 0, text: "φ5000" },
      ]);
      const conv = sourceFromJson(JSON.stringify(out.json));
      if ("error" in conv) throw new Error("refused");
      expect([figures(compile(src).svg), figures(compile(conv.source).svg)], head).toEqual([1, 1]);
    }
  });

  // RM9.989. Under a `grid` that would move its polygon the room comes back a circle, which `dims auto`
  // letters itself. The call-out names its room, so it is the same statement again and drawn once.
  it("a `dim diameter` of a room that comes back a circle is the same call-out, drawn once", () => {
    const room = `  room id=c circle at (3000,3000) radius 2500 label "Hall"\n`;
    const figures = (svg: string): number => svg.split(">φ5000<").length - 1;
    for (const head of ["", "  dims auto overall\n", "  dims auto all\n"]) {
      const src = `plan "law" {\n  units mm\n  grid 50\n${head}${room}  dim diameter c\n}\n`;
      const out = planToJson(src);
      expect(out.dropped, head).toBeUndefined();
      expect(out.json!.rooms[0]!.circle).toEqual({ x: 3000, y: 3000, radius: 2500 });
      expect(out.json!.dims).toEqual([
        { from: { x: 500, y: 3000 }, to: { x: 5500, y: 3000 }, offset: 0, text: "φ5000", diameter: "c" },
      ]);
      const conv = sourceFromJson(JSON.stringify(out.json));
      if ("error" in conv) throw new Error("refused");
      expect(conv.source).toContain("\n  dim diameter c\n");
      expect([figures(compile(src).svg), figures(compile(conv.source).svg)], head).toEqual([1, 1]);
      expect(compile(conv.source).svg, head).toBe(compile(src).svg);
      expect(lintText(lint(conv.source)), head).toBe(lintText(lint(src)));
      // Without the link the circle would be lettered twice under `dims auto`: the defect this pins.
      const bare = JSON.parse(JSON.stringify(out.json));
      delete bare.dims[0].diameter;
      const twice = sourceFromJson(JSON.stringify(bare));
      if ("error" in twice) throw new Error("refused");
      expect(figures(compile(twice.source).svg), head).toBe(head === "" ? 1 : 2);
    }
  });

  // A `dim radius` and the leader `dims auto` draws for its arc are one drawing until the export.
  it("a `dim radius` that shares the leader `dims auto` draws is reported, and only then", () => {
    const figures = (svg: string): number => svg.split(">R3000<").length - 1;
    const at = (mode: string, tail = ""): string =>
      FIXTURES["dim radius"]!.replace("  units mm\n", `  units mm\n${mode}`).replace(
        "segment 1\n",
        `segment 1${tail}\n`,
      );
    const drawnTwice = (src: string): boolean => {
      const conv = sourceFromJson(JSON.stringify(planToJson(src).json));
      if ("error" in conv) throw new Error("refused");
      return figures(compile(conv.source).svg) > figures(compile(src).svg);
    };
    const row = [{ clause: "dim radius", count: 1, ids: ["cw"] }];
    for (const mode of ["overall", "rooms", "all"]) {
      expect(planToJson(at(`  dims auto ${mode}\n`)).dropped, mode).toEqual(row);
      expect(drawnTwice(at(`  dims auto ${mode}\n`)), mode).toBe(true);
    }
    // `walls` letters no radius, and an offset or another text is a second leader already.
    for (const src of [
      at(""),
      at("  dims auto walls\n"),
      at("  dims auto all\n", " offset 400"),
      at("  dims auto all\n", ' text "R 3 m"'),
    ]) {
      expect(planToJson(src).dropped, src).toBeUndefined();
      expect(drawnTwice(src), src).toBe(false);
    }
  });

  // RM3.1c item 4 left `on <wall> at <pos>` to come back `at (x, y)`, with no `dropped` row. RM9.995
  // writes the clause back, so the hint quotes what the source wrote.
  it("an opening `on <wall> at <pos>` comes back `on <wall> at <pos>`, and its hint quotes that clause", () => {
    const src = `plan "law" {
  units mm
  ${WALL}
  wall id=w2 partition thickness 100 { (4000,0) (4000,5000) }
  room id=r1 at (0,0) size 4000x5000 label "A"
  room id=r2 at (4000,0) size 4000x5000 label "B"
  door id=d on w1 at 4200 width 900
}
`;
    const out = planToJson(src);
    expect(out.dropped).toBeUndefined();
    const conv = sourceFromJson(JSON.stringify(out.json));
    if ("error" in conv) throw new Error("refused");
    const hint = (s: string): string =>
      lint(s)
        .filter((d) => d.code === "W_OPENING_AT_JUNCTION")
        .flatMap((d) => d.hints ?? [])
        .join("\n");
    expect(hint(src)).toContain("on w1 at ");
    expect(hint(conv.source)).toBe(hint(src));
    expect(conv.source).toContain("door id=d on w1 at 4200 width 900");
  });

  // The part of item 4 that is a loss of the plan and not of a hint, first seen on `library.arch`.
  it("an opening whose point finds another wall of its category reports `opening host`, and only then", () => {
    const walls = (a: string, b: string): string =>
      `  wall id=a ${a} thickness 200 { (9000,0) (13000,0) }\n  wall id=b ${b} thickness 200 { (9000,40) (13000,40) }\n`;
    const base = "  room id=r1 at (0,0) size 8000x5000\n";
    const run = (w: string, o: string) => {
      const src = plan("", `${base}${w}  ${o}\n`);
      const out = planToJson(src);
      const conv = sourceFromJson(JSON.stringify(out.json));
      if ("error" in conv) throw new Error("refused");
      return { dropped: out.dropped, same: compile(src).svg === compile(conv.source).svg };
    };
    const lost = [{ clause: "opening host", count: 1, ids: ["o"] }];
    for (const kind of ["opening", "door", "window"]) {
      const second = run(walls("garden", "garden"), `${kind} id=o at (11000,20) width 900 wall b`);
      expect(second, kind).toEqual({ dropped: lost, same: false });
      // The wall the lookup finds anyway, a nearer one, and another category lose nothing.
      const first = run(walls("garden", "garden"), `${kind} id=o at (11000,20) width 900 wall a`);
      expect(first, kind).toEqual({ dropped: undefined, same: true });
      const near = run(walls("garden", "garden"), `${kind} id=o on b at 50% width 900`);
      expect(near, kind).toEqual({ dropped: undefined, same: true });
      const other = run(walls("garden", "partition"), `${kind} id=o at (11000,20) width 900 wall b`);
      expect(other, kind).toEqual({ dropped: undefined, same: true });
    }
  });

  // Review of RM3.1c: the frames and views the two root walls above do not reach.
  describe("`opening host` over instances and demolished walls", () => {
    const bare = (body: string): string => `plan "law" {\n  units mm\n${body}}\n`;
    const run = (src: string) => {
      const out = planToJson(src);
      expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      const conv = sourceFromJson(JSON.stringify(out.json));
      if ("error" in conv) throw new Error("refused");
      const back = compile(conv.source, { noCache: true });
      return {
        hosts: out.dropped?.map((d) => [d.clause, d.ids]),
        same: back.svg === compile(src, { noCache: true }).svg,
        errors: back.diagnostics.filter((d) => d.severity === "error").map((d) => d.code),
      };
    };
    const lost = (...ids: string[]) => ({ hosts: [["opening host", ids]], same: false, errors: [] });
    const kept = { hosts: undefined, same: true, errors: [] };
    /** `unit()`, placed: carried, since its body derives its walls. */
    const unit = (body: string): string =>
      `  component unit() {\n    room id=a at (0,0) size 4000x3000\n    walls from rooms exterior 200 partition 100\n${body}  }\n  place unit() as u at (0,0)\n`;

    it("the walls stand instance by instance, the plan's own last", () => {
      const beside = (door: string): string =>
        bare(
          `  room id=l at (4000,0) size 3000x3000\n  wall id=w exterior thickness 300 { (4000,0) (4000,3000) }\n${unit("")}  door id=d ${door} width 900\n`,
        );
      // Before RM9.995 this door went as its point, which the instance's wall took over (`opening
      // host`). Written `on w`, it stays on the plan's own wall.
      expect(run(beside("on w at 50%"))).toEqual(kept);
      expect(run(beside("at (4000,1500)"))).toEqual(kept);
    });

    it("an opening of a carried instance is asked in its body's frame, and named by its plan id", () => {
      const two =
        "    wall id=k garden thickness 200 { (6000,0) (9000,0) }\n    wall id=k2 garden thickness 200 { (6000,40) (9000,40) }\n";
      const body = (wall: string): string => unit(`${two}    opening id=o at (7000,20) width 900 wall ${wall}\n`);
      expect(run(bare(body("k2")))).toEqual(lost("u.o"));
      expect(run(bare(body("k")))).toEqual(kept);
      const turned = "  place unit() as v at (20000,0) rotate 90 mirror x\n";
      expect(run(bare(body("k2") + turned))).toEqual(lost("u.o", "v.o"));
      expect(run(bare(body("k") + turned))).toEqual(kept);
      // On a wall the body derives.
      expect(run(bare(unit("    door id=d at (4000,1500) width 900\n")))).toEqual(kept);
    });

    it("a demolished wall is asked under the category the document writes", () => {
      const walls = (y: number, now: string): string =>
        `  wall id=old exterior thickness 200 status demolish { (0,${y}) (8000,${y}) }\n  wall id=nu ${now} thickness 100 status new { (0,${y}) (8000,${y}) }\n  door id=d at (4000,${y}) width 900\n`;
      const room = "  room id=r at (0,0) size 8000x5000\n";
      expect(run(bare(room + walls(0, "partition")))).toEqual(lost("d"));
      expect(run(bare(room + walls(0, "exterior")))).toEqual(kept);
      // A body's row writes the demolished wall's category, so the door finds no standing wall of it.
      expect(run(bare(unit(walls(9000, "partition"))))).toEqual({
        ...lost("u.d"),
        errors: ["E_OPENING_ON_DEMOLISHED_WALL"],
      });
      expect(run(bare(unit(walls(9000, "exterior"))))).toEqual(kept);
    });
  });

  it("`dim radius` reads the walls as drawn: a demolished arc before a standing one takes the auto leader", () => {
    const arc = (id: string, status: string): string =>
      `  wall id=${id} exterior thickness 200${status} { (0,0) (6000,0) arc (6000,6000) radius 3000 cw (0,6000) close }\n`;
    const of = (walls: string): unknown =>
      planToJson(
        `plan "law" {\n  units mm\n  dims auto all\n${walls}  room id=r at (0,0) size 6000x6000\n  dim radius n segment 1\n}\n`,
      ).dropped;
    expect(of(arc("o", " status demolish") + arc("n", ""))).toBeUndefined();
    expect(of(arc("n", "") + arc("o", " status demolish"))).toEqual([{ clause: "dim radius", count: 1, ids: ["n"] }]);
  });

  it("never reports a clause the document carries (`floor`, `outdoor`, `fence`)", () => {
    const sources = [...EXAMPLES.map((n) => readFileSync(`examples/${n}`, "utf8")), ...Object.values(FIXTURES)];
    for (const src of sources) {
      const clauses = (planToJson(src, { world: makeNodeWorld("examples") }).dropped ?? []).map((d) => d.clause);
      expect(clauses.filter((c) => c === "floor" || c === "outdoor" || c === "fence")).toEqual([]);
    }
  });

  it("a `place` is carried and reports nothing; one the record cannot hold reports `place`", () => {
    const placed = `plan "p" {
  units mm
  component bay() { room id=r at (0,0) size 2000x2000 label "Bay" }
  place bay() as a at (0,0)
  place bay() as b at (3000,0)
}
`;
    const out = planToJson(placed);
    expect(out.dropped).toBeUndefined();
    const conv = sourceFromJson(JSON.stringify(out.json));
    if ("error" in conv) throw new Error("refused");
    const run = (text: string): Run => ({ svg: compile(text).svg ?? "", facts: describePlan(text), lint: lint(text) });
    expect(differs(run(placed), run(conv.source))).toEqual([]);
    for (const name of EXAMPLES.filter((n) => /^\s*place\b/m.test(readFileSync(`examples/${n}`, "utf8")))) {
      const r = planToJson(readFileSync(`examples/${name}`, "utf8"), { world: makeNodeWorld("examples") });
      const carried = [r.json, ...(r.pages ?? []).map((p) => p.json)].some((d) => d?.instances !== undefined);
      expect(
        (r.dropped ?? []).some((d) => d.clause === "place"),
        name,
      ).toBe(!carried);
    }
  });

  it("every gap reports only clauses the scope table names as not carried", () => {
    const notCarried = new Set(PLAN_JSON_SCOPE.flatMap((r) => r.dropped ?? []));
    for (const name of GAPS) {
      const r = planToJson(readFileSync(`examples/${name}`, "utf8"), { world: makeNodeWorld("examples") });
      for (const row of r.dropped ?? []) expect(notCarried, `${name}: ${row.clause}`).toContain(row.clause);
    }
  });
});

describe("the scope table and the code agree", () => {
  /** Every word `planToJson` can put in `dropped`: the note words, and `keep`, which has its own note. */
  const CLAUSES = ["keep", ...Object.keys(DROPPED_WORDS)].sort();

  it("every dropped clause has a row, and every row's clause is one", () => {
    const named = new Set(PLAN_JSON_SCOPE.flatMap((r) => r.dropped ?? []));
    expect(
      CLAUSES.filter((c) => !named.has(c)),
      "clauses with no scope row",
    ).toEqual([]);
    expect(
      [...named].filter((c) => !CLAUSES.includes(c)),
      "scope rows naming no clause",
    ).toEqual([]);
  });

  // RM3.1c item 3: the table against the grammar's own word lists, so a new statement or element
  // cannot ship without a row that says whether it travels.
  it("every statement and element keyword of the grammar has a row", () => {
    const words = new Set(PLAN_JSON_SCOPE.flatMap((r) => r.form.match(/[A-Za-z_]+/g) ?? []));
    // `datum`, `show` and `sheet` start a statement by position, so no list of starts holds them.
    const starts = [...KEYWORDS.control, ...KEYWORDS.element, ...STATEMENT_STARTS, "datum", "show", "sheet"];
    expect(starts.length).toBeGreaterThan(60);
    expect(starts.filter((w) => !words.has(w))).toEqual([]);
  });

  it("a row names a clause exactly when it does not wholly travel", () => {
    for (const r of PLAN_JSON_SCOPE) {
      const lossy = r.status === "partial" || r.status === "dropped";
      expect((r.dropped?.length ?? 0) > 0, r.form).toBe(lossy);
    }
    expect(new Set(PLAN_JSON_SCOPE.map((r) => r.form)).size).toBe(PLAN_JSON_SCOPE.length);
  });

  it("`place` travels in part, and the ground and `floor` are in scope", () => {
    const status = (form: string): string | undefined => PLAN_JSON_SCOPE.find((r) => r.form === form)?.status;
    expect(status("component + place")).toBe("partial");
    expect(status("room … floor <pattern>")).toBe("round-trips");
    expect(status("outdoor")).toBe("partial");
    expect(status("fence")).toBe("partial");
    expect(Object.keys(DROPPED_WORDS)).not.toContain("outdoor");
    expect(Object.keys(DROPPED_WORDS)).not.toContain("fence");
    expect(Object.keys(DROPPED_WORDS)).not.toContain("floor");
  });
});

describe("written turns and catalogued sizes (RM9.648)", () => {
  const room = "room id=r at (0,0) size 4000x4000";
  const wc = `walls from rooms exterior 200 partition 100\n${room}\nfurniture id=f wc in r anchor`;
  const twice = (body: string) =>
    `component c() {\n${body}\n}\nplace c() as x at (0,0)\nplace c() as y at (10000,0) rotate 90 mirror x`;
  const wall = "wall id=w exterior thickness 200 { (0,0) (4000,0) }";
  const mirror = "furniture id=m mirror against wall w offset 2000 side left";

  function roundTrip(body: string) {
    const src = `plan "p" {\n${body}\n}`;
    const out = planToJson(src);
    expect(out.json, JSON.stringify(out.diagnostics)).toBeDefined();
    const conv = sourceFromJson(JSON.stringify(out.json));
    if ("error" in conv) throw new Error(JSON.stringify(conv.error));
    expect(conv.notes).toEqual([]);
    const run = (s: string): Run => {
      const drawing = compile(s);
      expect(drawing.svg, JSON.stringify(drawing.diagnostics)).toBeTruthy();
      const facts = describePlan(s);
      expect(facts.ok).toBe(true);
      return { svg: drawing.svg, facts, lint: lint(s) };
    };
    const original = run(src);
    const back = run(conv.source);
    expect(differs(original, back)).toEqual([]);
    return { out, original, back, source: conv.source };
  }

  it.each([0, 90, 180, 270])("keeps a written anchor turn of %i degrees", (turn) => {
    const { out, back } = roundTrip(`${wc} bottom rotate ${turn}`);
    expect(out.dropped).toBeUndefined();
    expect(out.json!.furniture[0]!.rotate).toBe(turn);
    expect(back.facts.furniture![0]!.rotate ?? 0).toBe(turn);
    if (turn === 0) expect(back.lint.map((d) => d.code)).toContain("W_FIXTURE_BACK_TO_ROOM");
  });

  it("leaves an implicit zero out and lets the opposite anchor derive a half turn", () => {
    expect(roundTrip(`${wc} top`).out.json!.furniture[0]).not.toHaveProperty("rotate");
    const { back } = roundTrip(`${wc} bottom`);
    expect(back.facts.furniture![0]!.rotate).toBe(180);
    expect(back.lint.map((d) => d.code)).not.toContain("W_FIXTURE_BACK_TO_ROOM");
  });

  it("keeps the local zero and both warnings under a second rotated, mirrored placement", () => {
    const { out, back } = roundTrip(twice(`${wc} bottom rotate 0`));
    expect(out.json!.components![0]!.body.furniture[0]!.rotate).toBe(0);
    expect(back.facts.furniture!.map((f) => f.rotate ?? 0)).toEqual([0, 90]);
    expect(back.lint.filter((d) => d.code === "W_FIXTURE_BACK_TO_ROOM")).toHaveLength(2);
  });

  it("keeps written turns in the component while a placement can cancel them on the plan", () => {
    const { out } = roundTrip(`component part() {
  furniture id=a wc at (0,0) size 400x700 rotate 180
  furniture id=b wc at (1000,0) size 400x700 rotate 0
}
place part() as south at (0,5000) mirror y
place part() as turned at (5000,5000) rotate 180`);
    const { components, furniture } = out.json!;
    expect(components![0]!.body.furniture.map((f) => f.rotate)).toEqual([180, 0]);
    expect(furniture.map((f) => [f.id, f.rotate, f.mirror])).toEqual([
      ["south.a", undefined, true],
      ["south.b", 180, true],
      ["turned.a", undefined, undefined],
      ["turned.b", 180, undefined],
    ]);
  });

  it.each([50, 100, 200])("replays a default that snaps to zero on grid %i", (grid) => {
    for (const piece of [mirror, "furniture id=m mirror against r.right offset 2000"]) {
      const { out, source } = roundTrip(`grid ${grid}\n${wall}\n${room}\n${piece}`);
      expect(out.diagnostics.map((d) => d.code)).toEqual(grid === 50 ? [] : ["W_GRID_SNAPPED"]);
      expect(out.dropped).toEqual(grid === 100 ? [{ clause: "snap warnings", count: 1 }] : undefined);
      const line = source.split("\n").find((s) => s.includes("furniture id=m"))!;
      expect(line.includes(" size ")).toBe(grid !== 200);
      const expected = grid === 200 ? ["W_GRID_SNAPPED"] : [];
      expect(compile(source).diagnostics.map((d) => d.code)).toEqual(expected);
      if (grid === 200) {
        for (const key of ["width", "height", "rotate"]) expect(out.json!.furniture[0]).not.toHaveProperty(key);
      }
    }
  });

  it("counts just the lost warning beside two repeated defaults", () => {
    const { out, source } = roundTrip(
      `grid 200\n${twice(`${wall}\n${mirror}`)}\nfurniture id=t dining_table at (5000,0) size 1010x800`,
    );
    const snaps = (ds: Diagnostic[]) => ds.filter((d) => d.code === "W_GRID_SNAPPED").map((d) => d.instance);
    expect(snaps(out.diagnostics)).toEqual(["x", "y", undefined]);
    expect(snaps(compile(source).diagnostics)).toEqual(["x", "y"]);
    expect(out.dropped).toEqual([{ clause: "snap warnings", count: 1 }]);
  });

  it("keeps refusing a written zero, including an explicit JSON dimension", () => {
    const src = `plan "p" { grid 200 ${wall} ${mirror} }`;
    const json = planToJson(src).json!;
    const row = { ...json.furniture[0], width: 1000, height: 0 };
    const conv = sourceFromJson(JSON.stringify({ ...json, furniture: [row] }));
    if ("error" in conv) throw new Error(JSON.stringify(conv.error));
    for (const s of [`plan "p" { grid 200 ${wall} ${mirror} size 1000x0 }`, conv.source])
      expect(compile(s).diagnostics.map((d) => d.code)).toContain("E_FURN_SIZE");
  });
});
