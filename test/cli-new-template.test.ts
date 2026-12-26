/** new --template and --list — every listed plan is the shipped example, byte for byte, and compiles alone; bad calls exit 3. */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, sep } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { EXIT } from "../src/cli/io.js";
import { compile, describe } from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { exampleNames } from "./helpers/corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

const list = async (): Promise<{ name: string; title: string }[]> => {
  const r = await runArch(["new", "--list", "--json"]);
  expect(r.status).toBe(EXIT.OK);
  return JSON.parse(r.stdout).templates;
};
const take = async (name: string): Promise<string> =>
  JSON.parse((await runArch(["new", "--template", name, "--json"])).stdout).template;

suite("archlang new --template", () => {
  it("lists the starter first, then every example but those that import a module", async () => {
    const names = (await list()).map((t) => t.name);
    const examples = exampleNames();
    const importing = examples.filter((f) => /^\s*import /m.test(readFileSync(join("examples", f), "utf8")));
    expect(importing.length).toBeGreaterThan(0);
    const alone = examples.filter((f) => !importing.includes(f)).map((f) => f.replace(".arch", ""));
    expect(names).toEqual(["starter", ...alone.sort()]);
    const text = (await runArch(["new", "--list"])).stdout;
    expect(text.trimEnd().split("\n")).toHaveLength(names.length);
    expect(text).toMatch(/^remodel +Apartment Remodel$/m);
  });

  it("each template compiles on its own with no diagnostic, under the listed name", async () => {
    for (const { name, title } of await list()) {
      const source = await take(name);
      expect(compile(source).diagnostics, name).toEqual([]);
      expect(describe(source).plan, name).toBe(title);
    }
  }, 60_000);

  it("`new --template remodel -o` writes the shipped example's bytes, and never over a file unasked", async () => {
    await withTmpDir(async (dir) => {
      const out = join(dir, "flat.arch");
      const args = ["new", "--template", "remodel", "-o", out];
      const r = await runArch(args);
      expect(r.status).toBe(EXIT.OK);
      expect(r.stdout).toContain("wrote the remodel template to");
      expect(readFileSync(out).equals(readFileSync("examples/remodel.arch"))).toBe(true);
      expect(readFileSync(out, "utf8")).toContain("status demolish");
      writeFileSync(out, "mine\n");
      expect((await runArch(args)).status).toBe(EXIT.INTERNAL);
      expect(readFileSync(out, "utf8")).toBe("mine\n");
    });
  });

  it("`--template starter` is what plain `new` gives", async () => {
    for (const extra of [[], ["--json"]]) {
      const named = await runArch(["new", "--template", "starter", ...extra]);
      expect(named.stdout).toBe((await runArch(["new", ...extra])).stdout);
    }
  });

  it("names the derived file in the output option's help", async () => {
    const help = await runArch(["new", "--help"]);
    expect(help.status).toBe(EXIT.OK);
    expect(help.stdout).toContain("dir/plan.arch");
  });

  it("the built-in starter passes validate --strict without a warning", async () => {
    const starter = await runArch(["new"]);
    expect(starter.status).toBe(EXIT.OK);
    const result = await runArch(["validate", "-", "--strict", "--json"], { input: starter.stdout });
    expect(result.status).toBe(EXIT.OK);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, strict: true, diagnostics: [] });
  });

  it.each([...new Set(["/", sep])])("treats a trailing %s as a directory and guards the derived file", async (end) => {
    await withTmpDir(async (dir) => {
      const folder = join(dir, "nested", "newdir");
      const file = join(folder, "plan.arch");
      const args = ["new", "-o", folder + end];
      const first = await runArch([...args, "--json"]);
      expect(first.status).toBe(EXIT.OK);
      expect(JSON.parse(first.stdout)).toEqual({ ok: true, output: file });
      expect(readFileSync(file, "utf8")).toContain('plan "New Plan"');
      writeFileSync(file, "mine");
      expect((await runArch(args)).status).toBe(EXIT.INTERNAL);
      expect(readFileSync(file, "utf8")).toBe("mine");
      const forced = await runArch([...args, "--force", "--template", "remodel"]);
      expect(forced.status).toBe(EXIT.OK);
      expect(forced.stdout).toContain("plan.arch");
      expect(readFileSync(file).equals(readFileSync("examples/remodel.arch"))).toBe(true);
    });
  });

  it("an unknown, empty or path-like name is a usage error that writes nothing", async () => {
    await withTmpDir(async (dir) => {
      const out = join(dir, "p.arch");
      for (const name of ["remodle", "", "../README", "imports", "lib/furniture"]) {
        const r = await runArch(["new", "--template", name, "-o", out]);
        expect(r.status, name).toBe(EXIT.USAGE);
        expect(r.stderr).toContain("archlang new --list");
        expect(existsSync(out)).toBe(false);
      }
      expect((await runArch(["new", "--template", "remodle"])).stderr).toContain('did you mean "remodel"?');
      const json = await runArch(["new", "--template", "remodle", "--json"]);
      expect(json.status).toBe(EXIT.USAGE);
      expect(JSON.parse(json.stdout)).toMatchObject({ ok: false, error_kind: "arguments" });
      expect(JSON.parse(json.stdout).error).toContain('did you mean "remodel"?');
      expect((await runArch(["new", "--list", "-o", out])).status).toBe(EXIT.USAGE);
      expect((await runArch(["new", "--list", "--template", "remodel"])).status).toBe(EXIT.USAGE);
    });
  });
});
