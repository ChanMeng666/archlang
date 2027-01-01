/**
 * Sentences of the docs held against the program (RM9.921). Each page is read, never retyped: a list is
 * parsed out of its sentence or table and compared with the code, and an example is compiled.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { OUTDOOR_KINDS } from "../src/ast.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { CANONICAL_FIXTURES } from "../src/elements/fixture-families.js";
import { FIXTURE_CATEGORIES } from "../src/elements/fixtures-glyphs.js";
import { cutPlaneLayer } from "../src/fixtures-catalog-facts.js";
import { CATALOG } from "../src/fixtures-catalog.js";
import { compile, type CompileOptions, describe, diffPlans, lint } from "../src/index.js";
import { SKIP_WHY } from "../src/lint/coverage.js";
import { buildManifest } from "../src/manifest.js";
import { SHEET_WORDS } from "../src/sheet-text.js";
import { ELEMENT_KIND_STAGES } from "../src/stages.js";
import { runArch } from "./helpers/cli.js";
import { withTmpDir } from "./helpers/tmp.js";

const read = (p: string): string => readFileSync(p, "utf8").replaceAll("\r\n", "\n");
const analysis = read("docs/analysis.md");
const reference = read("docs/language-reference.md");
const furniture = read("docs/furniture.md");

const plan = (body: string): string => `plan "P" {\n  units mm\n  ${body}\n}`;
const codes = (src: string): string[] => lint(src).map((d) => d.code ?? "");
/** The text from the one place `from` stands to the next `to`. */
function between(page: string, from: string, to: string): string {
  const at = page.indexOf(from);
  expect(at, from).toBeGreaterThanOrEqual(0);
  expect(page.indexOf(from, at + 1), `"${from}" once`).toBe(-1);
  const end = page.indexOf(to, at + from.length);
  expect(end, to).toBeGreaterThan(at);
  return page.slice(at + from.length, end);
}
const ticked = (s: string): string[] => [...s.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]!);
/** The one live `arch` fence that opens with `head`. */
const fence = (page: string, head: string): string => head + between(page, `\`\`\`arch\n${head}`, "```");
const texts = (svg: string): string[] => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!);

suite("docs/furniture.md: the lint rules' lists", () => {
  const row = (code: string): string => furniture.split("\n").find((l) => l.startsWith(`| \`${code}\` |`))!;
  const under = (kind: string, by = "table"): string =>
    plan(`outdoor paving at (0,0) size 6000x6000
  furniture ${kind} at (1000,1000) size 3000x3000
  furniture ${by} at (2000,2000) size 1000x1000`);

  it("the pieces that hang above the cut plane are the catalogue's, and a table under one is quiet", () => {
    const named = ticked(between(row("W_FURNITURE_OVERLAP"), "above the cut plane (", ")"));
    expect(named.sort()).toEqual(CANONICAL_FIXTURES.filter((c) => cutPlaneLayer(c) === "overhead").sort());
    for (const k of named) expect(codes(under(k)), k).not.toContain("W_FURNITURE_OVERLAP");
  });

  it("a roofed garden piece warns over a table, and the `expect` the page gives answers it", () => {
    const named = ticked(between(row("W_FURNITURE_OVERLAP"), "A roofed garden piece (", ")"));
    expect(named.length).toBeGreaterThan(3);
    // A word the catalogue does not know draws a plain box that overlaps too, so the lint alone proves nothing.
    expect(CANONICAL_FIXTURES).toEqual(expect.arrayContaining(named));
    for (const k of named) {
      const src = under(k);
      expect(codes(src), k).toContain("W_FURNITURE_OVERLAP");
      const marked = src.replace(
        "  furniture table",
        '  expect W_FURNITURE_OVERLAP reason "It stands under the roof"\n  furniture table',
      );
      const d = lint(marked);
      expect(
        d.map((x) => x.code),
        k,
      ).not.toContain("W_EXPECT_UNFULFILLED");
      expect(d.find((x) => x.code === "W_FURNITURE_OVERLAP")?.expectation, k).toBeDefined();
    }
  });

  it("the families of one shape are the catalogue's, and each warns when turned", () => {
    const named = ticked(between(row("W_FOOTPRINT_TRANSPOSED"), "comes in one shape (", ")"));
    expect(named.sort()).toEqual(CANONICAL_FIXTURES.filter((c) => CATALOG[c]?.fixedAspect === true).sort());
    for (const k of named) {
      const { along, depth } = CATALOG[k]!.footprint!;
      const src = plan(`furniture ${k} at (500,500) size ${depth}x${along}`);
      expect(codes(src), k).toContain("W_FOOTPRINT_TRANSPOSED");
    }
    expect(FIXTURE_CATEGORIES).toEqual(expect.arrayContaining(named));
  });
});

suite("docs/analysis.md", () => {
  it("the first example of `expect` raises the warning it marks", () => {
    const src = fence(analysis, 'plan "Meter room" {\n');
    const bare = src.replace(/^ *expect .*\n/m, "");
    expect(bare).not.toBe(src);
    expect(codes(bare)).toEqual(["W_ROOM_TOO_SMALL"]);
    expect(lint(src).map((d) => [d.code, d.expectation !== undefined])).toEqual([["W_ROOM_TOO_SMALL", true]]);
    // The sentence under it: a room that reads as storage has no minimum.
    expect(codes(bare.replaceAll("meters", "store"))).toEqual([]);
    expect(codes(bare.replace("size 1500x2000", "size 1500x2000 uses storage"))).toEqual([]);
  });

  it("every live example's `expect` marks a warning that is raised", () => {
    let seen = 0;
    for (const page of [analysis, reference, furniture, read("docs/whats-new.md")])
      for (const [, src] of page.matchAll(/^```arch\n([^`]*)^```$/gm)) {
        if (!/^\s*expect W_/m.test(src!)) continue;
        seen++;
        const got = lint(src!);
        for (const [, code] of src!.matchAll(/^\s*expect (W_[A-Z_]+)/gm))
          expect(
            got.some((d) => d.code === code && d.expectation !== undefined),
            `${code} in\n${src}`,
          ).toBe(true);
      }
    expect(seen).toBeGreaterThan(0);
  });

  it("a balcony writes no `steps`; a deck does", () => {
    const at = (kind: string): string[] =>
      compile(plan(`outdoor ${kind} at (0,0) size 3000x1200 steps down bottom risers 3 going 280 drop 450`))
        .diagnostics.filter((d) => d.severity === "error")
        .map((d) => d.code ?? "");
    expect(at("balcony")).toContain("E_OUTDOOR_STEPS");
    expect(at("deck")).toEqual([]);
    expect(analysis.replace(/\s+/g, " ")).toContain("A balcony itself cannot write `steps` (`E_OUTDOOR_STEPS`)");
  });

  it("a balcony is ground where it meets the kinds of surface the page names", () => {
    const wayOut = (ground: string): boolean =>
      describe(
        plan(`room id=a at (0,0) size 4000x4000 uses living
  walls from rooms exterior 200 partition 100
  door on a.bottom at center width 900
  outdoor balcony at (500,4100) size 3000x1200
  ${ground}`),
        { facts: ["egress"] },
      ).egress!.exits!.length > 0;
    const under = (kind: string): boolean => wayOut(`outdoor ${kind} at (0,5300) size 4000x2000`);
    const list = between(analysis, "meets a surface a person walks on", "), or");
    const [joins, not] = list.split("; not ").map(ticked);
    expect([...joins!, ...not!, "deck", "balcony"].sort()).toEqual([...OUTDOOR_KINDS].sort());
    for (const k of joins!) expect(under(k), k).toBe(true);
    for (const k of [...not!, "balcony"]) expect(under(k), k).toBe(false);
    // In turn: through another balcony. And any deck is enough on a storey not entered from below.
    expect(wayOut("outdoor balcony at (500,5300) size 3000x1000\n  outdoor sand at (0,6300) size 4000x2000")).toBe(
      true,
    );
    expect(under("deck")).toBe(true);
  });

  it("the walk grid is sized from the box round the rooms", () => {
    const cell = (body: string): number | undefined => describe(plan(body)).circulation?.cellSizeMm;
    const square = (m: number): string =>
      `room id=r at (0,0) size ${m}x${m} uses hall\n  walls from rooms exterior 200 partition 100\n  door on r.bottom at center width 1000`;
    expect(cell(square(50_000))).toBe(100);
    expect(cell(square(51_000))).toBe(Math.ceil(Math.sqrt(51_000 ** 2 / 250_000)));
    // 1100 m² of floor in a box of 3600 m².
    const ring = "(0,0) (60000,0) (60000,10000) (10000,10000) (10000,60000) (0,60000)";
    expect(
      cell(
        `room id=r polygon ${ring} uses hall\n  wall exterior thickness 200 { ${ring} close }\n  door at (5000,60000) width 1000`,
      ),
    ).toBe(120);
  });

  it("`walls[].height` is there when any of the clauses the row names is written", () => {
    const cellText = analysis.split("\n").find((l) => l.startsWith("| `height` | when the plan authors a height |"))!;
    expect(cellText).toContain("no window `sill` or `head` and no `head` on a door or cased opening");
    const height = (opening: string, wall = ""): number | undefined =>
      describe(plan(`wall id=w exterior thickness 200 ${wall} { (0,0) (4000,0) }\n  ${opening}`), { facts: ["walls"] })
        .walls?.[0]?.height;
    expect(height("door at (2000,0) width 900")).toBeUndefined();
    for (const o of [
      "door at (2000,0) width 900 head 2000",
      "opening at (2000,0) width 900 head 2000",
      "window at (2000,0) width 900 head 2000",
      "window at (2000,0) width 900 sill 900",
    ])
      expect(height(o), o).toBe(3000);
    expect(height("door at (2000,0) width 900", "height 2700")).toBe(2700);
  });

  it("symmetry reads the conventional entry side of a lift", () => {
    const group = (body: string): string | undefined =>
      describe(plan(`room id=a at (0,0) size 6000x6000\n  ${body}`), { facts: ["symmetry"] }).symmetry?.layers.full
        ?.group;
    expect(group("elevator id=x at (2200,2200) size 1600x1600")).toBe("D1");
    expect(group("column at (2200,2200) size 1600x1600")).toBe("D4");
    expect(analysis).toContain("a lift's conventional entry side: the bottom edge, or where a `place` carries it");
  });

  it("the table of skip reasons has one row for each reason a rule can give", () => {
    const at = analysis.indexOf("The reasons:\n");
    const table = analysis.slice(at, analysis.indexOf("\nTwo more reasons are reserved", at));
    const rows = [...table.matchAll(/^\| `([a-z-]+)` \|/gm)].map((m) => m[1]!).filter((r) => r !== "reason");
    expect(new Set(rows).size).toBe(rows.length);
    const reserved = ["no-brief", "no-operable-window-data"];
    expect([...rows, ...reserved].sort()).toEqual(Object.keys(SKIP_WHY).sort());
  });
});

suite("docs/language-reference.md", () => {
  it("a label with no clear place of its own stands in the next room, on a leader", () => {
    const src = fence(reference, 'plan "Leader" {\n');
    const r = compile(src, { annotate: true });
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const name = r.scene!.nodes.find((n) => n.prim.t === "text" && n.prim.value === "Bathroom")!;
    expect(name.prim.t === "text" && name.prim.at.x).toBeGreaterThan(600);
    const line = r.scene!.nodes.filter((n) => n.elementId === "a" && n.prim.t === "line");
    expect(line).toHaveLength(1);
    expect(codes(src)).not.toContain("W_ANNOTATION_OVERLAP");
    // A pinned label is never led.
    const pinned = compile(src.replace('"Bathroom"', '"Bathroom" at (300,1500)'), { annotate: true });
    expect(pinned.scene!.nodes.filter((n) => n.elementId === "a" && n.prim.t === "line")).toEqual([]);
  });

  it("`resized`: the drift is between rounded areas, and the band it can fall in either way", () => {
    const resized = (w: number, h: number, dh: number): boolean => {
      const p = (d: number): string => plan(`room id=r at (0,0) size ${w}x${d}`);
      return diffPlans(p(h), p(h + dh)).rooms.some((r) => r.change === "resized");
    };
    let inBand = 0;
    for (let w = 4010; w <= 9500; w += 90)
      for (const dh of [-10, -9, -7, -5, 5, 7, 9, 10]) {
        const mm2 = w * Math.abs(dh);
        if (mm2 < 40_000) expect(resized(w, 5000, dh), `${w} ${dh}`).toBe(false);
        else if (mm2 > 60_000) expect(resized(w, 5000, dh), `${w} ${dh}`).toBe(true);
        else inBand++;
      }
    expect(inBand).toBeGreaterThan(20);
    // The report's pair: 0.045 m² reads as a change and 0.0504 m² does not.
    expect([resized(4500, 5000, 10), resized(7200, 5000, -7)]).toEqual([true, false]);
    expect(reference).toContain("a true drift between 0.04 and 0.06 m²");
  });

  it("the German block leaves no English word of its own table on the sheet", () => {
    const src = fence(reference, 'plan "Haus" {\n  units mm\n  paper A3\n');
    const drawn = compile(src).svg;
    const block = between(src, "sheet text {", "\n  }");
    const keys = new Set([...block.matchAll(/^ *([a-z_]+) "/gm)].map((m) => m[1]!));
    const written = new Set([...block.matchAll(/^ *[a-z_]+ "(.*)"$/gm)].map((m) => m[1]!));
    const left = Object.entries(SHEET_WORDS).filter(
      ([k, w]) => !keys.has(k) && !written.has(w) && texts(drawn).includes(w),
    );
    // The north arrow's letter is the one both languages share.
    expect(left.filter(([k]) => k !== "north")).toEqual([]);
    expect(texts(drawn)).toContain("Raumflächen ohne Wände (* Raumumriss)");
  });

  it("the WoFlV table's footnotes stay English under `sheet text`, as the page says", () => {
    const src = plan(`height 2600
  sheet text { total "SUMME" name "RAUM" }
  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  room id=a at (0,0) size 8000x5000 label "A"
  roof overhang 500 ridge x pitch 40 eaves 1500 ceiling 1300`);
    const t = texts(compile(src, { overlays: ["woflv"] }).svg);
    expect(t).toContain("SUMME");
    expect(t.some((x) => x.startsWith("(u) use not known"))).toBe(true);
    expect(between(reference, "**What it never reaches.**", "\n\n").replace(/\s+/g, " ")).toContain(
      "as do the markers and footnotes of the `woflv` overlay's table",
    );
  });

  it("the list of options that change the SVG names each one that does", () => {
    const named = between(reference, "Every option that changes the SVG is opt-in:", "`noCache` changes no output");
    const options: CompileOptions[] = [
      { width: 500 },
      { theme: { wallStroke: "#123456" } },
      { view: "iso" },
      { annotate: true },
      { accessible: true },
      { drawingOnly: true },
      { overlays: ["circulation"] },
    ];
    const walled = plan(
      'room id=a at (0,0) size 4000x3000\n  room id=b at (4000,0) size 3000x3000\n  walls from rooms exterior 200 partition 100\n  door on a.bottom at center width 900\n  door between a and b at center width 800\n  notes "N"',
    );
    for (const o of options) {
      const key = Object.keys(o)[0]!;
      expect(compile(walled, o).svg, key).not.toBe(compile(walled).svg);
      expect(named, key).toContain(`\`${key}\``);
    }
    expect(compile("plan", { onError: "svg" }).svg).not.toBe(compile("plan").svg);
    for (const key of ["onError", "plugins", "hatches", "themes", "world"]) expect(named).toContain(`\`${key}`);
    expect(compile(walled, { noCache: true }).svg).toBe(compile(walled).svg);
  });

  it("`data-arch-kind` takes the values the page lists", () => {
    const listed = ticked(between(reference, "so the value is currently one of", "Treat this as"));
    const src = plan(`show route ped
  wall id=s exterior thickness 200 { (0,0) (9000,0) (9000,8000) (0,8000) close }
  room id=a at (0,0) size 9000x8000 label "A"
  door on a.bottom at center width 900
  window on a.top at center width 900
  opening on a.left at center width 900
  furniture bed at (500,500) size 1500x2000
  dim (0,0)->(9000,0) offset 900
  column at (4000,4000) size 300x300
  stair at (5000,500) size 1000x3000 dir up
  elevator at (6500,500) size 1500x1500
  escalator at (7500,2500) size 1000x4000 dir up
  void at (2500,500) size 800x800
  outdoor lawn at (0,9000) size 3000x2000
  fence picket { (0,11000) (3000,11000) }
  roof overhang 500 ridge x pitch 40 eaves 2400
  roof_window at (2000,1500) width 800 length 1000
  route ped (-3000,2000) (-400,2000)
  section A (-500,5000)->(9500,5000) look north`);
    const r = compile(src, { annotate: true });
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const stamped = new Set([...r.svg.matchAll(/data-arch-kind="([^"]*)"/g)].map((m) => m[1]!));
    expect([...stamped].sort()).toEqual(listed.filter((k) => k !== "show").sort());
    // No kind of element is left out of both lists.
    expect([...stamped, "wall", "walls"].sort()).toEqual(Object.keys(ELEMENT_KIND_STAGES).sort());
  });

  it("the stage table places each element kind where the compiler does", () => {
    const at = reference.indexOf("| Stage | What it holds | Element kinds |");
    const rows = reference.slice(at, reference.indexOf("\n\n", at)).split("\n").slice(2);
    const said: Record<string, string> = {};
    for (const r of rows) {
      const cells = r.split(" | ");
      for (const k of ticked(cells.at(-1)!)) said[k] = ticked(cells[0]!)[0]!;
    }
    expect(said).toEqual({ ...ELEMENT_KIND_STAGES });
  });
});

suite("sentences that used to say something else", () => {
  const flat = (p: string): string => p.replace(/\s+/g, " ");
  it("names the box where the grid is sized, and the leader of a led label", () => {
    const page = flat(analysis);
    expect(page).toContain("`cell = max(100 mm, ceil(sqrt(boxArea / 250 000)))`");
    expect(page).toContain("`max(100 mm, ceil(sqrt(roomBoxArea / 25 000)))`");
    for (const p of [reference, read("docs/whats-new.md")]) expect(flat(p)).not.toMatch(/no leader line is drawn/i);
  });

  it("counts no shipped examples and no columns by hand", () => {
    const axonometric = flat(read("docs/axonometric.md"));
    expect(axonometric).toContain("`examples/museum.arch` draws its columns in plan and none here");
    expect(axonometric).not.toMatch(/all (?:\w+ )?\w+ shipped examples/);
    // The two bounds are held by test/step-budget.test.ts and test/drawing-budget.test.ts.
    expect(flat(reference)).toContain(
      "Every shipped example spends at most a hundredth of the step limit and is estimated at under a tenth of the drawing limit",
    );
  });
});

suite("the command line", () => {
  it("prints `source_hash` from the commands the two pages name, and `fmt --json` writes nothing", async () => {
    const pages = [read("docs/edit-one-room.md"), read("docs/common-mistakes.md")].map((p) => p.replace(/\s+/g, " "));
    for (const p of pages)
      expect(p).toContain("`source_hash` that `archlang fmt plan.arch --json` prints without writing");
    await withTmpDir(async (dir) => {
      const file = join(dir, "plan.arch");
      const src = plan("room id=a at (0,0) size 4000x3000\n  walls from rooms   exterior 200 partition 100");
      const hash = async (cmd: string): Promise<unknown> => {
        writeFileSync(file, src);
        const r = await runArch([cmd, file, "--json"], { cwd: dir });
        expect(r.status, cmd + r.stderr).toBe(0);
        return JSON.parse(r.stdout).source_hash;
      };
      const value = await hash("fmt");
      expect(readFileSync(file, "utf8")).toBe(src);
      expect(value).toMatch(/^[0-9a-f]{64}$/);
      for (const cmd of ["fix", "repair", "finish"]) expect(await hash(cmd), cmd).toBe(value);
      for (const cmd of ["validate", "lint", "describe", "compile"]) expect(await hash(cmd), cmd).toBeUndefined();
    });
  });

  it("every command that takes `--expected-hash` prints the hash in its own `--json` result", async () => {
    const args: Record<string, string[]> = {
      md: ["p.md", "--in-place"],
      transform: ["p.arch", "--scale", "0.9"],
    };
    const hash = (c: { flags: readonly { flag: string; description: string }[] }): string | undefined =>
      c.flags.find((f) => f.flag === "--expected-hash")?.description;
    const all = buildManifest("0.0.0").commands.filter((c) => hash(c) !== undefined);
    // `edit` cannot run without the hash, so its help names the command that gives it.
    expect(hash(all.find((c) => c.name === "edit")!)).toContain("`archlang fmt <file.arch> --json` gives");
    const taking = all.filter((c) => c.name !== "edit");
    for (const c of taking) expect(hash(c), c.name).toContain("`source_hash` in this command's --json result");
    expect(taking.length).toBeGreaterThan(5);
    await withTmpDir(async (dir) => {
      const src = plan("room id=a at (0,0) size 4000x3000\n  walls from rooms exterior 200 partition 100");
      for (const { name } of taking) {
        writeFileSync(join(dir, "p.arch"), src);
        writeFileSync(join(dir, "p.md"), `# P\n\n\`\`\`arch\n${src}\n\`\`\`\n`);
        const r = await runArch([name, ...(args[name] ?? ["p.arch"]), "--json"], { cwd: dir });
        expect(JSON.parse(r.stdout).source_hash, name).toMatch(/^[0-9a-f]{64}$/);
      }
    });
  });

  it("the help of `validate --intent` names every kind of miss that exits 2", async () => {
    const flag = buildManifest("0.0.0")
      .commands.find((c) => c.name === "validate")!
      .flags.find((f) => f.flag === "--intent")!;
    const source = "the brief";
    const bed = (facts: object): object => ({ roomsInclude: [{ concept: "bedroom", ...facts }] });
    const miss: [string, string, object][] = [
      ["room count", "E_INTENT_ROOM_COUNT", { rooms: 4 }],
      ["existence", "E_INTENT_ROOM_MISSING", { roomsInclude: [{ concept: "garage" }] }],
      ["area", "E_INTENT_ROOM_AREA", bed({ areaM2: { min: 50, source } })],
      ["dimensions", "E_INTENT_ROOM_DIMENSION", { roomDimensions: [{ room: "a", widthMm: { min: 9000, source } }] }],
      ["total or gross area", "E_INTENT_TOTAL_AREA", { totalAreaM2: { min: 90, source } }],
      ["total or gross area", "E_INTENT_GROSS_AREA", { grossInternalAreaM2: { min: 90, source } }],
      ["fixture counts", "E_INTENT_FIXTURE_COUNT", bed({ fixtures: [{ category: "bed", min: 2 }] })],
      ["windows", "E_INTENT_NO_WINDOW", bed({ windows: { min: 1 } })],
      ["cannot be measured", "E_INTENT_UNMEASURED", { roomDimensions: [{ room: "z", widthMm: { min: 1, source } }] }],
    ];
    await withTmpDir(async (dir) => {
      writeFileSync(
        join(dir, "p.arch"),
        plan('room id=a at (0,0) size 4000x3000 label "Bedroom"\n  walls from rooms exterior 200 partition 100'),
      );
      for (const [words, code, brief] of miss) {
        writeFileSync(join(dir, "b.json"), JSON.stringify(brief));
        const r = await runArch(["validate", "p.arch", "--intent", "b.json", "--json"], { cwd: dir });
        expect(r.status, `${code} ${r.stderr}`).toBe(2);
        expect(r.stdout, code).toContain(`"${code}"`);
        expect(flag.description, code).toContain(words);
      }
    });
  });

  it("an import path is relative to its file, and a leading `/` is ignored", async () => {
    expect(ERROR_CATALOG.E_IMPORT_OUTSIDE_ROOT!.cause).toContain("A leading `/` is ignored");
    await withTmpDir(async (dir) => {
      mkdirSync(join(dir, "plans", "lib"), { recursive: true });
      writeFileSync(
        join(dir, "plans", "lib", "x.arch"),
        'plan "X" {\n  component a() { column at (0,0) size 300x300 }\n}',
      );
      for (const spec of ["lib/x.arch", "/lib/x.arch"]) {
        writeFileSync(join(dir, "plans", "p.arch"), plan(`import "${spec}": a\n  a()`));
        const r = await runArch(["compile", "plans/p.arch", "-o", "-"], { cwd: dir });
        expect(r.status, spec + r.stderr).toBe(0);
      }
    });
  });
});
