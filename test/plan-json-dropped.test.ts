/** every clause is reported on the plan that has it, and alone; a multi-storey plan answers for the export in hand; the keep path is the same path, and unchanged;… */

import { exampleNames } from "./helpers/corpus.js";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  lint,
  planFromJson,
  planToJson,
  type PlanJsonDropped,
  type PlanJsonDroppedClause,
} from "../src/index.js";
import { cmdCompile } from "../src/cli/commands-render.js";
import { type Args, makeNodeWorld, nodeIo, parseArgs } from "../src/cli/io.js";
import { renderArtifact } from "../src/cli/serialize.js";
import { BUILTIN_DEFS } from "../src/elements/defs.js";
import { type PlanJson, UNPROJECTED_KINDS } from "../src/plan-json.js";
import { CANNOT_ROUND_TRIP } from "./tables/plan-json-gaps.js";

/**
 * Issue #366: `compile -f json` says what the format could not carry, the way it has always said
 * so for keeps. The report is data on `planToJson().dropped` and on the `--json` envelope, and
 * one stderr note per clause. It never touches the document, and a plan that drops nothing has
 * no report at all.
 */

const ARGS: Args = { _: [] };

const WALL = "wall id=a exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }";
const ROOM = 'room id=r at (0,0) size 4000x3000 label "Hall"';

/** A plan with one line more than a plan that drops nothing. */
const planWith = (line: string): string => `plan "p" {\n  units mm\n  ${WALL}\n  ${ROOM}\n  ${line}\n}\n`;

/** A plan that drops two clauses, for what the CLI does with a report. */
const REPORTED = planWith("legend\n  axes { x at 0, 4000 y at 0 }");

/** One line per clause: each is the only thing its plan drops. */
const ONE_LINE: Array<[Exclude<PlanJsonDroppedClause, "keep" | "level" | "datum" | "auto id">, string]> = [
  ["poche hatch", "wall id=h exterior thickness 200 material poche scale 2 { (0,4000) (4000,4000) }"],
  // BW15.4: an annotation the document has no field for.
  ["wall retaining", "wall id=k garden thickness 250 retaining left { (0,4000) (4000,4000) }"],
  // RM9.63: the same, for the `load_bearing` annotation.
  ["wall load_bearing", "wall id=k garden thickness 250 load_bearing { (0,4000) (4000,4000) }"],
  // RM3.1c: two walls of one category pass the point; the document's `wall garden` finds the first.
  [
    "opening host",
    "wall id=k garden thickness 200 { (6000,0) (9000,0) }\n  wall id=k2 garden thickness 200 { (6000,40) (9000,40) }\n  opening id=o at (7000,20) width 900 wall k2",
  ],
  // RM3.1c: with `dims auto` the arc's own leader is shared with the call-out; the way back draws both.
  [
    "dim radius",
    "dims auto all\n  wall id=k garden thickness 200 { (6000,0) (9000,0) arc (9000,3000) radius 1500 cw }\n  dim radius k",
  ],
  ["circle", "room id=c circle at (9000,1500) radius 1000"],
  ["label at", 'room id=l at (5000,0) size 2000x2000 label "L" at (5500,500)'],
  ["column order", "column id=k at (5000,0) size 300x300\n  furniture id=b bed at (5500,0) size 1000x2000"],
  ["stair", "stair id=s at (5000,0) size 1000x3000 dir up"],
  ["elevator", "elevator id=e at (5000,0) size 1500x1500"],
  ["escalator", "escalator id=e at (5000,0) size 1000x4000 dir up"],
  ["roof", "roof polygon (0,0) (4000,0) (4000,3000)"],
  ["void", "void id=v at (500,500) size 1000x1000"],
  // `outdoor` and `fence` travel since RM3.1; what does not is their order against a room, a piece.
  ["outdoor order", "outdoor id=o lawn at (5000,0) size 2000x2000\n  room id=r2 at (9000,0) size 1000x1000"],
  ["fence order", "fence id=f picket { (5000,0) (7000,0) }\n  furniture id=b bed at (5500,0) size 1000x2000"],
  // RM3.1 second half: a `place` is carried (`components`/`instances`), so what is left to report is
  // the nested one the record cannot hold, an order no position restates, and the parameters.
  [
    "place",
    "component bay() { column id=k at (0,0) size 300x300 }\n  component row() { place bay() as i at (0,0) }\n  place row() as a at (5000,0)",
  ],
  [
    "place order",
    "furniture id=b bed at (500,500) size 1000x2000\n  component bay() {\n    room id=x at (0,0) size 1000x1000\n    furniture id=c bed at (100,100) size 400x400\n  }\n  place bay() as a at (5000,0)\n  room id=r2 at (9000,0) size 1000x1000",
  ],
  [
    "component arguments",
    "component bay(w) { column id=k at (0,0) size w x 300 }\n  place bay(300) as a at (5000,0)\n  place bay(400) as b at (6000,0)",
  ],
  // RM3.1, review round 2: beside a `place` the way back writes `walls from rooms` before the openings,
  // so an opening written before a statement that derives one comes back after the derived one. With no
  // `place` the document says where the statement stands (`after_openings`, RM9.595).
  [
    "opening order",
    "component bay() { column id=k at (0,0) size 300x300 }\n  place bay() as a at (12000,0)\n  room id=p at (4000,0) size 3000x3000\n  room id=q at (7000,0) size 3000x3000\n  opening id=ro on q.bottom at center width 900\n  walls from rooms exterior 200 partition 100 { open id=o between p and q }",
  ],
  ["zone", 'zone west "West" { room id=z at (5000,0) size 2000x2000 }'],
  ["axes", "axes { x at 0, 4000 y at 0 }"],
  ["site boundary", "site { street south boundary (0,0) (5000,0) (5000,4000) }"],
  ["site ground", "site { street south ground -450 }"],
  // BW15.1: ±0's absolute elevation and its vertical datum, a label the document has no field for.
  ["site datum", 'site { street south datum 680960 "DHHN2016" }'],
  // BW15.2: the ground's triangles, which the document has no field for.
  ["site terrain", "site { street south terrain { tri (0,0,0) (4000,0,0) (0,3000,0) } }"],
  // RM-D144: a site with no `street` is left out of the document, its `hemisphere` with it.
  ["site hemisphere", "site { hemisphere south }"],
  ["schedule rooms", "schedule rooms"],
  ["schedule openings", "schedule openings"],
  ["schedule outdoor", "schedule outdoor"],
  ["legend", "legend"],
  // RM9.103: a plan-level drawing switch the document has no field for, reported with no route too.
  ["show route", "show route ped"],
  ["hidden", "north hidden"],
  ["notes", 'notes "one" "two"'],
  ["sheet text", 'sheet text { total "SUMME" }'],
  ["decimal mark", 'sheet text { decimal "," }'],
  ["theme", "theme blueprint"],
  ["style", 'style wall { stroke: "#111111" }'],
  ["accTitle", 'accTitle "Title"'],
  ["accDescr", 'accDescr "Description"'],
  // RM9.595: the document holds what the plan draws, so the way back compiles without the warning.
  ["snap warnings", "grid 50\n  furniture id=t dining_table at (5500,0) size 1010x800"],
  ["unknown materials", "wall id=k garden thickness 200 material brickk { (0,4000) (4000,4000) }"],
];

const clauses = (rows: PlanJsonDropped[] | undefined): string[] => (rows ?? []).map((r) => r.clause);

/** `compile`, in process, with stdout and stderr captured. */
async function compileCli(argv: string[]): Promise<{ exit: number; stdout: string; stderr: string }> {
  let stdout = "";
  let stderr = "";
  const out = process.stdout.write.bind(process.stdout);
  const err = process.stderr.write.bind(process.stderr);
  const sink =
    (to: "out" | "err") =>
    (chunk: string | Uint8Array): boolean => {
      const s = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
      if (to === "out") stdout += s;
      else stderr += s;
      return true;
    };
  process.stdout.write = sink("out") as typeof process.stdout.write;
  process.stderr.write = sink("err") as typeof process.stderr.write;
  try {
    const exit = await cmdCompile(parseArgs(argv), nodeIo());
    return { exit, stdout, stderr };
  } finally {
    process.stdout.write = out;
    process.stderr.write = err;
  }
}

describe("every clause is reported on the plan that has it, and alone", () => {
  it.each(ONE_LINE)("%s", async (clause, line) => {
    const source = planWith(line);
    const r = planToJson(source);
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(clauses(r.dropped)).toEqual([clause]);
    const rendered = await renderArtifact(source, "json", ARGS, ".", "all");
    expect(rendered.notes).toHaveLength(1);
    // `auto id` has words of its own: the document carries the ids, not that they were unwritten.
    // So have the four kinds the document lists and cannot write back (RM9.12).
    // Each under the key that lists it, by name.
    const listedUnder: Record<string, string> = {
      stair: "verticals",
      elevator: "verticals",
      escalator: "verticals",
      void: "voids",
    };
    const key = listedUnder[clause];
    if (key !== undefined)
      expect(rendered.notes?.[0]).toMatch(
        new RegExp(
          `^note: Plan JSON lists ${clause}s for reading only \\(\`${key}\`\\); a plan made from this export leaves out 1 ${clause}: .+ \\(the \\.arch source still holds it\\)$`,
        ),
      );
    else
      expect(rendered.notes?.[0]).toMatch(
        /^note: Plan JSON carries no .+; this export .+ \(the \.arch source still holds (it|them)\)$/,
      );
  });

  // RM9.1024: a statement of the plan's own, and one in a carried component, comes back without its id
  // (`defaults`). `auto id` is left to an element of an instance the record cannot hold, beside its `place`.
  it("auto id: only beside a `place` the record cannot hold", async () => {
    const pod = "component pod() { furniture bed at (500,500) size 1000x2000 }";
    const own = planWith("furniture bed at (5500,0) size 1000x2000");
    expect(planToJson(own).dropped).toBeUndefined();
    const carried = planWith(`${pod}\n  place pod() as a at (5500,0)`);
    expect(planToJson(carried).dropped).toBeUndefined();
    const nested = planWith(`${pod}\n  component two() { place pod() as p at (0,0) }\n  place two() as a at (5500,0)`);
    expect(planToJson(nested).dropped).toEqual([
      { clause: "auto id", count: 1, ids: ["a.p.bed_1"] },
      { clause: "place", count: 1, ids: ["a.p"] },
    ]);
    const rendered = await renderArtifact(nested, "json", ARGS, ".", "all");
    expect(rendered.notes?.[0]).toMatch(
      /^note: Plan JSON writes the id of an element that a flattened `place` made, so an id the plan did not write comes back as a written id; this export writes 1 auto id: a\.p\.bed_1 \(the \.arch source still leaves it unwritten\)$/,
    );
  });

  // RM9.1024: the row says so (`defaults`) and the id comes back unwritten, so nothing is reported.
  it("an `opening` with no `id=` is named as unwritten, a written one is not (cards RM9.450, RM9.1024)", () => {
    const wall = "wall id=q partition thickness 100 { (5000,0) (5000,4000) }";
    const out = (id: string) => planToJson(planWith(`${wall}\n  opening${id} at (5000,2000) width 900 wall q`));
    expect(out("").dropped).toBeUndefined();
    expect(out("").json!.openings.map((o) => [o.id, o.defaults])).toEqual([["opening_1", ["id"]]]);
    expect(out(" id=opening_1").dropped).toBeUndefined();
    expect(out(" id=opening_1").json!.openings.map((o) => [o.id, o.defaults])).toEqual([["opening_1", undefined]]);
  });

  it("names an outdoor surface's generated id as unwritten even when the same spelling can be written", async () => {
    const source = planWith("outdoor lawn at (5000,0) size 2000x2000");
    // RM9.1024: the row's `defaults` names the id, and nothing is reported.
    expect(planToJson(source).dropped).toBeUndefined();
    expect((await renderArtifact(source, "json", ARGS, ".", "all")).notes).toBeUndefined();
    expect(planToJson(source).json!.outdoor!.map((o) => o.defaults)).toEqual([["id"]]);
    const written = source.replace("outdoor lawn", "outdoor id=lawn_1 lawn");
    expect(planToJson(written).dropped).toBeUndefined();
    const bare = JSON.parse(JSON.stringify(planToJson(source).json));
    delete bare.outdoor[0].defaults;
    expect(bare).toEqual(planToJson(written).json);
  });

  it("counts a `sheet text`'s words and says its decimal mark apart", async () => {
    const source = planWith('sheet text { decimal "," total "SUMME" name "RAUM" }');
    expect((await renderArtifact(source, "json", ARGS, ".", "all")).notes).toEqual([
      "note: Plan JSON carries no sheet words; this export leaves out 2 sheet words (the .arch source still holds them)",
      'note: Plan JSON carries no decimal marks; this export leaves out `decimal ","` (the .arch source still holds it)',
    ]);
  });

  it("counts what the plan has, and says it or them to match", async () => {
    const r = await renderArtifact(planWith('notes "one" "two"'), "json", ARGS, ".", "all");
    expect(r.notes?.[0]).toContain("leaves out 2 sheet notes (the .arch source still holds them)");
  });

  it("names five ids in a note, and hands the rest to --json", async () => {
    const stairs = Array.from(
      { length: 7 },
      (_, i) => `stair id=s${i} at (${5000 + i * 1200},0) size 1000x3000 dir up`,
    );
    const r = await renderArtifact(planWith(stairs.join("\n  ")), "json", ARGS, ".", "all");
    expect(r.notes?.[0]).toContain("leaves out 7 stairs: s0, s1, s2, s3, s4 and 2 more (");
    expect(r.dropped?.[0]?.ids).toHaveLength(7);
  });

  // RM9.103: with no route in the plan the line used to vanish from the export without a word.
  it("`show route` is reported by the kinds it names, with or without a route", async () => {
    const bare = planToJson(planWith("show route ped\n  show route fire"));
    expect(bare.dropped).toEqual([{ clause: "show route", count: 2, ids: ["ped", "fire"] }]);
    // The report is beside the document: the line adds nothing to it.
    expect(bare.json).toEqual(planToJson(planWith("")).json);
    expect((await renderArtifact(planWith("show route ped"), "json", ARGS, ".", "all")).notes).toEqual([
      "note: Plan JSON carries no `show route` switches; this export leaves out 1 kind shown by `show route`: ped (the .arch source still holds it)",
    ]);
    // The parser keeps a kind once, so a repeated line counts as one kind, in the order first written.
    const repeated = planWith("show route ped\n  show route service\n  show route ped");
    expect(planToJson(repeated).dropped).toEqual([{ clause: "show route", count: 2, ids: ["ped", "service"] }]);
    expect((await renderArtifact(repeated, "json", ARGS, ".", "all")).notes).toEqual([
      "note: Plan JSON carries no `show route` switches; this export leaves out 2 kinds shown by `show route`: ped, service (the .arch source still holds them)",
    ]);
    // With a route, the route and the switch are each their own row.
    const routed = planToJson(planWith("route id=w ped (0,-500) (4000,-500)\n  show route ped"));
    expect(routed.dropped).toEqual([
      { clause: "route", count: 1, ids: ["w"] },
      { clause: "show route", count: 1, ids: ["ped"] },
    ]);
  });

  it("counts the `W_GRID_SNAPPED` warnings a compile lists, not the numbers that moved (RM9.595)", () => {
    const rows = (body: string) => {
      const src = planWith(`grid 50\n  ${body}`);
      const warned = compile(src).diagnostics.filter((d) => d.code === "W_GRID_SNAPPED").length;
      const row = planToJson(src).dropped?.find((d) => d.clause === "snap warnings");
      expect(row?.count ?? 0).toBe(warned);
      return warned;
    };
    // Both sides of a size are one warning, and so is a catalogued size nobody wrote.
    expect(rows("furniture id=t dining_table at (5500,0) size 1010x820")).toBe(1);
    // A room's position moves without a warning, so there is none to lose.
    expect(rows("room id=z at (5010,0) size 1000x1000")).toBe(0);
  });

  it("an empty block drops nothing, so it says nothing", () => {
    expect(planToJson(planWith("theme { }")).dropped).toBeUndefined();
  });

  it("a `poche` wall with no scale or angle has no hatch to lose, and the angle alone counts", () => {
    expect(
      planToJson(planWith("wall id=h exterior thickness 200 material poche { (0,4000) (4000,4000) }")).dropped,
    ).toBeUndefined();
    expect(
      clauses(
        planToJson(planWith("wall id=h exterior thickness 200 material poche angle 30 { (0,4000) (4000,4000) }"))
          .dropped,
      ),
    ).toEqual(["poche hatch"]);
    // A material other than the default carries its own scale, so it is not reported.
    expect(
      planToJson(planWith("wall id=h exterior thickness 200 material brick scale 2 { (0,4000) (4000,4000) }")).dropped,
    ).toBeUndefined();
  });

  it("a column after the last piece of furniture has no order to lose", () => {
    const after = "furniture id=b bed at (5500,0) size 1000x2000\n  column id=k at (5000,0) size 300x300";
    expect(planToJson(planWith(after)).dropped).toBeUndefined();
  });

  it("a `place`d element is listed once, under its dotted id", () => {
    const source = `plan "p" {
  units mm
  component bay() { stair id=s at (0,0) size 1000x3000 dir up }
  place bay() as a at (0,0)
  place bay() as b at (2000,0)
}
`;
    // The `place`s themselves are carried (RM3.1, `components`/`instances`), so they are not reported;
    // a component's body has no member for a stair, so the stair still is.
    expect(planToJson(source).dropped).toEqual([{ clause: "stair", count: 2, ids: ["a.s", "b.s"] }]);
    expect(planToJson(source).json?.instances?.map((p) => p.name)).toEqual(["a", "b"]);
    // A carried `place` on a plan that drops nothing else has no report at all.
    expect(
      planToJson(planWith("component bay() { column id=k at (0,0) size 300x300 }\n  place bay() as a at (5000,0)"))
        .dropped,
    ).toBeUndefined();
  });
});

describe("a wall category that names the demolished host on the way back", () => {
  const door = "door id=d at (2000,0) width 900";
  const walls = (
    category: string,
    status = "demolish",
  ) => `wall id=${category} ${category} thickness 200 status ${status} { (0,0) (4000,0) }
  wall id=replacement ${category} thickness 100 status new { (0,0) (4000,0) }`;
  const plan = (body: string) => `plan "Remodel" {\n  units mm\n  ${body}\n}\n`;
  const placed = (body: string) => `component bay() {
    ${body}
  }
  place bay() as a at (0,0)
  place bay() as b at (9000,0) rotate 90 mirror x`;

  function expectRefusal(body: string, ids: string[], level?: number): void {
    const out = planToJson(plan(body));
    expect(out.diagnostics).toEqual([]);
    const doc = level === undefined ? out.json : out.pages?.find((p) => p.level === level)?.json;
    const back = planFromJson(doc);
    expect(back.diagnostics).toEqual([]);
    const errors = compile(back.source!).diagnostics.filter((d) => d.severity === "error");
    expect(errors.map((d) => d.code)).toEqual(ids.map(() => "E_OPENING_ON_DEMOLISHED_WALL"));
    expect(out.dropped?.filter((r) => r.clause === "opening host")).toEqual([
      { clause: "opening host", count: ids.length, ids, ...(level !== undefined ? { level } : {}) },
    ]);
  }

  it.each(["exterior", "interior", "partition"])("reports a door on a demolished wall named %s", (category) => {
    expectRefusal(`${walls(category)}\n  ${door}`, ["d"]);
  });

  it("checks the exported category even when the old wall had another one", () => {
    expectRefusal(`${walls("exterior").replace("exterior thickness", "partition thickness")}\n  ${door}`, ["d"]);
  });

  it("recognises the exterior ring derived from rooms, closer than its replacement", () => {
    expectRefusal(
      `${ROOM}
  walls from rooms exterior 200 partition 100 status demolish
  wall id=replacement exterior thickness 100 status new { (0,20) (4000,20) }
  ${door}`,
      ["d"],
    );
  });

  it("checks the local wall name in both placements and reports the plan ids", () => {
    expectRefusal(placed(`${walls("exterior")}\n    ${door}`), ["a.d", "b.d"]);
    expectRefusal(`${placed(walls("exterior"))}\n  ${door}`, ["d"]);
  });

  it("reports only the upstairs door when storeys reuse the same ids", () => {
    expectRefusal(
      `level 1 {
    ${walls("exterior", "existing")}
    ${door}
  }
  level 2 {
    ${walls("exterior")}
    ${door}
  }`,
      ["d"],
      2,
    );
  });

  it("keeps a namesake standing wall, even when another wall is demolished", () => {
    const bays = placed(`${walls("exterior", "existing")}\n    ${door}`);
    const elsewhere = "wall id=old partition thickness 100 status demolish { (0,5000) (4000,5000) }";
    for (const source of [plan(bays), plan(`${bays}\n  ${elsewhere}`)]) {
      const out = planToJson(source);
      expect(out.diagnostics).toEqual([]);
      expect(out.dropped).toBeUndefined();
      const back = planFromJson(out.json);
      expect(back.diagnostics).toEqual([]);
      const original = compile(source);
      expect(original.svg).toBeDefined();
      expect(compile(back.source!).svg).toBe(original.svg);
    }
  });
});

describe("a multi-storey plan answers for the export in hand", () => {
  const TWO_STOREYS = `plan "t" {
  units mm
  legend
  level 1 "Ground floor" {
    void id=v at (0,0) size 2000x2000
  }
  level 2 {
    stair id=s at (0,0) size 1000x3000 dir up
  }
}
`;

  it("rows held by a storey name it; a plan-wide row does not", () => {
    expect(planToJson(TWO_STOREYS).dropped).toEqual([
      { clause: "level", count: 1, text: 'level 1 "Ground floor"', level: 1 },
      { clause: "void", count: 1, ids: ["v"], level: 1 },
      { clause: "level", count: 1, text: "level 2", level: 2 },
      { clause: "stair", count: 1, ids: ["s"], level: 2 },
      { clause: "legend", count: 1 },
    ]);
  });

  it("the whole set reports every storey", async () => {
    const r = await renderArtifact(TWO_STOREYS, "json", ARGS, ".", "all");
    expect(clauses(r.dropped)).toEqual(["level", "void", "level", "stair", "legend"]);
    expect(r.notes?.[0]).toContain(
      'leaves out `level 1 "Ground floor"`, `level 2` (the .arch source still holds them)',
    );
  });

  it("names only the selected storey's unwritten surface ids, in source order", async () => {
    const source = `plan "Surfaces" {
  units mm
  legend
  level 1 "Ground floor" {
    outdoor id=lawn_1 lawn at (0,0) size 2000x2000
  }
  level 2 {
    outdoor paving polygon (0,0) (1000,0) (1000,1000)
    outdoor lawn at (2000,0) size 1000x1000
  }
}`;
    const upper = await renderArtifact(source, "json", ARGS, ".", { level: 2 });
    // The first lawn's written id is reserved even when only the upper storey is exported.
    // RM9.1024: in the rows' `defaults`, no longer a report.
    expect(upper.dropped?.filter((r) => r.clause === "auto id")).toEqual([]);
    const page = JSON.parse(upper.bytes as string) as PlanJson;
    expect(page.outdoor!.map((o) => [o.id, o.defaults])).toEqual([
      ["paving_1", ["id"]],
      ["lawn_2", ["id"]],
    ]);
    const lower = await renderArtifact(source, "json", ARGS, ".", { level: 1 });
    expect(clauses(lower.dropped)).toEqual(["level", "legend"]);
  });

  it("--level reports that storey and the plan-wide rows, never another storey's", async () => {
    const r = await renderArtifact(TWO_STOREYS, "json", ARGS, ".", { level: 2 });
    expect(clauses(r.dropped)).toEqual(["level", "stair", "legend"]);
    // The note's words for a void (RM9.12: the document lists it, and cannot write it back).
    expect(r.notes?.join("\n")).toContain("lists stairs for reading only (`verticals`)");
    expect(r.notes?.join("\n")).not.toContain("voids");
  });

  it("and the other storey the other way round", async () => {
    const one = await renderArtifact(TWO_STOREYS, "json", ARGS, ".", { level: 1 });
    expect(clauses(one.dropped)).toEqual(["level", "void", "legend"]);
  });

  it("a `datum level` is a plan-wide row, after the storeys' (BW11)", () => {
    const withDatum = TWO_STOREYS.replace("  legend\n", "  legend\n  datum level 2\n");
    expect(planToJson(withDatum).dropped).toEqual([
      { clause: "level", count: 1, text: 'level 1 "Ground floor"', level: 1 },
      { clause: "void", count: 1, ids: ["v"], level: 1 },
      { clause: "level", count: 1, text: "level 2", level: 2 },
      { clause: "stair", count: 1, ids: ["s"], level: 2 },
      { clause: "datum", count: 1, text: "datum level 2" },
      { clause: "legend", count: 1 },
    ]);
  });
});

describe("the keep path is the same path, and unchanged", () => {
  const KEEPS = readFileSync("test/keep-corpus/on-axis.arch", "utf8");

  it("droppedKeeps and the keep note stand; `dropped` counts the keeps too", async () => {
    const p = planToJson(KEEPS);
    expect(p.droppedKeeps).toBe(6);
    expect(p.dropped?.[0]).toEqual({ clause: "keep", count: 6 });
    const r = await renderArtifact(KEEPS, "json", ARGS, ".", "all");
    expect(r.notes?.[0]).toBe(
      "note: Plan JSON carries no keep that reads an axis, another storey, the lot or a nested or imported instance; this export leaves out the plan's 6 keeps (the .arch source still holds them)",
    );
  });
});

describe("counts and order", () => {
  it("reports the keeps first and each other clause after them", async () => {
    const src = readFileSync("test/keep-corpus/on-axis.arch", "utf8").replace(/}\s*$/, "  legend\n}\n");
    const r = await renderArtifact(src, "json", ARGS, ".", "all");
    expect(r.notes?.[0]).toMatch(/^note: Plan JSON carries no keep /);
    expect(r.notes?.some((n) => n.includes("legend"))).toBe(true);
  });

  it("counts every `axes` block and every styled kind", () => {
    const lines = [
      "axes { x at 0, 4000 y at 0 }",
      'style wall { stroke: "#111111" }',
      'style room { fill: "#222222" }',
    ];
    const p = planToJson(planWith(lines.join("\n  ")));
    expect(p.dropped?.find((d) => d.clause === "style")?.count).toBe(2);
    expect(p.dropped?.find((d) => d.clause === "axes")?.count).toBeGreaterThan(0);
  });
});

describe("the CLI", () => {
  // In a temporary directory: a file under `test/fixtures` would join the corpus sweeps.
  const dir = mkdtempSync(join(tmpdir(), "archlang-366-"));
  const path = join(dir, "plan.arch");
  writeFileSync(path, REPORTED);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("a green export stays green, with the report on stderr and the bytes on stdout", async () => {
    const r = await compileCli([path, "-f", "json", "-o", "-"]);
    expect(r.exit).toBe(0);
    expect(r.stderr).toContain("note: Plan JSON carries no legends;");
    expect(r.stderr).toContain("note: Plan JSON carries no axes;");
    expect(JSON.parse(r.stdout).version).toBe(1);
    expect(r.stdout).not.toContain("note:");
  });

  it("--quiet silences the notes, and leaves the exit alone", async () => {
    const r = await compileCli([path, "-f", "json", "-o", "-", "--quiet"]);
    expect(r.exit).toBe(0);
    expect(r.stderr).toBe("");
  });

  it("--json carries `dropped` beside the diagnostics, never among them", async () => {
    const r = await compileCli([path, "-f", "json", "--json"]);
    expect(r.exit).toBe(0);
    const env = JSON.parse(r.stdout);
    expect(env.ok).toBe(true);
    expect(env.dropped).toEqual(planToJson(REPORTED).dropped);
    expect(env.diagnostics).toEqual([]);
  });

  it("--json on a multi-storey plan carries it on the envelope too", async () => {
    const r = await compileCli(["examples/two-storey.arch", "-f", "json", "--json"]);
    expect(r.exit).toBe(0);
    const env = JSON.parse(r.stdout);
    expect(env.pages.map((p: { level: number }) => p.level)).toEqual([1, 2]);
    expect(clauses(env.dropped)).toContain("level");
  });

  it("a drawing format reports nothing: `dropped` belongs to Plan JSON", async () => {
    const r = await compileCli([path, "--json"]);
    expect(r.exit).toBe(0);
    expect("dropped" in JSON.parse(r.stdout)).toBe(false);
    expect(r.stderr).toBe("");
  });

  // A plan that names every id: `examples/studio.arch` leaves its walls and windows unnamed, which
  // is the `auto id` report since RM3.1 (review M1).
  it("a plan that drops nothing has no key, no note and the bytes it always had", async () => {
    const source = planWith("door id=d at (2000,3000) width 900 wall exterior hinge left swing in");
    const file = join(dir, "named.arch");
    writeFileSync(file, source);
    const { json, dropped } = planToJson(source);
    expect(dropped).toBeUndefined();
    const text = await compileCli([file, "-f", "json", "-o", "-"]);
    expect(text.stderr).toBe("");
    expect(text.stdout).toBe(`${JSON.stringify(json, null, 2)}\n`);
    const env = await compileCli([file, "-f", "json", "--json"]);
    expect(env.stderr).toBe("");
    expect("dropped" in JSON.parse(env.stdout)).toBe(false);
  });
});

describe("the report over the corpus", () => {
  const world = makeNodeWorld("examples");
  const EXAMPLES = exampleNames();
  // The document and its dropped clauses are two readings of the same projection.
  const reports = new Map<string, ReturnType<typeof planToJson>>();
  const report = (name: string) => {
    let result = reports.get(name);
    if (!result) {
      result = planToJson(readFileSync(`examples/${name}`, "utf8"), { world });
      reports.set(name, result);
    }
    return result;
  };

  // Before RM9.995 the three drum openings of library.arch went as points, which straight walls of
  // their category took over (`opening host`). Written `on <wall>`, they stay on the drum.
  it("keeps the three drum openings of library.arch on the drum", () => {
    const { json, dropped } = report("library.arch");
    expect(dropped?.filter((r) => r.clause === "opening host" || r.clause === "opening on")).toEqual([]);
    const drum = ["o_drum_s", "o_drum_n", "o_drum_w"].map((id) => json!.openings.find((o) => o.id === id)!);
    expect(drum.map((o) => o.on?.wall)).toEqual(["w_drum", "w_drum", "w_drum"]);
  });

  it.each(EXAMPLES)("keeps `dropped` out of every document in %s", (name) => {
    const r = report(name);
    for (const doc of [r.json, ...(r.pages ?? []).map((p) => p.json)]) expect(doc).not.toHaveProperty("dropped");
  });

  /**
   * The round-trip suite holds which examples come back the same. These two hold the report to
   * it, both ways: it speaks on every example that does not come back the same and on no other.
   * `imports.arch` is the library's gap and not the CLI's: with a file World it projects flat and
   * drops nothing (`cli-plan-json-roundtrip.test.ts`, `CLI_CLOSES`).
   */
  const GAPS = Object.keys(CANNOT_ROUND_TRIP).filter((n) => n !== "imports.arch");

  // Something other than `auto id`, which most plans report. Which clause, and that it accounts for
  // what differs, is the law's own (`plan-json-roundtrip-law.test.ts`, "every gap is accounted for").
  it("every example that does not come back the same reports something besides `auto id`", () => {
    const real = (name: string) => (report(name).dropped ?? []).filter((r) => r.clause !== "auto id");
    expect(GAPS.filter((name) => real(name).length === 0)).toEqual([]);
  });

  // An example that comes back the same may still write an id the plan did not (`auto id`,
  // RM3.1 review M1): a lost fact that no in-scope example's drawing, facts or lint shows.
  it("every example that does come back the same reports nothing but `auto id`", () => {
    const same = EXAMPLES.filter((n) => !GAPS.includes(n));
    expect(same.length).toBeGreaterThanOrEqual(8);
    const other = (name: string) => (report(name).dropped ?? []).filter((r) => r.clause !== "auto id");
    expect(same.filter((name) => other(name).length > 0)).toEqual([]);
  });
});

describe("the list cannot fall behind the language", () => {
  /** The element kinds `resolvedToJson` writes a row or a statement for. */
  const PROJECTED = [
    "wall",
    "room",
    "door",
    "window",
    "opening",
    "furniture",
    "dim",
    "column",
    "walls",
    "outdoor",
    "fence",
  ];

  it("every element kind is projected or reported", () => {
    const kinds = BUILTIN_DEFS.map((d) => d.kind).sort();
    expect(kinds).toEqual([...PROJECTED, ...UNPROJECTED_KINDS].sort());
  });
});

describe("losing a wall pin or an explicit zone (RM9.648)", () => {
  const wall = "wall id=w partition thickness 100 { (0,0) (4000,0) }";
  const door = "door id=d at (2000,0) width 900 wall exterior";
  const run = (body: string, gainsHost?: string) => {
    const src = `plan "p" {\n${body}\n}`;
    const out = planToJson(src);
    expect(out.json, JSON.stringify(out.diagnostics)).toBeDefined();
    const read = planFromJson(JSON.parse(JSON.stringify(out.json)));
    expect(read.diagnostics).toEqual([]);
    const view = (s: string) => {
      const drawing = compile(s);
      expect(drawing.svg).toBeTruthy();
      const facts = describePlan(s);
      expect(facts.ok).toBe(true);
      return { svg: drawing.svg, facts, warnings: drawing.diagnostics.map((d) => d.code) };
    };
    const before = view(src);
    const after = view(read.source!);
    const messages = (s: string) => lint(s).map(({ span: _span, ...rest }) => rest);
    if (gainsHost) {
      // Dropping the unmatched pin gives the element a host even outside the placement tolerance.
      const name = gainsHost === "opening" ? "cased opening" : gainsHost;
      expect(messages(src)).toEqual([
        {
          severity: "warning",
          code: `W_${gainsHost.toUpperCase()}_OFF_WALL`,
          message: `A ${name} has no host wall.`,
          relatedSpans: [
            {
              span: { start: src.indexOf(wall), end: src.indexOf(wall) + wall.length },
              message: 'nearest wall "w" is here',
            },
          ],
          hints: [`Name the wall the ${name} stands on with \`wall <id>\`.`],
        },
      ]);
      expect(messages(read.source!)).toEqual([]);
    } else {
      expect(messages(read.source!)).toEqual(messages(src));
    }
    return { dropped: out.dropped, before, after };
  };

  it.each(["door", "window", "opening"])("reports an unhosted %s that gains the partition", (kind) => {
    const warning = `W_${kind.toUpperCase()}_OFF_WALL`;
    for (const y of [0, 150, 151, 10000]) {
      const { dropped, before, after } = run(`${wall}\n${kind} id=d at (2000,${y}) width 900 wall exterior`, kind);
      expect(dropped).toEqual([{ clause: "opening host", count: 1, ids: ["d"] }]);
      expect(before.warnings).toEqual([warning]);
      // The nearest segment hosts even outside its 150 mm on-wall tolerance.
      expect(after.warnings).toEqual(y <= 150 ? [] : [warning]);
      expect(after.svg).not.toBe(before.svg);
      if (kind === "window") {
        expect(before.facts.windows[0]!.facing).toBe(y === 10000 ? "S" : "E");
        expect(after.facts.windows[0]!.facing).toBe(y <= 150 ? "N" : "S");
      } else {
        expect(before.facts.access.edges[0]!.hostWallId).toBeUndefined();
        expect(after.facts.access.edges[0]!.hostWallId).toBe("w");
      }
    }
  });

  it("keeps no host without walls, and the same host with a satisfied pin", () => {
    for (const body of [door, `${wall}\n${door.replace("exterior", "partition")}`]) {
      const { before, after, dropped } = run(body);
      expect(dropped).toBeUndefined();
      expect(after).toEqual(before);
    }
  });

  it("checks each local point and reports the qualified ids only on the affected floor", () => {
    const src = `plan "p" {
      component c() { ${wall} ${door} }
      level 1 { ${wall} ${door.replace("exterior", "partition")} }
      level 2 { place c() as a at (0,0) place c() as b at (10000,0) rotate 90 mirror x }
    }`;
    const out = planToJson(src);
    expect(out.dropped?.filter((r) => r.clause === "opening host")).toEqual([
      { clause: "opening host", count: 2, level: 2, ids: ["a.d", "b.d"] },
    ]);
  });

  it.each(["place first", "zone first", "place only"])(
    "records one explicit zone with the first label intact, %s",
    (order) => {
      const place = "place c() as a at (2000,0)";
      const zone = 'zone a "庭院" { room id=b at (0,0) size 1000x1000 } zone a "Later" {}';
      const lines =
        order === "place only" ? place : order === "place first" ? `${place}\n${zone}` : `${zone}\n${place}`;
      const { before, after, dropped } = run(`component c() { room id=r at (0,0) size 1000x1000 }\n${lines}`);
      expect(before.svg).toBe(after.svg);
      if (order === "place only") {
        expect(dropped).toBeUndefined();
        expect(after.facts).toEqual(before.facts);
        return;
      }
      expect(dropped).toEqual([{ clause: "zone", count: 1, ids: ["a"] }]);
      const first = before.facts.zones![0]!;
      expect(first.label).toBe(order === "zone first" ? "庭院" : undefined);
      expect(first.rooms).toEqual(order === "zone first" ? ["b", "a.r"] : ["a.r", "b"]);
      expect(first.floor_area_m2).toBe(2);
      expect(after.facts).toEqual({
        ...before.facts,
        zones: [{ id: "a", path: "a", rooms: ["a.r"], room_count: 1, floor_area_m2: 1 }],
      });
    },
  );
});
