/** RM9.660: keep the source, instance, name and clause of a report through its consumers. */
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { compile, type Diagnostic, impact, makeVirtualWorld, toDxf, toPdf } from "../src/index.js";
import { closest, type Env, indelDistance, MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { runArch } from "./helpers/cli.js";

const plan = (body: string) => `plan "T" {\n${body}\n}\n`;
const tiny = "column at (0,0) size 1x1";
const ratio = `1${"0".repeat(308)}:1`;
const sheet = (body = tiny) => plan(`paper A4\nscale ${ratio}\n${body}`);

describe("PDF page coordinates", () => {
  it("reports an unrepresentable scale before constructing a document, leaving SVG and DXF available", async () => {
    const { errors, scene, svg } = compile(sheet());
    expect(errors).toEqual([]);
    expect(svg).toContain('width="1e+308mm"');
    expect(toDxf(scene!)).not.toMatch(/NaN|Infinity/);
    const reports: Diagnostic[] = [];
    const bytes = await toPdf(scene!, { onDiagnostic: (d) => reports.push(d) });
    expect(reports).toMatchObject([
      { severity: "error", code: "E_OUT_OF_RANGE", message: expect.stringContaining("PDF") },
    ]);
    expect(bytes).toHaveLength(0);
  });

  it("refuses a finite scale whose page height alone exceeds the PDF number range", async () => {
    const src = sheet("column at (0,0) size 1x100").replace(ratio, `1${"0".repeat(19)}:1`);
    const reports: Diagnostic[] = [];
    const scene = compile(src).scene!;
    expect(scene.height).toBe(100);
    const bytes = await toPdf(scene, { onDiagnostic: (d) => reports.push(d) });
    expect(bytes).toHaveLength(0);
    expect(reports.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
  });

  it.each([tiny, `level 1 { ${tiny} } level 2 { ${tiny} }`])(
    "refuses %s as a source error without writing",
    async (body) => {
      const cwd = mkdtempSync(join(tmpdir(), "arch-pdf-scale-"));
      const input = sheet(body);
      const out = await runArch(["compile", "-", "-f", "pdf", "-o", "page.pdf", "--json"], { input, cwd });
      expect(out.status).toBe(2);
      const report = JSON.parse(out.stdout);
      expect(report).toMatchObject({ ok: false, error_kind: "source" });
      const errors = report.diagnostics.filter((d: Diagnostic) => d.severity === "error");
      expect(errors).toMatchObject([{ code: "E_OUT_OF_RANGE", line: 3, col: 1 }]);
      expect(input.slice(...errors[0].span)).toBe(`scale ${ratio}`);
      expect(readdirSync(cwd)).toEqual([]);
    },
  );
});

const entry = plan('import "lib.arch": Bay\nplace Bay() as k at (0,0)');
const moduleOf = (body: string) => plan(`\n\ncomponent Bay() {\n  ${body}\n}`);
const wall = (scale: string) => `wall id=w exterior thickness 200 material brick scale ${scale} { (0,0) (3000,0) }`;

describe("file and placement", () => {
  it("stamps each placed hatch range error at its own call site on the upper storey", () => {
    const src = plan(`import "lib.arch": Bay
level 1 { ${tiny} }
level 2 {
  place Bay() as one at (0,0) rotate 90
  place Bay() as two at (8000,0) mirror x
}`);
    const draw = (scale: string) => compile(src, { world: makeVirtualWorld({ "lib.arch": moduleOf(wall(scale)) }) });
    const { diagnostics } = draw("1000000 / 2");
    expect(diagnostics).toMatchObject(
      ["one", "two"].map((instance) => ({
        code: "E_OUT_OF_RANGE",
        file: "lib.arch",
        level: 2,
        instance,
        component: "Bay",
      })),
    );
    expect(
      diagnostics.map((d) => {
        const at = d.relatedSpans![0]!.span;
        return src.slice(at.start, at.end);
      }),
    ).toEqual(["place Bay() as one at (0,0) rotate 90", "place Bay() as two at (8000,0) mirror x"]);
    expect(draw("1").diagnostics).toEqual([]);
    expect(draw("0.00000001").diagnostics).toEqual([]);
  });

  it("builds at most one line table per module, preserving both legacy lists in report order", () => {
    const files: Record<string, string> = {};
    const imports = Array.from({ length: 10 }, (_, i) => {
      files[`m${i}.arch`] = moduleOf("let n = missing\n  " + wall("0")).replace("Bay", `Bay${i}`);
      return `import "m${i}.arch": Bay${i}`;
    });
    const order = [...imports.keys(), ...imports.keys()];
    const places = order.map((i, j) => `place Bay${i}() as bay${j} at (0,${j * 500})`);
    const src = plan([...imports, ...places].join("\n"));
    const world = makeVirtualWorld(files);
    // Each table takes two scans, one to count newlines and one to fill the table.
    const scans = new Map(Object.values(files).map((text) => [text, 0]));
    const indexOf = String.prototype.indexOf;
    const spy = vi.spyOn(String.prototype, "indexOf").mockImplementation(function (this: string, search, start) {
      if (search === "\n" && start === undefined && scans.has(this)) scans.set(this, scans.get(this)! + 1);
      return indexOf.call(this, search, start);
    });
    const run = () => {
      try {
        return compile(src, { world, noCache: true });
      } finally {
        spy.mockRestore();
      }
    };
    const { errors, warnings } = run();
    const positions = (line: number, col: number) => order.map((i) => ({ file: `m${i}.arch`, line, col }));
    expect(errors).toMatchObject(positions(5, 11));
    expect(warnings).toMatchObject(positions(6, 3));
    expect([...scans.values()]).toEqual(imports.map(() => 2));
  });

  it("never uses entry offsets for an unavailable module", () => {
    const column = BUILTIN_REGISTRY.byKind.get("column")!;
    const result = compile(plan(tiny), {
      plugins: [
        {
          ...column,
          resolve(node, ctx) {
            ctx.diag({
              severity: "error",
              code: "E_UNKNOWN_REF",
              message: "lost",
              file: "missing.arch",
              span: { start: 13, end: 17 },
            });
            return column.resolve(node, ctx);
          },
        },
      ],
    });
    expect(result.errors).toEqual([{ message: "lost", file: "missing.arch" }]);
  });

  it("keeps interpolation positions in the module and suggests the operand type", () => {
    for (const [expr, name, col] of [
      ["2 + widt", "width", 21],
      ["true && flg", "flag", 25],
      ["lst[0]", "list", 17],
    ] as const) {
      const lib =
        '\ufeffplan "书房" {\r\ncomponent Bay() {\r\n  let width = 100\n  let list = [5]\n  let flag = true\n' +
        `  let value = "{${expr}}"\n  ${tiny}\n}\n}`;
      const read = (s: string) => compile(entry, { world: makeVirtualWorld({ "lib.arch": s }) });
      const r = read(lib);
      expect(r.errors).toMatchObject([{ file: "lib.arch", line: 6, col }]);
      expect(r.diagnostics).toMatchObject([{ code: "E_UNKNOWN_REF", hints: [`did you mean "${name}"?`] }]);
      const { start, end } = r.diagnostics[0]!.span!;
      expect(read(lib.slice(0, start) + name + lib.slice(end)).diagnostics).toEqual([]);
    }
  });

  it("uses the linked source once for both legacy lists and leaves entry positions alone", () => {
    const lib = moduleOf("let n = missing\n  " + wall("0"));
    let reads = 0;
    const world = { read: () => (++reads === 1 ? lib : null) };
    const r = compile(entry, { world, noCache: true });
    expect(r.errors).toMatchObject([{ file: "lib.arch", line: 5, col: 11 }]);
    expect(r.warnings).toMatchObject([{ file: "lib.arch", line: 6, col: 3 }]);
    expect(reads).toBe(1);
    const local = compile(plan("let n = missing"));
    expect(local.errors).toEqual([{ message: 'Unknown name "missing"', line: 2, col: 9 }]);
    expect(local.warnings).toEqual([{ message: expect.any(String) }]);
  });
});

describe("value references", () => {
  it.each([
    ["if flag", "true"],
    ["while flag", "false"],
    ["for n in flag", "[1, 2]"],
  ])("only suggests an operand that %s can use", (statement, value) => {
    const src = (extra: string) => plan(`let flags = 5\n${extra}\n${statement} { ${tiny} }\n${tiny}`);
    const errors = (s: string) => compile(s).diagnostics.filter((d) => d.severity === "error");
    const alone = errors(src(""));
    expect(alone.map((d) => [d.code, d.hints])).toEqual([["E_UNKNOWN_REF", undefined]]);
    const input = src(`let flagOK = ${value}`);
    const report = errors(input);
    expect(report).toMatchObject([{ code: "E_UNKNOWN_REF", hints: ['did you mean "flagOK"?'] }]);
    const { start, end } = report[0]!.span!;
    expect(errors(input.slice(0, start) + "flagOK" + input.slice(end))).toEqual([]);
  });

  it.each([
    "let g = doubl\nroom at (0,0) size g(1500) x 2000",
    "let ap(f,n) = f(n)\nroom at (0,0) size ap(doubl, 1500) x 2000",
  ])("keeps a function usable as a value in %s", (body) => {
    const src = plan(`let double(n) = n * 2\n${body}`);
    expect(compile(src).diagnostics).toMatchObject([{ code: "E_UNKNOWN_REF", hints: ['did you mean "double"?'] }]);
    expect(compile(plan(`let double(n) = n * 2\n${body.replace("doubl", "double")}`)).errors).toEqual([]);
  });

  it("skips user functions and built-ins when suggesting an assignment target", () => {
    for (const [decl, name] of [
      ["let double(n) = n * 2", "doubl"],
      ["", "rodnd"],
    ] as const) {
      const src = (extra: string) => plan(`${decl}\n${extra}\n${name} = 5\n${tiny}`);
      const errors = (s: string) => compile(s).diagnostics.filter((d) => d.severity === "error");
      expect(errors(src("")).map((d) => [d.code, d.hints])).toEqual([["E_ASSIGN_UNDEF", undefined]]);
      const target = name + "OK";
      const input = src(`let ${target} = 3`);
      expect(errors(input)).toMatchObject([{ code: "E_ASSIGN_UNDEF", hints: [`did you mean "${target}"?`] }]);
      expect(errors(input.replace(`${name} = 5`, `${target} = 5`))).toEqual([]);
    }
  });

  it("charges skipped functions and keeps each spelling rule's substitution cost", () => {
    const env: Env = new Map();
    env.set("wind", { t: "builtin", name: "wind" });
    env.set("width", { t: "num", v: 10 });
    const search = () => closest("widt", env, "num");
    const cells = 5 * (5 + 6);
    expect(withStepMeter(MAX_EVAL_STEPS - cells, search)).toEqual({ used: MAX_EVAL_STEPS, value: "width" });
    expect(withStepMeter(MAX_EVAL_STEPS - cells + 1, search)).toHaveProperty("signal");
    // Both changes are substitutions. The indel rule needs two deletions and two insertions.
    expect(closest("ab", ["xy"])).toBe("xy");
    expect(indelDistance("ab", "xy")).toBe(4);
    expect(indelDistance("width", "widht")).toBe(2);
  });

  it.each([
    ["room at (0,0) size rodnd x 1000", ""],
    [`component Bay() { ${tiny} }\nplace Bay() as bay at (rodnd,0)`, ""],
    ["strip right at (0,0) gap 0 height 3000 { room id=a size rodnd }", ""],
    ["room id=a at (0,0) size 3000x4000\nkeep fixed a.left at rodnd", ""],
    ["wall exterior thickness Widt { (0,0) (3000,0) }", "let Width(n) = n * 1000"],
  ])("never offers a function as a bare length in %s", (body, binding) => {
    const { diagnostics } = compile(plan(binding + "\n" + body));
    const errors = diagnostics.filter((d) => d.severity === "error");
    expect(errors.map((d) => [d.code, d.hints])).toEqual([["E_UNKNOWN_REF", undefined]]);
  });

  it("skips non-numeric and failed bindings in a room size", () => {
    for (const value of ['"room"', "true", "[3]", "missing"]) {
      const src = plan(`let width = ${value}\nroom at (0,0) size widt x 1000`);
      const fault = compile(src).diagnostics.find((d) => d.message.includes('"widt"'));
      expect(fault?.code).toBe("E_UNKNOWN_REF");
      expect(fault!.hints).toBeUndefined();
    }
  });

  it("offers a usable value even when a function is closer", () => {
    for (const width of [2000, 3000]) {
      const src = plan(`let Width(n) = n\nfor Widths in [${width}] { room at (0,0) size Widt x 1000 }`);
      const d = compile(src).diagnostics[0]!;
      expect(d.hints).toEqual(['did you mean "Widths"?']);
      const name = d.hints![0]!.split('"')[1]!;
      expect(compile(src.slice(0, d.span!.start) + name + src.slice(d.span!.end)).diagnostics).toEqual([]);
    }
  });
});

describe("impact of grid-snapped walls from rooms", () => {
  const pair = (exterior: number, partition: number) =>
    plan(`grid 100
room id=a at (0,0) size 5100x4100 label ""
room id=b right-of a size 3100x4100 label "书房"
walls from rooms exterior ${exterior} partition ${partition}`);

  it("tells a healed exterior from a new partition snap on the same statement", () => {
    const before = pair(220, 100);
    const after = pair(200, 120);
    const r = impact(before, after);
    expect(r.ok).toBe(true);
    const snaps = (ds: typeof r.diagnostics.broke) => ds.filter((d) => d.code === "W_GRID_SNAPPED");
    expect(snaps(r.diagnostics.healed)).toMatchObject([{ clause: "exterior" }]);
    expect(snaps(r.diagnostics.broke)).toMatchObject([{ clause: "partition" }]);
    expect(compile(pair(200, 100)).diagnostics).toEqual([]);
    const same = impact(before, pair(230, 100));
    expect(snaps(same.diagnostics.broke)).toEqual([]);
    expect(snaps(same.diagnostics.healed)).toEqual([]);
  });
});
