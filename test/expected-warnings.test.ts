/** ADR 0041. In particular a strict success is neither a clean score nor a sound sample. */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import Ajv2020 from "ajv/dist/2020.js";
import { scoreArm } from "../eval/l2.js";
import {
  applyFixes,
  compile,
  describe as facts,
  diagnosticToJson,
  displayExpectationReason,
  formatDiagnostic,
  finish,
  format,
  lint,
  lintForValidation,
  lintReport,
  lintWithCoverage,
  LINT_PROFILE_NAMES,
  LINT_PROFILES,
  DEFAULT_RULESET,
  makeVirtualWorld,
  planFromJson,
  planToJson,
  refactor,
  repair,
  taste,
} from "../src/index.js";
import { reviewSheetAndWarnings } from "../src/cli/review.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { storeyAllowance } from "../src/lint/storey-allowance.js";
import { EXPECTABLE_CODES, expectationTargets } from "../src/expectation-targets.js";
import { lintWork, LINT_RULES } from "../src/lint.js";
import { resolveAll } from "../src/resolve-full.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD } from "../src/world.js";
import { runArch } from "./helpers/cli.js";

const plan = (body: string) => `plan "A" {\n  ${body}\n}`;
const code = "W_ROOM_TOO_SMALL";
const miss = "W_EXPECT_UNFULFILLED";
const prefix = `expect ${code} reason "Store"`;
const room = "room id=a at (0,0) size 1500x2000";
const rest = "walls from rooms exterior 100 partition 100\ndoor on a.bottom at center width 800";
const small = plan(`north up\n  ${prefix}\n  ${room}\n  ${rest}`);
const stale = small.replace("1500", "5000");
const twin = small.replace(prefix, " ".repeat(prefix.length));
const uk = "uk-residential-advisory";
const flat = readFileSync("examples/two-bed.arch", "utf8").replace("scale 1:100", "paper A3\n  scale 1:100");
const profiled = flat.replace("room id=r_bed2", `${prefix}\n  room id=r_bed2`);
const matches = (source: string) => lint(source).filter((d) => d.expectation);
const misses = (source: string) => lint(source).filter((d) => d.code === miss);
const four = [
  prefix,
  ...["W_ROOM_DISCONNECTED", "W_ROOM_NOT_ENCLOSED", "W_ALIAS_MATCH"].map((c) => `expect ${c} reason "x"`),
];
const five = [...four, 'expect W_ROOM_TOO_NARROW reason "x"'].join(" ");
const start = small.indexOf(prefix);
const span = { start, end: start + prefix.length };

describe("expect syntax", () => {
  it("names the requested code and eligible statements on a wrong kind and a valid miss", () => {
    const wrong = small.replace(code, "W_OPENING_OVERLAP");
    const [d] = compile(wrong).diagnostics;
    expect(d).toMatchObject({
      code: "E_PARSE",
      message: expect.stringContaining("W_OPENING_OVERLAP"),
      hints: ["Use W_OPENING_OVERLAP on door or opening or window."],
    });
    expect(wrong.slice(d!.span!.start, d!.span!.end)).toBe("room");
    expect(lint(wrong)).toEqual([]);
    const moved = wrong
      .replace('expect W_OPENING_OVERLAP reason "Store"', "")
      .replace("door on", 'expect W_OPENING_OVERLAP reason "Store" door on');
    expect(compile(moved).errors).toEqual([]);
    expect(misses(moved)).toMatchObject([{ hints: [`${d!.hints![0]} Remove stale prefixes.`] }]);
    expect(misses(moved.replace('expect W_OPENING_OVERLAP reason "Store" ', ""))).toEqual([]);
    const [one] = misses(stale);
    expect(one?.hints).toEqual(["Use W_ROOM_TOO_SMALL on room. Remove stale prefixes."]);
  });

  it("asks for an eligible target when the prefix ends the plan", () => {
    const [d] = compile(plan('expect W_STAIR_RISER_TOO_HIGH reason "Garden"')).diagnostics;
    expect(d).toMatchObject({
      code: "E_PARSE",
      message: "Expected a valid target for W_STAIR_RISER_TOO_HIGH",
      hints: ["Use W_STAIR_RISER_TOO_HIGH on stair or outdoor."],
    });
  });

  it("names the rejected code and suggests a real spelling only for a typo", () => {
    const bad = (word: string) => compile(small.replace(code, word)).diagnostics[0]!;
    const typo = bad("W_ROOM_TOO_SMAL");
    expect(typo.message).toContain("W_ROOM_TOO_SMAL");
    expect(typo.hints).toContain("did you mean `W_ROOM_TOO_SMALL`?");
    const corrected = small.replace(code, "W_ROOM_TOO_SMAL").replace("W_ROOM_TOO_SMAL", typo.hints![0]!.split("`")[1]!);
    expect(compile(corrected).errors).toEqual([]);
    expect(matches(corrected)).toMatchObject([{ code }]);
    const whole = bad("W_NO_ENTRANCE");
    expect(whole.message).toMatch(/W_NO_ENTRANCE.*whole plan.*element/);
    expect(whole.hints?.join(" ") ?? "").not.toContain("did you mean");
    for (const name of ["W_DIM_TEXT_MISMATCH", "W_ROOM_OVERLAP", "E_ROOM_SIZE"]) {
      const rejected = bad(name);
      expect(rejected.message).toContain(name);
      expect(rejected.hints?.join(" ") ?? "").not.toContain("did you mean");
    }
    expect(bad("W_" + "A".repeat(60000)).message.length).toBeLessThan(300);
  });

  it.each([
    ["expect W_ROOM_TOO_SMALL room", "room"],
    ["expect W_ROOM_TOO_SMALL reason 42", "42"],
    ['expect W_ROOM_TOO_SMALL reason ""', '""'],
    ['expect W_ROOM_TOO_SMALL reason " 　"', '" 　"'],
    ['expect W_ENTRANCE_INTO_PRIVATE reason "x" opening', "opening"],
    ['expect W_CORRIDOR_DRAWN_INSIDE reason "x" opening', "opening"],
    [prefix, "}"],
    // A second `expect` used to be refused at the word. It is read now, and stops where a first one would.
    [`${prefix} expect`, "}"],
    [`${five} ${room}`, "expect"],
    ...["place", "for", "level", "component", "walls from rooms", "door", "zone", "let"].map((word) => [
      `${prefix} ${word}`,
      word.split(" ")[0]!,
    ]),
    ...[
      "E_ROOM_SIZE",
      "W_DIM_TEXT_MISMATCH",
      "W_EXPECT_UNFULFILLED",
      "W_FAKE",
      "W_ROOM_OVERLAP",
      "W_NO_ENTRANCE",
      "W_SCALE_WITHOUT_PAPER",
      "W_TITLE_OVERFLOW",
      "W_FLOOR_UNASSIGNED",
      "constructor",
      "*",
    ].map((c) => [`expect ${c} reason "x" ${room}`, c]),
  ])("rejects %s at the offending token, even without a call", (body, token) => {
    const source = plan(`component unused() { ${body} } column at (0,0) size 100x100`);
    const [d] = compile(source).diagnostics;
    expect(d).toMatchObject({ severity: "error", code: "E_PARSE" });
    expect(source.slice(d!.span!.start, d!.span!.end)).toBe(token);
    if (token === "expect") expect(d!.span!.start).toBe(source.lastIndexOf("expect"));
    expect(lint(source)).toEqual([]);
  });

  it.each([
    ["strip right at (0,0) gap 0 height 3000 { rooom size 1000 }", "room"],
    ["walls from rooms exterior 100 partition 100 { opnen between a and b }", "open"],
  ])("does not suggest a refused prefix in %s", (body, allowed) => {
    const error = parse(plan(body)).diagnostics.find((d) => d.code === "E_PARSE");
    expect(error?.expected).toContain(allowed);
    expect(error?.expected).not.toContain("expect");
  });

  it("points to a prefix inside a group and names the unsupported clause", () => {
    const rooms = `${room} room id=b at (1500,0) size 3000x2000`;
    for (const [body, clause] of [
      [`strip right at (0,0) gap 0 height 3000 { room size 2000 ${prefix} room size 1000 }`, "strip"],
      [
        `${rooms} walls from rooms exterior 100 partition 100 { expect W_OPENING_OVERLAP reason "gap" open between a and b }`,
        "open",
      ],
    ] as const) {
      const source = plan(body);
      const at = source.indexOf("expect");
      expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toMatchObject([
        { code: "E_PARSE", span: { start: at, end: at + 6 }, message: expect.stringContaining(clause) },
      ]);
    }
  });

  it("preserves calls and assignments and checks no empty expansions", () => {
    for (const body of [
      `component expect(){ ${room} } expect()`,
      "let expect = 2 expect = 3 room at (0,0) size (expect*500) x 2000",
      `component unused(){ ${prefix} ${room} } for i in 0..0 { ${prefix} ${room} } ${room}`,
    ]) {
      const source = plan(body);
      expect(compile(source).errors).toEqual([]);
      expect(lint(source).map((d) => d.code)).toEqual([code, "W_ROOM_DISCONNECTED", "W_NO_ENTRANCE"]);
    }
  });
});

// Until 2027-01-01 a second prefix was refused. The owner then decided that one element takes up to
// four, each with its own code and reason (ADR 0041, "How many prefixes?"). A repeated code and a
// fifth prefix are what is refused now, so these tests follow the new rule.
describe("up to four expects on one element", () => {
  const repeated = (c: string) => `${c} is already expected on this element`;
  const repeatHint = "Delete this prefix, or name the element's other warning. Each code is written once per element.";
  const refusal = "An element takes at most four `expect` prefixes";
  const hint =
    "Keep four and delete the rest. If this element has another warning, strict validation fails until you change the plan to clear it.";
  const host = "wall id=w exterior thickness 200 {(0,0) (6000,0)}";
  /** What stands before the element, and the element, for every kind that can take a prefix. */
  const elements: Record<string, readonly [head: string, element: string]> = {
    room: ["", 'room id=e at (0,0) size 5000x3000 label "玄关"'],
    furniture: ["", 'furniture id=e sofa at (0,0) size 2000x800 label ""'],
    wall: ["", "wall id=e exterior thickness 200 {(0,0) (6000,0)}"],
    outdoor: ["", "outdoor id=e patio at (0,0) size 2000x2000"],
    dim: ["", "dim (0,0)->(3000,0) offset 500"],
    stair: ["", "stair id=e at (500,900) size 900x3600 dir up"],
    elevator: ["", "elevator id=e at (0,0) size 1600x1800"],
    escalator: ["", "escalator id=e at (0,0) size 1000x6000 dir up"],
    section: ["", "section A (0,1500)->(5000,1500) look north"],
    door: [host, "door id=e on w at 3000 width 1000"],
    window: [host, "window id=e on w at 3000 width 1000"],
    opening: [host, "opening id=e on w at 3000 width 1000"],
  };
  const kinds = [...new Set(EXPECTABLE_CODES.flatMap((c) => expectationTargets(c)!))].sort();

  it("covers every kind a code can be expected on", () => {
    expect(Object.keys(elements).sort()).toEqual(kinds);
  });

  it.each(kinds)("on a %s takes every code up to four in any order, and names a repeat and a fifth", (kind) => {
    const [head, element] = elements[kind]!;
    const codes = EXPECTABLE_CODES.filter((c) => expectationTargets(c)!.includes(kind));
    const lines = codes.map((c) => `expect ${c} reason "Existing house"`);
    const most = lines.slice(0, 4);
    const atPlan = (s: string) => plan(`${head} ${s}`);
    const nested = [
      (s: string) => plan(`level 1 { ${head}\n  ${s} }`),
      (s: string) => plan(`for i in 0..1 { ${head} ${s} }`),
      (s: string) => plan(`component unit() { ${head} ${s} } place unit() as u at (0,0) rotate 90 mirror x`),
    ];
    // A `section` is a plan-level statement.
    for (const wrap of kind === "section" ? [atPlan] : [atPlan, ...nested]) {
      const bare = compile(wrap(element));
      expect(bare.errors).toEqual([]);
      for (const order of [most, [...most].reverse()]) {
        // A comment and a blank line do not end a prefix.
        const c = compile(wrap(`${order.join(" # kept\n\n  ")}\n  ${element}`));
        expect(c.diagnostics).toEqual(bare.diagnostics);
        expect(c.svg).toBe(bare.svg);
      }
      const twice = wrap(`${lines[0]} # kept\n\n  ${lines[0]}\n  ${element}`);
      const at = twice.lastIndexOf(codes[0]!);
      expect(compile(twice).diagnostics).toEqual([
        {
          severity: "error",
          code: "E_PARSE",
          message: repeated(codes[0]!),
          span: { start: at, end: at + codes[0]!.length },
          hints: [repeatHint],
        },
      ]);
      if (codes.length < 5) continue;
      const over = wrap(`${lines.slice(0, 5).join("\n  ")}\n  ${element}`);
      const fifth = over.lastIndexOf("expect");
      expect(compile(over).diagnostics).toEqual([
        {
          severity: "error",
          code: "E_PARSE",
          message: refusal,
          span: { start: fifth, end: fifth + "expect".length },
          hints: [hint],
        },
      ]);
    }
  });

  it("keeps the first prefix in `expectation` and the rest beside it, in source order", () => {
    const [first, ...rest] = four;
    const body = (n: number) => parse(plan(`${four.slice(0, n).join("\n  ")} ${room}`)).plan!.body[0]!;
    expect(body(0)).not.toHaveProperty("expectation");
    expect(body(1)).toHaveProperty("expectation.code", code);
    for (const n of [0, 1]) expect(body(n)).not.toHaveProperty("moreExpectations");
    const source = plan(`${four.join("\n  ")} ${room}`);
    const spanOf = (p: string) => ({ start: source.indexOf(p), end: source.indexOf(p) + p.length });
    expect(body(4)).toMatchObject({
      expectation: { code, reason: "Store", span: spanOf(first!) },
      moreExpectations: rest.map((p) => ({ code: p.split(" ")[1], reason: "x", span: spanOf(p) })),
    });
  });

  it("reads the element and the rest of the plan after a repeat, a fifth and any past it", () => {
    const after = "room id=z at (9000,0) size 4000x3000";
    for (const [body, messages] of [
      [`${prefix} ${prefix}`, [repeated(code)]],
      [`${prefix} ${prefix} ${prefix}`, [repeated(code), repeated(code)]],
      // A repeat is left out, so it does not use up a place.
      [`${prefix} ${four.join(" ")}`, [repeated(code)]],
      [five, [refusal]],
      [`${five} expect W_ROOM_NO_FIXTURE reason "y" ${prefix}`, [refusal]],
      // Unfinished, misspelt or malformed, a fifth is still that one mistake.
      ...["", " W_ROOM_TOO_NARROW", " W_ROOM_TOO_NARROW reason", " W_FAKE reason 42", ' * reason "x"'].map(
        (rest) => [`${four.join(" ")} expect${rest}`, [refusal]] as const,
      ),
      [`${four.join(" ")} expect W_DIM_INSIDE reason "not on a room, but moot"`, [refusal]],
    ] as const) {
      const { plan: tree, diagnostics } = parse(plan(`${body} ${room} ${after}`));
      expect(diagnostics.map((d) => d.message)).toEqual(messages);
      expect(tree!.body).toMatchObject([
        { kind: "room", id: "a", expectation: { code } },
        { kind: "room", id: "z" },
      ]);
    }
  });

  it("checks each code against the element, wherever it stands", () => {
    const dim = 'expect W_DIM_INSIDE reason "b"';
    for (const order of [
      [prefix, dim],
      [dim, prefix],
      [...four.slice(0, 3), dim],
    ]) {
      const source = plan(`${order.join("\n  ")}\n  ${room}`);
      expect(compile(source).diagnostics).toEqual([
        {
          severity: "error",
          code: "E_PARSE",
          message: "Expected a valid target for W_DIM_INSIDE",
          span: { start: source.indexOf(room), end: source.indexOf(room) + 4 },
          hints: ["Use W_DIM_INSIDE on dim."],
        },
      ]);
      expect(parse(source).plan!.body.at(-1)).toMatchObject({ kind: "room", id: "a" });
    }
    const typo = compile(plan(`${prefix} expect W_ROOM_DISCONECTED reason "b" ${room}`)).diagnostics;
    expect(typo).toMatchObject([
      { message: 'Unknown warning code "W_ROOM_DISCONECTED"', hints: ["did you mean `W_ROOM_DISCONNECTED`?"] },
    ]);
  });

  it("refuses the whole run before a group's child once", () => {
    const strip = plan(`strip right at (0,0) gap 0 height 3000 { ${four.join(" ")} room size 1000 room size 2000 }`);
    const rooms = `${room} room id=b at (1500,0) size 3000x2000`;
    const open = 'expect W_OPENING_OVERLAP reason "gap" expect W_DOORWAY_BLOCKED reason "gap"';
    const walls = plan(`${rooms} walls from rooms exterior 100 partition 100 { ${open} open between a and b }`);
    for (const source of [strip, walls]) {
      const at = source.indexOf("expect");
      expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toMatchObject([
        { code: "E_PARSE", span: { start: at, end: at + 6 } },
      ]);
    }
  });

  it.each([
    "component unit() { }",
    "for i in 0..1 { }",
    "let n = 2",
    "column at (0,0) size 100x100",
    "door on w at 900 width 900",
    "expect = 3",
    "expect()",
    "",
  ])("keeps the message of another wrong target: %s", (next) => {
    const source = plan(`component expect() { } ${prefix} ${next}`);
    expect(compile(source).diagnostics[0]).toMatchObject({
      code: "E_PARSE",
      message: `Expected a valid target for ${code}`,
      hints: [`Use ${code} on room.`],
    });
  });

  /** An outside user's front door: an old house, and two warnings that are both meant. */
  const door = plan(`north 74
  wall id=w_aussen exterior thickness 72cm {
    (36cm,36cm) (702cm,36cm) (702cm,292cm) (36cm,292cm) close
  }
  wall id=w_flurbad partition thickness 21cm { (462.5cm,72cm) (462.5cm,256cm) }
  room id=flur at (72cm,72cm) size 380cm x 184cm label "Flur" uses hall
  room id=bad at (473cm,72cm) size 193cm x 184cm label "Bad" uses wc
  furniture wc in bad anchor right flush size 700x400
  expect W_OPENING_AT_JUNCTION reason "Existing house, the door stays"
  expect W_LEAF_ACROSS_DOORWAY reason "Existing house, the door stays"
  door id=haustuer
    on w_aussen
    at 353.5cm width 101cm
    hinge near end
  door id=d_bad on w_flurbad at 52cm width 80cm swing into bad hinge near end`);
  const junction = 'expect W_OPENING_AT_JUNCTION reason "Existing house, the door stays"';
  const leaf = 'expect W_LEAF_ACROSS_DOORWAY reason "Existing house, the door stays"';
  const marksOf = (source: string) =>
    lint(source).map((d) => [d.code, d.expectation && source.slice(d.expectation.span.start, d.expectation.span.end)]);

  it("the front door with two deliberate warnings passes strict validation, and neither prefix alone does", async () => {
    const args = ["validate", "-", "--strict", "--json"];
    const r = await runArch(args, { input: door });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ ok: true, next: null });
    expect(marksOf(door)).toEqual([
      ["W_OPENING_AT_JUNCTION", junction],
      ["W_LEAF_ACROSS_DOORWAY", leaf],
    ]);
    for (const [gone, unmarked] of [
      [junction, "W_OPENING_AT_JUNCTION"],
      [leaf, "W_LEAF_ACROSS_DOORWAY"],
    ] as const) {
      const report = lintReport(door.replace(gone, ""), { strict: true });
      expect(report.ok).toBe(false);
      expect(report.diagnostics.filter((d) => !d.expectation).map((d) => d.code)).toEqual([unmarked]);
    }
  });

  it("adds only the marks to a twin with the prefixes blanked, in either order", () => {
    const blank = door.replace(junction, " ".repeat(junction.length)).replace(leaf, " ".repeat(leaf.length));
    const swapped = door.replace(junction, "@").replace(leaf, junction).replace("@", leaf);
    const bare = compile(blank);
    expect(bare.errors).toEqual([]);
    for (const source of [door, swapped]) {
      const c = compile(source);
      expect(c.svg).toBe(bare.svg);
      expect(c.diagnostics).toEqual(bare.diagnostics);
      expect(facts(source)).toEqual(facts(blank));
      expect(marksOf(source)).toEqual(marksOf(door));
      expect(lint(source).map(({ expectation: _, ...d }) => d)).toEqual(lint(blank));
    }
  });

  it("judges each prefix on its own: both hold, one is stale, both are", () => {
    const moved = door.replace("353.5cm", "150cm");
    const stale = (source: string) =>
      misses(source).map((d) => [source.slice(d.span!.start, d.span!.end), d.message.split(" ")[4]]);
    const missed = [
      [junction, "W_OPENING_AT_JUNCTION"],
      [leaf, "W_LEAF_ACROSS_DOORWAY"],
    ];
    expect(stale(door)).toEqual([]);
    // Near the partition, but hinged on the far jamb.
    const half = door.replace("hinge near end\n  door", "hinge near start\n  door");
    expect(half).not.toBe(door);
    expect(marksOf(half)[0]).toEqual(["W_OPENING_AT_JUNCTION", junction]);
    expect(stale(half)).toEqual([missed[1]]);
    expect(matches(moved)).toEqual([]);
    expect(stale(moved)).toEqual(missed);
  });

  it("leaves a skipped code's prefix unjudged and still judges the one beside it", () => {
    const moved = door.replace("353.5cm", "150cm");
    const skip = ["W_LEAF_ACROSS_DOORWAY"];
    expect(lint(door, { skip })).toEqual(lint(door).filter((d) => d.code !== skip[0]));
    expect(lint(moved, { skip }).filter((d) => d.code === miss)).toMatchObject([
      { message: expect.stringContaining("W_OPENING_AT_JUNCTION") },
    ]);
  });

  it("does not treat one prefix on each of two rooms as a second prefix", () => {
    const source = plan(`
      expect W_ROOM_TOO_SMALL reason "a"
      room id=a at (0,0) size 1500x2000
      expect W_ROOM_DISCONNECTED reason "b"
      room id=b at (2000,0) size 1500x2000
    `);
    expect(compile(source).errors).toEqual([]);
  });

  it("names the same code twice on an upper storey", () => {
    const source = plan(`
      level 1 { room id=a at (0,0) size 4000x3000 }
      level 2 {
        expect W_ROOM_TOO_SMALL reason "loft"
        expect W_ROOM_TOO_SMALL reason "loft again"
        room id=b at (0,0) size 1500x2000 label "阁楼"
      }
    `);
    const at = source.lastIndexOf("W_ROOM_TOO_SMALL");
    expect(compile(source).diagnostics[0]).toMatchObject({
      code: "E_PARSE",
      message: repeated("W_ROOM_TOO_SMALL"),
      span: { start: at, end: at + "W_ROOM_TOO_SMALL".length },
      hints: [repeatHint],
    });
  });

  it("stops a long chain of repeats at the diagnostic cap, and names a long tail past four once", () => {
    const chain = Array.from({ length: 600 }, (_, i) => `expect W_ROOM_TOO_SMALL reason "n${i}"`).join("\n  ");
    const source = plan(`${chain}\n  room id=a at (0,0) size 1500x2000`);
    const diags = compile(source).diagnostics;
    expect(diags.length).toBe(501);
    expect(diags.at(-1)?.code).toBe("E_DIAGNOSTIC_LIMIT");
    expect(diags[0]?.message).toBe(repeated("W_ROOM_TOO_SMALL"));
    expect(compile(plan(`${four.join(" ")} ${chain} ${room}`)).diagnostics.map((d) => d.message)).toEqual([refusal]);
  });

  it("answers for each copy and each code: a component placed twice, a loop and every storey", () => {
    const other = 'expect W_ROOM_DISCONNECTED reason "No way in"';
    const way = "walls from rooms exterior 100 partition 100 door on a.bottom at center width 800";
    const found = (source: string) => {
      expect(compile(source).errors).toEqual([]);
      return lint(source)
        .filter((d) => d.expectation || d.code === miss)
        .map((d) => [d.level ?? d.instance, d.code === miss ? `no ${d.message.split(" ")[4]}` : d.code])
        .sort((x, y) => String(x).localeCompare(String(y)));
    };
    for (const pair of [`${prefix} ${other}`, `${other} ${prefix}`]) {
      const unit = `component unit(w) { ${pair} room id=a at (0,0) size w x 2000 }`;
      const placed = plan(`${unit} place unit(1500) as west at (0,0) place unit(5000) as east at (9000,0)`);
      expect(misses(placed).map((d) => [d.instance, d.message.split(" ")[4]])).toEqual([["east", code]]);
      expect(
        matches(placed)
          .map((d) => d.code)
          .sort(),
      ).toEqual(["W_ROOM_DISCONNECTED", "W_ROOM_DISCONNECTED", code]);
      const loop = plan(`for i in 0..3 { ${pair} room at (i*6000,0) size (1500+(i%2)*3500) x 2000 }`);
      expect(
        matches(loop)
          .map((d) => d.code)
          .sort(),
      ).toEqual([...Array(3).fill("W_ROOM_DISCONNECTED"), ...Array(2).fill(code)]);
      expect(misses(loop)).toMatchObject([{ message: expect.stringContaining(code) }]);
      const tower = plan(`level 1 { ${pair} ${room} ${way} } level 2 { ${pair} room id=a at (0,0) size 5000x2000 }`);
      expect(found(tower)).toEqual([
        [1, "no W_ROOM_DISCONNECTED"],
        [1, code],
        [2, `no ${code}`],
        [2, "W_ROOM_DISCONNECTED"],
      ]);
    }
  });

  it("answers once for each code of a dimension statement in a loop, in each placement", () => {
    const inside = 'expect W_DIM_INSIDE reason "Inside"';
    const overlap = 'expect W_DIM_OVERLAP reason "crowded"';
    for (const pair of [`${inside} ${overlap}`, `${overlap} ${inside}`]) {
      const source = plan(`component unit(y) { room at (0,0) size 3000x3000
        for i in 0..3 { ${pair} dim (0,0)->(3000,0) offset (y+i*200) } }
        place unit(500) as a at (0,0) place unit(-1500) as b at (6000,0)`);
      expect(compile(source).errors).toEqual([]);
      expect(matches(source).map((d) => d.code)).toEqual(["W_DIM_INSIDE"]);
      expect(
        misses(source)
          .map((d) => `${d.instance} ${d.message.split(" ")[4]}`)
          .sort(),
      ).toEqual(["a W_DIM_OVERLAP", "b W_DIM_INSIDE", "b W_DIM_OVERLAP"]);
    }
  });

  it("marks the owner of a pair when both doors are annotated, and tells the other where there is room", () => {
    const wall = "wall id=t partition thickness 100 { (0,2000) (6000,2000) }";
    const first = "door id=d double on t at 2000 width 1800 swing in";
    const second = "door id=e on t at 700 width 900 hinge left swing in";
    const swing = 'expect W_SWING_OBSTRUCTED reason "pair"';
    const spare = ["W_DOOR_NEAR_CORNER", "W_POCKET_RUN", "W_LEAF_TOO_WIDE", "W_DOOR_CLEARANCE"].map(
      (c) => `expect ${c} reason "other"`,
    );
    const hintFor = (onFirst: string[]) => {
      const source = plan(`${wall} ${onFirst.join(" ")} ${first} ${spare[1]} ${swing} ${second}`);
      expect(compile(source).errors).toEqual([]);
      const at = source.lastIndexOf(swing);
      const missed = misses(source).find((d) => d.span!.start === at);
      return { source, hint: missed!.hints![0]!.replace("Use W_SWING_OBSTRUCTED on door. ", "") };
    };
    const only = `Only "d" receives this pair's warning.`;
    const both = hintFor([spare[0]!, swing]);
    expect(both.hint).toBe(`${only} It already expects W_SWING_OBSTRUCTED.`);
    expect(matches(both.source)).toMatchObject([
      { code: "W_SWING_OBSTRUCTED", expectation: { span: { start: both.source.indexOf(swing) } } },
    ]);
    expect(hintFor([spare[0]!]).hint).toBe(`${only} It already expects W_DOOR_NEAR_CORNER. Put this prefix there too.`);
    expect(hintFor(spare).hint).toBe(
      `${only} It already expects W_DOOR_NEAR_CORNER, W_POCKET_RUN, W_LEAF_TOO_WIDE, W_DOOR_CLEARANCE, the most one element takes. Choose which warnings to expect there.`,
    );
  });

  it("charges the step meter for each prefix", () => {
    const at = [0, 1, 2, 3, 4].map((n) => {
      const tree = parse(plan(`${four.slice(0, n).join(" ")} ${room}`)).plan!;
      return evaluationSteps(resolveAll(tree, BUILTIN_REGISTRY, NULL_WORLD));
    });
    const each = at[1]! - at[0]!;
    expect(each).toBeGreaterThan(10);
    expect(at.map((x) => x - at[0]!)).toEqual([0, each, 2 * each, 3 * each, 4 * each]);
  });
});

describe("the primary reporting unit", () => {
  it("adds just the mark and preserves all four surfaces on a same-offset twin", () => {
    const c = compile(small);
    expect(c.errors).toEqual([]);
    expect(c.svg.length).toBeGreaterThan(100);
    expect(c.svg).toBe(compile(twin).svg);
    expect(c.diagnostics).toEqual(compile(twin).diagnostics);
    expect(facts(small)).toEqual(facts(twin));
    expect(lint(twin)).toMatchObject([{ code }]);
    expect(lint(small)).toEqual([{ ...lint(twin)[0], expectation: { span } }]);
    const d = lint(small)[0]!;
    expect(d.span!.start).toBe(small.indexOf(room));
    expect(diagnosticToJson(small, d)).toEqual({
      ...diagnosticToJson(twin, lint(twin)[0]!),
      expectation: { span: [start, span.end] },
    });
    expect(lint(stale)).toMatchObject([{ code: miss, span }]);
    expect(lint(stale)[0]!.message).toBe("No built-in ruleset reported W_ROOM_TOO_SMALL on the room.");
    expect(lint(stale)[0]).not.toHaveProperty("expectation");
    expect(lint(stale.replace(prefix, ""))).toEqual([]);
  });

  it.each([
    ['room id=private_17 at (0,0) size 5000x2000 label "书房"', 'room "书房"'],
    ['room id=private_17 at (0,0) size 5000x2000 label "" uses kitchen', "the kitchen"],
    ["room id=private_17 at (0,0) size 5000x2000 uses bedroom", "the bedroom"],
  ])("names the room without its id: %s", (target, name) => {
    const src = plan(`${prefix} ${target}`);
    expect(compile(src).errors).toEqual([]);
    expect(misses(src)).toMatchObject([
      {
        message: `No built-in ruleset reported ${code} on ${name}.`,
        span: { start: src.indexOf(prefix), end: src.indexOf(target) - 1 },
      },
    ]);
  });

  it.each([
    ["W_FURNITURE_OVERLAP", 'furniture id=piece_37 sofa at (0,0) size 2000x800 label "Reading"', 'furniture "Reading"'],
    ["W_OUTDOOR_OVERLAPS_ROOM", 'outdoor id=yard_37 patio at (0,0) size 2000x2000 label "Court"', 'patio "Court"'],
    ["W_OUTDOOR_OVERLAPS_ROOM", 'outdoor id=yard_37 patio at (0,0) size 2000x2000 label ""', "the patio"],
  ])("uses the visible name of %s on %s", (warning, target, name) => {
    const src = plan(`expect ${warning} reason "test" ${target}`);
    expect(compile(src).errors).toEqual([]);
    expect(misses(src)).toMatchObject([{ message: `No built-in ruleset reported ${warning} on ${name}.` }]);
  });

  it("keeps the storey's own room name when ids repeat across levels", () => {
    const source = plan(`level 1 { ${prefix} room id=r_37 at (0,0) size 5000x2000 uses kitchen }
      level 2 { ${prefix} room id=r_37 at (0,0) size 5000x2000 uses bedroom }`);
    expect(compile(source).errors).toEqual([]);
    expect(misses(source)).toMatchObject([
      { level: 1, message: expect.stringContaining("the kitchen on level 1"), span: { start: source.indexOf(prefix) } },
      {
        level: 2,
        message: expect.stringContaining("the bedroom on level 2"),
        span: { start: source.lastIndexOf(prefix) },
      },
    ]);
  });

  it("never uses a label, shared span or another iteration as an answer", () => {
    for (const label of ["", "同名"]) {
      const source = plan(
        `for i in 0..3 { ${prefix} room at (i*5000,0) size (1500+(i%2)*2000) x 2000 label "${label}" }`,
      );
      expect(compile(source).errors).toEqual([]);
      expect(matches(source).map((d) => d.code)).toEqual([code, code]);
      const target = label ? 'room "同名"' : "the room in the middle of the plan";
      expect(misses(source)).toMatchObject([
        { message: `No built-in ruleset reported ${code} on ${target}.`, span: { start: source.indexOf(prefix) } },
      ]);
    }
    const same = plan(`${prefix} room at (0,0) size 5000x2000 label "同名" ${room} label "同名"`);
    expect(matches(same)).toEqual([]);
    expect(misses(same)).toHaveLength(1);
  });

  it("retains imported file, nested path and floor across a reflection and a rotation", () => {
    const lib = plan(`component unit(w) { ${prefix} room id=a at (0,0) size w x 2000 }`);
    const world = makeVirtualWorld({ "unit.arch": lib });
    const source = plan(`import "unit.arch": unit
      component block(w) { place unit(w) as inner at (0,0) mirror x }
      level 1 { place block(1500) as west at (0,0) rotate 90 place block(5000) as east at (6000,0) }
      level 2 { place block(5000) as west at (0,0) }`);
    expect(compile(source, { world }).errors).toEqual([]);
    const ds = lint(source, { world }).filter((d) => d.code === code || d.code === miss);
    const offset = lib.indexOf(prefix);
    const at = { start: offset, end: offset + prefix.length };
    expect(ds).toMatchObject([
      { code, file: "unit.arch", level: 1, expectation: { span: at } },
      { code: miss, file: "unit.arch", level: 1, instance: "east.inner", span: at },
      { code: miss, file: "unit.arch", level: 2, instance: "west.inner", span: at },
    ]);
    expect(planToJson(source, { world }).dropped?.filter((d) => d.annotation)).toMatchObject([
      { annotation: "expect", count: 2, level: 1, ids: ["west.inner.a", "east.inner.a"] },
      { annotation: "expect", count: 1, level: 2, ids: ["west.inner.a"] },
    ]);
  });

  it("attributes a storey crossed by a flight to the stair below, not the stair above", () => {
    const stair = "stair id=s at (500,900) size 900x3600 dir";
    const floor = "height 2700 { room id=a at (0,0) size 5000x6000";
    const note = 'expect W_STAIR_NO_VOID reason "gap"';
    const input = plan(`level 1 ${floor} ${note} ${stair} up }
      level 2 ${floor} }
      level 3 ${floor} ${note} ${stair} down void at (500,900) size 900x3600 }`);
    expect(compile(input).errors).toEqual([]);
    expect(matches(input)).toMatchObject([
      { level: 2, code: "W_STAIR_NO_VOID", expectation: { span: { start: input.indexOf(note) } } },
    ]);
    expect(misses(input)).toMatchObject([{ level: 3, span: { start: input.lastIndexOf(note) } }]);
    // A second code beside it is judged on the stair's own storey, in either order.
    const steep = 'expect W_STAIR_TOO_STEEP reason "old"';
    for (const pair of [`${note} ${steep}`, `${steep} ${note}`]) {
      const two = input.replaceAll(note, pair);
      expect(compile(two).errors).toEqual([]);
      expect(matches(two)).toMatchObject([
        { level: 1, code: "W_STAIR_TOO_STEEP", expectation: { span: { start: two.indexOf(steep) } } },
        { level: 2, code: "W_STAIR_NO_VOID", expectation: { span: { start: two.indexOf(note) } } },
      ]);
      expect(
        misses(two)
          .map((d) => `${d.level} ${d.message.split(" ")[4]}`)
          .sort(),
      ).toEqual(["3 W_STAIR_NO_VOID", "3 W_STAIR_TOO_STEEP"]);
    }
  });

  it("marks the bed in the window rule and reports a miss after moving it clear", () => {
    const src = readFileSync("test/defect-corpus/clearances/bed-head-at-window.arch", "utf8").replace(
      "furniture bed",
      'expect W_BED_HEAD_AT_WINDOW reason "layout" furniture bed',
    );
    expect(compile(src).errors).toEqual([]);
    expect(matches(src)).toMatchObject([{ code: "W_BED_HEAD_AT_WINDOW" }]);
    const clear = src.replace("1500,100", "400,100");
    expect(compile(clear).errors).toEqual([]);
    expect(misses(clear)).toMatchObject([{ message: expect.stringContaining("W_BED_HEAD_AT_WINDOW") }]);
  });

  it("leaves a miss after closing an exterior ring and respects the default area threshold", () => {
    const open = plan(`expect W_EXTERIOR_RING_OPEN reason "access"
      wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) (0,1000) }
      room id=a at (0,0) size 6000x4000 label "A" uses living door on w at 3000 width 900 swing inward`);
    expect(matches(open)).toMatchObject([{ code: "W_EXTERIOR_RING_OPEN" }]);
    expect(misses(open.replace("(0,1000)", "close"))).toHaveLength(1);
    expect(matches(small.replace("1500", "1997"))).toHaveLength(1);
    expect(matches(small.replace("1500", "2000"))).toHaveLength(0);
  });

  it("coalesces loop dimensions per placement and matches only the later overlap", () => {
    const inside = 'expect W_DIM_INSIDE reason "Inside"';
    const dims = `component unit(y) { room at (0,0) size 3000x3000
      for i in 0..3 { ${inside} dim (0,0)->(3000,0) offset (y+i*200) } }`;
    const source = plan(`${dims} place unit(500) as a at (0,0) place unit(-1500) as b at (6000,0)`);
    expect(compile(source).errors).toEqual([]);
    expect(matches(source)).toMatchObject([{ code: "W_DIM_INSIDE" }]);
    expect(misses(source)).toMatchObject([{ instance: "b" }]);
    const dim = "dim (0,0)->(3000,0) offset 500";
    const overlap = 'expect W_DIM_OVERLAP reason "crowded"';
    const pair = plan(`${overlap} ${dim} ${overlap} ${dim}`);
    expect(matches(pair)[0]?.expectation?.span.start).toBe(pair.lastIndexOf(overlap));
    expect(misses(pair).map((d) => d.span?.start)).toEqual([pair.indexOf(overlap)]);
    expect(misses(pair)[0]!.hints?.[0]).toContain("already has an expect prefix");
    const copies = plan(`for i in 0..3 { ${overlap} ${dim} }`);
    expect(lint(copies).map((d) => d.code)).toEqual([miss]);
    const calls = plan(`component draw(){ ${overlap} ${dim} } draw() draw()`);
    expect(lint(calls).map((d) => d.code)).toEqual([miss]);
  });

  it.each([
    [
      "W_BOUNDARY_NO_WALL",
      "",
      "room id=a at (0,0) size 4000x3000",
      "room id=b at (4000,0) size 4000x3000",
      "the room on the left of the plan",
    ],
    [
      "W_FURNITURE_OVERLAP",
      "",
      "furniture id=a sofa at (0,0) size 2000x800",
      "furniture id=b sofa at (200,0) size 2000x800",
      "the sofa",
    ],
    [
      "W_OPENING_OVERLAP",
      "wall id=w exterior thickness 200 {(0,0) (4000,0)}",
      "door id=a on w at 900 width 1000",
      "door id=b on w at 1200 width 900",
      "the door",
    ],
    ["W_DIM_OVERLAP", "", "dim (0,0)->(3000,0) offset 500", "dim (0,0)->(3000,0) offset 500", "the dimension"],
  ])(
    "keeps ids out of the message and points to the owner of %s in the hint",
    (warning, head, first, second, target) => {
      const note = `expect ${warning} reason "Pair"`;
      const before = plan(`${head} ${note} ${first} ${second}`);
      const after = plan(`${head} ${first} ${note} ${second}`);
      const [a, b] = warning === "W_DIM_OVERLAP" ? ["dim_1", "dim_2"] : ["a", "b"];
      expect(compile(before).errors).toEqual([]);
      expect(matches(before)).toEqual([]);
      const missed = misses(before);
      expect(missed[0]?.hints?.[0]).toContain(warning);
      expect(missed).toMatchObject([
        {
          message: `No built-in ruleset reported ${warning} on ${target}.`,
          span: { start: before.indexOf(note), end: before.indexOf(first) - 1 },
          hints: [expect.stringContaining(`"${b}"`)],
        },
      ]);
      expect(missed[0]!.message).not.toContain(`"${a}"`);
      expect(missed[0]!.message).not.toContain(`"${b}"`);
      expect(compile(after).errors).toEqual([]);
      expect(matches(after)).toMatchObject([{ code: warning }]);
      expect(misses(after)).toEqual([]);
    },
  );

  it("points a swing collision to the first door, even when it predicts a different warning", () => {
    const wall = "wall id=t partition thickness 100 { (0,2000) (6000,2000) }";
    const first = "door id=d double on t at 2000 width 1800 swing in";
    const second = "door id=e on t at 700 width 900 hinge left swing in";
    const note = 'expect W_SWING_OBSTRUCTED reason "pair"';
    const other = 'expect W_DOOR_NEAR_CORNER reason "position"';
    const before = plan(`${wall} ${first} ${note} ${second}`);
    const after = plan(`${wall} ${note} ${first} ${second}`);
    expect(compile(before).errors).toEqual([]);
    expect(matches(before)).toEqual([]);
    expect(misses(before)).toMatchObject([{ hints: [expect.stringContaining('"d"')] }]);
    expect(compile(after).errors).toEqual([]);
    expect(matches(after)).toMatchObject([{ code: "W_SWING_OBSTRUCTED" }]);
    expect(misses(after)).toEqual([]);
    const occupied = before.replace(first, `${other} ${first}`);
    const hint = misses(occupied).find((d) => d.span?.start === occupied.indexOf(note))!.hints![0];
    expect(hint).toContain('"d"');
    expect(hint).toContain("W_DOOR_NEAR_CORNER");
    expect(hint).not.toContain("already has an expect prefix");
  });

  it("points to the door whose leaf blocks the doorway in either declaration order", () => {
    const source = readFileSync("test/defect-corpus/clearances/leaf-across-doorway.arch", "utf8");
    const note = 'expect W_LEAF_ACROSS_DOORWAY reason "pair"';
    const front = "door id=d_front";
    const bed = "door id=d_bed";
    const reversed = source.replace(/( {2}door id=d_front[^\n]*)\n( {2}door id=d_bed[^\n]*)/, "$2\n$1");
    expect(reversed.indexOf(bed)).toBeLessThan(reversed.indexOf(front));
    for (const pair of [source, reversed]) {
      const before = pair.replace(bed, `${note} ${bed}`);
      const after = pair.replace(front, `${note} ${front}`);
      expect(compile(before).errors).toEqual([]);
      expect(matches(before)).toEqual([]);
      expect(misses(before)).toMatchObject([{ hints: [expect.stringContaining('"d_front"')] }]);
      expect(compile(after).errors).toEqual([]);
      expect(matches(after)).toMatchObject([{ code: "W_LEAF_ACROSS_DOORWAY" }]);
      expect(misses(after)).toEqual([]);
    }
  });

  it("marks only the first finding on a two-sided pocket door", () => {
    const source = plan(
      'wall id=w partition thickness 100 {(0,0)(1400,0)} expect W_POCKET_RUN reason "niche" door pocket on w at 700 width 1000 slide both',
    );
    const result = lintReport(source, { strict: true });
    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((d) => [d.code, !!d.expectation])).toEqual([
      ["W_POCKET_RUN", true],
      ["W_POCKET_RUN", false],
    ]);
  });

  it("bounds a long label on a missed expectation", () => {
    const src = plan(`${prefix} room at (0,0) size 5000x2000 label "${"x".repeat(60000)}"`);
    expect(misses(src)).toMatchObject([
      { message: `No built-in ruleset reported ${code} on room "${"x".repeat(200)}…".` },
    ]);
  });

  const raw = " 库\u202e房\u2069  <North>\u0000\u001b\u0085\u200b\u2028\u2029 & East ";
  const shown = "库房 <North> & East";
  const unsafe = small.replace("Store", raw);
  const expectedMark = {
    code,
    message: "The room is only 3 m² (under 4 m²).",
    expectation: { span: [start, start + prefix.replace("Store", raw).length], reason: raw },
  };

  it("keeps original review data and renders a safe, escaped legend", () => {
    const source = unsafe;
    const review = reviewSheetAndWarnings(source);
    if ("kind" in review) throw new Error(review.kind);
    expect(review.sheet.marks).toMatchObject([expectedMark]);
    expect(diagnosticToJson(source, review.warnings[0]!).expectation).toEqual(expectedMark.expectation);
    expect(review.sheet.svg).not.toContain(raw);
    expect(review.sheet.svg).toContain("Expected (库房 &lt;North&gt; &amp; East)");
    expect(review.warnings[0]!.message).toBe(lint(twin)[0]!.message);
    expect(lint(source)[0]!.expectation).not.toHaveProperty("reason");
    const ordinary = reviewSheetAndWarnings(twin);
    if ("kind" in ordinary) throw new Error(ordinary.kind);
    expect(ordinary.sheet.marks).toMatchObject([{ message: lint(twin)[0]!.message }]);
    expect(ordinary.sheet.marks[0]).not.toHaveProperty("expectation");
    expect(ordinary.sheet.svg).not.toContain("Expected");
  });

  it("validates real review JSON against the mark schema and prints only cleaned text", {
    timeout: 60_000,
  }, async () => {
    const out = join(mkdtempSync(join(tmpdir(), "arch-expect-")), "review.png");
    const args = ["preview", "-", "--review", "-w", "440", "-o", out];
    const r = await runArch([...args, "--json"], { input: unsafe });
    expect(r.status, r.stderr).toBe(0);
    const { marks } = JSON.parse(r.stdout);
    expect(marks).toMatchObject([expectedMark]);
    const valid = new Ajv2020().compile(JSON.parse(readFileSync("schemas/review-mark.schema.json", "utf8")));
    expect(valid(marks[0])).toBe(true);
    expect(valid({ ...marks[0], expectation: { span: [1, 2] } })).toBe(false);
    expect(valid({ ...marks[0], expectation: "Store" })).toBe(false);
    const human = await runArch(args, { input: unsafe });
    expect(human.status).toBe(0);
    expect(human.stderr).toContain(`#1 [${code}] Expected (${shown}) — ${expectedMark.message}`);
    const quiet = await runArch([...args, "--quiet"], { input: unsafe });
    expect(quiet.status).toBe(0);
    expect(quiet.stderr).toBe("");
    expect(quiet.stdout).toBe("");
  });

  it("keeps decoded line breaks in review JSON and word boundaries on screen", () => {
    const review = reviewSheetAndWarnings(small.replace("Store", "First line\\nsecond line"));
    if ("kind" in review) throw new Error(review.kind);
    expect(review.sheet.marks[0]!.expectation!.reason).toBe("First line\nsecond line");
    expect(review.sheet.svg).toContain("Expected (First line second line)");
    expect(displayExpectationReason("one\ttwo\u2028three\u2029four\x85five\r\nsix")).toBe(
      "one two three four five six",
    );
    expect(displayExpectationReason("left \u202e \u2069 right")).toBe("left right");
  });

  it("preserves ZWJ and ZWNJ in scripts, emoji families and the England flag tag sequence", () => {
    const family = "👨\u200d👩\u200d👧";
    const england = "🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}";
    const words = "می\u200cخواهم क्\u200dष";
    expect(displayExpectationReason(`${family}\t${words}\u2028${england}`)).toBe(`${family} ${words} ${england}`);
  });

  it("strips control-only reasons without losing the expected marker or altering data", () => {
    const controls = "\u061c\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\u007f\ufeff";
    expect(displayExpectationReason(controls)).toBe("");
    expect(displayExpectationReason("法语 café 🏠 العربية")).toBe("法语 café 🏠 العربية");
    const review = reviewSheetAndWarnings(small.replace("Store", controls));
    if ("kind" in review) throw new Error(review.kind);
    expect(review.sheet.marks[0]!.expectation!.reason).toBe(controls);
    expect(review.sheet.svg).toContain(`Expected — ${expectedMark.message}`);
  });

  it("cleans inline reasons in terminal source frames, even for another warning or a miss", async () => {
    const inline = unsafe.replace('"\n  room', '" room');
    const human = await runArch(["lint", "-"], { input: unsafe });
    expect(human.stderr).toContain(`(expected): ${expectedMark.message}\n  = reason: ${shown}\n`);
    for (const input of [inline, inline.replace("1500", "5000"), inline.replace(code, "W_OPENING_OVERLAP")]) {
      const r = await runArch(["lint", "-"], { input });
      expect(r.stderr).toContain(`reason "${shown}" room`);
      expect(r.stderr.replaceAll("\n", "")).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);
    }
    const [warning] = lint(inline);
    const frame = formatDiagnostic(inline, warning!).split("\n");
    expect(frame[4]!.indexOf("^")).toBe(frame[3]!.indexOf("room id=a"));
    const cr = inline.replaceAll("\n", "\r");
    const crFrame = formatDiagnostic(cr, lint(cr)[0]!);
    expect(crFrame).toBe(frame.join("\n"));
    const ordinary = `plan "expect" { ${room} } # expect ${code} reason "${raw}"`;
    expect(formatDiagnostic(ordinary, lint(ordinary)[0]!)).toContain(raw);
    const huge = inline.replace(raw, "x".repeat(59999) + "\u202e");
    const large = await runArch(["lint", "-"], { input: huge });
    expect(large.status).toBe(0);
    expect(large.stderr).toContain("room id=a");
    expect(large.stderr).not.toContain("\u202e");
    expect(large.stderr.length).toBeLessThan(1500);
    const result = await runArch(["validate", "-", "--strict", "--json"], { input: unsafe });
    expect(result.status).toBe(0);
    const data = JSON.parse(result.stdout);
    expect(data.next).toBeNull();
    expect(data.diagnostics[0].expectation).toEqual({ span: expectedMark.expectation.span });
    expect(result.stdout).not.toContain("North");
  });

  it("keeps MCP diagnostics span-only and skips the matching warning in next", async () => {
    const { call, connect } = await import("../packages/mcp/test/helpers.js");
    const client = await connect();
    try {
      for (const tool of ["compile", "validate", "lint"]) {
        const result = await call(client, tool, { source: unsafe, ...(tool === "lint" ? {} : { strict: true }) });
        expect(result).toMatchObject({
          ok: true,
          diagnostics: [{ code, expectation: { span: expectedMark.expectation.span } }],
        });
        expect(JSON.stringify(result)).not.toContain("North");
        if (tool === "validate") expect(result.next).toBeNull();
      }
    } finally {
      await client.close();
    }
  });

  it("bounds the optional reason for displays, including JSON used by code actions", () => {
    const source = small.replace("Store", "北".repeat(60000));
    const [d] = lint(source, { includeExpectationReason: true });
    const reason = "北".repeat(200) + "…";
    expect(d?.expectation?.reason).toBe(reason);
    expect(displayExpectationReason("x".repeat(199) + "🏠")).toBe("x".repeat(199) + "…");
    const review = reviewSheetAndWarnings(source);
    if ("kind" in review) throw new Error(review.kind);
    expect(review.sheet.marks[0]!.expectation!.reason).toBe(reason);
    expect(diagnosticToJson(source, d!).expectation?.reason).toBe(reason);
    expect(lint(source)[0]!.expectation).not.toHaveProperty("reason");
  });

  it("does not multiply a large reason in the report", () => {
    const source = plan(
      `for i in 0..64 { expect ${code} reason "${"x".repeat(60000)}" room at (i*5000,0) size 1500x2000 }`,
    );
    const ds = lint(source);
    expect(ds.filter((d) => d.expectation)).toHaveLength(64);
    expect(JSON.stringify(ds).length).toBeLessThan(100000);
  });
});

describe("any built-in ruleset, one pass each", () => {
  it("keeps a coverage skip visible and leaves the expectation outstanding", () => {
    const input = plan('expect W_STAIR_UNMATCHED reason "future" stair id=s at (500,900) size 900x3600 dir up');
    const result = lintWithCoverage(input);
    expect(result.diagnostics).toMatchObject([{ code: miss }]);
    expect(result.coverage?.families.flatMap((f) => f.skipped ?? [])).toContainEqual(
      expect.objectContaining({ reason: "single-storey" }),
    );
  });

  it("shares the storey tolerance only across built-ins and runs a built-in after a custom pass", () => {
    for (const profile of Object.values(LINT_PROFILES))
      expect(profile.tolMm ?? DEFAULT_RULESET.tolMm).toBe(DEFAULT_RULESET.tolMm);
    const rule = LINT_RULES.find((r) => r.codes.includes("W_ALIAS_MATCH"))!;
    const spy = vi.spyOn(rule, "check");
    try {
      const input = stale.replace(code, "W_ALIAS_MATCH");
      expect(lint(input, { ruleset: { tolMm: DEFAULT_RULESET.tolMm + 1 } })).toMatchObject([{ code: miss }]);
      expect(spy.mock.calls.map(([ctx]) => ctx.rules.tolMm)).toEqual([
        DEFAULT_RULESET.tolMm + 1,
        DEFAULT_RULESET.tolMm,
      ]);
    } finally {
      spy.mockRestore();
    }
  });

  const fixedTargets = {
    room: "room at (0,0) size 5000x3000",
    dim: "dim (0,0)->(3000,0) offset 500",
    stair: "stair at (500,900) size 900x3600 dir up",
    wall: "wall exterior thickness 100 {(0,0) (4000,0)}",
    door: "door on w at 900 width 1000",
    outdoor: "outdoor patio at (0,0) size 2000x2000",
    furniture: "furniture sofa at (0,0) size 2000x800",
  };
  it.each([
    ["W_FIXTURE_WRONG_ROOM", "furniture"],
    ["W_ALIAS_MATCH", "room"],
    ["W_DIM_INSIDE", "dim"],
    ["W_STAIR_UNMATCHED", "stair"],
    ["W_DIM_OVERLAP", "dim"],
    ["W_OUTDOOR_OVERLAPS_ROOM", "outdoor"],
    ["W_BALCONY_NO_DOOR", "outdoor"],
    ["W_FOOTPRINT_TRANSPOSED", "furniture"],
    ["W_SHAFT_FOOTPRINT_MISMATCH", "stair"],
    ["W_FURNITURE_ON_VOID", "furniture"],
    ["W_DIM_THICKNESS_UNPLACED", "wall"],
    ["W_EXTERIOR_DOOR_ONTO_ROOF", "door"],
    ["W_SEAT_FACING_WALL", "furniture"],
    ["W_WALL_OUTSIDE_SHELL", "wall"],
    ["W_OPENING_LONGER_THAN_WALL", "door"],
    ["W_STAIR_DIR_MISMATCH", "stair"],
  ] as const)("checks %s only once across built-in profiles", (warning, kind) => {
    const head = kind === "door" ? "wall id=w exterior thickness 100 {(0,0) (4000,0)}" : "";
    const input = plan(`${head} expect ${warning} reason "test" ${fixedTargets[kind]}`);
    expect(compile(input).errors).toEqual([]);
    const rule = LINT_RULES.find((r) => r.codes.includes(warning))!;
    const original = rule.check;
    const spy = vi.spyOn(rule, "check").mockImplementation((ctx) => {
      const copy = Object.create(ctx, {
        rules: {
          get() {
            throw new Error("rule read the profile");
          },
        },
      });
      return original(copy);
    });
    try {
      expect(misses(input)).toHaveLength(1);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it("a skipped profile-dependent check does not hide an established miss", () => {
    const rule = LINT_RULES.find((r) => r.codes.includes(code))!;
    const original = rule.check;
    const spy = vi.spyOn(rule, "check").mockImplementation((ctx) => {
      const budget = ctx.building.planSteps;
      if (budget) storeyAllowance(budget).take(budget.left);
      return original(ctx);
    });
    try {
      const source = plan(`${prefix} ${fixedTargets.room} expect W_DIM_OVERLAP reason "test" ${fixedTargets.dim}`);
      const r = lintWithCoverage(source);
      expect(r.diagnostics.filter((d) => d.code === miss)).toMatchObject([
        { message: expect.stringContaining("W_DIM_OVERLAP") },
      ]);
      expect(r.coverage?.families.flatMap((f) => f.skipped ?? [])).toContainEqual(
        expect.objectContaining({ reason: "plan-budget", codes: [miss, code] }),
      );
      // The same with both codes on one room.
      const alias = 'expect W_ALIAS_MATCH reason "test"';
      for (const pair of [`${prefix} ${alias}`, `${alias} ${prefix}`]) {
        const one = lintWithCoverage(plan(`${pair} ${fixedTargets.room}`));
        expect(one.diagnostics.filter((d) => d.code === miss)).toMatchObject([
          { message: expect.stringContaining("W_ALIAS_MATCH") },
        ]);
        expect(one.coverage?.families.flatMap((f) => f.skipped ?? [])).toContainEqual(
          expect.objectContaining({ reason: "plan-budget", codes: [miss, code] }),
        );
      }
    } finally {
      spy.mockRestore();
    }
  });

  it("settles two prefixes on one room by different rulesets", () => {
    const alias = 'expect W_ALIAS_MATCH reason "stale"';
    for (const pair of [`${alias}\n  ${prefix}`, `${prefix}\n  ${alias}`]) {
      const source = flat.replace("room id=r_bed2", `${pair}\n  room id=r_bed2`);
      const missed = {
        message: 'No built-in ruleset reported W_ALIAS_MATCH on room "Bedroom 2".',
        span: { start: source.indexOf(alias), end: source.indexOf(alias) + alias.length },
      };
      expect(lint(source)).toMatchObject([{ code: miss, ...missed }]);
      expect(lint(source, { profile: uk })).toMatchObject([
        { code, expectation: { span: { start: source.indexOf(prefix) } } },
        { code: miss, ...missed },
      ]);
    }
  });

  it("bounds rule visits and charged steps across storeys independently of the prefix count", () => {
    const floors = 10;
    const perFloor = 25;
    const tower = (n: number) =>
      plan(
        Array.from({ length: floors }, (_, i) => {
          const count = Math.floor(n / floors) + (i < n % floors ? 1 : 0);
          const row = "room at (j*5000,0) size 5000x4000";
          return `level ${i + 1} {
        for j in 0..${count} { ${prefix} ${row} }
        for j in ${count}..${perFloor} { ${row} }
      }`;
        }).join("\n"),
      );
    const checks = LINT_RULES.map((r) => vi.spyOn(r, "check"));
    try {
      const steps = countAnalysisSteps(() => lint(tower(0))).steps;
      const profiles = LINT_PROFILE_NAMES.length;
      for (const n of [1, 20]) {
        for (const spy of checks) spy.mockClear();
        const result = countAnalysisSteps(() => lint(tower(n)));
        expect(result.value.filter((d) => d.code === miss)).toHaveLength(n);
        expect(result.steps - steps).toBeLessThanOrEqual(6 * profiles * floors * (1 + perFloor));
        const visits = Math.min(n, floors) * profiles;
        const work = new Set();
        const budgets = new Set();
        for (const [i, spy] of checks.entries()) {
          const eligible = LINT_RULES[i]!.codes.includes(code);
          expect(spy.mock.calls.length, LINT_RULES[i]!.name).toBeLessThanOrEqual(floors + (eligible ? visits : 0));
          if (!eligible) continue;
          expect(spy.mock.calls.length).toBe(floors + visits);
          for (const [ctx] of spy.mock.calls) work.add(ctx.work);
          for (const [ctx] of spy.mock.calls.slice(floors)) budgets.add(ctx.building.planSteps);
        }
        expect(work.size).toBe(1);
        expect(budgets.size).toBe(1);
        expect(budgets).not.toContain(undefined);
      }
    } finally {
      for (const spy of checks) spy.mockRestore();
    }
  });

  const walks = (size: number, codes: string[]) =>
    plan(
      codes
        .map(
          (warning, i) =>
            `level ${i + 1} {
      expect ${warning} reason "walk"
      room id=r at (0,0) size ${size}x${size}
      walls from rooms exterior 100 partition 100
      door on r.bottom at center width 1200
    }`,
        )
        .join("\n"),
    );
  const walkCodes = ["W_PATH_TOO_NARROW", "W_CIRCUITOUS_PATH"];

  it("charges navigation cells across rules, levels and profiles", () => {
    const cells = 100 * 100;
    const floors = [...walkCodes, ...walkCodes];
    const rule = LINT_RULES.find((r) => r.codes.includes(walkCodes[0]!))!;
    const original = rule.check;
    let visits = 0;
    const spy = vi.spyOn(rule, "check").mockImplementation((ctx) => {
      // The reported pass visits each floor first. Prepay a fixed share of the
      // first probe's allowance so small real grids reach the same boundary.
      if (++visits === floors.length + 1) {
        const budget = ctx.building.planSteps;
        expect(budget).toBeDefined();
        expect(storeyAllowance(budget).take(MAX_EVAL_STEPS - 20 * cells)).toBe(true);
      }
      return original(ctx);
    });
    try {
      const additional = lintWork(walks(10000, floors)).navCells - floors.length * cells;
      // Dispatch also takes steps. The twentieth grid cannot fit, even if
      // requested on another floor, by the other rule or in another profile.
      expect(visits).toBeGreaterThan(floors.length);
      expect(additional).toBe(19 * cells);
    } finally {
      spy.mockRestore();
    }
  });

  it.each(walkCodes)("refuses an unaffordable %s grid before building it", (warning) => {
    const cells = 40 * 40;
    const rule = LINT_RULES.find((r) => r.codes.includes(warning))!;
    const original = rule.check;
    let reserved = false;
    const spy = vi.spyOn(rule, "check").mockImplementation((ctx) => {
      const budget = ctx.building.planSteps;
      if (!reserved && budget) {
        reserved = true;
        expect(storeyAllowance(budget).take(budget.left - cells + 1)).toBe(true);
      }
      return original(ctx);
    });
    try {
      const result = lintWithCoverage(walks(4000, [warning]));
      expect(reserved).toBe(true);
      expect(spy.mock.calls[0]![0].work.navCells).toBe(cells);
      expect(result.diagnostics).toEqual([]);
      expect(result.coverage?.families.flatMap((f) => f.skipped ?? [])).toContainEqual(
        expect.objectContaining({ reason: "plan-budget", codes: [miss, warning] }),
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("prepays probes and records an incomplete check when the next profile cannot fit", () => {
    const rule = LINT_RULES.find((r) => r.codes.includes(code))!;
    const original = rule.check;
    const spy = vi.spyOn(rule, "check").mockImplementation((ctx) => {
      const budget = ctx.building.planSteps;
      if (budget) {
        expect(budget.left).toBeLessThan(MAX_EVAL_STEPS);
        expect(storeyAllowance(budget).take(budget.left)).toBe(true);
      }
      return original(ctx);
    });
    try {
      const result = lintWithCoverage(stale);
      expect(spy).toHaveBeenCalledTimes(2);
      expect(result.diagnostics).toEqual([]);
      expect(result.coverage?.families.flatMap((f) => f.skipped ?? [])).toContainEqual(
        expect.objectContaining({
          reason: "plan-budget",
          codes: [miss, code],
          why: expect.stringContaining("expectations"),
        }),
      );
    } finally {
      spy.mockRestore();
    }
  });

  it.each(["plain", "stage", "graph", "intent", "MCP"])(
    "reports unjudged expectations in strict validation (%s)",
    async (mode) => {
      const rule = LINT_RULES.find((r) => r.codes.includes(code))!;
      const original = rule.check;
      const spy = vi.spyOn(rule, "check").mockImplementation((ctx) => {
        const budget = ctx.building.planSteps;
        if (budget) storeyAllowance(budget).take(budget.left);
        return original(ctx);
      });
      const expected = {
        ok: true,
        next: null,
        diagnostics: [],
        coverage: {
          families: expect.arrayContaining([
            expect.objectContaining({
              family: "annotation",
              skipped: expect.arrayContaining([
                expect.objectContaining({
                  reason: "plan-budget",
                  codes: [miss, code],
                  why: expect.stringContaining("expectations"),
                }),
              ]),
            }),
          ]),
        },
      };
      try {
        if (mode === "MCP") {
          const { call, connect } = await import("../packages/mcp/test/helpers.js");
          const client = await connect();
          try {
            expect(await call(client, "validate", { source: stale, strict: true })).toMatchObject(expected);
            expect(await call(client, "validate", { source: small, strict: true })).not.toHaveProperty("coverage");
          } finally {
            await client.close();
          }
          return;
        }
        const args = ["validate", "-", "--strict"];
        if (mode === "stage") args.push("--stage", "drafting");
        if (mode === "intent" || mode === "graph") {
          const path = join(mkdtempSync(join(tmpdir(), "arch-expect-")), "check.json");
          writeFileSync(path, JSON.stringify(mode === "intent" ? { rooms: 1 } : { a: [] }));
          args.push("--" + mode, path);
        }
        const r = await runArch([...args, "--json"], { input: stale });
        expect(r.status, r.stderr).toBe(0);
        expect(JSON.parse(r.stdout)).toMatchObject(expected);
        const human = await runArch(args, { input: stale });
        expect(human.stderr).toContain("expectations were not judged");
        expect(human.stderr).toContain(code);
        expect(JSON.parse((await runArch([...args, "--json"], { input: small })).stdout)).not.toHaveProperty(
          "coverage",
        );
      } finally {
        spy.mockRestore();
      }
    },
  );

  it("keeps a checked miss when the same rule ran out of work on another floor", () => {
    const source = plan(
      [1, 2].map((level) => `level ${level} { ${prefix} room id=a at (0,0) size 5000x4000 }`).join("\n"),
    );
    const rule = LINT_RULES.find((r) => r.codes.includes(code))!;
    const original = rule.check;
    const spy = vi.spyOn(rule, "check").mockImplementation((ctx) => {
      if (ctx.ir.level === 1 && ctx.lintRules.length === 1) ctx.skip("plan-budget");
      return original(ctx);
    });
    try {
      const result = lintWithCoverage(source);
      expect(result.diagnostics.filter((d) => d.code === miss)).toMatchObject([{ level: 2 }]);
      expect(
        result.coverage?.families.flatMap((f) => f.skipped ?? []).filter((s) => s.reason === "plan-budget"),
      ).toMatchObject([{ codes: [miss, code] }]);
    } finally {
      spy.mockRestore();
    }
  });

  it("reuses complete runs, stops at a hit, and never leaks a probe", () => {
    const spy = vi.spyOn(LINT_RULES[0]!, "check");
    try {
      expect(lint(small)).toMatchObject([{ code }]);
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockClear();
      const pair = lintForValidation(profiled, { profile: uk });
      expect(pair.lint).toEqual([]);
      expect(pair.profileLint).toMatchObject([{ code, expectation: expect.anything() }]);
      expect(spy).toHaveBeenCalledTimes(2);
      spy.mockClear();
      expect(lintForValidation(stale, { profile: uk }).profileLint).toMatchObject([{ code: miss }]);
      expect(spy).toHaveBeenCalledTimes(LINT_PROFILE_NAMES.length + 1);
      spy.mockClear();
      const scored = lintForValidation(stale, { profile: uk, taste: "us-residential-advisory" });
      expect(scored.taste?.validity.warnings).toBe(0);
      expect(scored.taste?.validity.drafting).toMatchObject({ warnings: 1, codes: [miss] });
      expect(scored.taste?.advisory).toEqual([]);
      expect(spy).toHaveBeenCalledTimes(LINT_PROFILE_NAMES.length + 1);
      spy.mockClear();
      expect(taste(profiled, { profile: uk }).validity.warnings).toBe(0);
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      spy.mockRestore();
    }
    expect(lint(profiled)).toEqual([]);
    expect(lint(profiled, { profile: "unknown" })).toMatchObject([{ code: "E_UNKNOWN_PROFILE" }]);
    expect(lint(stale.replace("5000", "missing"))).toEqual([]);
    expect(taste(profiled, { profile: "generic" }).validity.warnings).toBe(0);
  });
});

describe("strict, next, scoring and evaluation", () => {
  it.each(["lint", "validate", "compile"])(
    "%s keeps the warning in strict success and refuses a miss",
    async (verb) => {
      for (const flag of ["--strict", "--fail-on-warning"]) {
        const args = [verb, "-", flag, "--json"];
        const ok = await runArch(args, { input: small });
        expect(ok.status, ok.stderr).toBe(0);
        expect(JSON.parse(ok.stdout)).toMatchObject({
          ok: true,
          diagnostics: [{ code, expectation: { span: [start, span.end] } }],
        });
        for (const input of [twin, stale]) expect((await runArch(args, { input })).status).toBe(2);
      }
    },
  );
  it("skips default and profile matches before ranking and keeps counts and human marks", async () => {
    for (const [input, args] of [
      [small, []],
      [profiled, ["--profile", uk]],
    ] as const) {
      const r = await runArch(["validate", "-", "--json", "--stage", "drafting", "--strict", ...args], { input });
      expect(JSON.parse(r.stdout)).toMatchObject({
        ok: true,
        next: null,
        at_stage: { clean: true },
        diagnostics: [{ code }],
      });
    }
    const r = await runArch(["validate", "-", "--json", "--strict"], { input: stale });
    expect(JSON.parse(r.stdout).next.code).toBe(miss);
    expect((await runArch(["lint", "-"], { input: small })).stderr).toContain("(expected)");
    expect(lintReport(small).summary).toBe(lintReport(twin).summary);
  });
  it("ranks the third unmarked room and keeps all three warnings even after it is marked", async () => {
    const two = plan(`north up ${prefix} ${room}
      ${prefix} room id=b at (1500,0) size 1500x2000
      room id=c at (3000,0) size 1500x2000
      ${rest} swing outward opening between a and b at center width 800
      opening between b and c at center width 800`);
    const args = ["validate", "-", "--json", "--strict"];
    const r = await runArch(args, { input: two });
    expect(r.status).toBe(2);
    const body = JSON.parse(r.stdout);
    expect(body.diagnostics).toHaveLength(3);
    expect(body.next.span[0]).toBe(two.indexOf("room id=c"));
    const three = two.replace("room id=c", `${prefix} room id=c`);
    const ok = await runArch(args, { input: three });
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout)).toMatchObject({ next: null, diagnostics: [{ code }, { code }, { code }] });
  });

  it("still fails unsatisfied graph and intent assertions with only a marked warning", async () => {
    const dir = mkdtempSync(join(tmpdir(), "arch-expect-"));
    const intent = join(dir, "brief.json");
    const graph = join(dir, "graph.json");
    writeFileSync(intent, JSON.stringify({ rooms: 2 }));
    writeFileSync(graph, JSON.stringify({ a: ["b"], b: ["a"] }));
    for (const [name, path] of [
      ["graph", graph],
      ["intent", intent],
    ] as const) {
      const r = await runArch(["validate", "-", "--json", "--strict", "--" + name, path], { input: small });
      expect(r.status, r.stderr).toBe(2);
      expect(JSON.parse(r.stdout)).toMatchObject({
        ok: false,
        [name]: { ok: false },
        diagnostics: [{ code, expectation: expect.anything() }],
      });
    }
  });

  it("score --taste still caps the assessable flat at 0.5", async () => {
    const input = flat
      .replace("window on r_bed2.bottom width 1400", "")
      .replace("room id=r_bed2", 'expect W_BEDROOM_NO_WINDOW reason "Brief" room id=r_bed2');
    expect(matches(input)).toHaveLength(1);
    const r = await runArch(["score", "-", "--taste", "generic", "--json"], { input });
    const t = JSON.parse(r.stdout);
    expect(t.uncapped).toBeGreaterThan(0.5);
    expect(t).toMatchObject({ score: 0.5, capped: true, validity: { warnings: 1, codes: ["W_BEDROOM_NO_WINDOW"] } });
  });
  it("score --brief cannot buy an assertion with an expectation", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "arch-expect-")), "brief.json");
    writeFileSync(path, JSON.stringify({ rooms: 2 }));
    for (const input of [twin, small]) {
      const r = await runArch(["score", "-", "--brief", path, "--json"], { input });
      expect(JSON.parse(r.stdout)).toMatchObject({ satisfied: 0, total: 1, score: 0 });
    }
  });
  it("evaluation counts both matches and misses against sound", () => {
    const entry = { id: "one", prompt: "One room", golden: twin, expect: { rooms: 1 } };
    for (const src of [small, stale])
      expect(scoreArm(entry, [src])).toMatchObject({ valid: true, sound: false, scores: [{ lintWarnings: 1 }] });
    expect(scoreArm(entry, [stale.replace(prefix, "")]).sound).toBe(true);
  });
});

describe("rewriting", () => {
  it("keeps the prefix and a single title when formatting retries with settings in place", () => {
    const source = plan(`component bath() { column at (3000,3000) size 200x200 }
      ${prefix} # retain
      ${room} uses living
      north up
      bath()
      title { project "A" }`);
    const once = format(source, { checked: true });
    expect(once.parsed).toBe(true);
    expect(once.formatted).toContain(`${prefix}  # retain\n  room id=a`);
    expect(once.formatted).toContain("\n  north up\n  bath()\n");
    expect(once.formatted.match(/title \{/g)).toHaveLength(1);
    expect(format(once.formatted, { checked: true })).toEqual(once);
    expect(matches(once.formatted)).toMatchObject([{ code }]);
  });

  it("formats escaped text and comments in order, on its own line, twice", () => {
    const src = small.replace(prefix, 'expect # one\n W_ROOM_TOO_SMALL reason "北 \\"garden\\"" # two\n # three');
    const formatted = format(src);
    expect(format(formatted)).toBe(formatted);
    expect(formatted).toContain('  # one\n  expect W_ROOM_TOO_SMALL reason "北 \\"garden\\""  # two\n  # three');
    expect(parse(formatted).plan!.body[0]).toMatchObject({
      kind: "room",
      id: "a",
      expectation: { code, reason: '北 "garden"' },
    });
    expect(matches(formatted)).toHaveLength(1);
  });
  it("prints several prefixes one per line in source order, with the comments between them, twice the same", () => {
    const [one, two, three] = four;
    const src = plan(`# lead
      ${one} # a
      # b
      expect # inside
        W_ROOM_DISCONNECTED reason "x" ${three}

      # c
      ${room}`);
    const formatted = format(src);
    expect(formatted).toContain(
      ["# lead", `${one}  # a`, "# b", "# inside", two, three, "", "# c", "room id=a"]
        .map((l) => l && `  ${l}`)
        .join("\n"),
    );
    expect(format(formatted, { checked: true })).toEqual({ formatted, parsed: true, diagnostics: [] });
    const shape = (source: string) => {
      const node = parse(source).plan!.body[0]!;
      if (!("moreExpectations" in node)) throw new Error("no second prefix");
      return [node.expectation!, ...node.moreExpectations!].map(({ code: c, reason }) => [c, reason]);
    };
    expect(shape(formatted)).toEqual(shape(src));
    expect(shape(formatted)).toHaveLength(3);
    const loop = plan(`component u() { for i in 0..2 { ${one} ${two} ${room} } } u()`);
    expect(format(loop)).toContain(`\n      ${one}\n      ${two}\n      room`);
    expect(format(format(loop))).toBe(format(loop));
  });
  it("puts a new `let` above the first of several prefixes and keeps them all", () => {
    const src = small.replace(prefix, `${prefix}\n  ${four[1]}`);
    const result = refactor(src, { kind: "extract-let", literal: "1500", name: "wide", at: "all" });
    if (!result.ok) throw new Error("refactor refused");
    expect(result.source).toContain(`let wide = 1500\n  ${prefix}\n  ${four[1]}\n  room id=a`);
    expect(matches(result.source)).toMatchObject([{ code }]);
  });
  it("keeps attachment across finish, refactor and repair", () => {
    const result = refactor(small, { kind: "extract-let", literal: "1500", name: "wide", at: "all" });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("refactor refused");
    for (const src of [finish(small).source, result.source]) {
      expect(src).not.toBe(small);
      expect(matches(src)).toMatchObject([{ code }]);
    }
    const input = plan(`wall exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
      wall partition thickness 100 { (4000,0) (4000,4000) }
      room id=a at (0,0) size 4000x4000 room id=b at (4000,0) size 4000x4000
      expect W_FURNITURE_WALL_COLLISION reason "sofa"
      furniture sofa at (3200,1000) size 1000x900`);
    const fixed = repair(input);
    expect(fixed.changed).toBe(true);
    expect(misses(fixed.source)).toHaveLength(1);
    expect(fixed.source).toBe(input.replace("(3200,1000)", "(2950,1000)"));
  });
  it("keeps a fixed alias prefix and declines a deletion that would retarget", () => {
    const src = plan('expect W_ALIAS_MATCH reason "nick" room at (0,0) size 4000x3000 label "Powder"');
    const fixed = applyFixes(src, matches(src)[0]!.fixes!);
    expect(fixed.output).toContain('label "Powder" uses wc');
    expect(misses(fixed.output)).toHaveLength(1);
    const chair = plan(`room id=r at (0,0) size 6000x5000 uses dining
      furniture id=t dining_table at (1500,1500) size 1800x1000 in r
      expect W_SEAT_DRAWN_TWICE reason "pair" # keep
      furniture chair at (1800,1050) size 450x450 in r
      furniture chair at (3000,3000) size 450x450 in r`);
    const note = 'expect W_SEAT_DRAWN_TWICE reason "pair"';
    expect(matches(chair)).toMatchObject([{ code: "W_SEAT_DRAWN_TWICE" }]);
    for (const src of [chair, chair.replace("W_SEAT_DRAWN_TWICE", "W_SEAT_FACING_WALL")]) {
      const warning = lint(src).find((d) => d.code === "W_SEAT_DRAWN_TWICE")!;
      expect(warning.hints?.[0]).toContain("and its expect prefix");
      expect(warning).not.toHaveProperty("fixes");
    }
    const bare = chair.replace(note, " ".repeat(note.length));
    const fixes = lint(bare).find((d) => d.code === "W_SEAT_DRAWN_TWICE")!.fixes!;
    expect(fixes).toMatchObject([{ fixId: "seat-drawn-twice" }]);
    const edit = fixes[0]!.edits[0]!;
    const edited = bare.slice(0, edit.span.start) + edit.newText + bare.slice(edit.span.end);
    expect(compile(edited).errors).toEqual([]);
    expect(edited).toContain("chair at (3000,3000)");
    expect(lint(edited).some((d) => d.code === "W_SEAT_DRAWN_TWICE")).toBe(false);
    const report = applyFixes(chair, fixes, { maxApplicability: "maybe-incorrect" });
    expect(report.output).toBe(chair);
    expect(report.skipped[0]?.reason).toContain("detach");
    // The same with two prefixes, whichever stands beside the chair.
    const beside = 'expect W_SEAT_FACING_WALL reason "also"';
    for (const pair of [`${note} ${beside}`, `${beside} ${note}`]) {
      const two = chair.replace(note, pair);
      expect(compile(two).errors).toEqual([]);
      const warning = lint(two).find((d) => d.code === "W_SEAT_DRAWN_TWICE")!;
      expect(warning.expectation).toBeDefined();
      expect(warning.hints?.[0]).toContain("and its expect prefixes");
      expect(warning).not.toHaveProperty("fixes");
      const blank = two.replace(pair, " ".repeat(pair.length));
      const forced = lint(blank).find((d) => d.code === "W_SEAT_DRAWN_TWICE")!.fixes!;
      const refused = applyFixes(two, forced, { maxApplicability: "maybe-incorrect" });
      expect(refused.output).toBe(two);
      expect(refused.skipped[0]?.reason).toContain("detach");
    }
  });
  it.each([
    ["W_DOOR_NEAR_CORNER", "W_DOOR_OFF_WALL", "door id=d at (2500,9000) width 900 wall exterior", "door"],
    ["W_DIM_INSIDE", "W_DIM_INSIDE", "dim (0,4000)->(5000,4000) offset -500", "dim"],
  ])("preserves the prefix through a raw %s target replacement", (expected, fixed, statement, kind) => {
    const source = plan(`wall id=w1 exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
      room id=r at (0,0) size 5000x4000 label "Room"
      expect ${expected} reason "size" ${statement}`);
    const findings = [...compile(source).diagnostics, ...lint(source)];
    const edit = findings.find((d) => d.code === fixed)!.fixes![0]!.edits[0]!;
    expect(source.slice(edit.span.start, edit.span.end)).toBe(statement);
    const output = source.slice(0, edit.span.start) + edit.newText + source.slice(edit.span.end);
    expect(compile(output).errors).toEqual([]);
    expect(parse(output).plan!.body.at(-1)).toMatchObject({ kind, expectation: { code: expected, reason: "size" } });
    expect([...compile(output).diagnostics, ...lint(output)].some((d) => d.code === fixed)).toBe(false);
  });

  it("reports the v1 loss in the CLI and reimports an unmarked warning", async () => {
    const out = planToJson(small);
    expect(out.dropped).toContainEqual({
      clause: "extension",
      annotation: "expect",
      text: "expect",
      count: 1,
      ids: ["a"],
    });
    expect(JSON.stringify(out.json)).not.toContain("expect");
    // Two prefixes on one room are two omissions, and the room is named once.
    const pair = planToJson(small.replace(prefix, `${prefix} ${four[1]}`));
    expect(pair.json).toEqual(out.json);
    expect(pair.dropped).toEqual(out.dropped!.map((d) => (d.annotation ? { ...d, count: 2 } : d)));
    expect(lintReport(planFromJson(out.json!).source!, { strict: true }).ok).toBe(false);
    const r = await runArch(["compile", "-", "-f", "json", "--json"], { input: small });
    expect(JSON.parse(r.stdout).dropped).toEqual(out.dropped);
    expect((await runArch(["compile", "-", "-f", "json", "-o", "-"], { input: small })).stderr).toContain(
      "1 expect prefix",
    );
  });
});
