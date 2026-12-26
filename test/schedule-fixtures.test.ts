/** RM4.2. The fixture schedule reads the same facts as describe().furniture. */
import { expect, it } from "vitest";
import { compile, describe, type FixtureScheduleRow, planFromJson, planToJson } from "../src/index.js";
import { resolve, resolveAll } from "../src/resolve-full.js";
import { describeRooms } from "../src/describe/select-rooms.js";
import { storeyPassUnits } from "../src/draw-budget.js";
import { format } from "../src/format.js";
import { KEYWORDS } from "../src/grammar/tokens.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { completion } from "../src/lsp.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";

const source = `plan "Fixtures" {
  units mm
  schedule fixtures
  room id=e at (0,0) size 4000x3000 label "浴室"
  room id=w at (4000,0) size 4000x3000 label "浴室"
  furniture wc at (300,300) label "标准" in e
  furniture toilet at (4500,300) label "标准" in w
  furniture toilet at (1300,300) label "标准" in e
  furniture wc at (2300,300) label "" in e
  furniture wc at (3300,300) in e
  furniture floor_lamp at (5000,1700) label "Light" in w
  furniture total at (6100,1100) size 300x300 label "A & B"
}`;
const off = (s: string) => s.replace("schedule fixtures", " ".repeat("schedule fixtures".length));

function text(src: string) {
  const result = compile(src);
  expect(result.errors).toEqual([]);
  return Array.from(result.svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g), (m) => m[1]!);
}

it("groups by room ID and non-empty label, disambiguating only the printed room names", () => {
  const data = describe(source);
  expect(data.diagnostics).toEqual([]);
  const expected: FixtureScheduleRow[] = [
    { room: "e", family: "wc", label: "标准", count: 2 },
    { room: "e", family: "wc", count: 2 },
    { room: "w", family: "wc", label: "标准", count: 1 },
    { family: "total", label: "A & B", count: 1 },
  ];
  expect(data.schedule_fixtures).toEqual(expected);
  expect(describeRooms(data, ["w"]).schedule_fixtures).toEqual([{ room: "w", family: "wc", label: "标准", count: 1 }]);
  expect(data.furniture).toEqual(describe(off(source)).furniture);
  expect(data.furniture).toHaveLength(7);
  expect(data.furniture[3]?.label).toBe("");
  expect(describe(off(source))).not.toHaveProperty("schedule_fixtures");
  expect(text(off(source))).not.toContain("标准");
  const words = text(source);
  expect(words.slice(words.indexOf("FIXTURE SCHEDULE"), words.indexOf("TOTAL") + 2)).toEqual([
    ..."FIXTURE SCHEDULE|ROOM|FAMILY|LABEL|COUNT".split("|"),
    ..."浴室 (e)|wc|标准|2|浴室 (e)|wc|-|2|浴室 (w)|wc|标准|1".split("|"),
    ..."-|total|A &amp; B|1|TOTAL|6".split("|"),
  ]);
  expect(words).not.toContain("Light");
});

it("names only listed rooms, falls back to IDs and leaves custom categories alone", () => {
  const src = `plan "Names" {
    schedule fixtures
    schedule rooms
    room id=r_bath at (0,0) size 3000x3000 label "Bathroom"
    room id=b at (3000,0) size 3000x3000 label "Bathroom"
    room id=c at (6000,0) size 3000x3000 label ""
    furniture wc at (300,300) in r_bath
    furniture wc at (1300,300) label "" in r_bath
    furniture floor_lamp in b centered
    furniture table_lamp at (6500,500) size 300x300 in c
  }`;
  const words = text(src);
  const start = words.indexOf("FIXTURE SCHEDULE");
  expect(words.slice(start + 5, start + 15)).toEqual("Bathroom|wc|-|2|c|table_lamp|-|1|TOTAL|3".split("|"));
  expect(describe(src).schedule_fixtures).toEqual([
    { room: "r_bath", family: "wc", count: 2 },
    { room: "c", family: "table_lamp", count: 1 },
  ]);
  expect(
    compile(src.replace("schedule fixtures\n    schedule rooms", "schedule rooms\n    schedule fixtures")).svg,
  ).toBe(compile(src).svg);
});

it("keeps the ID visible when a shared room label is clipped", () => {
  const words = text(source.replaceAll("浴室", "浴".repeat(50)));
  expect(words).toContainEqual(expect.stringMatching(/^浴+\.\.\. \(e\)$/));
  expect(words).toContainEqual(expect.stringMatching(/^浴+\.\.\. \(w\)$/));
});

it("preserves the switch through fmt and Plan JSON, refusing cells and modifiers", () => {
  const twice = source.replace("schedule fixtures", "schedule fixtures\n  schedule fixtures");
  const fmt = format(twice);
  expect(fmt.match(/schedule fixtures/g)).toHaveLength(1);
  expect(format(fmt)).toEqual(fmt);
  const out = compile(source);
  expect(out.errors).toEqual([]);
  expect(compile(fmt).svg).toBe(out.svg);
  const json = planToJson(source).json!;
  expect(json.schedule_fixtures).toBe(true);
  expect(planToJson(off(source)).json).not.toHaveProperty("schedule_fixtures");
  const back = planFromJson(json);
  expect(back.diagnostics).toEqual([]);
  expect(compile(back.source!).svg).toEqual(out.svg);
  expect(planFromJson({ ...json, schedule_fixtures: false }).source).not.toContain("schedule fixtures");
  expect(planFromJson({ ...json, schedule_fixtures: [] }).diagnostics[0]?.message).toContain("/schedule_fixtures");
  for (const extra of ['"manual"', "sizes", "net"]) {
    expect(parse(`plan "P" { schedule fixtures ${extra} }`).diagnostics[0]?.code).toBe("E_PARSE");
  }
});

it("completes the subject mid-word and keeps it available as a name", () => {
  const prefix = 'plan "P" { schedule fi';
  expect(completion(prefix, prefix.length).map((i) => i.label)).toEqual(["rooms", "openings", "outdoor", "fixtures"]);
  expect(KEYWORDS.enum).toContain("fixtures");
  const afterId = 'plan "P" { room id=schedule ';
  const items = completion(afterId, afterId.length).map((i) => i.label);
  expect(items).toContain("schedule");
  expect(items).not.toContain("fixtures");
  expect(parse('plan "P" { schedule fixturs }').diagnostics[0]?.message).toContain('did you mean "fixtures"');
  expect(compile('plan "P" { let fixtures = 3000 room at (0,0) size fixtures x 3000 }').errors).toEqual([]);
  const named = 'plan "P" { room id=fixtures at (0,0) size 4000x3000 furniture wc in fixtures centered }';
  expect(parse(named.replace("id=fixtures", "id fixtures")).diagnostics[0]?.message).toContain("id=fixtures");
  expect(compile(named).errors).toEqual([]);
  expect(
    compile('plan "P" { component fixtures() { furniture wc at (0,0) } place fixtures() as a at (0,0) }').errors,
  ).toEqual([]);
  expect(compile('plan "P" { for fixtures in 0..2 { furniture wc at (fixtures*1500,0) } }').errors).toEqual([]);
});

it("keeps the count on each page and separates turned and mirrored instances", () => {
  const src = `plan "Wings" {
    schedule rooms
    schedule fixtures
    component wing() {
      room id=b at (0,0) size 4000x3000
      furniture wc in b centered label "A"
    }
    level 1 {
      place wing() as west at (0,0) rotate 90
      place wing() as east at (9000,0) mirror x
    }
    level 2 { furniture floor_lamp at (300,300) }
  }`;
  const result = compile(src);
  expect(result.errors).toEqual([]);
  expect(result.pages).toHaveLength(2);
  expect(result.pages![0]!.svg).toContain(">west.b</text>");
  expect(result.pages![1]!.svg).not.toContain(">west.b</text>");
  expect(result.pages![1]!.svg).toContain(">FIXTURE SCHEDULE</text>");
  expect(describe(src).levels?.map((s) => s.schedule_fixtures)).toEqual([
    [
      { room: "west.b", family: "wc", label: "A", count: 1 },
      { room: "east.b", family: "wc", label: "A", count: 1 },
    ],
    [],
  ]);
});

it("translates only sheet words and fits the same table it draws", () => {
  const src = source.replace("units mm", 'paper A4 portrait scale 1:50 sheet text { wc "洁具" total "合计" }');
  const words = text(src);
  expect(words).toContain("洁具");
  expect(words).toContain("合计");
  expect(words).toContain("total");
  expect(describe(src).schedule_fixtures).toEqual(describe(source).schedule_fixtures);
});

it("reserves the table on paper and charges its nodes and rows before drawing", () => {
  const src = `plan "Paper" {
    paper A4 portrait
    scale 1:50
    schedule fixtures
    room id=r at (0,0) size 4000x3000
    for i in 0..60 { furniture wc at (200,200) label "S{i}" in r }
  }`;
  expect(describe(off(src)).sheet?.fits).toBe(true);
  const d = describe(src);
  expect(d.schedule_fixtures).toHaveLength(60);
  expect(d.sheet?.fits).toBe(false);
  expect(d.diagnostics.map((x) => x.code)).toContain("W_SCALE_OVERFLOW");
  const units = (s: string) => storeyPassUnits(resolve(parse(s).plan!).ir, BUILTIN_REGISTRY);
  const steps = (s: string) => evaluationSteps(resolveAll(parse(s).plan!));
  const nodes = (s: string) => compile(s, { noCache: true }).scene!.nodes.length;
  expect(steps(src) - steps(off(src))).toBeGreaterThanOrEqual(60 * 18);
  const drawn = nodes(src) - nodes(off(src));
  expect(drawn).toBeGreaterThan(60 * 4);
  expect(units(src) - units(off(src))).toBeGreaterThanOrEqual(drawn);
});

it("fits or warns for 200 rooms and 4,800 pieces at the storey element limit", () => {
  const rooms = Array.from(
    { length: 200 },
    (_, i) => `room id=r${i} at (${i * 6000},0) size 6000x3000 label "同名"
    for j in 0..24 { furniture wc at (${i * 6000}+j*200,0) size 200x400 label "洁具{j}" in r${i} }`,
  );
  const src = `plan "Full" { paper A3 landscape scale 1:100 schedule fixtures
    ${rooms.join("\n")}
  }`;
  const result = compile(src, { noCache: true });
  expect(result.errors).toEqual([]);
  expect(result.diagnostics.map((d) => d.code)).toEqual(["W_SCALE_OVERFLOW"]);
  expect(result.svg).toContain(">4800</text>");
  const rows = describe(src).schedule_fixtures!;
  expect(rows).toHaveLength(4800);
  expect(rows.at(-1)).toEqual({ room: "r199", family: "wc", label: "洁具23", count: 1 });
}, 30_000);

it("meters a long room name once even across many distinct rows", () => {
  const plan = (name: string) => `plan "Many" {
    schedule fixtures
    room id=r at (0,0) size 5000x3000 label "${name}"
    for i in 0..100 { furniture wc at (0,0) label "F{i}" in r }
  }`;
  const long = plan("A".repeat(60_000));
  const extra = (s: string) => {
    const steps = (p: string) => evaluationSteps(resolveAll(parse(p).plan!));
    return steps(s) - steps(off(s));
  };
  expect(extra(long) - extra(plan("A"))).toBe(59_999);
  const words = text(long);
  const start = words.indexOf("FIXTURE SCHEDULE");
  expect(words.slice(start).filter((w) => /^A+\.\.\.$/.test(w))).toHaveLength(100);
}, 30_000);

it("groups before clipping, limits drawn text and meters expanded labels", () => {
  const label = "室".repeat(60_000);
  const src = (n: number) => `plan "Long" {
    schedule fixtures
    for i in 0..${n} { furniture wc at (0,0) label "${label}{i}" }
  }`;
  const two = src(2);
  expect(describe(two).schedule_fixtures?.map((r) => r.label)).toEqual([label + "0", label + "1"]);
  expect(text(two).filter((w) => w.startsWith("室") && w.endsWith("..."))).toHaveLength(2);
  expect(compile(two).svg.length).toBeLessThan(60_000);
  // The normal evaluator can afford 50 interpolations. Reading each expanded label as
  // a grouping key is the extra work that crosses the budget.
  expect(compile(off(src(50)), { noCache: true }).errors).toEqual([]);
  expect(compile(src(50), { noCache: true }).diagnostics.map((d) => d.code)).toContain("E_STEP_LIMIT");
}, 30_000);
