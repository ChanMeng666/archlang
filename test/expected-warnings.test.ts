/** ADR 0041. In particular a strict success is neither a clean score nor a sound sample. */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { scoreArm } from "../eval/l2.js";
import {
  applyFixes,
  compile,
  describe as facts,
  diagnosticToJson,
  finish,
  format,
  lint,
  lintForValidation,
  lintReport,
  lintWithCoverage,
  LINT_PROFILE_NAMES,
  makeVirtualWorld,
  planFromJson,
  planToJson,
  refactor,
  repair,
  taste,
} from "../src/index.js";
import { LINT_RULES } from "../src/lint.js";
import { parse } from "../src/parser.js";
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
const start = small.indexOf(prefix);
const span = { start, end: start + prefix.length };

describe("expect syntax", () => {
  it.each([
    ["expect W_ROOM_TOO_SMALL room", "room"],
    ["expect W_ROOM_TOO_SMALL reason 42", "42"],
    ['expect W_ROOM_TOO_SMALL reason ""', '""'],
    ['expect W_ROOM_TOO_SMALL reason " 　"', '" 　"'],
    ['expect W_ENTRANCE_INTO_PRIVATE reason "x" opening', "opening"],
    ['expect W_CORRIDOR_DRAWN_INSIDE reason "x" opening', "opening"],
    [prefix, "}"],
    ...["expect", "place", "for", "level", "component", "walls from rooms", "door", "zone", "let"].map((word) => [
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
    expect(lint(stale)[0]).not.toHaveProperty("expectation");
    expect(lint(stale.replace(prefix, ""))).toEqual([]);
  });

  it("never uses a label, shared span or another iteration as an answer", () => {
    for (const label of ["", "同名"]) {
      const source = plan(
        `for i in 0..3 { ${prefix} room at (i*5000,0) size (1500+(i%2)*2000) x 2000 label "${label}" }`,
      );
      expect(compile(source).errors).toEqual([]);
      expect(matches(source).map((d) => d.code)).toEqual([code, code]);
      expect(misses(source)).toMatchObject([{ message: expect.stringContaining("expectation 2") }]);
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
    const copies = plan(`for i in 0..3 { ${overlap} ${dim} }`);
    expect(lint(copies).map((d) => d.code)).toEqual([miss]);
    const calls = plan(`component draw(){ ${overlap} ${dim} } draw() draw()`);
    expect(lint(calls).map((d) => d.code)).toEqual([miss]);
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
    expect(fixed.source).toContain('reason "sofa"\n  furniture sofa');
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
      furniture sofa at (3000,3000) size 1600x800`);
    const report = applyFixes(chair, matches(chair)[0]!.fixes!, { maxApplicability: "maybe-incorrect" });
    expect(report.output).toBe(chair);
    expect(report.skipped[0]?.reason).toContain("detach");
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
    expect(lintReport(planFromJson(out.json!).source!, { strict: true }).ok).toBe(false);
    const r = await runArch(["compile", "-", "-f", "json", "--json"], { input: small });
    expect(JSON.parse(r.stdout).dropped).toEqual(out.dropped);
    expect((await runArch(["compile", "-", "-f", "json", "-o", "-"], { input: small })).stderr).toContain(
      "1 expect prefix",
    );
  });
});
