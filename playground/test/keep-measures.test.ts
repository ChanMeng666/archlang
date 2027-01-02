/**
 * What measures a plan's keeps (keep-measures-core.ts, card RM9.627): every caller on the main page hands it to the
 * compiler door's `compile`, whose chunk carries none of it, and the embed page loads it for a source that writes a keep.
 */
import { readdirSync, readFileSync } from "node:fs";
import * as core from "archlang";
import { checkDormerPreflight } from "../../test/helpers/dormer-preflight.js";
import { roofDormerLawRows } from "../../test/helpers/roof-dormer-law.js";
import { DORMER_CASES, dormerAtWing, dormerCase } from "../../test/tables/dormer-at-wing-plans.js";
import { parseUnmemoised } from "../../src/parser.js";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it, vi } from "vitest";
import { BUNDLED_LIBS } from "../src/bundled-libs.js";
import { compile, lex } from "../src/compiler.js";
import { withPlan } from "../src/lib-world.js";
import * as page from "../src/site-keeps-page.js";
import { type CompileRequest, createCompileClient, OPENING_FAILED, runCompileJob } from "../src/compile-worker.js";
import { KEEP_MEASURES } from "../src/keep-measures-core.js";
// The worker reads the tools where this publishes them.
import "../src/tools-core.js";
import {
  keepMeasuresFor,
  keepMeasuresNow,
  keepsUnchecked,
  needsSheetRenderers,
  writesKeep,
} from "../src/keep-measures-page.js";
import { siteKeepsNow, soon } from "../src/site-keeps.js";
import { loadOpenings, jambText, measureOpening, near } from "../src/opening-reader.js";
import { mentionsJamb, mentionsDeferred, mentionsRoof, needsOpenings, openingsReady } from "../src/openings-page.js";
import { openingUrlFor, siteKeepsUrlFor, writesSiteKeep } from "../src/site-keeps-page.js";

const SRC = new URL("../src/", import.meta.url);
/** A module's text without its comment lines. */
const code = (f: string): string =>
  readFileSync(new URL(f, SRC), "utf8")
    .split("\n")
    .filter((l) => !/^\s*(?:\*|\/\/|\/\*)/.test(l))
    .join("\n");
const PLAN =
  'plan "K" {\n  units mm\n  room id=a at (0,0) size 4000x3000 label "A"\n  keep fixed a.left at 50 hard\n}\n';

/** The text of each call of `compile(` in `text`, to its closing bracket. */
const calls = (text: string): string[] =>
  [...text.matchAll(/(?<![\w.`])compile\(/g)].map((m) => {
    let depth = 0;
    let i = m.index + m[0].length - 1;
    do {
      if (text[i] === "(") depth++;
      else if (text[i] === ")") depth--;
      i++;
    } while (depth > 0 && i < text.length);
    return text.slice(m.index, i);
  });

suite("the measures of a plan's keeps, in the playground", () => {
  it("every module that compiles hands them in, at every call", () => {
    const callers = readdirSync(SRC)
      .filter((f) => /\.[jt]s$/.test(f))
      .filter((f) => /import\s*\{[^}]*\bcompile\b[^}]*\}\s*from\s*"\.\/compiler\.js"/.test(code(f)))
      .sort();
    expect(callers).toEqual(["actions.ts", "arch-language.js", "compile-worker.ts", "embed.ts", "preview3d.ts"]);
    for (const f of callers) {
      const found = calls(code(f));
      expect(found.length, f).toBeGreaterThan(0);
      for (const call of found)
        expect(call, f).toMatch(
          f === "embed.ts"
            ? /keepMeasuresNow\(\) \?\? pendingMeasures,\s*sheetRenderersNow\(cut\),?\s*\)$/
            : /KEEP_MEASURES,\s*SHEET_RENDERERS,\s*(?:EDIT_ADVICE|adviceFor\(req\)),?\s*\)$/,
        );
    }
  });

  it("the compile job's diagnostics are compile()'s for a plan with a keep", () => {
    const req: CompileRequest = {
      seq: 1,
      source: PLAN,
      theme: "",
      accessible: false,
      paths: false,
      lintProfile: null,
    };
    const { diagnostics } = runCompileJob(req);
    expect(diagnostics.map((d) => d.code)).toContain("W_KEEP_VIOLATED");
    expect(JSON.stringify(diagnostics)).toBe(JSON.stringify(core.compile(PLAN, { annotate: true }).diagnostics));
  });

  // First of the two that read what has loaded: nothing has.
  it("a plan's keeps are said to be unchecked while what checks them is absent, and only a plan that writes one", async () => {
    const room = '  room id=a at (0,0) size 4000x3000 label "A"\n';
    const plan = (body: string) => `plan "K" {\n  units mm\n${room}${body}}\n`;
    const site = plan("  site { street south }\n  keep site far max 1\n");
    const glued = plan("  let q = 50keep fixed a.left at 0\n");
    const component =
      'plan "K" { component c() { keep fixed r.left at 0 room id=r at (0,0) size 2000x2000 } place c() as k at (0,0) }';
    const measured = [PLAN, plan("  keep fixed a.left at 50 advisory\n"), glued, component];
    for (const src of [...measured, plan("  keep # why\n  fixed a.left at 0\n")]) {
      expect(core.describe(src).keeps, src).toHaveLength(1);
      expect(writesKeep(src), src).toBe(true);
      expect(keepsUnchecked(src), src).toBe(true);
    }
    expect(keepsUnchecked(site)).toBe(true);
    expect(writesSiteKeep(site.replace("  keep site", "  let q = 50keep site"))).toBe(true);
    // The word in a label, a string that looks like a statement, a comment, or part of a name.
    const none = ["A keep", "keep fixed a.left"].map((l) => plan("").replace('"A"', `"${l}"`));
    for (const src of [...none, plan("  # keep fixed a.left at 0\n"), plan("").replaceAll("id=a", "id=keeper")]) {
      expect(core.compile(src).errors, src).toEqual([]);
      expect(keepsUnchecked(src), src).toBe(false);
    }
    // Each kind waits for its own.
    await siteKeepsUrlFor(site);
    expect(siteKeepsNow()).toBeDefined();
    expect(keepsUnchecked(site)).toBe(false);
    expect(keepsUnchecked(PLAN)).toBe(true);
  });

  it("recognises jamb anywhere with bounded work", () => {
    expect(needsSheetRenderers("let to = 600 window id=jamb")).toBe(true);
    const text = "to #".repeat(50_000);
    expect(needsSheetRenderers(text)).toBe(false);
    expect(needsSheetRenderers(text + "\n jamb")).toBe(true);
  });

  it("the embed asks for the measures for a keep and shares the load with sheet renderers", async () => {
    expect(keepMeasuresFor('plan "P" {\n  room at (0,0) size 3000x3000 label "Keeper"\n}\n')).toBeUndefined();
    expect(keepMeasuresNow()).toBeUndefined();
    expect(compile(PLAN, {}, undefined, undefined, keepMeasuresNow()).diagnostics[0]!.message).toMatch(
      /was not checked/,
    );
    for (const src of [PLAN, "keep\n  fixed a.left at 0", "for i in 0..1 { keep # why\n align a.top b.top }"])
      expect(writesKeep(src), src).toBe(true);
    expect(keepMeasuresFor("window id=jam on w at 600 width 800")).toBeUndefined();
    const load = keepMeasuresFor(PLAN);
    expect(keepMeasuresFor("window on w at 600 from end to # measure\n jamb width 800")).toBe(load);
    expect(load).toBeInstanceOf(Promise);
    expect(keepMeasuresFor(PLAN)).toBe(load);
    expect(keepMeasuresFor('plan "N" { notes "Notes" }')).toBe(load);
    expect(await load).toBe(KEEP_MEASURES);
    expect(keepMeasuresNow()).toBe(KEEP_MEASURES);
    expect(keepMeasuresFor(PLAN)).toBeUndefined();
    expect(keepsUnchecked(PLAN)).toBe(false);
    expect(JSON.stringify(compile(PLAN, {}, undefined, undefined, keepMeasuresNow()).diagnostics)).toBe(
      JSON.stringify(core.compile(PLAN).diagnostics),
    );
  });

  it("the embed reaches them by a dynamic import alone", () => {
    expect(code("keep-measures-page.ts")).toMatch(/\bimport\("\.\/keep-measures-core\.js"\)\.then/);
    for (const f of ["embed.ts", "keep-measures-page.ts", "compiler.ts", "lib-world.ts"])
      expect(code(f), f).not.toMatch(/^(?:import|export)\s(?!type\b)[^;]*?from\s*"\.\/keep-measures-core\.js"/m);
  });

  it("no bundled library module writes a keep, which the source that imports it would not show", () => {
    const libs = Object.entries(BUNDLED_LIBS);
    expect(libs.length).toBeGreaterThan(0);
    // The parser's own reading: a keep may stand anywhere on a line, and in a component's body.
    // (A plan's components are a Map, which JSON leaves out.)
    const keeps = (text: string) =>
      JSON.stringify(core.parse(text).plan, (_, v: unknown) => (v instanceof Map ? [...v] : v)).includes(
        '"kind":"keep"',
      );
    expect(keeps('plan "L" { component c() { room id=r at (0,0) size 1x1 keep fixed r.left at 0 } }')).toBe(true);
    for (const [path, text] of libs) {
      expect(core.parse(text).plan, path).toBeTruthy();
      expect(keeps(text), path).toBe(false);
    }
  });
});

suite("selecting the opening reader before compilation", () => {
  const source = `plan "Tape" {
    room id=a at (0,0) size 4000x3600 label "厨房"
    walls from rooms exterior 200 partition 100
    window id=w on a.top at 600 from face end to jamb width 1200
    keep offset w from a.left 2700 hard
  }`;
  const req = (seq: number, text = source): CompileRequest => ({
    seq,
    source: text,
    theme: "",
    accessible: false,
    paths: false,
    lintProfile: null,
  });

  it("keeps ambiguous hashes, names and strings, and drops unquoted comments", () => {
    for (const mark of ["end", "face end", "a.right", "face a.right"]) {
      const plan = source.replace("face end to jamb", `${mark} to # gap\r\n jamb`);
      expect(core.compile(plan).errors, mark).toEqual([]);
      expect(needsOpenings(plan)).toBe(true);
      expect(needsOpenings('import "lib/tape.arch" as t', { "lib/tape.arch": plan })).toBe(true);
    }
    for (const text of [PLAN, "keep equal width w1 w2", "wall face left {", "from face end to jam"])
      expect(needsOpenings(text), text).toBe(false);
    const escaped = source.replace("厨房", 'A \\"# B');
    for (const quoted of [source, escaped]) {
      for (const newline of ["\r", "\n", "\r\n"]) {
        const plan = quoted.replace("to jamb", "to# why\n  # again\n jamb").replaceAll("\n", newline);
        expect(core.compile(plan).errors).toEqual([]);
        expect(needsOpenings(plan)).toBe(true);
      }
    }
    for (const text of [
      'label "to \\" jamb"',
      'label "to jamb"',
      '6" from end # to jamb',
      'colour "#fff" # jamb',
      'label "other" # jamb',
      "let to = 10 window id=jamb",
      "auto jamb",
      'label "' + "to jamb ".repeat(7500) + '"',
    ])
      expect(needsOpenings(text)).toBe(true);
    for (const text of ["to jambs", "tojamb", "# to jamb", 'let a = 1 # " jamb', "room # jamb\r\n# jamb"]) {
      expect(needsOpenings(text), text).toBe(false);
      expect(needsOpenings("import", { library: text })).toBe(false);
    }
    for (const text of Object.values(BUNDLED_LIBS)) expect(needsOpenings(text)).toBe(false);
  });

  it("skips the reader for every example with no jamb or roof token, including the front page", () => {
    const root = new URL("../../examples/", import.meta.url);
    const checked: string[] = [];
    const comments: string[] = [];
    const roofs: string[] = [];
    for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
      if (!file.endsWith(".arch")) continue;
      const text = readFileSync(new URL(file.replaceAll("\\", "/"), root), "utf8");
      const words = new Set(lex(text).tokens.flatMap((t) => (t.type === "ident" ? [t.value] : [])));
      if (!words.has("jamb")) {
        checked.push(file);
        if (/\bjamb\b/.test(text)) comments.push(file);
        expect(mentionsJamb(text), file).toBe(false);
      }
      const roof = words.has("roof") || words.has("roof_window");
      expect(mentionsRoof(text), file).toBe(roof);
      if (roof) roofs.push(file);
      else if (!words.has("jamb")) expect(openingsReady(text), file).toBeUndefined();
    }
    expect(roofs.length).toBeGreaterThan(5);
    expect(checked.length - roofs.length).toBeGreaterThan(40);
    expect(checked.length).toBeGreaterThan(40);
    expect(comments).toContain("laneway-house.arch");
    expect(comments.length).toBeGreaterThanOrEqual(15);
  });

  it("asks for the reader for an island's seating clause, and not for the kind of piece", () => {
    for (const clause of [
      "at (0,0) size 2000x900 seating top",
      "at (0,0) size 2000x900seating top",
      "at (0,0) seating(",
    ]) {
      expect(mentionsDeferred(`furniture island ${clause}`), clause).toBe(true);
      expect(mentionsDeferred(`room label "#1" furniture island ${clause}`), clause).toBe(true);
    }
    expect(mentionsDeferred("furniture seating at (0,0) size 2400x600 # more seating")).toBe(false);
  });

  it("asks for it for a piece drawn from its back line, and not for the word", () => {
    for (const source of [
      "furniture worktop back (0,0)",
      "furniture worktop back\n(0,0)",
      "furniture x back # its line\n (0,0)",
    ])
      expect(mentionsDeferred(source), source).toBe(true);
    for (const source of [
      "# the back door is at the back",
      "furniture back at (0,0) size 900x600",
      "let back = 100",
      "# its back (north)",
      "# the back\n# wall",
      "furniture worktop back",
    ])
      expect(mentionsDeferred(source), source).toBe(false);
  });

  it("asks for the reader for a tall cabinet's sections, and not for the kind of piece", () => {
    for (const clause of [
      "at (0,0) size 600x600 sections height 2400 {",
      "size 600x600sections height",
      "\nsections {",
    ])
      expect(mentionsDeferred(`furniture larder ${clause}`), clause).toBe(true);
    expect(mentionsDeferred("furniture sections at (0,0) size 2400x600 # two sections")).toBe(false);
  });

  it("keeps every to then jamb pair the lexer can read beside a hash or line break", () => {
    for (const newline of ["\n", "\r", "\r\n"]) {
      const inputs = [
        'colour "#ba1234" to jamb',
        '6" from end to jamb # placement',
        '6" from end # ignored' + newline + "to jamb",
        'label "unfinished' + newline + 'colour "#fff" to jamb',
        "to # a comment" + newline + "jamb",
        '# "jamb"' + newline + "to\u00a0jamb",
      ];
      // A backslash consumes the next character even if it ends a line.
      if (newline !== "\r\n") inputs.push('label "a\\' + newline + '#fff" to jamb');
      for (const text of inputs) {
        const { tokens } = lex(text);
        expect(
          tokens.some((t, i) => t.value === "to" && tokens[i + 1]?.value === "jamb"),
          text,
        ).toBe(true);
        expect(needsOpenings(text), text).toBe(true);
        expect(needsOpenings("import", { library: text }), text).toBe(true);
      }
    }
  });

  it("does not skip damaged sources where the lexer retains the placement", () => {
    const damaged = [
      '6" from end to jamb',
      "600 from end to\u00a0jamb",
      "600 from end to\u3000jamb",
      "600 from end;to jamb",
    ];
    let found = 0;
    for (const placement of damaged) {
      const text = source.replace("600 from face end to jamb", placement);
      const { tokens, errors } = lex(text);
      expect(errors.length, placement).toBeGreaterThan(0);
      if (tokens.some((t, i) => t.value === "to" && tokens[i + 1]?.value === "jamb")) {
        found++;
        expect(needsOpenings(text), placement).toBe(true);
        expect(needsOpenings("import", { lib: text })).toBe(true);
      }
    }
    expect(found).toBe(damaged.length);
  });

  it("waits for the dormer before formatting, even without a prior render", async () => {
    const text = 'plan "P"{roof overhang 500 ridge x pitch 40 eaves 1720 dormer up 2000 6000 eaves 2800 pitch 5}';
    let release!: (url: string) => void;
    const held = new Promise<string>((resolve) => {
      release = resolve;
    });
    const load = vi.spyOn(page, "openingReader").mockReturnValue(held);
    try {
      const format = vi.fn(() => core.format(text, { checked: true }).formatted);
      const result = withPlan(text, format, true);
      expect(format).not.toHaveBeenCalled();
      expect(load).toHaveBeenCalledOnce();
      release("reader.js");
      expect(await result).toContain('plan "P" {');
      expect(format).toHaveBeenCalledOnce();
    } finally {
      load.mockRestore();
    }
  });

  it("recovers a missed source read once and only for the missing module", async () => {
    const load = vi.spyOn(page, "openingReader").mockResolvedValue("reader.js");
    const miss = () => {
      throw OPENING_FAILED;
    };
    try {
      const read = vi.fn(() => "complete").mockImplementationOnce(miss);
      expect(await withPlan(PLAN, read)).toBe("complete");
      expect(read).toHaveBeenCalledTimes(2);
      expect(load).toHaveBeenCalledOnce();
      const broken = new Error("unrelated");
      expect(() =>
        withPlan(PLAN, () => {
          throw broken;
        }),
      ).toThrow(broken);
      expect(load).toHaveBeenCalledOnce();

      const repeated = vi.fn(miss);
      await expect(withPlan(PLAN, repeated)).rejects.toBe(OPENING_FAILED);
      expect(repeated).toHaveBeenCalledTimes(2);
      expect(load).toHaveBeenCalledTimes(2);

      load.mockRejectedValueOnce(new Error("offline"));
      const offline = vi.fn(miss);
      await expect(withPlan(PLAN, offline)).rejects.toBe(OPENING_FAILED);
      expect(offline).toHaveBeenCalledOnce();
      expect(load).toHaveBeenCalledTimes(3);
    } finally {
      load.mockRestore();
    }
  });

  it("calls the playground stand-in before and after installing the real reader", async () => {
    const args: Parameters<typeof jambText> = [{ hook: 0, direction: 1, word: "start", face: false }, 900, 600];
    expect(() => jambText(...args)).toThrow(OPENING_FAILED);
    // A suggestion is no part of a drawing: absent, the error is the same without it (RM9.793).
    const named = [{ id: "shaft" }];
    const hint = () => near()?.hint("shfat", named, (x) => [x.id]);
    expect(hint()).toBeUndefined();
    const stub = vi.spyOn(KEEP_MEASURES, "near").mockImplementation(near);
    const typo = 'plan "P" { room id=hall at (0,0) size 4000x3000 furniture chair at (9,9) size 500x500 in hal }';
    const asked = vi.fn<typeof openingsReady>(() => undefined);
    const client = createCompileClient(undefined, { openingsReady: asked });
    const plain = await client.run(req(1, typo));
    expect(plain?.diagnostics.map((d) => [d.code, d.hints])).toEqual([["E_FURN_ROOM", undefined]]);
    expect(asked.mock.calls.map((call) => call[2])).toEqual([false]);
    // Vitest uses the source core. Supply the same forwarding function as the production build.
    const reader = vi.spyOn(KEEP_MEASURES, "measureOpening").mockImplementation(measureOpening);
    try {
      const offline = createCompileClient(undefined, { openingsReady: () => Promise.reject(new Error("offline")) });
      const label = 'plan "P" { room at (0,0) size 4000x3000 label "jamb" }';
      expect((await offline.run(req(1, label)))?.svg).toContain("jamb");
      expect(reader).not.toHaveBeenCalled();
      await expect(offline.run(req(2))).rejects.toBe(OPENING_FAILED);
      expect(reader).toHaveBeenCalled();
    } finally {
      reader.mockRestore();
    }
    // No Worker. The actual stand-in interrupts a job missed by preflight.
    const cold = vi.spyOn(KEEP_MEASURES, "measureOpening").mockImplementation(measureOpening);
    const prepare = vi.fn<typeof openingsReady>((text, files, force) =>
      force ? openingsReady(text, files, force) : undefined,
    );
    try {
      const result = await createCompileClient(undefined, { openingsReady: prepare }).run(req(3));
      expect(result?.errors).toEqual([]);
      expect(result?.svg).toContain('points="2100,111.76 3300,');
      expect(prepare.mock.calls.map((call) => call[2])).toEqual([false, true]);
    } finally {
      cold.mockRestore();
    }
    expect(jambText(...args)).toBe("600 from start to jamb");
    expect(hint()).toBe("did you mean `shaft`?");
    // The editor draws at once, and asks for the reader when the drawing has an error. Then it has the library's own answer.
    const asks = vi.fn<typeof openingsReady>((_text, _files, force) => (force ? openingUrlFor() : undefined));
    const late = vi.fn();
    const edit = createCompileClient(undefined, { openingsReady: asks, onOpeningReady: late });
    // The same text, which was resolved above without suggestions: that answer is not kept for this one.
    const again = typo;
    const jobOf = (seq: number, source: string) => ({
      ...req(seq, source),
      lintProfile: "",
      lintUrl: new URL("lint-core.ts", SRC).href,
    });
    expect((await edit.run(jobOf(3, 'plan "P" { room id=hall at (0,0) size 4000x3000 }')))?.errors).toEqual([]);
    expect(asks.mock.calls.map((call) => call[2])).toEqual([false]);
    const first = jobOf(4, again);
    expect((await edit.run(first))?.errors).toHaveLength(1);
    expect(first).not.toHaveProperty("openingUrl");
    await vi.waitFor(() => expect(late).toHaveBeenCalledExactlyOnceWith(4, again));
    const job = jobOf(5, again);
    const told = await edit.run(job);
    expect(job).toHaveProperty("openingUrl", await openingUrlFor());
    expect(late).toHaveBeenCalledOnce();
    stub.mockRestore();
    expect(told?.diagnostics[0]?.hints).toEqual(["did you mean `hall`?"]);
    expect(JSON.stringify(told?.diagnostics)).toBe(JSON.stringify(core.compile(again).diagnostics));
  });

  const dormersRead = checkDormerPreflight();

  it("reads a dormer in every dormer plan, and none in the law's plans, which write none", () => {
    const root = new URL("../../", import.meta.url);
    const attic = readFileSync(new URL("packages/archlang-3d/test/fixtures/roofs/dormer-attic.arch", root), "utf8");
    for (const src of [dormerAtWing(), ...Object.values(DORMER_CASES).map(dormerCase), attic]) {
      expect(parseUnmemoised(src).diagnostics, src).toEqual([]);
      expect(dormersRead.has(src), src).toBe(true);
    }
    for (const { name, src } of roofDormerLawRows(fileURLToPath(root))) {
      parseUnmemoised(src);
      expect(dormersRead.has(src), name).toBe(false);
    }
  });

  it("exercises damaged dormer clauses with the real parser", () => {
    for (const value of ["h1eaves", "1720", "1720.5", '68"']) {
      for (const clause of ["dormer", "dormer left", "dormer up ;", "dormer up 2000 6000 eaves 2800 pitch"]) {
        const text = `plan "P" { roof overhang 500 ridge x pitch 40 eaves ${value} ${clause} }`;
        expect(parseUnmemoised(text).diagnostics.length, text).toBeGreaterThan(0);
      }
    }
  });

  it.each([
    ["variable ending in a digit and eaves", "500", "h1eaves", []],
    ["two inch marks", '12"', '68"', ["E_IMPERIAL_FORM"]],
  ] as const)("prepares a dormer after %s", (_, overhang, height, expected) => {
    const text = `plan "阁楼" {
      let h1eaves = 1720
      wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
      roof overhang ${overhang} ridge x pitch 40 eaves ${height} dormer up 2000 6000 eaves 2800 pitch 5
    }`;
    const codes = core.compile(text).diagnostics.map((d) => d.code);
    if (expected.length) expect(codes).toContain(expected[0]);
    else expect(core.compile(text).errors).toEqual([]);
    expect(needsOpenings(text)).toBe(true);
  });

  it("prepares the first roof in a drawing or an import without requesting the sheet renderer", async () => {
    const walls = `plan "阁楼" {
      wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }`;
    const plain = `${walls}
      roof overhang 500 ridge x pitch 40 eaves 1720`;
    for (const tail of ["", " # roof overhang 500", "\n dormer = 1", "\n dormer()", " # dormer", "\n roofs = 1"]) {
      expect(openingsReady(walls + tail + "\n}")).toBeUndefined();
    }
    expect(openingsReady(walls.replace("阁楼", "dormer") + "\n}")).toBeUndefined();
    // `roof` and `roof_window` start statements the compiler reads with the reader's code.
    for (const text of [
      plain,
      plain.replace("\n      roof", " roof"),
      walls + "\n roof_window at (1,1) width 1 length 1",
    ])
      expect(needsOpenings(text + "\n}"), text).toBe(true);
    expect(openingsReady('plan "图" { room id=dormer at (0,0) size 4000x3000 label "" }')).toBeUndefined();
    const named = plain
      .replace("wall id=shell", "let dormer = 470\n wall id=shell")
      .replace("500 ridge x pitch 40 eaves 1720", "dormer ridge x pitch 30 + dormer / 47 eaves dormer * 4");
    expect(core.compile(named + "\n}").errors).toEqual([]);
    // A variable named dormer can cost a speculative load. A suffix like
    // h1eaves must never hide the real clause after it.
    expect(needsOpenings(named + "\n}")).toBe(true);
    expect(needsOpenings(named + " dormer up 2000 6000 eaves 2800 pitch 5\n}")).toBe(true);
    const drawing = plain + "dormer up 2000 6000 eaves 2800 pitch 5 ceiling 2400\n}";
    expect(core.compile(drawing).errors).toEqual([]);
    expect(needsSheetRenderers(drawing)).toBe(false);
    for (const text of [drawing, drawing.replace("1720dormer", "1720 dormer"), plain + " dormer up"]) {
      expect(needsOpenings(text)).toBe(true);
      expect(needsOpenings('import "lib/a.arch" as a', { "lib/a.arch": text })).toBe(true);
    }
    const bad = drawing.replace("dormer up", "dormer left");
    const job = req(1, bad);
    const result = await createCompileClient(undefined, { openingsReady }).run(job);
    expect(job.openingUrl).toBeDefined();
    expect(result?.diagnostics.map((d) => d.code)).toEqual(["E_ROOF_DORMER"]);
  });

  it("drops a superseded preflight and retries with the actual reader", async () => {
    await expect(loadOpenings("https://example.invalid/openings.js", soon)).rejects.toThrow("origin");
    let release!: (value: string) => void;
    const late = new Promise<string>((resolve) => {
      release = resolve;
    });
    const waiting = createCompileClient(undefined, {
      openingsReady: (text) => (needsOpenings(text) ? late : undefined),
    });
    const older = waiting.run(req(1));
    const newer = await waiting.run(req(2, PLAN));
    expect(newer?.diagnostics.map((d) => d.code)).toContain("W_KEEP_VIOLATED");
    release("unused");
    expect(await older).toBeNull();

    const ready = createCompileClient(undefined, { openingsReady });
    for (const [seq, gap] of [600, 700].entries()) {
      const job = req(seq + 1, source.replace("600 from", `${gap} from`));
      const result = await ready.run(job);
      expect(job.openingUrl).toBe(await openingUrlFor());
      expect(result?.errors).toEqual([]);
      expect(result?.svg).toContain(`points="${2700 - gap},111.76 ${3900 - gap},`);
      expect(result?.diagnostics.map((d) => d.code)).toEqual(gap === 600 ? [] : ["W_KEEP_VIOLATED"]);
    }
  });
});
