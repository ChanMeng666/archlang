/** Multi-file diagnostics point to the statement in its own source (RM9.740). */
import { existsSync, linkSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import * as core from "../src/index.js";
import { diffReport } from "../src/diff-report.js";
import { withTmpDir } from "./helpers/tmp.js";
import { applyFixes, compile, type Diagnostic, format, lint, makeVirtualWorld } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

const plan = (body: string) => `plan "P" {\n${body}\n}\n`;
const place = "place c() as u at (0,0)";
const first = "room id=r at (0,0) size 2000x3000";

function checkSite(code: string, statement: string, body: string, whole = false) {
  const component = `component c() {\n${body}\n}`;
  const module = plan(whole ? body : component);
  const main = plan(`import "a.arch"${whole ? " as c" : ": c"}\n${place}`);
  const inline = plan(`${component}\n${place}`);
  for (const file of [undefined, "a.arch"]) {
    const source = file ? module : inline;
    const start = source.indexOf(statement);
    expect(start).toBeGreaterThan(0);
    const result = file ? compile(main, { world: makeVirtualWorld({ [file]: module }) }) : compile(inline);
    const hits = result.diagnostics.filter((d) => d.code === code);
    expect(hits.map((d) => [d.file, d.span])).toEqual([[file, { start, end: start + statement.length }]]);
  }
}

it("D1 names the file of the duplicate declaration", () => {
  const second = "room id=r at (3000,0) size 1000x2000";
  checkSite("E_DUP_ID", second, `${first}\n${second}`);
});

it("D2 names the file of the second overlapping room", () => {
  const second = "room id=t at (0,0) size 1000x2000";
  checkSite("W_ROOM_OVERLAP", second, `${first}\n${second}`);
});

it("D3 names the file of furniture referencing an unknown room", () => {
  const bed = "furniture bed at (0,0) in r";
  checkSite("E_FURN_ROOM", bed, `\n${bed}`, true);
});

it.each([
  ["E_ROOM_CLEAR_EDGE", "", "faces top partition"],
  ["E_ROOM_CLEAR", " { except a }", "3000x3000"],
])("%s points into the room even when another file derives its walls", (code, except, clause) => {
  const room = "room id=a at (0,0) clear 3000x3000 faces top partition";
  const walls = `walls from rooms exterior 200 partition 100${except}`;
  const call = 'import "a.arch" as c\nc()';
  for (const [main, body, file] of [
    [plan(`${room}\n${walls}`), "", undefined],
    [plan(`${call}\n${walls}`), plan(room), "a.arch"],
    [plan(`${room}\n${call}`), plan(walls), undefined],
  ] as const) {
    const world = makeVirtualWorld({ "a.arch": body });
    const hits = compile(main, { world }).diagnostics.filter((d) => d.code === code);
    expect(hits.map((d) => d.file)).toEqual([file]);
    const { start, end } = hits[0]!.span!;
    expect((file ? body : main).slice(start, end)).toBe(clause);
  }
});

it("D5 keeps each storey when a foreign token falls inside the root keep offsets", () => {
  const keep = "keep stacked r on levels 1 2";
  const levels = [1, 2]
    .map((n) => `level ${n} { room id=r at (0,0) size 3000x2000\nplace c() as u at (4500,0) }`)
    .join("\n");
  const room = "room at (0,0) size bad x 3000";
  for (const body of [undefined, room, `# padding\n${room}`]) {
    const file = body ? "a.arch" : undefined;
    const decl = body ? 'import "a.arch" as c' : `component c() {\n${room}\n}`;
    const main = plan(`${keep}\n${decl}\n${levels}`);
    const world = makeVirtualWorld({ "a.arch": plan(body ?? "") });
    const start = (body ? plan(body) : main).indexOf("bad");
    const hits = compile(main, { world }).diagnostics.filter((d) => d.code === "E_UNKNOWN_REF");
    expect(hits.map((d) => [d.level, d.file, d.span])).toEqual([
      [1, file, { start, end: start + 3 }],
      [2, file, { start, end: start + 3 }],
    ]);
  }
});

it("a derived opening keeps its clause's file through placement", () => {
  const clause = "open between a and b width 2700";
  const body = [
    "room id=a at (0,0) size 3000x3000",
    "room id=b right-of a size 3000x3000",
    `walls from rooms exterior 200 partition 100 { ${clause} }`,
  ].join("\n");
  const world = makeVirtualWorld({ "a.arch": plan(body) });
  for (const file of [undefined, "a.arch"]) {
    const decl = file ? 'import "a.arch" as c' : `component c() {\n${body}\n}`;
    const main = plan(`${decl}\n${place}`);
    const hits = lint(main, { world }).filter((d) => d.code === "W_OPENING_AT_JUNCTION");
    expect(hits.map((d) => d.file)).toEqual([file]);
    const { start, end } = hits[0]!.span!;
    expect((file ? plan(body) : main).slice(start, end)).toBe(clause);
  }
});

it("L1 bumps the two outer dimensions across modules, independent of padding and formatting", () => {
  const middle = "dim (1000,0)->(3500,0) offset 500";
  const comment = `# ${"0123456789".repeat(8)}\n`;
  const left = "dim (0,0)->(2000,0) offset 500";
  const right = "dim (2500,0)->(4500,0) offset 500";
  const tail = `\nplace mid() as u at (0,0)\n${left}\n${right}`;
  const main = plan('import "a.arch" as mid' + tail);
  const mod = plan(comment + middle);
  for (const [src, body] of [
    [plan(`component mid() {\n${comment}${middle}\n}${tail}`), ""],
    [main, mod],
    [main, plan(middle)],
    [format(main), format(mod)],
  ] as const) {
    const world = makeVirtualWorld({ "a.arch": body });
    const overlaps = (s: string) => lint(s, { world }).filter((d) => d.code === "W_DIM_OVERLAP");
    const hits = overlaps(src);
    expect(hits.map((d) => d.file)).toEqual([undefined, undefined]);
    const compact = (s: string) => s.replaceAll(" ", "");
    expect(hits.map((d) => compact(src.slice(d.span!.start, d.span!.end)))).toEqual([compact(left), compact(right)]);
    const fixes = hits.flatMap((d) => d.fixes ?? []);
    expect(fixes.map((f) => f.edits[0]!.newText)).toEqual(["offset 698", "offset 698"]);
    const patched = applyFixes(src, fixes);
    expect(patched.applied).toHaveLength(2);
    expect(compile(patched.output, { world }).errors).toEqual([]);
    expect(overlaps(patched.output)).toEqual([]);
  }
});

it("L1 uses expansion across files and written order within a single file", () => {
  const line = "dim (0,0)->(2000,0) offset 500";
  const call = "place mid() as u at (0,0)";
  const world = makeVirtualWorld({ "a.arch": plan(line) });
  const split = plan(`import "a.arch" as mid\n${line}\n${call}`);
  const inline = plan(`component mid() { ${line} }\n${line}\n${call}`);
  const targets = (s: string) => lint(s, { world }).filter((d) => d.code === "W_DIM_OVERLAP");
  expect(targets(split).map((d) => [d.file, d.fixes?.[0]?.file])).toEqual([["a.arch", "a.arch"]]);
  expect(targets(inline).map((d) => [d.file, d.span?.start])).toEqual([[undefined, inline.lastIndexOf(line)]]);
});

it("L2 distinguishes equal offsets across files and rechecks the pasted clearance hint", () => {
  const fridge = "furniture id=x fridge at (0,0) size 500x500";
  const box = "furniture id=y box at (0,1000) size 500x800";
  const both = plan('import "a.arch" as aa\nimport "b.arch" as bb\naa()\nbb()');
  const hint = 'Or shrink "box" by 50 mm (`at (0,1050) size 500x750`) on the axis facing "fridge".';
  const clearance = (src: string, body: string) => {
    const world = makeVirtualWorld({ "a.arch": plan(fridge), "b.arch": plan(body) });
    expect(compile(src, { world }).errors).toEqual([]);
    return lint(src, { world }).filter((d) => d.code === "W_FURN_CLEARANCE");
  };
  for (const [src, body] of [
    [plan(`${fridge}\n${box}`), ""],
    [both, box],
    [both, "\n" + box],
  ] as const) {
    const hits = clearance(src, body);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.hints).toHaveLength(4);
    expect(hits[0]!.hints).toContain(hint);
  }
  expect(clearance(both, box.replace("at (0,1000) size 500x800", hint.split("`")[1]!))).toEqual([]);
  const loop = "for i in [0, 3000] { furniture box at (i,1000) size 500x800 }";
  const shared = clearance(both, loop);
  expect(shared).toHaveLength(1);
  expect(shared[0]!.hints?.join(" ")).not.toContain("at (0,1050)");
});

it("D4 stops on the import back to the CLI entry, without importing its own component", () =>
  withTmpDir(async (dir) => {
    const cell = "component cell() {}";
    const main = plan(`import "a.arch": *\n${cell}`);
    const back = plan('\n  import "main.arch": *');
    writeFileSync(join(dir, "main.arch"), main);
    writeFileSync(join(dir, "a.arch"), back);
    for (const verb of ["compile", "describe", "lint", "finish"]) {
      const args = [verb, "./main.arch", "--json", ...(verb === "finish" ? ["--dry-run"] : [])];
      const { status, stdout } = await runArch(args, { cwd: dir });
      expect(status, verb).toBe(2);
      const { diagnostics } = JSON.parse(stdout);
      expect(
        diagnostics.filter((d: Diagnostic) => d.severity === "error"),
        verb,
      ).toEqual([
        expect.objectContaining({
          code: "E_IMPORT_CYCLE",
          message: 'Cyclic import of module "main.arch"',
          file: "a.arch",
          span: [14, 35],
        }),
      ]);
    }

    // No path means no assumed identity, even when a readable file has the same bytes.
    const world = makeVirtualWorld({ "main.arch": main, "a.arch": back });
    const errors = compile(main, { world }).diagnostics.filter((d) => d.severity === "error");
    expect(errors.map((d) => [d.code, d.file])).toEqual([
      ["E_IMPORT_CYCLE", "main.arch"],
      ["E_IMPORT_CONFLICT", undefined],
    ]);
    expect(compile(plan(cell)).errors).toEqual([]);
  }));

it("D4 detects a direct self-import before reading the entry as a module", () => {
  const main = plan('import "./main.arch": *\ncomponent cell() {}');
  const world = { entry: "main.arch", read: () => null };
  const errors = compile(main, { world }).diagnostics.filter((d) => d.severity === "error");
  expect(errors.map((d) => [d.code, d.file, d.span])).toEqual([["E_IMPORT_CYCLE", undefined, { start: 11, end: 34 }]]);
});

it("redrawing a stair cannot exchange side-entry warnings between two files at the same offset", () => {
  const x = "opening id=x at (500,2650) width 600 wall w";
  const y = "opening id=y at (500,5000) width 600 wall w";
  const wall = "wall id=w partition thickness 100 { (500,0) (500,7000) }";
  const run = "at (1000,2000) size 1000x2300";
  const safe = "at (1000,800) size 1000x3500";
  for (const pad of [undefined, "", "\n"]) {
    const body = pad === undefined ? `${x}\n${y}` : 'import "a.arch" as aa\nimport "b.arch" as bb\naa()\nbb()';
    const world = makeVirtualWorld({ "a.arch": plan(x), "b.arch": plan((pad ?? "") + y) });
    const src = plan(`height 3000\n${wall}\n${body}\nstair id=s ${run} dir up`);
    const warnings = (s: string) => {
      expect(compile(s, { world }).errors).toEqual([]);
      return lint(s, { world }).filter((d) => d.code === "W_STAIR_SIDE_ENTRY" || d.code === "W_STAIR_TOO_STEEP");
    };
    const before = warnings(src);
    expect(before.map((d) => d.code)).toEqual(["W_STAIR_SIDE_ENTRY", "W_STAIR_TOO_STEEP"]);
    expect(before[1]!.hints![0]).toContain(`to \`${safe}\``);
    const after = warnings(src.replace(run, safe));
    expect(after.map((d) => [d.code, d.file])).toEqual([
      ["W_STAIR_SIDE_ENTRY", pad === undefined ? undefined : "a.arch"],
    ]);
    if (pad !== undefined) {
      const unsafe = warnings(src.replace("1000x2300", "1000x3500"));
      expect(unsafe.map((d) => d.file)).toEqual(["b.arch"]);
    }
  }
});

it("fix counts the entry's while once when an imported loop has the same span", () =>
  withTmpDir(async (dir) => {
    const call = 'import "a.arch": *\n';
    const loop = "  let i = 0\n  while i < 4 {\n    column at (i * 300, 0) size 100x100\n    i = i + 1\n  }";
    const main = plan(call + loop);
    const body = plan(" ".repeat(call.length - 1) + "\n" + loop);
    const world = makeVirtualWorld({ "a.arch": body });
    const ds = compile(main, { world }).diagnostics.filter((d) => d.code === "W_WHILE_DEPRECATED");
    expect(ds.map((d) => d.file)).toEqual([undefined, "a.arch"]);
    expect(ds[0]!.span).toEqual(ds[1]!.span);
    writeFileSync(join(dir, "a.arch"), body);
    for (const source of [plan(loop), main]) {
      writeFileSync(join(dir, "main.arch"), source);
      const { status, stdout } = await runArch(["fix", "main.arch", "--dry-run", "--json"], { cwd: dir });
      expect(status).toBe(0);
      const result = JSON.parse(stdout);
      expect(result.diff).toContain("for i in 0..4");
      expect(result.applied).toEqual([expect.objectContaining({ code: "W_WHILE_DEPRECATED" })]);
    }
  }));

it("D4 diagnoses a return through a sibling directory at the closing import", () =>
  withTmpDir(async (dir) => {
    mkdirSync(join(dir, "plans"));
    mkdirSync(join(dir, "lib"));
    const main = 'plan "P" { import "../lib/a.arch": *\ncomponent cell() {} }';
    const stmt = 'import "../plans/main.arch": *';
    const back = 'plan "A" { ' + stmt + " }";
    writeFileSync(join(dir, "plans", "main.arch"), main);
    writeFileSync(join(dir, "lib", "a.arch"), back);
    const { status, stdout } = await runArch(["compile", "plans/main.arch", "--json"], { cwd: dir });
    expect(status).toBe(2);
    const errors = JSON.parse(stdout).diagnostics.filter((d: Diagnostic) => d.severity === "error");
    expect(errors.map((d: Diagnostic) => [d.code, d.file, d.span])).toEqual([
      ["E_IMPORT_CYCLE", "../lib/a.arch", [11, 11 + stmt.length]],
    ]);
  }));

it("D4 recognizes another spelling of the entry without folding distinct files", () =>
  withTmpDir(async (dir) => {
    const file = join(dir, "main.arch");
    const alias = join(dir, "Main.arch");
    writeFileSync(file, plan('import "Main.arch": *\ncomponent cell() {}'));
    // A case-sensitive disk needs an explicit second name for the same file.
    if (!existsSync(alias)) linkSync(file, alias);
    const run = () => runArch(["compile", "main.arch", "--json"], { cwd: dir });
    const { stdout } = await run();
    const failures = JSON.parse(stdout).diagnostics.filter((d: Diagnostic) => d.severity === "error");
    expect(failures.map((d: Diagnostic) => d.code)).toEqual(["E_IMPORT_CYCLE"]);
    mkdirSync(join(dir, "other"));
    writeFileSync(join(dir, "other", "main.arch"), plan("component cell() {}"));
    writeFileSync(file, plan('import "other/main.arch": cell\ncell()'));
    expect((await run()).status).toBe(0);
  }));

it.each(["entry", "isEntry"])("diff preserves %s when recording both worlds", (kind) => {
  const reads: string[] = [];
  const world = {
    ...(kind === "entry" ? { entry: "main.arch" } : { isEntry: (path: string) => path === "main.arch" }),
    read(path: string) {
      reads.push(path);
      return plan("component cell() {}");
    },
  };
  const src = plan('import "main.arch": *');
  const result = diffReport(src, src, { world });
  expect(reads).toEqual([]);
  expect(result.ok).toBe(false);
});

it("L1 leaves one inner tier when three colliding dimensions interleave two files", () => {
  const m = "dim (0,0)->(2000,0) offset 500";
  const l = "dim (100,0)->(2100,0) offset 500";
  const x = "dim (200,0)->(2200,0) offset 500";
  const main = plan(
    [
      'import "x.arch" as cross',
      "component mid() { " + m + " }",
      l,
      "place cross() as a at (0,0)",
      "place mid() as b at (0,0)",
    ].join("\n"),
  );
  const world = makeVirtualWorld({ "x.arch": plan(x) });
  expect(compile(main, { world }).errors).toEqual([]);
  const hits = lint(main, { world }).filter((d) => d.code === "W_DIM_OVERLAP");
  const statements = hits.map((d) => (d.file ? plan(x) : main).slice(d.span!.start, d.span!.end));
  expect(statements.sort()).toEqual([l, x]);
});

it("repair names the moved piece when only the output filename changes", () =>
  withTmpDir(async (dir) => {
    const original = plan(
      [
        "room id=main at (0,0) size 6000x4000",
        "furniture desk id=desk at (2000,1200) size 1000x1400",
        "furniture table id=bench at (2600,1500) size 600x600",
      ].join("\n"),
    );
    const proposed = core.repair(original);
    expect(proposed.changes.map((c) => c.id)).toEqual(["bench"]);
    // Supply a real move made without the facing constraint to exercise the CLI's final check.
    const addChair = (s: string) =>
      s.replaceAll("}", "furniture chair id=reader at (2600,3000) size 400x400 facing bench\n}");
    writeFileSync(join(dir, "in.arch"), addChair(original));
    const spy = vi.spyOn(core, "repair").mockReturnValueOnce({ ...proposed, source: addChair(proposed.source) });
    try {
      const r = await runArch(["repair", "in.arch", "-o", "out.arch"], { cwd: dir });
      expect(r.status).toBe(2);
      expect(r.stderr).toContain("moving bench would produce E_FACING_MISS");
      expect(existsSync(join(dir, "out.arch"))).toBe(false);
    } finally {
      spy.mockRestore();
    }

    // With no furniture move it is the destination itself that creates the cycle.
    writeFileSync(join(dir, "in.arch"), plan('import "out.arch": *'));
    writeFileSync(join(dir, "out.arch"), plan("component cell() {}"));
    const unchanged = await runArch(["repair", "in.arch", "-o", "out.arch"], { cwd: dir });
    expect(unchanged.status).toBe(2);
    expect(unchanged.stderr).toContain("writing at the destination would produce E_IMPORT_CYCLE");
  }));
