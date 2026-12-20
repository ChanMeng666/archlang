/** Strict desk author and receiver against the built package's public declarations. */
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";
import { withTmpDir } from "./helpers/tmp.js";

const example = "tools/extend-without-fork/strict";

// Keep each pair one edit apart, with the full working author as the control.
// For the bounds mistake, retain the original expression point in both variants.
function authors(dir: string) {
  const source = readFileSync(join(example, "author/desk.mts"), "utf8");
  const expression = source
    .replace("type Geometry = {", "type Geometry = { rawAt: ExprPoint;")
    .replace("points, w, h };", "points, w, h, rawAt: node.at };");
  const cases = [
    ["typo", source, "node.wide", "node.wdie"],
    ["kind", source, 'kind: "deskpad", id: ctx.id', 'kind: "tabletop", id: ctx.id'],
    ["expression", expression, "bounds: (e) => e.points", "bounds: (e) => [e.rawAt, ...e.points.slice(1)]"],
    ["cost", source, "drawCost: () => 1,", ""],
  ] as const;
  const direct = join(dir, "direct.mts");
  copyFileSync(join(example, "direct.mts"), direct);
  const files = [direct];
  function add(name: string, text: string) {
    const file = join(dir, name + ".mts");
    writeFileSync(file, text);
    files.push(file);
  }
  add("desk", source);
  for (const [name, correct, from, to] of cases) {
    add(name, correct.replace(from, to));
    add(name + "-ok", correct);
  }
  return files;
}

// Two TypeScript programs and one Node process, so the limit is written out. Unit shards have no dist. The build job runs this file after building the package.
it.skipIf(!existsSync("dist/index.js"))(
  "checks both strict modes and draws from the emitted plugin",
  async () => {
    await withTmpDir((dir) => {
      const pkg = join(dir, "node_modules/@chanmeng666/archlang");
      mkdirSync(pkg, { recursive: true });
      copyFileSync("package.json", join(pkg, "package.json"));
      cpSync("dist", join(pkg, "dist"), { recursive: true, filter: (path) => !path.endsWith(".map") });
      const files = authors(dir);
      const receiver = join(dir, "receiver");
      const draw = join(receiver, "draw.mts");
      mkdirSync(receiver);
      copyFileSync(join(example, "receiver/draw.mts"), draw);

      // One program per option set. The second also consumes the first's declaration.
      for (const extra of [false, true]) {
        const program = ts.createProgram(extra ? [...files, draw] : files, {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.NodeNext,
          strict: true,
          exactOptionalPropertyTypes: extra,
          noUncheckedIndexedAccess: extra,
          lib: extra ? ["lib.es2022.d.ts", "lib.dom.d.ts"] : ["lib.es2022.d.ts"],
          types: [],
          skipLibCheck: true,
          declaration: true,
        });
        expect(program.getSourceFile(join(pkg, "dist/index.d.ts"))).toBeDefined();
        const actual = ts
          .getPreEmitDiagnostics(program)
          .map(({ file, start, code }) => [
            file && basename(file.fileName),
            file && start !== undefined && file.getLineAndCharacterOfPosition(start).line + 1,
            code,
          ]);
        expect(actual).toEqual([
          ["cost.mts", 48, 2345],
          ["direct.mts", 7, 2322],
          ["direct.mts", 8, 2322],
          ["expression.mts", 84, 2322],
          ["kind.mts", 63, 2322],
          ["typo.mts", 65, 2339],
        ]);
        if (extra) {
          expect(program.getSourceFile(join(receiver, "desk.d.mts"))).toBeDefined();
          program.emit(program.getSourceFile(draw));
        } else {
          // Emit even the rejected files to exercise the runtime checks below.
          program.emit();
          for (const file of ["desk.mjs", "desk.d.mts"]) copyFileSync(join(dir, file), join(receiver, file));
        }
      }

      // Run all variants in one Node process, outside the test runner's source aliases.
      const main = readFileSync(join(receiver, "draw.mjs"), "utf8");
      const names = ["typo", "kind", "expression", "cost", "typo-ok", "kind-ok", "expression-ok", "cost-ok"];
      for (const name of names) {
        writeFileSync(join(dir, `draw-${name}.mjs`), main.replace("./desk.mjs", `./${name}.mjs`));
      }
      writeFileSync(
        join(dir, "run.mjs"),
        `import "./receiver/draw.mjs";
       for (const name of ${JSON.stringify(names)}) {
         try { await import("./draw-" + name + ".mjs"); }
         catch (error) { console.log(String(error)); }
       }`,
      );
      const lines = execFileSync(process.execPath, ["run.mjs"], { cwd: dir, encoding: "utf8" }).trim().split(/\r?\n/);
      const polygon = expect.stringContaining('points="600,800 2000,800 2000,1500 600,1500"');
      expect(lines).toEqual([
        polygon,
        expect.stringMatching(/^TypeError:/),
        "TypeError: Expected deskpad, got tabletop",
        expect.stringContaining("E_NON_FINITE"),
        "TypeError: Missing drawCost",
        polygon,
        polygon,
        polygon,
        polygon,
      ]);
    });
  },
  60_000,
);
